import test from "node:test";
import assert from "node:assert/strict";
import {
  blankAnnotation,
  type Activity,
  type Curator,
  type Snapshot,
} from "../shared/model";
import {
  curatorActivity,
  emptyReview,
  eventSpaces,
  indexActivity,
  reviewMarkdown,
  traceGroups,
} from "../shared/trace";
import {
  resolveReviewEvidence,
  reviewSchema,
  traceReviewSchema,
} from "../shared/review-schema";
const at = "2026-09-08T12:00:00.000Z";
const curator: Curator = {
  id: "curator-a",
  accountIds: ["account-a", "account-b"],
  profileId: "profile-a",
  legacyIds: [],
  name: "Test curator",
  description: "",
  avatar: "",
  skills: [],
  identity: "resolved",
};
const event = (
  id: string,
  spaces: string[],
  accountId: string | null = "account-a",
): Activity => ({
  id,
  accountId,
  spaceId: spaces[0] ?? null,
  spaceIds: spaces,
  title: `Source ${id}`,
  sourceId: `source-${id}`,
  kind: "edit",
  occurredAt: at,
  attribution: "source",
});
const snapshot: Snapshot = {
  version: 2,
  network: "geo-testnet",
  fetchedAt: at,
  curators: [curator],
  spaces: [
    {
      id: "crypto",
      name: "Crypto",
      kind: "canonical",
      color: "#aaa",
      description: "",
      memberCount: 1,
      editorCount: 1,
    },
    {
      id: "health",
      name: "Health",
      kind: "canonical",
      color: "#bbb",
      description: "",
      memberCount: 1,
      editorCount: 0,
    },
  ],
  memberships: [
    { accountId: "account-a", spaceId: "crypto", role: "editor" },
    { accountId: "account-b", spaceId: "health", role: "member" },
  ],
  activities: [
    event("multi", ["crypto", "health"]),
    event("unknown", []),
    event("outside", ["personal"]),
    event("other", ["crypto"], "someone-else"),
    event("no-author", [], null),
  ],
  proposals: [],
  coverage: [],
  syncErrors: [],
};
const pin = {
  number: 1,
  event: snapshot.activities[0],
  capturedAt: at,
  snapshotAt: at,
};
const fields = () => {
  const { curatorId, updatedAt, updatedBy, conflicts, provenance, ...f } =
    blankAnnotation(curator.id);
  return f;
};
test("trace groups preserve multi-space attribution and keep unknown context separate", () => {
  const events = curatorActivity(
    curator,
    indexActivity(snapshot),
    30,
    Date.parse(at),
  );
  assert.equal(events.length, 3);
  const groups = traceGroups(curator, snapshot, events);
  assert.equal(groups.find((g) => g.id === "crypto")?.events.length, 1);
  assert.equal(groups.find((g) => g.id === "health")?.events.length, 1);
  assert.deepEqual(groups.find((g) => g.id === "health")?.roles, ["member"]);
  assert.equal(
    groups.find((g) => g.id === "unattributed")?.kind,
    "Unknown space",
  );
  assert.equal(
    groups.find((g) => g.id === "personal")?.kind,
    "Outside mapped spaces",
  );
  assert.deepEqual(eventSpaces({ ...events[0], spaceId: "extra" }), [
    "crypto",
    "health",
    "extra",
  ]);
  assert.ok(!groups.some((g) => g.roles.includes("owner")));
});
test("quiet memberships remain visible without inferring a classification", () => {
  const groups = traceGroups(curator, snapshot, []);
  assert.equal(groups.length, 2);
  assert.ok(groups.every((g) => g.events.length === 0));
  assert.equal(blankAnnotation(curator.id).status, "new");
});
test("source index is not mutated by sorting or filtering a curator view", () => {
  const index = indexActivity(snapshot);
  const before = JSON.stringify(index.get("account-a"));
  curatorActivity(curator, index, 7, Date.parse(at) + 90 * 86400000);
  assert.equal(JSON.stringify(index.get("account-a")), before);
  assert.equal(curatorActivity(curator, index, 0).length, 3);
});
test("legacy V2 saves remain valid; completion requires an explicit classification and reasoning", () => {
  assert.equal(reviewSchema.safeParse(fields()).success, true);
  const review = { ...emptyReview(), state: "completed" as const };
  assert.equal(reviewSchema.safeParse({ ...fields(), review }).success, false);
  assert.equal(
    reviewSchema.safeParse({
      ...fields(),
      status: "active",
      notes: "Observed [1].",
      review,
    }).success,
    true,
  );
  assert.equal(
    reviewSchema.safeParse({
      ...fields(),
      status: "sybil",
      notes: "Evidence",
      riskState: "suspected",
      review,
    }).success,
    false,
  );
});
test("citations reject duplicate reference numbers, duplicate sources, and non-increasing counters", () => {
  const valid = { ...emptyReview(), citations: [pin], nextCitationNumber: 2 };
  assert.equal(traceReviewSchema.safeParse(valid).success, true);
  assert.equal(
    traceReviewSchema.safeParse({ ...valid, citations: [pin, pin] }).success,
    false,
  );
  assert.equal(
    traceReviewSchema.safeParse({
      ...valid,
      citations: [pin, { ...pin, number: 2 }],
      nextCitationNumber: 3,
    }).success,
    false,
  );
  assert.equal(
    traceReviewSchema.safeParse({ ...valid, nextCitationNumber: 1 }).success,
    false,
  );
});
test("new evidence captures authoritative metadata and rejects another curator’s source", () => {
  const review = {
    ...emptyReview(),
    citations: [{ ...pin, event: { ...pin.event, title: "Forged title" } }],
    nextCitationNumber: 2,
  };
  const resolved = resolveReviewEvidence(
    review,
    blankAnnotation(curator.id),
    curator,
    snapshot,
  );
  assert.equal(resolved.citations[0].event.title, "Source multi");
  assert.throws(
    () =>
      resolveReviewEvidence(
        { ...review, citations: [{ ...pin, event: snapshot.activities[3] }] },
        blankAnnotation(curator.id),
        curator,
        snapshot,
      ),
    /not available for this curator/,
  );
});
test("saved citations survive source eviction and cannot be renumbered or have their numbers reused", () => {
  const review = { ...emptyReview(), citations: [pin], nextCitationNumber: 2 };
  const previous = { ...blankAnnotation(curator.id), review };
  const missing = { ...snapshot, activities: [] };
  assert.deepEqual(
    resolveReviewEvidence(review, previous, curator, missing).citations,
    [pin],
  );
  assert.throws(
    () =>
      resolveReviewEvidence(
        {
          ...review,
          citations: [{ ...pin, number: 2 }],
          nextCitationNumber: 3,
        },
        previous,
        curator,
        snapshot,
      ),
    /renumbered/,
  );
  assert.throws(
    () =>
      resolveReviewEvidence(
        { ...review, nextCitationNumber: 1 },
        previous,
        curator,
        snapshot,
      ),
    /backwards/,
  );
  assert.throws(
    () =>
      resolveReviewEvidence(
        { ...review, citations: [{ ...pin, event: snapshot.activities[1] }] },
        previous,
        curator,
        snapshot,
      ),
    /reused/,
  );
});
test("review export retains evidence IDs, source version context, and stable citation numbers", () => {
  const text = reviewMarkdown(curator, {
    ...blankAnnotation(curator.id),
    notes: "Observed [4].",
    review: {
      ...emptyReview(),
      citations: [{ ...pin, number: 4 }],
      nextCitationNumber: 5,
    },
  });
  assert.match(text, /\[4\] Source multi/);
  assert.match(text, /source-multi/);
  assert.match(text, /partial/);
});
test("a newer proposal version can be cited alongside the immutable earlier version", () => {
  const before = {
    ...pin,
    event: { ...pin.event, kind: "proposal" as const, version: 1 },
  };
  const review = {
    ...emptyReview(),
    citations: [before],
    nextCitationNumber: 2,
  };
  const latest = { ...before.event, version: 2, title: "New proposal version" };
  const next = {
    ...review,
    citations: [before, { ...pin, number: 2, event: latest }],
    nextCitationNumber: 3,
  };
  assert.equal(traceReviewSchema.safeParse(next).success, true);
  const result = resolveReviewEvidence(
    next,
    { ...blankAnnotation(curator.id), review },
    curator,
    { ...snapshot, activities: [latest] },
  );
  assert.equal(result.citations[0].event.version, 1);
  assert.equal(result.citations[1].event.version, 2);
  assert.equal(result.citations[1].event.title, "New proposal version");
});
