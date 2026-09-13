import { useMemo, useState, type CSSProperties } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  GitBranch,
  Layers3,
  X,
} from "lucide-react";
import type { Activity, Curator, Snapshot } from "../shared/model";
import { activityLabel, citationKey, type TraceGroup } from "../shared/trace";
import {
  activityPeriods,
  inPeriod,
  periodLabel,
  uniqueActivity,
  type ActivityPeriod,
} from "../shared/contribution-story";
import { Avatar, ago, eventIcon } from "./DataViews";

export function ActivityRibbon({
  events,
  days,
  selected,
  onSelect,
  compact = false,
}: {
  events: Activity[];
  days: number;
  selected?: ActivityPeriod | null;
  onSelect?: (period: ActivityPeriod | null) => void;
  compact?: boolean;
}) {
  const periods = useMemo(
    () => activityPeriods(events, days, Date.now(), compact ? 18 : 36),
    [events, days, compact],
  );
  const [hover, setHover] = useState<ActivityPeriod | null>(null);
  const max = Math.max(1, ...periods.map((p) => p.events.length));
  const focused = hover ?? selected;
  if (compact)
    return (
      <div
        className="mini-rhythm"
        aria-label={`${uniqueActivity(events).length} recorded actions; contribution pattern`}
      >
        {periods.map((p) => (
          <i
            key={p.start}
            style={{
              height: `${Math.max(8, (p.events.length / max) * 100)}%`,
              opacity: p.events.length ? 1 : 0.18,
            }}
          />
        ))}
      </div>
    );
  return (
    <div className="activity-ribbon">
      <div className="ribbon-readout" aria-live="polite">
        <span>{focused ? periodLabel(focused) : "Recorded activity"}</span>
        <strong>
          {focused
            ? `${focused.events.length.toLocaleString()} actions`
            : "Select a period to explore"}
        </strong>
        {selected && (
          <button
            aria-label="Clear period selection"
            onClick={() => onSelect?.(null)}
          >
            <X size={13} />
            Clear
          </button>
        )}
      </div>
      <div
        className="ribbon-bars"
        role="group"
        aria-label="Contribution periods"
      >
        {periods.map((period, i) => (
          <button
            key={period.start}
            aria-label={`${periodLabel(period)}: ${period.events.length} recorded actions`}
            aria-pressed={selected?.start === period.start}
            onPointerEnter={() => setHover(period)}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(period)}
            onBlur={() => setHover(null)}
            onClick={() =>
              onSelect?.(selected?.start === period.start ? null : period)
            }
            className={period.events.length ? "has-activity" : "quiet-period"}
            style={
              {
                "--bar-height": `${Math.max(4, (period.events.length / max) * 100)}%`,
                "--bar-delay": `${i * 8}ms`,
              } as CSSProperties
            }
          >
            <span />
            <i />
          </button>
        ))}
      </div>
      <div className="ribbon-dates">
        <span>
          {periodLabel({
            start: periods[0].start,
            end: periods[0].start + 86400000,
          })}
        </span>
        <span>UTC · observed history</span>
        <span>
          {periodLabel({
            start: periods.at(-1)!.end - 86400000,
            end: periods.at(-1)!.end,
          })}
        </span>
      </div>
    </div>
  );
}

