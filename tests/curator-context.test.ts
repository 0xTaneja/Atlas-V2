import test from "node:test";
import assert from "node:assert/strict";
import { publicSocialUrl, withProfileContext } from "../server/profile-context";
import {
  curatorContextIndex,
  emptyDirectoryFilters,
  filterCurators,
  matchesCurator,
} from "../shared/curator-context";
import {
  blankAnnotation,
  type Activity,
  type Curator,
  type Snapshot,
} from "../shared/model";

const curator = (
  id: string,
  legacyIds: string[],
  accountIds: string[] = [],
): Curator => ({
  id,
  legacyIds,
  accountIds,
  name: "Same Name",
  description: "Research in São Paulo",
  avatar: "",
  skills: ["Research", "Research design"],
  identity: "resolved",
});
const event = (
  id: string,
  version: number,
  spaceIds: string[] = [],
): Activity => ({
  id,
  sourceId: id,
  version,
  kind: "proposal",
  accountId: "account",
  spaceId: null,
  spaceIds,
  attribution: "source",
  title: "Proposal",
  occurredAt: "2026-09-09T00:00:00Z",
});
const snapshot: Snapshot = {
  version: 2,
  network: "geo-testnet",
  fetchedAt: null,
  syncErrors: [],
  coverage: [],
  curators: [
    curator("one", ["legacy-one"], ["account"]),
    curator("two", ["legacy-two"], ["another"]),
    curator("ambiguous", ["legacy-one", "legacy-two"], ["account"]),
  ],
  spaces: [],
  memberships: [
    { accountId: "another", spaceId: "member-space", role: "member" },
  ],
  proposals: [],
  activities: [
    event("p", 1, ["observed-space"]),
    event("p", 1, ["observed-space"]),
    event("p", 2, ["observed-space"]),
  ],
};
const legacyRows = [
  {
    entityId: "legacy-one",
    theme: "Research & Science",
    socialLinks: { github: "@researcher", x: "javascript:alert(1)" },
    ghFollowers: 7,
    status: "sybil",
    tier: "gold",
    notes: "PRIVATE NOTE",
    rating: 5,
    internalRole: "core-team",
  },
];

test("legacy profile enrichment joins exact IDs, preserves records and exposes only public context", () => {
  const result = withProfileContext(snapshot, legacyRows);
  assert.equal(result.curators.length, 3);
  assert.deepEqual(result.curators[0].profileContext, {
    source: "Original Atlas",
    topic: "Research & Science",
    followers: { github: 7 },
    links: [
      {
        platform: "github",
        url: "https://github.com/researcher",
        followers: 7,
      },
    ],
  });
  assert.equal(
    result.curators[1].profileContext,
    undefined,
    "same name is not evidence of identity",
  );
  assert.equal(
    result.curators[2].profileContext,
    undefined,
    "ambiguous legacy IDs are not silently combined",
  );
  assert.equal(
    snapshot.curators[0].profileContext,
    undefined,
    "does not rewrite the source snapshot",
  );
  for (const value of [
    "PRIVATE NOTE",
    "sybil",
    "gold",
    "internalRole",
    "rating",
  ])
    assert.ok(!JSON.stringify(result).includes(value), value);
});
test("social URLs restrict platform hosts, remove tracking and reject malformed or missing values", () => {
  assert.equal(publicSocialUrl("@atlas", "x"), "https://x.com/atlas");
  assert.equal(
    publicSocialUrl(
      "http://www.linkedin.com/in/curator?track=1#about",
      "linkedin",
    ),
    "https://www.linkedin.com/in/curator",
  );
  assert.equal(
    publicSocialUrl("github.com/atlas", "github"),
    "https://github.com/atlas",
  );
  for (const invalid of [
    "javascript:alert(1)",
    "https://github.com.evil.test/atlas",
    "https://user:pass@github.com/atlas",
    "https://github.com/",
    "none",
    "N/A",
    "null",
    " ",
    null,
  ])
    assert.equal(publicSocialUrl(invalid, "github"), null, String(invalid));
});
test("directory counts deduplicate activity versions and separate membership from contributions", () => {
  const index = curatorContextIndex(snapshot, snapshot.activities);
  assert.equal(index.get("one")!.events.length, 2);
  assert.equal(
    index.get("ambiguous")!.events.length,
    2,
    "distinct source identity records remain distinct",
  );
  assert.equal(index.get("two")!.events.length, 0);
  assert.deepEqual([...index.get("two")!.spaces], ["member-space"]);
  const empty = curatorContextIndex(snapshot, []);
  assert.equal(empty.get("one")!.events.length, 0);
  assert.equal(
    empty.get("one")!.last,
    "2026-09-09T00:00:00Z",
    "all-time last observed is separate from window count",
  );
});
test("directory searches bios, exact skills and socials while keeping private filters editor-only", () => {
  const world = withProfileContext(snapshot, legacyRows),
    index = curatorContextIndex(world, world.activities);
  const a = {
    ...blankAnnotation("one"),
    status: "active" as const,
    internalRole: "core-team" as const,
    tier: "gold" as const,
    rating: 4,
  };
  const filter = (
    extra: Partial<typeof emptyDirectoryFilters>,
    editor = false,
  ) =>
    filterCurators(
      world,
      index,
      { ...emptyDirectoryFilters, ...extra },
      [a],
      editor,
    ).map((c) => c.id);
  assert.ok(matchesCurator(world.curators[0], "sao researcher"));
  assert.deepEqual(filter({ social: "github", topic: "Research & Science" }), [
    "one",
  ]);
  assert.deepEqual(filter({ skill: "research d" }), []);
  assert.equal(filter({ skill: " research " }).length, 3);
  assert.deepEqual(filter({ space: "member-space" }), ["two"]);
  assert.deepEqual(filter({ space: "observed-space" }), ["one", "ambiguous"]);
  assert.equal(
    filter({ status: "sybil", team: "core-devs", rating: "5" }).length,
    3,
  );
  assert.deepEqual(
    filter(
      { status: "active", team: "core-team", rating: "4", tier: "gold" },
      true,
    ),
    ["one"],
  );
  assert.deepEqual(filter({ rating: "5" }, true), []);
});
