import { writeFile, mkdir } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";
import {
  ROOMS,
  PROPS,
  TILE,
  ROWS,
  COLS,
  createCollisionGrid,
} from "../src/world/layout";

// layout.ts is the authoring source. Export the map and its native floor tiles
// together so Phaser and external Tiled inspection see the same terrain.
const floors = new Array(COLS * ROWS).fill(1);
for (let y = 0; y < ROWS; y++)
  for (let x = 0; x < COLS; x++) {
    if (x < 5 || x > COLS - 6 || y < 3 || y > ROWS - 5)
      floors[y * COLS + x] = 2;
  }
for (const r of ROOMS) {
  for (let y = r.y / TILE; y < (r.y + r.h) / TILE; y++)
    for (let x = r.x / TILE; x < (r.x + r.w) / TILE; x++)
      floors[y * COLS + x] = 3 + (r.index % 9);
}
const collisions = [...createCollisionGrid()];
const property = (name: string, value: string | number) => ({
  name,
  type: typeof value === "string" ? "string" : "float",
  value,
});
const map = {
  compressionlevel: -1,
  height: ROWS,
  width: COLS,
  infinite: false,
  orientation: "orthogonal",
  renderorder: "right-down",
  tiledversion: "1.11.2",
  version: "1.10",
  tileheight: TILE,
  tilewidth: TILE,
  type: "map",
  nextlayerid: 4,
  nextobjectid: PROPS.length + ROOMS.length + 1,
  tilesets: [
    {
      firstgid: 1,
      name: "atlas-floors",
      tilewidth: TILE,
      tileheight: TILE,
      columns: 12,
      tilecount: 12,
      image: "floors.png",
      imagewidth: 384,
      imageheight: 32,
      margin: 0,
      spacing: 0,
    },
  ],
  layers: [
    {
      id: 1,
      name: "Floors",
      type: "tilelayer",
      width: COLS,
      height: ROWS,
      x: 0,
      y: 0,
      opacity: 1,
      visible: true,
      data: floors,
    },
    {
      id: 2,
      name: "Collision",
      type: "tilelayer",
      width: COLS,
      height: ROWS,
      x: 0,
      y: 0,
      opacity: 1,
      visible: false,
      data: collisions,
    },
    {
      id: 3,
      name: "Campus",
      type: "objectgroup",
      x: 0,
      y: 0,
      opacity: 1,
      visible: true,
      draworder: "topdown",
      objects: [
        ...ROOMS.map((r, i) => ({
          id: i + 1,
          name: r.name,
          type: "room",
          x: r.x,
          y: r.y,
          width: r.w,
          height: r.h,
          rotation: 0,
          visible: true,
          properties: [
            property("spaceId", r.id),
            property("color", r.color),
            property("kind", r.kind),
          ],
        })),
        ...PROPS.map((p, i) => ({
          id: ROOMS.length + i + 1,
          name: p.id,
          type: p.kind,
          x: p.x,
          y: p.y,
          width: p.width,
          height: p.width,
          rotation: 0,
          visible: true,
          point: true,
          properties: [
            property("spaceId", p.roomId ?? ""),
            property("action", p.action ?? ""),
          ],
        })),
      ],
    },
  ],
};
await mkdir("public/world/atlas", { recursive: true });
await writeFile("public/world/atlas/campus.tmj", JSON.stringify(map));
// Code-native floor patterns; generated illustration sheets remain unmodified.
const pixelWidth = 12 * TILE,
  pixels = Buffer.alloc(pixelWidth * TILE * 4);
function rect(x: number, y: number, w: number, h: number, color: string) {
  const channels = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const alpha = color.length === 9 ? parseInt(color.slice(7, 9), 16) / 255 : 1;
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) {
      const index = (yy * pixelWidth + xx) * 4;
      for (let c = 0; c < 3; c++)
        pixels[index + c] = Math.round(
          channels[c] * alpha + pixels[index + c] * (1 - alpha),
        );
      pixels[index + 3] = 255;
    }
}
const colors = [
  "#eee7dd",
  "#cddfce",
  ...ROOMS.slice(0, 9).map((r) => r.floor),
  "#faf4e7",
];
colors.forEach((color, i) => {
  const x = i * TILE;
  rect(x, 0, TILE, TILE, color);
  if (i === 1) {
    rect(x + 3, 5, 2, 2, "#c1d7c3");
    rect(x + 21, 23, 2, 2, "#c1d7c3");
    rect(x + 15, 11, 3, 2, "#d7e7d3");
  } else if (i % 3 === 0) {
    rect(x, 15, 32, 1, "#ac927715");
    rect(x, 31, 32, 1, "#ac927715");
    rect(x + 11, 0, 1, 15, "#ac927715");
    rect(x + 26, 16, 1, 15, "#ac927715");
    rect(x, 0, 32, 1, "#ffffff25");
    rect(x, 16, 32, 1, "#ffffff25");
  } else {
    rect(x, 0, 32, 1, "#ffffff24");
    rect(x, 0, 1, 32, "#ffffff24");
    rect(x + 31, 0, 1, 32, "#5450650b");
    rect(x, 31, 32, 1, "#5450650b");
    if (i % 3 === 2) {
      rect(x + 2, 2, 2, 2, "#5450650b");
      rect(x + 18, 18, 2, 2, "#5450650b");
    }
  }
});
function chunk(type: string, data: Buffer) {
  const bytes = Buffer.alloc(data.length + 12);
  bytes.writeUInt32BE(data.length);
  bytes.write(type, 4);
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
  return bytes;
}
const header = Buffer.alloc(13);
header.writeUInt32BE(pixelWidth);
header.writeUInt32BE(TILE, 4);
header[8] = 8;
header[9] = 6;
const rows = Buffer.concat(
  Array.from({ length: TILE }, (_, y) =>
    Buffer.concat([
      Buffer.from([0]),
      pixels.subarray(y * pixelWidth * 4, (y + 1) * pixelWidth * 4),
    ]),
  ),
);
await writeFile(
  "public/world/atlas/floors.png",
  Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]),
);
console.log(
  `Generated complete campus: ${ROOMS.length} rooms, ${PROPS.length} objects, ${COLS} × ${ROWS} tiles.`,
);