export function DirectoryPulse({
  snapshot,
  events,
  days,
  selected,
  onSelect,
}: {
  snapshot: Snapshot;
  events: Activity[];
  days: number;
  selected: ActivityPeriod | null;
  onSelect: (p: ActivityPeriod | null) => void;
}) {
  const listed = useMemo(
    () =>
      snapshot.curators.filter((c) => (c.directory ?? "listed") === "listed"),
    [snapshot],
  );
  const accounts = useMemo(
    () => new Set(listed.flatMap((c) => c.accountIds)),
    [listed],
  );
  const observed = useMemo(
    () =>
      uniqueActivity(
        events.filter((e) => e.accountId && accounts.has(e.accountId)),
      ),
    [events, accounts],
  );
  const contributors = new Set(observed.map((e) => e.accountId));
  const people = listed.filter((c) =>
    c.accountIds.some((id) => contributors.has(id)),
  ).length;
  return (
    <section
      className="community-pulse"
      aria-label="Directory contribution activity"
    >
      <div className="pulse-intro">
        <span className="product-eyebrow">
          <i /> COMMUNITY PULSE
        </span>
        <h3>
          People. Knowledge.
          <br />
          <em>Progress you can explore.</em>
        </h3>
        <p>
          <b>{people}</b> directory records with activity ·{" "}
          <b>{observed.length.toLocaleString()}</b> recorded actions
        </p>
        <span className="pulse-freshness">
          History snapshot {ago(snapshot.fetchedAt)} ·{" "}
          {days ? `last ${days} days` : "all available history"}
        </span>
      </div>
      <ActivityRibbon
        events={observed}
        days={days}
        selected={selected}
        onSelect={onSelect}
      />
    </section>
  );
}

