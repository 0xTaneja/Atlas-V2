export type ActivityKind =
  | "edit"
  | "proposal"
  | "governance-vote"
  | "entity-vote"
  | "comment"
  | "debate"
  | "ranking";
export type Classification =
  "new" | "active" | "inactive" | "duplicate" | "sybil" | "dormant-sybil";
export type Tier = "" | "platinum" | "gold" | "silver" | "copper";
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
export const STATUS = {
  new: { label: "Unreviewed", color: "#ffffff" },
  active: { label: "Active", color: "#007a3f" },
  inactive: { label: "Inactive", color: "#f6e7b8" },
  duplicate: { label: "Duplicate / test", color: "#000000" },
  sybil: { label: "Sybil", color: "#5a1a1a" },
  "dormant-sybil": { label: "Dormant Sybil", color: "#4a2f12" },
};
export const TIERS = {
  platinum: "#e5e4e2",
  gold: "#d4af37",
  silver: "#aeb4b8",
  copper: "#b87333",
};
export const INTERNAL_ROLES = {
  "s1-curator": { label: "S1 Curator", color: "#286e72" },
  debater: { label: "Debater", color: "#8062a3" },
  "core-team": { label: "Geo Core Team", color: "#00167a" },
  "core-devs": { label: "Geo Core Devs", color: "#1f48ff" },
  "content-editors": { label: "Geo Content Editors", color: "#7a0046" },
  "content-devs": { label: "Geo Content Devs", color: "#561269" },
};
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
