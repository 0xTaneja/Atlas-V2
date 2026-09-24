import type { Annotation, Curator, Snapshot } from "./model";

/** Curator seasons split on when a person joined Geo. Season 2 began on 15 August 2026. */
export const SEASON_CUTOFF = "2026-08-15T00:00:00.000Z";
export type Season = "s1" | "s2";
export const SEASON_LABELS: Record<Season, string> = {
  s1: "Season 1 curators",
  s2: "Season 2 curators",
};
/** Roles that belong on both season pages regardless of join date. */
const CORE_ROLES = new Set([
  "core-team",
  "core-devs",
  "content-editors",
  "content-devs",
]);

/** Geo's profile creation time is what Geo shows as "Joined". A person without a
 * profile falls back to their earliest observed contribution; with neither, the
 * season is unknown and the person is shown in Season 1 with that caveat. */
export function joinedAt(
  curator: Curator,
  firstObserved: string | null,
): { at: string | null; source: "profile" | "activity" | "unknown" } {
  const profile = Date.parse(curator.geoProfile?.joinedAt ?? "");
  if (Number.isFinite(profile))
    return { at: curator.geoProfile!.joinedAt, source: "profile" };
  const observed = Date.parse(firstObserved ?? "");
  if (Number.isFinite(observed)) return { at: firstObserved, source: "activity" };
  return { at: null, source: "unknown" };
}
export function seasonOf(
  curator: Curator,
  firstObserved: string | null,
): Season | null {
  const { at } = joinedAt(curator, firstObserved);
  if (!at) return null;
  return Date.parse(at) < Date.parse(SEASON_CUTOFF) ? "s1" : "s2";
}
/** Space editors and the Geo team stay visible on every season page. Private
 * team roles count only for signed-in editors, who receive annotations. */
export function onEverySeason(
  curator: Curator,
  snapshot: Snapshot,
  annotation?: Annotation,
) {
  return (
    !!curator.geoProfile?.geoTeam ||
    snapshot.memberships.some(
      (m) => m.role === "editor" && curator.accountIds.includes(m.accountId),
    ) ||
    (!!annotation && CORE_ROLES.has(annotation.internalRole))
  );
}
export function inSeason(
  curator: Curator,
  season: Season,
  snapshot: Snapshot,
  firstObserved: string | null,
  annotation?: Annotation,
) {
  if (onEverySeason(curator, snapshot, annotation)) return true;
  return (seasonOf(curator, firstObserved) ?? "s1") === season;
}
