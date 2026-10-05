import ActivityTags from "./ActivityTags";
import { activityTags, ACTIVITY_TAGS } from "../shared/activity-tags";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  Columns2,
  Globe2,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { geoSpaceUrl } from "../shared/spaces";
import type { Activity, Annotation, Curator, Snapshot } from "../shared/model";
import {
  blankAnnotation,
  CLASSIFICATIONS,
  csvCell,
  displayedTier,
  GEO_TEAM_ROLES,
  normalizeRole,
  normalizeStatus,
  STATUS,
  TIERS,
} from "../shared/model";
import {
  curatorContextIndex,
  emptyDirectoryFilters,
  filterCurators,
  type DirectoryFilters,
} from "../shared/curator-context";
import { Avatar, ago } from "./DataViews";
import {
  ProfileFacts,
  RatingStars,
  ReviewBadges,
  SocialLinks,
  TopicTag,
} from "./CuratorContext";
import QuickAssessment from "./QuickAssessment";
import {
  GROUP_LABELS,
  inGroup,
  joinedAt,
  peopleGroup,
  type PeopleGroup,
} from "../shared/seasons";
import { lastDebateAt } from "../shared/debates";
import { headline, publicLinks } from "../shared/profile-links";
import {
  communityRoles,
  COMMUNITY_ROLE_FILTERS,
  type CommunityRoleFilter,
} from "../shared/roles";
import { positions } from "../shared/votes";
import TraceDialog from "./TraceDialog";
import InfiniteScroll from "./InfiniteScroll";
import { ActivityRibbon } from "./ContributionStory";
import {
  activityStatus,
  followerCount,
  compareFollowers,
  matchesKind,
  snapshotTime,
} from "../shared/analytics";
import { activityLabel, indexActivity } from "../shared/trace";
import { inPeriod, type ActivityPeriod } from "../shared/contribution-story";

/** People cards load in batches as the reader scrolls. */
const BATCH = 24;
/** One "Activity" filter covers the automatic status and the work labels. */
const ACTIVITY_STATUS_OPTIONS: [string, string][] = [
  ["status:active", "Active · contribution in the last 90 days"],
  ["status:inactive", "Inactive · nothing recorded for 90 days"],
  ["status:unknown", "Unknown · not enough history"],
];

