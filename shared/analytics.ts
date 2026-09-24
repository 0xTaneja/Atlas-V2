import type { Activity, Curator, Proposal, Snapshot } from "./model";
import { eventSpaces, proposalEvent } from "./trace";
import { uniqueActivity } from "./contribution-story";
import { communityCallsFor } from "./community-calls";

export const DAY = 86400000;
export const ACTIVITY_WINDOW = 90;
export type ActivityStatus = "active" | "inactive" | "unknown";
export type AnalyticsFilters = {
  space: string;
  kind: string;
  population: "listed" | "all";
  person?: string;
};
export const defaultAnalyticsFilters: AnalyticsFilters = {
  space: "all",
  kind: "all",
  population: "listed",
  person: "all",
};
export function snapshotTime(snapshot: Snapshot, now = Date.now()) {
  const at = Date.parse(snapshot.fetchedAt ?? "");
  return Number.isFinite(at) ? Math.min(at, now) : now;
}
/** A snapshot older than two days (or with an invalid/future time) cannot support
 * a current activity status or work tag; the UI says so instead of "unknown". */
export function snapshotStale(snapshot: Snapshot, now = Date.now()) {
  const fetched = Date.parse(snapshot.fetchedAt ?? "");
  return (
    !Number.isFinite(fetched) || fetched > now + 60000 || now - fetched > 2 * DAY
  );
}
/** One contribution-type rule for analytics and the people directory. Typed
 * comment/ranking contexts live on the underlying edit. Debate means taking
 * part in a debate; editing a debate record is an edit. */
export function matchesKind(event: Activity, kind: string) {
  return (
    kind === "all" ||
    event.kind === kind ||
    (kind !== "debate" &&
      !!event.observedKinds?.includes(kind as "comment" | "ranking"))
  );
}
export function validEvents(events: Activity[], now = Date.now()) {
  return uniqueActivity(events)
    .filter(
      (e) =>
        Number.isFinite(Date.parse(e.occurredAt)) &&
        Date.parse(e.occurredAt) <= now,
    )
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
}
export function activityStatus(
  curator: Curator,
  events: Activity[],
  snapshot: Snapshot,
  now = Date.now(),
): ActivityStatus {
  const ids = new Set(curator.accountIds);
  let last: string | null = null;
  for (const e of events)
    if (
      e.accountId &&
      ids.has(e.accountId) &&
      Number.isFinite(Date.parse(e.occurredAt)) &&
      Date.parse(e.occurredAt) <= now &&
      (!last || Date.parse(e.occurredAt) > Date.parse(last))
    )
      last = e.occurredAt;
  return activityStatusFromLast(curator, last, snapshot, now);
}
export function activityStatusFromLast(
  curator: Curator,
  last: string | null,
  snapshot: Snapshot,
  now = Date.now(),
): ActivityStatus {
  if (snapshotStale(snapshot, now) || !curator.accountIds.length)
    return "unknown";
  if (communityCallsFor(curator, snapshot, now).length) return "active";
  const time = Date.parse(last ?? "");
  if (!Number.isFinite(time) || time > now) return "unknown";
  if (time >= now - ACTIVITY_WINDOW * DAY) return "active";
  if (
    snapshot.syncErrors.length ||
    snapshot.coverage.some((c) => c.state === "unavailable")
  )
    return "unknown";
  return "inactive";
}
export type FollowerPlatform = "x" | "github" | "linkedin";
export function followerCount(
  curator: Curator,
  platform: FollowerPlatform = "x",
): number | null {
  const count =
    curator.profileContext?.followers?.[platform] ??
    curator.profileContext?.links.find((l) => l.platform === platform)
      ?.followers;
  return count != null && Number.isFinite(count) && count >= 0 ? count : null;
}
/** Missing counts stay last in both directions; a recorded zero is a real value. */
export function compareFollowers(
  a: Curator,
  b: Curator,
  platform: FollowerPlatform,
  direction: "asc" | "desc",
) {
  const x = followerCount(a, platform),
    y = followerCount(b, platform);
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  return direction === "asc" ? x - y : y - x;
}
export function proposalStatus(p: Proposal, now = Date.now()) {
  if (p.executedAt && Date.parse(p.executedAt) <= now) return "Executed";
  if (p.unexecutableAt && Date.parse(p.unexecutableAt) <= now)
    return "Unexecutable";
  if (
    !p.startsAt ||
    !p.endsAt ||
    !Number.isFinite(Date.parse(p.startsAt)) ||
    !Number.isFinite(Date.parse(p.endsAt))
  )
    return "Awaiting schedule";
  if (Date.parse(p.startsAt) > now) return "Scheduled";
  return Date.parse(p.endsAt) <= now ? "Voting ended" : "Voting";
}
export type PersonActivity = {
  curator: Curator;
  all: Activity[];
  current: Activity[];
  previous: Activity[];
  first: Activity | null;
  last: Activity | null;
  activeDays: number;
  previousDays: number;
  change:
    | "first-observed"
    | "returned"
    | "quieter"
    | "increased"
    | "decreased"
    | "steady";
};
const activeDates = (events: Activity[]) =>
  new Set(events.map((e) => new Date(e.occurredAt).toISOString().slice(0, 10)))
    .size;

