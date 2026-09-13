import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowUpRight,
  Layers,
  Users,
  Sparkles,
  Hash,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Scan,
  Search,
  Tag,
  X,
} from "lucide-react";
import type {
  Activity,
  Annotation,
  Curator,
  ReviewCitation,
  Snapshot,
} from "../shared/model";
import { INTERNAL_ROLES, STATUS } from "../shared/model";
import { TOPICS } from "../shared/curator-context";
import { activityLabel, citationKey, type TraceGroup } from "../shared/trace";
import { Avatar, date, IconButton } from "./DataViews";
import {
  buildNetwork,
  edgePath,
  focusedNetworkLinks,
  layoutNetwork,
  networkIndex,
  relationshipLabel,
  groupingDescription,
  type NetworkGrouping,
  type NetworkNode,
  type Relation,
} from "./network/model";

type Props = {
  curator: Curator;
  snapshot: Snapshot;
  groups: TraceGroup[];
  days: number;
  scope: string;
  annotations: Annotation[];
  editor: boolean;
  citations: ReviewCitation[];
  selectedSourceKey?: string;
  blocked: boolean;
  onSource: (event: Activity) => void;
  onSpace: (id: string) => void;
  onProfile: () => void;
  onCurator: (id: string) => void;
};
const initialCamera = { x: 0, y: 0, zoom: 1 };
function labelLines(name: string) {
  if (name.length <= 20) return [name];
  const words = name.split(" ");
  if (words.length === 1) return [`${name.slice(0, 16)}…`];
  let first = words.shift()!;
  while (words.length > 1 && first.length + words[0].length < 19)
    first += ` ${words.shift()}`;
  const second = words.join(" ");
  return [
    first.length > 20 ? `${first.slice(0, 17)}…` : first,
    second.length > 23 ? `${second.slice(0, 20)}…` : second,
  ];
}
export default function CommunityNetwork({
  curator,
  snapshot,
  groups,
  days,
  scope,
  annotations,
  editor,
  citations,
  selectedSourceKey,
  blocked,
  onSource,
  onSpace,
  onProfile,
  onCurator,
}: Props) {
  const root = useRef<HTMLDivElement>(null),
    stage = useRef<SVGSVGElement>(null);
  const nodeRefs = useRef(new Map<string, SVGGElement>()),
    edgeRefs = useRef(new Map<string, SVGPathElement>()),
    flowRefs = useRef(new Map<string, SVGPathElement>());
  const elapsed = useRef(0);
  const [anchorId, setAnchorId] = useState(curator.id),
    [selected, setSelected] = useState<string | null>(null);
  const [grouping, setGrouping] = useState<NetworkGrouping>("spaces"),
    [relation, setRelation] = useState<Relation>("all");
  const [allLinks, setAllLinks] = useState(false),
    [colorBy, setColorBy] = useState("type");
  const [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [groupPage, setGroupPage] = useState(0);
  const [labels, setLabels] = useState(true),
    [paused, setPaused] = useState(false),
    [expanded, setExpanded] = useState(false);
  const [reduced, setReduced] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [visible, setVisible] = useState(!document.hidden),
    [onScreen, setOnScreen] = useState(true);
  const [size, setSize] = useState({ width: 1000, height: 420 }),
    [camera, setCamera] = useState(initialCamera);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    camera: typeof camera;
    moved: boolean;
  } | null>(null);
  const [showSources, setShowSources] = useState(false),
    [sourcePage, setSourcePage] = useState(0);
  const sourcesRef = useRef<HTMLDivElement>(null),
    sourceTrigger = useRef<HTMLButtonElement>(null);
  const compact = size.width < 640;
  const index = useMemo(
    () =>
      networkIndex(
        snapshot,
        snapshot.activities.filter(
          (e) =>
            !days || Date.parse(e.occurredAt) >= Date.now() - days * 86400000,
        ),
      ),
    [snapshot, days],
  );
  const scene = useMemo(
    () =>
      buildNetwork({
        snapshot,
        index,
        anchorId,
        grouping,
        scope,
        relation: grouping === "spaces" ? relation : "all",
        query,
        page,
        groupPage,
        compact,
        annotations,
      }),
    [
      snapshot,
      index,
      anchorId,
      grouping,
      scope,
      relation,
      query,
      page,
      groupPage,
      compact,
      annotations,
    ],
  );
  const nodes = useMemo(
    () =>
      layoutNetwork(scene.nodes, size.width, size.height, compact, anchorId),
    [scene.nodes, size, compact, anchorId],
  );
  const links = useMemo(
    () =>
      allLinks
        ? scene.links
        : focusedNetworkLinks(scene.links, anchorId, selected),
    [allLinks, scene.links, anchorId, selected],
  );
  useEffect(() => {
    if (!editor) {
      if (grouping === "teams") setGrouping("spaces");
      if (["status", "team"].includes(colorBy)) setColorBy("type");
    }
  }, [editor, grouping, colorBy]);
  const selectedNode = nodes.find((n) => n.key === selected);
  const adjacent = useMemo(() => {
    const keys = new Set(selected ? [selected] : []);
    for (const edge of links)
      if (edge.from === selected || edge.to === selected) {
        keys.add(edge.from);
        keys.add(edge.to);
      }
    return keys;
  }, [links, selected]);
  const sources = useMemo(
    () =>
      [
        ...new Map(
          groups
            .filter(
              (g) =>
                !selectedNode ||
                !["space", "dataset"].includes(selectedNode.kind) ||
                g.id === selectedNode.id,
            )
            .flatMap((g) => g.events)
            .map((e) => [citationKey(e), e]),
        ).values(),
      ].sort(
        (a, b) =>
          b.occurredAt.localeCompare(a.occurredAt) ||
          citationKey(a).localeCompare(citationKey(b)),
      ),
    [groups, selectedNode],
  );
  const sourcePages = Math.max(1, Math.ceil(sources.length / 6)),
    actualSourcePage = Math.min(sourcePage, sourcePages - 1);
  const attached = new Set(citations.map((c) => citationKey(c.event)));
  const motion = reduced
    ? "reduced"
    : paused || blocked || !visible || !onScreen || showSources
      ? "paused"
      : "playing";

  useLayoutEffect(() => {
    const canvas = root.current?.closest(".canvas-area");
    if (canvas) canvas.scrollTop = 0;
  }, [curator.id]);
  useEffect(() => {
    setAnchorId(curator.id);
    setSelected(null);
    setPage(0);
    setGroupPage(0);
    setQuery("");
    setCamera(initialCamera);
    setShowSources(false);
  }, [curator.id]);
  useEffect(() => {
    setPage(0);
    setGroupPage(0);
    setCamera(initialCamera);
    setShowSources(false);
  }, [grouping, scope, relation, query, compact]);
  useEffect(() => {
    if (selected && !scene.nodes.some((n) => n.key === selected))
      setSelected(null);
  }, [selected, scene.nodes]);
  useEffect(() => {
    setSourcePage(0);
  }, [curator.id, selected, days, scope]);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const resize = new ResizeObserver(([entry]) =>
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    resize.observe(el);
    const intersection = new IntersectionObserver(([entry]) =>
      setOnScreen(entry.isIntersecting),
    );
    intersection.observe(el);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const preference = () => setReduced(media.matches),
      visibility = () => setVisible(!document.hidden);
    media.addEventListener("change", preference);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      resize.disconnect();
      intersection.disconnect();
      media.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const c = cameraRef.current;
      const z = Math.max(
          0.45,
          Math.min(3, c.zoom * Math.exp(-e.deltaY * 0.0015)),
        ),
        ratio = z / c.zoom;
      const x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      setCamera({
        x: x - (x - c.x) * ratio,
        y: y - (y - c.y) * ratio,
        zoom: z,
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  // Move only the SVG attributes at 30fps. The graph geometry and camera remain stable on selection.
  useEffect(() => {
    let frame = 0,
      previous = 0;
    const draw = (time: number) => {
      const positions = new Map(
        nodes.map((node, i) => [
          node.key,
          {
            x: node.x + (reduced ? 0 : Math.sin(time / 4200 + i * 1.71) * 3),
            y: node.y + (reduced ? 0 : Math.cos(time / 5100 + i * 2.13) * 3),
          },
        ]),
      );
      for (const node of nodes) {
        const p = positions.get(node.key)!;
        nodeRefs.current
          .get(node.key)
          ?.setAttribute("transform", `translate(${p.x} ${p.y})`);
      }
      links.forEach((edge, i) => {
        const path = edgePath(
          positions.get(edge.from)!,
          positions.get(edge.to)!,
          i,
        );
        edgeRefs.current.get(edge.key)?.setAttribute("d", path);
        flowRefs.current.get(edge.key)?.setAttribute("d", path);
      });
    };
    draw(elapsed.current);
    if (motion !== "playing") return;
    const tick = (now: number) => {
      if (!previous) previous = now;
      if (now - previous >= 32) {
        elapsed.current += Math.min(80, now - previous);
        previous = now;
        draw(elapsed.current);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [nodes, links, motion, reduced, selected]);
  useEffect(() => {
    if (showSources) {
      sourcesRef.current?.scrollIntoView({
        block: "start",
        behavior: reduced ? "instant" : "smooth",
      });
      sourcesRef.current?.focus({ preventScroll: true });
    }
  }, [showSources, reduced]);
  function activate(node: NetworkNode) {
    setSelected((s) => (s === node.key ? null : node.key));
    setShowSources(false);
  }
  function zoomBy(factor: number) {
    setCamera((c) => {
      const z = Math.max(0.45, Math.min(3, c.zoom * factor)),
        ratio = z / c.zoom;
      return {
        x: size.width / 2 - (size.width / 2 - c.x) * ratio,
        y: size.height / 2 - (size.height / 2 - c.y) * ratio,
        zoom: z,
      };
    });
  }
  const selectedLinks = scene.links.filter(
    (e) => e.from === selected || e.to === selected,
  );
  const inspected =
    selectedNode ?? nodes.find((n) => n.key === `curator:${anchorId}`);
  const inspectedLinks = scene.links.filter(
    (e) => e.from === inspected?.key || e.to === inspected?.key,
  );
  const related = inspectedLinks.map((edge) => ({
    edge,
    node: nodes.find(
      (n) => n.key === (edge.from === inspected?.key ? edge.to : edge.from),
    )!,
  }));
  const ContextIcon =
    grouping === "spaces"
      ? Layers
      : grouping === "skills"
        ? Sparkles
        : grouping === "topics"
          ? Hash
          : Users;
  const annotationById = new Map(annotations.map((a) => [a.curatorId, a]));
  const color = (node: NetworkNode) => {
    if (node.kind === "topic") return TOPICS[node.id];
    if (node.kind === "team")
      return INTERNAL_ROLES[node.id as keyof typeof INTERNAL_ROLES]?.color;
    if (!node.curator) return undefined;
    if (colorBy === "topic")
      return TOPICS[node.curator.profileContext?.topic ?? ""] ?? "#c0c6c5";
    const a = annotationById.get(node.id);
    if (editor && colorBy === "status") return STATUS[a?.status ?? "new"].color;
    if (editor && colorBy === "team")
      return a?.internalRole ? INTERNAL_ROLES[a.internalRole].color : "#c0c6c5";
    return undefined;
  };
  return (
    <div
      ref={root}
      className="community-network"
      data-grouping={grouping}
      data-motion={motion}
      data-expanded={expanded}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (showSources) {
            setShowSources(false);
            sourceTrigger.current?.focus();
          } else if (selected) setSelected(null);
          else setExpanded(false);
          e.stopPropagation();
        }
      }}
    >
      <div className="network-toolbar">
        <div className="network-grouping" aria-label="Graph connections">
          <button
            aria-pressed={grouping === "spaces"}
            onClick={() => setGrouping("spaces")}
          >
            Spaces
          </button>
          <button
            aria-pressed={grouping === "skills"}
            onClick={() => setGrouping("skills")}
          >
            Skills
          </button>
          <button
            aria-pressed={grouping === "topics"}
            onClick={() => setGrouping("topics")}
          >
            Topics
          </button>
          {editor && (
            <button
              aria-pressed={grouping === "teams"}
              onClick={() => setGrouping("teams")}
            >
              Teams
            </button>
          )}
        </div>
        <div className="network-filters">
          <select
            aria-label="Colour curator nodes by"
            value={colorBy}
            onChange={(e) => setColorBy(e.target.value)}
          >
            <option value="type">Type colours</option>
            <option value="topic">Topic colours</option>
            {editor && (
              <>
                <option value="status">Status colours</option>
                <option value="team">Team colours</option>
              </>
            )}
          </select>
          {grouping === "spaces" && (
            <select
              aria-label="Connection type"
              value={relation}
              onChange={(e) => setRelation(e.target.value as Relation)}
            >
              <option value="all">All connections</option>
              <option value="member">Members</option>
              <option value="editor">Editors</option>
              <option value="contributed">Contributors</option>
            </select>
          )}
          <label className="network-search">
            <Search size={12} />
            <input
              aria-label="Find a curator in the graph"
              placeholder="Find curator…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                aria-label="Clear graph search"
                onClick={() => setQuery("")}
              >
                <X size={12} />
              </button>
            )}
          </label>
        </div>
      </div>
      <div className="network-heading">
        <div>
          <span className="product-eyebrow">RELATIONSHIP MAP</span>
          <h3>{curator.name}'s connections</h3>
        </div>
        <span>
          {days
            ? `Contributions · last ${days} days`
            : "Contributions · all history"}
          <small>Memberships and profile details use the latest snapshot</small>
        </span>
      </div>
      <div className="network-explorer">
        <div className="network-map">
          <svg
            ref={stage}
            className="network-stage"
            aria-label="Curator community graph"
            tabIndex={0}
            data-zoom={camera.zoom.toFixed(2)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (["+", "=", "-", "0"].includes(e.key)) {
                e.preventDefault();
                if (e.key === "0") setCamera(initialCamera);
                else zoomBy(e.key === "-" ? 1 / 1.2 : 1.2);
              }
            }}
            onPointerDown={(e) => {
              if (
                (e.target as Element).closest(".network-node") ||
                e.button !== 0
              )
                return;
              e.currentTarget.focus();
              drag.current = {
                id: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                camera,
                moved: false,
              };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              const dx = e.clientX - d.x,
                dy = e.clientY - d.y;
              d.moved ||= Math.abs(dx) + Math.abs(dy) > 4;
              if (d.moved)
                setCamera({
                  ...d.camera,
                  x: d.camera.x + dx,
                  y: d.camera.y + dy,
                });
            }}
            onPointerUp={(e) => {
              if (drag.current?.id !== e.pointerId) return;
              if (!drag.current.moved) {
                setSelected(null);
                setShowSources(false);
              }
              drag.current = null;
              e.currentTarget.releasePointerCapture(e.pointerId);
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          >
            <title>
              Curators connected to{" "}
              {
                {
                  spaces: "their spaces",
                  skills: "profile skills",
                  topics: "imported topics",
                  teams: "reviewer-assigned teams",
                }[grouping]
              }
              . Select a person or a context to read its connections. Drag to
              pan; scroll to zoom.
            </title>
            <g
              className="network-camera"
              transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}
            >
              <g className="network-orbits" aria-hidden="true">
                <ellipse
                  cx={size.width / 2}
                  cy={size.height / 2 - 12}
                  rx={Math.max(30, size.width / 2 - (compact ? 60 : 80))}
                  ry={Math.max(25, size.height / 2 - 70)}
                />
                {!compact && (
                  <ellipse
                    cx={size.width / 2}
                    cy={size.height / 2 - 12}
                    rx={Math.max(30, size.width / 2 - 80) * 0.59}
                    ry={Math.max(25, size.height / 2 - 70) * 0.56}
                  />
                )}
              </g>
              <g aria-hidden="true">
                {links.map((edge, i) => {
                  const focused = selected
                    ? selected === edge.from || selected === edge.to
                    : edge.from === `curator:${anchorId}`;
                  const a = nodes.find((n) => n.key === edge.from)!,
                    b = nodes.find((n) => n.key === edge.to)!;
                  return (
                    <g
                      key={edge.key}
                      className={`network-link ${focused ? "is-connected" : ""} ${selected && !focused ? "is-dimmed" : ""}`}
                      data-relation={edge.relation}
                    >
                      <path
                        ref={(el) => {
                          if (el) edgeRefs.current.set(edge.key, el);
                          else edgeRefs.current.delete(edge.key);
                        }}
                        d={edgePath(a, b, i)}
                      />
                      {focused && (
                        <path
                          className="network-link-flow"
                          ref={(el) => {
                            if (el) flowRefs.current.set(edge.key, el);
                            else flowRefs.current.delete(edge.key);
                          }}
                          d={edgePath(a, b, i)}
                        />
                      )}
                      <title>
                        {a.name} → {b.name}: {edge.relation}
                      </title>
                    </g>
                  );
                })}
              </g>
              {nodes.map((node) => {
                const lines = labelLines(node.name),
                  connected = !selected || adjacent.has(node.key),
                  active = selected === node.key;
                return (
                  <g
                    key={node.key}
                    ref={(el) => {
                      if (el) nodeRefs.current.set(node.key, el);
                      else nodeRefs.current.delete(node.key);
                    }}
                    transform={`translate(${node.x} ${node.y})`}
                    className={`network-node is-${node.kind} ${connected ? "" : "is-dimmed"} ${active ? "is-selected" : ""} ${node.id === curator.id ? "is-current" : ""}`}
                    style={
                      color(node)
                        ? ({ "--node-color": color(node) } as CSSProperties)
                        : undefined
                    }
                    role="button"
                    tabIndex={0}
                    aria-label={`Select ${node.kind === "dataset" ? "space" : node.kind}: ${node.name}`}
                    aria-pressed={active}
                    data-node-key={node.key}
                    onClick={() => activate(node)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        activate(node);
                      }
                    }}
                  >
                    <title>
                      {node.name} · {node.detail}
                      {active
                        ? ` · ${selectedLinks.length} visible connections`
                        : ""}
                    </title>
                    <circle
                      className="network-node-hit"
                      r={Math.max(26, node.radius + 8)}
                    />
                    <circle className="network-node-dot" r={node.radius} />
                    <circle className="network-node-ring" r={node.radius + 5} />
                    {node.curator ? (
                      <foreignObject
                        x={-node.radius + 2}
                        y={-node.radius + 2}
                        width={(node.radius - 2) * 2}
                        height={(node.radius - 2) * 2}
                        className="network-avatar"
                        aria-hidden="true"
                      >
                        <Avatar curator={node.curator} />
                      </foreignObject>
                    ) : (
                      <ContextIcon
                        x={-8}
                        y={-8}
                        width={16}
                        height={16}
                        className="network-context-icon"
                        aria-hidden="true"
                      />
                    )}
                    {node.id === anchorId && (
                      <text
                        className="network-anchor-label"
                        textAnchor="middle"
                        y={-node.radius - 13}
                        aria-hidden="true"
                      >
                        CURRENT CURATOR
                      </text>
                    )}
                    {labels && (
                      <text
                        textAnchor="middle"
                        className="network-label"
                        aria-hidden="true"
                      >
                        {lines.map((line, i) => (
                          <tspan key={i} x="0" y={node.radius + 19 + i * 15}>
                            {line}
                          </tspan>
                        ))}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
          {!scene.people.length && (
            <div className="network-empty">
              <Search size={20} />
              <strong>
                {scope === "unattributed"
                  ? "These sources have no recorded space"
                  : "No curators match this view"}
              </strong>
              <p>
                {scope === "unattributed"
                  ? "Open sources below to read the available records."
                  : "Try another name or connection filter."}
              </p>
              {query && (
                <button onClick={() => setQuery("")}>Clear search</button>
              )}
            </div>
          )}
          <div className="network-legend" aria-label="Node types">
            <span>
              <i className="pink" />
              {colorBy === "type" ? "Curator" : `Curator · ${colorBy} colour`}
            </span>
            {grouping === "spaces" ? (
              <>
                <span>
                  <i className="blue" />
                  Space
                </span>
                <span>
                  <i className="green" />
                  Dataset
                </span>
              </>
            ) : (
              <span>
                <i className="green" />
                {grouping === "skills"
                  ? "Skill"
                  : grouping === "topics"
                    ? "Topic"
                    : "Team"}
              </span>
            )}
          </div>
          <div className="network-tools">
            <button
              aria-label={
                paused ? "Resume graph animation" : "Pause graph animation"
              }
              title={
                reduced
                  ? "Motion reduced by your device preference"
                  : paused
                    ? "Resume animation"
                    : "Pause animation"
              }
              disabled={reduced}
              onClick={() => setPaused((p) => !p)}
            >
              {paused || reduced ? <Play size={13} /> : <Pause size={13} />}
            </button>
            <button
              aria-label={labels ? "Hide graph labels" : "Show graph labels"}
              aria-pressed={labels}
              title="Toggle labels"
              onClick={() => setLabels((l) => !l)}
            >
              <Tag size={13} />
            </button>
            <span />
            <IconButton label="Zoom in" onClick={() => zoomBy(1.2)}>
              <Plus size={14} />
            </IconButton>
            <IconButton label="Zoom out" onClick={() => zoomBy(1 / 1.2)}>
              <Minus size={14} />
            </IconButton>
            <IconButton
              label="Fit graph"
              onClick={() => setCamera(initialCamera)}
            >
              <Scan size={14} />
            </IconButton>
            <IconButton
              label={expanded ? "Exit expanded graph" : "Expand graph"}
              onClick={() => setExpanded((e) => !e)}
            >
              {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </IconButton>
          </div>
        </div>
        <aside className="network-inspector" aria-label="Connection details">
          <div className="network-inspector-top">
            <span className="product-eyebrow">
              {selected ? "SELECTED CONNECTION" : "START WITH A CONNECTION"}
            </span>
            {selected && (
              <IconButton
                label="Clear graph selection"
                onClick={() => setSelected(null)}
              >
                <X size={14} />
              </IconButton>
            )}
          </div>
          <div className="network-inspected" aria-live="polite">
            {inspected?.curator ? (
              <Avatar curator={inspected.curator} />
            ) : (
              <span className="network-context-avatar">
                <ContextIcon size={23} />
              </span>
            )}
            <div>
              <h4>{inspected?.name ?? "Find a connection"}</h4>
              <span>
                {inspected?.detail ?? "Search or change the connection filter"}
              </span>
            </div>
          </div>
          <p className="network-explanation">{groupingDescription[grouping]}</p>
          <div className="network-related-heading">
            <strong>
              {inspected?.kind === "curator"
                ? `Connected ${grouping}`
                : "Connected curators"}
            </strong>
            <span>{related.length} on this map</span>
          </div>
          <div className="network-related-list">
            {related.map(({ node, edge }) => (
              <button
                key={edge.key}
                onClick={() => activate(node)}
                className="network-related"
              >
                {node.curator ? (
                  <Avatar curator={node.curator} />
                ) : (
                  <span className={`network-related-symbol is-${node.kind}`}>
                    <ContextIcon size={14} />
                  </span>
                )}
                <span>
                  <strong>{node.name}</strong>
                  <small>{relationshipLabel(edge.relation)}</small>
                </span>
                <ChevronRight size={14} />
              </button>
            ))}
            {!related.length && (
              <p className="network-no-relations">
                No {grouping} connections for this selection on the current map.
                Use the page controls to explore more, or change the filters.
              </p>
            )}
          </div>
          <div className="network-inspector-actions">
            {inspected?.kind === "curator" && (
              <button
                className="network-profile"
                aria-label="Open curator profile"
                onClick={() =>
                  inspected.id === curator.id
                    ? onProfile()
                    : onCurator(inspected.id)
                }
              >
                Open profile <ArrowUpRight size={14} />
              </button>
            )}
            {inspected && ["space", "dataset"].includes(inspected.kind) && (
              <button
                className="network-profile"
                onClick={() => onSpace(inspected.id)}
              >
                Open space activity <ArrowUpRight size={14} />
              </button>
            )}
            <button
              className="network-open-sources"
              ref={sourceTrigger}
              aria-label="View curator sources"
              aria-controls="network-contributions"
              onClick={() => {
                setShowSources(true);
                sourcesRef.current?.scrollIntoView({
                  block: "start",
                  behavior: reduced ? "instant" : "smooth",
                });
                sourcesRef.current?.focus({ preventScroll: true });
              }}
            >
              <FileText size={14} />
              <span>Contributions</span>
              <b>{sources.length.toLocaleString()}</b>
            </button>
          </div>
        </aside>
      </div>
      <div className="network-pagination">
        <div>
          <span>
            {scene.people.length} of {scene.total.toLocaleString()} curators
          </span>
          <button
            aria-label="Previous curators in graph"
            disabled={scene.currentPage === 0}
            onClick={() => {
              setPage(scene.currentPage - 1);
              setCamera(initialCamera);
            }}
          >
            <ChevronLeft size={12} />
          </button>
          <button
            aria-label="Next curators in graph"
            disabled={scene.currentPage + 1 >= scene.pageCount}
            onClick={() => {
              setPage(scene.currentPage + 1);
              setCamera(initialCamera);
            }}
          >
            <ChevronRight size={12} />
          </button>
        </div>
        <span className="network-window">
          <button
            aria-label={
              allLinks
                ? "Show focused connections"
                : "Show all visible connections"
            }
            onClick={() => setAllLinks((v) => !v)}
            title="Focus shows the current curator's links and one recorded shared connection per peer. All shows every link between the displayed nodes."
          >
            {allLinks ? "Simplify map" : `Show all ${scene.links.length} links`}
          </button>
        </span>
        <div>
          <span>
            {scene.nodes.length - scene.people.length} of {scene.groupTotal}{" "}
            {grouping}
          </span>
          <button
            aria-label="Previous connection groups"
            disabled={scene.currentGroupPage === 0}
            onClick={() => setGroupPage(scene.currentGroupPage - 1)}
          >
            <ChevronLeft size={12} />
          </button>
          <button
            aria-label="Next connection groups"
            disabled={scene.currentGroupPage + 1 >= scene.groupPages}
            onClick={() => setGroupPage(scene.currentGroupPage + 1)}
          >
            <ChevronRight size={12} />
          </button>
        </div>
      </div>
      <p className="network-meaning">
        {grouping === "spaces"
          ? "A shared space shows common context. The contribution records below show what this curator actually did."
          : grouping === "skills"
            ? "These are profile skills, not verified skill ratings."
            : grouping === "topics"
              ? "Topics reflect the original Atlas categorization."
              : "Team assignments are visible to editors only."}
      </p>
      <div
        id="network-contributions"
        className="network-sources"
        ref={sourcesRef}
        role="region"
        aria-label="Curator graph sources"
        tabIndex={-1}
      >
        <div className="network-sources-heading">
          <div>
            <span>CONTRIBUTION RECORDS</span>
            <h3>Latest contributions</h3>
            <p>
              {curator.name} · {sources.length.toLocaleString()} observed
              actions
              {selectedNode && ["space", "dataset"].includes(selectedNode.kind)
                ? ` · ${selectedNode.name}`
                : " · current scope"}
            </p>
          </div>
          <IconButton
            label="Close graph sources"
            onClick={() => {
              setShowSources(false);
              sourceTrigger.current?.scrollIntoView({
                block: "center",
                behavior: reduced ? "instant" : "smooth",
              });
              sourceTrigger.current?.focus({ preventScroll: true });
            }}
          >
            <ChevronLeft size={14} />
          </IconButton>
        </div>
        {selectedNode?.kind === "curator" && selectedNode.id !== curator.id && (
          <p className="network-source-owner">
            You are inspecting {selectedNode.name}'s connections. These records
            belong to {curator.name}; open the selected profile to see their
            activity.
          </p>
        )}
        <div className="network-source-list">
          {sources
            .slice(actualSourcePage * 6, (actualSourcePage + 1) * 6)
            .map((event) => (
              <button
                key={citationKey(event)}
                className={`network-source ${selectedSourceKey === citationKey(event) ? "is-active" : ""}`}
                onClick={() => {
                  onSource(event);
                  setShowSources(false);
                }}
              >
                <span>
                  <small>
                    {activityLabel[event.kind]} ·{" "}
                    {event.occurredAt
                      ? date(event.occurredAt)
                      : "Date unavailable"}
                  </small>
                  <strong>{event.title || activityLabel[event.kind]}</strong>
                </span>
                {attached.has(citationKey(event)) ? (
                  <Check size={13} aria-label="Attached to review" />
                ) : (
                  <ArrowUpRight size={13} />
                )}
              </button>
            ))}
          {!sources.length && (
            <p className="network-source-empty">
              No activity was returned for this curator in the selected scope
              and period.
            </p>
          )}
        </div>
        <div className="network-source-pages">
          <span>
            {sources.length ? actualSourcePage * 6 + 1 : 0}–
            {Math.min((actualSourcePage + 1) * 6, sources.length)} of{" "}
            {sources.length.toLocaleString()} · Page {actualSourcePage + 1} /{" "}
            {sourcePages}
          </span>
          <button
            aria-label="Previous graph sources"
            disabled={!actualSourcePage}
            onClick={() => setSourcePage(actualSourcePage - 1)}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            aria-label="Next graph sources"
            disabled={actualSourcePage + 1 >= sourcePages}
            onClick={() => setSourcePage(actualSourcePage + 1)}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
