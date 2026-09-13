import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowDown,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers3,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  SkipForward,
  Waves,
  X,
} from "lucide-react";
import type {
  Activity,
  Curator,
  ReviewCitation,
  Snapshot,
} from "../shared/model";
import { activityLabel, citationKey, type TraceGroup } from "../shared/trace";
import { Avatar, IconButton } from "./DataViews";
import {
  bandPaths,
  buildLandscape,
  historyRange,
  lastRecordedBucket,
  utcDate,
  uniqueEvents,
  weekAround,
  type Grouping,
  type TimeRange,
} from "./landscape/model";

type Props = {
  curator: Curator;
  snapshot: Snapshot;
  groups: TraceGroup[];
  days: number;
  scope: string;
  citations: ReviewCitation[];
  selectedSourceKey?: string;
  blocked: boolean;
  onSource: (event: Activity) => void;
  onSpace: (id: string) => void;
  onProfile: () => void;
  onSearch: () => void;
};

export default function ContributionLandscape(props: Props) {
  // Changing curator or scope starts an independent exploration of that record.
  return (
    <Landscape
      key={`${props.curator.id}:${props.scope}:${props.days}`}
      {...props}
    />
  );
}
function Landscape({
  curator,
  snapshot,
  groups,
  days,
  citations,
  selectedSourceKey,
  blocked,
  onSource,
  onSpace,
  onProfile,
  onSearch,
}: Props) {
  const root = useRef<HTMLDivElement>(null),
    lanes = useRef<HTMLDivElement>(null),
    evidence = useRef<HTMLDivElement>(null),
    sourceTrigger = useRef<HTMLButtonElement>(null);
  const uid = useId().replaceAll(":", "");
  const [expanded, setExpanded] = useState(false),
    [rowPage, setRowPage] = useState(0),
    [rowCapacity, setRowCapacity] = useState(4);
  const [grouping, setGrouping] = useState<Grouping>("space");
  const [zoom, setZoom] = useState<TimeRange | null>(null);
  const [cursor, setCursor] = useState<number | null>(null),
    [hover, setHover] = useState<{ index: number; row: string } | null>(null);
  const [selectedRow, setSelectedRow] = useState<string | null>(null),
    [showQuiet, setShowQuiet] = useState(false);
  const [showSources, setShowSources] = useState(false),
    [sourcePage, setSourcePage] = useState(0),
    [undated, setUndated] = useState(false);
  const [playing, setPlaying] = useState(false),
    [reduced, setReduced] = useState(false),
    [visible, setVisible] = useState(!document.hidden),
    [onScreen, setOnScreen] = useState(true);
  const allEvents = useMemo(
    () => uniqueEvents(groups.flatMap((g) => g.events)),
    [groups],
  );
  const fullRange = useMemo(
    () => historyRange(allEvents, days),
    [allEvents, days],
  );
  const range = zoom ?? fullRange;
  const model = useMemo(
    () => buildLandscape(groups, snapshot, range, grouping),
    [groups, snapshot, range, grouping],
  );
  const current = Math.min(
    cursor ?? model.latestIndex,
    model.buckets.length - 1,
  );
  const pointed = hover?.index ?? current;
  const bucket = model.buckets[current];
  const selected = model.rows.find((row) => row.id === selectedRow);
  const rows = model.rows.filter(
    (row) => showQuiet || row.peak || !model.plottedCount,
  );
  const quietCount = model.rows.filter((row) => !row.peak).length;
  const rowPages = Math.max(1, Math.ceil(rows.length / rowCapacity));
  const currentRowPage = Math.min(rowPage, rowPages - 1);
  const visibleRows = rows.slice(
    currentRowPage * rowCapacity,
    (currentRowPage + 1) * rowCapacity,
  );
  const filteredSources = undated
    ? model.unplaced
    : selected
      ? selected.buckets[current]
      : model.totals[current];
  const pageCount = Math.max(1, Math.ceil(filteredSources.length / 12));
  const safePage = Math.min(sourcePage, pageCount - 1);
  const pins = useMemo(
    () => new Map(citations.map((pin) => [citationKey(pin.event), pin.number])),
    [citations],
  );
  const liveMotion = playing && !blocked && !reduced && visible && onScreen;
  const ticks = [
    ...new Set([
      0,
      Math.round((model.buckets.length - 1) / 4),
      Math.round((model.buckets.length - 1) / 2),
      Math.round(((model.buckets.length - 1) * 3) / 4),
      model.buckets.length - 1,
    ]),
  ];
  const captured = snapshot.fetchedAt ? Date.parse(snapshot.fetchedAt) : NaN;
  const staleStart = Math.max(
    0,
    Math.min(100, ((captured - range.start) / (range.end - range.start)) * 100),
  );
  const at = (index: number) => ((index + 0.5) / model.buckets.length) * 100;
  const dateLabel = (index: number, full = false) => {
    const b = model.buckets[index];
    return model.stepDays === 1
      ? utcDate(b.start, full)
      : `${utcDate(b.start)}–${utcDate(b.end - 1, full)}`;
  };
  const rowCaption = selected?.name ?? "All contributions";
  useEffect(() => {
    const observer = new ResizeObserver((entries) =>
      setRowCapacity(
        Math.max(
          1,
          Math.min(8, Math.floor(entries[0].contentRect.height / 58)),
        ),
      ),
    );
    if (lanes.current) observer.observe(lanes.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motion = () => setReduced(media.matches),
      visibility = () => setVisible(!document.hidden);
    const observer = new IntersectionObserver((entries) =>
      setOnScreen(entries[0]?.isIntersecting ?? true),
    );
    if (root.current) observer.observe(root.current);
    motion();
    media.addEventListener("change", motion);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      media.removeEventListener("change", motion);
      document.removeEventListener("visibilitychange", visibility);
      observer.disconnect();
    };
  }, []);
  useEffect(() => {
    if (blocked || reduced || !visible || !onScreen) setPlaying(false);
  }, [blocked, reduced, visible, onScreen]);
  useEffect(() => {
    if (!liveMotion) return;
    const timer = window.setInterval(
      () =>
        setCursor((before) => {
          const next = (before ?? 0) + 1;
          if (next >= model.latestIndex) {
            setPlaying(false);
            return model.latestIndex;
          }
          return next;
        }),
      Math.max(250, Math.min(900, 18000 / model.buckets.length)),
    );
    return () => clearInterval(timer);
  }, [liveMotion, model.latestIndex, model.buckets.length]);
  useEffect(() => {
    if (showSources) evidence.current?.focus();
  }, [showSources]);
  const seek = (index: number) => {
    setCursor(Math.max(0, Math.min(model.buckets.length - 1, index)));
    setPlaying(false);
    setHover(null);
    setSourcePage(0);
    setUndated(false);
  };
  const openMoment = (index: number, row: string | null = null) => {
    seek(index);
    setSelectedRow(row);
    setShowSources(true);
  };
  const closeMoment = () => {
    setShowSources(false);
    sourceTrigger.current?.focus();
  };
  const group = (value: Grouping) => {
    setGrouping(value);
    setRowPage(0);
    setSelectedRow(null);
    setHover(null);
    setShowSources(false);
    setPlaying(false);
    setSourcePage(0);
  };
  const focusWeek = () => {
    if (zoom) {
      setZoom(null);
      setCursor(null);
    } else {
      const next = weekAround(bucket.start, fullRange);
      setZoom(next);
      setCursor(Math.floor((bucket.start - next.start) / 86400000));
    }
    setPlaying(false);
    setHover(null);
    setRowPage(0);
    setShowSources(false);
    setSourcePage(0);
  };
  return (
    <div
      className="contribution-landscape"
      ref={root}
      data-motion={
        reduced
          ? "reduced"
          : blocked || !visible || !onScreen
            ? "paused"
            : liveMotion
              ? "replaying"
              : "idle"
      }
      data-playhead={current}
      data-grouping={grouping}
      data-zoom={zoom ? "week" : "full"}
      data-expanded={expanded}
      onKeyDown={(e) => {
        if (e.key === "Escape" && expanded && !showSources) {
          e.stopPropagation();
          setExpanded(false);
        }
      }}
    >
      <div className="landscape-heading">
        <div>
          <div className="landscape-eyebrow">
            <span /> THE SHAPE OF CONTRIBUTION
          </div>
          <h3>Follow the work.</h3>
          <p>
            <strong>{model.plottedCount.toLocaleString()}</strong> observed
            actions <span>across</span> <strong>{model.daysWithRecords}</strong>{" "}
            days with records.
          </p>
        </div>
        <div className="landscape-heading-actions">
          <button
            className="landscape-profile"
            aria-label="Open curator profile"
            onClick={onProfile}
          >
            <Avatar curator={curator} />
            <span>{expanded ? curator.name : "Curator profile"}</span>
            <ArrowUpRight size={13} />
          </button>
          <IconButton
            label={
              expanded ? "Exit expanded visualization" : "Expand visualization"
            }
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </IconButton>
        </div>
      </div>
      <div className="landscape-toolbar">
        <div
          className="landscape-grouping"
          role="group"
          aria-label="Group contribution history"
        >
          <button
            aria-pressed={grouping === "space"}
            onClick={() => group("space")}
          >
            <Layers3 size={13} /> Spaces
          </button>
          <button
            aria-pressed={grouping === "kind"}
            onClick={() => group("kind")}
          >
            <SlidersHorizontal size={13} /> Contributions
          </button>
        </div>
        <div className="landscape-range">
          <span>
            {utcDate(range.start)} — {utcDate(range.end - 1)}
          </span>
          <button
            className={zoom ? "is-zoomed" : ""}
            onClick={focusWeek}
            aria-label={
              zoom ? "Show full history window" : "Focus on selected week"
            }
            title={zoom ? "Show full window" : "Focus on selected week"}
          >
            {zoom ? <RotateCcw size={13} /> : <CalendarDays size={13} />}
          </button>
        </div>
      </div>
      <div
        className="landscape-map"
        role="region"
        aria-label="Contribution landscape"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            seek(current + (e.key === "ArrowRight" ? 1 : -1));
          }
          if (e.key === "Home" || e.key === "End") {
            e.preventDefault();
            seek(e.key === "Home" ? 0 : model.buckets.length - 1);
          }
          if (e.key === "Enter") {
            e.preventDefault();
            openMoment(current, selectedRow);
          }
        }}
      >
        <div className="landscape-columns">
          <span>
            {grouping === "space" ? "SPACE / CONTEXT" : "CONTRIBUTION TYPE"}
          </span>
          <span>
            {model.stepDays === 1 ? "DAILY" : `${model.stepDays}-DAY`} ACTIVITY{" "}
            <i>UTC</i>
          </span>
          <span>IN VIEW</span>
        </div>
        <div
          className="landscape-lanes"
          ref={lanes}
          style={{
            gridTemplateRows: `repeat(${Math.max(1, visibleRows.length)}, minmax(0, 1fr))`,
          }}
          onPointerLeave={() => setHover(null)}
        >
          {visibleRows.map((row, i) => {
            const paths = bandPaths(row.buckets.map((b) => b.length)),
              count = row.buckets.reduce((sum, b) => sum + b.length, 0);
            const rowAt = hover?.row === row.id || selectedRow === row.id;
            const p = hover?.row === row.id ? hover.index : current;
            const quiet = !row.peak;
            return (
              <div
                key={`${grouping}:${row.id}:${range.start}:${range.end}`}
                className={`landscape-lane ${rowAt ? "is-focused" : ""} ${quiet ? "is-quiet" : ""}`}
                style={
                  {
                    "--band": row.color,
                    "--order": Math.min(8, i),
                  } as CSSProperties
                }
                data-row-id={row.id}
              >
                <button
                  className="landscape-lane-label"
                  onClick={() =>
                    openMoment(lastRecordedBucket(row.buckets), row.id)
                  }
                  aria-label={`Explore ${row.name} history`}
                >
                  <span className="landscape-space-mark">
                    {grouping === "space" ? (
                      <Layers3 size={14} />
                    ) : (
                      <Waves size={14} />
                    )}
                  </span>
                  <span>
                    <strong title={row.name}>{row.name}</strong>
                    <small>{row.detail}</small>
                  </span>
                </button>
                <button
                  className="landscape-band"
                  aria-label={`${row.name}: ${count} observed actions. Explore dated sources.`}
                  onFocus={() => setHover({ index: current, row: row.id })}
                  onBlur={() => setHover(null)}
                  onPointerMove={(e) => {
                    if (playing) setPlaying(false);
                    const rect = e.currentTarget.getBoundingClientRect();
                    const index = Math.max(
                      0,
                      Math.min(
                        model.buckets.length - 1,
                        Math.floor(
                          ((e.clientX - rect.left) / rect.width) *
                            model.buckets.length,
                        ),
                      ),
                    );
                    setHover((before) =>
                      before?.index === index && before.row === row.id
                        ? before
                        : { index, row: row.id },
                    );
                  }}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const index =
                      e.detail === 0
                        ? current
                        : Math.max(
                            0,
                            Math.min(
                              model.buckets.length - 1,
                              Math.floor(
                                ((e.clientX - rect.left) / rect.width) *
                                  model.buckets.length,
                              ),
                            ),
                          );
                    openMoment(index, row.id);
                  }}
                >
                  <svg
                    viewBox="0 0 1000 72"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient
                        id={`${uid}-${i}`}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor={row.color}
                          stopOpacity="0.15"
                        />
                        <stop
                          offset="48%"
                          stopColor={row.color}
                          stopOpacity="0.52"
                        />
                        <stop
                          offset="100%"
                          stopColor={row.color}
                          stopOpacity="0.08"
                        />
                      </linearGradient>
                    </defs>
                    {ticks.map((t) => (
                      <line
                        key={t}
                        x1={at(t) * 10}
                        x2={at(t) * 10}
                        y1="0"
                        y2="72"
                        className="landscape-grid"
                      />
                    ))}
                    <line
                      x1="0"
                      x2="1000"
                      y1="36"
                      y2="36"
                      className="landscape-baseline"
                    />
                    {!quiet && (
                      <g className="landscape-wave">
                        <path d={paths.area} fill={`url(#${uid}-${i})`} />
                        <path
                          d={paths.ridge}
                          className="landscape-ridge"
                          fill="none"
                          stroke={row.color}
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    )}
                  </svg>
                  {liveMotion && (
                    <span
                      className="landscape-replay-mask"
                      style={{ left: `${at(current)}%` }}
                    />
                  )}
                  {Number.isFinite(captured) && staleStart < 100 && (
                    <span
                      className="landscape-unsynced"
                      style={{ left: `${staleStart}%` }}
                      title="After the last source snapshot"
                    />
                  )}
                  <span
                    className="landscape-cursor"
                    style={{ left: `${at(pointed)}%` }}
                  >
                    <i />
                  </span>
                  {quiet && (
                    <span className="landscape-quiet-label">
                      No observed activity
                    </span>
                  )}
                  {rowAt && (
                    <span
                      className={`landscape-tooltip ${p > model.buckets.length * 0.7 ? "align-end" : p < model.buckets.length * 0.2 ? "align-start" : ""}`}
                      style={{ left: `${at(p)}%` }}
                    >
                      <strong>{dateLabel(p)}</strong>
                      <span>
                        {row.buckets[p].length} observed{" "}
                        {row.buckets[p].length === 1 ? "action" : "actions"}
                      </span>
                    </span>
                  )}
                </button>
                <span className="landscape-row-total">
                  {count.toLocaleString()}
                  <ChevronRight size={12} />
                </span>
              </div>
            );
          })}
          {!rows.length && (
            <div className="landscape-no-history">
              <Waves size={30} />
              <strong>No activity observed in this window</strong>
              <p>
                Try a wider time window or explore the curator’s source profile.
              </p>
              <button onClick={onProfile}>
                Open curator profile <ArrowUpRight size={13} />
              </button>
            </div>
          )}
        </div>
        <div className="landscape-axis">
          <div className="landscape-row-pages">
            <button
              aria-label="Previous history rows"
              disabled={currentRowPage === 0}
              onClick={() => {
                setRowPage(currentRowPage - 1);
                setHover(null);
              }}
            >
              <ChevronLeft size={12} />
            </button>
            <span>
              {rows.length ? currentRowPage * rowCapacity + 1 : 0}–
              {Math.min(rows.length, (currentRowPage + 1) * rowCapacity)} /{" "}
              {rows.length}
            </span>
            <button
              aria-label="Next history rows"
              disabled={currentRowPage >= rowPages - 1}
              onClick={() => {
                setRowPage(currentRowPage + 1);
                setHover(null);
              }}
            >
              <ChevronRight size={12} />
            </button>
          </div>
          <div>
            {ticks.map((t) => (
              <span key={t} style={{ left: `${at(t)}%` }}>
                {utcDate(model.buckets[t].start)}
              </span>
            ))}
          </div>
          <span />
        </div>
      </div>
      <div className="landscape-transport">
        <button
          className={`landscape-replay ${liveMotion ? "is-playing" : ""}`}
          disabled={reduced || !model.plottedCount}
          aria-label={
            liveMotion ? "Pause history replay" : "Replay contribution history"
          }
          title={
            reduced
              ? "Replay is disabled by your reduced-motion preference"
              : "Replay recorded history"
          }
          onClick={() => {
            if (playing) setPlaying(false);
            else {
              setCursor(0);
              setHover(null);
              setShowSources(false);
              setPlaying(true);
            }
          }}
        >
          {liveMotion ? <Pause size={14} /> : <Play size={14} />}
          <span>{liveMotion ? "Pause" : "Replay"}</span>
        </button>
        <div className="landscape-scrubber">
          <input
            type="range"
            aria-label="Explore date"
            min="0"
            max={model.buckets.length - 1}
            value={current}
            aria-valuetext={`${dateLabel(current, true)}. ${model.totals[current].length} observed actions.`}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span style={{ width: `${at(current)}%` }} />
        </div>
        <div className="landscape-date-step">
          <button
            aria-label="Previous date"
            disabled={current === 0}
            onClick={() => seek(current - 1)}
          >
            <ChevronLeft size={13} />
          </button>
          <span>{dateLabel(current)}</span>
          <button
            aria-label="Next date"
            disabled={current === model.buckets.length - 1}
            onClick={() => seek(current + 1)}
          >
            <ChevronRight size={13} />
          </button>
          <button
            aria-label="Jump to latest contribution"
            title="Latest contribution"
            disabled={!model.plottedCount}
            onClick={() => seek(model.latestIndex)}
          >
            <SkipForward size={13} />
          </button>
        </div>
      </div>
      <div className="landscape-moment">
        <div className="landscape-moment-date">
          <span>{zoom ? "IN FOCUS" : "SELECTED MOMENT"}</span>
          <strong>{dateLabel(current, true)}</strong>
        </div>
        <div className="landscape-moment-source">
          <span>
            {rowCaption} <i>·</i> {filteredSources.length} observed{" "}
            {filteredSources.length === 1 ? "action" : "actions"}
          </span>
          {filteredSources[0] ? (
            <button
              onClick={() => onSource(filteredSources[0])}
              title={filteredSources[0].title}
            >
              {filteredSources[0].title || "Untitled source"}
              <ArrowUpRight size={12} />
            </button>
          ) : (
            <small>No indexed records for this interval.</small>
          )}
        </div>
        <button
          ref={sourceTrigger}
          className="landscape-open-sources"
          aria-expanded={showSources}
          onClick={() => {
            setPlaying(false);
            setSourcePage(0);
            setUndated(false);
            setShowSources((v) => !v);
          }}
        >
          Explore sources <ArrowUpRight size={14} />
        </button>
      </div>
      <div className="landscape-footnote">
        <span>
          <i /> Height is relative within each row · History is partial
        </span>
        <div>
          {quietCount > 0 && model.plottedCount > 0 && (
            <button
              className="landscape-all-rows"
              aria-label={
                showQuiet
                  ? "Hide rows without observed activity"
                  : "Show all history rows"
              }
              onClick={() => {
                setShowQuiet((v) => !v);
                setRowPage(0);
              }}
            >
              {showQuiet
                ? "Rows with records"
                : `All ${grouping === "space" ? "spaces" : "types"} (${model.rows.length})`}
              <ArrowDown
                size={10}
                style={{ transform: showQuiet ? "rotate(180deg)" : undefined }}
              />
            </button>
          )}
          {model.unplaced.length > 0 && (
            <button
              onClick={() => {
                setUndated(true);
                setShowSources(true);
                setPlaying(false);
                setSourcePage(0);
              }}
            >
              {model.unplaced.length} undated records
            </button>
          )}
          <IconButton label="Find another curator" onClick={onSearch}>
            <Search size={13} />
          </IconButton>
        </div>
      </div>
      {showSources && (
        <div
          className="landscape-evidence"
          ref={evidence}
          tabIndex={-1}
          role="region"
          aria-label="Sources at selected moment"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              closeMoment();
            }
          }}
        >
          <div className="landscape-evidence-heading">
            <div>
              <span>
                {undated
                  ? "UNDATED SOURCE RECORDS"
                  : dateLabel(current, true).toUpperCase()}
              </span>
              <h4>{undated ? "Dates unavailable" : rowCaption}</h4>
              <p>
                {filteredSources.length} observed{" "}
                {filteredSources.length === 1 ? "action" : "actions"}
              </p>
            </div>
            <IconButton label="Close moment sources" onClick={closeMoment}>
              <X size={16} />
            </IconButton>
          </div>
          <div className="landscape-source-list">
            {filteredSources
              .slice(safePage * 12, (safePage + 1) * 12)
              .map((event) => {
                const key = citationKey(event),
                  number = pins.get(key);
                return (
                  <button
                    key={key}
                    className={`landscape-source ${selectedSourceKey === key ? "is-selected" : ""}`}
                    aria-label={`Read source: ${event.title || "Untitled source"}`}
                    onClick={() => {
                      onSource(event);
                      setShowSources(false);
                    }}
                  >
                    <span className="landscape-source-kind">
                      {number ? <Check size={13} /> : <span />}
                    </span>
                    <span>
                      <small>
                        {activityLabel[event.kind]}
                        {event.version == null ? "" : ` · v${event.version}`}
                        {number ? ` · Attached [${number}]` : ""}
                      </small>
                      <strong>{event.title || "Untitled source record"}</strong>
                    </span>
                    <ArrowUpRight size={13} />
                  </button>
                );
              })}
            {!filteredSources.length && (
              <div className="landscape-evidence-empty">
                No records were observed for this interval. Missing records do
                not establish inactivity.
              </div>
            )}
          </div>
          <div className="landscape-evidence-footer">
            {selected && grouping === "space" ? (
              <button onClick={() => onSpace(selected.id)}>
                View space activity <ArrowUpRight size={12} />
              </button>
            ) : (
              <span>Indexed source records · UTC</span>
            )}
            {pageCount > 1 && (
              <div>
                <button
                  aria-label="Previous moment sources"
                  disabled={safePage === 0}
                  onClick={() => setSourcePage(safePage - 1)}
                >
                  <ChevronLeft size={14} />
                </button>
                <span>
                  {safePage + 1} / {pageCount}
                </span>
                <button
                  aria-label="Next moment sources"
                  disabled={safePage >= pageCount - 1}
                  onClick={() => setSourcePage(safePage + 1)}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
