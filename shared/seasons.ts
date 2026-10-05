import type { Annotation, Curator } from "./model";
import { GEO_TEAM_ROLES } from "./model";

/** Curator seasons split on when a person joined Geo. Season 2 began on 15 August 2026. */
export const SEASON_CUTOFF = "2026-08-15T00:00:00.000Z";
export type Season = "s1" | "s2";
/** The three people pages. Geo's own people are contributors, not curators,
 * so the groups never overlap: a Geo team member is never a Season 1 or 2 curator. */
export type PeopleGroup = Season | "geo";
export const GROUP_LABELS: Record<PeopleGroup, string> = {
  s1: "Season 1 curators",
  s2: "Season 2 curators",
  geo: "Geo contributors",
};
export const SEASON_LABELS: Record<Season, string> = {
  s1: GROUP_LABELS.s1,
  s2: GROUP_LABELS.s2,
};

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
/** Geo contributors: people on Geo's public team list and, for signed-in
 * editors, people with an assigned Geo team role. Visitors see the public list. */
export function isGeoContributor(curator: Curator, annotation?: Annotation) {
  return (
    !!curator.geoProfile?.geoTeam ||
    (!!annotation && annotation.internalRole in GEO_TEAM_ROLES)
  );
}
export function peopleGroup(
  curator: Curator,
  firstObserved: string | null,
  annotation?: Annotation,
): PeopleGroup {
  if (isGeoContributor(curator, annotation)) return "geo";
  return seasonOf(curator, firstObserved) ?? "s1";
}
export function inGroup(
  curator: Curator,
  group: PeopleGroup,
  firstObserved: string | null,
  annotation?: Annotation,
) {
  return peopleGroup(curator, firstObserved, annotation) === group;
}
