import { graphql, paginate, timestamp } from "./geo";
import { GEO_ENDPOINT } from "../shared/spaces";
import type { Activity, Snapshot } from "../shared/model";

// Live ontology IDs, verified on 2026-09-06. Authorship comes from versioned edits.
const COMMENT = "82f6123a03234c6ca811701c5bc026e9";
const RANKING = "5c74731dfabb4dc8b5c53346521c639a";
interface Entity {
  id: string;
  name: string;
  spaceIds: string[];
}
interface Version {
  editId: string;
  name: string | null;
  createdById: string | null;
  createdAt: string;
}
export async function syncCommentsAndRankings(snapshot: Snapshot) {
  const records = await graphql<{
    comments: { nodes: Entity[] };
    rankings: { nodes: Entity[] };
  }>(
    `query AtlasSemanticActivity { comments: entitiesConnection(first: 12, typeId: "${COMMENT}", orderBy: UPDATED_AT_DESC) { nodes { id name spaceIds } } rankings: entitiesConnection(first: 12, typeId: "${RANKING}", orderBy: UPDATED_AT_DESC) { nodes { id name spaceIds } } }`,
  );
  const jobs = [
    ...records.comments.nodes.map((entity) => ({
      entity,
      kind: "comment" as const,
    })),
    ...records.rankings.nodes.map((entity) => ({
      entity,
      kind: "ranking" as const,
    })),
  ].flatMap((row) =>
    row.entity.spaceIds.slice(0, 3).map((spaceId) => ({ ...row, spaceId })),
  );
  const observed: {
    version: Version;
    entityId: string;
    spaceId: string;
    kind: "comment" | "ranking";
  }[] = [];
  let failed = 0;
  for (let i = 0; i < jobs.length; i += 3) {
    const batch = await Promise.allSettled(
      jobs.slice(i, i + 3).map(async (job) => {
        const url = new URL(
          `/versioned/entities/${job.entity.id}/versions`,
          GEO_ENDPOINT,
        );
        url.searchParams.set("spaceId", job.spaceId);
        url.searchParams.set("limit", "10");
        const response = await fetch(url, {
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok)
          throw new Error(`Entity history HTTP ${response.status}`);
        const data = (await response.json()) as { versions: Version[] };
        if (!Array.isArray(data.versions))
          throw new Error("Invalid entity history response");
        return data.versions.map((version) => ({
          version,
          entityId: job.entity.id,
          spaceId: job.spaceId,
          kind: job.kind,
        }));
      }),
    );
    for (const result of batch)
      if (result.status === "fulfilled") observed.push(...result.value);
      else failed++;
  }
  const ids = [...new Set(observed.map((r) => r.version.editId))];
  const keys = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (let i = 0; i < ids.length; i += 80) {
    const page = await paginate<{ editId: string; versionKey: string }>(
      "query AtlasSemanticKeys($ids: [UUID!]!, $after: Cursor) { editVersionsConnection(first: 100, after: $after, filter: {editId: {in: $ids}}) { pageInfo { endCursor hasNextPage } nodes { editId versionKey } } }",
      "editVersionsConnection",
      { ids: ids.slice(i, i + 80) },
      5,
    );
    for (const edit of page.nodes) {
      if (keys.has(edit.editId)) ambiguous.add(edit.editId);
      keys.set(edit.editId, edit.versionKey);
    }
  }
  const events = new Map(snapshot.activities.map((e) => [e.id, e]));
  let resolved = 0;
  for (const row of observed) {
    const key = keys.get(row.version.editId);
    if (!key || ambiguous.has(row.version.editId)) continue;
    const edit = row.version;
    const at = timestamp(edit.createdAt);
    if (!at) continue;
    const id = `edit:${edit.editId}:${key}`;
    const previous = events.get(id);
    const observedKinds = [
      ...new Set([...(previous?.observedKinds ?? []), row.kind]),
    ];
    const spaceIds = [
      ...new Set([
        ...(previous?.spaceIds ??
          (previous?.spaceId ? [previous.spaceId] : [])),
        row.spaceId,
      ]),
    ];
    const event: Activity = {
      id,
      kind: observedKinds.length === 1 ? observedKinds[0] : "edit",
      observedKinds,
      entityIds: [...new Set([...(previous?.entityIds ?? []), row.entityId])],
      accountId: edit.createdById,
      spaceId: spaceIds.length === 1 ? spaceIds[0] : null,
      spaceIds,
      occurredAt: at,
      title: edit.name || `Updated a ${row.kind}`,
      sourceId: edit.editId,
      attribution: edit.createdById ? "source" : "unknown",
    };
    events.set(id, event);
    resolved++;
  }
  snapshot.activities = [...events.values()];
  snapshot.coverage.push({
    source: "Comments and rankings",
    state: failed === jobs.length && jobs.length ? "unavailable" : "partial",
    detail: `${records.comments.nodes.length} recently updated comments and ${records.rankings.nodes.length} rankings inspected; ${resolved} change-to-edit mappings resolved; ${failed} history requests unavailable. Authors come from per-entity edit history. Edits are counted once globally; the latest 10 versions per sampled entity/space are inspected.`,
  });
}
