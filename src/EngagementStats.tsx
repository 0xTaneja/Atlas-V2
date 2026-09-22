import { useState, type KeyboardEvent } from "react";
import { m } from "motion/react";
import { ArrowUpRight, CalendarClock, Info, Users } from "lucide-react";
import {
  changeLabels,
  percentChange,
  type EngagementBucket,
  type EngagementStats as Stats,
  type PersonActivity,
} from "../shared/analytics";
import AnimatedNumber from "./AnimatedNumber";
import { movingStates, stateIcon, type ChangeState } from "./changeStates";
import { bouncy, ease, enter, spring, stagger } from "./motion";

const day = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const percent = (n: number) => `${Math.round(n)}%`;
const windowName = (days: number) => (days === 1 ? "24 hours" : `${days} days`);

export type PeopleRequest = {
  title: string;
  detail: string;
  people: PersonActivity[];
};

/** Contributors, not visitors: Atlas only holds recorded Geo contributions, so "active"
 * means at least one recorded contribution in the window. */
export default function EngagementStats({
  stats,
  rows,
  comparisonDays,
  asOf,
  stale,
  activeState,
  onState,
  onPeople,
}: {
  stats: Stats;
  rows: PersonActivity[];
  comparisonDays: number;
  asOf: number;
  stale: boolean;
  activeState: string;
  onState: (state: ChangeState | "all") => void;
  onPeople: (request: PeopleRequest) => void;
}) {
  const byIds = (ids: string[]) => {
    const wanted = new Set(ids);
    return rows
      .filter((row) => wanted.has(row.curator.id))
      .sort((a, b) => b.all.length - a.all.length);
  };
  const [today, week, month] = stats.tiles;
  const tiles: {
    key: string;
    label: string;
    value: number;
    format?: (n: number) => string;
    compare?: { current: number; previous: number; days: number };
    detail: string;
    request: PeopleRequest;
  }[] = [
    {
      key: "today",
      label: "Active today",
      value: today.people.length,
      compare: {
        current: today.people.length,
        previous: today.previousPeople,
        days: 1,
      },
      detail: `${today.actions.toLocaleString()} contributions in the last 24 hours`,
      request: {
        title: "Active in the last 24 hours",
        detail:
          "People with at least one recorded contribution in the 24 hours ending at the source snapshot.",
        people: byIds(today.people),
      },
    },
    {
      key: "week",
      label: "Active this week",
      value: week.people.length,
      compare: {
        current: week.people.length,
        previous: week.previousPeople,
        days: 7,
      },
      detail: `${week.actions.toLocaleString()} contributions in the last 7 days`,
      request: {
        title: "Active in the last 7 days",
        detail:
          "People with at least one recorded contribution in the 7 days ending at the source snapshot.",
        people: byIds(week.people),
      },
    },
    {
      key: "month",
      label: "Active this month",
      value: month.people.length,
      compare: {
        current: month.people.length,
        previous: month.previousPeople,
        days: 30,
      },
      detail: `${month.actions.toLocaleString()} contributions in the last 30 days`,
      request: {
        title: "Active in the last 30 days",
        detail:
          "People with at least one recorded contribution in the 30 days ending at the source snapshot.",
        people: byIds(month.people),
      },
    },
    {
      key: "share",
      label: "Share of directory",
      value: Math.round((stats.monthShare ?? 0) * 100),
      format: percent,
      detail: `${month.people.length.toLocaleString()} of ${stats.directoryPeople.toLocaleString()} people active in 30 days`,
      request: {
        title: "Active in the last 30 days",
        detail: `${month.people.length.toLocaleString()} of ${stats.directoryPeople.toLocaleString()} people in the selected population contributed in the last 30 days.`,
        people: byIds(month.people),
      },
    },
    {
      key: "new",
      label: "New contributors",
      value: stats.states["first-observed"],
      detail: `First observed in the last ${comparisonDays} days`,
      request: {
        title: "New contributors",
        detail:
          "Their earliest available contribution falls in this window. First observed is not the date someone joined.",
        people: rows.filter((row) => row.change === "first-observed"),
      },
    },
    {
      key: "returned",
      label: "Returned",
      value: stats.states.returned,
      detail: `Back after a quiet ${comparisonDays} days`,
      request: {
        title: "Returned contributors",
        detail: `Contributions resumed after no matching records in the preceding ${comparisonDays} days.`,
        people: rows.filter((row) => row.change === "returned"),
      },
    },
  ];
  const movingTotal = movingStates.reduce((n, s) => n + stats.states[s], 0);
  const [hovered, setHovered] = useState<ChangeState | null>(null);
  return (
    <section className="engagement" aria-labelledby="engagement-title">
      <header className="engagement-heading">
        <div>
          <span className="product-eyebrow">
            <Users size={13} />
            ENGAGEMENT
          </span>
          <h3 id="engagement-title">Who is contributing</h3>
        </div>
        <p>
          <Info size={13} />
          Contributors, not visitors. A person counts once when they have at
          least one recorded contribution in the window ending {day(asOf)}{" "}
          (UTC).
        </p>
      </header>
      {stale && (
        <p className="engagement-stale" role="status">
          <CalendarClock size={14} />
          The saved history is more than two days old, so “today” is the last
          day of saved data, not the current day.
        </p>
      )}
      <div className="engagement-tiles">
        {tiles.map((tile, i) => (
          <m.button
            key={tile.key}
            className="engagement-tile"
            {...enter(i)}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => onPeople(tile.request)}
          >
            <span className="tile-label">
              {tile.label}
              <ArrowUpRight size={14} />
            </span>
            <strong>
              <AnimatedNumber
                value={tile.value}
                format={tile.format}
                delay={stagger(i)}
              />
            </strong>
            {tile.compare && <Delta {...tile.compare} index={i} />}
            <small>{tile.detail}</small>
          </m.button>
        ))}
      </div>
      <div className="engagement-charts">
        <section className="insight-panel">
          <ChartTitle
            eyebrow="DAY BY DAY"
            title="Daily active contributors"
            note={`Last ${stats.daily.length} days`}
          />
          <SeriesChart
            kind="bars"
            buckets={stats.daily}
            name="Daily active contributors"
            describe={(b) => `24 hours to ${day(b.end)}`}
          />
        </section>
        <section className="insight-panel">
          <ChartTitle
            eyebrow="WEEK BY WEEK"
            title="Weekly active contributors"
            note={`Last ${stats.weekly.length} weeks`}
          />
          <SeriesChart
            kind="line"
            buckets={stats.weekly}
            name="Weekly active contributors"
            describe={(b) => `${day(b.start)} – ${day(b.end)}`}
          />
        </section>
      </div>
      <section className="insight-panel moving-panel">
        <ChartTitle
          eyebrow="WHO IS MOVING"
          title={`Change across two ${comparisonDays}-day periods`}
          note={
            movingTotal
              ? `${movingTotal.toLocaleString()} of ${stats.directoryPeople.toLocaleString()} people changed`
              : "No changes between these periods"
          }
        />
        <div className="moving-bar" aria-hidden="true">
          {movingStates
            .filter((s) => stats.states[s])
            .map((s) => (
              <m.span
                key={s}
                data-state={s}
                data-dim={hovered && hovered !== s ? "" : undefined}
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ ...spring, delay: 0.1 }}
                style={{ flexGrow: stats.states[s] }}
              />
            ))}
        </div>
        <ul className="moving-legend">
          {movingStates.map((s) => (
            <li key={s}>
              <m.button
                data-state={s}
                aria-pressed={activeState === s}
                disabled={!stats.states[s]}
                whileTap={{ scale: 0.96 }}
                onPointerEnter={() => setHovered(s)}
                onPointerLeave={() => setHovered(null)}
                onFocus={() => setHovered(s)}
                onBlur={() => setHovered(null)}
                onClick={() => onState(activeState === s ? "all" : s)}
              >
                {stateIcon(s)}
                {changeLabels[s]}
                <b>
                  <AnimatedNumber value={stats.states[s]} />
                </b>
              </m.button>
            </li>
          ))}
        </ul>
        <p className="moving-note">
          Select a group to filter the cards below. Steady people (
          {stats.states.steady.toLocaleString()}) are not shown.
        </p>
      </section>
    </section>
  );
}

