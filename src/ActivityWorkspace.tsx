import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronRight,
  Flag,
  GitPullRequest,
  Info,
  Layers3,
  Search,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import type { Activity, Curator, Snapshot } from "../shared/model";
import { csvCell } from "../shared/model";
import { activityLabel, citationKey, eventSpaces } from "../shared/trace";
import {
  buildAnalytics,
  changeLabels,
  contributionCohorts,
  curatorMilestones,
  defaultAnalyticsFilters,
  governanceReport,
  proposalStatus,
  spaceHealth,
  snapshotTime,
  DAY,
  type AnalyticsFilters,
  type PersonActivity,
} from "../shared/analytics";
import {
  inPeriod,
  periodLabel,
  type ActivityPeriod,
} from "../shared/contribution-story";
import { geoProposalUrl } from "../shared/spaces";
import { Avatar, ago, date, download, eventIcon } from "./DataViews";
import { DirectoryPulse, ActivityRibbon } from "./ContributionStory";
import TraceDialog from "./TraceDialog";

export type AnalyticsView =
  "activity" | "changes" | "retention" | "governance" | "health" | "milestones";
const tabs: [AnalyticsView, string][] = [
  ["activity", "Overview"],
  ["changes", "What changed?"],
  ["retention", "Contribution retention"],
  ["milestones", "Milestones"],
  ["governance", "Governance"],
  ["health", "Space health"],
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
const count = (n: number) => n.toLocaleString();
const delta = (a: number, b: number) => `${a > b ? "+" : ""}${count(a - b)}`;

export default function ActivityWorkspace({
  snapshot,
  days,
  view,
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
  const [change, setChange] = useState("all"),
    [proposalFilter, setProposalFilter] = useState("all");
  const [limit, setLimit] = useState(30),
    [drill, setDrill] = useState<Drill | null>(null);
  const [saved, setSaved] = useState(readSaved),
    [savingView, setSavingView] = useState(false),
    [viewName, setViewName] = useState("");
  const [notice, setNotice] = useState("");
  const data = useMemo(
    () =>
      buildAnalytics(
        snapshot,
        days,
        view === "governance" ? { ...filters, kind: "all" } : filters,
      ),
    [snapshot, days, filters, view],
  );
  const governance = useMemo(
    () => governanceReport(snapshot, data, days, filters.space),
    [snapshot, data, days, filters.space],
  );
  const cohorts = useMemo(
    () =>
      contributionCohorts(data.rows, data.asOf).filter(
        (c) => !days || Date.parse(c.week) + 7 * DAY > data.start,
      ),
    [data, days],
  );
  const health = useMemo(
    () =>
      spaceHealth(snapshot, data).filter(
        (s) => filters.space === "all" || s.space.id === filters.space,
      ),
    [snapshot, data, filters.space],
  );
  const milestones = useMemo(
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
      "Based on available observed history. Backfills can revise comparisons. Quiet periods are not evidence of a Sybil identity. Private assessments are excluded.",
    ];
    download("atlas-contribution-brief.md", lines.join("\n"), "text/markdown");
  };
  return (
    <div className="workspace-body intelligence-workspace">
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
          Debates count edits to Geo debate records, attributed to the account
          that recorded them. This does not establish who participated in the
          debate. The directory scope may exclude automated recording accounts.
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
          <div className="insight-metrics">
            <Metric
              label="Recorded contributions"
              value={count(data.visible.length)}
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
              value={count(participating.length)}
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
              value={count(returning.length)}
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
              value={count(changes.length)}
              detail={`Two consecutive ${data.comparisonDays}-day periods`}
              onClick={() => onNavigate("changes")}
            />
          </div>
          <div className="insight-two-columns">
            <section className="insight-panel">
              <PanelTitle eyebrow="A CLOSER LOOK" title="Contribution mix" />
              <div className="contribution-mix">
                {Object.entries(activityLabel).map(([kind, label]) => {
                  const events = data.visible.filter((e) => e.kind === kind);
                  return (
                    <button
                      key={kind}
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
            <section className="insight-panel">
              <PanelTitle
                eyebrow="FROM OBSERVATION TO UNDERSTANDING"
                title="Worth a closer look"
              />
              {changes.slice(0, 3).map((row) => (
                <button
                  className="change-preview"
                  key={row.curator.id}
                  onClick={() =>
                    setDrill(changeDrill(row, data.comparisonDays))
                  }
                >
                  <Avatar curator={row.curator} />
                  <span>
                    <strong>{row.curator.name}</strong>
                    <small>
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
              <button
                className="text-link"
                onClick={() => onNavigate("changes")}
              >
                Explore all changes <ArrowRight size={14} />
              </button>
            </section>
          </div>
          <section className="insight-panel">
            <div className="insight-section-header">
              <PanelTitle
                eyebrow="THE WORK BEHIND THE NUMBERS"
                title={
                  period
                    ? `Contributions · ${periodLabel(period)}`
                    : "Contribution stream"
                }
              />
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder="Find a person or contribution"
              />
            </div>
            <SourceRows
              events={filteredEvents.slice(0, limit)}
              owners={data.owners}
              snapshot={snapshot}
              onSource={onSource}
              onCurator={onCurator}
            />
            <More
              total={filteredEvents.length}
              limit={limit}
              onMore={() => setLimit((n) => n + 30)}
            />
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
            {changes.slice(0, limit).map((row) => (
              <article
                className={`change-card change-${row.change}`}
                key={row.curator.id}
              >
                <div className="change-person">
                  <Avatar curator={row.curator} />
                  <button onClick={() => onCurator(row.curator.id)}>
                    {row.curator.name}
                    <ArrowUpRight size={14} />
                  </button>
                  <span>{changeLabels[row.change]}</span>
                </div>
                <div className="change-comparison">
                  <div>
                    <small>Previous {data.comparisonDays} days</small>
                    <strong>{count(row.previous.length)}</strong>
                    <span>{row.previousDays} active days</span>
                  </div>
                  <ArrowRight size={22} />
                  <div>
                    <small>Latest {data.comparisonDays} days</small>
                    <strong>{count(row.current.length)}</strong>
                    <span>{row.activeDays} active days</span>
                  </div>
                </div>
                <ActivityRibbon
                  events={row.current}
                  days={data.comparisonDays}
                  asOf={data.asOf}
                  compact
                />
                <p>{changeExplanation(row, data.comparisonDays)}</p>
                <footer>
                  <button
                    className="text-link"
                    onClick={() =>
                      setDrill(changeDrill(row, data.comparisonDays))
                    }
                  >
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
              </article>
            ))}
          </div>
          {!changes.length && (
            <SmallEmpty text="No matching changes. Try another period, space or contribution type." />
          )}
          <More
            total={changes.length}
            limit={limit}
            onMore={() => setLimit((n) => n + 30)}
          />
        </>
      )}
      {view === "retention" && (
        <>
          <InsightIntro
            eyebrow="CONTRIBUTION RETENTION"
            title="Who keeps contributing?"
            detail="Group people by their first observed matching contribution. Follow whether they contribute again in weeks 1, 4, 8 and 12. This measures contribution return, not signup or browsing retention."
          />
          <div className="insight-callout">
            <CalendarDays size={18} />
            <p>
              Only finished return windows enter a percentage. Week 1 is days
              7–13 after the first observed contribution; week 4 is days 28–34.
              Missing history can change both the starting date and return
              counts.
            </p>
          </div>
          <section className="insight-panel">
            <div className="insight-table-scroll">
              <table className="insight-table retention-table">
                <thead>
                  <tr>
                    <th>First observed week</th>
                    <th>Contributors</th>
                    {[1, 4, 8, 12].map((w) => (
                      <th key={w}>Week {w}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cohorts.slice(0, limit).map((c) => (
                    <tr key={c.week}>
                      <th>{date(c.week)}</th>
                      <td>
                        <button
                          onClick={() =>
                            setDrill({
                              title: `First observed · ${date(c.week)}`,
                              detail:
                                "The first contribution recorded for these people, within the selected space and action type.",
                              people: c.people,
                            })
                          }
                        >
                          {c.people.length}
                        </button>
                      </td>
                      {c.windows.map((w) => (
                        <td key={w.week}>
                          <button
                            className="retention-cell"
                            disabled={!w.eligible.length}
                            style={
                              {
                                "--retention": w.eligible.length
                                  ? w.returned.length / w.eligible.length
                                  : 0,
                              } as React.CSSProperties
                            }
                            onClick={() =>
                              setDrill({
                                title: `Week ${w.week} · ${date(c.week)}`,
                                detail: `${w.returned.length} returned / ${w.eligible.length} eligible. ${w.pending} still awaiting a complete observation window. The list contains the returned contributors.`,
                                people: w.returned,
                              })
                            }
                          >
                            <strong>
                              {w.eligible.length
                                ? `${Math.round((100 * w.returned.length) / w.eligible.length)}%`
                                : "—"}
                            </strong>
                            <small>
                              {w.eligible.length
                                ? `${w.returned.length} / ${w.eligible.length}`
                                : "Not mature"}
                              {w.pending ? ` · ${w.pending} pending` : ""}
                            </small>
                          </button>
                          <button
                            className="cohort-denominator"
                            disabled={!w.eligible.length}
                            aria-label={`Inspect eligible contributors for ${c.week} week ${w.week}`}
                            onClick={() =>
                              setDrill({
                                title: `Eligible contributors · week ${w.week}`,
                                detail:
                                  "All contributors with a finished return window, whether or not a return was observed.",
                                people: w.eligible,
                              })
                            }
                          >
                            Inspect eligible
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!cohorts.length && (
              <SmallEmpty text="No first-observed contribution cohorts in this window." />
            )}
            <More
              total={cohorts.length}
              limit={limit}
              onMore={() => setLimit((n) => n + 30)}
            />
          </section>
        </>
      )}
      {view === "milestones" && (
        <>
          <InsightIntro
            eyebrow="CURATOR MILESTONES"
            title="Recognize progress grounded in real work."
            detail="First contributions, repeat participation, governance and work across spaces. Every milestone opens the source that established it."
          />
          <section className="insight-panel milestone-feed">
            {milestones.slice(0, limit).map((m) => (
              <article key={`${m.curator.id}:${m.id}`}>
                <div className="milestone-symbol">
                  <Flag size={17} />
                </div>
                <div>
                  <span className="milestone-date">
                    {date(m.event.occurredAt)}
                  </span>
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
            {!milestones.length && (
              <SmallEmpty text="No observed milestones in the selected window." />
            )}
            <More
              total={milestones.length}
              limit={limit}
              onMore={() => setLimit((n) => n + 30)}
            />
          </section>
        </>
      )}
      {view === "governance" && (
        <>
          <InsightIntro
            eyebrow="GOVERNANCE"
            title="From a proposal to a recorded outcome."
            detail="Inspect proposal authors, voting windows, recorded tallies and execution. Counts cover proposals created in the selected period by the selected population."
          />
          <div className="insight-metrics">
            <Metric
              label="Proposals observed"
              value={count(governance.proposals.length)}
              detail="Distinct proposal IDs"
              onClick={() => setProposalFilter("all")}
            />
            <Metric
              label="Executed"
              value={count(governance.executed.length)}
              detail="Execution recorded by the source"
              onClick={() => setProposalFilter("Executed")}
            />
            <Metric
              label="Open for voting"
              value={count(governance.states.get("Voting")?.length ?? 0)}
              detail="At the snapshot timestamp"
              onClick={() => setProposalFilter("Voting")}
            />
            <Metric
              label="Median time to execution"
              value={
                governance.medianDays === null
                  ? "—"
                  : `${governance.medianDays.toFixed(1)}d`
              }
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
            <More
              total={
                governance.proposals.filter(
                  (p) =>
                    proposalFilter === "all" ||
                    proposalStatus(p, data.asOf) === proposalFilter,
                ).length
              }
              limit={limit}
              onMore={() => setLimit((n) => n + 30)}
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
      {view === "health" && (
        <>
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
                          onClick={() => {
                            set("space", s.space.id);
                            onNavigate("activity");
                          }}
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
          Inactive describes a 30-day observation rule; source gaps and stale
          snapshots remain visible.
        </p>
        <button className="text-link" onClick={onCoverage}>
          Inspect source coverage <ArrowRight size={13} />
        </button>
      </details>
      {drill && (
        <TraceDialog
          title={drill.title}
          onClose={() => setDrill(null)}
          className="insight-drilldown"
        >
          <p className="insight-drill-intro">{drill.detail}</p>
          {drill.people ? (
            <PeopleDrill
              rows={drill.people}
              onCurator={(id) => {
                setDrill(null);
                onCurator(id);
              }}
            />
          ) : (
            <SourceRows
              events={(drill.events ?? []).slice(0, 100)}
              owners={data.owners}
              snapshot={snapshot}
              onSource={(e) => {
                setDrill(null);
                onSource(e);
              }}
              onCurator={(id) => {
                setDrill(null);
                onCurator(id);
              }}
            />
          )}
          {drill.events && drill.events.length > 100 && (
            <p className="insight-footnote">
              Showing the first 100 of {count(drill.events.length)} sources.
              Open a person’s activity for their full available history.
            </p>
          )}
        </TraceDialog>
      )}
    </div>
  );
}
function Metric({
  label,
  value,
  detail,
  onClick,
}: {
  label: string;
  value: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button className="insight-metric" onClick={onClick}>
      <span>
        {label}
        <ArrowUpRight size={14} />
      </span>
      <strong>{value}</strong>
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
function More({
  total,
  limit,
  onMore,
}: {
  total: number;
  limit: number;
  onMore: () => void;
}) {
  return total > limit ? (
    <button className="insight-more" onClick={onMore}>
      Show more <span>{count(total - limit)} remaining</span>
      <ArrowRight size={14} />
    </button>
  ) : null;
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
        <button key={row.curator.id} onClick={() => onCurator(row.curator.id)}>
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
      <More
        total={rows.length}
        limit={limit}
        onMore={() => setLimit((n) => n + 50)}
      />
    </div>
  );
}

export function CuratorMilestones({
  curator,
  snapshot,
  onSource,
}: {
  curator: Curator;
  snapshot: Snapshot;
  onSource: (e: Activity) => void;
}) {
  const milestones = useMemo(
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
      <PanelTitle eyebrow="PROGRESS OVER TIME" title="Curator milestones" />
      <p>
        Across all available history. First observed does not establish a join
        date.
      </p>
      <ol className="personal-milestone-list">
        {milestones.map((m, i) => (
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
      {!milestones.length && (
        <SmallEmpty text="No source-backed milestones available yet." />
      )}
    </section>
  );
}