/** One event, one unambiguous canonical directory record. Aliases and shared-account
 * records cannot multiply a chart count. Older proposal versions remain source evidence. */
export function buildAnalytics(
  snapshot: Snapshot,
  days: number,
  filters = defaultAnalyticsFilters,
  now = Date.now(),
) {
  const asOf = snapshotTime(snapshot, now),
    comparisonDays = days || 90;
  const start = asOf - comparisonDays * DAY,
    previousStart = start - comparisonDays * DAY;
  const people = snapshot.curators.filter(
    (c) =>
      !c.duplicateOf &&
      (!filters.person ||
        filters.person === "all" ||
        c.id === filters.person) &&
      (filters.population === "all" || (c.directory ?? "listed") === "listed"),
  );
  const allOwners = new Map<string, Curator[]>();
  for (const c of snapshot.curators.filter((c) => !c.duplicateOf))
    for (const id of new Set(c.accountIds))
      allOwners.set(id, [...(allOwners.get(id) ?? []), c]);
  const peopleIds = new Set(people.map((c) => c.id));
  const owners = new Map(
    [...allOwners]
      .filter(([, cs]) => cs.length === 1 && peopleIds.has(cs[0].id))
      .map(([id, cs]) => [id, cs[0]]),
  );
  const source = validEvents(
    [...snapshot.activities, ...snapshot.proposals.map(proposalEvent)],
    asOf,
  );
  const history = source.filter(
    (e) =>
      e.accountId &&
      owners.has(e.accountId) &&
      (filters.space === "all" || eventSpaces(e).includes(filters.space)) &&
      matchesKind(e, filters.kind),
  );
  const byPerson = new Map<string, Activity[]>();
  for (const e of history) {
    const id = owners.get(e.accountId!)!.id;
    const rows = byPerson.get(id) ?? [];
    rows.push(e);
    byPerson.set(id, rows);
  }
  const rows: PersonActivity[] = people.map((curator) => {
    const all = byPerson.get(curator.id) ?? [];
    const current = all.filter((e) => Date.parse(e.occurredAt) > start);
    const previous = all.filter(
      (e) =>
        Date.parse(e.occurredAt) > previousStart &&
        Date.parse(e.occurredAt) <= start,
    );
    const first = all.at(-1) ?? null,
      last = all[0] ?? null;
    const change: PersonActivity["change"] =
      current.length && first && Date.parse(first.occurredAt) > start
        ? "first-observed"
        : current.length && !previous.length
          ? "returned"
          : !current.length && previous.length
            ? "quieter"
            : current.length > previous.length
              ? "increased"
              : current.length < previous.length
                ? "decreased"
                : "steady";
    return {
      curator,
      all,
      current,
      previous,
      first,
      last,
      change,
      activeDays: activeDates(current),
      previousDays: activeDates(previous),
    };
  });
  const current = history.filter((e) => Date.parse(e.occurredAt) > start);
  const previous = history.filter(
    (e) =>
      Date.parse(e.occurredAt) > previousStart &&
      Date.parse(e.occurredAt) <= start,
  );
  return {
    asOf,
    start,
    previousStart,
    comparisonDays,
    history,
    current,
    previous,
    visible: days ? current : history,
    rows,
    owners,
    excluded: source.filter((e) => !e.accountId || !owners.has(e.accountId))
      .length,
    ambiguousAccounts: [...allOwners.values()].filter((cs) => cs.length > 1)
      .length,
    stale:
      !Number.isFinite(Date.parse(snapshot.fetchedAt ?? "")) ||
      Date.parse(snapshot.fetchedAt!) > now + 60000 ||
      now - asOf > 2 * DAY,
  };
}
export type Analytics = ReturnType<typeof buildAnalytics>;
export const changeLabels: Record<PersonActivity["change"], string> = {
  "first-observed": "First observed",
  returned: "Returned",
  quieter: "No recent contributions",
  increased: "More contributions",
  decreased: "Fewer contributions",
  steady: "Steady",
};
export function contributionCohorts(rows: PersonActivity[], asOf: number) {
  const cohorts = new Map<string, { week: string; people: PersonActivity[] }>();
  for (const row of rows) {
    if (!row.first) continue;
    const time = Date.parse(row.first.occurredAt),
      d = new Date(time);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const week = d.toISOString().slice(0, 10);
    const cohort = cohorts.get(week) ?? { week, people: [] };
    cohort.people.push(row);
    cohorts.set(week, cohort);
  }
  return [...cohorts.values()]
    .sort((a, b) => b.week.localeCompare(a.week))
    .map((cohort) => ({
      ...cohort,
      windows: [1, 4, 8, 12].map((week) => {
        const eligible = cohort.people.filter(
          (row) =>
            Date.parse(row.first!.occurredAt) + (week * 7 + 7) * DAY <= asOf,
        );
        const returned = eligible.filter((row) =>
          row.all.some((e) => {
            const age =
              Date.parse(e.occurredAt) - Date.parse(row.first!.occurredAt);
            return age >= week * 7 * DAY && age < (week * 7 + 7) * DAY;
          }),
        );
        return {
          week,
          eligible,
          returned,
          pending: cohort.people.length - eligible.length,
        };
      }),
    }));
}
export type Milestone = {
  id: string;
  title: string;
  detail: string;
  event: Activity;
};
export function curatorMilestones(
  events: Activity[],
  asOf = Date.now(),
): Milestone[] {
  const ordered = validEvents(events, asOf).reverse();
  if (!ordered.length) return [];
  const result: Milestone[] = [
    {
      id: "first",
      title: "First observed contribution",
      detail:
        "Earliest contribution in the available history; not a signup date.",
      event: ordered[0],
    },
  ];
  const firstProposal = ordered.find((e) => e.kind === "proposal");
  const firstVote = ordered.find((e) => e.kind === "governance-vote");
  if (firstProposal)
    result.push({
      id: "proposal",
      title: "First observed proposal",
      detail: "Entered the recorded governance history.",
      event: firstProposal,
    });
  if (firstVote)
    result.push({
      id: "vote",
      title: "First observed governance vote",
      detail: "Participated in a proposal decision.",
      event: firstVote,
    });
  const dates = new Set<string>(),
    spaces = new Set<string>();
  let repeat = false,
    breadth = false,
    returned = false;
  ordered.forEach((e, i) => {
    dates.add(new Date(e.occurredAt).toISOString().slice(0, 10));
    eventSpaces(e).forEach((id) => spaces.add(id));
    if (!repeat && dates.size >= 3) {
      repeat = true;
      result.push({
        id: "repeat",
        title: "Three contribution days",
        detail: "Recorded work on three separate UTC dates.",
        event: e,
      });
    }
    if (!breadth && spaces.size >= 3) {
      breadth = true;
      result.push({
        id: "breadth",
        title: "Contributions across three spaces",
        detail:
          "Explicit source attribution connects the work to three spaces.",
        event: e,
      });
    }
    if (
      !returned &&
      i > 0 &&
      Date.parse(e.occurredAt) - Date.parse(ordered[i - 1].occurredAt) >=
        30 * DAY
    ) {
      returned = true;
      result.push({
        id: "return",
        title: "Returned after a quiet period",
        detail:
          "A contribution follows a gap of at least 30 days in observed history.",
        event: e,
      });
    }
  });
  return result.sort((a, b) =>
    a.event.occurredAt.localeCompare(b.event.occurredAt),
  );
}
export function governanceReport(
  snapshot: Snapshot,
  analytics: Analytics,
  days: number,
  space: string,
  now = Date.now(),
) {
  const latest = new Map<string, Proposal>();
  for (const proposal of snapshot.proposals) {
    const previous = latest.get(proposal.id);
    if (!previous || proposal.version > previous.version)
      latest.set(proposal.id, proposal);
  }
  const proposals = [...latest.values()].filter(
    (p) =>
      Number.isFinite(Date.parse(p.createdAt)) &&
      Date.parse(p.createdAt) <= analytics.asOf &&
      (!days || Date.parse(p.createdAt) > analytics.start) &&
      (space === "all" || p.spaceId === space) &&
      analytics.owners.has(p.accountId),
  );
  const states = new Map<string, Proposal[]>();
  for (const p of proposals) {
    const state = proposalStatus(p, Math.min(analytics.asOf, now));
    states.set(state, [...(states.get(state) ?? []), p]);
  }
  const executed = states.get("Executed") ?? [];
  const durations = executed
    .map((p) => (Date.parse(p.executedAt!) - Date.parse(p.createdAt)) / DAY)
    .filter((n) => n >= 0)
    .sort((a, b) => a - b);
  const middle = Math.floor(durations.length / 2);
  const medianDays = durations.length
    ? durations.length % 2
      ? durations[middle]
      : (durations[middle - 1] + durations[middle]) / 2
    : null;
  return {
    proposals: proposals.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    states,
    executed,
    medianDays,
  };
}
export function spaceHealth(snapshot: Snapshot, analytics: Analytics) {
  return snapshot.spaces
    .map((space) => {
      const rows = analytics.rows.map((row) => ({
        ...row,
        current: row.current.filter((e) => eventSpaces(e).includes(space.id)),
        previous: row.previous.filter((e) => eventSpaces(e).includes(space.id)),
      }));
      const contributors = rows
        .filter((row) => row.current.length)
        .sort((a, b) => b.current.length - a.current.length);
      const current = rows.reduce((sum, row) => sum + row.current.length, 0),
        previous = rows.reduce((sum, row) => sum + row.previous.length, 0);
      return {
        space,
        current,
        previous,
        contributors,
        previousContributors: rows.filter((row) => row.previous.length).length,
        topTwoShare: current
          ? contributors
              .slice(0, 2)
              .reduce((sum, row) => sum + row.current.length, 0) / current
          : null,
        returned: contributors.filter(
          (row) =>
            !row.previous.length &&
            row.all.some(
              (e) =>
                Date.parse(e.occurredAt) <= analytics.start &&
                eventSpaces(e).includes(space.id),
            ),
        ).length,
      };
    })
    .sort(
      (a, b) =>
        b.current - a.current || a.space.name.localeCompare(b.space.name),
    );
}

