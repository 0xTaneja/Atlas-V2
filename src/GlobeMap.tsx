import { useEffect, useMemo, useRef, useState } from "react";
import {
  geoDistance,
  geoGraticule10,
  geoOrthographic,
  geoPath,
  type GeoProjection,
} from "d3-geo";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import { ArrowUpRight, Globe2, MapPin, Pause, Play } from "lucide-react";
import land110 from "world-atlas/land-110m.json";
import type { Curator, Snapshot } from "../shared/model";
import { headline } from "../shared/profile-links";
import { Avatar } from "./DataViews";

type Point = { lat: number; lng: number };
export interface GlobePerson {
  curator: Curator;
  point: Point;
  name: string;
  source: "geo" | "country-lookup";
}
const land = feature(
  land110 as unknown as Topology,
  (land110 as unknown as Topology).objects.land as GeometryCollection,
);
const graticule = geoGraticule10();
const DEG = Math.PI / 180;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

/** Everyone in the directory whose Geo profile places them somewhere with
 * coordinates: from Geo's own place record, or a country centroid by name. */
export function locatedPeople(snapshot: Snapshot): GlobePerson[] {
  return snapshot.curators
    .filter(
      (c) =>
        !c.duplicateOf &&
        (c.directory ?? "listed") === "listed" &&
        c.geoProfile?.location?.lat != null &&
        c.geoProfile.location.lng != null,
    )
    .map((c) => ({
      curator: c,
      point: { lat: c.geoProfile!.location!.lat!, lng: c.geoProfile!.location!.lng! },
      name: c.geoProfile!.location!.name,
      source: c.geoProfile!.location!.source,
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.curator.name.localeCompare(b.curator.name));
}
/** People at the same spot share one marker so a city with three curators reads as three. */
function clusters(people: GlobePerson[]) {
  const map = new Map<string, { point: Point; name: string; people: GlobePerson[] }>();
  for (const p of people) {
    const key = `${p.point.lat.toFixed(1)},${p.point.lng.toFixed(1)}`;
    const c = map.get(key) ?? { point: p.point, name: p.name, people: [] };
    c.people.push(p);
    map.set(key, c);
  }
  return [...map.values()];
}

export default function GlobeMap({
  snapshot,
  onOpen,
}: {
  snapshot: Snapshot;
  onOpen: (id: string) => void;
}) {
  const people = useMemo(() => locatedPeople(snapshot), [snapshot]);
  const groups = useMemo(() => clusters(people), [people]);
  const named = useMemo(
    () =>
      snapshot.curators.filter(
        (c) =>
          !c.duplicateOf &&
          (c.directory ?? "listed") === "listed" &&
          c.geoProfile?.location &&
          c.geoProfile.location.lat == null,
      ),
    [snapshot],
  );
  const listed = snapshot.curators.filter(
    (c) => !c.duplicateOf && (c.directory ?? "listed") === "listed",
  ).length;
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 640 });
  const rotation = useRef<[number, number]>([-20, -20]);
  const spinning = useRef(true);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number; group: (typeof groups)[number] } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; r: [number, number] } | null>(null);
  const flight = useRef<{ from: [number, number]; to: [number, number]; start: number } | null>(null);
  const images = useRef(new Map<string, HTMLImageElement>());
  const reduce = useMemo(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  useEffect(() => {
    if (reduce) setPaused(true);
  }, [reduce]);
  useEffect(() => {
    spinning.current = !paused;
  }, [paused]);
  // Preload the avatars once so the animation loop never allocates.
  useEffect(() => {
    for (const p of people) {
      const src = p.curator.avatar;
      if (!src || images.current.has(p.curator.id)) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = src.startsWith("/avatars/")
        ? `${src.replace("/avatars/", "/avatars-small/")}.webp`
        : src;
      img.onload = () => images.current.set(p.curator.id, img);
    }
  }, [people]);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.floor(entry.contentRect.width);
      setSize({ w, h: Math.max(320, Math.min(w, 680)) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const focusRef = useRef(focus);
  focusRef.current = focus;
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { w, h } = size;
    canvas.current!.width = w * dpr;
    canvas.current!.height = h * dpr;
    const radius = Math.min(w, h) / 2 - 18;
    const projection: GeoProjection = geoOrthographic()
      .translate([w / 2, h / 2])
      .scale(radius)
      .clipAngle(90);
    const path = geoPath(projection, ctx);
    let raf = 0,
      last = performance.now();
    const styles = getComputedStyle(canvas.current!);
    const colour = (name: string, fallback: string) =>
      styles.getPropertyValue(name).trim() || fallback;
    const ocean = colour("--globe-ocean", "#e9efe9"),
      landFill = colour("--globe-land", "#b9cbb9"),
      lines = colour("--globe-lines", "#d3ddd3"),
      ink = colour("--globe-ink", "#294c40"),
      accent = colour("--globe-accent", "#943657");
    const draw = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (flight.current) {
        const t = Math.min(1, (now - flight.current.start) / 750);
        const k = ease(t);
        rotation.current = [
          flight.current.from[0] + (flight.current.to[0] - flight.current.from[0]) * k,
          flight.current.from[1] + (flight.current.to[1] - flight.current.from[1]) * k,
        ];
        if (t >= 1) flight.current = null;
      } else if (spinning.current && !drag.current && !hover) {
        rotation.current = [rotation.current[0] + dt * 0.012, rotation.current[1]];
      }
      projection.rotate(rotation.current);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // Ocean disc with a soft rim
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
      ctx.fillStyle = ocean;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = lines;
      ctx.stroke();
      ctx.beginPath();
      path(graticule);
      ctx.strokeStyle = lines;
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.beginPath();
      path(land as never);
      ctx.fillStyle = landFill;
      ctx.fill();
      // Markers, back-hemisphere ones hidden
      const centre: [number, number] = [-rotation.current[0], -rotation.current[1]];
      for (const g of groupsRef.current) {
        if (geoDistance([g.point.lng, g.point.lat], centre) > Math.PI / 2 - 0.02) continue;
        const xy = projection([g.point.lng, g.point.lat]);
        if (!xy) continue;
        const [x, y] = xy;
        const lead = g.people[0];
        const focused = g.people.some((p) => p.curator.id === focusRef.current);
        const r = focused ? 16 : 13;
        ctx.beginPath();
        ctx.arc(x, y, r + 3, 0, Math.PI * 2);
        ctx.fillStyle = focused ? accent : "rgba(255,255,255,0.95)";
        ctx.fill();
        const img = images.current.get(lead.curator.id);
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.clip();
        if (img && img.complete && img.naturalWidth) ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
        else {
          ctx.fillStyle = ink;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
          ctx.fillStyle = "#fff";
          ctx.font = `600 ${r}px DM Sans, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(lead.curator.name.slice(0, 1).toUpperCase(), x, y + 1);
        }
        ctx.restore();
        if (g.people.length > 1) {
          ctx.beginPath();
          ctx.arc(x + r - 2, y - r + 2, 8, 0, Math.PI * 2);
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.font = "600 10px DM Sans, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(g.people.length), x + r - 2, y - r + 3);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size, hover]);
  const hitTest = (x: number, y: number) => {
    const { w, h } = size;
    const radius = Math.min(w, h) / 2 - 18;
    const projection = geoOrthographic().translate([w / 2, h / 2]).scale(radius).rotate(rotation.current);
    const centre: [number, number] = [-rotation.current[0], -rotation.current[1]];
    for (const g of groups) {
      if (geoDistance([g.point.lng, g.point.lat], centre) > Math.PI / 2 - 0.02) continue;
      const xy = projection([g.point.lng, g.point.lat]);
      if (xy && Math.hypot(xy[0] - x, xy[1] - y) <= 17) return g;
    }
    return null;
  };
  const flyTo = (p: Point, id: string) => {
    flight.current = { from: [...rotation.current] as [number, number], to: [-p.lng, -p.lat], start: performance.now() };
    setFocus(id);
    setPaused(true);
  };
  const local = (e: React.PointerEvent) => {
    const rect = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  return (
    <div className="workspace-body globe-workspace">
      <div className="globe-intro">
        <span className="product-eyebrow">
          <Globe2 size={13} /> WHERE CURATORS ARE
        </span>
        <h3>The community, on the map.</h3>
        <p>
          <b>{people.length}</b> of {listed.toLocaleString()} listed people say where they are on their Geo profile
          {named.length ? <>, and {named.length} more name a place Atlas cannot place</> : null}. Drag to turn the globe; select a person to fly there.
        </p>
      </div>
      <div className="globe-layout">
        <div className="globe-frame" ref={frame}>
          <canvas
            ref={canvas}
            style={{ width: size.w, height: size.h }}
            aria-label="Globe with curator locations"
            role="img"
            onPointerDown={(e) => {
              const { x, y } = local(e);
              drag.current = { x, y, r: [...rotation.current] as [number, number] };
              flight.current = null;
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const { x, y } = local(e);
              if (drag.current) {
                const k = 0.35;
                rotation.current = [
                  drag.current.r[0] + (x - drag.current.x) * k,
                  Math.max(-80, Math.min(80, drag.current.r[1] - (y - drag.current.y) * k)),
                ];
                return;
              }
              const g = hitTest(x, y);
              setHover(g ? { x, y, group: g } : null);
              canvas.current!.style.cursor = g ? "pointer" : "grab";
            }}
            onPointerUp={(e) => {
              const { x, y } = local(e);
              const moved = drag.current && Math.hypot(x - drag.current.x, y - drag.current.y) > 4;
              drag.current = null;
              if (!moved) {
                const g = hitTest(x, y);
                if (g) {
                  if (g.people.length === 1) onOpen(g.people[0].curator.id);
                  else flyTo(g.point, g.people[0].curator.id);
                }
              }
            }}
            onPointerLeave={() => {
              drag.current = null;
              setHover(null);
            }}
          />
          {hover && (
            <div className="globe-tooltip" style={{ left: hover.x, top: hover.y }}>
              <strong>
                {hover.group.people.length === 1
                  ? hover.group.people[0].curator.name
                  : `${hover.group.people.length} people`}
              </strong>
              <span>
                <MapPin size={11} /> {hover.group.name}
              </span>
              {hover.group.people.length > 1 && (
                <small>{hover.group.people.map((p) => p.curator.name).join(", ")}</small>
              )}
            </div>
          )}
          <div className="globe-controls">
            <button
              className="secondary"
              onClick={() => setPaused((v) => !v)}
              aria-pressed={paused}
              aria-label={paused ? "Resume rotation" : "Pause rotation"}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
              {paused ? "Rotate" : "Pause"}
            </button>
          </div>
        </div>
        <aside className="globe-people" aria-label="Located curators">
          <h4>
            Located people <span>{people.length}</span>
          </h4>
          <ol>
            {people.map((p) => (
              <li key={p.curator.id} className={focus === p.curator.id ? "is-focused" : ""}>
                <button className="globe-person" onClick={() => flyTo(p.point, p.curator.id)}>
                  <Avatar curator={p.curator} />
                  <span>
                    <strong>{p.curator.name}</strong>
                    <small>
                      {p.name}
                      {headline(p.curator).text ? ` · ${headline(p.curator).text}` : ""}
                      {p.source === "country-lookup" ? " · country only" : ""}
                    </small>
                  </span>
                </button>
                <button className="icon-button" aria-label={`Open ${p.curator.name}`} onClick={() => onOpen(p.curator.id)}>
                  <ArrowUpRight size={14} />
                </button>
              </li>
            ))}
          </ol>
          {!!named.length && (
            <details className="globe-unplaced">
              <summary>{named.length} named but unplaced</summary>
              <ul>
                {named.map((c) => (
                  <li key={c.id}>
                    <button className="text-link" onClick={() => onOpen(c.id)}>
                      {c.name}
                    </button>{" "}
                    <small>{c.geoProfile!.location!.name}</small>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="globe-note">
            Locations come from Lives in and Country of residence on Geo profiles. Coordinates are Geo's place records, or a country centroid when only a country is named. Nobody is placed from IP addresses or activity.
          </p>
        </aside>
      </div>
    </div>
  );
}