export default function CuratorDirectory({
  snapshot,
  events,
  annotations,
  editor,
  canEdit = false,
  group,
  initialSkill = "",
  initialSpace = "",
  days = 90,
  onOpen,
  onAssess,
  onQuickSave,
  onConflict,
}: {
  snapshot: Snapshot;
  events: Activity[];
  annotations: Annotation[];
  editor: boolean;
  /** Private assessments loaded and the database ready: quick saves are allowed. */
  canEdit?: boolean;
  /** Which people page this is: a curator season, or Geo's own contributors. */
  group?: PeopleGroup;
  initialSkill?: string;
  initialSpace?: string;
  days?: number;
  onOpen: (id: string) => void;
  /** Opens the full assessment dialog for a person. */
  onAssess?: (id: string) => void;
  onQuickSave?: (a: Annotation) => void;
  onConflict?: (message: string) => void;
}) {
  const [filters, setFilters] = useState<DirectoryFilters>({
    ...emptyDirectoryFilters,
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
  // The contribution type narrows the events behind every card, so counts,
  // recency, sorting and the period selection all follow it.
  const focusedEvents = useMemo(
    () =>
      events.filter(
        (e) =>
          (!period || inPeriod(e, period)) &&
          matchesKind(e, filters.kind ?? "all"),
      ),
    [events, period, filters.kind],
  );
  const [showFilters, setShowFilters] = useState(true),
    [layout, setLayout] = useState("cards"),
    [limit, setLimit] = useState(BATCH),
    [sort, setSort] = useState("recent");
  const [compare, setCompare] = useState<string[]>([]),
    [comparing, setComparing] = useState(false);
  const index = useMemo(
    () => curatorContextIndex(snapshot, focusedEvents),
    [snapshot, focusedEvents],
  );
  const allActivity = useMemo(() => indexActivity(snapshot), [snapshot]);
  const eventsOf = (c: Curator) =>
    c.accountIds.flatMap((id) => allActivity.get(id) ?? []);
  // Earliest observed contribution: the season fallback for people without a Geo profile date.
  const firstObserved = useMemo(
    () =>
      new Map(
        snapshot.curators.map((c) => [
          c.id,
          c.accountIds
            .map((id) => allActivity.get(id)?.at(-1)?.occurredAt ?? null)
            .filter((v): v is string => !!v)
            .sort()[0] ?? null,
        ]),
      ),
    [snapshot, allActivity],
  );
  const rolesOf = (c: Curator) =>
    communityRoles(c, snapshot, eventsOf(c), firstObserved.get(c.id) ?? null);
  const statusFor = (c: Curator) =>
    activityStatus(c, eventsOf(c), snapshot);
  const byAnnotation = useMemo(
    () => new Map((editor ? annotations : []).map((a) => [a.curatorId, a])),
    [annotations, editor],
  );
  const topics = [
    ...new Set(
      snapshot.curators.map((c) => c.profileContext?.topic).filter(Boolean),
    ),
  ].sort() as string[];
  const rows = useMemo(
    () =>
      filterCurators(snapshot, index, filters, annotations, editor, {
        events: eventsOf,
        firstObserved: (c) => firstObserved.get(c.id) ?? null,
      })
        .filter(
          (c) =>
            !group ||
            inGroup(
              c,
              group,
              firstObserved.get(c.id) ?? null,
              byAnnotation.get(c.id),
            ),
        )
        .filter(
          (c) =>
            !activityTag ||
            activityTags(c, eventsOf(c), snapshot).some(
              (t) => t.id === activityTag,
            ),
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
      group,
      firstObserved,
      byAnnotation,
    ],
  );
  useEffect(() => setLimit(BATCH), [filters, sort, period]);
  useEffect(() => {
    if (!editor)
      setFilters((f) => ({
        ...f,
        status: "",
        tier: "",
        rating: "",
        team: f.team === "geo" ? "geo" : "",
      }));
  }, [editor]);
  const picks = compare
    .map((id) => snapshot.curators.find((c) => c.id === id))
    .filter(Boolean) as Curator[];
  const set = (key: keyof DirectoryFilters, value: string) => {
    if (key === "directory" || key === "activityStatus") setPeriod(null);
    setFilters((f) => ({ ...f, [key]: value }));
  };
  const setActivity = (value: string) => {
    const [kind, id] = value.split(":");
    setActivityTag(kind === "tag" ? id : "");
    set("activityStatus", kind === "status" ? id : "");
    setLimit(BATCH);
  };
  const activityValue = activityTag
    ? `tag:${activityTag}`
    : filters.activityStatus
      ? `status:${filters.activityStatus}`
      : "";
  const activeFilters = Object.entries(filters).filter(
    ([key, value]) =>
      key !== "query" &&
      key !== "directory" &&
      key !== "activity" &&
      value &&
      value !== "all" &&
      (editor || !["status", "tier", "rating"].includes(key)),
  );
  const chipLabel = (key: string, value: string) =>
    key === "space"
      ? (snapshot.spaces.find((s) => s.id === value)?.name ?? value)
      : key === "team"
        ? value === "geo"
          ? "Geo team"
          : `Geo ${GEO_TEAM_ROLES[value as keyof typeof GEO_TEAM_ROLES]?.label ?? value}`
        : key === "role"
          ? COMMUNITY_ROLE_FILTERS[value as CommunityRoleFilter] ?? value
          : key === "kind"
            ? (activityLabel[value as keyof typeof activityLabel] ?? value)
            : key === "status"
              ? STATUS[value as keyof typeof STATUS]?.label ?? value
              : key === "activityStatus"
                ? `${value[0].toUpperCase()}${value.slice(1)}`
                : key === "rating"
                  ? value === "unrated"
                    ? "Unrated"
                    : `${value}+ stars`
                  : key === "tier"
                    ? value === "none"
                      ? "No tier"
                      : `${value[0].toUpperCase()}${value.slice(1)}`
                    : value;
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
      "Other links",
      "Role (Geo)",
      "Organisation (Geo)",
      "Location (Geo)",
      "Joined Geo",
      "Group",
      "Community roles",
      "Observed actions",
      "Last observed",
      "Automatic activity status",
      "Debates",
      "Positions",
      "X followers (historical)",
      "GitHub followers (historical)",
      "LinkedIn followers (historical)",
      ...(editor
        ? ["Classification", "Tier", "Geo team", "Reviewer stars", "Legacy badge"]
        : []),
    ];
    const content = [
      headers,
      ...rows.map((c) => {
        const a = byAnnotation.get(c.id),
          context = index.get(c.id)!,
          links = publicLinks(c),
          head = headline(c),
          all = eventsOf(c),
          first = firstObserved.get(c.id) ?? null,
          roles = rolesOf(c);
        return [
          c.id,
          c.name,
          c.description,
          c.profileContext?.topic ?? "",
          c.skills.join(" | "),
          c.accountIds.join(" | "),
          ...["x", "github", "linkedin"].map(
            (p) => links.find((l) => l.platform === p)?.url ?? "",
          ),
          links
            .filter((l) => !["x", "github", "linkedin"].includes(l.platform))
            .map((l) => l.url)
            .join(" | "),
          head.role ?? "",
          head.org ?? "",
          c.geoProfile?.location?.name ?? "",
          joinedAt(c, first).at ?? "",
          GROUP_LABELS[peopleGroup(c, first, a)],
          [
            roles.geoTeam ? "Geo team" : "",
            roles.editor ? "Space editor" : "",
            roles.debater ? "Debater" : "",
          ]
            .filter(Boolean)
            .join(" | "),
          context.events.length,
          context.last,
          statusFor(c),
          roles.debates,
          positions(all).length,
          ...(["x", "github", "linkedin"] as const).map((p) =>
            followerCount(c, p),
          ),
          ...(editor
            ? [
                STATUS[normalizeStatus(a?.status)].label,
                displayedTier(a),
                normalizeRole(a?.internalRole),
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
        new Blob(["﻿" + content], { type: "text/csv" }),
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
        value={filters[key] ?? ""}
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
  const clearAll = () => {
    setFilters(emptyDirectoryFilters);
    setActivityTag("");
  };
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
          {filterSelect("space", "Filter curators by space", [
            ["", "Every space"],
            ...snapshot.spaces.map((s) => [s.id, s.name] as [string, string]),
          ])}
          {filterSelect("kind", "Contribution type", [
            ["all", "All types"],
            ...Object.entries(activityLabel).map(
              ([key, label]) => [key, label] as [string, string],
            ),
          ])}
          <label className="directory-filter-field">
            <span>Activity</span>
            <select
              aria-label="Filter by activity"
              value={activityValue}
              onChange={(e) => setActivity(e.target.value)}
            >
              <option value="">Any activity</option>
              <optgroup label="Automatic status">
                {ACTIVITY_STATUS_OPTIONS.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Work labels">
                {Object.entries(ACTIVITY_TAGS).map(([key, label]) => (
                  <option key={key} value={`tag:${key}`}>
                    {label}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          {filterSelect("role", "Community role", [
            ["", "Any role"],
            ...Object.entries(COMMUNITY_ROLE_FILTERS).map(
              ([key, label]) => [key, label] as [string, string],
            ),
          ])}
          {filterSelect("team", "Geo team", [
            ["", "Anyone"],
            ["geo", "Listed on Geo's team page"],
            ...(editor
              ? Object.entries(GEO_TEAM_ROLES).map(
                  ([k, v]) => [k, `Geo ${v.label}`] as [string, string],
                )
              : []),
          ])}
          {editor && (
            <>
              {filterSelect("status", "Classification", [
                ["", "Any classification"],
                ...CLASSIFICATIONS.map(
                  (k) => [k, STATUS[k].label] as [string, string],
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
            <button onClick={() => setActivity("")}>
              {ACTIVITY_TAGS[activityTag as keyof typeof ACTIVITY_TAGS]}{" "}
              <X size={11} />
            </button>
          )}
          {activeFilters.map(([key, value]) => (
            <button
              key={key}
              onClick={() =>
                set(key as keyof DirectoryFilters, key === "kind" ? "all" : "")
              }
            >
              {chipLabel(key, String(value))}
              <X size={11} />
            </button>
          ))}
          <button onClick={clearAll}>Clear filters</button>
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
        {rows.slice(0, limit).map((c) => {
          const context = index.get(c.id)!,
            a = byAnnotation.get(c.id),
            spaces = [...context.spaces]
              .map((id) => snapshot.spaces.find((s) => s.id === id))
              .filter(Boolean),
            all = eventsOf(c),
            head = headline(c),
            roles = rolesOf(c),
            stances = positions(all).length,
            proposals = all.filter((e) => e.kind === "proposal").length,
            topic = c.profileContext?.topic,
            status = statusFor(c),
            lastDebate = lastDebateAt(all),
            counts = [
              proposals
                ? `${proposals} proposal${proposals === 1 ? "" : "s"}`
                : "",
              roles.debates
                ? `${roles.debates} debate${roles.debates === 1 ? "" : "s"}`
                : "",
              stances ? `${stances} position${stances === 1 ? "" : "s"}` : "",
            ].filter(Boolean);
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
                  <span className="person-avatar">
                    <Avatar curator={c} />
                    <i
                      className={`person-status-dot is-${status}`}
                      aria-hidden="true"
                    />
                  </span>
                  <span>
                    <span className="person-name">
                      <strong>{c.name}</strong>
                      {topic && <TopicTag curator={c} />}
                    </span>
                    {head.text ? (
                      <span
                        className="person-headline"
                        title="Role and organisation from the Geo profile"
                      >
                        {head.text}
                      </span>
                    ) : (
                      !topic && <TopicTag curator={c} />
                    )}
                  </span>
                </span>
              </button>
              <ProfileFacts
                curator={c}
                firstObserved={firstObserved.get(c.id) ?? null}
                compact
                withHeadline={false}
                debates={roles.debates}
                spaceEditor={roles.editor}
              />
              <div className="person-about">
                <p className="person-bio">
                  {c.description ||
                    "No biography is available in this source profile."}
                </p>
                <ActivityTags curator={c} events={all} snapshot={snapshot} />
              </div>
              <section className="person-group" aria-label="Spaces">
                <span className="person-label">Spaces</span>
                <div className="person-spaces">
                  {spaces.slice(0, 2).map((s) => (
                    <button
                      key={s!.id}
                      style={{ "--space": s!.color } as CSSProperties}
                      onClick={() => set("space", s!.id)}
                    >
                      <i style={{ background: s!.color }} />
                      <span>{s!.name}</span>
                    </button>
                  ))}
                  {context.spaces.size > 2 && (
                    <span>+{context.spaces.size - 2} spaces</span>
                  )}
                  {!context.spaces.size && (
                    <span className="no-membership">
                      Membership not established
                    </span>
                  )}
                </div>
              </section>
              {!!c.skills.length && (
                <section className="person-group" aria-label="Skills">
                  <span className="person-label">Skills</span>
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
                </section>
              )}
              {editor && (
                <div className="person-review">
                  <QuickAssessment
                    curator={c}
                    annotation={canEdit ? (a ?? blankAnnotation(c.id)) : a}
                    snapshot={snapshot}
                    events={all}
                    canEdit={canEdit && !!onQuickSave}
                    compact
                    onSaved={(saved) => onQuickSave?.(saved)}
                    onConflict={(m) => onConflict?.(m)}
                    onOpen={onAssess ? () => onAssess(c.id) : undefined}
                  />
                  <ReviewBadges annotation={a} showRole labelStatus />
                </div>
              )}
              <div className="person-links">
                <SocialLinks
                  curator={c}
                  empty="No public links on the Geo profile"
                />
              </div>
              <div className="person-activity">
                <div className="person-activity-head">
                  <span className="person-actions">
                    <i className={context.events.length ? "has-events" : ""} />
                    <strong>
                      {context.events.length.toLocaleString()} actions
                    </strong>{" "}
                    <small>in window</small>
                  </span>
                  <span className="person-window">
                    {days ? `Past ${days} days` : "All history"}
                  </span>
                </div>
                <span className="person-activity-meta">
                  {counts.length > 0 && (
                    <span
                      className="person-counts"
                      title="Across all available history in the source snapshot; positions are the latest agree/disagree per claim"
                    >
                      {counts.join(" · ")} ·{" "}
                    </span>
                  )}
                  Last contribution {ago(context.last)}
                  {lastDebate && (
                    <span
                      className="person-last-debate"
                      title="When Geo recorded this person's most recent debate"
                    >
                      {" "}
                      · Last debate {ago(lastDebate)}
                    </span>
                  )}
                </span>
                <ActivityRibbon
                  events={context.events}
                  days={days}
                  asOf={snapshotTime(snapshot)}
                  compact
                />
                <span className="person-axis" aria-hidden="true">
                  <span>Earlier</span>
                  <span>Recent</span>
                </span>
              </div>
              <div className="person-footer">
                <a
                  className="person-geo-link"
                  href={geoSpaceUrl(c.accountIds[0] ?? "")}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open the personal space in Geo"
                  hidden={!c.accountIds.length}
                >
                  <Globe2 size={15} /> Geo profile
                </a>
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
          <p>Try another name, category, space or role.</p>
          <button className="secondary" onClick={clearAll}>
            Reset filters
          </button>
        </div>
      )}
      <InfiniteScroll
        shown={limit}
        total={rows.length}
        step={BATCH}
        noun="records"
        onMore={setLimit}
      />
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
                  {!publicLinks(c).length && <p>No linked social profiles.</p>}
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
