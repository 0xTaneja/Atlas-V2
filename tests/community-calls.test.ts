import test from "node:test";
import assert from "node:assert/strict";
import {
  CALL_EVENT_TYPE,
  CALL_PARENT,
  CALL_START,
  MEETING_TIME,
  ORIGINAL_START,
  decodeCallAttendance,
  discoverCallOccurrences,
  syncCommunityCalls,
  type CallEvent,
} from "../server/community-calls";
import { communityCallKey, communityCallsFor } from "../shared/community-calls";
import { activityTags } from "../shared/activity-tags";
import { activityStatus } from "../shared/analytics";
import type { CommunityCall, Curator, Snapshot } from "../shared/model";
const now = Date.parse("2026-09-20T12:00:00Z"),
  DAY = 86400000;
const space = "a".repeat(32),
  series = "b".repeat(32),
  account = "c".repeat(32),
  eventId = "d".repeat(32);
const start = now - 10 * DAY;
const person: Curator = {
  id: "curator",
  accountIds: [account],
  legacyIds: [],
  name: "Known curator",
  description: "",
  avatar: "",
  skills: [],
  identity: "resolved",
};
const event = (): CallEvent => ({
  id: eventId,
  name: "Health call",
  typeIds: [CALL_EVENT_TYPE],
  spaceIds: [space],
  valuesList: [
    {
      propertyId: ORIGINAL_START,
      spaceId: space,
      datetime: new Date(start).toISOString(),
      schedule: null,
    },
  ],
  relationsList: [{ typeId: CALL_PARENT, toEntityId: series, spaceId: space }],
});
const attendee = (extra = {}) => ({
  identity: account,
  participantSpaceId: account,
  firstJoinedAt: start / 1000 + 10,
  lastLeftAt: start / 1000 + 3600,
  sessionCount: 2,
  ...extra,
});
const response = (attendees: unknown[] = [attendee()]) => ({
  attendees,
  callEnded: true,
});
const call = (): CommunityCall => ({
  ...discoverCallOccurrences([event()], new Set([space]), now).calls[0],
  checkedAt: new Date(now).toISOString(),
  state: "available",
  ended: true,
  attendees: decodeCallAttendance(response(), new Set([account]), now)
    .attendees,
});
const snapshot = (): Snapshot => ({
  version: 2,
  network: "TESTNET",
  fetchedAt: new Date(now).toISOString(),
  curators: [person],
  spaces: [
    {
      id: space,
      name: "Health",
      kind: "canonical",
      color: "green",
      description: "",
      memberCount: null,
      editorCount: null,
    },
  ],
  memberships: [],
  activities: [],
  proposals: [],
  syncErrors: [],
  coverage: [],
});
const page = (nodes = [event()]) => ({
  entitiesConnection: {
    nodes,
    pageInfo: { endCursor: null, hasNextPage: false },
  },
});