/** Rolling windows end at the snapshot time, so "today" means the 24 hours ending at
 * the last observed source data. These are contributors, not visitors or sessions. */
export const ENGAGEMENT_WINDOWS = [1, 7, 30] as const;
export type EngagementTile = {
  days: number;
  people: string[];
  actions: number;
  previousPeople: number;
};
export type EngagementBucket = {
  start: number;
  end: number;
  people: number;
  actions: number;
};

/** People are canonical directory records with at least one attributed action. */
function bucketEvents(
  analytics: Analytics,
  size: number,
  count: number,
): EngagementBucket[] {
  const people = Array.from({ length: count }, () => new Set<string>());
  const actions = new Array<number>(count).fill(0);
  for (const e of analytics.history) {
    const age = analytics.asOf - Date.parse(e.occurredAt);
    const owner = e.accountId ? analytics.owners.get(e.accountId) : null;
    if (!owner || !(age >= 0)) continue;
    const index = age === 0 ? 0 : Math.ceil(age / (size * DAY)) - 1;
    if (index >= count) continue;
    people[index].add(owner.id);
    actions[index] += 1;
  }
  return people
    .map((ids, index) => ({
      start: analytics.asOf - (index + 1) * size * DAY,
      end: analytics.asOf - index * size * DAY,
      people: ids.size,
      actions: actions[index],
    }))
    .reverse();
}

