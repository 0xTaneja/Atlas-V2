import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minus,
  Pause,
  Play,
  Plus,
  Search,
  UserRound,
} from "lucide-react";
import { IconButton } from "./DataViews";
import { citationKey, type TraceGroup } from "../shared/trace";
import type {
  Activity,
  Curator,
  ReviewCitation,
  Snapshot,
} from "../shared/model";
import {
  buildConstellationIndex,
  focusHub,
  focusNeighbours,
  personNode,
  type ConstellationNode,
  type Focus,
} from "./constellation/model";
import { ConstellationRenderer, type Scene } from "./constellation/renderer";

type Props = {
  curator: Curator;
  snapshot: Snapshot;
  events: Activity[];
  groups: TraceGroup[];
  scope: string;
  citations: ReviewCitation[];
  selectedSourceKey?: string;
  onSource: (event: Activity) => void;
  onSpace: (id: string) => void;
  onProfile: () => void;
  onCurator: (id: string) => void;
  onSearch: () => void;
  blocked: boolean;
};
export default function TraceCanvas({
  curator,
  snapshot,
  events,
  groups,
  scope,
  citations,
  selectedSourceKey,
  onSource,
  onSpace,
  onProfile,
  onCurator,
  onSearch,
  blocked,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    stage = useRef<HTMLDivElement>(null),
    renderer = useRef<ConstellationRenderer | null>(null);
  const hitButtons = useRef(new Map<string, HTMLButtonElement>());
  const [path, setPath] = useState<Focus[]>([]),
    [layer, setLayer] = useState<"connections" | "skills" | "sources">(
      "connections",
    ),
    [page, setPage] = useState(0);
  const [size, setSize] = useState({ width: 1000, height: 500 }),
    [paused, setPaused] = useState(false),
    [scale, setScale] = useState(1),
    [hovered, setHovered] = useState<ConstellationNode | null>(null),
    [error, setError] = useState("");
  const previousCurator = useRef(curator.id),
    previousScope = useRef(scope);
  const focus = path.at(-1) ?? null;
  const index = useMemo(
    () => buildConstellationIndex(snapshot, events),
    [snapshot, events],
  );
  const people = useMemo(
    () =>
      snapshot.curators
        .map((c) => personNode(c, index))
        .sort((a, b) => a.id.localeCompare(b.id)),
    [snapshot, index],
  );
  const hub = useMemo(
    () => (focus ? focusHub(focus, index, groups) : null),
    [focus, index, groups],
  );
  const neighbours = useMemo(
    () => (focus ? focusNeighbours(focus, index, groups, layer) : []),
    [focus, index, groups, layer],
  );
  const pageSize = size.width < 600 || size.height < 330 ? 6 : 10;
  const pages = Math.max(1, Math.ceil(neighbours.length / pageSize)),
    currentPage = Math.min(page, pages - 1);
  const shown = useMemo(
    () =>
      neighbours.slice(currentPage * pageSize, (currentPage + 1) * pageSize),
    [neighbours, currentPage, pageSize],
  );
  const scene = useMemo<Scene>(
    () => ({
      people,
      hub,
      neighbours: shown,
      selectedCuratorId: curator.id,
      selectedSourceKey,
      citations: new Set(citations.map((p) => citationKey(p.event))),
      paused,
      blocked,
    }),
    [
      people,
      hub,
      shown,
      curator.id,
      selectedSourceKey,
      citations,
      paused,
      blocked,
    ],
  );
  useEffect(() => {
    const measure = new ResizeObserver((entries) =>
      setSize({
        width: entries[0].contentRect.width,
        height: entries[0].contentRect.height,
      }),
    );
    if (stage.current) measure.observe(stage.current);
    return () => measure.disconnect();
  }, []);
  useEffect(() => {
    if (!canvas.current) return;
    try {
      const drawing = new ConstellationRenderer(canvas.current, {
        hit: (key, v) => {
          const button = hitButtons.current.get(key);
          if (!button) return;
          button.style.visibility = v && v.alpha > 0.85 ? "visible" : "hidden";
          if (v) {
            const radius = Math.max(18, v.r);
            button.style.width = `${radius * 2}px`;
            button.style.height = `${radius * 2}px`;
            button.style.transform = `translate(${v.x - radius}px,${v.y - radius}px)`;
          }
        },
        view: setScale,
        hover: setHovered,
        frame: (moving) => {
          if (stage.current) stage.current.dataset.animating = String(moving);
        },
      });
      renderer.current = drawing;
      return () => {
        drawing.destroy();
        renderer.current = null;
      };
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => renderer.current?.update(scene), [scene]);
  useEffect(() => {
    if (previousCurator.current === curator.id) return;
    previousCurator.current = curator.id;
    if (focus?.kind !== "curator" || focus.id !== curator.id) {
      setPath([{ kind: "curator", id: curator.id }]);
      setLayer("connections");
      setPage(0);
    }
  }, [curator.id, focus]);
  useEffect(() => {
    if (previousScope.current === scope) return;
    previousScope.current = scope;
    setPath(
      scope === "all"
        ? [{ kind: "curator", id: curator.id }]
        : [
            { kind: "curator", id: curator.id },
            { kind: "space", id: scope },
          ],
    );
    setLayer(scope === "unattributed" ? "sources" : "connections");
    setPage(0);
  }, [scope, curator.id]);
  const activate = (node: ConstellationNode) => {
    if (node.kind === "source") {
      if (node.event) onSource(node.event);
      return;
    }
    if (hub?.key === node.key) {
      if (node.kind === "curator") onProfile();
      else if (node.kind === "space") onSpace(node.id);
      else back();
      return;
    }
    const next = { kind: node.kind, id: node.id };
    setPath((p) => [...p, next]);
    setPage(0);
    setLayer(node.id === "unattributed" ? "sources" : "connections");
    if (node.kind === "curator" && node.id !== curator.id) onCurator(node.id);
  };
  const back = () => {
    const next = path.slice(0, -1);
    setPath(next);
    setPage(0);
    setLayer("connections");
    const target = next.at(-1);
    if (target?.kind === "curator" && target.id !== curator.id)
      onCurator(target.id);
  };
  const currentAction = useRef(activate);
  currentAction.current = activate;
  const drag = useRef<{
    x: number;
    y: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      renderer.current?.zoom(Math.exp(-event.deltaY * 0.0015), {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, []);
  const changeLayer = (value: typeof layer) => {
    setLayer(value);
    setPage(0);
  };
  const sourceCount =
    focus?.kind === "space"
      ? (groups.find((g) => g.id === focus.id)?.events.length ?? 0)
      : 0;
  const realSpace = focus?.kind === "space" && focus.id !== "unattributed";
  return (
    <>
      <div className="constellation-toolbar">
        <div className="constellation-breadcrumb">
          {focus ? (
            <>
              <button
                aria-label="Back to previous constellation"
                onClick={back}
              >
                <ArrowLeft size={14} />
              </button>
              <button
                onClick={() => {
                  setPath([]);
                  setPage(0);
                  setLayer("connections");
                }}
              >
                Community
              </button>
              <span>/</span>
              <strong>{hub?.label}</strong>
            </>
          ) : (
            <span>
              {people.length.toLocaleString()} curator records · Hover to
              explore
            </span>
          )}
        </div>
        <div className="constellation-layers">
          {!focus ? (
            <button onClick={() => activate(personNode(curator, index))}>
              <UserRound size={13} />
              Focus on current curator
            </button>
          ) : focus.kind === "curator" ? (
            <>
              <button
                aria-pressed={layer === "connections"}
                className={layer === "connections" ? "active" : ""}
                onClick={() => changeLayer("connections")}
              >
                Spaces
              </button>
              <button
                aria-pressed={layer === "skills"}
                className={layer === "skills" ? "active" : ""}
                onClick={() => changeLayer("skills")}
              >
                Skills{" "}
                <span>
                  {
                    new Set(
                      curator.skills
                        .map((s) => s.trim().toLowerCase())
                        .filter(Boolean),
                    ).size
                  }
                </span>
              </button>
            </>
          ) : focus.kind === "space" ? (
            <>
              {realSpace && (
                <button
                  aria-pressed={layer === "connections"}
                  className={layer === "connections" ? "active" : ""}
                  onClick={() => changeLayer("connections")}
                >
                  Curators
                </button>
              )}
              <button
                aria-pressed={layer === "sources" || !realSpace}
                className={layer === "sources" || !realSpace ? "active" : ""}
                onClick={() => changeLayer("sources")}
              >
                Sources <span>{sourceCount}</span>
              </button>
            </>
          ) : (
            <span className="constellation-skill-note">
              Shared profile skill
            </span>
          )}
        </div>
      </div>
      <div
        className="constellation-stage"
        ref={stage}
        data-mode={focus?.kind ?? "community"}
        data-layer={layer}
        data-count={focus ? neighbours.length : people.length}
        tabIndex={0}
        aria-label="Animated community constellation. Click a curator to reveal connections. Drag to pan; scroll or use controls to zoom. The curator queue provides keyboard access."
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Escape" && focus) {
            e.stopPropagation();
            back();
          }
          if (e.ctrlKey || e.metaKey) return;
          if (e.key === "+" || e.key === "=") {
            e.preventDefault();
            renderer.current?.zoom(1.15);
          }
          if (e.key === "-") {
            e.preventDefault();
            renderer.current?.zoom(1 / 1.15);
          }
          if (e.key === "0") renderer.current?.fit();
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            renderer.current?.pan(
              e.key === "ArrowLeft" ? 30 : e.key === "ArrowRight" ? -30 : 0,
              e.key === "ArrowUp" ? 30 : e.key === "ArrowDown" ? -30 : 0,
            );
          }
        }}
        onPointerDown={(e) => {
          if ((e.target as Element).closest("button")) return;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
            moved: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current,
            rect = e.currentTarget.getBoundingClientRect();
          if (d) {
            if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 5)
              d.moved = true;
            if (d.moved)
              renderer.current?.pan(e.clientX - d.x, e.clientY - d.y);
            d.x = e.clientX;
            d.y = e.clientY;
          } else if (!(e.target as Element).closest("button")) {
            const node = renderer.current?.pick(
              e.clientX - rect.left,
              e.clientY - rect.top,
            );
            renderer.current?.hover(node?.key ?? null);
            e.currentTarget.style.cursor = node ? "pointer" : "grab";
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d || d.moved) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const node = renderer.current?.pick(
            e.clientX - rect.left,
            e.clientY - rect.top,
          );
          if (node) currentAction.current(node);
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerLeave={() => {
          if (!drag.current) renderer.current?.hover(null);
        }}
      >
        <canvas
          ref={canvas}
          className="constellation-canvas"
          aria-label="Atlas community constellation"
          role="img"
        />
        {[...(hub ? [hub] : []), ...shown].map((node) => (
          <button
            key={node.key}
            ref={(el) => {
              if (el) hitButtons.current.set(node.key, el);
              else hitButtons.current.delete(node.key);
            }}
            className={`constellation-hit ${node.kind === "source" ? "source-node" : `graph-node-${node.kind}`} ${node.key === hub?.key ? "graph-hub" : ""}`}
            aria-label={
              node.key === hub?.key
                ? node.kind === "curator"
                  ? `View ${node.label} profile`
                  : node.kind === "skill"
                    ? `Back from ${node.label}`
                    : `View ${node.label} activity`
                : `${node.kind === "source" ? "Read source" : node.kind === "curator" ? "Explore curator" : node.kind === "skill" ? "Explore skill" : "Explore space"}: ${node.label}`
            }
            title={`${node.label} · ${node.detail}`}
            data-node-id={node.id}
            onFocus={() => renderer.current?.hover(node.key)}
            onBlur={() => renderer.current?.hover(null)}
            onPointerEnter={() => renderer.current?.hover(node.key)}
            onPointerLeave={() => renderer.current?.hover(null)}
            onClick={() => activate(node)}
          >
            <span className="sr-only">{node.label}</span>
          </button>
        ))}
        {error && (
          <div className="constellation-empty" role="alert">
            {error}
          </div>
        )}
        {focus && neighbours.length === 0 && (
          <div className="constellation-empty">
            {layer === "skills"
              ? "No skills listed in the source profile."
              : layer === "sources" || focus.id === "unattributed"
                ? "No activity observed in this window."
                : "No source-backed connections in this view."}
          </div>
        )}
      </div>
      <div className="canvas-bottom constellation-bottom">
        <span className="constellation-key">
          {hovered
            ? `${hovered.label} · ${hovered.detail}`
            : focus?.kind === "space" && layer === "sources"
              ? `Sources by ${curator.name}`
              : "Source-backed connections · Motion is visual only"}
        </span>
        {focus && pages > 1 && (
          <div className="graph-pages">
            <button
              aria-label="Previous connections"
              disabled={!currentPage}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft size={14} />
            </button>
            <span>
              {currentPage * pageSize + 1}–
              {Math.min(neighbours.length, (currentPage + 1) * pageSize)} of{" "}
              {neighbours.length}
            </span>
            <button
              aria-label="Next connections"
              disabled={currentPage >= pages - 1}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        )}
        <div className="canvas-tools">
          <IconButton label="Search curators" onClick={onSearch}>
            <Search size={14} />
          </IconButton>
          <IconButton
            label={
              paused
                ? "Resume constellation motion"
                : "Pause constellation motion"
            }
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </IconButton>
          <IconButton
            label="Zoom out"
            onClick={() => renderer.current?.zoom(1 / 1.15)}
          >
            <Minus size={14} />
          </IconButton>
          <span>{Math.round(scale * 100)}%</span>
          <IconButton
            label="Zoom in"
            onClick={() => renderer.current?.zoom(1.15)}
          >
            <Plus size={14} />
          </IconButton>
          <IconButton
            label="Fit constellation to view"
            onClick={() => renderer.current?.fit()}
          >
            <Maximize size={14} />
          </IconButton>
          {focus?.kind === "curator" && (
            <IconButton label="Open curator profile" onClick={onProfile}>
              <ArrowUpRight size={14} />
            </IconButton>
          )}
        </div>
      </div>
    </>
  );
}
