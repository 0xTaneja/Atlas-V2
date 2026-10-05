import type { Activity, Curator, Debate, Snapshot, Space } from "./model";

/** A debate as the Debates page shows it: the record, its space, each
 * participant resolved to a directory record where one exists, and the
 * current positions on the debated claim. */
export type DebateView = {
  debate: Debate;
  space: Space | null;
  participants: {
    accountId: string;
    stance: "supported" | "opposed" | null;
    curator: Curator | null;
  }[];
  votes: { agree: number; disagree: number; total: number };
  /** Where the tally comes from: Geo's vote list at sync time, or the votes
   * the snapshot happens to hold (a recent slice, so a lower bound). */
  votesSource: "geo" | "snapshot";
};
export type DebateSort = "latest" | "votes" | "participants";

/** Current positions per claim from the votes the snapshot holds: the latest
 * agree or disagree per voter, withdrawn votes excluded. */
export function claimTallies(events: Activity[]) {
  const latest = new Map<string, Map<string, Activity>>();
  for (const e of events) {
    if (e.kind !== "entity-vote" || e.vote?.kind !== 1 || !e.accountId) continue;
    const voters = latest.get(e.sourceId) ?? new Map<string, Activity>();
    const prior = voters.get(e.accountId);
    if (!prior || e.occurredAt > prior.occurredAt) voters.set(e.accountId, e);
    latest.set(e.sourceId, voters);
  }
  const tallies = new Map<string, { agree: number; disagree: number }>();
  for (const [claim, voters] of latest) {
    const t = { agree: 0, disagree: 0 };
    for (const e of voters.values())
      if (e.vote!.value === 0) t.agree++;
      else if (e.vote!.value === 1) t.disagree++;
    tallies.set(claim, t);
  }
  return tallies;
}
export function debateViews(snapshot: Snapshot): DebateView[] {
  const byAccount = new Map<string, Curator>();
  for (const c of snapshot.curators)
    if (!c.duplicateOf) for (const id of c.accountIds) byAccount.set(id, c);
  const spaces = new Map(snapshot.spaces.map((s) => [s.id, s]));
  const tallies = claimTallies(snapshot.activities);
  return (snapshot.debates ?? [])
    .map((debate) => {
      const observed = debate.claimId ? tallies.get(debate.claimId) : undefined;
      const votes = debate.votes ?? observed ?? { agree: 0, disagree: 0 };
      return {
        debate,
        space: spaces.get(debate.spaceId ?? debate.spaceIds[0] ?? "") ?? null,
        participants: debate.participants.map((p) => ({
          ...p,
          curator: byAccount.get(p.accountId) ?? null,
        })),
        votes: { ...votes, total: votes.agree + votes.disagree },
        votesSource: debate.votes ? ("geo" as const) : ("snapshot" as const),
      };
    })
    .sort((a, b) => b.debate.createdAt.localeCompare(a.debate.createdAt));
}
export function sortDebates(rows: DebateView[], sort: DebateSort) {
  const byDate = (a: DebateView, b: DebateView) =>
    b.debate.createdAt.localeCompare(a.debate.createdAt);
  return [...rows].sort((a, b) =>
    sort === "votes"
      ? b.votes.total - a.votes.total || byDate(a, b)
      : sort === "participants"
        ? b.participants.length - a.participants.length || byDate(a, b)
        : byDate(a, b),
  );
}
/** When a person last took part in a debate, from their contribution events. */
export function lastDebateAt(events: Activity[]) {
  let last: string | null = null;
  for (const e of events)
    if (e.kind === "debate" && (!last || e.occurredAt > last)) last = e.occurredAt;
  return last;
}
/** People ranked by recorded debates, latest first on ties. */
export function debaters(rows: DebateView[]) {
  const people = new Map<
    string,
    { curator: Curator; debates: number; last: string; supported: number; opposed: number }
  >();
  for (const row of rows)
    for (const p of row.participants) {
      if (!p.curator) continue;
      const entry = people.get(p.curator.id) ?? {
        curator: p.curator,
        debates: 0,
        last: row.debate.createdAt,
        supported: 0,
        opposed: 0,
      };
      entry.debates++;
      if (row.debate.createdAt > entry.last) entry.last = row.debate.createdAt;
      if (p.stance === "supported") entry.supported++;
      if (p.stance === "opposed") entry.opposed++;
      people.set(p.curator.id, entry);
    }
  return [...people.values()].sort(
    (a, b) => b.debates - a.debates || b.last.localeCompare(a.last),
  );
}
