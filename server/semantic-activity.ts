import { graphql, paginate, timestamp } from "./geo";
import { GEO_ENDPOINT } from "../shared/spaces";
import type { Activity, Snapshot } from "../shared/model";

// Debate verified against the Type entity and actual instances on 2026-09-17.
// Same-name Skill, Tag and Page records are deliberately not content types.
export const SEMANTIC_TYPES = {
  comment: "82f6123a03234c6ca811701c5bc026e9",
  ranking: "5c74731dfabb4dc8b5c53346521c639a",
  debate: "fd51f93520634617be397b672b23364c",
} as const;
// Verified Type entities, not same-name tags or skills.
export const WORK_TYPES = {
  injection: [
    "e550fe517e904b2c8fffdf13408f5634",
    "7e105afa350041af8b1960afd4807a09",
    "d6f0506def324d8e9de4976b986e78ec",
    "e0091b4360a64354be69ad1c8c55148e",
    "b14d9d19e6bb49db9a0150d7fb4bf195",
    "f3d4461486b74d2583d89709c9d84f65",
  ],
  dataset: [
    "0c4babfb43893486af827341bbf32e09",
    "7e66b3d6ccd52cdb6cd89552cc9a15cb",
  ],
} as const;
export type SemanticKind =
  keyof typeof SEMANTIC_TYPES | keyof typeof WORK_TYPES;
function isWork(kind: SemanticKind): kind is keyof typeof WORK_TYPES {
  return kind in WORK_TYPES;
}

interface Entity {
  id: string;
  name: string;
  spaceIds: string[];
  createdAt?: string;
  relationsList?: {
    id: string;
    typeId: string;
    toEntityId: string;
    spaceId: string;
  }[];
}
interface Version {
  editId: string;
  name: string | null;
  createdById: string | null;
  createdAt: string;
}
export async function syncSemanticActivity(
  snapshot: Snapshot,
  kinds: SemanticKind[] = [
    "comment",
    "ranking",
    "debate",
    "injection",
    "dataset",
  ],
) {
  const records = await graphql<Record<SemanticKind, { nodes: Entity[] }>>(
    `query AtlasSemanticActivity { ${kinds.map((kind) => `${kind}: entitiesConnection(first: 12, ${isWork(kind) ? `filter: {typeIds: {overlaps: ${JSON.stringify(WORK_TYPES[kind])}}}` : `typeId: "${SEMANTIC_TYPES[kind]}"`}, orderBy: UPDATED_AT_DESC) { nodes { id name spaceIds ${kind === "debate" ? 'createdAt relationsList(first: 100, filter: {typeId: {is: "0b9b1a35206844318f7d2350f958a728"}}) {id typeId toEntityId spaceId}' : ""} } }`).join(" ")} }`,
  );
  const jobs = kinds
    .flatMap((kind) => records[kind].nodes.map((entity) => ({ entity, kind })))
    .flatMap((row) =>
      row.entity.spaceIds.slice(0, 3).map((spaceId) => ({ ...row, spaceId })),
    );
  const observed: {
    version: Version;
    entityId: string;
    spaceId: string;
    kind: SemanticKind;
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
    if (!page.complete) {
      ids.slice(i, i + 80).forEach((id) => ambiguous.add(id));
      failed++;
    }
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
    const event = mergeSemanticEdit(
      events.get(id),
      {
        id,
        kind: isWork(row.kind) ? "edit" : row.kind,
        entityIds: [row.entityId],
        accountId: edit.createdById,
        spaceId: row.spaceId,
        occurredAt: at,
        title: edit.name || `Updated a ${row.kind}`,
        sourceId: edit.editId,
        attribution: edit.createdById ? "source" : "unknown",
      },
      row.kind,
    );
    events.set(id, event);
    resolved++;
  }
  snapshot.activities = [...events.values()];
  const debates = records.debate?.nodes ?? [];
  const participants = [
    ...new Set(
      debates.flatMap((e) => e.relationsList?.map((r) => r.toEntityId) ?? []),
    ),
  ];
  if (debates.length) {
    const personal = new Set<string>();
    for (let i = 0; i < participants.length; i += 80) {
      const data = await graphql<{
        spacesConnection: { nodes: { id: string; type: string }[] };
      }>(
        "query AtlasDebateParticipants($ids:[UUID!]!) { spacesConnection(first:100, filter:{id:{in:$ids}}) {nodes{id type}} }",
        { ids: participants.slice(i, i + 80) },
      );
      data.spacesConnection.nodes
        .filter((s) => s.type === "PERSONAL")
        .forEach((s) => personal.add(s.id));
    }
    // Replace relationships for sampled debates so removed participants do not linger.
    const sampled = new Set(debates.map((e) => e.id));
    snapshot.debateParticipation = (snapshot.debateParticipation ?? []).filter(
      (p) => !sampled.has(p.entityId),
    );
    for (const e of debates)
      for (const r of e.relationsList ?? []) {
        const recordedAt = timestamp(e.createdAt ?? null);
        if (personal.has(r.toEntityId) && recordedAt)
          snapshot.debateParticipation.push({
            relationId: r.id,
            accountId: r.toEntityId,
            entityId: e.id,
            spaceId: r.spaceId,
            recordedAt,
          });
      }
  }

  snapshot.coverage = snapshot.coverage.filter(
    (c) =>
      ![
        "Comments and rankings",
        "Debates, comments and rankings",
        "Typed contributions",
      ].includes(c.source),
  );
  snapshot.coverage.push({
    source: "Typed contributions",
    state: failed >= jobs.length && jobs.length ? "unavailable" : "partial",
    detail: `${kinds.map((kind) => `${records[kind].nodes.length} ${kind} records`).join(", ")} inspected; ${resolved} change-to-edit mappings resolved; ${failed} history requests or key pages unavailable. Authors come from per-entity edit history, not participant names. Edits are counted once globally; the latest 10 versions for up to 3 spaces per sampled entity are inspected. Debate edits take the primary display label when an edit touches multiple typed records. Explicit Participants relationships are checked against personal spaces separately; their dates describe when the debate record was created, not when the debate took place. This is a bounded recent sample, not complete content history.`,
  });
}

