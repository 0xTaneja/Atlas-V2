import test from "node:test";
import assert from "node:assert/strict";
import { compareFollowers, DAY } from "../shared/analytics";
import { activityPresentation, activityTags } from "../shared/activity-tags";
import { curatorContextIndex } from "../shared/curator-context";
import { spacePeople, spaceProposals } from "../shared/space-people";
import { indexActivity } from "../shared/trace";
import {
  createProposalReader,
  ProposalContentError,
} from "../server/proposal-content";
import { withProfileContext } from "../server/profile-context";
import { mergeSemanticEdit } from "../server/semantic-activity";
import {
  enrichProposalWork,
  FACT_CHECK_RELATION,
} from "../server/proposal-work";
import type { Activity, Curator, Snapshot } from "../shared/model";
const now = Date.parse("2026-09-20T12:00:00Z"),
  at = (days: number) => new Date(now - days * DAY).toISOString();
const person: Curator = {
  id: "p",
  accountIds: ["a"],
  name: "Person",
  description: "",
  avatar: "",
  legacyIds: ["legacy"],
  skills: [],
  identity: "resolved",
};
const event = (
  id: string,
  age = 1,
  extra: Partial<Activity> = {},
): Activity => ({
  id,
  kind: "edit",
  accountId: "a",
  sourceId: id,
  spaceId: "s",
  attribution: "source",
  title: id,
  occurredAt: at(age),
  ...extra,
});
const source = (events: Activity[] = []): Snapshot => ({
  version: 2,
  network: "TESTNET",
  fetchedAt: at(0),
  curators: [person],
  activities: events,
  spaces: [],
  memberships: [],
  proposals: [],
  syncErrors: [],
  coverage: [],
});
test("followers expose all retained counts without requiring a valid social URL; unknown stays last both ways", () => {
  const s = withProfileContext(source(), [
    {
      entityId: "legacy",
      xFollowers: 0,
      ghFollowers: 100,
      liFollowers: 999,
      socialLinks: { x: "javascript:bad" },
    },
  ]);
  assert.deepEqual(s.curators[0].profileContext?.followers, {
    x: 0,
    github: 100,
    linkedin: 999,
  });
  assert.equal(s.curators[0].profileContext?.links.length, 0);
  const high = {
    ...person,
    id: "high",
    profileContext: {
      source: "Original Atlas" as const,
      links: [],
      followers: { github: 500 },
    },
  };
  for (const direction of ["asc", "desc"] as const) {
    const sorted = [person, high, s.curators[0]].sort((a, b) =>
      compareFollowers(a, b, "github", direction),
    );
    assert.equal(sorted[2], person);
    assert.equal(sorted[0], direction === "asc" ? s.curators[0] : high);
  }
});
test("activity presentation has one level while preserving declining volume and work types", () => {
  const events = [
    ...Array.from({ length: 20 }, (_, i) =>
      event("current" + i, 1, { workTypes: ["dataset"] }),
    ),
    ...Array.from({ length: 25 }, (_, i) => event("previous" + i, 40)),
  ];
  const tags = activityTags(person, events, source(events), now);
  const high = activityPresentation("active", tags);
  assert.equal(high.label, "Very active");
  assert.equal(high.trend?.id, "less-active");
  assert.deepEqual(
    high.work.map((t) => t.id),
    ["active-s1"],
  );
  const low = activityPresentation(
    "active",
    tags.filter((t) => t.id !== "very-active"),
  );
  assert.equal(low.label, "Less active");
  assert.equal(low.trend, undefined);
  assert.equal(activityPresentation("active", []).label, "Active");
  assert.equal(activityPresentation("inactive", []).label, "Inactive");
  // Work evidence must not overwrite a missing/stale automatic status.
  assert.equal(activityPresentation("unknown", tags).label, "Activity unknown");
  assert.equal(activityPresentation("unknown", tags).trend, undefined);
});
test("activity tags can coexist and use unique dated evidence, not biography or debate recorder names", () => {
  const events = [
    ...Array.from({ length: 20 }, (_, i) =>
      event("current" + i, 1, { workTypes: ["injection", "dataset"] }),
    ),
    ...Array.from({ length: 25 }, (_, i) => event("previous" + i, 40)),
    event("ranking", 5, { kind: "ranking" }),
  ];
  const s = source(events);
  assert.deepEqual(
    activityTags(person, [...events, events[0]], s, now).map((t) => t.id),
    [
      "very-active",
      "less-active",
      "active-s2",
      "active-injection",
      "active-s1",
    ],
  );
  const recording = source([event("recorded", 1, { kind: "debate" })]);
  assert.deepEqual(
    activityTags(person, recording.activities, recording, now),
    [],
  );
  recording.debateParticipation = [
    {
      accountId: "a",
      entityId: "debate",
      spaceId: "s",
      relationId: "r",
      recordedAt: at(1),
    },
  ];
  assert.equal(
    activityTags(person, recording.activities, recording, now)[0].id,
    "active-s2",
  );
  assert.deepEqual(
    activityTags(person, events, { ...s, fetchedAt: at(3) }, now),
    [],
  );
  assert.deepEqual(
    activityTags(
      person,
      events,
      { ...s, curators: [person, { ...person, id: "ambiguous" }] },
      now,
    ),
    [],
  );
  assert.deepEqual(
    activityTags(
      person,
      [event("future", -1, { workTypes: ["dataset"] })],
      s,
      now,
    ),
    [],
  );
  assert.deepEqual(
    activityTags(
      person,
      [event("old", 91, { workTypes: ["dataset"] })],
      s,
      now,
    ),
    [],
  );
});
test("typed work enrichment keeps one edit identity and retains every source context", () => {
  const a = mergeSemanticEdit(
    undefined,
    event("one", 1, { entityIds: ["story"] }),
    "injection",
  );
  const b = mergeSemanticEdit(
    a,
    event("one", 1, { entityIds: ["dataset"] }),
    "dataset",
  );
  const c = mergeSemanticEdit(
    b,
    event("one", 1, { entityIds: ["debate"] }),
    "debate",
  );
  // Editing a debate record keeps the edit identity; the debate context is retained.
  assert.equal(c.kind, "edit");
  assert.deepEqual(c.observedKinds, ["debate"]);
  assert.deepEqual(c.workTypes, ["injection", "dataset"]);
  assert.equal(c.id, "one");
  assert.deepEqual(c.entityIds, ["story", "dataset", "debate"]);
});
test("space roles remain separate, aliases do not duplicate rosters, proposal versions count once", () => {
  const s = source();
  s.curators.push({ ...person, id: "alias", duplicateOf: "p" });
  s.memberships = [{ accountId: "a", spaceId: "s", role: "editor" }];
  assert.equal(spacePeople(s, "s", "member").length, 0);
  assert.equal(spacePeople(s, "s", "editor").length, 1);
  s.proposals = [1, 2].map((version) => ({
    id: "proposal",
    version,
    spaceId: "s",
    accountId: "a",
    createdAt: at(2),
    name: "proposal",
    executedAt: null,
    unexecutableAt: null,
    mode: "FAST",
    yes: "1",
    no: "0",
    abstain: "0",
    startsAt: null,
    endsAt: null,
    actions: [],
  }));
  assert.equal(spaceProposals(s, "s").length, 1);
  assert.equal(spaceProposals(s, "s")[0].version, 2);
  assert.equal(curatorContextIndex(s, []).get(person.id)?.last, at(2));
});
const id = "a".repeat(32),
  spaceId = "b".repeat(32);
