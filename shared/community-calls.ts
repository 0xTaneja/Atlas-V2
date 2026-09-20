import type { CommunityCall, Curator, Snapshot } from "./model";

const DAY = 86400000;
export function communityCallKey(
  spaceId: string,
  seriesId: string,
  start: number,
) {
  return `${spaceId}:${seriesId}:${start}`;
}
export function communityAttendanceUrl(
  call: Pick<CommunityCall, "spaceId" | "seriesId" | "startsAt">,
) {
  return `https://www.geobrowser.io/api/community-call/community-call/attendees/${encodeURIComponent(call.spaceId)}/${encodeURIComponent(call.seriesId)}/${Date.parse(call.startsAt)}`;
}
export function communityCallSourceUrl(call: CommunityCall) {
  return `https://www.geobrowser.io/space/${encodeURIComponent(call.spaceId)}/${encodeURIComponent(call.eventIds[0])}`;
}

/** Only explicit account identities, never attendee display names or RSVPs. */
export function communityCallsFor(
  curator: Curator,
  snapshot: Snapshot,
  now = Date.now(),
) {
  if (curator.duplicateOf) return [];
  const accounts = new Set(
    curator.accountIds.filter(
      (id) =>
        snapshot.curators.filter(
          (c) => !c.duplicateOf && c.accountIds.includes(id),
        ).length === 1,
    ),
  );
  const seen = new Set<string>();
  return (snapshot.communityCalls ?? [])
    .flatMap((call) => {
      const checked = Date.parse(call.checkedAt ?? "");
      const starts = Date.parse(call.startsAt);
      if (
        call.state !== "available" ||
        !Number.isFinite(checked) ||
        checked > now + 60000 ||
        now - checked > 2 * DAY ||
        !Number.isFinite(starts) ||
        starts > now ||
        !call.eventIds.length
      )
        return [];
      const attendance = call.attendees
        .filter((a) => {
          const joined = Date.parse(a.firstJoinedAt);
          return (
            accounts.has(a.accountId) &&
            a.sessionCount > 0 &&
            Number.isFinite(joined) &&
            joined <= now &&
            joined >= now - 90 * DAY
          );
        })
        .sort((a, b) => a.firstJoinedAt.localeCompare(b.firstJoinedAt))[0];
      const key = communityCallKey(call.spaceId, call.seriesId, starts);
      if (!attendance || seen.has(key)) return [];
      seen.add(key);
      return [{ call, attendance }];
    })
    .sort((a, b) =>
      b.attendance.firstJoinedAt.localeCompare(a.attendance.firstJoinedAt),
    );
}
