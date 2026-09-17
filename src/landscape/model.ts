import type { Activity, Snapshot } from "../../shared/model";
import {
  activityLabel,
  citationKey,
  type TraceGroup,
} from "../../shared/trace";

export const DAY = 86_400_000;
export type Grouping = "space" | "kind";
export type TimeRange = { start: number; end: number };
export interface LandscapeRow {
  id: string;
  name: string;
  detail: string;
  color: string;
  events: Activity[];
  buckets: Activity[][];
  peak: number;
}
export const utcDate = (time: number, full = false) =>
  new Intl.DateTimeFormat("en", {
    timeZone: "UTC",
    month: full ? "long" : "short",
    day: "numeric",
    ...(full ? ({ year: "numeric" } as const) : {}),
  }).format(time);
export function uniqueEvents(events: Activity[]) {
  return [...new Map(events.map((e) => [citationKey(e), e])).values()].sort(
    (a, b) =>
      (Date.parse(b.occurredAt) || 0) - (Date.parse(a.occurredAt) || 0) ||
      citationKey(a).localeCompare(citationKey(b)),
  );
}
export const lastRecordedBucket = (buckets: Activity[][]) =>
  buckets.reduce((latest, records, i) => (records.length ? i : latest), 0);
export function historyRange(
  events: Activity[],
  days: number,
  now = Date.now(),
): TimeRange {
  const dates = events
    .map((e) => Date.parse(e.occurredAt))
    .filter((t) => Number.isFinite(t) && t <= now);
  const oldest = dates.length
    ? dates.reduce((a, b) => Math.min(a, b))
    : now - 29 * DAY;
  return {
    start: Math.floor((days ? now - days * DAY : oldest) / DAY) * DAY,
    end: Math.floor(now / DAY) * DAY + DAY,
  };
}
export function weekAround(day: number, range: TimeRange): TimeRange {
  const start = Math.max(
    range.start,
    Math.min(day - 3 * DAY, range.end - 7 * DAY),
  );
  return { start, end: Math.min(range.end, start + 7 * DAY) };
}
export function buildLandscape(
  groups: TraceGroup[],
  snapshot: Snapshot,
  range: TimeRange,
  grouping: Grouping,
) {
  const events = uniqueEvents(groups.flatMap((g) => g.events));
  const span = Math.max(1, Math.ceil((range.end - range.start) / DAY));
  const stepDays =
    span <= 45 ? 1 : span <= 120 ? 2 : span <= 365 ? 7 : Math.ceil(span / 64);
  const step = stepDays * DAY;
  const buckets = Array.from(
    { length: Math.ceil((range.end - range.start) / step) },
    (_, i) => ({
      start: range.start + i * step,
      end: Math.min(range.end, range.start + (i + 1) * step),
    }),
  );
  const place = (rows: Activity[]) => {
    const out: Activity[][] = buckets.map(() => []);
    for (const e of rows) {
      const t = Date.parse(e.occurredAt);
      if (t >= range.start && t < range.end)
        out[Math.floor((t - range.start) / step)]?.push(e);
    }
    return out;
  };
  const spaces = new Map(snapshot.spaces.map((s) => [s.id, s]));
  const kinds: [Activity["kind"], string, string][] = [
    ["edit", "Edits", "#8a739e"],
    ["proposal", "Proposals", "#b18c58"],
    ["governance-vote", "Governance votes", "#638d83"],
    ["entity-vote", "Entity votes", "#758aa8"],
    ["comment", "Comments", "#ad7a87"],
    ["debate", "Debates", "#a33b61"],
    ["ranking", "Rankings", "#829088"],
  ];
  const definitions =
    grouping === "space"
      ? groups.map((g) => ({
          id: g.id,
          name: g.id === "unattributed" ? "Unattributed space" : g.name,
          detail: g.roles.length
            ? g.roles.join(" · ")
            : g.kind === "Unknown space"
              ? "Source context unavailable"
              : "Observed contributions",
          color: spaces.get(g.id)?.color ?? "#9a89a7",
          events: uniqueEvents(g.events),
        }))
      : kinds.map(([id, name, color]) => ({
          id,
          name,
          color,
          detail: activityLabel[id],
          events: events.filter((e) => e.kind === id),
        }));
  const rows: LandscapeRow[] = definitions.map((g) => {
    const counts = place(g.events);
    return {
      ...g,
      buckets: counts,
      peak: Math.max(0, ...counts.map((b) => b.length)),
    };
  });
  const totals = place(events);
  return {
    rows,
    buckets,
    totals,
    events,
    stepDays,
    unplaced: events.filter((e) => !Number.isFinite(Date.parse(e.occurredAt))),
    plottedCount: totals.reduce((sum, bucket) => sum + bucket.length, 0),
    daysWithRecords: new Set(
      totals
        .flat()
        .map((e) => new Date(e.occurredAt).toISOString().slice(0, 10)),
    ).size,
    latestIndex: lastRecordedBucket(totals),
  };
}

/** Monotone eased segments join interval counts without introducing new peaks. */
export function bandPaths(counts: number[], width = 1000, height = 72) {
  const peak = Math.max(0, ...counts),
    center = height / 2,
    amplitude = height * 0.38;
  const points = [
    { x: 0, a: 0 },
    ...counts.map((count, i) => ({
      x: ((i + 0.5) / counts.length) * width,
      a: amplitude * Math.sqrt(count / Math.max(1, peak)),
    })),
    { x: width, a: 0 },
  ];
  const side = (reverse: boolean) => {
    const list = reverse ? [...points].reverse() : points;
    let d = `${reverse ? "L" : "M"}${list[0].x},${center}`;
    for (let i = 1; i < list.length; i++) {
      const before = list[i - 1],
        p = list[i],
        middle = (before.x + p.x) / 2;
      d += ` C${middle},${center + (reverse ? before.a : -before.a)} ${middle},${center + (reverse ? p.a : -p.a)} ${p.x},${center + (reverse ? p.a : -p.a)}`;
    }
    return d;
  };
  return { area: `${side(false)} ${side(true)} Z`, ridge: side(false), peak };
}
