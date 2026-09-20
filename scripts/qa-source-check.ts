// Read-only QA: exercises the real Geo schemas against a copy of the saved snapshot.
// Does not change the database, private reviews, or the application's source cache.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { DATA } from "../server/files";
import { syncSemanticActivity } from "../server/semantic-activity";
import { readProposalContent } from "../server/proposal-content";
import { enrichProposalWork } from "../server/proposal-work";
import type { Snapshot } from "../shared/model";
const snapshot = JSON.parse(
  await readFile(resolve(DATA, "snapshot.json"), "utf8"),
) as Snapshot;
await syncSemanticActivity(snapshot);
await enrichProposalWork(snapshot);
const proposal = snapshot.proposals.find((p) =>
  p.actions.some((a) => a.contentUri),
);
if (!proposal)
  throw new Error("No content proposal is present in the saved snapshot.");
const data = await readProposalContent({
  id: proposal.id,
  spaceId: proposal.spaceId,
});
const report = {
  checkedAt: new Date().toISOString(),
  proposal: {
    id: proposal.id,
    entitiesOnPage: data.entities.length,
    totalEntities: data.pagination.totalEntities,
    hasMore: data.pagination.hasMore,
    version: data.version,
  },
  workTypes: snapshot.activities.reduce(
    (counts, e) => {
      for (const kind of e.workTypes ?? [])
        counts[kind] = (counts[kind] ?? 0) + 1;
      return counts;
    },
    {} as Record<string, number>,
  ),
  participantRelationships: snapshot.debateParticipation?.length ?? 0,
  coverage: snapshot.coverage.filter((c) =>
    ["Typed contributions", "Proposal work types"].includes(c.source),
  ),
};
await writeFile(
  "/tmp/atlas-qa-source-report.json",
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
