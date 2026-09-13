import Phaser from "phaser";
import type { Activity, Curator, Snapshot } from "../../shared/model";
import { eventInSpace } from "../../shared/model";
import {
  ROOMS,
  PROPS,
  PROP_FRAMES,
  TILE,
  WIDTH,
  HEIGHT,
  COLS,
  ROWS,
  SPAWN,
  cameraBounds,
  canStand,
  findPath,
  hash,
  nearestWalkable,
  roomAt,
  type Point,
  type CampusProp,
  type CampusRoom,
} from "./layout";

export interface WorldData {
  snapshot: Snapshot;
  events: Activity[];
  kind: string;
  selectedSpace?: string;
  selectedCurator?: string;
  blocked: boolean;
  ambient: boolean;
  names: boolean;
  reducedMotion: boolean;
}
export interface WorldState {
  ready: boolean;
  roomId: string | null;
  following: boolean;
  zoom: number;
  moving: boolean;
  x: number;
  y: number;
  camera: { x: number; y: number; w: number; h: number };
  hint: string;
  actors: number;
}
export interface WorldCallbacks {
  state: (state: WorldState) => void;
  space: (id: string, tab?: "activity" | "curators" | "proposals") => void;
  curator: (id: string) => void;
  failure: (message: string) => void;
}
interface Actor {
  id: string;
  curator?: Curator;
  room?: CampusRoom;
  x: number;
  y: number;
  avatar: number;
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Ellipse;
  label: Phaser.GameObjects.Text;
  badge: Phaser.GameObjects.Arc;
  path: Point[];
  wait: number;
  seed: number;
  moving: boolean;
  direction: "down" | "up" | "side";
  flip: boolean;
  selected: boolean;
  observed: boolean;
  pose: "idle" | "reading" | "resting";
}
interface FrameInfo {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface AtlasFrames {
  furniture: { frames: FrameInfo[] };
  characters: { frames: FrameInfo[] };
  resting: { frames: FrameInfo[] };
}

export class CampusScene extends Phaser.Scene {
  dataModel: WorldData;
  callbacks: WorldCallbacks;
  grid = new Uint8Array(COLS * ROWS);
  actors = new Map<string, Actor>();
  explorer!: Actor;
  ready = false;
  following = true;
  private keys = new Set<string>();
  private joystick = { x: 0, y: 0 };
  private route!: Phaser.GameObjects.Graphics;
  private roomLabels = new Map<string, Phaser.GameObjects.Text>();
  private roomCounts = new Map<string, Phaser.GameObjects.Text>();
  private propSprites = new Map<string, Phaser.GameObjects.Image>();
  private scenery: (
    Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite
  )[] = [];
  private labels: Phaser.GameObjects.Text[] = [];
  private hint = "";
  private hintUntil = 0;
  private lastState = 0;
  private elapsed = 0;
  private drag: {
    x: number;
    y: number;
    scrollX: number;
    scrollY: number;
    distance: number;
    object: boolean;
  } | null = null;
  private frames!: AtlasFrames;
  private hovered: Actor | null = null;
  private nearby: CampusProp | undefined;
  private disposed = false;
  constructor(data: WorldData, callbacks: WorldCallbacks) {
    super({ key: "atlas-campus" });
    this.dataModel = data;
    this.callbacks = callbacks;
  }
  preload() {
    this.load.image("furniture", "/world/atlas/furniture.png");
    this.load.image("characters", "/world/atlas/characters.png");
    this.load.image("resting", "/world/atlas/resting.png");
    this.load.image("atlas-floors", "/world/atlas/floors.png");
    this.load.json("frames", "/world/atlas/frames.json");
    this.load.tilemapTiledJSON("campus", "/world/atlas/campus.tmj");
    this.load.on("loaderror", (file: { key: string }) =>
      this.callbacks.failure(
        `Could not load ${file.key}. Reload the world to try again.`,
      ),
    );
  }
  create() {
    try {
      this.frames = this.cache.json.get("frames");
      if (
        !this.frames ||
        !this.textures.exists("furniture") ||
        !this.textures.exists("characters")
      )
        return;
      for (const key of ["furniture", "characters", "resting"] as const)
        this.frames[key].frames.forEach((f, i) =>
          this.textures.get(key).add(i, 0, f.x, f.y, f.w, f.h),
        );
      const map = this.make.tilemap({ key: "campus" });
      const tiles = map.addTilesetImage(
        "atlas-floors",
        "atlas-floors",
        TILE,
        TILE,
      )!;
      this.addFloors(map, tiles);
      const collision = map.getLayer("Collision")!;
      this.grid = new Uint8Array(
        collision.data.flatMap((row) =>
          row.map((tile) => (tile.index > 0 ? 1 : 0)),
        ),
      );
      this.buildArchitecture();
      for (const prop of PROPS) this.addProp(prop);
      for (let avatar = 0; avatar < 4; avatar++)
        for (const [direction, cols] of [
          ["down", [0, 1]],
          ["side", [2, 3]],
          ["up", [4, 5]],
        ] as const) {
          this.anims.create({
            key: `walk-${avatar}-${direction}`,
            frames: cols.map((n) => ({
              key: "characters",
              frame: avatar * 8 + n,
            })),
            frameRate: 6,
            repeat: -1,
          });
        }
      this.route = this.add.graphics().setDepth(2);
      const spawn = this.readPosition();
      this.explorer = this.makeActor("explorer", spawn, 0);
      this.explorer.label
        .setText("You · exploring")
        .setBackgroundColor("#5852a6")
        .setColor("#ffffff");
      this.explorer.badge.setFillStyle(0x8272d1, 1);
      this.syncActors();
      this.cameras.main
        .setBounds(0, 0, WIDTH, HEIGHT)
        .setZoom(this.scale.width < 700 ? 1.15 : 1.08)
        .centerOn(this.explorer.x, this.explorer.y);
      this.bindInput();
      this.scale.on("resize", () => this.constrainCamera());
      this.events.once("shutdown", () => {
        this.disposed = true;
        window.removeEventListener("keydown", this.keyDown);
        window.removeEventListener("keyup", this.keyUp);
        window.removeEventListener("blur", this.blur);
        this.savePosition();
      });
      this.ready = true;
      // A visitor can open a workspace while the scene's assets are still loading.
      this.setModel(this.dataModel);
      this.constrainCamera();
      this.emitState();
    } catch (e) {
      this.callbacks.failure((e as Error).message);
    }
  }
  private addFloors(
    map: Phaser.Tilemaps.Tilemap,
    tiles: Phaser.Tilemaps.Tileset,
  ) {
    if (this.game.renderer.type !== Phaser.CANVAS) {
      map.createLayer("Floors", tiles, 0, 0)!.setDepth(-100);
      return;
    }
    // Canvas cannot batch thousands of individual tile draws like WebGL can.
    // Merge identical floor runs into repeating patterns, retaining the same map data.
    const texture = this.textures.get("atlas-floors");
    for (let i = 0; i < 12; i++) texture.add(i + 1, 0, i * TILE, 0, TILE, TILE);
    const regions: {
      x: number;
      y: number;
      w: number;
      h: number;
      id: number;
    }[] = [];
    let previous = new Map<string, (typeof regions)[number]>();
    for (const [y, row] of map.getLayer("Floors")!.data.entries()) {
      const current = new Map<string, (typeof regions)[number]>();
      for (let x = 0; x < row.length;) {
        const start = x,
          id = row[x].index;
        while (x < row.length && row[x].index === id) x++;
        const key = `${start}:${x - start}:${id}`,
          existing = previous.get(key);
        if (existing) {
          existing.h += TILE;
          current.set(key, existing);
        } else {
          const region = {
            x: start * TILE,
            y: y * TILE,
            w: (x - start) * TILE,
            h: TILE,
            id,
          };
          regions.push(region);
          current.set(key, region);
        }
      }
      previous = current;
    }
    for (const r of regions)
      this.scenery.push(
        this.add
          .tileSprite(r.x, r.y, r.w, r.h, "atlas-floors", r.id)
          .setOrigin(0)
          .setDepth(-100),
      );
  }
  private buildArchitecture() {
    for (const r of ROOMS) {
      const g = this.add.graphics().setDepth(0);
      g.translateCanvas(-r.x, -r.y + 19);
      const color = Phaser.Display.Color.HexStringToColor(r.color).color;
      // Rugs anchor separate working and conversation areas.
      g.fillStyle(color, 0.17).fillRoundedRect(
        r.x + 62,
        r.y + 230,
        238,
        165,
        12,
      );
      g.fillRoundedRect(r.x + 435, r.y + 229, 238, 165, 12);
      g.fillStyle(color, 0.22).fillRoundedRect(
        r.x + 58,
        r.y + 449,
        245,
        202,
        12,
      );
      g.lineStyle(2, 0xffffff, 0.48).strokeRoundedRect(
        r.x + 66,
        r.y + 457,
        229,
        186,
        8,
      );
      g.lineStyle(1, color, 0.17);
      for (let t = 0; t < 8; t++)
        g.lineBetween(
          r.x + 75 + t * 28,
          r.y + 459,
          r.x + 75 + t * 28,
          r.y + 640,
        );
      // Back walls have a drawn vertical face; collision data describes their ground footprint.
      g.fillStyle(0x273544, 0.1).fillRect(r.x + 9, r.y + 55, r.w - 9, 21);
      g.fillStyle(0x899da0).fillRect(r.x, r.y - 19, r.w, 77);
      g.fillStyle(0xaababb).fillRect(r.x + 5, r.y - 13, r.w - 10, 9);
      g.fillStyle(0xe8eee8).fillRect(r.x + 5, r.y - 19, r.w - 10, 6);
      g.fillStyle(0x70858a).fillRect(r.x + 5, r.y + 48, r.w - 10, 11);
      // Wide windows and a bespoke room plaque.
      for (const ox of [55, 565]) {
        g.fillStyle(0x60777e).fillRect(r.x + ox, r.y - 7, 145, 54);
        g.fillStyle(0xc4e2df).fillRect(r.x + ox + 5, r.y - 2, 135, 42);
        g.fillStyle(0xffffff, 0.3).fillTriangle(
          r.x + ox + 7,
          r.y,
          r.x + ox + 64,
          r.y,
          r.x + ox + 7,
          r.y + 40,
        );
        g.fillStyle(0x71878b).fillRect(r.x + ox + 69, r.y - 2, 5, 44);
        g.fillStyle(0xe1eae4).fillRect(r.x + ox - 3, r.y + 40, 151, 7);
      }
      g.fillStyle(0xd1dbd4).fillRect(r.x, r.y + 57, 12, r.h - 57);
      g.fillStyle(0x839794).fillRect(r.x + 12, r.y + 57, 5, r.h - 57);
      g.fillStyle(0xd1dbd4).fillRect(r.x + r.w - 12, r.y + 57, 12, r.h - 57);
      g.fillStyle(0x839794).fillRect(r.x + r.w - 17, r.y + 57, 5, r.h - 57);
      for (const [x, w] of [
        [r.x, r.w / 2 - 64],
        [r.x + r.w / 2 + 64, r.w / 2 - 64],
      ]) {
        g.fillStyle(0x7f918d).fillRect(x, r.y + r.h - 12, w, 16);
        g.fillStyle(0xe4eade).fillRect(x, r.y + r.h - 16, w, 7);
      }
      g.fillStyle(0xc9aa84).fillRect(r.door.x - 64, r.y + r.h - 16, 128, 20);
      g.fillStyle(0xf6e9d6).fillRect(r.door.x - 64, r.y + r.h - 16, 128, 4);
      const title = this.add
        .text(r.center.x, r.y + 18, r.name, {
          fontFamily: "DM Sans",
          fontSize: "21px",
          fontStyle: "bold",
          color: "#ffffff",
          stroke: "#5c7178",
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(1);
      title
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (p: Phaser.Input.Pointer) => {
          if (this.canInteract(p)) this.callbacks.space(r.id);
        });
      this.roomLabels.set(r.id, title);
      const caption = this.add
        .text(r.center.x, r.y + 95, "", {
          fontFamily: "DM Sans",
          fontSize: "11px",
          color: "#797780",
          backgroundColor: "#ffffffc9",
          padding: { x: 12, y: 6 },
        })
        .setOrigin(0.5)
        .setDepth(1);
      caption
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (p: Phaser.Input.Pointer) => {
          if (this.canInteract(p)) this.callbacks.space(r.id, "curators");
        });
      this.roomCounts.set(r.id, caption);
      this.add
        .text(
          r.door.x,
          r.y + r.h + 37,
          `${String(r.index + 1).padStart(2, "0")}  ${r.name.toUpperCase()}`,
          {
            fontFamily: "DM Sans",
            fontSize: "12px",
            fontStyle: "bold",
            color: "#8b8175",
          },
        )
        .setOrigin(0.5)
        .setDepth(1);
      // Wall art identifies the knowledge area without using external logos.
      g.fillStyle(color, 0.7).fillRoundedRect(r.x + 346, r.y + 140, 72, 64, 3);
      g.lineStyle(2, 0xffffff, 0.9).strokeCircle(r.x + 382, r.y + 167, 17);
      g.lineBetween(r.x + 365, r.y + 167, r.x + 399, r.y + 167).lineBetween(
        r.x + 382,
        r.y + 150,
        r.x + 382,
        r.y + 184,
      );
      // Static walls/rugs render once. Collision, labels, props, and actors stay separate.
      const key = `room-architecture-${r.index}`;
      g.generateTexture(key, r.w, r.h + 24);
      this.scenery.push(
        this.add
          .image(r.x, r.y - 19, key)
          .setOrigin(0)
          .setDepth(0),
      );
      g.destroy();
    }
    const plaza = this.add.graphics();
    plaza.fillStyle(0xcadfce).fillRoundedRect(0, 0, 160, 178, 22);
    plaza.lineStyle(4, 0xe6eee0).strokeRoundedRect(2, 2, 156, 174, 22);
    plaza.generateTexture("courtyard-planter", 160, 178);
    plaza.clear();
    plaza.fillStyle(0xbcd6ce, 0.5).fillCircle(88, 88, 88);
    plaza.generateTexture("courtyard-fountain-bed", 176, 176);
    plaza.destroy();
    for (let row = 0; row < 3; row++) {
      const y = (6 + row * 29 + 25) * TILE;
      for (let col = 0; col < 5; col++) {
        const x = (8 + col * 30) * TILE;
        this.scenery.push(
          this.add
            .image(x + 15, y - 88, "courtyard-planter")
            .setOrigin(0)
            .setDepth(0),
        );
        this.scenery.push(
          this.add
            .image(x + 492, y - 80, "courtyard-fountain-bed")
            .setOrigin(0)
            .setDepth(0),
        );
      }
    }
    const title = this.add
      .text(SPAWN.x, SPAWN.y - 280, "ATLAS", {
        fontFamily: "DM Sans",
        fontSize: "24px",
        fontStyle: "bold",
        color: "#918887",
        letterSpacing: 5,
      })
      .setOrigin(0.5)
      .setDepth(0);
    const sub = this.add
      .text(SPAWN.x, SPAWN.y - 250, "KNOWLEDGE\nCOMMONS", {
        fontFamily: "DM Sans",
        fontSize: "10px",
        color: "#9a9290",
        align: "center",
        lineSpacing: 5,
        letterSpacing: 2,
      })
      .setOrigin(0.5)
      .setDepth(0);
    this.labels.push(title, sub);
  }
  private addProp(p: CampusProp) {
    const f = this.frames.furniture.frames[PROP_FRAMES[p.kind]];
    const sprite = this.add
      .image(p.x, p.y, "furniture", PROP_FRAMES[p.kind])
      .setOrigin(0.5, 1)
      .setDisplaySize(p.width, (p.width * f.h) / f.w)
      .setDepth(p.y);
    this.propSprites.set(p.id, sprite);
    if (p.action && p.roomId) {
      sprite.setInteractive({
        useHandCursor: true,
        pixelPerfect: true,
        alphaTolerance: 100,
      });
      sprite.on("pointerover", () => {
        sprite.setTint(0xe7e2ff);
        this.say(
          p.action === "proposals"
            ? "Proposal board · click to explore"
            : p.action === "curators"
              ? "Curator commons · click to explore"
              : "Contribution terminal · click to explore",
          1800,
        );
      });
      sprite.on("pointerout", () => sprite.clearTint());
      sprite.on("pointerup", (pointer: Phaser.Input.Pointer) => {
        if (this.canInteract(pointer) && (this.drag?.distance ?? 0) < 8)
          this.callbacks.space(p.roomId!, p.action);
      });
    }
  }
  private makeActor(
    id: string,
    p: Point,
    avatar: number,
    curator?: Curator,
    room?: CampusRoom,
  ): Actor {
    const f = this.frames.characters.frames[avatar * 8];
    const sprite = this.add
      .sprite(p.x, p.y, "characters", avatar * 8)
      .setOrigin(0.5, 1)
      .setScale(62 / f.h)
      .setDepth(p.y + 1);
    const shadow = this.add
      .ellipse(p.x, p.y, 28, 10, 0x424350, 0.16)
      .setDepth(p.y - 1);
    const name = curator?.name ?? "You";
    const label = this.add
      .text(p.x, p.y - 77, name.length > 23 ? `${name.slice(0, 21)}…` : name, {
        fontFamily: "DM Sans",
        fontSize: "11px",
        color: "#434354",
        backgroundColor: "#fffffff2",
        padding: { x: 8, y: 5 },
      })
      .setOrigin(0.5)
      .setDepth(10000);
    label.setShadow(0, 2, "#39415425", 4, true, true);
    const badge = this.add
      .circle(p.x + 17, p.y - 7, 4, 0x988ca9, 1)
      .setDepth(p.y + 2);
    const actor: Actor = {
      id,
      curator,
      room,
      x: p.x,
      y: p.y,
      avatar,
      sprite,
      shadow,
      label,
      badge,
      path: [],
      wait: 500 + (hash(id) % 5500),
      seed: hash(id),
      moving: false,
      direction: "down",
      flip: false,
      selected: false,
      observed: false,
      pose: curator && hash(id) % 3 === 0 ? "reading" : "idle",
    };
    if (curator) {
      sprite.setInteractive({
        useHandCursor: true,
        pixelPerfect: true,
        alphaTolerance: 100,
      });
      label.setInteractive({ useHandCursor: true });
      const select = (pointer: Phaser.Input.Pointer) => {
        if (this.canInteract(pointer) && (this.drag?.distance ?? 0) < 8)
          this.callbacks.curator(curator.id);
      };
      sprite.on("pointerup", select);
      label.on("pointerup", select);
      const enter = () => {
        this.hovered = actor;
      };
      const leave = () => {
        if (this.hovered === actor) this.hovered = null;
      };
      sprite.on("pointerover", enter).on("pointerout", leave);
      label.on("pointerover", enter).on("pointerout", leave);
    }
    return actor;
  }
  setModel(model: WorldData) {
    const changed =
      this.dataModel.snapshot !== model.snapshot ||
      this.dataModel.events !== model.events;
    this.dataModel = model;
    if (!this.ready) return;
    this.input.enabled = !model.blocked;
    // Keep a still backdrop while the visitor works in search or a data workspace.
    if (model.blocked) this.game.loop.sleep();
    else if (!this.game.loop.running) this.game.loop.wake();
    if (changed) this.syncActors();
    for (const actor of this.actors.values())
      actor.selected = actor.curator?.id === model.selectedCurator;
    if (model.blocked) {
      this.keys.clear();
      this.joystick = { x: 0, y: 0 };
      this.drag = null;
    }
  }
  private syncActors() {
    const { snapshot, events } = this.dataModel;
    const byAccount = new Map(
      snapshot.curators.flatMap((c) =>
        c.accountIds.map((id) => [id, c] as const),
      ),
    );
    const wanted = new Set<string>();
    for (const room of ROOMS) {
      const people = [
        ...new Map(
          snapshot.memberships
            .filter((m) => m.spaceId === room.id)
            .flatMap((m) => {
              const c = byAccount.get(m.accountId);
              return c ? [[c.id, c] as const] : [];
            }),
        ).values(),
      ].sort((a, b) => hash(a.id) - hash(b.id));
      const active = new Set(
        events
          .filter((e) => eventInSpace(e, room.id))
          .flatMap((e) => (e.accountId ? [e.accountId] : [])),
      );
      this.roomCounts
        .get(room.id)
        ?.setText(
          `${people.length} curators · ${Math.min(12, people.length)} shown · ${events.filter((e) => eventInSpace(e, room.id)).length} actions`,
        );
      const shown = people.slice(0, 12);
      for (let i = 0; i < shown.length; i++) {
        const curator = shown[i],
          id = `${room.id}:${curator.id}`;
        wanted.add(id);
        let actor = this.actors.get(id);
        if (!actor) {
          const p = nearestWalkable(this.grid, {
            x: room.x + 100 + (i % 4) * 165,
            y: room.y + 240 + Math.floor(i / 4) * 150,
          });
          if (!p) continue;
          actor = this.makeActor(id, p, hash(curator.id) % 4, curator, room);
          this.actors.set(id, actor);
        }
        actor.curator = curator;
        actor.observed = curator.accountIds.some((id) => active.has(id));
        actor.badge.setFillStyle(actor.observed ? 0x598d7b : 0xb9b2c2);
        actor.selected = curator.id === this.dataModel.selectedCurator;
      }
    }
    for (const [id, a] of this.actors)
      if (!wanted.has(id) && !a.selected) {
        a.sprite.destroy();
        a.label.destroy();
        a.shadow.destroy();
        a.badge.destroy();
        this.actors.delete(id);
      }
  }
  private nextRandom(a: Actor) {
    a.seed = (Math.imul(a.seed, 1664525) + 1013904223) >>> 0;
    return a.seed / 4294967296;
  }
  private wander(a: Actor) {
    if (!a.room) return;
    const r = a.room;
    const goals = [
      { x: r.x + 365, y: r.y + 280 },
      { x: r.x + 350, y: r.y + 480 },
      { x: r.x + 105, y: r.y + 417 },
      { x: r.x + 640, y: r.y + 418 },
      { x: r.door.x, y: r.y + r.h + 50 },
      { x: r.x + 280, y: r.y + 615 },
      { x: r.x + 465, y: r.y + 616 },
      { x: r.x + 380, y: r.y + 200 },
    ];
    const index = Math.floor(this.nextRandom(a) * goals.length),
      goal = goals[index];
    a.pose = index === 5 ? "resting" : index % 2 === 0 ? "reading" : "idle";
    a.path = findPath(this.grid, a, goal);
    a.wait = 1800 + this.nextRandom(a) * 7200;
  }
  private advance(a: Actor, delta: number, speed: number) {
    let remaining = (speed * delta) / 1000;
    let moving = false;
    while (a.path.length && remaining > 0) {
      const goal = a.path[0],
        dx = goal.x - a.x,
        dy = goal.y - a.y,
        d = Math.hypot(dx, dy);
      if (d < 1) {
        a.path.shift();
        continue;
      }
      const step = Math.min(d, remaining);
      const x = a.x + (dx / d) * step,
        y = a.y + (dy / d) * step;
      if (!canStand(this.grid, x, y)) {
        a.path = [];
        break;
      }
      a.x = x;
      a.y = y;
      remaining -= step;
      moving = true;
      this.face(a, dx, dy);
      if (step >= d) a.path.shift();
    }
    a.moving = moving;
  }
  private face(a: Actor, dx: number, dy: number) {
    a.direction = Math.abs(dx) > Math.abs(dy) ? "side" : dy < 0 ? "up" : "down";
    a.flip = a.direction === "side" && dx < 0;
  }
  private positionActor(a: Actor) {
    const camera = this.cameras.main;
    const visible = camera.worldView.contains(a.x, a.y) || a === this.explorer;
    const filter =
      a.room &&
      this.dataModel.kind !== "all" &&
      a.room.kind !== this.dataModel.kind;
    a.sprite
      .setPosition(a.x, a.y)
      .setDepth(a.y + 1)
      .setVisible(visible)
      .setAlpha(filter ? 0.35 : 1)
      .setFlipX(a.moving ? a.flip : false);
    a.shadow
      .setPosition(a.x, a.y)
      .setDepth(a.y - 1)
      .setVisible(visible);
    a.badge
      .setPosition(a.x + 15, a.y - 5)
      .setDepth(a.y + 2)
      .setVisible(visible && a !== this.explorer);
    if (!a.moving && a !== this.explorer && a.pose !== "idle") {
      if (a.sprite.anims.isPlaying) a.sprite.anims.stop();
      const frame = a.avatar * 4 + (a.pose === "resting" ? 3 : 0);
      if (
        a.sprite.texture.key !== "resting" ||
        Number(a.sprite.frame.name) !== frame
      )
        a.sprite.setTexture("resting", frame);
      a.sprite.setScale(62 / this.frames.resting.frames[a.avatar * 4].h);
    } else {
      const frame =
        a.avatar * 8 +
        (a.direction === "up" ? 4 : a.direction === "side" ? 2 : 0);
      if (a.sprite.texture.key !== "characters")
        a.sprite.setTexture("characters", frame);
      if (a.moving && visible && !this.dataModel.reducedMotion)
        a.sprite.play(`walk-${a.avatar}-${a.direction}`, true);
      else {
        if (a.sprite.anims.isPlaying) a.sprite.anims.stop();
        if (Number(a.sprite.frame.name) !== frame) a.sprite.setFrame(frame);
      }
      a.sprite
        .setFlipX(a.flip)
        .setScale(62 / this.frames.characters.frames[a.avatar * 8].h);
    }
    a.label.setPosition(a.x, a.y - 78).setScale(1 / Math.max(0.7, camera.zoom));
    const selected = a.selected || this.hovered === a;
    if (a.curator) {
      const name = a.curator.name;
      const text =
        selected || name.length <= 23 ? name : `${name.slice(0, 21)}…`;
      if (a.label.text !== text) a.label.setText(text);
    }
    a.label.setVisible(
      visible &&
        (a === this.explorer ||
          selected ||
          (this.dataModel.names && camera.zoom > 0.72 && !filter)),
    );
    if (a !== this.explorer) {
      const background = selected ? "#5e589d" : "#fffffff2",
        color = selected ? "#ffffff" : "#444356";
      // TextStyle setters rasterize a new texture even when the value is unchanged.
      if (a.label.style.backgroundColor !== background)
        a.label.setBackgroundColor(background);
      if (a.label.style.color !== color) a.label.setColor(color);
    }
    if (a.selected) a.sprite.setTint(0xe2dbff);
    else a.sprite.clearTint();
  }
  private canInteract(pointer: Phaser.Input.Pointer) {
    return !this.dataModel.blocked && pointer.event.target === this.game.canvas;
  }
  private inputIsBlocked() {
    const el = document.activeElement;
    return (
      this.dataModel.blocked ||
      !!el?.closest(
        "input,textarea,select,[contenteditable=true],.modal,.workspace",
      )
    );
  }
  private keyDown = (e: KeyboardEvent) => {
    if (this.inputIsBlocked() || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (
      key === " " &&
      (e.target as Element | null)?.closest("button,a,[role=button]")
    )
      return;
    if (
      [
        "w",
        "a",
        "s",
        "d",
        "arrowup",
        "arrowdown",
        "arrowleft",
        "arrowright",
        "e",
        " ",
      ].includes(key)
    ) {
      e.preventDefault();
      this.keys.add(key);
      if (key === "e" && !e.repeat && this.nearby)
        this.callbacks.space(this.nearby.roomId!, this.nearby.action);
      if (key === " " && !e.repeat) this.follow();
    }
    if (key === "escape") {
      this.explorer.path = [];
      this.route.clear();
    }
  };
  private keyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private blur = () => {
    this.keys.clear();
    this.joystick = { x: 0, y: 0 };
  };
  private bindInput() {
    window.addEventListener("keydown", this.keyDown);
    window.addEventListener("keyup", this.keyUp);
    window.addEventListener("blur", this.blur);
    this.input.mouse?.disableContextMenu();
    this.input.on(
      "pointerdown",
      (p: Phaser.Input.Pointer, objects: Phaser.GameObjects.GameObject[]) => {
        if (this.dataModel.blocked) return;
        this.drag = {
          x: p.x,
          y: p.y,
          scrollX: this.cameras.main.scrollX,
          scrollY: this.cameras.main.scrollY,
          distance: 0,
          object: objects.length > 0,
        };
      },
    );
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (!this.drag || !p.isDown || this.dataModel.blocked) return;
      const dx = p.x - this.drag.x,
        dy = p.y - this.drag.y;
      this.drag.distance = Math.hypot(dx, dy);
      if (this.drag.distance > 7) {
        this.following = false;
        this.cameras.main.setScroll(
          this.drag.scrollX - dx / this.cameras.main.zoom,
          this.drag.scrollY - dy / this.cameras.main.zoom,
        );
        this.constrainCamera();
      }
    });
    this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
      if (
        this.drag &&
        !this.dataModel.blocked &&
        this.drag.distance < 7 &&
        !this.drag.object
      ) {
        const point = this.cameras.main.getWorldPoint(p.x, p.y);
        this.walkTo(point);
      }
      this.drag = null;
    });
    this.input.on(
      "wheel",
      (p: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
        if (this.dataModel.blocked) return;
        const c = this.cameras.main,
          before = c.getWorldPoint(p.x, p.y);
        this.zoom(dy < 0 ? 1 : -1);
        if (!this.following) {
          c.centerOn(
            before.x - (p.x - c.width / 2) / c.zoom,
            before.y - (p.y - c.height / 2) / c.zoom,
          );
          this.constrainCamera();
        }
      },
    );
  }
  walkTo(point: Point) {
    if (!this.ready) return;
    const target = nearestWalkable(this.grid, point, 6);
    if (!target) {
      this.say("That spot isn't walkable. Choose a doorway or open floor.");
      return;
    }
    const path = findPath(this.grid, this.explorer, target);
    if (!path.length) {
      this.say("No walkable route to that spot.");
      return;
    }
    this.explorer.path = path;
    this.following = true;
    this.route.clear().lineStyle(3, 0x8b80bc, 0.55);
    this.route.beginPath().moveTo(this.explorer.x, this.explorer.y);
    for (const p of path) this.route.lineTo(p.x, p.y);
    this.route.strokePath();
    this.route.lineStyle(2, 0x756ba7, 0.8).strokeCircle(target.x, target.y, 13);
  }
  focus(id: string) {
    const r = ROOMS.find((r) => r.id === id);
    if (!r || !this.ready) return;
    this.following = false;
    this.cameras.main.setZoom(this.scale.width < 700 ? 0.85 : 1.06);
    // Leave room on the right for the contextual inspector.
    this.cameras.main.centerOn(
      r.center.x + (this.scale.width > 850 ? 145 : 0),
      r.center.y + 20,
    );
    this.constrainCamera();
    this.emitState();
  }
  visit(id: string) {
    const r = ROOMS.find((r) => r.id === id);
    if (!r || !this.ready) return;
    const p = nearestWalkable(this.grid, r.arrival);
    if (p) {
      this.explorer.x = p.x;
      this.explorer.y = p.y;
      this.explorer.path = [];
      this.route.clear();
      this.follow();
      this.savePosition();
    }
  }
  focusCurator(id: string) {
    if (!this.ready) return;
    let a = [...this.actors.values()].find((a) => a.curator?.id === id);
    if (!a) {
      const c = this.dataModel.snapshot.curators.find((c) => c.id === id);
      if (!c) return;
      const room = ROOMS.find((r) =>
        this.dataModel.snapshot.memberships.some(
          (m) => m.spaceId === r.id && c.accountIds.includes(m.accountId),
        ),
      );
      const point = nearestWalkable(this.grid, room?.center ?? SPAWN);
      if (!point) return;
      a = this.makeActor(`located:${id}`, point, hash(id) % 4, c, room);
      this.actors.set(a.id, a);
    }
    for (const actor of this.actors.values()) actor.selected = actor === a;
    this.following = false;
    this.cameras.main
      .setZoom(1.2)
      .centerOn(a.x + (this.scale.width > 850 ? 130 : 0), a.y);
    this.constrainCamera();
    if (!a.room)
      this.say(
        "Located in the commons · no membership in these 15 spaces is recorded.",
        6000,
      );
    this.emitState();
  }
  follow() {
    if (!this.ready) return;
    this.following = true;
    this.cameras.main
      .setZoom(Math.max(0.9, this.cameras.main.zoom))
      .centerOn(this.explorer.x, this.explorer.y);
    this.constrainCamera();
    this.emitState();
  }
  home() {
    if (!this.ready) return;
    const p = nearestWalkable(this.grid, SPAWN)!;
    this.explorer.x = p.x;
    this.explorer.y = p.y;
    this.explorer.path = [];
    this.route.clear();
    this.cameras.main.setZoom(1.08);
    this.follow();
    this.savePosition();
  }
  overview() {
    if (!this.ready) return;
    this.following = false;
    this.cameras.main
      .setZoom(
        Math.max(this.scale.width / WIDTH, this.scale.height / HEIGHT) * 1.06,
      )
      .centerOn(WIDTH / 2, HEIGHT / 2);
    this.constrainCamera();
    this.emitState();
  }
  zoom(direction: number) {
    if (!this.ready) return;
    this.cameras.main.setZoom(
      this.cameras.main.zoom * (direction > 0 ? 1.17 : 1 / 1.17),
    );
    this.constrainCamera();
    this.emitState();
  }
  panTo(point: Point) {
    if (!this.ready) return;
    this.following = false;
    this.cameras.main.centerOn(point.x, point.y);
    this.constrainCamera();
    this.emitState();
  }
  setJoystick(x: number, y: number) {
    this.joystick = { x, y };
  }
  private constrainCamera() {
    const c = this.cameras.main;
    const b = cameraBounds(this.scale.width, this.scale.height, c.zoom, {
      x: c.scrollX + c.width / 2,
      y: c.scrollY + c.height / 2,
    });
    c.setZoom(b.zoom).centerOn(b.x, b.y);
  }
  private say(text: string, duration = 3500) {
    this.hint = text;
    this.hintUntil = this.elapsed + duration;
  }
  private readPosition() {
    try {
      const p = JSON.parse(localStorage.getItem("atlas:explorer:v1") ?? "null");
      if (
        p &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        canStand(this.grid, p.x, p.y)
      )
        return p as Point;
    } catch {}
    return nearestWalkable(this.grid, SPAWN) ?? SPAWN;
  }
  private savePosition() {
    if (!this.explorer) return;
    try {
      localStorage.setItem(
        "atlas:explorer:v1",
        JSON.stringify({ x: this.explorer.x, y: this.explorer.y }),
      );
    } catch {}
  }
  private emitState() {
    if (!this.ready) return;
    const c = this.cameras.main;
    // Phaser scroll is measured before zoom, around the viewport's center.
    const center = { x: c.scrollX + c.width / 2, y: c.scrollY + c.height / 2 };
    const room = roomAt(this.following ? this.explorer : center);
    this.callbacks.state({
      ready: true,
      roomId: room?.id ?? null,
      following: this.following,
      zoom: c.zoom,
      moving: this.explorer.moving,
      x: this.explorer.x,
      y: this.explorer.y,
      camera: {
        x: center.x - c.width / c.zoom / 2,
        y: center.y - c.height / c.zoom / 2,
        w: c.width / c.zoom,
        h: c.height / c.zoom,
      },
      hint:
        this.elapsed < this.hintUntil
          ? this.hint
          : this.nearby
            ? `E · ${this.nearby.action === "proposals" ? "Open proposal board" : this.nearby.action === "curators" ? "Explore curators" : "Explore contributions"}`
            : "",
      actors: this.actors.size,
    });
  }
  update(_time: number, rawDelta: number) {
    if (!this.ready || this.disposed) return;
    const delta = Math.min(rawDelta, 60);
    this.elapsed += delta;
    const e = this.explorer;
    if (!this.inputIsBlocked()) {
      let dx =
        (this.keys.has("d") || this.keys.has("arrowright") ? 1 : 0) -
        (this.keys.has("a") || this.keys.has("arrowleft") ? 1 : 0) +
        this.joystick.x;
      let dy =
        (this.keys.has("s") || this.keys.has("arrowdown") ? 1 : 0) -
        (this.keys.has("w") || this.keys.has("arrowup") ? 1 : 0) +
        this.joystick.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.05) {
        dx /= Math.max(1, d);
        dy /= Math.max(1, d);
        e.path = [];
        this.route.clear();
        this.following = true;
        const step = (190 * delta) / 1000,
          oldX = e.x,
          oldY = e.y;
        if (canStand(this.grid, e.x + dx * step, e.y)) e.x += dx * step;
        if (canStand(this.grid, e.x, e.y + dy * step)) e.y += dy * step;
        e.moving = Math.hypot(e.x - oldX, e.y - oldY) > 0.01;
        this.face(e, dx, dy);
      } else {
        this.advance(e, delta, 190);
        if (!e.path.length) this.route.clear();
      }
    } else e.moving = false;
    if (this.following) {
      const c = this.cameras.main;
      const target = cameraBounds(
        this.scale.width,
        this.scale.height,
        c.zoom,
        e,
      );
      const cx = c.scrollX + c.width / 2,
        cy = c.scrollY + c.height / 2;
      const amount = this.dataModel.reducedMotion
        ? 1
        : 1 - Math.exp(-delta / 90);
      c.centerOn(cx + (target.x - cx) * amount, cy + (target.y - cy) * amount);
    }
    for (const a of this.actors.values()) {
      if (this.dataModel.ambient && !this.dataModel.reducedMotion) {
        if (!a.path.length) {
          a.wait -= delta;
          if (a.wait <= 0) this.wander(a);
        }
        this.advance(a, delta, 45 + (hash(a.id) % 32));
      } else a.moving = false;
      this.positionActor(a);
    }
    this.positionActor(e);
    const view = this.cameras.main.worldView;
    for (const sprite of [...this.scenery, ...this.propSprites.values()]) {
      const left = sprite.x - sprite.displayWidth * sprite.originX,
        top = sprite.y - sprite.displayHeight * sprite.originY;
      sprite.setVisible(
        left < view.right &&
          left + sprite.displayWidth > view.left &&
          top < view.bottom &&
          top + sprite.displayHeight > view.top,
      );
    }
    for (const r of ROOMS) {
      const faded =
        this.dataModel.kind !== "all" && r.kind !== this.dataModel.kind;
      this.roomLabels.get(r.id)?.setAlpha(faded ? 0.38 : 1);
      this.roomCounts
        .get(r.id)
        ?.setVisible(this.cameras.main.zoom > 0.55)
        .setAlpha(faded ? 0.38 : 1);
    }
    if (this.elapsed - this.lastState > 180) {
      this.lastState = this.elapsed;
      this.nearby = PROPS.filter((p) => p.action && p.roomId).find(
        (p) => Math.hypot(p.x - e.x, p.y - e.y) < 105,
      );
      this.emitState();
      if (Math.floor(this.elapsed / 1000) % 4 === 0) this.savePosition();
    }
  }
  diagnostics() {
    return {
      ready: this.ready,
      roomCount: ROOMS.length,
      propCount: PROPS.length,
      explorer: this.explorer
        ? {
            x: this.explorer.x,
            y: this.explorer.y,
            moving: this.explorer.moving,
            pathLength: this.explorer.path.length,
          }
        : null,
      actors: [...this.actors.values()].map((a) => ({
        id: a.id,
        x: a.x,
        y: a.y,
        moving: a.moving,
        curatorId: a.curator?.id,
        roomId: a.room?.id,
      })),
      colliding: this.explorer
        ? !canStand(this.grid, this.explorer.x, this.explorer.y)
        : false,
      zoom: this.cameras.main?.zoom,
      fps: this.game.loop.actualFps,
    };
  }
}
