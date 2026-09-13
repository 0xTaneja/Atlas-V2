import { SPACE_SPECS } from "../../shared/spaces";

export const TILE = 32;
export const COLS = 164;
export const ROWS = 100;
export const WIDTH = COLS * TILE;
export const HEIGHT = ROWS * TILE;
export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  w: number;
  h: number;
}
export type PropKind =
  | "desk"
  | "shelf"
  | "sofa"
  | "plant"
  | "table"
  | "board"
  | "server"
  | "lab"
  | "globe"
  | "tree"
  | "fountain"
  | "bench"
  | "cafe"
  | "armchair"
  | "chair"
  | "display";
export interface CampusProp extends Point {
  id: string;
  kind: PropKind;
  width: number;
  roomId?: string;
  action?: "proposals" | "activity" | "curators";
  footprint: Rect;
}
export const PROP_FRAMES: Record<PropKind, number> = {
  desk: 0,
  shelf: 1,
  sofa: 2,
  plant: 3,
  table: 4,
  board: 5,
  server: 6,
  lab: 7,
  globe: 8,
  tree: 9,
  fountain: 10,
  bench: 11,
  cafe: 12,
  armchair: 13,
  chair: 14,
  display: 15,
};
const palettes = [
  "#ead9c4",
  "#e0ddf0",
  "#dce9e3",
  "#dce6ee",
  "#eee0d8",
  "#efdee5",
  "#dceae7",
  "#e9e4d6",
  "#dce4ef",
];
export const ROOMS = SPACE_SPECS.map(
  ([id, name, kind, color, description], i) => {
    const col = i % 5,
      row = Math.floor(i / 5);
    const x = (8 + col * 30) * TILE,
      y = (6 + row * 29) * TILE;
    return {
      id,
      name,
      kind,
      color,
      description,
      index: i,
      col,
      row,
      x,
      y,
      w: 24 * TILE,
      h: 22 * TILE,
      floor: palettes[i % palettes.length],
      door: { x: x + 12 * TILE, y: y + 21 * TILE },
      arrival: { x: x + 12 * TILE, y: y + 19 * TILE },
      center: { x: x + 12 * TILE, y: y + 12 * TILE },
    };
  },
);
export type CampusRoom = (typeof ROOMS)[number];
export const SPAWN = {
  x: ROOMS[0].x + ROOMS[0].w + 3 * TILE,
  y: ROOMS[0].y + 12 * TILE,
};
export const PROPS: CampusProp[] = [];
function prop(
  kind: PropKind,
  x: number,
  y: number,
  width: number,
  roomId?: string,
  action?: CampusProp["action"],
) {
  const scale: Record<PropKind, number> = {
    desk: 0.82,
    shelf: 0.66,
    sofa: 0.9,
    plant: 0.78,
    table: 0.72,
    board: 0.83,
    server: 0.55,
    lab: 0.82,
    globe: 0.55,
    tree: 0.8,
    fountain: 0.88,
    bench: 0.95,
    cafe: 0.85,
    armchair: 0.68,
    chair: 0.65,
    display: 0.64,
  };
  width *= scale[kind];
  const narrow = [
    "shelf",
    "server",
    "board",
    "tree",
    "plant",
    "globe",
    "display",
  ].includes(kind);
  PROPS.push({
    id: `prop-${PROPS.length}`,
    kind,
    x,
    y,
    width,
    roomId,
    action,
    footprint: {
      x: x - width * 0.31,
      y: y - (narrow ? 20 : width * 0.28),
      w: width * 0.62,
      h: narrow ? 25 : width * 0.28 + 6,
    },
  });
}
for (const room of ROOMS) {
  const { x, y, id, index: i } = room;
  prop("shelf", x + 110, y + 170, 142, id, "activity");
  prop(
    i % 3 === 0 ? "globe" : i % 3 === 1 ? "server" : "display",
    x + 270,
    y + 164,
    130,
    id,
    "activity",
  );
  prop("board", x + 547, y + 179, 156, id, "proposals");
  prop("plant", x + 687, y + 165, 100, id);
  prop(
    i === 2 || i === 10 || i === 12 ? "lab" : "desk",
    x + 182,
    y + 340,
    204,
    id,
    "activity",
  );
  prop(i >= 9 ? "shelf" : "desk", x + 553, y + 340, 204, id, "activity");
  prop("chair", x + 182, y + 383, 75, id);
  prop("chair", x + 553, y + 383, 75, id);
  prop(i % 3 === 0 ? "table" : "sofa", x + 174, y + 548, 196, id, "curators");
  prop(i % 3 === 0 ? "armchair" : "table", x + 177, y + 622, 108, id);
  prop(i % 3 === 1 ? "lab" : "desk", x + 558, y + 544, 198, id, "activity");
  prop("chair", x + 558, y + 590, 75, id);
  prop("plant", x + 67, y + 622, 90, id);
}
for (let row = 0; row < 3; row++) {
  const y = (6 + row * 29 + 25) * TILE;
  for (let col = 0; col < 5; col++) {
    const x = (8 + col * 30) * TILE;
    prop("tree", x + 90, y + 66, 190);
    prop("bench", x + 272, y + 57, 170);
    if (col % 2 === 0) prop("fountain", x + 580, y + 67, 160);
    else prop("cafe", x + 575, y + 66, 178);
  }
}

