import { useEffect, useMemo, useState, type ComponentProps } from "react";
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
} from "motion/react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Award,
  Bookmark,
  CalendarDays,
  ChevronRight,
  Flag,
  GitPullRequest,
  Info,
  List,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { Activity, Curator, Snapshot } from "../shared/model";
import { csvCell } from "../shared/model";
import { activityLabel, citationKey, eventSpaces } from "../shared/trace";
import {
  buildAnalytics,
  changeLabels,
  curatorMilestones,
  defaultAnalyticsFilters,
  engagementStats,
  governanceReport,
  percentChange,
  proposalStatus,
  spaceHealth,
  snapshotTime,
  type AnalyticsFilters,
  type Milestone,
  type PersonActivity,
} from "../shared/analytics";
import {
  activityPeriods,
  inPeriod,
  periodLabel,
  type ActivityPeriod,
} from "../shared/contribution-story";
import { geoProposalUrl } from "../shared/spaces";
import { Avatar, ago, date, download, eventIcon } from "./DataViews";
import { DirectoryPulse } from "./ContributionStory";
import TraceDialog from "./TraceDialog";
import EngagementStats from "./EngagementStats";
import VisitStats from "./VisitStats";
import AnimatedNumber from "./AnimatedNumber";
import InfiniteScroll from "./InfiniteScroll";
import Reveal, { useReveal } from "./Reveal";
import { stateIcon } from "./changeStates";
import { enter, spring, stagger } from "./motion";

/** The three Activity tabs. Space health lives on the Spaces page and
 * achievements are a lens on the contribution stream, so neither is a tab. */
export type AnalyticsView = "activity" | "changes" | "governance";
const tabs: [AnalyticsView, string][] = [
  ["activity", "Overview"],
  ["changes", "What changed?"],
  ["governance", "Governance"],
];
type SavedView = {
  name: string;
  view: AnalyticsView;
  days: number;
  filters: AnalyticsFilters;
};
function readSaved(): SavedView[] {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem("atlas-public-views-v1") ?? "[]",
    );
    if (!Array.isArray(stored)) return [];
    return stored
      .filter(
        (v): v is SavedView =>
          v &&
          typeof v.name === "string" &&
          v.name.length <= 60 &&
          tabs.some(([key]) => key === v.view) &&
          [0, 7, 30, 90, 180, 365].includes(v.days) &&
          v.filters &&
          typeof v.filters.space === "string" &&
          v.filters.space.length <= 100 &&
          ["all", ...Object.keys(activityLabel)].includes(v.filters.kind) &&
          ["all", "listed"].includes(v.filters.population) &&
          (v.filters.person === undefined ||
            (typeof v.filters.person === "string" &&
              v.filters.person.length <= 500)),
      )
      .slice(0, 8);
  } catch {
    return [];
  }
}
type Drill = {
  title: string;
  detail: string;
  people?: PersonActivity[];
  events?: Activity[];
};
type Achievement = Milestone & { curator: Curator };
const count = (n: number) => n.toLocaleString();
const delta = (a: number, b: number) => `${a > b ? "+" : ""}${count(a - b)}`;

/** One motion setup for the whole workspace. Reduced-motion users get no movement. */
export default function ActivityWorkspace(
  props: ComponentProps<typeof ActivityWorkspaceBody>,
) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <ActivityWorkspaceBody {...props} />
      </MotionConfig>
    </LazyMotion>
  );
}

