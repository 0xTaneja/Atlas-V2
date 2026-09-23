import { snapshotTime, validEvents } from "../../shared/analytics";
import { activityPeriods } from "../../shared/contribution-story";
import type { Snapshot } from "../../shared/model";

const DAY = 86400000;

/** Headline figures for the landing page. They follow the Community pulse rules:
 * listed directory records only, version-aware deduplication, and windows that end
 * at the source snapshot rather than at the current time. */
export type LandingFigures = {
  people: number;
  contributors: number;
  recent: number;
  contributions: number;
  proposals: number;
  spaces: number;
  rhythm: number[];
  asOf: string | null;
};

export const WINDOW_DAYS = 90;

export function landingFigures(snapshot: Snapshot): LandingFigures {
  const asOf = snapshotTime(snapshot);
  const listed = snapshot.curators.filter(
    (c) => (c.directory ?? "listed") === "listed",
  );
  const accounts = new Set(listed.flatMap((c) => c.accountIds));
  const observed = validEvents(
    snapshot.activities.filter((e) => e.accountId && accounts.has(e.accountId)),
    asOf,
  );
  const since = asOf - WINDOW_DAYS * DAY;
  const recent = observed.filter((e) => Date.parse(e.occurredAt) > since);
  const active = new Set(recent.map((e) => e.accountId));
  return {
    people: listed.length,
    contributors: listed.filter((c) =>
      c.accountIds.some((id) => active.has(id)),
    ).length,
    recent: recent.length,
    contributions: observed.length,
    proposals: new Set(snapshot.proposals.map((p) => p.id)).size,
    spaces: snapshot.spaces.filter((s) => s.kind === "canonical").length,
    rhythm: activityPeriods(recent, WINDOW_DAYS, asOf, 30).map(
      (p) => p.events.length,
    ),
    asOf: snapshot.fetchedAt,
  };
}

export const snapshotDate = (at: string | null) =>
  at
    ? new Date(at).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : null;
