import test from "node:test";
import assert from "node:assert/strict";
import {
  syncSemanticActivity,
  mergeSemanticEdit,
  SEMANTIC_TYPES,
} from "../server/semantic-activity";
import { buildAnalytics, defaultAnalyticsFilters } from "../shared/analytics";
import { blankAnnotation, type Activity, type Snapshot } from "../shared/model";
import { traceReviewSchema } from "../shared/review-schema";
import { emptyReview } from "../shared/trace";
const at = "2026-09-17T12:00:00Z";
const event: Activity = {
  id: "edit:edit-1:101",
  sourceId: "edit-1",
  accountId: "recorder",
  spaceId: "space-1",
  kind: "edit",
  occurredAt: at,
  title: "Recorded a debate",
  attribution: "source",
};
const snapshot = (): Snapshot => ({
  version: 2,
  network: "geo-testnet",
  fetchedAt: at,
  activities: [event],
  proposals: [],
  spaces: [],
  memberships: [],
  coverage: [],
  syncErrors: [],
  curators: ["recorder", "speaker"].map((id) => ({
    id,
    accountIds: [id],
    legacyIds: [],
    name: id,
    description: "",
    avatar: "",
    skills: [],
    identity: "resolved",
    directory: "listed",
  })),
});

test("debate enrichment preserves a single edit, all typed contexts, and the actual recorder", () => {
  const comment = mergeSemanticEdit(
    event,
    { ...event, entityIds: ["comment-entity"] },
    "comment",
  );
  const debate = mergeSemanticEdit(
    comment,
    { ...event, spaceId: "space-2", entityIds: ["debate-entity"] },
    "debate",
  );
  assert.equal(debate.id, event.id);
  assert.equal(debate.accountId, "recorder");
  // Editing a debate record is not a debate; the only other typed context wins.
  assert.equal(debate.kind, "comment");
  assert.deepEqual(debate.observedKinds, ["comment", "debate"]);
  assert.deepEqual(debate.spaceIds, ["space-1", "space-2"]);
  const s = { ...snapshot(), activities: [debate, debate] };
  const all = buildAnalytics(s, 30, defaultAnalyticsFilters, Date.parse(at));
  assert.equal(all.current.length, 1);
  assert.equal(
    buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, kind: "debate", person: "recorder" },
      Date.parse(at),
    ).current.length,
    0,
  );
  assert.equal(
    buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, kind: "comment" },
      Date.parse(at),
    ).current.length,
    1,
  );
  assert.equal(
    buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, person: "speaker" },
      Date.parse(at),
    ).current.length,
    0,
  );
  const fields = {
    ...blankAnnotation("recorder"),
    review: {
      ...emptyReview(),
      citations: [{ number: 1, event: debate, capturedAt: at, snapshotAt: at }],
      nextCitationNumber: 2,
    },
  };
  assert.equal(traceReviewSchema.safeParse(fields.review).success, true);
});

test("person filtering uses stable IDs and cannot bypass global account ambiguity or population", () => {
  const s = snapshot();
  s.curators[1].name = s.curators[0].name;
  assert.equal(
    buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, person: "speaker" },
      Date.parse(at),
    ).current.length,
    0,
  );
  s.curators[1].accountIds = ["recorder"];
  s.curators[1].directory = "review";
  assert.equal(
    buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, person: "recorder" },
      Date.parse(at),
    ).current.length,
    0,
  );
  assert.equal(
    buildAnalytics(
      s,
      30,
      { ...defaultAnalyticsFilters, person: "speaker" },
      Date.parse(at),
    ).rows.length,
    0,
  );
});

for (const ambiguous of [false, true])
  test(`debate sync ${ambiguous ? "retains history when edit versions are ambiguous" : "uses the verified type and history author without adding a duplicate"}`, async (t) => {
    const queries: string[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string | URL, init?: RequestInit) => {
        if (String(url).includes("/versioned/"))
          return Response.json({
            versions: [
              {
                editId: "edit-1",
                name: "Alice vs Bob",
                createdById: "recorder",
                createdAt: at,
              },
            ],
          });
        const body = JSON.parse(String(init?.body));
        queries.push(body.query);
        if (body.query.includes("AtlasSemanticActivity"))
          return Response.json({
            data: {
              debate: {
                nodes: [
                  {
                    id: "debate-entity",
                    name: "Alice vs Bob",
                    spaceIds: ["space-1"],
                  },
                ],
              },
            },
          });
        if (body.query.includes("AtlasSemanticKeys"))
          return Response.json({
            data: {
              editVersionsConnection: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  { editId: "edit-1", versionKey: "101" },
                  ...(ambiguous
                    ? [{ editId: "edit-1", versionKey: "102" }]
                    : []),
                ],
              },
            },
          });
        throw new Error("Unexpected request");
      },
    );
    const s = snapshot();
    await syncSemanticActivity(s, ["debate"]);
    assert.equal(s.activities.length, 1);
    assert.equal(s.activities[0].kind, "edit");
    assert.deepEqual(
      s.activities[0].observedKinds ?? [],
      ambiguous ? [] : ["debate"],
    );
    assert.equal(s.activities[0].accountId, "recorder");
    assert.ok(queries[0].includes(SEMANTIC_TYPES.debate));
    assert.equal(s.coverage[0].state, "partial");
    assert.ok(s.coverage[0].detail.includes("not participant names"));
  });
