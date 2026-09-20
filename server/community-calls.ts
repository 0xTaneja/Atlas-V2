import { z } from "zod";
import { graphql } from "./geo";
import {
  communityAttendanceUrl,
  communityCallKey,
} from "../shared/community-calls";
import type { CommunityCall, Snapshot } from "../shared/model";

// Verified against Geo's event schema, frontend client and live attendance API.
export const CALL_EVENT_TYPE = "0419ca20118b4cdb84dfdb9ed73b50c2";
export const CALL_PARENT = "6da0310b8aaa46f79f1f23ea5d6df686";
export const ORIGINAL_START = "660686547e2084faef521eaebbc848f8";
export const CALL_START = "2d696bf0510f403e985b8cd1e73feb9b";
export const MEETING_TIME = "3ae3d1efebfc433da4bdebaa823348c9";
const DAY = 86400000;
const uuid = (value: unknown): string | null =>
  typeof value === "string" &&
  /^(?:[0-9a-f]{32}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(value)
    ? value.replaceAll("-", "").toLowerCase()
    : null;
export interface CallEvent {
  id: string;
  name: string | null;
  typeIds: string[];
  spaceIds: string[];
  valuesList: {
    propertyId: string;
    spaceId: string;
    datetime: string | null;
    schedule: unknown;
  }[];
  relationsList: { typeId: string; toEntityId: string; spaceId: string }[];
}
type Page = {
  entitiesConnection: {
    nodes: CallEvent[];
    pageInfo: { endCursor: string | null; hasNextPage: boolean };
  };
};
const QUERY = `query AtlasCommunityCalls($spaces:[UUID!]!, $after:Cursor) {
  entitiesConnection(first:50, after:$after, typeId:"${CALL_EVENT_TYPE}", filter:{spaceIds:{overlaps:$spaces}}, orderBy:UPDATED_AT_DESC) {
    pageInfo {endCursor hasNextPage}
    nodes {id name typeIds spaceIds
      valuesList(first:30, filter:{propertyId:{in:["${ORIGINAL_START}","${CALL_START}","${MEETING_TIME}"]}}) {propertyId spaceId datetime schedule}
      relationsList(first:30, filter:{typeId:{is:"${CALL_PARENT}"}}) {typeId toEntityId spaceId}
    }
  }
}`;

/** Geo uses the original slot even when a curator overrides the displayed time. */
export function discoverCallOccurrences(
  events: CallEvent[],
  spaces: Set<string>,
  now: number,
) {
  const calls = new Map<string, CommunityCall>();
  let skipped = 0;
  for (const event of events) {
    if (!uuid(event.id) || !event.typeIds.includes(CALL_EVENT_TYPE)) {
      skipped++;
      continue;
    }
    for (const spaceId of event.spaceIds.filter((id) => spaces.has(id))) {
      if (event.valuesList.length >= 30 || event.relationsList.length >= 30) {
        skipped++;
        continue;
      }
      const parents = [
        ...new Set(
          event.relationsList
            .filter((r) => r.spaceId === spaceId && r.typeId === CALL_PARENT)
            .map((r) => uuid(r.toEntityId)),
        ),
      ];
      if (parents.length !== 1 || !parents[0]) {
        skipped++;
        continue;
      }
      let start: number | null = null;
      let ambiguous = false;
      for (const property of [ORIGINAL_START, CALL_START, MEETING_TIME]) {
        const values = event.valuesList.filter(
          (v) => v.spaceId === spaceId && v.propertyId === property,
        );
        const candidates = new Set<number>();
        for (const value of values) {
          let raw = value.datetime;
          if (property === MEETING_TIME) {
            // A floating/time-zone RRULE is not an unambiguous occurrence ID.
            const match =
              typeof value.schedule === "string"
                ? /^DTSTART:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\r?$/m.exec(
                    value.schedule,
                  )
                : null;
            raw = match
              ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}Z`
              : null;
          }
          const parsed =
            raw && /(?:Z|[+-]\d{2}:\d{2})$/i.test(raw) ? Date.parse(raw) : NaN;
          if (Number.isFinite(parsed)) candidates.add(parsed);
        }
        if (candidates.size > 1) {
          ambiguous = true;
          break;
        }
        if (candidates.size === 1) {
          start = [...candidates][0];
          break;
        }
      }
      if (ambiguous || start === null) {
        skipped++;
        continue;
      }
      if (start > now || start < now - 90 * DAY) continue;
      const id = communityCallKey(spaceId, parents[0], start);
      const previous = calls.get(id);
      if (previous)
        previous.eventIds = [...new Set([...previous.eventIds, event.id])];
      else
        calls.set(id, {
          id,
          spaceId,
          seriesId: parents[0],
          eventIds: [event.id],
          name: event.name || "Community call",
          startsAt: new Date(start).toISOString(),
          checkedAt: null,
          state: "unavailable",
          ended: false,
          attendees: [],
        });
    }
  }
  return { calls: [...calls.values()], skipped };
}

const responseSchema = z.object({
  attendees: z.array(z.unknown()).max(10000),
  callEnded: z.boolean(),
});
const attendeeSchema = z.object({
  identity: z.string().optional(),
  participantSpaceId: z.string().nullish(),
  firstJoinedAt: z.number().finite().positive(),
  lastLeftAt: z.number().finite().nonnegative().nullish(),
  sessionCount: z.number().int().positive(),
});
export function decodeCallAttendance(
  input: unknown,
  accounts: Set<string>,
  now: number,
) {
  const body = responseSchema.parse(input);
  const attendees = new Map<string, CommunityCall["attendees"][number]>();
  let excluded = 0;
  for (const row of body.attendees) {
    const parsed = attendeeSchema.safeParse(row);
    if (!parsed.success) {
      excluded++;
      continue;
    }
    const value = parsed.data;
    const accountId =
      value.participantSpaceId == null
        ? uuid(value.identity)
        : uuid(value.participantSpaceId);
    const first = value.firstJoinedAt * 1000;
    const last = value.lastLeftAt ? value.lastLeftAt * 1000 : null;
    if (
      !accountId ||
      !accounts.has(accountId) ||
      first > now ||
      (last !== null && (last < first || last > now))
    ) {
      excluded++;
      continue;
    }
    const incoming = {
      accountId,
      firstJoinedAt: new Date(first).toISOString(),
      lastLeftAt: last === null ? null : new Date(last).toISOString(),
      sessionCount: value.sessionCount,
    };
    const old = attendees.get(accountId);
    attendees.set(
      accountId,
      old
        ? {
            ...incoming,
            firstJoinedAt: [
              old.firstJoinedAt,
              incoming.firstJoinedAt,
            ].sort()[0],
            lastLeftAt:
              old.lastLeftAt && incoming.lastLeftAt
                ? [old.lastLeftAt, incoming.lastLeftAt].sort().at(-1)!
                : null,
            sessionCount: Math.max(old.sessionCount, incoming.sessionCount),
          }
        : incoming,
    );
  }
  return {
    attendees: [...attendees.values()],
    ended: body.callEnded,
    excluded,
  };
}

export async function syncCommunityCalls(
  snapshot: Snapshot,
  options: {
    now?: number;
    query?: (
      query: string,
      variables: Record<string, unknown>,
    ) => Promise<Page>;
    fetcher?: typeof fetch;
  } = {},
) {
  const now = options.now ?? Date.now();
  const query =
    options.query ?? ((q, variables) => graphql<Page>(q, variables));
  const fetcher = options.fetcher ?? fetch;
  const spaces = new Set(snapshot.spaces.map((s) => s.id));
  const accounts = new Set(
    snapshot.curators
      .flatMap((c) => c.accountIds)
      .map(uuid)
      .filter((s): s is string => s !== null),
  );
  const events: CallEvent[] = [];
  let after: string | null = null,
    complete = false;
  for (let page = 0; page < 4; page++) {
    const data: Page = await query(QUERY, { spaces: [...spaces], after });
    const connection = data.entitiesConnection;
    if (!connection || !Array.isArray(connection.nodes))
      throw new Error("Invalid community-call discovery response");
    events.push(...connection.nodes);
    if (!connection.pageInfo.hasNextPage) {
      complete = true;
      break;
    }
    const cursor = connection.pageInfo.endCursor;
    if (!cursor || cursor === after)
      throw new Error("Community-call pagination did not advance");
    after = cursor;
  }
  const discovered = discoverCallOccurrences(events, spaces, now);
  const previous = new Map(
    (snapshot.communityCalls ?? []).map((c) => [c.id, c]),
  );
  const next = new Map<string, CommunityCall>();
  // On truncated discovery retain older evidence, with its original freshness.
  if (!complete)
    for (const call of previous.values())
      if (spaces.has(call.spaceId)) next.set(call.id, call);
  let requested = 0,
    cached = 0,
    failed = 0,
    deferred = 0,
    excluded = 0;
  const jobs: CommunityCall[] = [];
  for (const call of discovered.calls) {
    const old = previous.get(call.id);
    const age = now - Date.parse(old?.checkedAt ?? "");
    if (
      old?.state === "available" &&
      age >= 0 &&
      age < (old.ended ? DAY : 30 * 60000)
    ) {
      next.set(call.id, { ...old, eventIds: call.eventIds, name: call.name });
      cached++;
    } else if (jobs.length < 40) jobs.push(call);
    else {
      next.set(
        call.id,
        old ? { ...old, eventIds: call.eventIds, name: call.name } : call,
      );
      deferred++;
    }
  }
  for (let i = 0; i < jobs.length; i += 2) {
    await Promise.all(
      jobs.slice(i, i + 2).map(async (call) => {
        const old = previous.get(call.id);
        requested++;
        try {
          const response = await fetcher(communityAttendanceUrl(call), {
            signal: AbortSignal.timeout(15000),
            redirect: "error",
            headers: { Accept: "application/json" },
          });
          if (!response.ok)
            throw new Error(`Attendance HTTP ${response.status}`);
          if (Number(response.headers.get("content-length")) > 2_000_000)
            throw new Error("Attendance response too large");
          const raw = await response.text();
          if (raw.length > 2_000_000)
            throw new Error("Attendance response too large");
          const decoded = decodeCallAttendance(JSON.parse(raw), accounts, now);
          excluded += decoded.excluded;
          next.set(call.id, {
            ...call,
            checkedAt: new Date(now).toISOString(),
            state: "available",
            attendees: decoded.attendees,
            ended: decoded.ended,
          });
        } catch {
          // Failed refreshes preserve history without presenting it as current.
          next.set(call.id, {
            ...(old ?? call),
            eventIds: call.eventIds,
            name: call.name,
            state: "unavailable",
          });
          failed++;
        }
      }),
    );
  }
  snapshot.communityCalls = [...next.values()].sort((a, b) =>
    b.startsAt.localeCompare(a.startsAt),
  );
  snapshot.coverage = snapshot.coverage.filter(
    (c) => c.source !== "Community calls",
  );
  snapshot.coverage.push({
    source: "Community calls",
    state:
      failed && failed === requested && !cached ? "unavailable" : "partial",
    detail: `${events.length} published call events checked in ${spaces.size} configured spaces; ${discovered.calls.length} unique occurrences within 90 days. ${requested} attendance requests, ${cached} cached, ${deferred} deferred, ${failed} unavailable, ${excluded} anonymous/unlinked/invalid rows excluded. ${discovered.skipped} ambiguous or unsupported event records skipped. ${complete ? "Published-event discovery complete" : "Discovery capped at 200 events"}; attendance requests capped at 40 per sync. Attendance comes from Geo's public call service, not RSVPs or event authors. Calls without published events are not covered. Ended-call attendance is cached for 24 hours.`,
  });
  return {
    events: events.length,
    calls: discovered.calls.length,
    requested,
    cached,
    deferred,
    failed,
    excluded,
    skipped: discovered.skipped,
  };
}
