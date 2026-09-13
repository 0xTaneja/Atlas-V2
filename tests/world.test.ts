import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ROOMS,
  PROPS,
  SPAWN,
  WIDTH,
  HEIGHT,
  cameraBounds,
  canStand,
  createCollisionGrid,
  findPath,
  nearestWalkable,
} from "../src/world/layout";

const grid = createCollisionGrid();
test("all 15 campus rooms have physically reachable entrances and boards", () => {
  assert.equal(ROOMS.length, 15);
  for (const r of ROOMS) {
    const route = findPath(grid, SPAWN, r.arrival);
    assert.ok(route.length, `${r.name} arrival must be reachable`);
    assert.ok(
      route.every((p) => canStand(grid, p.x, p.y)),
      `${r.name} route respects collision footprints`,
    );
    const board = PROPS.find(
      (p) => p.roomId === r.id && p.action === "proposals",
    )!;
    assert.ok(board, `${r.name} has a proposal board`);
    const destination = nearestWalkable(grid, { x: board.x, y: board.y + 45 })!;
    assert.ok(
      findPath(grid, r.arrival, destination).length,
      `${r.name} board is reachable`,
    );
  }
});
test("click routes leave rooms through doorways and cannot cross walls or furniture", () => {
  const a = ROOMS[0],
    b = ROOMS[1];
  const route = findPath(grid, a.arrival, b.arrival);
  assert.ok(route.length);
  assert.ok(
    route.some((p) => p.y > a.y + a.h),
    "Must leave through the shared corridor",
  );
  assert.ok(!canStand(grid, a.x + 4, a.y + 300), "Room wall blocks movement");
  const desk = PROPS.find((p) => p.roomId === a.id && p.kind === "desk")!;
  assert.ok(
    !canStand(grid, desk.x, desk.y - 16),
    "Desk footprint blocks movement",
  );
});
test("all supported viewport and zoom combinations keep the visible camera inside the world", () => {
  for (const [w, h] of [
    [390, 844],
    [768, 1024],
    [1600, 1000],
    [1920, 1080],
    [3440, 1440],
  ])
    for (const zoom of [0.1, 0.35, 1, 2.8])
      for (const p of [
        { x: -500, y: -500 },
        { x: WIDTH + 900, y: HEIGHT + 900 },
        { x: WIDTH / 2, y: HEIGHT / 2 },
      ]) {
        const c = cameraBounds(w, h, zoom, p);
        assert.ok(c.x - w / c.zoom / 2 >= -0.001);
        assert.ok(c.y - h / c.zoom / 2 >= -0.001);
        assert.ok(c.x + w / c.zoom / 2 <= WIDTH + 0.001);
        assert.ok(c.y + h / c.zoom / 2 <= HEIGHT + 0.001);
      }
});
test("the shipped Tiled collision layer and room IDs match the scene navigation data", () => {
  const map = JSON.parse(
    readFileSync(
      new URL("../public/world/atlas/campus.tmj", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(map.layers.find((l: any) => l.name === "Collision").data, [
    ...grid,
  ]);
  const objects = map.layers.find((l: any) => l.name === "Campus").objects;
  assert.equal(objects.filter((o: any) => o.type === "room").length, 15);
  assert.equal(objects.length, ROOMS.length + PROPS.length);
});
