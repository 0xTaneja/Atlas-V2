import test from "node:test";
import assert from "node:assert/strict";
import type { Activity, Curator, Snapshot } from "../shared/model";
import { traceGroups } from "../shared/trace";
import {
  buildConstellationIndex,
  focusNeighbours,
  landscapeLayout,
  focusLayout,
} from "../src/constellation/model";

const person = (id: string, account: string, skills: string[]): Curator => ({
  id,
  accountIds: [account],
  skills,
  name: id,
  avatar: "",
  description: "",
  legacyIds: [],
  identity: "resolved",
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
const a = person("a", "account-a", [" Research ", "research"]);
const b = person("b", "account-b", ["RESEARCH"]);
const c = person("c", "account-a", ["Research design"]);
const snapshot: Snapshot = {
  version: 2,
  network: "geo-testnet",
  fetchedAt: null,
  curators: [a, b, c],
  spaces: [
    {
      id: "space",
      name: "Space",
      color: "#777",
      kind: "canonical",
      description: "",
      memberCount: 2,
      editorCount: 0,
    },
  ],
  memberships: [{ accountId: "account-a", spaceId: "space", role: "member" }],
  activities: [
    event("multi", "account-b", ["space", "outside"]),
    event("unknown", "account-a", []),
    event("anonymous", null, ["unlinked"]),
  ],
  proposals: [],
  coverage: [],
  syncErrors: [],
};

test("constellation relationships retain separate curator records and exact profile skills", () => {
  const index = buildConstellationIndex(snapshot, snapshot.activities);
  assert.equal(index.curators.size, 3);
  assert.deepEqual(
    [...index.peopleBySpace.get("space")!.keys()],
    ["a", "c", "b"],
  );
  assert.deepEqual(
    [...index.peopleBySpace.get("space")!.get("a")!],
    ["member"],
  );
  assert.deepEqual([...index.peopleBySpace.get("outside")!.keys()], ["b"]);
  assert.ok(!index.peopleBySpace.has("unattributed"));
  assert.ok(!index.peopleBySpace.has("unlinked"));
  assert.deepEqual(
    focusNeighbours(
      { kind: "skill", id: "research" },
      index,
      [],
      "connections",
    ).map((n) => n.id),
    ["a", "b"],
  );
  assert.equal(
    focusNeighbours({ kind: "curator", id: "a" }, index, [], "skills").length,
    1,
  );
});

test("membership connections survive an empty activity window without adding inferred activity", () => {
  const index = buildConstellationIndex(snapshot, []);
  const nodes = focusNeighbours(
    { kind: "space", id: "space" },
    index,
    [],
    "connections",
  );
  assert.deepEqual(
    nodes.map((n) => n.id),
    ["a", "c"],
  );
  assert.ok(nodes.every((n) => n.detail === "member"));
  assert.ok(!index.peopleBySpace.has("outside"));
});

test("source nodes stay in the selected curator's space context and preserve proposal versions", () => {
  const before: Activity = {
    ...event("proposal", "account-a", ["space"]),
    kind: "proposal",
    version: 1,
  };
  const after = { ...before, version: 2 };
  const groups = traceGroups(a, snapshot, [
    before,
    after,
    snapshot.activities[1],
  ]);
  const index = buildConstellationIndex(snapshot, snapshot.activities);
  const source = focusNeighbours(
    { kind: "space", id: "space" },
    index,
    groups,
    "sources",
  );
  assert.equal(source.length, 2);
  assert.notEqual(source[0].key, source[1].key);
  assert.ok(source.every((n) => n.event?.accountId === "account-a"));
  assert.equal(
    focusNeighbours(
      { kind: "space", id: "unattributed" },
      index,
      groups,
      "connections",
    )[0].event?.id,
    "unknown",
  );
});

test("community layouts include every record and fit desktop and phone viewports", () => {
  for (const [width, height, count] of [
    [1000, 520, 1078],
    [390, 260, 1078],
    [1000, 520, 1],
  ]) {
    const points = landscapeLayout(count, width, height);
    assert.equal(points.length, count);
    assert.ok(
      points.every(
        (p) =>
          Math.abs(p.x) + p.r < width / 2 && Math.abs(p.y) + p.r < height / 2,
      ),
    );
  }
  for (const [width, height, count] of [
    [1000, 520, 10],
    [390, 260, 6],
  ]) {
    const points = focusLayout(count, width, height);
    assert.ok(
      points.every((p) => Number.isFinite(p.x) && Math.hypot(p.x, p.y) > 55),
    );
    assert.ok(
      points.every(
        (p) =>
          Math.abs(p.x) + p.r < width / 2 && Math.abs(p.y) + p.r < height / 2,
      ),
    );
  }
});
