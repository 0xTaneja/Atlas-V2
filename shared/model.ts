export type ActivityKind =
  | "edit"
  | "proposal"
  | "governance-vote"
  | "entity-vote"
  | "comment"
  | "debate"
  | "ranking";
/** Team classification. Active or inactive is an automatic observation, never
 * a classification. `inactive`, `sybil` and `dormant-sybil` are retained from
 * older saves and read as Dormant (see `normalizeStatus`). */
export type Classification =
  | "new"
  | "active"
  | "duplicate"
  | "dormant"
  | "inactive"
  | "sybil"
  | "dormant-sybil";
export type Tier = "" | "platinum" | "gold" | "silver" | "copper";
/** Geo team roles a reviewer assigns. `s1-curator` and `debater` are retained
 * from older saves only: both are observed automatically now (`shared/roles.ts`). */
export type InternalRole =
  | ""
  | "core-team"
  | "core-devs"
  | "content-editors"
  | "content-devs"
  | "s1-curator"
  | "debater";
export interface Curator {
  id: string;
  accountIds: string[];
  profileId?: string;
  legacyIds: string[];
  name: string;
  description: string;
  avatar: string;
  avatarSource?: {
    status: "available" | "none" | "unresolved" | "ambiguous" | "unavailable";
    checkedAt: string;
    profileId?: string;
    url?: string;
    imageEntityId?: string;
    detail: string;
  };
  skills: string[];
  identity: "resolved" | "legacy" | "unresolved";
  /** Directory inclusion is separate from private risk and activity assessments. */
  directory?: "listed" | "review" | "archived";
  /** Preserved alias record; its account history belongs to this canonical record. */
  duplicateOf?: string;
  /** Public profile context retained from the original Atlas, joined only by legacy row ID. */
  profileContext?: {
    source: "Original Atlas";
    followers?: Partial<Record<"x" | "github" | "linkedin", number>>;
    topic?: string;
    links: {
      platform: "x" | "github" | "linkedin";
      url: string;
      followers?: number;
    }[];
  };
  /** Public facts read from the person's Geo profile entity during sync. */
  geoProfile?: GeoProfile;
}
export interface ProfileLink {
  /** Lower-case platform key (x, github, linkedin, website, substack, …). */
  platform: string;
  label: string;
  url: string;
}
export interface GeoProfile {
  /** Mapping version; a newer mapper rereads the profile before its daily recheck. */
  version?: number;
  checkedAt: string;
  /** Geo profile entity creation time: what Geo shows as "Joined". */
  joinedAt: string | null;
  links: ProfileLink[];
  location?: {
    name: string;
    lat?: number;
    lng?: number;
    /** Coordinates from Geo's place record, or a country-centroid lookup by name. */
    source: "geo" | "country-lookup";
    relation: "lives-in" | "country";
  };
  organizations: string[];
  roles: string[];
  skills: string[];
  education: string[];
  /** Markdown from the profile's text blocks, in page order. */
  bio?: string;
  coverUri?: string;
  /** Cached cover image path, when the source image could be fetched. */
  cover?: string;
  /** Listed in Geo's public "Geo team" list. */
  geoTeam?: boolean;
}
export interface Debate {
  id: string;
  name: string;
  spaceId: string | null;
  spaceIds: string[];
  createdAt: string;
  claimId?: string;
  claimName?: string;
  participants: {
    accountId: string;
    stance: "supported" | "opposed" | null;
  }[];
  videoId?: string;
  transcriptId?: string;
  /** Current positions on the debated claim, read from Geo during sync: one
   * latest agree or disagree per voter; withdrawn votes are not counted. */
  votes?: { agree: number; disagree: number };
}
export interface Space {
  id: string;
  name: string;
  kind: "canonical" | "dataset";
  color: string;
  description: string;
  memberCount: number | null;
  editorCount: number | null;
  sourceName?: string;
}
export interface Membership {
  accountId: string;
  spaceId: string;
  role: "member" | "editor";
}
export interface Activity {
  id: string;
  accountId: string | null;
  spaceId: string | null;
  kind: ActivityKind;
  spaceIds?: string[];
  entityIds?: string[];
  workTypes?: ("injection" | "dataset" | "fact-check")[];
  observedKinds?: ("comment" | "ranking" | "debate")[];
  occurredAt: string;
  title: string;
  sourceId: string;
  version?: number;
  attribution: "source" | "unknown";
  /** Entity votes: Geo's vote kind (1 = position on a claim) and value (0 agree/up, 1 disagree/down, 2 withdrawn). */
  vote?: { kind: number; value: number };
  /** Resolved name of the voted or debated record. */
  target?: string;
  /** Debate participation: the participant's recorded stance. */
  stance?: "supported" | "opposed";
}
export interface Proposal {
  workTypes?: ("injection" | "dataset" | "fact-check")[];
  id: string;
  spaceId: string;
  accountId: string;
  name: string;
  version: number;
  createdAt: string;
  executedAt: string | null;
  unexecutableAt: string | null;
  mode: string;
  yes: string;
  no: string;
  abstain: string;
  startsAt: string | null;
  endsAt: string | null;
  actions: {
    type: string;
    targetId: string | null;
    contentUri: string | null;
  }[];
}
export interface Annotation {
  curatorId: string;
  status: Classification;
  tier: Tier;
  internalRole: InternalRole;
  rating: number;
  notes: string;
  riskState: "none" | "suspected" | "confirmed";
  accountType: "unknown" | "human" | "automation" | "test";
  revision: number;
  updatedAt: string;
  updatedBy: string;
  legacyBadge?: string;
  provenance: string[];
  conflicts: string[];
  /** Optional for backwards compatibility with the original V2 assessments. */
  review?: ReviewRecord;
}
export interface ReviewCitation {
  number: number;
  event: Activity;
  proposal?: Proposal;
  capturedAt: string;
  snapshotAt: string | null;
}
export interface ReviewRecord {
  state: "open" | "follow-up" | "completed";
  citations: ReviewCitation[];
  /** Never reuse a removed citation's number: notes may still reference it. */
  nextCitationNumber: number;
  windowDays: number;
  scope: string;
  snapshotAt: string | null;
  workflow?: {
    owner: string;
    priority: "normal" | "high" | "urgent";
    dueAt: string | null;
    reason: string;
  };
}
export interface Snapshot {
  version: 2;
  network: string;
  fetchedAt: string | null;
  curators: Curator[];
  spaces: Space[];
  memberships: Membership[];
  activities: Activity[];
  proposals: Proposal[];
  coverage: {
    source: string;
    state: "sample" | "partial" | "complete" | "unavailable";
    detail: string;
  }[];
  syncErrors: string[];
  /** Public Geo attendance, kept separate from authored contributions. */
  communityCalls?: CommunityCall[];
  /** Every Geo debate record with its participants; participation is also an Activity. */
  debates?: Debate[];
  debateParticipation?: {
    relationId: string;
    accountId: string;
    entityId: string;
    spaceId: string;
    recordedAt: string;
  }[];
}
export interface CommunityCall {
  id: string;
  spaceId: string;
  seriesId: string;
  eventIds: string[];
  name: string;
  /** Original occurrence slot used by Geo's attendance API, not entity creation. */
  startsAt: string;
  checkedAt: string | null;
  state: "available" | "unavailable";
  ended: boolean;
  attendees: {
    accountId: string;
    firstJoinedAt: string;
    lastLeftAt: string | null;
    sessionCount: number;
  }[];
}
export interface Session {
  role: "visitor" | "curator" | "editor";
  userId?: string;
  displayName?: string;
  authProvider?: "wallet" | "privy";
  /** Captured only from a provider-verified account, never from request profile fields. */
  email?: string;
  privyAppId?: string;
}
/** The four classifications a reviewer can choose. */
export const CLASSIFICATIONS = ["new", "active", "duplicate", "dormant"] as const;
export type SelectableClassification = (typeof CLASSIFICATIONS)[number];
export const STATUS: Record<Classification, { label: string; color: string }> = {
  new: { label: "Unreviewed", color: "#ffffff" },
  active: { label: "Confirmed curator", color: "#007a3f" },
  duplicate: { label: "Duplicate / test", color: "#000000" },
  dormant: { label: "Dormant", color: "#4a2f12" },
  // Retained values from earlier saves; every one of them now reads as Dormant.
  inactive: { label: "Dormant", color: "#4a2f12" },
  sybil: { label: "Dormant", color: "#4a2f12" },
  "dormant-sybil": { label: "Dormant", color: "#4a2f12" },
};
/** Older saves used Inactive, Sybil and Dormant Sybil. The team keeps one
 * word for all of them: Dormant. Active/inactive is observed, not classified. */
