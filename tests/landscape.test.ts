import test from "node:test";
import assert from "node:assert/strict";
import type { Activity, Snapshot } from "../shared/model";
import type { TraceGroup } from "../shared/trace";
import {
  bandPaths,
  buildLandscape,
  DAY,
  historyRange,
  uniqueEvents,
  weekAround,
} from "../src/landscape/model";
const event = (
  id: string,
  date: string,
  kind: Activity["kind"] = "edit",
  version?: number,
): Activity => ({
  id,
  accountId: "account-a",
  spaceId: "a",
  title: id,
  sourceId: id,
  occurredAt: date,
  kind,
  version,
  attribution: "source",
});
const a = event("multi-space", "2026-09-02T23:59:59Z"),
  b = event("proposal", "2026-09-03T00:00:00Z", "proposal", 1),
  b2 = { ...b, version: 2 };
const groups: TraceGroup[] = [
  {
    id: "a",
    name: "Space A",
    kind: "canonical",
    roles: ["member"],
    events: [a, b, b2],
  },
  { id: "b", name: "Space B", kind: "canonical", roles: [], events: [a] },
  {
    id: "quiet",
    name: "Membership only",
    kind: "canonical",
    roles: ["editor"],
    events: [],
  },
];
const snapshot: Snapshot = {
  version: 2,
  network: "geo-testnet",
  fetchedAt: null,
  curators: [],
  spaces: [],
  memberships: [],
  activities: [],
  proposals: [],
  coverage: [],
  syncErrors: [],
};
const range = {
  start: Date.parse("2026-09-01T00:00:00Z"),
  end: Date.parse("2026-09-08T00:00:00Z"),
};

test("landscape totals count a multi-space event once and preserve proposal versions", () => {
  const model = buildLandscape(groups, snapshot, range, "space");
  assert.equal(model.plottedCount, 3);
  assert.equal(model.rows[0].buckets.flat().length, 3);
  assert.equal(model.rows[1].buckets.flat().length, 1);
  assert.equal(uniqueEvents([a, a, b, b2]).length, 3);
  assert.equal(model.totals[1].length, 1);
  assert.equal(model.totals[2].length, 2);
  assert.equal(model.latestIndex, 2);
  assert.equal(model.daysWithRecords, 2);
});
test("changing contribution grouping retains exact global totals without duplication", () => {
  const model = buildLandscape(groups, snapshot, range, "kind");
  assert.equal(
    model.rows.find((r) => r.id === "edit")?.buckets.flat().length,
    1,
  );
  assert.equal(
    model.rows.find((r) => r.id === "proposal")?.buckets.flat().length,
    2,
  );
  assert.equal(
    model.rows.reduce((n, r) => n + r.buckets.flat().length, 0),
    model.plottedCount,
  );
});
test("empty memberships and undated records remain explicit, without invented activity", () => {
  const model = buildLandscape(
    [
      ...groups,
      {
        id: "unattributed",
        name: "Unknown",
        kind: "Unknown space",
        roles: [],
        events: [event("undated", "invalid-date")],
      },
    ],
    snapshot,
    range,
    "space",
  );
  const quiet = model.rows.find((r) => r.id === "quiet")!;
  assert.equal(quiet.peak, 0);
  assert.equal(quiet.detail, "editor");
  assert.ok(quiet.buckets.every((b) => b.length === 0));
  assert.equal(model.unplaced.length, 1);
  assert.equal(model.plottedCount, 3);
  assert.equal(
    model.rows.find((r) => r.id === "unattributed")?.detail,
    "Source context unavailable",
  );
});
test("week focus stays inside the full window at both boundaries", () => {
  const full = { start: range.start, end: range.start + 31 * DAY };
  for (const day of [full.start, full.start + 15 * DAY, full.end - DAY]) {
    const week = weekAround(day, full);
    assert.ok(week.start >= full.start && week.end <= full.end);
    assert.ok(day >= week.start && day < week.end);
    assert.equal(week.end - week.start, 7 * DAY);
  }
  assert.deepEqual(
    weekAround(range.start, { start: range.start, end: range.start + DAY }),
    { start: range.start, end: range.start + DAY },
  );
});
test("history bounds preserve empty dates and adaptive intervals preserve every dated source", () => {
  const now = Date.parse("2026-09-09T12:00:00Z");
  const full = historyRange([a, b], 0, now);
  assert.equal(full.start, Date.parse("2026-09-02T00:00:00Z"));
  assert.equal(full.end, Date.parse("2026-09-10T00:00:00Z"));
  const year = buildLandscape(
    groups,
    snapshot,
    historyRange([a, b], 365, now),
    "space",
  );
  assert.ok(year.buckets.length <= 90);
  assert.equal(year.plottedCount, 3);
  const week = buildLandscape(
    groups,
    snapshot,
    {
      start: Date.parse("2026-09-03T00:00:00Z"),
      end: Date.parse("2026-09-04T00:00:00Z"),
    },
    "space",
  );
  assert.equal(week.plottedCount, 2);
});
test("empty and single-day bands have finite geometry and never fabricate a positive peak", () => {
  for (const counts of [[], [0], [1], [0, 20, 0, 1, 0]]) {
    const path = bandPaths(counts);
    assert.ok(!/NaN|Infinity/.test(path.area));
    assert.ok(path.area.endsWith("Z"));
  }
  assert.equal(bandPaths([0, 0]).peak, 0);
});
