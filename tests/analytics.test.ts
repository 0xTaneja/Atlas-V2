import test from "node:test";
import assert from "node:assert/strict";
import {
  activityStatus,
  buildAnalytics,
  contributionCohorts,
  curatorMilestones,
  DAY,
  defaultAnalyticsFilters,
  engagementStats,
  followerCount,
  governanceReport,
  percentChange,
  proposalStatus,
  spaceHealth,
} from "../shared/analytics";
import {
  blankAnnotation,
  displayedTier,
  tierForRating,
  type Activity,
  type Curator,
  type Proposal,
  type Snapshot,
} from "../shared/model";
import { emptyReview, proposalEvent } from "../shared/trace";
import {
  resolveReviewEvidence,
  reviewSchema,
  traceReviewSchema,
} from "../shared/review-schema";
import { geoProposalUrl } from "../shared/spaces";
import { curatorActivity, indexActivity } from "../shared/trace";
import {
  curatorContextIndex,
  emptyDirectoryFilters,
  filterCurators,
} from "../shared/curator-context";

const now = Date.parse("2026-09-16T12:00:00.000Z");
const at = (age: number) => new Date(now - age * DAY).toISOString();
const curator = (id: string, accountIds = [id]): Curator => ({
  id,
  accountIds,
  legacyIds: [],
  name: id,
  description: "",
  avatar: "",
  skills: [],
  identity: "resolved",
  directory: "listed",
});
const event = (
  id: string,
  age: number,
  accountId = "a",
  extra: Partial<Activity> = {},
): Activity => ({
  id,
  sourceId: id,
  title: id,
  kind: "edit",
  accountId,
  spaceId: "s",
  occurredAt: at(age),
  attribution: "source",
  ...extra,
});
const snapshot = (events: Activity[], people = [curator("a")]): Snapshot => ({
  version: 2,
  network: "geo-testnet",
  fetchedAt: at(0),
  syncErrors: [],
  coverage: [],
  curators: people,
  spaces: [
    {
      id: "s",
      name: "Science",
      kind: "canonical",
      color: "#286e68",
      description: "",
      memberCount: 1,
      editorCount: 1,
    },
    {
      id: "t",
      name: "Technology",
      kind: "canonical",
      color: "#667788",
      description: "",
      memberCount: 1,
      editorCount: 1,
    },
  ],
  memberships: [],
  activities: events,
  proposals: [],
});
const proposal = (id: string, extra: Partial<Proposal> = {}): Proposal => ({
  id,
  accountId: "a",
  spaceId: "s",
  name: id,
  version: 1,
  createdAt: at(15),
  executedAt: null,
  unexecutableAt: null,
  mode: "MAJORITY",
  yes: "1",
  no: "0",
  abstain: "0",
  startsAt: at(14),
  endsAt: at(7),
  actions: [],
  ...extra,
});