test("call discovery uses Geo's original slot, space-scoped parent and stable occurrence identity", () => {
  const a = event();
  a.valuesList.push({
    propertyId: CALL_START,
    spaceId: space,
    datetime: new Date(start + DAY).toISOString(),
    schedule: null,
  });
  const b = { ...a, id: "e".repeat(32), name: "Duplicate call page" };
  const result = discoverCallOccurrences([a, b], new Set([space]), now);
  assert.equal(result.calls.length, 1);
  assert.equal(result.calls[0].id, communityCallKey(space, series, start));
  assert.deepEqual(result.calls[0].eventIds, [a.id, b.id]);
  a.relationsList.push({
    typeId: CALL_PARENT,
    toEntityId: "f".repeat(32),
    spaceId: space,
  });
  assert.equal(
    discoverCallOccurrences([a], new Set([space]), now).calls.length,
    0,
  );
});
test("call discovery supports UTC schedules, skips ambiguous dates, future calls and non-call entities", () => {
  const a = event();
  a.valuesList = [
    {
      propertyId: MEETING_TIME,
      spaceId: space,
      datetime: null,
      schedule: "DTSTART:20260910T120000Z\nDTEND:20260910T130000Z",
    },
  ];
  assert.equal(
    discoverCallOccurrences([a], new Set([space]), now).calls[0].startsAt,
    new Date(start).toISOString(),
  );
  a.valuesList[0].schedule = "DTSTART;TZID=America/New_York:20260910T120000";
  assert.equal(
    discoverCallOccurrences([a], new Set([space]), now).calls.length,
    0,
  );
  const b = event();
  b.valuesList.push({
    ...b.valuesList[0],
    datetime: new Date(start + DAY).toISOString(),
  });
  assert.equal(discoverCallOccurrences([b], new Set([space]), now).skipped, 1);
  for (const at of [now + DAY, now - 91 * DAY]) {
    b.valuesList = [
      { ...b.valuesList[0], datetime: new Date(at).toISOString() },
    ];
    assert.equal(
      discoverCallOccurrences([b], new Set([space]), now).calls.length,
      0,
    );
  }
  assert.equal(
    discoverCallOccurrences(
      [{ ...event(), typeIds: [] }],
      new Set([space]),
      now,
    ).calls.length,
    0,
  );
});
test("attendance excludes anonymous identities, name matches, future joins, RSVPs and invalid sessions", () => {
  const decoded = decodeCallAttendance(
    response([
      attendee(),
      attendee(),
      attendee({
        identity: "guest",
        participantSpaceId: null,
        name: person.name,
      }),
      attendee({
        participantSpaceId: "f".repeat(32),
        identity: "f".repeat(32),
      }),
      attendee({ firstJoinedAt: now / 1000 + 100 }),
      attendee({ sessionCount: 0 }),
      attendee({ participantSpaceId: "invalid-space", identity: account }),
      { identity: account, name: person.name },
    ]),
    new Set([account]),
    now,
  );
  assert.equal(decoded.attendees.length, 1);
  assert.equal(decoded.attendees[0].sessionCount, 2);
  assert.equal(decoded.excluded, 6);
  assert.throws(() =>
    decodeCallAttendance({ attendees: null }, new Set([account]), now),
  );
});
test("community-call tag counts one occurrence and does not create authored contributions", () => {
  const s = snapshot();
  s.communityCalls = [call(), { ...call(), id: "duplicate source page" }];
  assert.equal(communityCallsFor(person, s, now).length, 1);
  assert.equal(
    activityTags(person, [], s, now)[0].id,
    "active-community-calls",
  );
  assert.equal(activityStatus(person, [], s, now), "active");
  assert.equal(s.activities.length, 0);
  s.curators.push({ ...person, id: "ambiguous" });
  assert.equal(communityCallsFor(person, s, now).length, 0);
  assert.equal(activityStatus(person, [], s, now), "unknown");
});
test("stale, failed, expired and future attendance cannot award a current tag", () => {
  for (const change of [
    { checkedAt: new Date(now - 3 * DAY).toISOString() },
    { state: "unavailable" as const },
    {
      attendees: [
        {
          ...call().attendees[0],
          firstJoinedAt: new Date(now - 91 * DAY).toISOString(),
        },
      ],
    },
    {
      attendees: [
        {
          ...call().attendees[0],
          firstJoinedAt: new Date(now + DAY).toISOString(),
        },
      ],
    },
  ]) {
    const s = snapshot();
    s.communityCalls = [{ ...call(), ...change }];
    assert.equal(communityCallsFor(person, s, now).length, 0);
  }
});
test("sync queries attendance once per occurrence, caches it, replaces removed attendees and retains failed evidence", async () => {
  const s = snapshot();
  let requests = 0;
  const query = async () => page([event(), { ...event(), id: "e".repeat(32) }]);
  const fetcher: typeof fetch = async (url) => {
    requests++;
    assert.match(
      String(url),
      /geobrowser.io\/api\/community-call\/community-call\/attendees\//,
    );
    return new Response(JSON.stringify(response()));
  };
  const first = await syncCommunityCalls(s, { now, query, fetcher });
  assert.equal(first.events, 2);
  assert.equal(first.calls, 1);
  assert.equal(requests, 1);
  assert.equal(s.communityCalls?.[0].attendees.length, 1);
  await syncCommunityCalls(s, { now: now + 3600000, query, fetcher });
  assert.equal(requests, 1);
  await syncCommunityCalls(s, {
    now: now + DAY + 1,
    query,
    fetcher: async () => new Response("unavailable", { status: 503 }),
  });
  assert.equal(s.communityCalls?.[0].state, "unavailable");
  assert.equal(s.communityCalls?.[0].attendees.length, 1);
  assert.equal(communityCallsFor(person, s, now + DAY + 1).length, 0);
  await syncCommunityCalls(s, {
    now: now + DAY + 2,
    query,
    fetcher: async () => new Response(JSON.stringify(response([]))),
  });
  assert.equal(s.communityCalls?.[0].attendees.length, 0);
  await syncCommunityCalls(s, {
    now: now + DAY + 3,
    query: async () => page([]),
    fetcher,
  });
  assert.equal(s.communityCalls?.length, 0);
});
test("discovery failure never replaces saved attendance or extends its freshness", async () => {
  const s = snapshot();
  s.communityCalls = [call()];
  const before = structuredClone(s);
  await assert.rejects(
    syncCommunityCalls(s, {
      now,
      query: async () => {
        throw new Error("Geo unavailable");
      },
    }),
  );
  assert.deepEqual(s, before);
});
test("cached calls do not consume the request budget or starve deferred occurrences", async () => {
  const s = snapshot();
  const nodes = Array.from({ length: 45 }, (_, i) => ({
    ...event(),
    id: i.toString(16).padStart(32, "0"),
    valuesList: [
      {
        ...event().valuesList[0],
        datetime: new Date(now - (i + 1) * DAY).toISOString(),
      },
    ],
  }));
  const options = {
    query: async () => page(nodes),
    fetcher: async () => new Response(JSON.stringify(response([]))),
  };
  const first = await syncCommunityCalls(s, { now, ...options });
  assert.equal(first.requested, 40);
  assert.equal(first.deferred, 5);
  const next = await syncCommunityCalls(s, { now: now + 3600000, ...options });
  assert.equal(next.cached, 40);
  assert.equal(next.requested, 5);
  assert.equal(next.deferred, 0);
  assert.equal(
    s.communityCalls?.filter((c) => c.state === "available").length,
    45,
  );
});
