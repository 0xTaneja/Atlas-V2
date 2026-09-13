// Native pixel sprites have real transparency and render crisply at any map zoom.
// They are illustrative representations, never inferred photos or identity attributes.
const pattern = [
  "........HHHHHH..........",
  "......HHhhhhhhHH........",
  ".....HhhhhllhhhhH.......",
  "....HhhhlllhhhhhHH......",
  "....HhhllllhhhhhHH......",
  "...HhhhhhHHHHhhhhHH.....",
  "...HhhhHHssssHHhhhH.....",
  "...HhhHsssSSsssHhhH.....",
  "...HhhHssSSSSssHhhH.....",
  "....HhHsEsSSsEsHhH......",
  "....HhHsEsSSsEsHhH......",
  ".....HHssSSSSssHH.......",
  "......HsssSsssH.........",
  ".......HssmssH..........",
  "........HsssH...........",
  ".......DDssDD...........",
  ".....DDdDccDddDD........",
  "....DddddWWddddDD.......",
  "...DdddddWWdddddDD......",
  "...DdldddWddddldDD......",
  "...DdlddddbbddldDD......",
  "...DdlddddbbddldDD......",
  "...DdlddBBBBbdldDD......",
  "...DdddDBppBDDddDD......",
  "...DdddDBppBDdddDD......",
  "....DssDBppBDssDD.......",
  "....DssDBppBDssDD.......",
  ".....DDDDBBDDDDD........",
  "......DdddddddD.........",
  "......DDddddDDD.........",
  ".......PPPPPPP..........",
  ".......PppPppP..........",
  ".......PppPppP..........",
  ".......PppPppP..........",
  ".......PppPppP..........",
  ".......Ppp.PpP..........",
  ".......Ppp.PpP..........",
  "......EEEE.EEEE.........",
  "......EeeE.EeeE.........",
  "......EEEE.EEEE.........",
];
const cache = new Map<number, HTMLCanvasElement>();
export function hashId(s: string) {
  let v = 0;
  for (const c of s) v = (Math.imul(v, 31) + c.charCodeAt(0)) | 0;
  return v >>> 0;
}
export function curatorSprite(id: string) {
  const key = hashId(id) % 48;
  if (cache.has(key)) return cache.get(key)!;
  const canvas = document.createElement("canvas");
  canvas.width = 24;
  canvas.height = 42;
  const ctx = canvas.getContext("2d")!;
  const clothes = [
    ["#303f35", "#62745c", "#8b9a79"],
    ["#403247", "#79657f", "#a48fa8"],
    ["#2b3948", "#526e86", "#7693a5"],
    ["#58442b", "#9a784b", "#b89b69"],
    ["#4c3135", "#956367", "#b28d89"],
    ["#354540", "#607c70", "#86a692"],
  ][key % 6];
  const skin = [
    ["#b98256", "#dfaf7f"],
    ["#835a3d", "#ad8055"],
    ["#d9ac86", "#e9cbaa"],
    ["#604630", "#956747"],
  ][Math.floor(key / 6) % 4];
  const hair = [
    ["#30271f", "#57402c", "#7f5e36"],
    ["#493929", "#877457", "#ad9672"],
    ["#35352f", "#73736a", "#a4a697"],
    ["#372b28", "#524239", "#7d6150"],
  ][Math.floor(key / 12)];
  const colors: Record<string, string> = {
    H: hair[0],
    h: hair[1],
    l: hair[2],
    s: skin[0],
    S: skin[1],
    E: "#242827",
    m: "#915e44",
    D: clothes[0],
    d: clothes[1],
    c: "#c4b594",
    W: "#d8cfaf",
    b: "#785e3c",
    B: "#594a31",
    p: "#d3c59d",
    P: "#3b3b35",
    e: "#695642",
  };
  for (let y = 0; y < pattern.length; y++)
    for (let x = 0; x < pattern[y].length; x++) {
      const c = colors[pattern[y][x]];
      if (c) {
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  // A few variants use glasses; the other details remain decorative.
  if (key % 3 === 0) {
    ctx.strokeStyle = "#4c4b3a";
    ctx.lineWidth = 1;
    ctx.strokeRect(8.5, 8.5, 3, 3);
    ctx.strokeRect(13.5, 8.5, 3, 3);
    ctx.fillStyle = "#4c4b3a";
    ctx.fillRect(11, 10, 3, 1);
  }
  cache.set(key, canvas);
  return canvas;
}