function ActivityWorkspaceBody({
  snapshot,
  days,
  view,
  editor = false,
  onDays,
  onNavigate,
  onCurator,
  onSource,
  onProposal,
  onReview,
  onCoverage,
}: {
  snapshot: Snapshot;
  days: number;
  view: AnalyticsView;
  /** Engagement and visit statistics are editor tools, so they stay out of
   * the public workspace entirely: no tiles, no charts and no drill-down. */
  editor?: boolean;
  onDays: (days: number) => void;
  onNavigate: (view: AnalyticsView) => void;
  onCurator: (id: string) => void;
  onSource: (event: Activity) => void;
  onProposal: (id: string) => void;
  onReview?: (id: string) => void;
  onCoverage: () => void;
}) {
  const [filters, setFilters] = useState<AnalyticsFilters>(
    defaultAnalyticsFilters,
  );
  const [period, setPeriod] = useState<ActivityPeriod | null>(null);
  const [query, setQuery] = useState("");
  const [lens, setLens] = useState<"contributions" | "achievements">(
    "contributions",
  );
  const [change, setChange] = useState("all"),
    [proposalFilter, setProposalFilter] = useState("all");
  const [limit, setLimit] = useState(30),
    [drill, setDrill] = useState<Drill | null>(null);
  const [saved, setSaved] = useState(readSaved),
    [savingView, setSavingView] = useState(false),
    [viewName, setViewName] = useState("");
  const [notice, setNotice] = useState("");
  const [figuresOpen, toggleFigures] = useReveal("activity-figures");
  const [statsOpen, toggleStats] = useReveal("changes-stats");
  const data = useMemo(
    () =>
      buildAnalytics(
        snapshot,
        days,
        view === "governance" ? { ...filters, kind: "all" } : filters,
      ),
    [snapshot, days, filters, view],
  );
  const engagement = useMemo(
    () => (editor && statsOpen ? engagementStats(data) : null),
    [data, editor, statsOpen],
  );
  const governance = useMemo(
    () => governanceReport(snapshot, data, days, filters.space),
    [snapshot, data, days, filters.space],
  );
  const achievements = useMemo<Achievement[]>(
    () =>
      data.rows
        .flatMap((row) =>
          curatorMilestones(row.all, data.asOf).map((m) => ({
            ...m,
            curator: row.curator,
          })),
        )
        .filter((m) => !days || Date.parse(m.event.occurredAt) > data.start)
        .sort((a, b) => b.event.occurredAt.localeCompare(a.event.occurredAt)),
    [data, days],
  );
  const filteredEvents = data.visible.filter(
    (e) =>
      (!period || inPeriod(e, period)) &&
      (!query ||
        `${e.title} ${e.accountId ? data.owners.get(e.accountId)?.name : ""}`
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const filteredAchievements = achievements.filter(
    (a) =>
      (!period || inPeriod(a.event, period)) &&
      (!query ||
        `${a.title} ${a.curator.name}`
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const changes = data.rows
    .filter(
      (row) =>
        row.change !== "steady" &&
        (change === "all" || row.change === change) &&
        row.curator.name.toLowerCase().includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Math.abs(b.current.length - b.previous.length) -
          Math.abs(a.current.length - a.previous.length) ||
        a.curator.name.localeCompare(b.curator.name),
    );
  const participating = data.rows.filter(
    (row) => (days ? row.current : row.all).length,
  );
  const previousPeople = data.rows.filter((row) => row.previous.length);
  const returning = data.rows.filter(
    (row) =>
      row.current.length &&
      row.all.some((e) => Date.parse(e.occurredAt) <= data.start),
  );
  useEffect(() => {
    setLimit(30);
    setPeriod(null);
    setQuery("");
    setDrill(null);
  }, [view, days, filters]);
  useEffect(() => {
    setLimit(30);
  }, [lens]);
  useEffect(() => {
    setDrill(null);
  }, [snapshot]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const set = (key: keyof AnalyticsFilters, value: string) =>
    setFilters((f) => ({ ...f, [key]: value }));
  const persist = (rows: SavedView[]) => {
    try {
      localStorage.setItem("atlas-public-views-v1", JSON.stringify(rows));
      setSaved(rows);
      return true;
    } catch {
      setNotice(
        "This browser could not save the view. Your filters remain available in this session.",
      );
      return false;
    }
  };
  const exportData = () => {
    const rows = [
      [
        "Curator",
        "Curator ID",
        "Current actions",
        "Previous actions",
        "Active days",
        "Change",
        "Last observed",
        "Snapshot",
        "Comparison days",
        "Space",
        "Contribution type",
        "Population",
        "Person ID",
      ],
      ...data.rows.map((r) => [
        r.curator.name,
        r.curator.id,
        r.current.length,
        r.previous.length,
        r.activeDays,
        changeLabels[r.change],
        r.last?.occurredAt,
        snapshot.fetchedAt,
        data.comparisonDays,
        filters.space,
        view === "governance" ? "all" : filters.kind,
        filters.population,
        filters.person ?? "all",
      ]),
    ];
    download(
      "atlas-contribution-comparison.csv",
      rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
      "text/csv",
    );
  };
  const brief = () => {
    const lines = [
      "# Atlas contribution brief",
      `Snapshot: ${snapshot.fetchedAt ?? "unknown"}`,
      `Population: ${filters.population}; person: ${filters.person ?? "all"}; space: ${filters.space}; type: ${view === "governance" ? "all" : filters.kind}`,
      `Compared windows: ${new Date(data.start).toISOString()} to ${new Date(data.asOf).toISOString()}, against the preceding ${data.comparisonDays} days.`,
      "",
      `${count(data.current.length)} observed contributions (${delta(data.current.length, data.previous.length)}).`,
      `${count(data.rows.filter((r) => r.current.length).length)} contributing records; ${count(returning.length)} with earlier observed history.`,
      "",
      "## Changes",
      ...changes
        .slice(0, 12)
        .map(
          (r) =>
            `- ${r.curator.name}: ${changeLabels[r.change]}; ${r.previous.length} → ${r.current.length} actions. Atlas record: ${r.curator.id}`,
        ),
      "",
      "Based on available observed history. Backfills can revise comparisons. Quiet periods are not evidence of a dormant account. Private assessments are excluded.",
    ];
    download("atlas-contribution-brief.md", lines.join("\n"), "text/markdown");
  };
  return (
    <div className="workspace-body intelligence-workspace">
      <div className="insight-tabrow">
        <nav className="insight-tabs" aria-label="Activity insights">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              aria-current={view === key ? "page" : undefined}
              onClick={() => onNavigate(key)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="insight-toolbar-actions">
          <button
            className="secondary"
            onClick={() => setSavingView((v) => !v)}
          >
            <Bookmark size={14} />
            Save view
          </button>
          <button className="secondary" onClick={exportData}>
            <ArrowDownToLine size={14} />
            Export comparison
          </button>
          <button className="secondary" onClick={brief}>
            Download brief
          </button>
        </div>
      </div>
      <div className="insight-filterbar">
        <label className="person-filter">
          Person
          <select
            aria-label="Analytics person"
            value={filters.person ?? "all"}
            onChange={(e) => {
              const person = snapshot.curators.find(
                (c) => c.id === e.target.value,
              );
              setFilters((f) => ({
                ...f,
                person: e.target.value,
                population:
                  person && (person.directory ?? "listed") !== "listed"
                    ? "all"
                    : f.population,
              }));
            }}
          >
            <option value="all">All people</option>
            {snapshot.curators
              .filter(
                (c) =>
                  !c.duplicateOf &&
                  (filters.population === "all" ||
                    (c.directory ?? "listed") === "listed"),
              )
              .sort(
                (a, b) =>
                  a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
              )
              .map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name} · {c.id.slice(-8)}
                </option>
              ))}
          </select>
        </label>
        <label>
          Space
          <select
            aria-label="Analytics space"
            value={filters.space}
            onChange={(e) => set("space", e.target.value)}
          >
            <option value="all">All spaces</option>
            {snapshot.spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {view !== "governance" && (
          <label>
            Contribution
            <select
              aria-label="Analytics contribution type"
              value={filters.kind}
              onChange={(e) => set("kind", e.target.value)}
            >
              <option value="all">All types</option>
              {Object.entries(activityLabel).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Directory scope
          <select
            aria-label="Analytics population"
            value={filters.population}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                population: e.target.value as AnalyticsFilters["population"],
                person: "all",
              }))
            }
          >
            <option value="listed">People in the directory</option>
            <option value="all">All canonical source records</option>
          </select>
        </label>
      </div>
      {filters.person && filters.person !== "all" && (
        <div className="person-focus">
          <span>
            Showing contributions for{" "}
            <strong>
              {snapshot.curators.find((c) => c.id === filters.person)?.name ??
                "Unavailable person"}
            </strong>
          </span>
          <button
            className="text-link"
            onClick={() => onCurator(filters.person!)}
          >
            Open profile <ArrowUpRight size={13} />
          </button>
          <button className="text-link" onClick={() => set("person", "all")}>
            <X size={13} />
            All people
          </button>
        </div>
      )}
      {filters.kind === "debate" && view !== "governance" && (
        <p className="debate-definition">
          Debates count each verified participant in a Geo debate record, with
          their recorded stance where Geo lists one. Dates are when Geo recorded
          the debate. Editing a debate record is an ordinary edit, not
          participation.
        </p>
      )}
      {savingView && (
        <form
          className="save-view-form"
          onSubmit={(e) => {
            e.preventDefault();
            const name = viewName.trim();
            if (
              name &&
              persist(
                [
                  ...saved.filter((s) => s.name !== name),
                  { name, view, days, filters },
                ].slice(-8),
              )
            ) {
              setSavingView(false);
              setViewName("");
              setNotice(
                "View saved in this browser. It stores filters, never private assessments.",
              );
            }
          }}
        >
          <label>
            Name this view
            <input
              maxLength={60}
              required
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="Weekly governance review"
            />
          </label>
          <button className="primary" type="submit">
            Save
          </button>
          <button
            className="secondary"
            type="button"
            onClick={() => setSavingView(false)}
          >
            Cancel
          </button>
        </form>
      )}
      {!!saved.length && (
        <div className="saved-insight-views" aria-label="Saved analytics views">
          {saved.map((s) => (
            <span key={s.name}>
              <button
                onClick={() => {
                  setFilters(s.filters);
                  onDays(s.days);
                  onNavigate(s.view);
                }}
              >
                <Bookmark size={12} />
                {s.name}
              </button>
              <button
                aria-label={`Remove saved view ${s.name}`}
                onClick={() => persist(saved.filter((v) => v.name !== s.name))}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {notice && (
        <p role="status" className="insight-notice">
          {notice}
        </p>
      )}
      <div className={`insight-provenance ${data.stale ? "is-stale" : ""}`}>
        <span>
          <i />
          {data.stale
            ? "Saved history · updates are overdue"
            : "Observed source history"}{" "}
          · through {date(new Date(data.asOf).toISOString())}
        </span>
        <button onClick={onCoverage}>
          Definitions & coverage <Info size={13} />
        </button>
      </div>
      {view === "activity" && (
        <>
          <DirectoryPulse
            snapshot={{
              ...snapshot,
              curators: data.rows.map((r) => ({
                ...r.curator,
                directory: "listed",
              })),
            }}
            events={data.visible}
            days={days}
            selected={period}
            onSelect={setPeriod}
          />
          <Reveal
            id="activity-figures"
            label="Contribution figures"
            hint="Recorded contributions, contributing people, returning contributors and changes"
            open={figuresOpen}
            onToggle={toggleFigures}
          >
            <div className="insight-metrics is-editorial">
              <Metric
                label="Recorded contributions"
                value={data.visible.length}
                detail={
                  days
                    ? `${delta(data.current.length, data.previous.length)} vs previous ${data.comparisonDays} days`
                    : "All available observed history"
                }
                onClick={() =>
                  setDrill({
                    title: "Recorded contributions",
                    detail:
                      "Unique source actions matching the current population, space and contribution filters.",
                    events: data.visible,
                  })
                }
              />
              <Metric
                label="Contributing people"
                value={participating.length}
                detail={
                  days
                    ? `${delta(participating.length, previousPeople.length)} vs previous window`
                    : "Canonical directory records with observed work"
                }
                onClick={() =>
                  setDrill({
                    title: "Contributing people",
                    detail:
                      "Directory records with at least one matching contribution. This is not a count of verified humans.",
                    people: participating,
                  })
                }
              />
              <Metric
                label="Returning contributors"
                value={returning.length}
                detail={`Contributed in the last ${data.comparisonDays} days and earlier`}
                onClick={() =>
                  setDrill({
                    title: "Returning contributors",
                    detail:
                      "At least one matching action in the comparison window and one before it.",
                    people: returning,
                  })
                }
              />
              <Metric
                label="Changes to explore"
                value={changes.length}
                detail={`Two consecutive ${data.comparisonDays}-day periods`}
                onClick={() => onNavigate("changes")}
              />
            </div>
          </Reveal>
          <div className="insight-two-columns is-editorial">
            <section className="insight-panel">
              <PanelTitle eyebrow="A CLOSER LOOK" title="Contribution mix" />
              <div className="contribution-mix">
                {Object.entries(activityLabel).map(([kind, label], i) => {
                  const events = data.visible.filter((e) => e.kind === kind);
                  return (
                    <button
                      key={kind}
                      data-kind={kind}
                      style={{ ["--i" as string]: i }}
                      disabled={!events.length}
                      onClick={() =>
                        setDrill({
                          title: label,
                          detail:
                            "Each action appears once under its primary type. Debate, comment and ranking labels come from typed source records and edit history.",
                          events,
                        })
                      }
                    >
                      <span>
                        {eventIcon(kind)}
                        {label}
                      </span>
                      <i>
                        <b
                          style={{
                            width: `${data.visible.length ? (100 * events.length) / data.visible.length : 0}%`,
                          }}
                        />
                      </i>
                      <strong>{count(events.length)}</strong>
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="insight-panel closer-look">
              <PanelTitle
                eyebrow="FROM OBSERVATION TO UNDERSTANDING"
                title="Worth a closer look"
              />
              <div className="change-previews">
                {changes.slice(0, 3).map((row) => (
                  <button
                    className="change-preview"
                    data-state={row.change}
                    key={row.curator.id}
                    onClick={() =>
                      setDrill(changeDrill(row, data.comparisonDays))
                    }
                  >
                    <Avatar curator={row.curator} />
                    <span>
                      <strong>{row.curator.name}</strong>
                      <small>
                        <i className="change-preview-dot" aria-hidden="true">
                          {stateIcon(row.change, 11)}
                        </i>
                        {changeLabels[row.change]} · {row.previous.length} →{" "}
                        {row.current.length}
                      </small>
                    </span>
                    <ArrowUpRight size={15} />
                  </button>
                ))}
                {!changes.length && (
                  <SmallEmpty text="No changes between these observed periods." />
                )}
              </div>
              <footer className="closer-look-footer">
                <button
                  className="text-link"
                  onClick={() => onNavigate("changes")}
                >
                  Explore all changes <ArrowRight size={14} />
                </button>
              </footer>
            </section>
          </div>
          <section className="insight-panel">
            <div className="insight-section-header">
              <PanelTitle
                eyebrow={
                  lens === "achievements"
                    ? "PROGRESS GROUNDED IN REAL WORK"
                    : "THE WORK BEHIND THE NUMBERS"
                }
                title={
                  lens === "achievements"
                    ? period
                      ? `Achievements · ${periodLabel(period)}`
                      : "Achievements"
                    : period
                      ? `Contributions · ${periodLabel(period)}`
                      : "Contribution stream"
                }
              />
              <div className="stream-tools">
                <div
                  className="lens-switch"
                  role="group"
                  aria-label="Stream lens"
                >
                  <button
                    aria-pressed={lens === "contributions"}
                    onClick={() => setLens("contributions")}
                  >
                    <List size={13} />
                    Contributions
                  </button>
                  <button
                    aria-pressed={lens === "achievements"}
                    onClick={() => setLens("achievements")}
                  >
                    <Award size={13} />
                    Achievements
                  </button>
                </div>
                <SearchField
                  value={query}
                  onChange={setQuery}
                  placeholder={
                    lens === "achievements"
                      ? "Find a person or achievement"
                      : "Find a person or contribution"
                  }
                />
              </div>
            </div>
            {lens === "achievements" ? (
              <>
                <p className="lens-note">
                  Firsts, repeat participation, governance and work across
                  spaces, found in each person's recorded history. Every
                  achievement opens the contribution that established it.
                </p>
                <AchievementFeed
                  rows={filteredAchievements.slice(0, limit)}
                  onCurator={onCurator}
                  onSource={onSource}
                />
                <InfiniteScroll
                  shown={limit}
                  total={filteredAchievements.length}
                  step={30}
                  noun="achievements"
                  onMore={setLimit}
                />
              </>
            ) : (
              <>
                <SourceRows
                  events={filteredEvents.slice(0, limit)}
                  owners={data.owners}
                  snapshot={snapshot}
                  onSource={onSource}
                  onCurator={onCurator}
                />
                <InfiniteScroll
                  shown={limit}
                  total={filteredEvents.length}
                  step={30}
                  noun="contributions"
                  onMore={setLimit}
                />
              </>
            )}
          </section>
        </>
      )}
      {view === "changes" && (
        <>
          <InsightIntro
            eyebrow="WHAT CHANGED?"
            title="See the movement behind the numbers."
            detail={`Compare the latest ${data.comparisonDays} days with the preceding ${data.comparisonDays}. These are changes in observed activity, not notifications of new data arriving.`}
          />
          {editor && (
            <Reveal
              id="changes-stats"
              label="More stats"
              hint="Engagement figures, daily and weekly charts, page visits · editors only"
              open={statsOpen}
              onToggle={toggleStats}
            >
              {engagement && (
                <EngagementStats
                  stats={engagement}
                  rows={data.rows}
                  comparisonDays={data.comparisonDays}
                  asOf={data.asOf}
                  onPeople={({ title, detail, people }) =>
                    setDrill({ title, detail, people })
                  }
                />
              )}
              <VisitStats />
            </Reveal>
          )}
          <div className="change-controls">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="Find a person"
            />
            <select
              aria-label="Change type"
              value={change}
              onChange={(e) => {
                setChange(e.target.value);
                setLimit(30);
              }}
            >
              <option value="all">Every change</option>
              {Object.entries(changeLabels)
                .filter(([k]) => k !== "steady")
                .map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
            </select>
          </div>
          <div className="change-grid">
            <AnimatePresence mode="popLayout">
              {/* Each batch staggers from its own start, so cards loaded
                  by scrolling appear at once instead of after the cap. */}
              {changes.slice(0, limit).map((row, i) => (
                <ChangeCard
                  key={row.curator.id}
                  row={row}
                  index={i % 30}
                  days={data.comparisonDays}
                  asOf={data.asOf}
                  onCurator={onCurator}
                  onReview={onReview}
                  onInspect={() =>
                    setDrill(changeDrill(row, data.comparisonDays))
                  }
                />
              ))}
            </AnimatePresence>
          </div>
          {!changes.length && (
            <SmallEmpty text="No matching changes. Try another period, space or contribution type." />
          )}
          <InfiniteScroll
            shown={limit}
            total={changes.length}
            step={30}
            noun="changes"
            onMore={setLimit}
          />
        </>
      )}
      {view === "governance" && (
        <>
          <InsightIntro
            eyebrow="GOVERNANCE"
            title="From a proposal to a recorded outcome."
            detail="Inspect proposal authors, voting windows, recorded tallies and execution. Counts cover proposals created in the selected period by the selected population."
          />
          <div className="insight-metrics is-editorial">
            <Metric
              label="Proposals observed"
              value={governance.proposals.length}
              detail="Distinct proposal IDs"
              onClick={() => setProposalFilter("all")}
            />
            <Metric
              label="Executed"
              value={governance.executed.length}
              detail="Execution recorded by the source"
              onClick={() => setProposalFilter("Executed")}
            />
            <Metric
              label="Open for voting"
              value={governance.states.get("Voting")?.length ?? 0}
              detail="At the snapshot timestamp"
              onClick={() => setProposalFilter("Voting")}
            />
            <Metric
              label="Median time to execution"
              value={governance.medianDays ?? "—"}
              format={(n) => `${n.toFixed(1)}d`}
              detail={`${governance.executed.length} executed proposals · creation to execution`}
              onClick={() => setProposalFilter("Executed")}
            />
          </div>
          <section className="insight-panel">
            <div className="insight-section-header">
              <PanelTitle
                eyebrow="PROPOSAL REGISTER"
                title="Inspect the decisions"
              />
              <select
                aria-label="Governance proposal state"
                value={proposalFilter}
                onChange={(e) => {
                  setProposalFilter(e.target.value);
                  setLimit(30);
                }}
              >
                <option value="all">Every state</option>
                {[
                  "Voting",
                  "Scheduled",
                  "Voting ended",
                  "Executed",
                  "Unexecutable",
                  "Awaiting schedule",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="governance-register">
              {governance.proposals
                .filter(
                  (p) =>
                    proposalFilter === "all" ||
                    proposalStatus(p, data.asOf) === proposalFilter,
                )
                .slice(0, limit)
                .map((p) => {
                  const author = data.owners.get(p.accountId);
                  return (
                    <article key={p.id}>
                      <div className="governance-icon">
                        <GitPullRequest size={19} />
                      </div>
                      <div>
                        <span className="product-eyebrow">
                          {snapshot.spaces.find((s) => s.id === p.spaceId)
                            ?.name ?? "External Geo space"}{" "}
                          · V{p.version}
                        </span>
                        <button
                          className="proposal-title"
                          onClick={() => onProposal(p.id)}
                        >
                          {p.name || "Untitled proposal"}
                        </button>
                        <p>
                          {author?.name ?? "Unresolved author"} ·{" "}
                          {date(p.createdAt)} · {p.mode} voting
                        </p>
                        <div className="proposal-context">
                          <span>Yes {p.yes}</span>
                          <span>No {p.no}</span>
                          <span>Abstain {p.abstain}</span>
                          {p.endsAt && (
                            <span>Voting ends {date(p.endsAt)}</span>
                          )}
                        </div>
                      </div>
                      <div className="proposal-outcome">
                        <span className="auto-status">
                          {proposalStatus(p, data.asOf)}
                        </span>
                        <a
                          href={geoProposalUrl(p.spaceId, p.id)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open proposal <ArrowUpRight size={13} />
                        </a>
                      </div>
                    </article>
                  );
                })}
            </div>
            {!governance.proposals.filter(
              (p) =>
                proposalFilter === "all" ||
                proposalStatus(p, data.asOf) === proposalFilter,
            ).length && (
              <SmallEmpty text="No proposals match this population, period, space and state." />
            )}
            <InfiniteScroll
              shown={limit}
              total={
                governance.proposals.filter(
                  (p) =>
                    proposalFilter === "all" ||
                    proposalStatus(p, data.asOf) === proposalFilter,
                ).length
              }
              step={30}
              noun="proposals"
              onMore={setLimit}
            />
            <p className="insight-footnote">
              Voting ended does not mean rejected. Unexecutable is the source
              state, not a quality judgment. Tallies can represent voting power;
              they are not assumed to count unique voters. Older proposal
              updates may be missing.
            </p>
          </section>
        </>
      )}
      <details className="analytics-definitions">
        <summary>
          <Info size={14} />
          How these numbers work
        </summary>
        <p>
          All numbers use the selected population and explicit source
          attribution. Duplicate aliases and ambiguous shared-account mappings
          are excluded from person counts. {data.ambiguousAccounts} account
          mappings are ambiguous. {count(data.excluded)} source actions sit
          outside the selected person population or lack a unique person
          mapping.
        </p>
        <p>
          Time comparisons use two consecutive {data.comparisonDays}-day windows
          ending at the source snapshot. “All history” expands the contribution
          stream; comparisons still use 90 days. Backfilled records can revise
          history. First observed is not the date someone joined. Active /
          Inactive describes a 90-day observation rule; source gaps and stale
          snapshots remain visible.
        </p>
        <button className="text-link" onClick={onCoverage}>
          Inspect source coverage <ArrowRight size={13} />
        </button>
      </details>
      {drill && (
        <DrillDialog
          drill={drill}
          owners={data.owners}
          snapshot={snapshot}
          onClose={() => setDrill(null)}
          onCurator={onCurator}
          onSource={onSource}
        />
      )}
    </div>
  );
}
function DrillDialog({
  drill,
  owners,
  snapshot,
  onClose,
  onCurator,
  onSource,
}: {
  drill: Drill;
  owners: Map<string, Curator>;
  snapshot: Snapshot;
  onClose: () => void;
  onCurator: (id: string) => void;
  onSource: (e: Activity) => void;
}) {
  return (
    <TraceDialog
      title={drill.title}
      onClose={onClose}
      className="insight-drilldown"
    >
      <p className="insight-drill-intro">{drill.detail}</p>
      {drill.people ? (
        <PeopleDrill
          rows={drill.people}
          onCurator={(id) => {
            onClose();
            onCurator(id);
          }}
        />
      ) : (
        <SourceRows
          events={(drill.events ?? []).slice(0, 100)}
          owners={owners}
          snapshot={snapshot}
          onSource={(e) => {
            onClose();
            onSource(e);
          }}
          onCurator={(id) => {
            onClose();
            onCurator(id);
          }}
        />
      )}
      {drill.events && drill.events.length > 100 && (
        <p className="insight-footnote">
          Showing the first 100 of {count(drill.events.length)} sources. Open a
          person’s activity for their full available history.
        </p>
      )}
    </TraceDialog>
  );
}
function AchievementFeed({
  rows,
  onCurator,
  onSource,
}: {
  rows: Achievement[];
  onCurator: (id: string) => void;
  onSource: (e: Activity) => void;
}) {
  return (
    <div className="milestone-feed">
      {rows.map((m) => (
        <article key={`${m.curator.id}:${m.id}`}>
          <div className="milestone-symbol">
            <Flag size={17} />
          </div>
          <div>
            <span className="milestone-date">{date(m.event.occurredAt)}</span>
            <h3>{m.title}</h3>
            <button
              className="milestone-person"
              onClick={() => onCurator(m.curator.id)}
            >
              <Avatar curator={m.curator} />
              {m.curator.name}
              <ArrowUpRight size={12} />
            </button>
            <p>{m.detail}</p>
          </div>
          <button className="secondary" onClick={() => onSource(m.event)}>
            View source <ArrowUpRight size={14} />
          </button>
        </article>
      ))}
      {!rows.length && (
        <SmallEmpty text="No observed achievements match this window and filters." />
      )}
    </div>
  );
}
/** The Space health table, shown on the Spaces page. It reads the same
 * analytics as the Activity views with the default population. */
export function SpaceHealth({
  snapshot,
  days,
  onSpace,
  onCurator,
  onSource,
}: {
  snapshot: Snapshot;
  days: number;
  onSpace: (id: string) => void;
  onCurator: (id: string) => void;
  onSource: (e: Activity) => void;
}) {
  const data = useMemo(() => buildAnalytics(snapshot, days), [snapshot, days]);
  const health = useMemo(() => spaceHealth(snapshot, data), [snapshot, data]);
  const [drill, setDrill] = useState<Drill | null>(null);
  return (
    <LazyMotion features={domAnimation} strict>
      <div className="intelligence-workspace space-health">
        <InsightIntro
          eyebrow="SPACE HEALTH"
          title="Understand the people sustaining each space."
          detail={`Compare contribution volume and participation over two ${data.comparisonDays}-day windows. Concentration describes the observed work; it is not a quality or trust score.`}
        />
        <section className="insight-panel">
          <div className="insight-table-scroll">
            <table className="insight-table">
              <thead>
                <tr>
                  <th>Space</th>
                  <th>Contributions</th>
                  <th>Contributors</th>
                  <th>Previous contributors</th>
                  <th>Top two share</th>
                  <th>Returned</th>
                </tr>
              </thead>
              <tbody>
                {health.map((s) => (
                  <tr key={s.space.id}>
                    <th>
                      <button
                        className="space-health-name"
                        onClick={() => onSpace(s.space.id)}
                      >
                        <i style={{ background: s.space.color }} />
                        {s.space.name}
                      </button>
                    </th>
                    <td>
                      {count(s.current)}{" "}
                      <small>({delta(s.current, s.previous)})</small>
                    </td>
                    <td>
                      <button
                        onClick={() =>
                          setDrill({
                            title: s.space.name,
                            detail:
                              "People with explicitly attributed contributions in this space during the current comparison window.",
                            people: s.contributors,
                          })
                        }
                      >
                        {s.contributors.length}
                      </button>
                    </td>
                    <td>{s.previousContributors}</td>
                    <td>
                      {s.topTwoShare === null
                        ? "—"
                        : `${Math.round(s.topTwoShare * 100)}%`}
                    </td>
                    <td>{s.returned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="insight-footnote">
            An action attributed to several spaces appears in each space, but
            only once in global totals. Unknown space attribution is excluded
            here.
          </p>
        </section>
        {drill && (
          <DrillDialog
            drill={drill}
            owners={data.owners}
            snapshot={snapshot}
            onClose={() => setDrill(null)}
            onCurator={onCurator}
            onSource={onSource}
          />
        )}
      </div>
    </LazyMotion>
  );
}
function Metric({
  label,
  value,
  format,
  detail,
  onClick,
}: {
  label: string;
  value: number | string;
  format?: (n: number) => string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button className="insight-metric" onClick={onClick}>
      <span>
        {label}
        <ArrowUpRight size={14} />
      </span>
      <strong>
        {typeof value === "number" ? (
          <AnimatedNumber value={value} format={format} />
        ) : (
          value
        )}
      </strong>
      <small>{detail}</small>
    </button>
  );
}
function PanelTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="insight-panel-title">
      <span className="product-eyebrow">{eyebrow}</span>
      <h3>{title}</h3>
    </div>
  );
}
function InsightIntro({
  eyebrow,
  title,
  detail,
}: {
  eyebrow: string;
  title: string;
  detail: string;
}) {
  return (
    <section className="insight-intro">
      <span className="product-eyebrow">
        <Sparkles size={13} />
        {eyebrow}
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
    </section>
  );
}
function SmallEmpty({ text }: { text: string }) {
  return (
    <div className="insight-empty">
      <CalendarDays size={22} />
      <p>{text}</p>
    </div>
  );
}
function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="insight-search">
      <Search size={15} />
      <input
        aria-label={placeholder}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}
function changeExplanation(row: PersonActivity, days: number) {
  if (row.change === "first-observed")
    return "Their earliest matching contribution appears in this window. Earlier history may be incomplete.";
  if (row.change === "returned")
    return `Contributions resumed after no matching records in the preceding ${days} days.`;
  if (row.change === "quieter")
    return `No matching contributions in the latest ${days} days. Inspect source coverage before drawing a conclusion.`;
  return `${row.activeDays} contribution days now, compared with ${row.previousDays} previously. Counts describe volume, not quality.`;
}
function changeDrill(row: PersonActivity, days: number): Drill {
  return {
    title: `${row.curator.name} · ${changeLabels[row.change]}`,
    detail: `${row.previous.length} → ${row.current.length} actions across two ${days}-day windows. ${changeExplanation(row, days)} Sources include both windows.`,
    events: [...row.current, ...row.previous],
  };
}
/** First observed and returned compare against an empty previous window, so a
 * percentage would read as a fabricated jump from zero. Every other state has a
 * real previous count (see buildAnalytics), so the percentage is meaningful. */
function deltaLabel(row: PersonActivity, days: number) {
  if (row.change === "first-observed")
    return { text: "New", sub: "First observed this window" };
  const current = row.current.length,
    previous = row.previous.length;
  const change = percentChange(current, previous);
  if (change === null) return { text: "Back", sub: `After ${days} quiet days` };
  const sub = `${delta(current, previous)} actions vs previous ${days} days`;
  // A tiny previous count turns any real increase into a huge, unreadable
  // percentage (1 → 1,229 is technically "+122,800%"). A multiplier reads
  // the same size of change without the absurd number.
  if (previous < 10 && current / previous >= 3)
    return { text: `${Math.round(current / previous)}×`, sub };
  const sign = change > 0 ? "+" : change < 0 ? "−" : "";
  return { text: `${sign}${Math.abs(Math.round(change))}%`, sub };
}
function ChangeCard({
  row,
  index,
  days,
  asOf,
  onCurator,
  onReview,
  onInspect,
}: {
  row: PersonActivity;
  index: number;
  days: number;
  asOf: number;
  onCurator: (id: string) => void;
  onReview?: (id: string) => void;
  onInspect: () => void;
}) {
  const label = deltaLabel(row, days);
  const periods = activityPeriods(row.current, days, asOf, 12);
  const peak = Math.max(1, ...periods.map((p) => p.events.length));
  return (
    <m.article
      className="change-card"
      data-state={row.change}
      {...enter(index)}
      whileHover={{ y: -3 }}
    >
      <header className="change-person">
        <Avatar curator={row.curator} />
        <div className="change-name">
          <button onClick={() => onCurator(row.curator.id)}>
            {row.curator.name}
            <ArrowUpRight size={14} />
          </button>
          <small>
            {row.last
              ? `Last active ${ago(row.last.occurredAt)}`
              : "No recorded activity"}{" "}
            · {count(row.all.length)} actions
          </small>
        </div>
        <span className="change-chip">
          {stateIcon(row.change, 12)}
          {changeLabels[row.change]}
        </span>
      </header>
      <div className="change-compare">
        <div className="change-window is-previous">
          <small>Previous {days}d</small>
          <strong>
            <AnimatedNumber
              value={row.previous.length}
              duration={0.6}
              delay={stagger(index)}
            />
          </strong>
          <span>{count(row.previousDays)} active days</span>
        </div>
        <m.span
          className="change-arrow"
          aria-hidden="true"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...spring, delay: 0.15 + stagger(index) }}
        >
          <ArrowRight size={15} />
        </m.span>
        <div className="change-window is-latest">
          <small>Latest {days}d</small>
          <strong>
            <AnimatedNumber
              value={row.current.length}
              duration={0.6}
              delay={0.1 + stagger(index)}
            />
          </strong>
          <span>
            <i aria-hidden="true" />
            {count(row.activeDays)} active days
          </span>
        </div>
      </div>
      <div className="change-timeline">
        <div className="change-timeline-head">
          <span>{days}-day distribution timeline</span>
          <b title={label.sub}>{label.text}</b>
        </div>
        <div
          className="change-histogram"
          aria-label={`${row.current.length} actions in the latest ${days} days. ${label.sub}`}
        >
          {periods.map((p, i) => {
            const share = p.events.length / peak;
            return (
              <m.i
                key={p.start}
                title={`${periodLabel(p)}: ${count(p.events.length)}`}
                data-empty={p.events.length ? undefined : ""}
                style={{
                  height: p.events.length ? `${Math.max(12, share * 100)}%` : 4,
                }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{
                  ...spring,
                  delay: 0.1 + stagger(index) + i * 0.02,
                }}
              />
            );
          })}
        </div>
      </div>
      <p className="change-note">
        <Info size={15} />
        {changeExplanation(row, days)}
      </p>
      <footer>
        <button className="text-link" onClick={onInspect}>
          Inspect contributions <ChevronRight size={14} />
        </button>
        {onReview && (
          <button
            className="secondary"
            onClick={() => onReview(row.curator.id)}
          >
            <Flag size={13} />
            Review
          </button>
        )}
      </footer>
    </m.article>
  );
}
function SourceRows({
  events,
  owners,
  snapshot,
  onSource,
  onCurator,
}: {
  events: Activity[];
  owners: Map<string, Curator>;
  snapshot: Snapshot;
  onSource: (e: Activity) => void;
  onCurator: (id: string) => void;
}) {
  return (
    <div className="insight-sources">
      {events.map((e) => {
        const person = e.accountId ? owners.get(e.accountId) : null;
        return (
          <article key={citationKey(e)}>
            <span className={`source-kind is-${e.kind}`}>
              {eventIcon(e.kind)}
            </span>
            <div>
              <button
                className="insight-source-title"
                onClick={() => onSource(e)}
              >
                {e.title || activityLabel[e.kind]}
              </button>
              <p>
                {person && (
                  <button onClick={() => onCurator(person.id)}>
                    {person.name}
                  </button>
                )}
                <span>
                  {activityLabel[e.kind]} · {date(e.occurredAt)}
                </span>
                <span>
                  {eventSpaces(e)
                    .map(
                      (id) =>
                        snapshot.spaces.find((s) => s.id === id)?.name ??
                        "External space",
                    )
                    .join(" · ") || "Space not attributed"}
                </span>
              </p>
            </div>
            <button
              className="icon-button"
              aria-label={`Open source: ${e.title || activityLabel[e.kind]}`}
              onClick={() => onSource(e)}
            >
              <ArrowUpRight size={15} />
            </button>
          </article>
        );
      })}
      {!events.length && (
        <SmallEmpty text="No matching contributions were observed." />
      )}
    </div>
  );
}
function PeopleDrill({
  rows,
  onCurator,
}: {
  rows: PersonActivity[];
  onCurator: (id: string) => void;
}) {
  const [limit, setLimit] = useState(50);
  return (
    <div className="insight-people">
      {rows.slice(0, limit).map((row) => (
        <button
          key={row.curator.id}
          className="insight-person"
          onClick={() => onCurator(row.curator.id)}
        >
          <Avatar curator={row.curator} />
          <span>
            <strong>{row.curator.name}</strong>
            <small>
              {row.all.length} matching recorded actions · last{" "}
              {ago(row.last?.occurredAt ?? null)}
            </small>
          </span>
          <ArrowUpRight size={14} />
        </button>
      ))}
      {!rows.length && (
        <SmallEmpty text="No recorded returns in this eligible population." />
      )}
      <InfiniteScroll
        shown={limit}
        total={rows.length}
        step={50}
        noun="people"
        onMore={setLimit}
      />
    </div>
  );
}

/** A person's achievements, on their profile page. */
export function CuratorAchievements({
  curator,
  snapshot,
  onSource,
}: {
  curator: Curator;
  snapshot: Snapshot;
  onSource: (e: Activity) => void;
}) {
  const achievements = useMemo(
    () =>
      curatorMilestones(
        [
          ...snapshot.activities,
          ...snapshot.proposals.map((p) => ({
            id: `proposal:${p.id}:${p.version}`,
            sourceId: p.id,
            kind: "proposal" as const,
            version: p.version,
            accountId: p.accountId,
            spaceId: p.spaceId,
            occurredAt: p.createdAt,
            title: p.name,
            attribution: "source" as const,
          })),
        ].filter(
          (e) => e.accountId && curator.accountIds.includes(e.accountId),
        ),
        snapshotTime(snapshot),
      ),
    [curator, snapshot],
  );
  return (
    <section className="curator-milestones">
      <PanelTitle eyebrow="PROGRESS OVER TIME" title="Achievements" />
      <p>
        Across all available history. First observed does not establish a join
        date.
      </p>
      <ol className="personal-milestone-list">
        {achievements.map((m, i) => (
          <li key={m.id}>
            <span className="personal-milestone-step" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <time dateTime={m.event.occurredAt}>
              {date(m.event.occurredAt)}
            </time>
            <button onClick={() => onSource(m.event)}>
              <span>
                <strong>{m.title}</strong>
                <small>{m.detail}</small>
                <span className="milestone-source-label">
                  Read the contribution <ArrowUpRight size={12} />
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {!achievements.length && (
        <SmallEmpty text="No source-backed achievements available yet." />
      )}
    </section>
  );
}
