import { graphql } from "./geo";
import type { Snapshot } from "../shared/model";
import { voteTitle } from "../shared/votes";
export { positions, voteTitle } from "../shared/votes";

const BATCH = 100,
  BUDGET = 1000;
/** Names the records behind entity votes so a vote reads as "Agreed: <claim>".
 * Bounded per run; unresolved votes keep their generic title until the next sync. */
export async function resolveVoteTargets(snapshot: Snapshot) {
  const pending = snapshot.activities.filter(
    (e) => e.kind === "entity-vote" && !e.target,
  );
  const ids = [...new Set(pending.map((e) => e.sourceId))].slice(0, BUDGET);
  const names = new Map<string, string>();
  let failed = 0;
  for (let i = 0; i < ids.length; i += BATCH) {
    try {
      const r = await graphql<{
        entitiesConnection: { nodes: { id: string; name: string | null }[] };
      }>(
        "query AtlasVoteTargets($ids: [UUID!]!) { entitiesConnection(first: 100, filter: {id: {in: $ids}}) { nodes { id name } } }",
        { ids: ids.slice(i, i + BATCH) },
      );
      for (const n of r.entitiesConnection.nodes)
        if (n.name?.trim()) names.set(n.id, n.name.trim());
    } catch {
      failed++;
    }
  }
  let resolved = 0;
  for (const e of pending) {
    const name = names.get(e.sourceId);
    if (!name) continue;
    e.target = name;
    e.title = voteTitle(e.vote, name);
    e.entityIds = [...new Set([...(e.entityIds ?? []), e.sourceId])];
    resolved++;
  }
  snapshot.coverage = snapshot.coverage.filter((c) => c.source !== "Vote targets");
  snapshot.coverage.push({
    source: "Vote targets",
    state: failed && !resolved ? "unavailable" : "partial",
    detail: `${resolved} votes now name the claim or record they were cast on; ${pending.length - resolved} remain generic${failed ? ` (${failed} lookups failed)` : ""}. Positions are the latest agree/disagree per claim in the bounded vote sample, not a complete history.`,
  });
}