test("comparisons partition exact boundaries and ignore invalid, future and duplicate events", () => {
  const a = event("one", 1),
    s = snapshot([
      a,
      a,
      event("boundary", 30),
      event("old-boundary", 60),
      event("future", -1),
      event("invalid", 1, "a", { occurredAt: "bad" }),
    ]);
  const d = buildAnalytics(s, 30, defaultAnalyticsFilters, now);
  assert.deepEqual(
    d.current.map((e) => e.id),
    ["one"],
  );
  assert.deepEqual(
    d.previous.map((e) => e.id),
    ["boundary"],
  );
  assert.equal(d.history.length, 3);
  assert.equal(d.rows[0].activeDays, 1);
});
test("person counts exclude aliases and shared account ambiguity across the whole source", () => {
  const s = snapshot(
    [
      event("a", 1),
      event("b", 1, "b"),
      event("x", 1, "shared"),
      event("u", 1, "unknown"),
    ],
    [
      curator("a"),
      { ...curator("alias", ["a"]), duplicateOf: "a", directory: "archived" },
      curator("b"),
      curator("x", ["shared"]),
      { ...curator("outside", ["shared"]), directory: "review" },
    ],
  );
  const d = buildAnalytics(s, 30, defaultAnalyticsFilters, now);
  assert.equal(d.current.length, 2);
  assert.equal(d.ambiguousAccounts, 1);
  assert.equal(d.rows.filter((r) => r.current.length).length, 2);
  assert.equal(
    d.rows.some((r) => r.curator.id === "alias"),
    false,
  );
});
test("space and typed attribution filters preserve one event and do not invent ownership", () => {
  const e = event("multi", 1, "a", {
    spaceIds: ["s", "t"],
    observedKinds: ["comment", "ranking"],
  });
  const s = snapshot([e]);
  assert.equal(
    buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, space: "t", kind: "comment" },
      now,
    ).current.length,
    1,
  );
  assert.equal(
    buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, space: "elsewhere" },
      now,
    ).current.length,
    0,
  );
  const d = buildAnalytics(s, 30, defaultAnalyticsFilters, now),
    health = spaceHealth(s, d);
  assert.equal(d.current.length, 1);
  assert.equal(
    health.reduce((n, h) => n + h.current, 0),
    2,
  );
});
test("proposal versions remain separate evidence, current proposal synthesis never duplicates a source", () => {
  const p = proposal("p"),
    first = proposalEvent(p),
    next = proposalEvent({ ...p, version: 2 });
  const s = { ...snapshot([first, next]), proposals: [{ ...p, version: 2 }] };
  const d = buildAnalytics(s, 30, defaultAnalyticsFilters, now);
  assert.equal(d.current.length, 2);
  assert.equal(governanceReport(s, d, 30, "all", now).proposals.length, 1);
});
test("change categories distinguish first-observed, returned, quieter and volume changes", () => {
  const s = snapshot(
    [
      event("new", 1, "new"),
      event("return-old", 95, "return"),
      event("return-now", 2, "return"),
      event("quiet", 40, "quiet"),
      event("inc-old", 40, "inc"),
      event("inc1", 2, "inc"),
      event("inc2", 1, "inc"),
    ],
    [...["new", "return", "quiet", "inc"].map((id) => curator(id))],
  );
  const d = buildAnalytics(s, 30, defaultAnalyticsFilters, now);
  assert.deepEqual(
    Object.fromEntries(d.rows.map((r) => [r.curator.id, r.change])),
    {
      new: "first-observed",
      return: "returned",
      quiet: "quieter",
      inc: "increased",
    },
  );
});
test("all-history expands the stream but keeps a bounded 90-day comparison", () => {
  const d = buildAnalytics(
    snapshot([event("ancient", 500), event("recent", 1)]),
    0,
    defaultAnalyticsFilters,
    now,
  );
  assert.equal(d.visible.length, 2);
  assert.equal(d.comparisonDays, 90);
  assert.equal(d.current.length, 1);
});
test("retention waits for the entire window and excludes later actions from earlier returns", () => {
  const s = snapshot(
    [
      event("a-first", 14),
      event("a-boundary", 7),
      event("b-first", 13, "b"),
      event("b-return", 1, "b"),
      event("c-first", 20, "c"),
      event("c-late", 1, "c"),
    ],
    [curator("a"), curator("b"), curator("c")],
  );
  const cohorts = contributionCohorts(
    buildAnalytics(s, 30, defaultAnalyticsFilters, now).rows,
    now,
  );
  const windows = cohorts.map((c) => c.windows[0]);
  assert.equal(
    windows.reduce((n, w) => n + w.eligible.length, 0),
    2,
  );
  assert.equal(
    windows.reduce((n, w) => n + w.returned.length, 0),
    1,
  );
  assert.equal(
    windows.reduce((n, w) => n + w.pending, 0),
    1,
  );
  assert.equal(windows.flatMap((w) => w.returned)[0].curator.id, "a");
});
test("retention anchors to first matching space activity and groups weeks in UTC", () => {
  const s = snapshot([
    event("first-other", 100, "a", { spaceId: "t" }),
    event("first-s", 20),
    event("return-s", 10),
  ]);
  const d = buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, space: "s" },
      now,
    ),
    c = contributionCohorts(d.rows, now)[0];
  assert.equal(d.rows[0].first?.id, "first-s");
  assert.equal(new Date(c.week).getUTCDay(), 1);
  assert.equal(c.windows[0].returned.length, 1);
});
test("stale snapshots stop the retention observation clock", () => {
  const s = {
    ...snapshot([event("first", 20), event("later", 1)]),
    fetchedAt: at(10),
  };
  const d = buildAnalytics(s, 30, defaultAnalyticsFilters, now),
    w = contributionCohorts(d.rows, d.asOf)[0].windows[0];
  assert.equal(d.stale, true);
  assert.equal(d.history.length, 1);
  assert.equal(w.eligible.length, 0);
});
test("automatic activity labels preserve unknown states and never assign risk", () => {
  const c = curator("a"),
    s = snapshot([event("recent", 1)]);
  assert.equal(activityStatus(c, s.activities, s, now), "active");
  const old = snapshot([event("old", 91)]);
  assert.equal(activityStatus(c, [event("boundary", 90)], s, now), "active");
  assert.equal(activityStatus(c, [event("in-window", 45)], s, now), "active");
  assert.equal(activityStatus(c, old.activities, old, now), "inactive");
  assert.equal(activityStatus(c, [], s, now), "unknown");
  assert.equal(
    activityStatus(c, s.activities, { ...s, fetchedAt: at(3) }, now),
    "unknown",
  );
  assert.equal(
    activityStatus(
      c,
      old.activities,
      { ...old, syncErrors: ["Geo unavailable"] },
      now,
    ),
    "unknown",
  );
  assert.equal(activityStatus(c, [event("future", -1)], s, now), "unknown");
  assert.equal(blankAnnotation(c.id).riskState, "none");
});
test("milestones use unique days, explicit multi-space attribution and source-backed returns", () => {
  const events = [
    event("first", 100),
    event("same-day", 100),
    event("second", 99, "a", { spaceId: "t" }),
    event("third", 98, "a", { spaceId: "u" }),
    event("returned", 1),
  ];
  const m = curatorMilestones(events, now);
  assert.equal(m.find((m) => m.id === "repeat")?.event.id, "third");
  assert.equal(m.find((m) => m.id === "breadth")?.event.id, "third");
  assert.equal(m.find((m) => m.id === "return")?.event.id, "returned");
  assert.equal(m.filter((m) => m.id === "first").length, 1);
});
test("governance reports do not mistake ended voting for rejection or infer voter counts", () => {
  const ended = proposal("ended"),
    scheduled = proposal("scheduled", { startsAt: at(-1), endsAt: at(-7) }),
    executed = proposal("done", { executedAt: at(10) }),
    failed = proposal("failed", { unexecutableAt: at(5) });
  const s = {
    ...snapshot([]),
    proposals: [ended, scheduled, executed, failed],
  };
  const r = governanceReport(
    s,
    buildAnalytics(s, 30, defaultAnalyticsFilters, now),
    30,
    "all",
    now,
  );
  assert.equal(proposalStatus(ended, now), "Voting ended");
  assert.equal(proposalStatus(scheduled, now), "Scheduled");
  assert.equal(r.executed.length, 1);
  assert.equal(r.medianDays, 5);
  assert.equal(r.states.get("Unexecutable")?.length, 1);
});
test("governance scope and dates do not include other populations or future proposals", () => {
  const s = {
    ...snapshot([]),
    proposals: [
      proposal("ok"),
      proposal("future", { createdAt: at(-1) }),
      proposal("outside", { accountId: "unknown" }),
      proposal("old", { createdAt: at(100) }),
    ],
  };
  const r = governanceReport(
    s,
    buildAnalytics(s, 30, defaultAnalyticsFilters, now),
    30,
    "all",
    now,
  );
  assert.deepEqual(
    r.proposals.map((p) => p.id),
    ["ok"],
  );
});
test("follower filtering treats unknown separately from a recorded zero", () => {
  const a = {
      ...curator("a"),
      profileContext: {
        source: "Original Atlas" as const,
        links: [
          { platform: "x" as const, url: "https://x.com/a", followers: 0 },
        ],
      },
    },
    b = {
      ...curator("b"),
      profileContext: {
        source: "Original Atlas" as const,
        links: [
          { platform: "x" as const, url: "https://x.com/b", followers: 1200 },
        ],
      },
    },
    c = curator("c");
  const s = snapshot([], [a, b, c]),
    index = curatorContextIndex(s, []);
  assert.equal(followerCount(a), 0);
  assert.equal(followerCount(c), null);
  assert.deepEqual(
    filterCurators(
      s,
      index,
      { ...emptyDirectoryFilters, followers: "1000" },
      [],
      false,
    ).map((c) => c.id),
    ["b"],
  );
  assert.deepEqual(
    filterCurators(
      s,
      index,
      { ...emptyDirectoryFilters, followers: "unknown" },
      [],
      false,
    ).map((c) => c.id),
    ["c"],
  );
});
test("new roles and review workflow validate without changing legacy backups or evidence", () => {
  for (const internalRole of ["s1-curator", "debater"]) {
    const {
      curatorId,
      updatedAt,
      updatedBy,
      provenance,
      conflicts,
      ...fields
    } = blankAnnotation("a");
    const review = {
      ...emptyReview(),
      windowDays: 180,
      workflow: {
        owner: "Reviewer",
        priority: "high" as const,
        dueAt: at(-2),
        reason: "Review contribution change",
      },
    };
    assert.equal(
      reviewSchema.safeParse({ ...fields, internalRole, review }).success,
      true,
    );
    const resolved = resolveReviewEvidence(
      review,
      blankAnnotation("a"),
      curator("a"),
      snapshot([]),
    );
    assert.deepEqual(resolved.workflow, review.workflow);
  }
  assert.equal(
    traceReviewSchema.safeParse({
      ...emptyReview(),
      workflow: { owner: "x", priority: "fake", dueAt: null, reason: "" },
    }).success,
    false,
  );
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(tierForRating), [
    "",
    "copper",
    "copper",
    "silver",
    "gold",
    "platinum",
  ]);
  const old = { ...blankAnnotation("a"), rating: 5, tier: "gold" as const };
  assert.equal(displayedTier(old), "platinum");
  assert.equal(old.tier, "gold");
});
test("proposal URLs target Geo governance with an encoded proposal query", () => {
  const url = new URL(geoProposalUrl("space-1", "p?&1"));
  assert.equal(url.pathname, "/space/space-1/governance");
  assert.equal(url.searchParams.get("proposalId"), "p?&1");
});

