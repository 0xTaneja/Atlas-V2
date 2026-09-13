import { graphql, paginate, timestamp, dedupe } from "./geo";
import type { Activity, Snapshot } from "../shared/model";

export interface HistoryState {
  values?: string | null;
  relations?: string | null;
  edits?: string | null;
  editsComplete?: boolean;
  valuesComplete?: boolean;
  relationsComplete?: boolean;
  scanned?: number;
  editRows?: number;
}
type Version = {
  spaceId: string;
  validFromKey: string;
  validToKey: string | null;
};
/** Bounded traversal in primary-key order avoids the failing upstream version-key filters.
 * A cursor is committed with the snapshot so a failed run can replay safely. */
export async function backfillAttribution(
  snapshot: Snapshot,
  state: HistoryState,
) {
  const next = { ...state };
  const events = new Map(snapshot.activities.map((e) => [e.id, e]));
  let scanned = 0;
  let attributed = 0;
  if (!next.editsComplete) {
    const page = await paginate<any>(
      "query AtlasOlderEdits($after: Cursor) { editVersionsConnection(first: 100, after: $after, orderBy: VERSION_KEY_DESC) { pageInfo { endCursor hasNextPage } nodes { editId versionKey createdById createdAt name } } }",
      "editVersionsConnection",
      { after: next.edits ?? null },
      5,
    );
    for (const edit of page.nodes) {
      const at = timestamp(edit.createdAt);
      if (!at) continue;
      const id = `edit:${edit.editId}:${edit.versionKey}`;
      if (!events.has(id))
        events.set(id, {
          id,
          accountId: edit.createdById,
          spaceId: null,
          kind: "edit",
          occurredAt: at,
          title: edit.name || "Published a Geo edit",
          sourceId: edit.editId,
          attribution: edit.createdById ? "source" : "unknown",
        });
    }
    next.edits = page.cursor;
    next.editsComplete = page.complete;
    next.editRows = (next.editRows ?? 0) + page.nodes.length;
  }
  for (const field of ["values", "relations"] as const) {
    if (next[`${field}Complete`]) continue;
    const root =
      field === "values"
        ? "valueVersionsConnection"
        : "relationVersionsConnection";
    const q = `query AtlasHistoryPage($after: Cursor) { ${root}(first: 200, after: $after, orderBy: PRIMARY_KEY_ASC) { pageInfo { endCursor hasNextPage } nodes { spaceId validFromKey validToKey } } }`;
    const page = await paginate<Version>(
      q,
      root,
      { after: state[field] ?? null },
      1,
    );
    const keys = [
      ...new Set(
        page.nodes.flatMap((r) => [
          r.validFromKey,
          ...(r.validToKey ? [r.validToKey] : []),
        ]),
      ),
    ];
    const edits: {
      editId: string;
      versionKey: string;
      createdById: string | null;
      createdAt: string;
      name: string | null;
    }[] = [];
    for (let i = 0; i < keys.length; i += 100) {
      const r = await paginate<any>(
        "query AtlasHistoryAuthors($keys: [BigInt!]!, $after: Cursor) { editVersionsConnection(first: 100, after: $after, filter: {versionKey: {in: $keys}}) { pageInfo { endCursor hasNextPage } nodes { editId versionKey createdById createdAt name } } }",
        "editVersionsConnection",
        { keys: keys.slice(i, i + 100) },
        10,
      );
      if (!r.complete)
        throw new Error(
          "History author resolution needs more pages; cursor retained.",
        );
      edits.push(...r.nodes);
    }
    const byKey = new Map(edits.map((e) => [e.versionKey, e]));
    const counts = new Map<string, number>();
    for (const e of edits)
      counts.set(e.versionKey, (counts.get(e.versionKey) ?? 0) + 1);
    for (const [key, count] of counts) if (count > 1) byKey.delete(key);
    for (const row of page.nodes)
      for (const key of [
        row.validFromKey,
        ...(row.validToKey ? [row.validToKey] : []),
      ]) {
        const edit = byKey.get(key);
        if (!edit) continue;
        const at = timestamp(edit.createdAt);
        if (!at) continue;
        const eventId = `edit:${edit.editId}:${edit.versionKey}`;
        const before = events.get(eventId);
        // One edit remains one global action. Retain all sourced spaces on a separate mapping.
        const spaceIds = [
          ...new Set([
            ...(before?.spaceIds ?? (before?.spaceId ? [before.spaceId] : [])),
            row.spaceId,
          ]),
        ];
        events.set(eventId, {
          ...before,
          id: eventId,
          accountId: edit.createdById,
          spaceId: spaceIds.length === 1 ? spaceIds[0] : null,
          spaceIds,
          kind: before?.kind ?? "edit",
          occurredAt: at,
          title: edit.name || "Published a Geo edit",
          sourceId: edit.editId,
          attribution: edit.createdById ? "source" : "unknown",
        });
        attributed++;
      }
    scanned += page.nodes.length;
    next[field] = page.cursor;
    next[`${field}Complete`] = page.complete;
  }
  next.scanned = (next.scanned ?? 0) + scanned;
  snapshot.activities = [...events.values()].sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt),
  );
  snapshot.coverage = snapshot.coverage.filter(
    (c) => c.source !== "Historical attribution",
  );
  snapshot.coverage.push({
    source: "Global edit history",
    state: next.editsComplete ? "complete" : "partial",
    detail: `${next.editRows ?? 0} edit records traversed in the resumable backfill. Recent edits are checked separately on each sync. Missing authors and source resets remain possible.`,
  });
  snapshot.coverage.push({
    source: "Historical attribution",
    state: "partial",
    detail: `${next.scanned} historical change rows traversed; ${attributed} mappings found in this batch. Global edits are counted once; source space mappings can include several spaces. Historical coverage is not yet complete.`,
  });
  return next;
}
