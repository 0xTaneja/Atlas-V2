import ActivityTags from "./ActivityTags";
import { activityTags, ACTIVITY_TAGS } from "../shared/activity-tags";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { Activity, Annotation, Curator, Snapshot } from "../shared/model";
import {
  csvCell,
  displayedTier,
  INTERNAL_ROLES,
  STATUS,
  TIERS,
} from "../shared/model";
import {
  curatorContextIndex,
  emptyDirectoryFilters,
  filterCurators,
  normalize,
  type DirectoryFilters,
} from "../shared/curator-context";
import { Avatar, ago } from "./DataViews";
import {
  RatingStars,
  ReviewBadges,
  SocialLinks,
  FollowerCounts,
  TopicTag,
} from "./CuratorContext";
import TraceDialog from "./TraceDialog";
import { ActivityRibbon } from "./ContributionStory";
import {
  activityStatus,
  followerCount,
  compareFollowers,
  snapshotTime,
} from "../shared/analytics";
import { indexActivity } from "../shared/trace";
import { inPeriod, type ActivityPeriod } from "../shared/contribution-story";

export default function CuratorDirectory({
  snapshot,
  events,
  annotations,
  editor,
  initialSkill = "",
  initialSpace = "",
  days = 90,
  onOpen,
}: {
  snapshot: Snapshot;
  events: Activity[];
  annotations: Annotation[];
  editor: boolean;
  initialSkill?: string;
  initialSpace?: string;
  days?: number;
  onOpen: (id: string) => void;
}) {
  const [filters, setFilters] = useState<DirectoryFilters>({
    ...emptyDirectoryFilters,
    activity: "observed",
    skill: initialSkill,
    space: initialSpace,
  });
  const [activityTag, setActivityTag] = useState("");
  const [period, setPeriod] = useState<ActivityPeriod | null>(null);
  useEffect(() => {
    setFilters((f) => ({ ...f, space: initialSpace }));
    setPeriod(null);
  }, [initialSpace]);
  useEffect(() => {
    setFilters((f) => ({ ...f, skill: initialSkill }));
  }, [initialSkill]);
  useEffect(() => setPeriod(null), [days]);
  const focusedEvents = useMemo(
    () => (period ? events.filter((e) => inPeriod(e, period)) : events),
    [events, period],
  );
  const [showFilters, setShowFilters] = useState(true),
    [layout, setLayout] = useState("cards"),
    [page, setPage] = useState(0),
    [sort, setSort] = useState("recent");
  const [compare, setCompare] = useState<string[]>([]),
    [comparing, setComparing] = useState(false);
  const index = useMemo(
    () => curatorContextIndex(snapshot, focusedEvents),
    [snapshot, focusedEvents],
  );
  const allActivity = useMemo(() => indexActivity(snapshot), [snapshot]);
  const statusFor = (c: Curator) =>
    activityStatus(
      c,
      c.accountIds.flatMap((id) => allActivity.get(id) ?? []),
      snapshot,
    );
  const byAnnotation = useMemo(
    () => new Map((editor ? annotations : []).map((a) => [a.curatorId, a])),
    [annotations, editor],
  );
  const topics = [
    ...new Set(
      snapshot.curators.map((c) => c.profileContext?.topic).filter(Boolean),
    ),
  ].sort() as string[];
  const skills = useMemo(
    () =>
      [
        ...new Map(
          snapshot.curators
            .flatMap((c) => c.skills)
            .map((s) => [normalize(s), s.trim()]),
        ).values(),
      ]
        .filter(Boolean)
        .sort(),
    [snapshot],
  );
  const rows = useMemo(
    () =>
      filterCurators(snapshot, index, filters, annotations, editor)
        .filter(
          (c) =>
            !activityTag ||
            activityTags(
              c,
              c.accountIds.flatMap((id) => allActivity.get(id) ?? []),
              snapshot,
            ).some((t) => t.id === activityTag),
        )
        .filter((c) => !period || index.get(c.id)!.events.length > 0)
        .sort((a, b) => {
          const aa = index.get(a.id)!,
            bb = index.get(b.id)!;
          return (
            (sort.startsWith("followers:")
              ? compareFollowers(
                  a,
                  b,
                  sort.split(":")[1] as "x" | "github" | "linkedin",
                  sort.endsWith(":asc") ? "asc" : "desc",
                )
              : sort === "name"
                ? 0
                : sort === "contributions"
                  ? bb.events.length - aa.events.length
                  : (bb.last ?? "").localeCompare(aa.last ?? "")) ||
            a.name.localeCompare(b.name) ||
            a.id.localeCompare(b.id)
          );
        }),
    [
      snapshot,
      index,
      filters,
      annotations,
      editor,
      sort,
      period,
      activityTag,
      allActivity,
    ],
  );
  useEffect(() => setPage(0), [filters, sort, period]);
  useEffect(() => {
    if (!editor)
      setFilters((f) => ({ ...f, status: "", tier: "", team: "", rating: "" }));
  }, [editor]);
  const pageCount = Math.max(1, Math.ceil(rows.length / 12)),
    currentPage = Math.min(page, pageCount - 1);
  const picks = compare
    .map((id) => snapshot.curators.find((c) => c.id === id))
    .filter(Boolean) as Curator[];
  const set = (key: keyof DirectoryFilters, value: string) => {
    if (key === "directory" || key === "activityStatus") setPeriod(null);
    setFilters((f) => ({
      ...f,
      [key]: value,
      ...(key === "activityStatus" && value ? { activity: "all" } : {}),
    }));
  };
  const activeFilters = Object.entries(filters).filter(
    ([key, value]) =>
      key !== "query" &&
      key !== "directory" &&
      value &&
      value !== "all" &&
      (editor || !["status", "tier", "team", "rating"].includes(key)),
  );
  const toggleCompare = (id: string) =>
    setCompare((ids) =>
      ids.includes(id)
        ? ids.filter((i) => i !== id)
        : ids.length < 3
          ? [...ids, id]
          : ids,
    );
  const exportRows = () => {
    const headers = [
      "Curator ID",
      "Name",
      "Biography",
      "Topic (original Atlas)",
      "Skills",
      "Geo account IDs",
      "X",
      "GitHub",
      "LinkedIn",
      "Observed actions",
      "Last observed",
      "Automatic activity status",
      "X followers (historical)",
      "GitHub followers (historical)",
      "LinkedIn followers (historical)",
      ...(editor
        ? [
            "Classification",
            "Tier",
            "Internal role",
            "Reviewer stars",
            "Legacy badge",
          ]
        : []),
    ];
    const content = [
      headers,
      ...rows.map((c) => {
        const a = byAnnotation.get(c.id),
          context = index.get(c.id)!;
        return [
          c.id,
          c.name,
          c.description,
          c.profileContext?.topic ?? "",
          c.skills.join(" | "),
          c.accountIds.join(" | "),
          ...["x", "github", "linkedin"].map(
            (p) =>
              c.profileContext?.links.find((l) => l.platform === p)?.url ?? "",
          ),
          context.events.length,
          context.last,
          statusFor(c),
          ...(["x", "github", "linkedin"] as const).map((p) =>
            followerCount(c, p),
          ),
          ...(editor
            ? [
                a?.status ?? "new",
                displayedTier(a),
                a?.internalRole ?? "",
                a?.rating ?? 0,
                a?.legacyBadge ?? "",
              ]
            : []),
        ];
      }),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(
        new Blob(["\uFEFF" + content], { type: "text/csv" }),
      ),
      anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "atlas-curators.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const filterSelect = (
    key: keyof DirectoryFilters,
    label: string,
    options: [string, string][],
  ) => (
    <label className="directory-filter-field">
      <span>{label}</span>
      <select
        aria-label={label}
        value={filters[key]}
        onChange={(e) => set(key, e.target.value)}
      >
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="workspace-body people-directory">
      <div className="people-toolbar">
        <label className="field-search">
          <Search size={16} />
          <input
            aria-label="Search curators"
            placeholder="Search people, skills, bios or links…"
            value={filters.query}
            onChange={(e) => set("query", e.target.value)}
          />
          {filters.query && (
            <button
              aria-label="Clear curator search"
              onClick={() => set("query", "")}
            >
              <X size={14} />
            </button>
          )}
        </label>
        <button
          className={`secondary ${showFilters ? "is-active" : ""}`}
          aria-expanded={showFilters}
          onClick={() => setShowFilters((v) => !v)}
        >
          <SlidersHorizontal size={14} />
          Filters{" "}
          {(activeFilters.length > 0 || activityTag) && (
            <b>{activeFilters.length + (activityTag ? 1 : 0)}</b>
          )}
        </button>
        <button className="secondary directory-export" onClick={exportRows}>
          <ArrowDownToLine size={14} />
          Export
        </button>
        <div className="directory-layout">
          <button
            aria-label="Curator cards"
            aria-pressed={layout === "cards"}
            onClick={() => setLayout("cards")}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            aria-label="Curator list"
            aria-pressed={layout === "list"}
            onClick={() => setLayout("list")}
          >
            <List size={16} />
          </button>
        </div>
      </div>
      {snapshot.curators.some((c) => c.directory) && (
        <div className="directory-scope">
          {filterSelect("directory", "Directory records", [
            [
              "listed",
              `Curator directory (${snapshot.curators.filter((c) => c.directory === "listed").length})`,
            ],
            [
              "review",
              `Needs review (${snapshot.curators.filter((c) => c.directory === "review").length})`,
            ],
            [
              "archived",
              `Archived records (${snapshot.curators.filter((c) => c.directory === "archived").length})`,
            ],
            ["all", `All source records (${snapshot.curators.length})`],
          ])}
          <p title="Records outside the directory remain available for investigation. Directory inclusion does not verify a human identity.">
            Explore people, then follow their contributions.
          </p>
        </div>
      )}
      {showFilters && (
        <div className="directory-filters">
          {filterSelect("topic", "Topic category", [
            ["", "Every topic"],
            ...topics.map((t) => [t, t] as [string, string]),
          ])}
          {filterSelect("skill", "Profile skill", [
            ["", "Every skill"],
            ...skills.map((s) => [s, s] as [string, string]),
          ])}
          {filterSelect("space", "Filter curators by space", [
            ["", "Every space"],
            ...snapshot.spaces.map((s) => [s.id, s.name] as [string, string]),
          ])}
          {filterSelect("activity", "Filter curator activity", [
            ["all", "All curators"],
            ["observed", "Recent contributions"],
            ["unresolved", "Unresolved identity"],
          ])}
          {filterSelect("social", "Linked profile", [
            ["", "Every platform"],
            ["x", "X"],
            ["github", "GitHub"],
            ["linkedin", "LinkedIn"],
          ])}
          {filterSelect("activityStatus", "Automatic activity status", [
            ["", "Every activity status"],
            ["active", "Active · last 90 days"],
            ["inactive", "Inactive · no recent observations"],
            ["unknown", "Unknown · insufficient history"],
          ])}
          <label className="directory-filter-field">
            <span>Activity tag</span>
            <select
              aria-label="Filter by activity tag"
              value={activityTag}
              onChange={(e) => {
                setActivityTag(e.target.value);
                setFilters((f) => ({ ...f, activity: "all" }));
                setPeriod(null);
                setPage(0);
              }}
            >
              <option value="">Every activity tag</option>
              {Object.entries(ACTIVITY_TAGS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {editor && (
            <>
              {filterSelect("status", "Classification", [
                ["", "Any status"],
                ...Object.entries(STATUS).map(
                  ([k, v]) => [k, v.label] as [string, string],
                ),
              ])}
              {filterSelect("team", "Geo team", [
                ["", "Any team"],
                ...Object.entries(INTERNAL_ROLES).map(
                  ([k, v]) => [k, v.label] as [string, string],
                ),
              ])}
              {filterSelect("tier", "Curator tier", [
                ["", "Any tier"],
                ["none", "No tier"],
                ...Object.keys(TIERS).map(
                  (k) =>
                    [k, k[0].toUpperCase() + k.slice(1)] as [string, string],
                ),
              ])}
              {filterSelect("rating", "Reviewer stars", [
                ["", "Any rating"],
                ["unrated", "Unrated"],
                ["5", "5 stars"],
                ["4", "4+ stars"],
                ["3", "3+ stars"],
                ["2", "2+ stars"],
                ["1", "1+ stars"],
              ])}
            </>
          )}
        </div>
      )}
      {(!!activeFilters.length || !!activityTag) && (
        <div className="directory-active-filters">
          {activityTag && (
            <button onClick={() => setActivityTag("")}>
              {ACTIVITY_TAGS[activityTag as keyof typeof ACTIVITY_TAGS]}{" "}
              <X size={11} />
            </button>
          )}
          {activeFilters.map(([key, value]) => (
            <button
              key={key}
              onClick={() =>
                set(
                  key as keyof DirectoryFilters,
                  key === "activity" ? "all" : "",
                )
              }
            >
              {key === "space"
                ? (snapshot.spaces.find((s) => s.id === value)?.name ?? value)
                : key === "team"
                  ? (INTERNAL_ROLES[value as keyof typeof INTERNAL_ROLES]
                      ?.label ?? value)
                  : value}
              <X size={11} />
            </button>
          ))}
          <button
            onClick={() => (
              setFilters(emptyDirectoryFilters),
              setActivityTag("")
            )}
          >
            Clear filters
          </button>
        </div>
      )}
      <div className="people-caption">
        <span>
          <b>{rows.length.toLocaleString()}</b>{" "}
          {filters.directory === "listed"
            ? "directory records"
            : "source records"}{" "}
          <i />
          {filters.directory === "listed"
            ? "People behind the knowledge"
            : "Preserved for review"}
        </span>
        <label>
          Sort by{" "}
          <select
            aria-label="Sort curators"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="recent">Recent contributions</option>
            <option value="contributions">Contributions in window</option>
            <option value="name">Name</option>
            {[
              ["x", "X"],
              ["github", "GitHub"],
              ["linkedin", "LinkedIn"],
            ].map(([key, name]) => (
              <optgroup key={key} label={`${name} followers`}>
                <option value={`followers:${key}:desc`}>
                  {name} followers · Highest first
                </option>
                <option value={`followers:${key}:asc`}>
                  {name} followers · Lowest first
                </option>
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <div className={`people-grid is-${layout}`}>
        {rows.slice(currentPage * 12, (currentPage + 1) * 12).map((c) => {
          const context = index.get(c.id)!,
            a = byAnnotation.get(c.id),
            spaces = [...context.spaces]
              .map((id) => snapshot.spaces.find((s) => s.id === id))
              .filter(Boolean);
          return (
            <article
              className={`person-card ${compare.includes(c.id) ? "is-comparing" : ""}`}
              key={c.id}
            >
              <button
                className="person-compare"
                aria-label={`Compare ${c.name}`}
                aria-pressed={compare.includes(c.id)}
                disabled={!compare.includes(c.id) && compare.length >= 3}
                onClick={() => toggleCompare(c.id)}
              >
                {compare.includes(c.id) ? <Check size={12} /> : <PlusMark />}
              </button>
              <button
                className="curator-row person-open"
                onClick={() => onOpen(c.id)}
              >
                <span className="person-heading">
                  <Avatar curator={c} />
                  <span>
                    <strong>{c.name}</strong>
                    <TopicTag curator={c} />
                  </span>
                </span>
                <p>
                  {c.description ||
                    "No biography is available in this source profile."}
                </p>
              </button>
              <div className="person-skills">
                {[...new Set(c.skills)].slice(0, 3).map((s) => (
                  <button
                    key={s}
                    title={`Find curators with ${s}`}
                    onClick={() => set("skill", s)}
                  >
                    {s}
                  </button>
                ))}
                {c.skills.length > 3 && <span>+{c.skills.length - 3}</span>}
              </div>
              <div className="person-spaces">
                {spaces.slice(0, 2).map((s) => (
                  <button key={s!.id} onClick={() => set("space", s!.id)}>
                    <i style={{ background: s!.color }} />
                    {s!.name}
                  </button>
                ))}
                {context.spaces.size > 2 && (
                  <span>+{context.spaces.size - 2}</span>
                )}
                {!context.spaces.size && (
                  <span className="no-membership">
                    Membership not established
                  </span>
                )}
              </div>
              {editor && (
                <div className="person-review">
                  <ReviewBadges annotation={a} showRole labelStatus />
                  <RatingStars rating={a?.rating ?? 0} />
                </div>
              )}
              <ActivityTags
                curator={c}
                events={c.accountIds.flatMap((id) => allActivity.get(id) ?? [])}
                snapshot={snapshot}
              />
              <FollowerCounts curator={c} />
              <div className="person-activity">
                <span>
                  <i className={context.events.length ? "has-events" : ""} />
                  {context.events.length.toLocaleString()} actions{" "}
                  <small>in window</small>
                </span>
                <span>Last contribution {ago(context.last)}</span>
                <ActivityRibbon
                  events={context.events}
                  days={days}
                  asOf={snapshotTime(snapshot)}
                  compact
                />
              </div>
              <div className="person-footer">
                <SocialLinks curator={c} compact />
                <button onClick={() => onOpen(c.id)}>
                  Open profile
                  <ArrowUpRight size={13} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {!rows.length && (
        <div className="people-empty">
          <Search size={24} />
          <h3>No curators match these filters</h3>
          <p>Try another name, skill, category, or space.</p>
          <button
            className="secondary"
            onClick={() => (
              setFilters(emptyDirectoryFilters),
              setActivityTag("")
            )}
          >
            Reset filters
          </button>
        </div>
      )}
      <div className="people-pagination">
        <span>
          {rows.length ? currentPage * 12 + 1 : 0}–
          {Math.min((currentPage + 1) * 12, rows.length)} of{" "}
          {rows.length.toLocaleString()} records
        </span>
        <div>
          <button
            aria-label="Previous curator page"
            disabled={!currentPage}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <span>
            {currentPage + 1} / {pageCount}
          </span>
          <button
            aria-label="Next curator page"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
      {!!picks.length && (
        <div className="people-compare-tray">
          <span className="compare-picks">
            {picks.map((c) => (
              <button
                key={c.id}
                aria-label={`Remove ${c.name} from compare`}
                onClick={() => toggleCompare(c.id)}
              >
                <Avatar curator={c} />
              </button>
            ))}
          </span>
          <span>{picks.length} of 3 selected</span>
          <button
            className="primary"
            disabled={picks.length < 2}
            onClick={() => setComparing(true)}
          >
            <Columns2 size={14} />
            Compare profiles
          </button>
          <button
            className="icon-button"
            aria-label="Clear comparison"
            onClick={() => setCompare([])}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {comparing && (
        <TraceDialog
          title="Compare curator profiles"
          className="people-comparison"
          onClose={() => setComparing(false)}
        >
          <p className="comparison-intro">
            Read profiles side by side. Contribution counts reflect the selected
            window and available history. Imported follower counts are
            historical.
          </p>
          <div
            className="comparison-grid"
            style={{
              gridTemplateColumns: `repeat(${picks.length},minmax(0,1fr))`,
            }}
          >
            {picks.map((c) => (
              <article
                key={c.id}
                style={{ gridRow: `span ${editor ? 10 : 9}` }}
              >
                <Avatar curator={c} large />
                <h3>{c.name}</h3>
                <TopicTag curator={c} />
                <section>
                  <h4>About</h4>
                  <p>{c.description || "No biography available."}</p>
                </section>
                <section>
                  <h4>Skills</h4>
                  <div className="context-skills">
                    {[...new Set(c.skills)].map((s) => (
                      <span key={s}>{s}</span>
                    ))}
                  </div>
                </section>
                <section>
                  <h4>Spaces</h4>
                  <p>
                    {[...index.get(c.id)!.spaces]
                      .map(
                        (id) =>
                          snapshot.spaces.find((s) => s.id === id)?.name ??
                          `Geo space ${id.slice(0, 7)}…`,
                      )
                      .join(" · ") || "Membership not established"}
                  </p>
                </section>
                <section>
                  <h4>Observed activity</h4>
                  <strong className="comparison-count">
                    {index.get(c.id)!.events.length.toLocaleString()}
                  </strong>
                  <p>Last observed {ago(index.get(c.id)!.last)}</p>
                </section>
                <section>
                  <h4>Connect</h4>
                  <SocialLinks curator={c} />
                  {!c.profileContext?.links.length && (
                    <p>No linked social profiles.</p>
                  )}
                </section>
                {editor && (
                  <section>
                    <h4>Private assessment</h4>
                    <ReviewBadges annotation={byAnnotation.get(c.id)} />
                    <RatingStars rating={byAnnotation.get(c.id)?.rating ?? 0} />
                  </section>
                )}
                <button
                  className="secondary"
                  onClick={() => {
                    setComparing(false);
                    onOpen(c.id);
                  }}
                >
                  Open profile
                  <ArrowRight size={14} />
                </button>
              </article>
            ))}
          </div>
        </TraceDialog>
      )}
    </div>
  );
}
function PlusMark() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
    >
      <path d="M8 3v10M3 8h10" />
    </svg>
  );
}