const status = {
  proposalId: id,
  spaceId,
  proposalVersion: 2,
  status: "ACCEPTED",
};
const page = {
  proposalId: id,
  spaceId,
  proposalStatus: "executed",
  entities: [],
  pagination: { cursor: null, hasMore: false, totalEntities: 0 },
};
test("proposal reader validates references, coalesces requests, expires cache and preserves pagination", async () => {
  let calls = 0,
    time = now;
  const paths: string[] = [];
  const read = createProposalReader(
    async (input) => {
      calls++;
      paths.push(String(input));
      return Response.json(String(input).includes("/status") ? status : page);
    },
    () => time,
  );
  const [a, b] = await Promise.all([
    read({ id, spaceId }),
    read({ id, spaceId }),
  ]);
  assert.deepEqual(a, b);
  assert.equal(calls, 2);
  assert.equal(a.version, 2);
  await read({ id, spaceId });
  assert.equal(calls, 2);
  await read({ id, spaceId, cursor: "opaque/+=?" });
  assert.ok(paths.at(-1)!.includes("cursor=opaque%2F%2B%3D%3F"));
  await assert.rejects(
    read({ id: "../../secrets", spaceId }),
    (e: unknown) => e instanceof ProposalContentError && e.status === 400,
  );
  time += 6 * 60_000;
  await read({ id, spaceId });
  assert.equal(calls, 6);
});
for (const mode of [
  "missing",
  "encoding",
  "malformed",
  "mismatch",
  "stalled",
] as const)
  test(`proposal reader reports ${mode} instead of showing false empty data`, async () => {
    const read = createProposalReader(async (input) =>
      String(input).includes("/status")
        ? Response.json(status)
        : mode === "missing"
          ? new Response("", { status: 404 })
          : mode === "encoding"
            ? new Response("", { status: 422 })
            : Response.json(
                mode === "malformed"
                  ? {}
                  : mode === "mismatch"
                    ? { ...page, proposalId: "c".repeat(32) }
                    : {
                        ...page,
                        pagination: {
                          cursor: null,
                          hasMore: true,
                          totalEntities: 2,
                        },
                      },
              ),
    );
    await assert.rejects(
      read({ id, spaceId }),
      (e: unknown) => e instanceof ProposalContentError,
    );
  });
