import test from "node:test";
import assert from "node:assert/strict";
import type { Activity, Curator, Snapshot } from "../shared/model";
import {
  buildNetwork,
  edgePath,
  layoutNetwork,
  networkIndex,
  focusedNetworkLinks,
  relationshipLabel,
} from "../src/network/model";

const person = (
  id: string,
  accountId: string,
  skills: string[] = [],
): Curator => ({
  id,
  name: id,
  accountIds: [accountId],
  skills,
  identity: "resolved",
  avatar: "",
  description: "",
  legacyIds: [],
});
test("focused map keeps actual anchor links and expands the selected peer's evidence", () => {
  const scene = build();
  const focused = focusedNetworkLinks(scene.links, "Ada", null);
  assert.equal(focused.length, 3);
  assert.ok(focused.every((e) => scene.links.includes(e)));
  assert.ok(
    focused.some((e) => e.from === "curator:Bea" && e.to === "space:s"),
  );
  const expanded = focusedNetworkLinks(scene.links, "Ada", "curator:Bea");
  assert.deepEqual(
    expanded.filter((e) => e.from === "curator:Bea"),
    scene.links.filter((e) => e.from === "curator:Bea"),
  );
});
test("shared context appears before unrelated records and topics/teams use explicit fields", () => {
  const world = {
    ...snapshot,
    curators: [
      person("Anchor", "x", ["Research"]),
      person("A unrelated", "a"),
      {
        ...person("Z shared", "z", ["research"]),
        profileContext: {
          source: "Original Atlas" as const,
          topic: "Research & Science",
          links: [],
        },
      },
    ],
  };
  const graph = build({
    snapshot: world,
    index: networkIndex(world, []),
    anchorId: "Anchor",
    grouping: "skills",
  });
  assert.deepEqual(
    graph.people.map((c) => c.id),
    ["Anchor", "Z shared", "A unrelated"],
  );
  const topics = build({
    snapshot: world,
    index: networkIndex(world, []),
    anchorId: "Anchor",
    grouping: "topics",
  });
  assert.deepEqual(
    topics.links.map((e) => [e.from, e.relation]),
    [["curator:Z shared", "imported topic"]],
  );
  assert.equal(
    build({ grouping: "teams" }).links.length,
    0,
    "teams cannot be inferred from names or activity",
  );
});
const event = (
  id: string,
  accountId: string | null,
  spaceIds: string[],
): Activity => ({
  id,
  accountId,
  spaceIds,
  spaceId: spaceIds[0] ?? null,
  kind: "edit",
  title: id,
  sourceId: id,
  occurredAt: "2026-09-09T00:00:00Z",
  attribution: "source",
});
const snapshot: Snapshot = {
  version: 2,
  network: "geo-testnet",
  fetchedAt: null,
  coverage: [],
  syncErrors: [],
  proposals: [],
  curators: [
    person("Ada", "shared", [" Research ", "research"]),
    person("Bea", "b", ["RESEARCH"]),
    {
      ...person("Unresolved", "shared", ["Research design"]),
      identity: "unresolved",
    },
  ],
  spaces: [
    {
      id: "s",
      name: "AI",
      kind: "canonical",
      color: "#777",
      description: "",
      memberCount: 2,
      editorCount: 1,
    },
    {
      id: "ds",
      name: "AI Dataset",
      kind: "dataset",
      color: "#777",
      description: "",
      memberCount: 0,
      editorCount: 0,
    },
  ],
  memberships: [
    { accountId: "shared", spaceId: "s", role: "member" },
    { accountId: "b", spaceId: "s", role: "editor" },
  ],
  activities: [
    event("multi", "b", ["s", "outside"]),
    event("no-space", "shared", []),
    event("anonymous", null, ["ds"]),
  ],
};
function build(overrides: Partial<Parameters<typeof buildNetwork>[0]> = {}) {
  return buildNetwork({
    snapshot,
    index: networkIndex(snapshot, snapshot.activities),
    anchorId: "Ada",
    grouping: "spaces",
    scope: "all",
    relation: "all",
    query: "",
    page: 0,
    groupPage: 0,
    compact: false,
    ...overrides,
  });
}
test("V8 graph links use recorded relations and retain unresolved identities separately", () => {
  const graph = build();
  assert.equal(graph.people.length, 3);
  assert.equal(graph.links.length, 4);
  assert.equal(
    graph.links.find((e) => e.from === "curator:Ada")?.relation,
    "member",
  );
  assert.equal(
    graph.links.find((e) => e.from === "curator:Unresolved")?.relation,
    "member",
  );
  assert.equal(
    graph.links.find((e) => e.to === "space:outside")?.from,
    "curator:Bea",
  );
  assert.ok(
    !graph.links.some(
      (e) => e.to === "space:ds" || e.to === "space:unattributed",
    ),
  );
  assert.equal(graph.nodes.find((n) => n.id === "ds")?.kind, "dataset");
  assert.ok(graph.nodes.every((n) => n.radius <= 14));
});
test("graph scope and relation filters preserve membership independently of observed activity", () => {
  const editors = build({ relation: "editor" });
  assert.deepEqual(
    editors.people.map((c) => c.id),
    ["Bea"],
  );
  assert.deepEqual(
    editors.links.map((e) => e.relation),
    ["editor"],
  );
  assert.deepEqual(
    build({ scope: "outside" }).people.map((c) => c.id),
    ["Bea"],
  );
  assert.equal(build({ scope: "unattributed" }).links.length, 0);
  const noActivity = build({ index: networkIndex(snapshot, []) });
  assert.equal(noActivity.links.length, 3);
  assert.ok(!noActivity.links.some((e) => e.relation.includes("contributed")));
});
test("profile skills connect exact normalized values without inventing relationships", () => {
  const graph = build({ grouping: "skills" });
  assert.equal(graph.nodes.filter((n) => n.kind === "skill").length, 2);
  assert.deepEqual(
    graph.links
      .filter((e) => e.to === "skill:research")
      .map((e) => e.from)
      .sort(),
    ["curator:Ada", "curator:Bea"],
  );
  assert.deepEqual(
    graph.links
      .filter((e) => e.to === "skill:research design")
      .map((e) => e.from),
    ["curator:Unresolved"],
  );
});
test("bounded graph pages retain the anchor and make every matching record accessible", () => {
  const many = {
    ...snapshot,
    curators: Array.from({ length: 39 }, (_, i) =>
      person(`Person ${i}`, `a${i}`),
    ),
  };
  const index = networkIndex(many, []),
    anchorId = many.curators[0].id;
  for (const compact of [false, true]) {
    const seen = new Set<string>(),
      first = build({ snapshot: many, index, anchorId, compact });
    for (let page = 0; page < first.pageCount; page++) {
      const graph = build({ snapshot: many, index, anchorId, compact, page });
      assert.ok(graph.people.some((c) => c.id === anchorId));
      assert.ok(graph.people.length <= (compact ? 4 : 6));
      graph.people.forEach((c) => seen.add(c.id));
    }
    assert.equal(seen.size, many.curators.length);
  }
  assert.equal(build({ query: "no such person" }).people.length, 0);
  assert.deepEqual(
    build({ query: "bea" }).people.map((c) => c.id),
    ["Bea"],
  );
});
test("Relationship layout stays within desktop and mobile bounds with finite curved paths", () => {
  for (const [width, height, compact] of [
    [1100, 480, false],
    [360, 300, true],
    [700, 220, false],
  ] as const) {
    const graph = build({ compact }),
      nodes = layoutNetwork(graph.nodes, width, height, compact);
    for (const n of nodes) {
      assert.ok(n.x - n.radius > 0 && n.x + n.radius < width);
      assert.ok(n.y - n.radius > 0 && n.y + n.radius < height);
    }
    for (const [i, e] of graph.links.entries()) {
      const d = edgePath(
        nodes.find((n) => n.key === e.from)!,
        nodes.find((n) => n.key === e.to)!,
        i,
      );
      assert.ok(d.includes(" Q") && !d.includes("NaN"));
    }
  }
});