test("profile history and analytics use the same cutoff, parsed times and source versions", () => {
  const s = snapshot([
    event("old", 30),
    event("fresh", 1),
    event("future", -1),
    event("bad", 1, "a", { occurredAt: "invalid" }),
    event("offset", 1, "a", { occurredAt: "2026-09-15T23:30:00-10:00" }),
  ]);
  const report = buildAnalytics(s, 30, defaultAnalyticsFilters, now);
  assert.deepEqual(
    curatorActivity(s.curators[0], indexActivity(s), 30, now).map((e) => e.id),
    report.current.map((e) => e.id),
  );
  assert.equal(report.rows[0].last?.id, "offset");
  assert.equal(
    buildAnalytics(
      { ...s, fetchedAt: "invalid" },
      30,
      defaultAnalyticsFilters,
      now,
    ).stale,
    true,
  );
});
test("governance chooses the latest proposal version independently of source ordering", () => {
  const s = {
    ...snapshot([]),
    proposals: [
      proposal("p", { version: 2, executedAt: at(2) }),
      proposal("p", { version: 1 }),
    ],
  };
  const report = governanceReport(
    s,
    buildAnalytics(s, 30, defaultAnalyticsFilters, now),
    30,
    "all",
    now,
  );
  assert.equal(report.proposals.length, 1);
  assert.equal(report.executed[0].version, 2);
});

