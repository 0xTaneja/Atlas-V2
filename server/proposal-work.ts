import type { Snapshot } from "../shared/model";
import { readProposalContent } from "./proposal-content";
export const FACT_CHECK_RELATION = "08ae69fb1f4a4299a54a619ceff019ff";
/** Fact-checking is a specific changed relationship, never a guess from a title. */
export async function enrichProposalWork(
  snapshot: Snapshot,
  read = readProposalContent,
) {
  let checked = 0,
    failed = 0,
    matched = 0;
  // Six recent proposals, one page each per sync. This is deliberately bounded.
  const proposals = [...snapshot.proposals]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((p) => p.actions.some((a) => a.contentUri))
    .slice(0, 6);
  for (const p of proposals) {
    try {
      const content = await read({
        id: p.id,
        spaceId: p.spaceId,
      });
      checked++;
      if (content.version !== p.version) continue;
      if (
        content.entities.some((e) =>
          e.relations.some(
            (r) =>
              r.typeId.replaceAll("-", "") === FACT_CHECK_RELATION &&
              r.changeType !== "REMOVE",
          ),
        )
      ) {
        p.workTypes = [
          ...new Set([...(p.workTypes ?? []), "fact-check" as const]),
        ];
        matched++;
      }
    } catch {
      failed++;
    }
  }
  snapshot.coverage = snapshot.coverage.filter(
    (c) => c.source !== "Proposal work types",
  );
  snapshot.coverage.push({
    source: "Proposal work types",
    state: failed && !checked ? "unavailable" : "partial",
    detail: `${checked} recent proposal pages checked; ${matched} contain explicit fact-check relation changes; ${failed} unavailable. At most 6 proposals and 20 entities per proposal are sampled per sync. No fact-check label is inferred from names or biographies.`,
  });
}
