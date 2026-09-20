import type { Activity, Curator, Snapshot } from "./model";
import { communityCallsFor } from "./community-calls";
import {
  DAY,
  snapshotTime,
  validEvents,
  type ActivityStatus,
} from "./analytics";
export const ACTIVITY_TAGS = {
  "very-active": "Very active",
  "less-active": "Less active",
  "active-s2": "Active S2",
  "active-injection": "Active injection",
  "active-s1": "Active S1",
  "active-community-calls": "Active community calls",
} as const;
export type ActivityTag = {
  id: keyof typeof ACTIVITY_TAGS;
  label: string;
  reason: string;
};
// Volume refines the primary status. A falling trend can coexist with high
// volume, but must not look like a second, contradictory activity status.
export function activityPresentation(
  status: ActivityStatus,
  tags: ActivityTag[],
) {
  const veryActive = tags.find((t) => t.id === "very-active");
  const lessActive = tags.find((t) => t.id === "less-active");
  const primaryTag =
    status === "active" ? (veryActive ?? lessActive) : undefined;
  return {
    label:
      primaryTag?.label ??
      (status === "active"
        ? "Active"
        : status === "inactive"
          ? "Inactive"
          : "Activity unknown"),
    primaryTag,
    trend:
      primaryTag === veryActive && status === "active" ? lessActive : undefined,
    work: tags.filter((t) => t.id !== "very-active" && t.id !== "less-active"),
  };
}
export function activityTags(
  curator: Curator,
  events: Activity[],
  snapshot: Snapshot,
  now = Date.now(),
): ActivityTag[] {
  const asOf = snapshotTime(snapshot, now);
  if (
    !snapshot.fetchedAt ||
    !Number.isFinite(Date.parse(snapshot.fetchedAt)) ||
    now - asOf > 2 * DAY ||
    Date.parse(snapshot.fetchedAt) > now + 60000 ||
    curator.duplicateOf
  )
    return [];
  // Shared, unresolved ownership must never award both people the same label.
  const ids = new Set(
    curator.accountIds.filter(
      (id) =>
        snapshot.curators.filter(
          (c) => !c.duplicateOf && c.accountIds.includes(id),
        ).length === 1,
    ),
  );
  const history = validEvents(events, asOf).filter(
    (e) => e.accountId && ids.has(e.accountId) && e.attribution === "source",
  );
  const recent = history.filter(
    (e) => Date.parse(e.occurredAt) >= asOf - 90 * DAY,
  );
  const current = history.filter(
    (e) => Date.parse(e.occurredAt) > asOf - 30 * DAY,
  ).length;
  const previous = history.filter(
    (e) =>
      Date.parse(e.occurredAt) <= asOf - 30 * DAY &&
      Date.parse(e.occurredAt) > asOf - 60 * DAY,
  ).length;
  const tags: ActivityTag[] = [];
  const add = (id: ActivityTag["id"], reason: string) =>
    tags.push({ id, label: ACTIVITY_TAGS[id], reason });
  if (current >= 20)
    add(
      "very-active",
      `${current} recorded contributions in the last 30 days (threshold: 20).`,
    );
  if (
    current < previous &&
    !snapshot.syncErrors.length &&
    !snapshot.coverage.some((c) => c.state === "unavailable")
  )
    add(
      "less-active",
      `${current} recorded contributions in the last 30 days, down from ${previous} in the preceding 30 days. Incomplete history can affect this comparison.`,
    );
  const participation =
    snapshot.debateParticipation?.filter(
      (p) =>
        ids.has(p.accountId) &&
        Date.parse(p.recordedAt) <= asOf &&
        Date.parse(p.recordedAt) >= asOf - 90 * DAY,
    ) ?? [];
  if (
    recent.some(
      (e) =>
        e.kind === "entity-vote" ||
        e.kind === "ranking" ||
        e.observedKinds?.includes("ranking"),
    ) ||
    participation.length
  )
    add(
      "active-s2",
      "Entity votes or ranking contributions in the last 90 days, or an explicit debate participant relationship on a record created in that period. Recording a debate alone does not qualify. Debate record dates are not the date the debate took place.",
    );
  if (recent.some((e) => e.workTypes?.includes("injection")))
    add(
      "active-injection",
      "Recorded edits to Geo stories, tweets or posts in the last 90 days. Typed source records and edit authors establish this label.",
    );
  if (
    recent.some((e) =>
      e.workTypes?.some((k) => k === "dataset" || k === "fact-check"),
    )
  )
    add(
      "active-s1",
      "Dataset edits or proposed changes to explicit fact-check relationships in the last 90 days. This describes recorded work, not an endorsement of its accuracy.",
    );
  const calls = communityCallsFor(curator, snapshot, now);
  if (calls.length)
    add(
      "active-community-calls",
      `Recorded attendance at ${calls.length} community ${calls.length === 1 ? "call" : "calls"} in the last 90 days, matched by Geo account ID. Rejoining or duplicate event pages count as one call. Attendance does not increase authored contribution totals.`,
    );
  return tags;
}