test("engagement windows count distinct people at exact boundaries and compare equal windows", () => {
  const s = snapshot(
    [
      event("today-a1", 0.5, "a"),
      event("today-a2", 0.25, "a"),
      event("edge-in", 1, "b"),
      event("edge-out", 1.0001, "b"),
      event("week-c", 6.5, "c"),
      event("prev-week-d", 10, "d"),
      event("future", -1, "e"),
      event("month-e", 25, "e"),
    ],
    ["a", "b", "c", "d", "e"].map((id) => curator(id)),
  );
  const stats = engagementStats(
    buildAnalytics(s, 30, defaultAnalyticsFilters, now),
  );
  const [day, week, month] = stats.tiles;
  // An action exactly 24 hours old belongs to the previous (start, end] window.
  assert.deepEqual(day.people, ["a"]);
  assert.equal(day.actions, 2);
  assert.equal(day.previousPeople, 1);
  assert.deepEqual(week.people.sort(), ["a", "b", "c"]);
  assert.equal(week.previousPeople, 1);
  assert.deepEqual(month.people.sort(), ["a", "b", "c", "d", "e"]);
  assert.equal(stats.directoryPeople, 5);
  assert.equal(stats.monthShare, 1);
  assert.equal(
    stats.states["first-observed"] + stats.states.returned > 0,
    true,
  );
});
test("engagement series partition the same events as the tiles and never double count a person", () => {
  const s = snapshot(
    [
      event("a1", 0.1, "a"),
      event("a2", 0.2, "a"),
      event("b1", 0.3, "b"),
      event("a3", 2.5, "a"),
      event("b2", 8, "b"),
    ],
    [curator("a"), curator("b")],
  );
  const stats = engagementStats(
    buildAnalytics(s, 30, defaultAnalyticsFilters, now),
  );
  assert.equal(stats.daily.length, 30);
  assert.equal(stats.daily.at(-1)!.people, 2);
  assert.equal(stats.daily.at(-1)!.actions, 3);
  assert.equal(stats.daily.at(-3)!.people, 1);
  assert.equal(
    stats.daily.reduce((n, b) => n + b.actions, 0),
    5,
  );
  assert.equal(stats.weekly.at(-1)!.people, 2);
  assert.equal(stats.weekly.at(-2)!.people, 1);
  assert.equal(stats.weekly.at(-1)!.end, now);
  assert.equal(stats.weekly.at(-1)!.start, now - 7 * DAY);
});
test("engagement excludes aliases and shared accounts and honours space filters", () => {
  const shared = snapshot(
    [
      event("x", 0.5, "shared"),
      event("y", 0.5, "solo", { spaceId: "t" }),
      event("z", 0.5, "solo"),
    ],
    [
      curator("one", ["shared"]),
      curator("two", ["shared"]),
      curator("solo"),
      { ...curator("alias", ["alias-account"]), duplicateOf: "solo" },
    ],
  );
  const all = engagementStats(
    buildAnalytics(shared, 30, defaultAnalyticsFilters, now),
  );
  assert.deepEqual(all.tiles[0].people, ["solo"]);
  assert.equal(all.tiles[0].actions, 2);
  const scoped = engagementStats(
    buildAnalytics(shared, 30, { ...defaultAnalyticsFilters, space: "t" }, now),
  );
  assert.equal(scoped.tiles[0].actions, 1);
});
test("engagement handles empty history and reports no percentage without a baseline", () => {
  const stats = engagementStats(
    buildAnalytics(
      snapshot([], [curator("a")]),
      90,
      defaultAnalyticsFilters,
      now,
    ),
  );
  assert.deepEqual(
    stats.tiles.map((t) => t.people.length),
    [0, 0, 0],
  );
  assert.equal(stats.daily.length, 90);
  assert.equal(stats.monthShare, 0);
  assert.equal(
    engagementStats(
      buildAnalytics(snapshot([], []), 30, defaultAnalyticsFilters, now),
    ).monthShare,
    null,
  );
  assert.equal(percentChange(5, 0), null);
  assert.equal(percentChange(15, 10), 50);
  assert.equal(percentChange(0, 10), -100);
});
