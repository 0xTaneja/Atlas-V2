import test from "node:test";
import assert from "node:assert/strict";
import type { Activity, Curator, Debate, Snapshot } from "../shared/model";
import {
  claimTallies,
  debaters,
  debateViews,
  lastDebateAt,
  sortDebates,
} from "../shared/debates";
import { tallyVotes } from "../server/debates";

const person = (id: string): Curator => ({
  id,
  accountIds: [`${id}-account`],
  legacyIds: [],
  name: id,
  description: "",
  avatar: "",
  skills: [],
  identity: "resolved",
  directory: "listed",
});
const vote = (
  n: number,
  accountId: string,
  claim: string,
  value: number,
  at: string,
): Activity => ({
  id: `entity-vote:${n}`,
  sourceId: claim,
  kind: "entity-vote",
  accountId,
  spaceId: "space",
  occurredAt: at,
  title: "",
  attribution: "source",
  vote: { kind: 1, value },
});
const debate = (id: string, createdAt: string, extra: Partial<Debate> = {}): Debate => ({
  id,
  name: `A vs B on ${id}`,
  spaceId: "space",
  spaceIds: ["space"],
  createdAt,
  claimId: `claim-${id}`,
  claimName: `Claim ${id}`,
  participants: [
    { accountId: "a-account", stance: "supported" },
    { accountId: "ghost", stance: "opposed" },
  ],
  ...extra,
});
const snapshot = (debates: Debate[], activities: Activity[] = []): Snapshot => ({
  version: 2,
  network: "geo-testnet",
  fetchedAt: "2026-10-05T00:00:00.000Z",
  curators: [person("a"), person("b")],
  spaces: [
    { id: "space", name: "US Politics", kind: "canonical", color: "#123", description: "", memberCount: null, editorCount: null },
  ],
  memberships: [],
  activities,
  proposals: [],
  coverage: [],
  syncErrors: [],
  debates,
});

test("claim tallies keep one latest position per voter and ignore withdrawn votes", () => {
  const tallies = claimTallies([
    vote(1, "x", "c1", 0, "2026-10-01T00:00:00Z"),
    vote(2, "x", "c1", 1, "2026-10-02T00:00:00Z"),
    vote(3, "y", "c1", 0, "2026-10-01T00:00:00Z"),
    vote(4, "z", "c1", 2, "2026-10-03T00:00:00Z"),
    vote(5, "x", "c2", 0, "2026-10-01T00:00:00Z"),
  ]);
  assert.deepEqual(tallies.get("c1"), { agree: 1, disagree: 1 });
  assert.deepEqual(tallies.get("c2"), { agree: 1, disagree: 0 });
  // The server's tally reads Geo's newest-first rows the same way.
  const fromGeo = tallyVotes([
    { objectId: "c1", voterId: "x", vote: 1 },
    { objectId: "c1", voterId: "x", vote: 0 },
    { objectId: "c1", voterId: "y", vote: 2 },
    { objectId: "c1", voterId: "w", vote: 0 },
  ]);
  assert.deepEqual(fromGeo.get("c1"), { agree: 1, disagree: 1 });
});

test("debate views resolve participants, prefer Geo's tally and sort by date, votes or participants", () => {
  const s = snapshot(
    [
      debate("old", "2026-09-01T00:00:00Z", { votes: { agree: 9, disagree: 2 } }),
      debate("new", "2026-10-01T00:00:00Z", {
        participants: [{ accountId: "b-account", stance: null }],
      }),
    ],
    [vote(1, "x", "claim-new", 0, "2026-10-02T00:00:00Z")],
  );
  const rows = debateViews(s);
  assert.deepEqual(rows.map((r) => r.debate.id), ["new", "old"]);
  assert.equal(rows[1].participants[0].curator?.id, "a");
  assert.equal(rows[1].participants[1].curator, null, "an unresolved account stays unnamed");
  assert.equal(rows[1].space?.name, "US Politics");
  assert.deepEqual(rows[1].votes, { agree: 9, disagree: 2, total: 11 });
  assert.equal(rows[1].votesSource, "geo");
  assert.deepEqual(rows[0].votes, { agree: 1, disagree: 0, total: 1 });
  assert.equal(rows[0].votesSource, "snapshot", "without a Geo tally the snapshot's votes are a lower bound");
  assert.deepEqual(sortDebates(rows, "votes").map((r) => r.debate.id), ["old", "new"]);
  assert.deepEqual(sortDebates(rows, "participants").map((r) => r.debate.id), ["old", "new"]);
  assert.deepEqual(sortDebates(rows, "latest").map((r) => r.debate.id), ["new", "old"]);
  // Equal debate counts rank by the most recent debate.
  const ranked = debaters(rows);
  assert.deepEqual(
    ranked.map((p) => [p.curator.id, p.debates, p.supported]),
    [["b", 1, 0], ["a", 1, 1]],
  );
  assert.equal(ranked[0].last, "2026-10-01T00:00:00Z");
  assert.equal(ranked[1].last, "2026-09-01T00:00:00Z");
});

test("a person's last debate comes from their debate contributions", () => {
  const events: Activity[] = [
    { id: "debate:d1:a", sourceId: "d1", kind: "debate", accountId: "a", spaceId: null, occurredAt: "2026-09-01T00:00:00Z", title: "", attribution: "source" },
    { id: "debate:d2:a", sourceId: "d2", kind: "debate", accountId: "a", spaceId: null, occurredAt: "2026-10-01T00:00:00Z", title: "", attribution: "source" },
    { id: "edit:1", sourceId: "e1", kind: "edit", accountId: "a", spaceId: null, occurredAt: "2026-10-04T00:00:00Z", title: "", attribution: "source" },
  ];
  assert.equal(lastDebateAt(events), "2026-10-01T00:00:00Z");
  assert.equal(lastDebateAt(events.slice(2)), null);
});
