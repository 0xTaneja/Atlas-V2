import type { Activity } from "./model";
import { citationKey } from "./trace";

const DAY = 86400000;
export type ActivityPeriod = { start: number; end: number; events: Activity[] };
export function uniqueActivity(events: Activity[]) {
  return [...new Map(events.map((e) => [citationKey(e), e])).values()].sort(
    (a, b) => b.occurredAt.localeCompare(a.occurredAt),
  );
}
/** Calendar-aligned bins cover the selected history, including quiet periods.
 * Unknown/future timestamps never create activity in a displayed period. */
export function activityPeriods(
  events: Activity[],
  days: number,
  now = Date.now(),
  columns = 36,
): ActivityPeriod[] {
  const dated = uniqueActivity(events).filter(
    (e) =>
      Number.isFinite(Date.parse(e.occurredAt)) &&
      Date.parse(e.occurredAt) <= now,
  );
  const earliest = days
    ? now - days * DAY
    : Math.min(now, ...dated.map((e) => Date.parse(e.occurredAt)));
  const start = Math.floor(earliest / DAY) * DAY;
  const end = (Math.floor(now / DAY) + 1) * DAY;
  const step =
    Math.max(1, Math.ceil((end - start) / DAY / Math.max(1, columns))) * DAY;
  const periods: ActivityPeriod[] = [];
  for (let at = start; at < end; at += step)
    periods.push({ start: at, end: Math.min(end, at + step), events: [] });
  for (const event of dated) {
    const time = Date.parse(event.occurredAt);
    if (time < earliest) continue;
    periods[Math.floor((time - start) / step)]?.events.push(event);
  }
  return periods;
}
export function inPeriod(
  event: Activity,
  period: Pick<ActivityPeriod, "start" | "end">,
) {
  const time = Date.parse(event.occurredAt);
  return time >= period.start && time < period.end;
}
export function periodLabel(period: Pick<ActivityPeriod, "start" | "end">) {
  const date = (n: number) =>
    new Date(n).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return period.end - period.start <= DAY
    ? date(period.start)
    : `${date(period.start)}–${date(period.end - 1)}`;
}