export default function ContributionStory({
  curator,
  snapshot,
  events,
  groups,
  days,
  scope,
  onScope,
  onSource,
  onActivity,
  onGraph,
  onCurator,
}: {
  curator: Curator;
  snapshot: Snapshot;
  events: Activity[];
  groups: TraceGroup[];
  days: number;
  scope: string;
  onScope: (id: string) => void;
  onSource: (e: Activity) => void;
  onActivity: () => void;
  onGraph: () => void;
  onCurator: (id: string) => void;
}) {
  const [selected, setSelected] = useState<ActivityPeriod | null>(null);
  const [limit, setLimit] = useState(5);
  const observed = useMemo(() => uniqueActivity(events), [events]);
  const visible = selected
    ? observed.filter((e) => inPeriod(e, selected))
    : observed;
  const activeDays = new Set(
    observed
      .filter((e) => Number.isFinite(Date.parse(e.occurredAt)))
      .map((e) => e.occurredAt.slice(0, 10)),
  ).size;
  const shared = useMemo(() => {
    const spaceIds = new Set(
      snapshot.memberships
        .filter((m) => curator.accountIds.includes(m.accountId))
        .map((m) => m.spaceId),
    );
    const byAccount = new Map<string, Set<string>>();
    for (const m of snapshot.memberships)
      if (spaceIds.has(m.spaceId)) {
        const ids = byAccount.get(m.accountId) ?? new Set<string>();
        ids.add(m.spaceId);
        byAccount.set(m.accountId, ids);
      }
    return snapshot.curators
      .filter(
        (c) => c.id !== curator.id && (c.directory ?? "listed") === "listed",
      )
      .map((c) => ({
        curator: c,
        spaces: new Set(
          c.accountIds.flatMap((id) => [...(byAccount.get(id) ?? [])]),
        ),
      }))
      .filter((c) => c.spaces.size)
      .sort(
        (a, b) =>
          b.spaces.size - a.spaces.size ||
          a.curator.name.localeCompare(b.curator.name),
      )
      .slice(0, 4);
  }, [snapshot, curator]);
  const topGroups = [...groups]
    .sort((a, b) => b.events.length - a.events.length)
    .slice(0, 6);
  return (
    <div className="contribution-story" aria-label="Curator overview">
      <section className="story-rhythm">
        <div className="story-rhythm-heading">
          <div>
            <span className="product-eyebrow">CONTRIBUTION RHYTHM</span>
            <h3>
              <strong>{observed.length.toLocaleString()}</strong> recorded
              actions
            </h3>
          </div>
          <span>
            <CalendarDays size={14} />
            {activeDays} days with activity
          </span>
        </div>
        <ActivityRibbon
          events={observed}
          days={days}
          selected={selected}
          onSelect={(p) => {
            setSelected(p);
            setLimit(5);
          }}
        />
      </section>
      <div className="story-columns">
        <section className="story-timeline">
          <div className="story-section-heading">
            <div>
              <span className="product-eyebrow">
                THE WORK BEHIND THE PROFILE
              </span>
              <h3>
                {selected
                  ? `Contributions · ${periodLabel(selected)}`
                  : "Latest contributions"}
              </h3>
            </div>
            <button
              onClick={onActivity}
              aria-label="View full contribution history"
            >
              <ArrowUpRight size={18} />
            </button>
          </div>
          <div
            className="story-events"
            key={`${curator.id}:${scope}:${selected?.start ?? "all"}`}
          >
            {visible.slice(0, limit).map((event) => (
              <button
                className="story-event"
                key={citationKey(event)}
                onClick={() => onSource(event)}
              >
                <span className={`story-event-icon is-${event.kind}`}>
                  {eventIcon(event.kind)}
                </span>
                <span>
                  <small>
                    {activityLabel[event.kind]}
                    <i /> {ago(event.occurredAt)}
                  </small>
                  <strong>{event.title || activityLabel[event.kind]}</strong>
                </span>
                <ArrowUpRight size={14} />
              </button>
            ))}
            {!visible.length && (
              <div className="story-empty">
                <CalendarDays size={24} />
                <h4>
                  No recorded actions in this {selected ? "period" : "window"}.
                </h4>
                <p>
                  Try another period or a wider history window. Missing activity
                  does not establish inactivity.
                </p>
                {selected && (
                  <button onClick={() => setSelected(null)}>
                    Show the whole window <ArrowRight size={14} />
                  </button>
                )}
              </div>
            )}
          </div>
          {visible.length > limit && (
            <button
              className="story-more"
              onClick={() => setLimit((n) => n + 5)}
            >
              Show more contributions{" "}
              <span>{visible.length - limit} remaining</span>
              <ArrowRight size={14} />
            </button>
          )}
        </section>
        <div className="story-context">
          <section className="story-spaces">
            <div className="story-section-heading">
              <div>
                <span className="product-eyebrow">ACROSS THE COMMUNITY</span>
                <h3>Where they contribute</h3>
              </div>
              <Layers3 size={16} />
            </div>
            {topGroups.map((g) => (
              <button
                className="story-space"
                key={g.id}
                aria-pressed={scope === g.id}
                onClick={() => onScope(scope === g.id ? "all" : g.id)}
              >
                <i
                  style={{
                    background:
                      snapshot.spaces.find((s) => s.id === g.id)?.color ??
                      "#97a1a4",
                  }}
                />
                <span>
                  <strong>{g.name}</strong>
                  <small>
                    {g.events.length
                      ? `${g.events.length} recorded actions`
                      : g.roles.length
                        ? `${g.roles.join(" · ")} · no actions in window`
                        : "No actions in window"}
                  </small>
                </span>
                <ArrowRight size={13} />
              </button>
            ))}
            {!groups.length && (
              <p className="story-note">
                No attributed spaces or memberships are available.
              </p>
            )}
            {groups.length > topGroups.length && (
              <button className="story-text-link" onClick={onGraph}>
                Explore all {groups.length} spaces <ArrowRight size={13} />
              </button>
            )}
            {scope !== "all" && (
              <button
                className="story-text-link"
                onClick={() => onScope("all")}
              >
                Clear space focus <X size={12} />
              </button>
            )}
          </section>
          <section className="story-peers">
            <div className="story-section-heading">
              <div>
                <span className="product-eyebrow">FOLLOW THE CONNECTIONS</span>
                <h3>Shared spaces</h3>
              </div>
              <GitBranch size={17} />
            </div>
            {shared.map((p) => (
              <button
                key={p.curator.id}
                className="story-peer"
                onClick={() => onCurator(p.curator.id)}
              >
                <Avatar curator={p.curator} />
                <span>
                  <strong>{p.curator.name}</strong>
                  <small>
                    {p.spaces.size} shared{" "}
                    {p.spaces.size === 1 ? "space" : "spaces"}
                  </small>
                </span>
                <ArrowUpRight size={13} />
              </button>
            ))}
            {!shared.length && (
              <p className="story-note">
                No shared memberships are established for this record.
              </p>
            )}
            <button className="story-text-link" onClick={onGraph}>
              Open relationship graph <ArrowRight size={14} />
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
