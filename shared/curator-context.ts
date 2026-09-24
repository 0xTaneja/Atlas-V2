import type { Activity, Annotation, Curator, Snapshot } from "./model";
import { citationKey, eventSpaces, proposalEvent } from "./trace";
import { activityStatusFromLast, followerCount } from "./analytics";
import { displayedTier, normalizeStatus } from "./model";
import {
  communityRoles,
  hasCommunityRole,
  matchesGeoTeam,
  type CommunityRoleFilter,
} from "./roles";

export const TOPICS: Record<string, string> = {
  "Geo Builders": "#c77d49",
  "Research & Science": "#43828b",
  "Crypto & Web3": "#8e70a9",
  "Writing & Content": "#b96c7b",
  "Design & Product": "#4d8a81",
  "Engineering & AI": "#788b54",
  "Community & Education": "#b7a04e",
  "Business & Strategy": "#638ea5",
  Generalists: "#89929a",
};
export const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export const curatorSearchText = (c: Curator) =>
  normalize(
    [
      c.name,
      c.id,
      c.description,
      ...c.skills,
      ...c.accountIds,
      c.profileContext?.topic,
      ...(c.profileContext?.links.map((l) => l.url) ?? []),
    ]
      .filter(Boolean)
      .join(" "),
  );
export function matchesCurator(c: Curator, query: string) {
  const haystack = curatorSearchText(c);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}
export function curatorContextIndex(snapshot: Snapshot, events: Activity[]) {
  const byAccount = new Map<string, Curator[]>();
  const data = new Map<
    string,
    { events: Activity[]; spaces: Set<string>; last: string | null }
  >();
  for (const c of snapshot.curators) {
    data.set(c.id, { events: [], spaces: new Set(), last: null });
    for (const id of c.accountIds)
      byAccount.set(id, [...(byAccount.get(id) ?? []), c]);
  }
  const seen = new Map<string, Set<string>>();
  for (const e of events)
    for (const c of e.accountId ? (byAccount.get(e.accountId) ?? []) : []) {
      const row = data.get(c.id)!,
        keys = seen.get(c.id) ?? new Set();
      if (!keys.has(citationKey(e))) {
        row.events.push(e);
        keys.add(citationKey(e));
        seen.set(c.id, keys);
      }
    }
  for (const e of [
    ...snapshot.activities,
    ...snapshot.proposals.map(proposalEvent),
  ])
    for (const c of e.accountId ? (byAccount.get(e.accountId) ?? []) : []) {
      const row = data.get(c.id)!;
      if (
        Number.isFinite(Date.parse(e.occurredAt)) &&
        Date.parse(e.occurredAt) <= Date.now() &&
        (!row.last || Date.parse(e.occurredAt) > Date.parse(row.last))
      )
        row.last = e.occurredAt;
    }
  for (const membership of snapshot.memberships)
    for (const c of byAccount.get(membership.accountId) ?? [])
      data.get(c.id)!.spaces.add(membership.spaceId);
  for (const row of data.values())
    row.events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  return data;
}
export type DirectoryFilters = {
  query: string;
  topic: string;
  skill: string;
  space: string;
  activity: string;
  social: string;
  status: string;
  tier: string;
  /** Geo team: `geo` is Geo's public list; a role key is a reviewer assignment. */
  team: string;
  rating: string;
  directory?: string;
  followers?: string;
  activityStatus?: string;
  /** Contribution type, as on Activity; narrows the events behind each card. */
  kind?: string;
  /** Observed community role: season, debater or space editor. */
  role?: CommunityRoleFilter | "";
};
export const emptyDirectoryFilters: DirectoryFilters = {
  query: "",
  topic: "",
  skill: "",
  space: "",
  activity: "all",
  social: "",
  status: "",
  tier: "",
  team: "",
  rating: "",
  directory: "listed",
  followers: "",
  activityStatus: "",
  kind: "all",
  role: "",
};
export function filterCurators(
  snapshot: Snapshot,
  index: ReturnType<typeof curatorContextIndex>,
  filters: DirectoryFilters,
  annotations: Annotation[],
  editor: boolean,
  /** All-history events and earliest observation per person, for observed roles. */
  history?: {
    events: (c: Curator) => Activity[];
    firstObserved: (c: Curator) => string | null;
  },
) {
  const byId = new Map(
    (editor ? annotations : []).map((a) => [a.curatorId, a]),
  );
  const rolesOf = (c: Curator) =>
    communityRoles(
      c,
      snapshot,
      history?.events(c) ?? index.get(c.id)!.events,
      history?.firstObserved(c) ?? null,
    );
  return snapshot.curators.filter((c) => {
    const row = index.get(c.id)!,
      a = byId.get(c.id);
    const roles = filters.role || filters.team ? rolesOf(c) : null;
    return (
      (!filters.role || hasCommunityRole(roles!, filters.role)) &&
      matchesGeoTeam(filters.team, roles ?? { geoTeam: false }, a, editor) &&
      (!filters.directory ||
        filters.directory === "all" ||
        (c.directory ?? "listed") === filters.directory) &&
      matchesCurator(c, filters.query) &&
      (!filters.topic || c.profileContext?.topic === filters.topic) &&
      (!filters.skill ||
        c.skills.some((s) => normalize(s) === normalize(filters.skill))) &&
      (!filters.space ||
        row.spaces.has(filters.space) ||
        row.events.some((e) => eventSpaces(e).includes(filters.space))) &&
      (filters.activity === "all" ||
        (filters.activity === "observed" && row.events.length > 0) ||
        (filters.activity === "unresolved" && c.identity !== "resolved")) &&
      (!filters.social ||
        !!c.profileContext?.links.some((l) => l.platform === filters.social)) &&
      (!filters.followers ||
        (filters.followers === "unknown"
          ? followerCount(c) === null
          : followerCount(c) !== null &&
            followerCount(c)! >= Number(filters.followers))) &&
      (!filters.activityStatus ||
        activityStatusFromLast(c, row.last, snapshot) ===
          filters.activityStatus) &&
      (!editor ||
        ((!filters.status ||
          normalizeStatus(a?.status) === filters.status) &&
          (!filters.tier ||
            (filters.tier === "none"
              ? !displayedTier(a)
              : displayedTier(a) === filters.tier)) &&
          (!filters.rating ||
            (filters.rating === "unrated"
              ? !a?.rating
              : (a?.rating ?? 0) >= Number(filters.rating)))))
    );
  });
}