test("fact-check work requires an explicit changed relation in the matching proposal version", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string | URL) =>
    Response.json(
      String(input).includes("/status")
        ? status
        : {
            ...page,
            entities: [
              {
                entityId: "e",
                name: "Claim",
                values: [],
                blocks: [],
                relations: [
                  {
                    relationId: "r",
                    typeId: FACT_CHECK_RELATION,
                    spaceId,
                    changeType: "ADD",
                    before: null,
                    after: {
                      toEntityId: "source",
                      toSpaceId: null,
                      position: null,
                    },
                  },
                ],
              },
            ],
          },
    ),
  );
  const s = source();
  s.proposals = [
    {
      id,
      version: 2,
      spaceId,
      accountId: "a",
      name: "Fact check",
      createdAt: at(1),
      mode: "FAST",
      yes: "1",
      no: "0",
      abstain: "0",
      startsAt: null,
      endsAt: null,
      executedAt: null,
      unexecutableAt: null,
      actions: [{ type: "PUBLISH", contentUri: "ipfs://test", targetId: null }],
    },
  ];
  await enrichProposalWork(s, createProposalReader(fetch));
  assert.deepEqual(s.proposals[0].workTypes, ["fact-check"]);
  s.activities.push(
    event("original-proposal-event", 1, {
      kind: "proposal",
      sourceId: id,
      version: 2,
    }),
  );
  const indexed = indexActivity(s).get("a")!;
  assert.equal(indexed.length, 1);
  assert.equal(indexed[0].id, "original-proposal-event");
  assert.deepEqual(indexed[0].workTypes, ["fact-check"]);
  assert.equal(activityTags(person, indexed, s, now)[0].id, "active-s1");
  assert.equal(
    s.activities[0].workTypes,
    undefined,
    "index enrichment does not mutate saved evidence",
  );
});