export function normalizeStatus(
  status: Classification | undefined,
): SelectableClassification {
  if (!status || status === "new") return "new";
  if (status === "active" || status === "duplicate" || status === "dormant")
    return status;
  return "dormant";
}
export const TIERS = {
  platinum: "#e5e4e2",
  gold: "#d4af37",
  silver: "#aeb4b8",
  copper: "#b87333",
};
/** Geo team roles a reviewer assigns. */
export const GEO_TEAM_ROLES = {
  "core-team": { label: "Core Team", color: "#00167a" },
  "core-devs": { label: "Core Dev", color: "#1f48ff" },
  "content-editors": { label: "Content Editor", color: "#7a0046" },
  "content-devs": { label: "Content Dev", color: "#561269" },
} as const;
export type GeoTeamRole = keyof typeof GEO_TEAM_ROLES;
export const INTERNAL_ROLES: Record<
  Exclude<InternalRole, "">,
  { label: string; color: string }
> = {
  ...GEO_TEAM_ROLES,
  "s1-curator": { label: "S1 Curator", color: "#286e72" },
  debater: { label: "Debater", color: "#8062a3" },
};
/** Season and debater roles are observed now, so a retained manual value reads as none. */
export function normalizeRole(role: InternalRole | undefined): GeoTeamRole | "" {
  return role && role in GEO_TEAM_ROLES ? (role as GeoTeamRole) : "";
}
/** New review saves use one rating scale. Legacy backup values remain intact until edited. */
export function tierForRating(rating: number): Tier {
  return rating >= 5
    ? "platinum"
    : rating >= 4
      ? "gold"
      : rating >= 3
        ? "silver"
        : rating >= 1
          ? "copper"
          : "";
}
export function ratingForTier(tier: Tier): number {
  return { "": 0, copper: 2, silver: 3, gold: 4, platinum: 5 }[tier];
}
export function displayedTier(
  annotation?: Pick<Annotation, "tier" | "rating">,
): Tier {
  return annotation?.rating
    ? tierForRating(annotation.rating)
    : (annotation?.tier ?? "");
}
export function blankAnnotation(curatorId: string): Annotation {
  return {
    curatorId,
    status: "new",
    tier: "",
    internalRole: "",
    rating: 0,
    notes: "",
    riskState: "none",
    accountType: "unknown",
    revision: 0,
    updatedAt: "",
    updatedBy: "",
    provenance: [],
    conflicts: [],
  };
}
export function activitiesFor(
  curator: Curator,
  events: Activity[],
  days: number,
  spaceId?: string,
  now = Date.now(),
) {
  const ids = new Set(curator.accountIds);
  const since = days ? now - days * 86400000 : -Infinity;
  return events.filter(
    (e) =>
      e.accountId &&
      ids.has(e.accountId) &&
      Date.parse(e.occurredAt) >= since &&
      (!spaceId || eventInSpace(e, spaceId)),
  );
}
export function eventInSpace(event: Activity, spaceId: string) {
  return (
    event.spaceId === spaceId || Boolean(event.spaceIds?.includes(spaceId))
  );
}
export function proposalState(p: Proposal) {
  if (p.executedAt) return "Executed";
  if (p.unexecutableAt) return "Unexecutable";
  if (!p.startsAt || !p.endsAt) return "Awaiting schedule";
  if (Date.parse(p.startsAt) > Date.now()) return "Scheduled";
  if (Date.parse(p.endsAt) < Date.now()) return "Voting ended";
  return "Voting";
}
export function csvCell(value: unknown) {
  let s = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}
