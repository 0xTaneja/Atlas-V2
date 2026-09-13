import { citationKey } from "../../shared/trace";
import {
  easeInOutCubic,
  easeOutCubic,
  focusLayout,
  landscapeLayout,
  type ConstellationNode,
} from "./model";

export interface Scene {
  people: ConstellationNode[];
  hub: ConstellationNode | null;
  neighbours: ConstellationNode[];
  selectedCuratorId: string;
  selectedSourceKey?: string;
  citations: Set<string>;
  paused: boolean;
  blocked: boolean;
}
export interface Visual {
  node: ConstellationNode;
  x: number;
  y: number;
  r: number;
  alpha: number;
}
interface Callbacks {
  hit: (key: string, visual: Visual | null) => void;
  view: (scale: number) => void;
  hover: (node: ConstellationNode | null) => void;
  frame: (moving: boolean) => void;
}
const EMPTY: Scene = {
  people: [],
  hub: null,
  neighbours: [],
  selectedCuratorId: "",
  citations: new Set(),
  paused: false,
  blocked: false,
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Adapted from Atlas/galaxy.js: Vogel disks, floating nodes, hover portraits,
 * staged 2s focus / 1.7s return, and moving curved links. No activity-based motion. */
export class ConstellationRenderer {
  private ctx: CanvasRenderingContext2D;
  private scene: Scene = EMPTY;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private elapsed = 2000;
  private duration = 2000;
  private time = 0;
  private lastTime = 0;
  private raf = 0;
  private disposed = false;
  private onScreen = true;
  private reduced = false;
  private observer: ResizeObserver;
  private intersection: IntersectionObserver;
  private media = window.matchMedia("(prefers-reduced-motion: reduce)");
  private imageCache = new Map<
    string,
    { image: HTMLImageElement; ready: boolean }
  >();
  private newImages = 0;
  private camera = { x: 0, y: 0, scale: 1 };
  private hoverKey: string | null = null;
  private visuals = new Map<string, Visual>();
  private origins = new Map<string, Visual>();
  private oldHub: Visual | null = null;
  private points: ReturnType<typeof landscapeLayout> = [];
  private focusPoints: ReturnType<typeof focusLayout> = [];
  private signature = "";
  constructor(
    private canvas: HTMLCanvasElement,
    private callbacks: Callbacks,
  ) {
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx)
      throw new Error(
        "Canvas is unavailable. Switch to Activity to explore these records.",
      );
    this.ctx = ctx;
    this.reduced = this.media.matches;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.intersection = new IntersectionObserver((entries) => {
      this.onScreen = entries[0]?.isIntersecting ?? true;
      this.invalidate();
    });
    this.intersection.observe(canvas);
    this.media.addEventListener("change", this.motionChanged);
    document.addEventListener("visibilitychange", this.visibilityChanged);
    this.resize();
  }
  private motionChanged = () => {
    this.reduced = this.media.matches;
    this.invalidate();
  };
  private visibilityChanged = () => this.invalidate();
  private resize() {
    const bounds = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, bounds.width);
    this.height = Math.max(1, bounds.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.relayout();
    this.invalidate();
  }
  private relayout() {
    this.points = landscapeLayout(
      this.scene.people.length,
      this.width,
      this.height,
    );
    this.focusPoints = focusLayout(
      this.scene.neighbours.length,
      this.width,
      this.height,
    );
  }
  update(scene: Scene) {
    const signature = JSON.stringify([
      scene.hub?.key,
      scene.neighbours.map((n) => n.key),
      scene.people.map((n) => n.key),
    ]);
    if (signature !== this.signature) {
      this.origins = new Map(this.visuals);
      this.oldHub = this.scene.hub
        ? (this.visuals.get(this.scene.hub.key) ?? null)
        : null;
      this.elapsed = 0;
      this.duration = scene.hub ? 2000 : 1700;
      this.signature = signature;
      this.camera = { x: 0, y: 0, scale: 1 };
      this.callbacks.view(1);
      this.hoverKey = null;
      this.callbacks.hover(null);
    }
    this.scene = scene;
    this.relayout();
    this.invalidate();
  }
  private running() {
    return (
      !this.scene.paused &&
      !this.reduced &&
      !this.scene.blocked &&
      this.onScreen &&
      !document.hidden
    );
  }
  private invalidate() {
    if (this.disposed) return;
    if (!this.running()) {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.lastTime = 0;
    }
    if (this.scene.blocked || !this.onScreen || document.hidden) {
      this.callbacks.frame(false);
      return;
    }
    if (this.scene.paused || this.reduced) {
      this.elapsed = this.duration;
      this.draw();
      this.callbacks.frame(false);
      return;
    }
    // Image completion and hover changes must not reset the animation clock
    // or postpone an already scheduled frame.
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  }
  private tick = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    const elapsed = this.lastTime ? now - this.lastTime : 34;
    if (elapsed < 30) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    this.lastTime = now;
    this.time += Math.min(65, elapsed);
    this.elapsed = Math.min(this.duration, this.elapsed + elapsed);
    this.draw();
    if (this.running()) {
      this.callbacks.frame(true);
      this.raf = requestAnimationFrame(this.tick);
    } else this.callbacks.frame(false);
  };
  fit() {
    this.camera = { x: 0, y: 0, scale: 1 };
    this.callbacks.view(1);
    this.invalidate();
  }
  pan(dx: number, dy: number) {
    this.camera.x += dx;
    this.camera.y += dy;
    this.invalidate();
  }
  zoom(factor: number, at?: { x: number; y: number }) {
    const old = this.camera.scale,
      scale = Math.max(0.35, Math.min(3, old * factor));
    const x = (at?.x ?? this.width / 2) - this.width / 2,
      y = (at?.y ?? this.height / 2) - this.height / 2;
    this.camera = {
      scale,
      x: x - ((x - this.camera.x) * scale) / old,
      y: y - ((y - this.camera.y) * scale) / old,
    };
    this.callbacks.view(scale);
    this.invalidate();
  }
  hover(key: string | null) {
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    this.callbacks.hover(key ? (this.visuals.get(key)?.node ?? null) : null);
    this.invalidate();
  }
  pick(x: number, y: number) {
    const hits = [...this.visuals.values()].filter((v) => v.alpha > 0.65);
    let selected: Visual | null = null,
      best = Infinity;
    for (const v of hits) {
      const distance = Math.hypot(x - v.x, y - v.y);
      if (distance < v.r + 8 && distance < best) {
        selected = v;
        best = distance;
      }
    }
    return selected?.node ?? null;
  }
  private avatar(node: ConstellationNode, remote: boolean) {
    const value = node.curator?.avatar;
    if (!value) return null;
    const url = value.startsWith("/avatars/")
      ? `${value.replace("/avatars/", "/avatars-small/")}.webp`
      : value;
    let cached = this.imageCache.get(url);
    if (!cached && this.newImages < 6 && (url.startsWith("/") || remote)) {
      this.newImages++;
      const image = new Image();
      image.decoding = "async";
      image.referrerPolicy = "no-referrer";
      cached = { image, ready: false };
      this.imageCache.set(url, cached);
      image.onload = () => {
        cached!.ready = true;
        this.invalidate();
      };
      image.onerror = () => this.invalidate();
      image.src = url;
    }
    return cached?.ready ? cached.image : null;
  }
  private record(
    node: ConstellationNode,
    x: number,
    y: number,
    r: number,
    alpha = 1,
  ) {
    const v = {
      node,
      x: this.width / 2 + this.camera.x + x * this.camera.scale,
      y: this.height / 2 + this.camera.y + y * this.camera.scale,
      r: r * this.camera.scale,
      alpha,
    };
    this.visuals.set(node.key, v);
    return v;
  }
  private circle(
    node: ConstellationNode,
    x: number,
    y: number,
    r: number,
    alpha: number,
    hub = false,
    hovered = false,
  ) {
    if (alpha < 0.02) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    const image = this.avatar(
      node,
      hub || hovered || (!!this.scene.hub && alpha > 0.85),
    );
    if (image) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      const size = Math.min(image.naturalWidth, image.naturalHeight);
      ctx.drawImage(
        image,
        (image.naturalWidth - size) / 2,
        (image.naturalHeight - size) / 2,
        size,
        size,
        x - r,
        y - r,
        r * 2,
        r * 2,
      );
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (node.kind === "curator") {
        const gradient = ctx.createRadialGradient(
          x - r * 0.3,
          y - r * 0.3,
          r * 0.1,
          x,
          y,
          r,
        );
        gradient.addColorStop(0, "#faf8fd");
        gradient.addColorStop(0.5, node.color);
        gradient.addColorStop(1, node.color);
        ctx.fillStyle = gradient;
      } else ctx.fillStyle = "#fff";
      ctx.fill();
      if (r > 17) {
        ctx.fillStyle = node.kind === "curator" ? "#4d3d5c" : node.color;
        ctx.font = `500 ${Math.min(20, r * 0.52)}px "DM Sans",sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (node.kind === "curator")
          ctx.fillText(
            node.label
              .split(/\s+/)
              .slice(0, 2)
              .map((n) => n[0])
              .join("")
              .toUpperCase(),
            x,
            y,
          );
        else this.glyph(node.kind, x, y, r);
      }
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = node.color;
    ctx.lineWidth = hub ? 2.3 : 1.3;
    if (hovered || hub) {
      ctx.shadowBlur = 12;
      ctx.shadowColor = "#9070af30";
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    const selected =
      (node.kind === "curator" && node.id === this.scene.selectedCuratorId) ||
      (node.event && citationKey(node.event) === this.scene.selectedSourceKey);
    if (hub || selected) {
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.strokeStyle = "#9777b677";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.lineDashOffset =
        this.scene.paused || this.reduced ? 0 : -this.time * 0.025;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (node.event && this.scene.citations.has(citationKey(node.event))) {
      ctx.beginPath();
      ctx.arc(x + r * 0.75, y - r * 0.65, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#745591";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  private glyph(kind: string, x: number, y: number, r: number) {
    const ctx = this.ctx,
      s = Math.min(12, r * 0.36);
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    if (kind === "space") {
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s, y - s * 0.4);
      ctx.lineTo(x, y + s * 0.2);
      ctx.lineTo(x - s, y - s * 0.4);
      ctx.closePath();
      ctx.moveTo(x - s, y + s * 0.15);
      ctx.lineTo(x, y + s * 0.75);
      ctx.lineTo(x + s, y + s * 0.15);
      ctx.moveTo(x - s, y + s * 0.7);
      ctx.lineTo(x, y + s * 1.3);
      ctx.lineTo(x + s, y + s * 0.7);
    } else if (kind === "skill") {
      ctx.moveTo(x, y - s);
      ctx.bezierCurveTo(x, y, x, y, x + s, y);
      ctx.bezierCurveTo(x, y, x, y, x, y + s);
      ctx.bezierCurveTo(x, y, x, y, x - s, y);
      ctx.bezierCurveTo(x, y, x, y, x, y - s);
    } else {
      ctx.rect(x - s * 0.65, y - s, s * 1.3, s * 2);
      ctx.moveTo(x - s * 0.3, y - s * 0.25);
      ctx.lineTo(x + s * 0.3, y - s * 0.25);
      ctx.moveTo(x - s * 0.3, y + s * 0.3);
      ctx.lineTo(x + s * 0.3, y + s * 0.3);
    }
    ctx.stroke();
    ctx.restore();
  }
  private label(
    node: ConstellationNode,
    x: number,
    y: number,
    r: number,
    alpha: number,
    hub = false,
    hover = false,
  ) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const font = hub ? Math.max(14, Math.min(19, this.height * 0.037)) : 11.5;
    ctx.font = `${hub ? 500 : 400} ${font}px "DM Sans",sans-serif`;
    const max = hub ? 220 : Math.min(160, this.width / 4);
    let name = node.label;
    while (name.length > 3 && ctx.measureText(name).width > max)
      name = name.slice(0, -2).trim() + "…";
    const textW = ctx.measureText(name).width;
    let top = y + r + 10;
    if (hover) {
      top = y - r - 32;
      ctx.fillStyle = "#fffffff2";
      ctx.strokeStyle = "#ddd2e6";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - textW / 2 - 10, top - 6, textW + 20, 26, 5);
      ctx.fill();
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#f8f7f4ed";
    ctx.lineJoin = "round";
    ctx.strokeText(name, x, top);
    ctx.fillStyle = hub ? "#403448" : "#6e597c";
    ctx.fillText(name, x, top);
    if (hub) {
      ctx.font = '10px "DM Sans",sans-serif';
      ctx.fillStyle = "#8a7498";
      ctx.fillText(node.detail, x, top + font + 7);
    }
    ctx.restore();
  }
  private link(
    hx: number,
    hy: number,
    hr: number,
    x: number,
    y: number,
    r: number,
    alpha: number,
    index: number,
  ) {
    if (alpha < 0.01) return;
    const ctx = this.ctx;
    const dx = x - hx,
      dy = y - hy,
      dist = Math.hypot(dx, dy) || 1;
    const sx = hx + (dx / dist) * (hr + 7),
      sy = hy + (dy / dist) * (hr + 7),
      ex = x - (dx / dist) * (r + 2),
      ey = y - (dy / dist) * (r + 2);
    const bend = index % 2 ? -0.065 : 0.065,
      cx = (sx + ex) / 2 - (ey - sy) * bend,
      cy = (sy + ey) / 2 + (ex - sx) * bend;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.strokeStyle = "#a88bb34d";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([3, 6]);
    ctx.lineDashOffset =
      this.scene.paused || this.reduced ? 0 : -this.time * 0.022;
    ctx.strokeStyle = "#9877b65c";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
  private draw() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    this.newImages = 0;
    this.visuals.clear();
    this.canvas.dataset.motion = this.running() ? "running" : "paused";
    this.canvas.dataset.transition =
      this.elapsed < this.duration ? "entering" : "settled";
    ctx.save();
    ctx.translate(
      this.width / 2 + this.camera.x,
      this.height / 2 + this.camera.y,
    );
    ctx.scale(this.camera.scale, this.camera.scale);
    const p = clamp(this.elapsed / this.duration),
      focused = !!this.scene.hub;
    const fade = focused
      ? lerp(1, 0.07, easeOutCubic(p / 0.16))
      : easeOutCubic(p / 0.7);
    const spin = this.time * 0.0000036,
      oscillate = !this.reduced;
    let hovered: {
      node: ConstellationNode;
      x: number;
      y: number;
      r: number;
    } | null = null;
    this.scene.people.forEach((node, i) => {
      const point = this.points[i];
      if (!point || node.key === this.scene.hub?.key) return;
      const cos = Math.cos(spin),
        sin = Math.sin(spin);
      let x =
        point.x * cos -
        point.y * sin +
        (oscillate
          ? Math.sin(this.time * 0.00022 + point.phase * 3.9) * 2.2
          : 0);
      let y =
          point.y * cos +
          point.x * sin * 0.32 +
          (oscillate
            ? Math.cos(this.time * 0.0002 + point.phase * 2.7) * 2.2
            : 0),
        r = point.r;
      if (!focused && this.oldHub?.node.key === node.key) {
        const oldX =
            (this.oldHub.x - this.width / 2 - this.camera.x) /
            this.camera.scale,
          oldY =
            (this.oldHub.y - this.height / 2 - this.camera.y) /
            this.camera.scale;
        const t = easeInOutCubic(p);
        x = lerp(oldX, x, t);
        y = lerp(oldY, y, t);
        r = lerp(this.oldHub.r / this.camera.scale, r, t);
      }
      if (!focused && node.key === this.hoverKey) {
        hovered = { node, x, y, r: Math.min(58, r * 4.5) };
        return;
      }
      this.circle(node, x, y, r, fade);
      if (!focused) this.record(node, x, y, r, fade);
    });
    if (focused) {
      const hub = this.scene.hub!;
      const origin = this.origins.get(hub.key);
      const startX = origin ? origin.x - this.width / 2 : 0,
        startY = origin ? origin.y - this.height / 2 : 0;
      const t = easeInOutCubic(p / 0.52),
        drift = easeOutCubic((p - 0.68) / 0.32);
      const hx = lerp(
        startX,
        oscillate
          ? (Math.sin(this.time * 0.00036) * 8 +
              Math.cos(this.time * 0.00021) * 4) *
              drift
          : 0,
        t,
      );
      const hy = lerp(
        startY,
        oscillate
          ? (Math.cos(this.time * 0.00017) * 6 +
              Math.sin(this.time * 0.00024) * 3) *
              drift
          : 0,
        t,
      );
      const targetRadius = Math.max(30, Math.min(57, this.height * 0.102));
      const hr = lerp(
        origin?.r ?? 9,
        targetRadius,
        easeInOutCubic((p - 0.04) / 0.64),
      );
      const nodes = this.scene.neighbours.map((node, i) => {
        const point = this.focusPoints[i],
          grow = easeOutCubic((p - 0.22 - i * 0.018) / 0.56);
        const phase = point.phase;
        const floatX = oscillate
          ? (Math.sin(this.time * 0.00048 + phase) * 6 +
              Math.cos(this.time * 0.00027 + phase * 1.3) * 3) *
            drift
          : 0;
        const floatY = oscillate
          ? (Math.cos(this.time * 0.00041 + phase) * 5 +
              Math.sin(this.time * 0.00029 + phase * 1.1) * 3) *
            drift
          : 0;
        const x = lerp(hx, point.x + hx + floatX, grow),
          y = lerp(hy, point.y + hy + floatY, grow),
          r = (node.kind === "curator" ? 25 : 23) * (0.2 + 0.8 * grow);
        this.link(
          hx,
          hy,
          hr,
          x,
          y,
          r,
          easeOutCubic((p - 0.38 - i * 0.012) / 0.6),
          i,
        );
        return { node, x, y, r, alpha: grow };
      });
      for (const v of nodes) {
        const hover = v.node.key === this.hoverKey;
        this.circle(
          v.node,
          v.x,
          v.y,
          v.r * (hover ? 1.2 : 1),
          v.alpha,
          false,
          hover,
        );
        this.label(v.node, v.x, v.y, v.r * (hover ? 1.2 : 1), v.alpha);
        this.record(v.node, v.x, v.y, v.r + 3, v.alpha);
      }
      this.circle(hub, hx, hy, hr, 1, true);
      this.label(hub, hx, hy, hr, easeOutCubic((p - 0.24) / 0.4), true);
      this.record(hub, hx, hy, hr, 1);
    }
    if (hovered) {
      const v = hovered as {
        node: ConstellationNode;
        x: number;
        y: number;
        r: number;
      };
      this.circle(v.node, v.x, v.y, v.r, 1, false, true);
      this.label(v.node, v.x, v.y, v.r, 1, false, true);
      this.record(v.node, v.x, v.y, v.r);
    }
    ctx.restore();
    for (const node of [this.scene.hub, ...this.scene.neighbours])
      if (node)
        this.callbacks.hit(node.key, this.visuals.get(node.key) ?? null);
  }
  destroy() {
    this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.intersection.disconnect();
    this.media.removeEventListener("change", this.motionChanged);
    document.removeEventListener("visibilitychange", this.visibilityChanged);
    for (const { image } of this.imageCache.values()) {
      image.onload = null;
      image.onerror = null;
    }
    this.imageCache.clear();
  }
}