function ChartTitle({
  eyebrow,
  title,
  note,
}: {
  eyebrow: string;
  title: string;
  note: string;
}) {
  return (
    <div className="insight-panel-title chart-title">
      <span className="product-eyebrow">{eyebrow}</span>
      <h3>{title}</h3>
      <small>{note}</small>
    </div>
  );
}

function Delta({
  current,
  previous,
  days,
  index,
}: {
  current: number;
  previous: number;
  days: number;
  index: number;
}) {
  const change = percentChange(current, previous);
  const state: ChangeState =
    current === previous
      ? "steady"
      : current > previous
        ? "increased"
        : "decreased";
  const text =
    change === null
      ? current
        ? "No earlier activity"
        : "No activity"
      : current === previous
        ? "Same as before"
        : `${change > 0 ? "+" : "−"}${Math.abs(Math.round(change))}%`;
  return (
    <m.span
      className="tile-delta"
      data-state={state}
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ ...bouncy, delay: 0.55 + stagger(index) }}
    >
      {stateIcon(state, 12)}
      {text}
      <span className="tile-delta-window">vs previous {windowName(days)}</span>
    </m.span>
  );
}

/** Bars and the line share one readout and keyboard model; the chart is one tab stop. */
function SeriesChart({
  kind,
  buckets,
  name,
  describe,
}: {
  kind: "bars" | "line";
  buckets: EngagementBucket[];
  name: string;
  describe: (bucket: EngagementBucket) => string;
}) {
  const [focus, setFocus] = useState<number | null>(null);
  const last = buckets.length - 1;
  const max = Math.max(1, ...buckets.map((b) => b.people));
  const index = Math.min(focus ?? last, last);
  const shown = buckets[index];
  const peak = buckets.reduce(
    (best, b, i) => (b.people > buckets[best].people ? i : best),
    0,
  );
  const onKey = (e: KeyboardEvent) => {
    const next =
      e.key === "ArrowLeft"
        ? Math.max(0, index - 1)
        : e.key === "ArrowRight"
          ? Math.min(last, index + 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    setFocus(next);
  };
  const w = 600,
    h = 150,
    pad = 10;
  const x = (i: number) => ((i + 0.5) / buckets.length) * w;
  const y = (n: number) => h - pad - (n / max) * (h - pad * 2);
  const line = buckets
    .map(
      (b, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(b.people).toFixed(1)}`,
    )
    .join(" ");
  const area = `${line} L${x(last).toFixed(1)} ${h} L${x(0).toFixed(1)} ${h} Z`;
  return (
    <div className="series-chart">
      <div className="chart-readout" aria-live="polite">
        <span>{describe(shown)}</span>
        <strong>
          {shown.people.toLocaleString()}{" "}
          {shown.people === 1 ? "person" : "people"}
        </strong>
        <small>{shown.actions.toLocaleString()} contributions</small>
      </div>
      <div
        className={`series-plot is-${kind}`}
        role="group"
        tabIndex={0}
        aria-label={`${name}. Use the left and right arrow keys to move between periods. Peak ${buckets[peak].people} people, ${describe(buckets[peak])}.`}
        onKeyDown={onKey}
        onFocus={() => setFocus((f) => f ?? last)}
        onBlur={() => setFocus(null)}
        onPointerLeave={() => setFocus(null)}
      >
        {kind === "line" && (
          <svg
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <m.path
              key={`area-${buckets.map((b) => b.people).join(",")}`}
              d={area}
              className="series-area"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.5 }}
            />
            <m.path
              key={`line-${buckets.map((b) => b.people).join(",")}`}
              d={line}
              className="series-line"
              vectorEffect="non-scaling-stroke"
              initial={{ clipPath: "inset(-4px 100% -4px -4px)" }}
              animate={{ clipPath: "inset(-4px -4px -4px -4px)" }}
              transition={{ duration: 1.1, ease }}
            />
          </svg>
        )}
        <div className="series-columns">
          {buckets.map((b, i) => (
            <div
              key={b.end}
              className="series-column"
              data-active={index === i && focus !== null ? "" : undefined}
              data-empty={b.people ? undefined : ""}
              onPointerEnter={() => setFocus(i)}
            >
              {kind === "bars" && (
                <m.span
                  className="series-bar"
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: Math.max(0.03, b.people / max) }}
                  transition={{ ...spring, delay: stagger(i, 0.012, 0.5) }}
                />
              )}
            </div>
          ))}
        </div>
        {kind === "line" && (
          <m.span
            className="series-dot"
            aria-hidden="true"
            initial={false}
            animate={{
              left: `${(x(index) / w) * 100}%`,
              bottom: `${((h - y(shown.people)) / h) * 100}%`,
              opacity: focus === null ? 0.9 : 1,
              scale: focus === null ? 1 : 1.25,
            }}
            transition={spring}
          />
        )}
      </div>
      <div className="chart-axis" aria-hidden="true">
        <span>{day(buckets[0].end)}</span>
        <span>Peak {buckets[peak].people.toLocaleString()}</span>
        <span>{day(buckets[last].end)}</span>
      </div>
    </div>
  );
}
