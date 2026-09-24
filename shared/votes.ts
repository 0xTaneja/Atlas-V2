import type { Activity } from "./model";

/** Geo vote semantics, checked against a profile's Positions tab on 2026-09-23:
 * kind 1 is a position on a claim, kind 0 a plain vote on any record; value 0 is
 * agree/upvote, 1 disagree/downvote and 2 a withdrawn vote. Kind 2 exists on
 * claims with unpublished meaning and is shown neutrally. */
export function voteTitle(
  vote: { kind: number; value: number } | undefined,
  target?: string,
) {
  const name = target?.trim() || "a Geo record";
  if (!vote) return target ? `Voted on ${name}` : "Voted on a Geo entity";
  if (vote.kind === 1)
    return vote.value === 0
      ? `Agreed: ${name}`
      : vote.value === 1
        ? `Disagreed: ${name}`
        : `Withdrew a position: ${name}`;
  if (vote.kind === 0)
    return vote.value === 0
      ? `Upvoted: ${name}`
      : vote.value === 1
        ? `Downvoted: ${name}`
        : `Removed a vote: ${name}`;
  return `Rated: ${name}`;
}
export const stanceLabel = (vote: { kind: number; value: number }) =>
  vote.kind !== 1 ? null : vote.value === 0 ? "agrees" : vote.value === 1 ? "disagrees" : "withdrew";
/** A position is the person's latest agree/disagree per claim; withdrawn ones are not positions. */
export function positions(events: Activity[]) {
  const latest = new Map<string, Activity>();
  for (const e of events) {
    if (e.kind !== "entity-vote" || e.vote?.kind !== 1) continue;
    const prior = latest.get(e.sourceId);
    if (!prior || e.occurredAt > prior.occurredAt) latest.set(e.sourceId, e);
  }
  return [...latest.values()]
    .filter((e) => e.vote!.value !== 2)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}