/** An edit is a comment or ranking when that is its only typed context. Editing a
 * debate record is still an edit: participating in the debate is a separate
 * Debate contribution of the participants (server/debates.ts). */
export function editKind(
  observedKinds: NonNullable<Activity["observedKinds"]>,
): Activity["kind"] {
  const typed = observedKinds.filter((k) => k !== "debate");
  return typed.length === 1 ? typed[0] : "edit";
}
/** Keep one edit identity even if it changes both a debate and other typed records. */
export function mergeSemanticEdit(
  previous: Activity | undefined,
  incoming: Activity,
  kind: SemanticKind,
): Activity {
  const observedKinds = [
    ...new Set([
      ...(previous?.observedKinds ?? []),
      ...(isWork(kind) ? [] : [kind]),
    ]),
  ];
  const spaceIds = [
    ...new Set([
      ...(previous?.spaceIds ?? (previous?.spaceId ? [previous.spaceId] : [])),
      ...(incoming.spaceIds ?? (incoming.spaceId ? [incoming.spaceId] : [])),
    ]),
  ];
  return {
    ...previous,
    ...incoming,
    kind: editKind(observedKinds),
    observedKinds,
    workTypes: [
      ...new Set([
        ...(previous?.workTypes ?? []),
        ...(incoming.workTypes ?? []),
        ...(isWork(kind) ? [kind] : []),
      ]),
    ],
    entityIds: [
      ...new Set([
        ...(previous?.entityIds ?? []),
        ...(incoming.entityIds ?? []),
      ]),
    ],
    spaceIds,
    spaceId: spaceIds.length === 1 ? spaceIds[0] : null,
  };
}
