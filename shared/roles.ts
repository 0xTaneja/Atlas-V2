import type { Activity, Annotation, Curator, Snapshot } from "./model";
import { normalizeRole } from "./model";
import { seasonOf, type Season } from "./seasons";

/** Roles Atlas observes for a person rather than asks a reviewer to assign:
 * their curator season, whether they took part in a Geo debate, whether they
 * edit a tracked space, and whether Geo lists them on its team. */
export type CommunityRoles = {
  season: Season | null;
  debater: boolean;
  debates: number;
  editor: boolean;
  geoTeam: boolean;
};
export const COMMUNITY_ROLE_FILTERS = {
  s1: "Season 1 curator",
  s2: "Season 2 curator",
  debater: "Debater",
  editor: "Space editor",
} as const;
export type CommunityRoleFilter = keyof typeof COMMUNITY_ROLE_FILTERS;

export function communityRoles(
  curator: Curator,
  snapshot: Snapshot,
  events: Activity[],
  firstObserved: string | null,
): CommunityRoles {
  const ids = new Set(curator.accountIds);
  const debates = new Set(
    events
      .filter((e) => e.kind === "debate" && e.accountId && ids.has(e.accountId))
      .map((e) => e.sourceId),
  ).size;
  return {
    season: seasonOf(curator, firstObserved),
    debater: debates > 0,
    debates,
    editor: snapshot.memberships.some(
      (m) => m.role === "editor" && ids.has(m.accountId),
    ),
    geoTeam: !!curator.geoProfile?.geoTeam,
  };
}
export function hasCommunityRole(
  roles: CommunityRoles,
  filter: CommunityRoleFilter | "",
) {
  switch (filter) {
    case "s1":
    case "s2":
      return roles.season === filter;
    case "debater":
      return roles.debater;
    case "editor":
      return roles.editor;
    default:
      return true;
  }
}
/** The Geo team filter: Geo's own list is public; the four assigned roles are
 * private reviewer data, so for a visitor such a filter is ignored. */
export function matchesGeoTeam(
  filter: string,
  roles: Pick<CommunityRoles, "geoTeam">,
  annotation: Annotation | undefined,
  editor: boolean,
) {
  if (!filter) return true;
  if (filter === "geo") return roles.geoTeam;
  return !editor || normalizeRole(annotation?.internalRole) === filter;
}
