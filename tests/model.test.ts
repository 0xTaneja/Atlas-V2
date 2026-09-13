import test from "node:test";
import assert from "node:assert/strict";
import {
  activitiesFor,
  blankAnnotation,
  csvCell,
  proposalState,
  type Activity,
  type Curator,
  type Proposal,
  type Snapshot,
} from "../shared/model";
import { migrateLegacy } from "../server/migration";
import {
  dedupe,
  timestamp,
  legacyAccountCandidates,
  ensureActivityActors,
} from "../server/geo";

const curator: Curator = {
  id: "person-a",
  name: "Same Name",
  accountIds: ["account-a", "account-b"],
  legacyIds: [],
  avatar: "",
  description: "",
  skills: [],
  identity: "resolved",
};
const now = Date.parse("2026-09-06T12:00:00Z");
const event = (
  id: string,
  accountId: string | null,
  spaceId: string | null,
  time = "2026-09-05T12:00:00Z",
): Activity => ({
  id,
  accountId,
  spaceId,
  occurredAt: time,
  kind: "edit",
  title: "",
  sourceId: id,
  attribution: accountId ? "source" : "unknown",
});
test("personal-space actions establish observed global activity without becoming activity in another space", () => {
  const rows = [
    event("personal", "account-a", "personal-space"),
    event("canonical", "account-b", "crypto"),
    event("unattributed", "account-a", null),
    event("other-person", "account-c", "crypto"),
    event("missing-author", null, "crypto"),
  ];
  assert.deepEqual(
    activitiesFor(curator, rows, 30, undefined, now).map((e) => e.id),
    ["personal", "canonical", "unattributed"],
  );
  assert.deepEqual(
    activitiesFor(curator, rows, 30, "crypto", now).map((e) => e.id),
    ["canonical"],
  );
});
test("activity time windows use event time and do not assign an inactivity or Sybil classification", () => {
  assert.equal(
    activitiesFor(
      curator,
      [event("old", "account-a", null, "2026-01-01T00:00:00Z")],
      30,
      undefined,
      now,
    ).length,
    0,
  );
  assert.equal(blankAnnotation(curator.id).status, "new");
  assert.equal(blankAnnotation(curator.id).riskState, "none");
});
test("newly backfilled authors remain discoverable without fabricating profiles or duplicate records", () => {
  const snapshot: Snapshot = {
    version: 2,
    network: "geo-testnet",
    fetchedAt: null,
    curators: [curator],
    spaces: [],
    memberships: [],
    activities: [
      event("old-edit", "historical-author", null),
      event("known-edit", "account-a", null),
      event("unknown-edit", null, null),
    ],
    proposals: [],
    coverage: [],
    syncErrors: [],
  };
  ensureActivityActors(snapshot);
  ensureActivityActors(snapshot);
  assert.equal(snapshot.curators.length, 2);
  const discovered = snapshot.curators[1];
  assert.deepEqual(discovered.accountIds, ["historical-author"]);
  assert.equal(discovered.identity, "unresolved");
  assert.equal(discovered.profileId, undefined);
});
test("an edit attributed to two spaces is one global action and appears in both space views", () => {
  const multi = {
    ...event("multi", "account-a", null),
    spaceIds: ["crypto", "personal-space"],
  };
  assert.equal(activitiesFor(curator, [multi], 30, undefined, now).length, 1);
  assert.equal(activitiesFor(curator, [multi], 30, "crypto", now).length, 1);
  assert.equal(
    activitiesFor(curator, [multi], 30, "personal-space", now).length,
    1,
  );
});
test("migration preserves identities and conflicting manual decisions without applying automated inactivity", () => {
  const rows = [
    { entityId: "row-1", name: "Same Name" },
    { entityId: "row-2", name: "Same Name" },
  ];
  const r = migrateLegacy(
    rows,
    [
      {
        name: "first",
        marks: { badges: { "row-1": "green" }, ratings: { "row-1": 5 } },
      },
      { name: "second", marks: { badges: { "row-1": "pink" } } },
      {
        name: "auto",
        automated: true,
        marks: { statuses: { "row-1": "inactive", "row-2": "inactive" } },
      },
    ],
    {},
  );
  assert.equal(r.curators.length, 2);
  assert.notEqual(r.curators[0].id, r.curators[1].id);
  assert.equal(r.annotations[0].status, "active");
  assert.equal(r.annotations[0].tier, "");
  assert.equal(r.annotations[0].rating, 5);
  assert.equal(r.annotations[1].status, "new");
  assert.ok(r.annotations[0].conflicts.length);
  assert.equal(r.report.automaticInactivityApplied, 0);
});
test("timestamp conversion handles Unix seconds, timezone-less source datetimes, and zero schedule bounds", () => {
  assert.equal(timestamp("1788637899"), "2026-09-05T19:51:39.000Z");
  assert.equal(timestamp("2026-09-05T20:00:00"), "2026-09-05T20:00:00.000Z");
  assert.equal(timestamp("0"), null);
  assert.equal(timestamp("invalid"), null);
});
test("an executed proposal with a future deadline stays executed", () => {
  const p = {
    executedAt: "2026-09-05T00:00:00Z",
    endsAt: "2030-01-01T00:00:00Z",
  } as Proposal;
  assert.equal(proposalState(p), "Executed");
  assert.equal(
    proposalState({
      executedAt: null,
      startsAt: null,
      endsAt: null,
    } as Proposal),
    "Awaiting schedule",
  );
});
test("repeated sync merges by stable event ID, keeping the new version without doubling counts", () => {
  assert.deepEqual(
    dedupe(
      [
        { id: "a", value: 1 },
        { id: "a", value: 2 },
        { id: "b", value: 3 },
      ],
      (e) => e.id,
    ),
    [
      { id: "a", value: 2 },
      { id: "b", value: 3 },
    ],
  );
});
test("legacy URLs with multiple personal spaces do not merge those accounts into one identity", () => {
  const result = legacyAccountCandidates(
    [
      { curatorId: "ambiguous", candidateSpaceIds: ["a", "b"] },
      { curatorId: "one", candidateSpaceIds: ["a", "canonical-space"] },
    ],
    new Set(["a", "b"]),
  );
  assert.deepEqual(result.get("a"), ["one"]);
  assert.equal(result.has("b"), false);
});
test("CSV quotes multiline text and neutralizes spreadsheet formula prefixes", () => {
  assert.equal(csvCell('hello,"world"\nnext'), '"hello,""world""\nnext"');
  assert.equal(csvCell("  =1+2"), '"\'  =1+2"');
  assert.equal(csvCell("@SUM(A1)"), '"\'@SUM(A1)"');
});
