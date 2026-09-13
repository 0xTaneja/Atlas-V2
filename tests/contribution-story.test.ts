import test from "node:test";
import assert from "node:assert/strict";
import {
  activityPeriods,
  inPeriod,
  uniqueActivity,
} from "../shared/contribution-story";
import type { Activity } from "../shared/model";
const now = Date.parse("2026-09-10T18:00:00Z");
const event = (
  id: string,
  at: string,
  extra: Partial<Activity> = {},
): Activity => ({
  id,
  sourceId: id,
  accountId: "a",
  spaceId: null,
  kind: "edit",
  occurredAt: at,
  title: id,
  attribution: "source",
  ...extra,
});
test("contribution periods retain quiet dates, exclude unknown/future/out-of-window dates, and conserve actions", () => {
  const rows = [
    event("start", "2026-09-03T19:00:00Z"),
    event("today", "2026-09-10T17:59:00Z"),
    event("unknown", ""),
    event("future", "2026-09-11T00:00:00Z"),
    event("old", "2026-09-03T17:00:00Z"),
  ];
  const bins = activityPeriods(rows, 7, now);
  assert.equal(bins.length, 8);
  assert.deepEqual(
    bins.flatMap((p) => p.events.map((e) => e.id)),
    ["start", "today"],
  );
  assert.equal(bins.filter((p) => !p.events.length).length, 6);
  for (const bin of bins) for (const e of bin.events) assert(inPeriod(e, bin));
});
test("contribution totals deduplicate shared source rows while retaining proposal versions", () => {
  const a = event("p", "2026-09-09T00:00:00Z", {
    kind: "proposal",
    version: 1,
  });
  const b = { ...a, version: 2 };
  assert.equal(uniqueActivity([a, a, b]).length, 2);
  assert.equal(
    activityPeriods([a, a, b], 7, now).flatMap((p) => p.events).length,
    2,
  );
});
test("all-history bins stay bounded without dropping older contributions or creating activity", () => {
  const bins = activityPeriods(
    [
      event("old", "2020-01-01T00:00:00Z"),
      event("new", "2026-09-10T17:00:00Z"),
    ],
    0,
    now,
  );
  assert(bins.length <= 36);
  assert.equal(bins.flatMap((p) => p.events).length, 2);
  const empty = activityPeriods([], 30, now);
  assert(empty.length > 1);
  assert(empty.every((p) => p.events.length === 0));
  assert(
    !inPeriod(event("end", new Date(empty[0].end).toISOString()), empty[0]),
  );
});