export function hash(s: string) {
  let n = 2166136261;
  for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
}
export function roomAt(p: Point) {
  return ROOMS.find(
    (r) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h,
  );
}
export function createCollisionGrid() {
  const grid = new Uint8Array(COLS * ROWS);
  const block = (r: Rect) => {
    for (
      let y = Math.max(0, Math.floor(r.y / TILE));
      y <= Math.min(ROWS - 1, Math.floor((r.y + r.h) / TILE));
      y++
    )
      for (
        let x = Math.max(0, Math.floor(r.x / TILE));
        x <= Math.min(COLS - 1, Math.floor((r.x + r.w) / TILE));
        x++
      )
        grid[y * COLS + x] = 1;
  };
  block({ x: 0, y: 0, w: WIDTH, h: TILE });
  block({ x: 0, y: HEIGHT - TILE * 2, w: WIDTH, h: TILE * 2 });
  block({ x: 0, y: 0, w: TILE, h: HEIGHT });
  block({ x: WIDTH - TILE * 2, y: 0, w: TILE * 2, h: HEIGHT });
  for (const r of ROOMS) {
    block({ x: r.x, y: r.y, w: r.w, h: TILE * 2 });
    block({ x: r.x, y: r.y, w: TILE / 2, h: r.h });
    block({ x: r.x + r.w - TILE / 2, y: r.y, w: TILE / 2, h: r.h });
    // A wide physical doorway remains open at the south wall.
    block({
      x: r.x,
      y: r.y + r.h - TILE / 2,
      w: r.w / 2 - TILE * 2,
      h: TILE / 2,
    });
    block({
      x: r.x + r.w / 2 + TILE * 2,
      y: r.y + r.h - TILE / 2,
      w: r.w / 2 - TILE * 2,
      h: TILE / 2,
    });
  }
  for (const p of PROPS) block(p.footprint);
  return grid;
}

export function canStand(grid: Uint8Array, x: number, y: number, radius = 9) {
  return [
    [-radius, -radius],
    [radius, -radius],
    [-radius, radius],
    [radius, radius],
  ].every(([dx, dy]) => {
    const col = Math.floor((x + dx) / TILE),
      row = Math.floor((y + dy) / TILE);
    return (
      col >= 0 &&
      col < COLS &&
      row >= 0 &&
      row < ROWS &&
      grid[row * COLS + col] === 0
    );
  });
}
export function nearestWalkable(
  grid: Uint8Array,
  target: Point,
  maxRadius = 12,
): Point | null {
  const cx = Math.max(1, Math.min(COLS - 2, Math.floor(target.x / TILE)));
  const cy = Math.max(1, Math.min(ROWS - 2, Math.floor(target.y / TILE)));
  for (let d = 0; d <= maxRadius; d++) {
    const candidates: Point[] = [];
    for (let y = cy - d; y <= cy + d; y++)
      for (let x = cx - d; x <= cx + d; x++) {
        if (d && Math.abs(x - cx) !== d && Math.abs(y - cy) !== d) continue;
        const p = { x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 };
        if (canStand(grid, p.x, p.y)) candidates.push(p);
      }
    if (candidates.length)
      return candidates.sort(
        (a, b) =>
          Math.hypot(a.x - target.x, a.y - target.y) -
          Math.hypot(b.x - target.x, b.y - target.y),
      )[0];
  }
  return null;
}

// A* with a binary heap. Cardinal routes prevent cutting through furniture corners.
export function findPath(grid: Uint8Array, from: Point, to: Point): Point[] {
  const startPoint = nearestWalkable(grid, from, 3),
    endPoint = nearestWalkable(grid, to);
  if (!startPoint || !endPoint) return [];
  const index = (p: Point) =>
    Math.floor(p.y / TILE) * COLS + Math.floor(p.x / TILE);
  const start = index(startPoint),
    end = index(endPoint);
  if (start === end) return [endPoint];
  const g = new Float64Array(COLS * ROWS).fill(Infinity),
    came = new Int32Array(COLS * ROWS).fill(-1);
  const closed = new Uint8Array(COLS * ROWS),
    heap: { n: number; f: number }[] = [];
  const heuristic = (n: number) =>
    Math.abs((n % COLS) - (end % COLS)) +
    Math.abs(Math.floor(n / COLS) - Math.floor(end / COLS));
  const push = (n: number, f: number) => {
    let i = heap.push({ n, f }) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const result = heap[0],
      last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      while (true) {
        let k = i * 2 + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1].f < heap[k].f) k++;
        if (heap[i].f <= heap[k].f) break;
        [heap[i], heap[k]] = [heap[k], heap[i]];
        i = k;
      }
    }
    return result.n;
  };
  g[start] = 0;
  push(start, heuristic(start));
  while (heap.length) {
    const current = pop();
    if (closed[current]) continue;
    if (current === end) {
      const path: Point[] = [];
      let n = end;
      while (n !== start) {
        path.push({
          x: (n % COLS) * TILE + 16,
          y: Math.floor(n / COLS) * TILE + 16,
        });
        n = came[n];
      }
      path.push(startPoint);
      return path.reverse();
    }
    closed[current] = 1;
    const x = current % COLS,
      y = Math.floor(current / COLS);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
      const n = ny * COLS + nx;
      if (grid[n] || closed[n]) continue;
      if (g[current] + 1 < g[n]) {
        g[n] = g[current] + 1;
        came[n] = current;
        push(n, g[n] + heuristic(n));
      }
    }
  }
  return [];
}
export function cameraBounds(
  viewWidth: number,
  viewHeight: number,
  zoom: number,
  center: Point,
) {
  const z = Math.max(
    viewWidth / WIDTH,
    viewHeight / HEIGHT,
    Math.min(2.2, zoom),
  );
  const halfW = viewWidth / z / 2,
    halfH = viewHeight / z / 2;
  return {
    zoom: z,
    x: Math.max(halfW, Math.min(WIDTH - halfW, center.x)),
    y: Math.max(halfH, Math.min(HEIGHT - halfH, center.y)),
  };
}