/** Engagement figures derived from `buildAnalytics`, so identity, alias, filter and
 * time rules are inherited rather than reimplemented. Windows use `(start, end]`. */
export function engagementStats(analytics: Analytics) {
  const tiles: EngagementTile[] = ENGAGEMENT_WINDOWS.map((days) => {
    const start = analytics.asOf - days * DAY,
      previousStart = start - days * DAY;
    const current = new Set<string>(),
      previous = new Set<string>();
    let actions = 0;
    for (const e of analytics.history) {
      const time = Date.parse(e.occurredAt);
      const owner = e.accountId ? analytics.owners.get(e.accountId) : null;
      if (!owner) continue;
      if (time > start) {
        current.add(owner.id);
        actions += 1;
      } else if (time > previousStart) previous.add(owner.id);
    }
    return {
      days,
      people: [...current],
      actions,
      previousPeople: previous.size,
    };
  });
  const states = {} as Record<PersonActivity["change"], number>;
  for (const key of Object.keys(changeLabels) as PersonActivity["change"][])
    states[key] = 0;
  for (const row of analytics.rows) states[row.change] += 1;
  const month = tiles.find((t) => t.days === 30)!;
  const dailyDays = Math.min(analytics.comparisonDays, 90),
    weeklyCount = Math.min(
      Math.max(Math.ceil(analytics.comparisonDays / 7), 4),
      52,
    );
  return {
    tiles,
    daily: bucketEvents(analytics, 1, dailyDays),
    weekly: bucketEvents(analytics, 7, weeklyCount),
    states,
    directoryPeople: analytics.rows.length,
    monthShare: analytics.rows.length
      ? month.people.length / analytics.rows.length
      : null,
  };
}
export type EngagementStats = ReturnType<typeof engagementStats>;

/** Null when there is no earlier figure to compare with, never a division by zero. */
export function percentChange(current: number, previous: number) {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}