test("relationship descriptions distinguish source roles from profile claims", () => {
  assert.equal(
    relationshipLabel("member · editor · contributed"),
    "Member · Editor · Contributed in the selected period",
  );
  assert.equal(relationshipLabel("profile skill"), "Listed on profile");
  assert.equal(
    relationshipLabel("reviewer-assigned team"),
    "Assigned by a reviewer",
  );
  assert.equal(
    relationshipLabel("imported topic"),
    "Topic from original Atlas",
  );
});
test("the current curator stays centered regardless of source ordering or context pages", () => {
  const scene = build();
  for (const compact of [false, true]) {
    const nodes = layoutNetwork(
      [...scene.nodes].reverse(),
      820,
      530,
      compact,
      "Ada",
    );
    const anchor = nodes.find((n) => n.id === "Ada")!;
    assert.equal(anchor.x, 410);
    assert.equal(anchor.y, 253);
    assert.ok(anchor.radius > nodes.find((n) => n.id === "Bea")!.radius);
  }
});


test("context paging prioritizes the current curator and retains every available space", () => {
  const world: Snapshot = {
    ...snapshot,
    spaces: Array.from({ length: 19 }, (_, i) => ({ ...snapshot.spaces[0], id: `context-${i}`, name: `Context ${i}` })),
    memberships: [{ ...snapshot.memberships[0], spaceId: "context-18", accountId: "shared" }],
  };
  const index = networkIndex(world, []);
  for (const compact of [false, true]) {
    const first = build({ snapshot: world, index, compact });
    assert.ok(first.nodes.some(n => n.id === "context-18"));
    const seen = new Set<string>();
    for (let groupPage = 0; groupPage < first.groupPages; groupPage++) {
      const scene = build({ snapshot: world, index, compact, groupPage });
      scene.nodes.filter(n => n.kind !== "curator").forEach(n => seen.add(n.id));
    }
    assert.equal(seen.size, world.spaces.length);
  }
});
