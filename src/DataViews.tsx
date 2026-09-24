import { spacePeople, spaceProposals } from "../shared/space-people";
import ProposalChanges from "./ProposalChanges";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Activity as ActivityIcon,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Clock3,
  Compass,
  Copy,
  Database,
  ExternalLink,
  FileText,
  Filter,
  Globe2,
  Info,
  Layers3,
  Loader2,
  LockKeyhole,
  MapPin,
  Maximize,
  MessageCircle,
  Minus,
  PenLine,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  Vote,
  X,
} from "lucide-react";
import {
  activitiesFor,
  eventInSpace,
  blankAnnotation,
  csvCell,
  displayedTier,
  INTERNAL_ROLES,
  proposalState,
  STATUS,
  TIERS,
  type Activity,
  type Annotation,
  type Curator,
  type Proposal,
  type Session,
  type Snapshot,
  type Space,
} from "../shared/model";
import { normalizeStatus } from "../shared/model";
import { geoSpaceUrl, geoProposalUrl } from "../shared/spaces";
import TraceDialog from "./TraceDialog";
import { api } from "./api";
import InfiniteScroll from "./InfiniteScroll";
import QuickAssessment from "./QuickAssessment";

const date = (s: string | null) =>
  s
    ? new Date(s).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Unknown";
function ago(s: string | null) {
  if (!s) return "Not observed";
  const n = Math.max(0, Date.now() - Date.parse(s));
  return n < 3600000
    ? `${Math.max(1, Math.floor(n / 60000))}m ago`
    : n < 86400000
      ? `${Math.floor(n / 3600000)}h ago`
      : `${Math.floor(n / 86400000)}d ago`;
}
function initials(s: string) {
  return s
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
}
function Avatar({
  curator,
  large = false,
}: {
  curator: Curator;
  large?: boolean;
}) {
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [original, setOriginal] = useState(false);
  useEffect(() => {
    setError(false);
    setLoaded(false);
    setOriginal(false);
  }, [curator.avatar]);
  const avatar =
    !original && curator.avatar?.startsWith("/avatars/")
      ? `${curator.avatar.replace("/avatars/", "/avatars-small/")}.webp`
      : curator.avatar;
  return (
    <span
      className={`avatar ${large ? "large" : ""}`}
      title={
        error
          ? "The avatar image could not be loaded."
          : curator.avatarSource?.detail
      }
      style={
        {
          "--avatar-hue": `${[...curator.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 360}`,
        } as React.CSSProperties
      }
    >
      {(!loaded || error || !curator.avatar) && initials(curator.name)}
      {curator.avatar && !error && (
        <img
          src={avatar}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          style={{ opacity: loaded ? 1 : 0 }}
          onError={() => {
            if (!original && curator.avatar.startsWith("/avatars/"))
              setOriginal(true);
            else setError(true);
          }}
        />
      )}
    </span>
  );
}
function IconButton({
  children,
  label,
  onClick,
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className="icon-button"
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <Compass size={32} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
const eventIcon = (kind: string) =>
  kind.includes("vote") ? (
    <Vote size={15} />
  ) : kind === "edit" ? (
    <BookOpen size={15} />
  ) : kind === "comment" || kind === "debate" ? (
    <MessageCircle size={15} />
  ) : (
    <FileText size={15} />
  );

function SpaceDirectory({
  snapshot,
  events,
  kind,
  onOpen,
}: {
  snapshot: Snapshot;
  events: Activity[];
  kind: string;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="workspace-body">
      <div className="section-intro">
        <p>
          Canonical spaces and dataset commons, connected by the people who
          build them.
        </p>
        <span>
          {
            snapshot.spaces.filter((s) => kind === "all" || s.kind === kind)
              .length
          }{" "}
          spaces
        </span>
      </div>
      <div className="space-grid">
        {snapshot.spaces
          .filter((s) => kind === "all" || s.kind === kind)
          .map((s, i) => {
            const editors = spacePeople(snapshot, s.id, "editor");
            return (
              <button
                className="space-card"
                key={s.id}
                onClick={() => onOpen(s.id)}
                style={
                  {
                    "--space-color": s.color,
                    "--i": Math.min(i, 8),
                  } as React.CSSProperties
                }
              >
                <div className="space-card-body">
                  <div className="space-card-label">
                    <MapPin size={16} strokeWidth={1.35} />
                    <span>
                      {s.kind === "dataset"
                        ? "Dataset commons"
                        : "Canonical space"}
                    </span>
                  </div>
                  <div className="space-card-title">
                    <div>
                      <h3>{s.name}</h3>
                      <p>{s.description}</p>
                    </div>
                    <span className="space-card-arrow" aria-hidden="true">
                      <ArrowUpRight size={16} strokeWidth={1.75} />
                    </span>
                  </div>
                  <div className="space-card-stats">
                    <span>
                      <Users size={14} strokeWidth={1.6} />
                      <b>{s.memberCount ?? "—"}</b> members
                    </span>
                    <span>
                      <PenLine size={14} strokeWidth={1.6} />
                      <b>{s.editorCount ?? "—"}</b> editors
                    </span>
                    <span>
                      <FileText size={14} strokeWidth={1.6} />
                      <b>{spaceProposals(snapshot, s.id).length}</b> proposals
                    </span>
                  </div>
                </div>
                <div className="space-editor-preview">
                  <span className="space-editor-avatars">
                    {editors.slice(0, 3).map((c) => (
                      <Avatar key={c.id} curator={c} />
                    ))}
                    {editors.length > 3 && (
                      <i className="space-editor-more">+{editors.length - 3}</i>
                    )}
                  </span>
                  <span className="space-editor-names">
                    {editors
                      .slice(0, 2)
                      .map((c) => c.name)
                      .join(", ") || "Editor profiles unavailable"}
                    {editors.length > 2 && <em> +{editors.length - 2}</em>}
                  </span>
                </div>
              </button>
            );
          })}
      </div>
    </div>
  );
}
function CuratorDirectory({
  snapshot,
  events,
  annotations,
  onOpen,
}: {
  snapshot: Snapshot;
  events: Activity[];
  annotations: Annotation[];
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [space, setSpace] = useState("");
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(60);
  const active = new Set(events.map((e) => e.accountId));
  const rows = useMemo(
    () =>
      snapshot.curators
        .filter(
          (c) =>
            (!query ||
              `${c.name} ${c.skills.join(" ")}`
                .toLowerCase()
                .includes(query.toLowerCase())) &&
            (!space ||
              snapshot.memberships.some(
                (m) =>
                  m.spaceId === space && c.accountIds.includes(m.accountId),
              )) &&
            (filter === "all" ||
              (filter === "observed" &&
                c.accountIds.some((id) => active.has(id))) ||
              (filter === "unresolved" && c.identity !== "resolved")),
        )
        .sort(
          (a, b) =>
            Number(b.accountIds.some((id) => active.has(id))) -
              Number(a.accountIds.some((id) => active.has(id))) ||
            a.name.localeCompare(b.name),
        ),
    [snapshot, events, query, space, filter],
  );
  const exportRows = () =>
    download(
      "atlas-curators.csv",
      "\uFEFF" +
        [
          [
            "Curator ID",
            "Name",
            "Account IDs",
            "Identity",
            "Observed actions",
            "Window note",
          ],
          ...rows.map((c) => [
            c.id,
            c.name,
            c.accountIds.join(" | "),
            c.identity,
            events.filter(
              (e) => e.accountId && c.accountIds.includes(e.accountId),
            ).length,
            "Partial observed history; absence does not establish inactivity",
          ]),
        ]
          .map((r) => r.map(csvCell).join(","))
          .join("\r\n"),
      "text/csv",
    );
  return (
    <div className="workspace-body">
      <div className="table-toolbar">
        <label className="field-search">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people or skills"
            aria-label="Search curators"
          />
        </label>
        <select
          value={space}
          onChange={(e) => setSpace(e.target.value)}
          aria-label="Filter curators by space"
        >
          <option value="">Every space</option>
          {snapshot.spaces.map((s) => (
            <option value={s.id} key={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter curator activity"
        >
          <option value="all">All curators</option>
          <option value="observed">Observed activity</option>
          <option value="unresolved">Unresolved identity</option>
        </select>
        <button className="secondary" onClick={exportRows}>
          <ArrowDownToLine size={16} />
          Export
        </button>
      </div>
      <div className="table-caption">
        <span>{rows.length.toLocaleString()} curator records</span>
        <span>Activity anywhere on Geo · partial history</span>
      </div>
      <div className="curator-table">
        <div className="table-head">
          <span>CURATOR</span>
          <span>SPACES</span>
          <span>LAST OBSERVED</span>
          <span>ACTIVITY</span>
        </div>
        {rows.slice(0, limit).map((c) => {
          const activity = events.filter(
            (e) => e.accountId && c.accountIds.includes(e.accountId),
          );
          const memberSpaces = [
            ...new Set(
              snapshot.memberships
                .filter((m) => c.accountIds.includes(m.accountId))
                .map((m) => m.spaceId),
            ),
          ];
          return (
            <button
              className="curator-row"
              key={c.id}
              onClick={() => onOpen(c.id)}
            >
              <span className="curator-name">
                <Avatar curator={c} />
                <span>
                  <b>{c.name}</b>
                  <small>
                    {c.skills.slice(0, 2).join(" · ") ||
                      (c.identity === "resolved"
                        ? "Geo curator"
                        : "Identity under review")}
                  </small>
                </span>
              </span>
              <span className="member-space-label">
                {memberSpaces.length
                  ? snapshot.spaces.find((s) => s.id === memberSpaces[0])?.name
                  : "Not established"}
                {memberSpaces.length > 1 && (
                  <small>+{memberSpaces.length - 1}</small>
                )}
              </span>
              <span className="last-seen">
                {ago(
                  snapshot.activities.find(
                    (e) => e.accountId && c.accountIds.includes(e.accountId),
                  )?.occurredAt ?? null,
                )}
              </span>
              <span>
                <span
                  className={`pill ${activity.length ? "observed" : "unknown"}`}
                >
                  {activity.length
                    ? `${activity.length} actions`
                    : "None observed"}
                </span>
                <ArrowUpRight size={15} />
              </span>
            </button>
          );
        })}
      </div>
      {!rows.length && (
        <Empty title="No curators match">
          Try a different search or space filter.
        </Empty>
      )}
      {rows.length > limit && (
        <button
          className="load-more secondary"
          onClick={() => setLimit((n) => n + 60)}
        >
          Show more curators
        </button>
      )}
    </div>
  );
}
function ProposalDirectory({
  snapshot,
  onOpen,
  days,
}: {
  snapshot: Snapshot;
  onOpen: (id: string) => void;
  days: number;
}) {
  const [space, setSpace] = useState("");
  const [status, setStatus] = useState("all");
  const rows = snapshot.proposals.filter(
    (p) =>
      (!space || p.spaceId === space) &&
      (!days || Date.parse(p.createdAt) >= Date.now() - days * 86400000) &&
      (status === "all" || proposalState(p) === status),
  );
  return (
    <div className="workspace-body">
      <div className="table-toolbar">
        <span className="muted">{rows.length} observed proposals</span>
        <select
          aria-label="Filter proposals by space"
          value={space}
          onChange={(e) => setSpace(e.target.value)}
        >
          <option value="">Every space</option>
          {snapshot.spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter proposal state"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {[
            "all",
            "Executed",
            "Voting",
            "Scheduled",
            "Voting ended",
            "Awaiting schedule",
            "Unexecutable",
          ].map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "Every state" : s}
            </option>
          ))}
        </select>
      </div>
      <div className="proposal-list">
        {rows.map((p) => (
          <button
            key={p.id}
            className="proposal-row"
            onClick={() => onOpen(p.id)}
          >
            <span className="proposal-icon">
              <FileText size={22} />
            </span>
            <span>
              <span className="eyebrow">
                {snapshot.spaces.find((s) => s.id === p.spaceId)?.name ||
                  "Geo space"}{" "}
                · VERSION {p.version}
              </span>
              <h3>{p.name}</h3>
              <small>
                {date(p.createdAt)} · {p.mode} voting
              </small>
            </span>
            <span className={`pill ${p.executedAt ? "observed" : "unknown"}`}>
              {proposalState(p)}
            </span>
            <ArrowUpRight size={18} />
          </button>
        ))}
      </div>
      {!rows.length && (
        <Empty title="No proposals in this view">
          Change the time window or space filter. The source history is partial.
        </Empty>
      )}
    </div>
  );
}
function Timeline({
  events,
  snapshot,
  showPeople = false,
  onOpen,
}: {
  events: Activity[];
  snapshot: Snapshot;
  showPeople?: boolean;
  onOpen: (type: "space" | "curator" | "proposal", id: string) => void;
}) {
  return (
    <div className="timeline">
      {events.map((e) => {
        const c = snapshot.curators.find(
          (c) => e.accountId && c.accountIds.includes(e.accountId),
        );
        const s = snapshot.spaces.find((s) => s.id === e.spaceId);
        return (
          <div className="timeline-event" key={e.id}>
            <span className={`timeline-icon ${e.kind}`}>
              {eventIcon(e.kind)}
            </span>
            <div>
              {showPeople && c && (
                <button
                  className="text-link"
                  onClick={() => onOpen("curator", c.id)}
                >
                  {c.name}
                </button>
              )}
              <p>
                {e.kind === "proposal" ? (
                  <button
                    className="text-link"
                    onClick={() => onOpen("proposal", e.sourceId)}
                  >
                    {e.title}
                  </button>
                ) : (
                  e.title
                )}
              </p>
              <small>
                {s ? (
                  <button onClick={() => onOpen("space", s.id)}>
                    {s.name}
                  </button>
                ) : e.spaceId ? (
                  "Outside the mapped spaces"
                ) : e.spaceIds?.length ? (
                  `${e.spaceIds.length} Geo spaces`
                ) : (
                  "Space not yet attributed"
                )}
                <span>·</span>
                {ago(e.occurredAt)}
              </small>
              <details className="activity-evidence">
                <summary>Source evidence</summary>
                <time dateTime={e.occurredAt}>
                  {new Date(e.occurredAt).toUTCString()}
                </time>
                <code>Event: {e.id}</code>
                <code>Source: {e.sourceId}</code>
                {e.accountId && (
                  <a
                    href={geoSpaceUrl(e.accountId)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View author’s Geo space <ArrowUpRight size={11} />
                  </a>
                )}
                {[...new Set(e.spaceIds ?? (e.spaceId ? [e.spaceId] : []))].map(
                  (id) => (
                    <a
                      key={id}
                      href={geoSpaceUrl(id)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {snapshot.spaces.find((s) => s.id === id)?.name ??
                        `Geo space ${id.slice(0, 8)}…`}{" "}
                      <ArrowUpRight size={11} />
                    </a>
                  ),
                )}
                {e.entityIds?.map((id) => (
                  <code key={id}>Changed entity: {id}</code>
                ))}
                {e.version != null && (
                  <code>Proposal version: {e.version}</code>
                )}
              </details>
            </div>
          </div>
        );
      })}
      {!events.length && (
        <div className="quiet-state">
          <Clock3 size={20} />
          <p>No activity observed in this window.</p>
          <small>This does not establish inactivity.</small>
        </div>
      )}
    </div>
  );
}
function SpaceDetail({
  space,
  snapshot,
  events,
  onOpen,
  initialTab,
}: {
  space: Space;
  snapshot: Snapshot;
  events: Activity[];
  onOpen: (type: "space" | "curator" | "proposal", id: string) => void;
  initialTab: "activity" | "members" | "editors" | "proposals";
}) {
  const [tab, setTab] = useState(initialTab),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(40);
  useEffect(() => {
    setTab(initialTab);
    setQuery("");
    setLimit(40);
  }, [initialTab, space.id]);
  const members = spacePeople(snapshot, space.id, "member"),
    editors = spacePeople(snapshot, space.id, "editor");
  const local = events.filter((e) => eventInSpace(e, space.id));
  const proposals = spaceProposals(snapshot, space.id);
  const roster = (tab === "editors" ? editors : members).filter((c) =>
    c.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <div
        className="space-hero"
        style={{ "--space-color": space.color } as React.CSSProperties}
      >
        <span className="eyebrow">
          {space.kind === "dataset" ? "DATASET SPACE" : "GEO SPACE"}
        </span>
        <h2>{space.name}</h2>
        <p>{space.description}</p>
        <a href={geoSpaceUrl(space.id)} target="_blank" rel="noreferrer">
          Explore in Geo <ArrowUpRight size={14} />
        </a>
      </div>
      <div className="metric-grid space-metrics">
        <button
          onClick={() => {
            setTab("members");
            setQuery("");
            setLimit(40);
          }}
        >
          <b>{space.memberCount ?? "—"}</b>
          <span>Members</span>
        </button>
        <button
          onClick={() => {
            setTab("editors");
            setQuery("");
            setLimit(40);
          }}
        >
          <b>{space.editorCount ?? "—"}</b>
          <span>Editors</span>
        </button>
        <button
          onClick={() => {
            setTab("proposals");
            setLimit(40);
          }}
        >
          <b>{proposals.length}</b>
          <span>Proposals</span>
        </button>
      </div>
      <div className="tabs" role="tablist" aria-label="Space sections">
        {(["members", "editors", "proposals", "activity"] as const).map((t) => (
          <button
            role="tab"
            aria-selected={tab === t}
            aria-controls={`space-panel-${space.id}`}
            id={`space-tab-${t}`}
            className={tab === t ? "active" : ""}
            key={t}
            onClick={() => {
              setTab(t);
              setQuery("");
              setLimit(40);
            }}
          >
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      <section
        className="space-content"
        role="tabpanel"
        id={`space-panel-${space.id}`}
        aria-labelledby={`space-tab-${tab}`}
      >
        {(tab === "members" || tab === "editors") && (
          <>
            <div className="space-roster-heading">
              <h3>{tab === "editors" ? "Space editors" : "Space members"}</h3>
              <input
                aria-label={`Search space ${tab}`}
                placeholder="Search by name…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(40);
                }}
              />
            </div>
            <p className="data-note">
              {roster.length} matching profiles. Role totals above are Geo
              account counts; one person can hold multiple accounts or both
              roles.
            </p>
            <div className="roster">
              {roster.slice(0, limit).map((c) => (
                <button key={c.id} onClick={() => onOpen("curator", c.id)}>
                  <Avatar curator={c} />
                  <span>
                    <b>{c.name}</b>
                    <small>
                      {tab === "editors" ? "Editor" : "Member"}
                      {c.identity !== "resolved"
                        ? " · Profile not yet resolved"
                        : ""}
                    </small>
                  </span>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
            {!roster.length && (
              <p className="reader-empty">
                No matching {tab} in the saved source.
              </p>
            )}
            <InfiniteScroll
              shown={limit}
              total={roster.length}
              step={40}
              noun={tab}
              onMore={setLimit}
            />
          </>
        )}
        {tab === "activity" && (
          <>
            <Timeline
              events={local.slice(0, limit)}
              snapshot={snapshot}
              onOpen={onOpen}
              showPeople
            />
            <InfiniteScroll
              shown={limit}
              total={local.length}
              step={40}
              noun="contributions"
              onMore={setLimit}
            />
          </>
        )}
        {tab === "proposals" && (
          <>
            <div className="compact-proposals">
              {proposals.slice(0, limit).map((p) => (
                <button key={p.id} onClick={() => onOpen("proposal", p.id)}>
                  <FileText size={18} />
                  <span>
                    {p.name}
                    <small>
                      {proposalState(p)} · {ago(p.createdAt)}
                    </small>
                  </span>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
            {!proposals.length && (
              <p className="reader-empty">
                No proposals recorded for this space.
              </p>
            )}
            <InfiniteScroll
              shown={limit}
              total={proposals.length}
              step={40}
              noun="proposals"
              onMore={setLimit}
            />
          </>
        )}
      </section>
      <p className="data-note">
        <Info size={14} />
        Members and editors are source roles. Proposals include all saved
        history; Activity follows your selected period.
      </p>
    </>
  );
}
function ProposalDetail({
  proposal: p,
  snapshot,
  onOpen,
}: {
  proposal: Proposal;
  snapshot: Snapshot;
  onOpen: (type: "space" | "curator" | "proposal", id: string) => void;
}) {
  const c = snapshot.curators.find((c) => c.accountIds.includes(p.accountId));
  const s = snapshot.spaces.find((s) => s.id === p.spaceId);
  return (
    <>
      <div className="proposal-detail-heading">
        <span className={`pill ${p.executedAt ? "observed" : "unknown"}`}>
          {proposalState(p)}
        </span>
        <h2>{p.name}</h2>
        <p>
          {s?.name ?? "Geo space"} · Version {p.version} · {p.mode} voting
        </p>
      </div>
      {c && (
        <button className="author-card" onClick={() => onOpen("curator", c.id)}>
          <Avatar curator={c} />
          <span>
            <small>PROPOSED BY</small>
            <b>{c.name}</b>
          </span>
          <ArrowUpRight size={16} />
        </button>
      )}
      <div className="metric-grid">
        <div>
          <b>{p.yes}</b>
          <span>Yes</span>
        </div>
        <div>
          <b>{p.no}</b>
          <span>No</span>
        </div>
        <div>
          <b>{p.abstain}</b>
          <span>Abstain</span>
        </div>
      </div>
      <ProposalChanges key={p.id} proposal={p} />
      <h3 className="section-title">Proposal timeline</h3>
      <dl className="facts">
        <div>
          <dt>Submitted</dt>
          <dd>{date(p.createdAt)}</dd>
        </div>
        <div>
          <dt>Voting starts</dt>
          <dd>{date(p.startsAt)}</dd>
        </div>
        <div>
          <dt>Voting ends</dt>
          <dd>{date(p.endsAt)}</dd>
        </div>
        <div>
          <dt>Executed</dt>
          <dd>{p.executedAt ? date(p.executedAt) : "Not observed"}</dd>
        </div>
      </dl>
      <h3 className="section-title">Actions in this version</h3>
      {p.actions.map((a, i) => (
        <div className="proposal-action" key={i}>
          <FileText size={17} />
          <div>
            <b>{a.type.replaceAll("_", " ").toLowerCase()}</b>
            {a.targetId && <code>{a.targetId}</code>}
            {a.contentUri && <code>{a.contentUri}</code>}
          </div>
        </div>
      ))}
      <a
        className="secondary full-width"
        href={geoProposalUrl(p.spaceId, p.id)}
        target="_blank"
        rel="noreferrer"
      >
        Open proposal in Geo
        <ExternalLink size={15} />
      </a>
      <p className="data-note">
        Tallies belong to version {p.version}. Atlas does not submit votes or
        change Geo permissions.
      </p>
      <details className="source-details">
        <summary>Source reference</summary>
        <code>{p.id}</code>
      </details>
    </>
  );
}
function ReviewDirectory({
  snapshot,
  annotations,
  activityIndex,
  canEdit,
  onOpen,
  onAssess,
  onQuickSave,
  onConflict,
  onImported,
}: {
  snapshot: Snapshot;
  annotations: Annotation[];
  /** All-history contributions by account, for the automatic status. */
  activityIndex: Map<string, Activity[]>;
  canEdit: boolean;
  onOpen: (id: string) => void;
  onAssess: (id: string) => void;
  onQuickSave: (a: Annotation) => void;
  onConflict: (message: string) => void;
  onImported: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const curatorsById = new Map(snapshot.curators.map((c) => [c.id, c]));
  const byId = new Map(annotations.map((a) => [a.curatorId, a]));
  const all = snapshot.curators
    .filter((c) => c.directory !== "archived")
    .map((c) => byId.get(c.id) ?? blankAnnotation(c.id));
  const rows = all
    .filter(
      (a) =>
        filter === "all" ||
        (filter === "conflicts" && a.conflicts.length) ||
        (filter === "risk" && a.riskState !== "none") ||
        (filter === "dormant" && normalizeStatus(a.status) === "dormant") ||
        (filter === "duplicate" &&
          normalizeStatus(a.status) === "duplicate") ||
        (filter === "new" && normalizeStatus(a.status) === "new") ||
        (filter === "follow-up" && a.review?.state === "follow-up") ||
        (filter === "due" &&
          a.review?.state !== "completed" &&
          !!a.review?.workflow?.dueAt &&
          Date.parse(a.review.workflow.dueAt) < Date.now()) ||
        (filter === "urgent" &&
          a.review?.state !== "completed" &&
          a.review?.workflow?.priority === "urgent"),
    )
    .filter((a) => {
      const c = curatorsById.get(a.curatorId);
      return (
        !query.trim() ||
        `${c?.name ?? ""} ${c?.accountIds.join(" ") ?? ""} ${a.review?.workflow?.owner ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      );
    })
    .sort(
      (a, b) =>
        b.conflicts.length - a.conflicts.length ||
        (curatorsById.get(a.curatorId)?.name ?? "").localeCompare(
          curatorsById.get(b.curatorId)?.name ?? "",
        ),
    );
  return (
    <div className="workspace-body review-directory">
      <div className="table-toolbar">
        <label className="field-search">
          <Search size={17} />
          <input
            aria-label="Search reviews"
            placeholder="Find a curator to review"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(60);
            }}
          />
        </label>
        <select
          aria-label="Filter reviews"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setLimit(60);
          }}
        >
          <option value="all">All assessments</option>
          <option value="follow-up">Saved for follow-up</option>
          <option value="due">Overdue reviews</option>
          <option value="urgent">Urgent reviews</option>
          <option value="new">Unreviewed</option>
          <option value="dormant">Marked dormant</option>
          <option value="duplicate">Marked duplicate or test</option>
          <option value="conflicts">Migration conflicts</option>
          <option value="risk">Risk assessments</option>
        </select>
        <a className="secondary" href="/api/reports/classifications">
          <ArrowDownToLine size={16} />
          Export CSV
        </a>
        <a
          className="secondary"
          href="/api/reports/classifications?format=json"
        >
          <ArrowDownToLine size={16} />
          Export JSON
        </a>
        <ReviewImport onImported={onImported} />
      </div>
      <p className="muted">
        Quick assessment: the observed status, then classification, stars and
        Geo team role, saved as you change them. Open a profile for notes,
        sources and follow-up. {annotations.length.toLocaleString()} saved
        assessments · {annotations.filter((a) => a.conflicts.length).length}{" "}
        migration questions · {annotations.filter((a) => a.riskState !== "none").length}{" "}
        risk assessments.
      </p>
      <p className="data-note">
        {rows.length.toLocaleString()} matching records.
      </p>
      <div className="review-rows">
        {rows.slice(0, limit).map((a) => {
          const c = curatorsById.get(a.curatorId);
          if (!c) return null;
          return (
            <article className="review-row" key={a.curatorId}>
              <button className="review-person" onClick={() => onOpen(c.id)}>
                <Avatar curator={c} />
                <span>
                  <b>{c.name}</b>
                  <small>
                    {a.conflicts.length
                      ? a.conflicts[0]
                      : a.updatedAt
                        ? `Reviewed ${date(a.updatedAt)}`
                        : a.provenance.length
                          ? "Preserved workspace assessment"
                          : "Not yet classified"}
                  </small>
                </span>
              </button>
              <QuickAssessment
                curator={c}
                annotation={a}
                snapshot={snapshot}
                events={c.accountIds.flatMap((id) => activityIndex.get(id) ?? [])}
                canEdit={canEdit}
                compact
                onSaved={onQuickSave}
                onConflict={onConflict}
                onOpen={() => onAssess(c.id)}
              />
              {a.review?.workflow && (
                <span className="review-owner-context">
                  {a.review.workflow.owner || "Unassigned"}
                  <small>
                    {a.review.workflow.priority}
                    {a.review.workflow.dueAt
                      ? ` · due ${date(a.review.workflow.dueAt)}`
                      : ""}
                  </small>
                </span>
              )}
              <button
                className="icon-button"
                aria-label={`Open ${c.name}`}
                onClick={() => onOpen(c.id)}
              >
                <ArrowUpRight size={17} />
              </button>
            </article>
          );
        })}
      </div>
      {!rows.length && (
        <Empty title="No assessments match">
          Try another curator or review filter.
        </Empty>
      )}
      <InfiniteScroll
        shown={limit}
        total={rows.length}
        step={60}
        noun="assessments"
        onMore={setLimit}
      />
    </div>
  );
}
function ReviewImport({ onImported }: { onImported: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [payload, setPayload] = useState<any>(null);
  const [preview, setPreview] = useState<{
    ready: number;
    unchanged: number;
    conflicts: string[];
    unknown: string[];
    applied: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function inspect(file: File | undefined) {
    if (!file) return;
    setError("");
    setPayload(null);
    setPreview(null);
    setBusy(true);
    try {
      if (file.size > 31000000)
        throw new Error("Choose a JSON export smaller than 31 MB.");
      const value = JSON.parse(await file.text());
      const result = await api<any>("/reviews/import", {
        method: "POST",
        body: JSON.stringify({ ...value, dryRun: true }),
      });
      setPayload(value);
      setPreview(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  async function apply() {
    setBusy(true);
    try {
      const result = await api<any>("/reviews/import", {
        method: "POST",
        body: JSON.stringify({ ...payload, dryRun: false }),
      });
      setPreview(result);
      setPayload(null);
      onImported();
    } catch (e) {
      setError((e as Error).message);
      onImported();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <input
        hidden
        ref={input}
        type="file"
        accept="application/json,.json"
        onChange={(e) => inspect(e.target.files?.[0])}
      />
      <button
        className="secondary"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <ArrowDownToLine size={16} />
        Import JSON
      </button>
      {(preview || error) && (
        <TraceDialog
          title="Import preview"
          onClose={() => {
            if (!busy) {
              setPreview(null);
              setError("");
            }
          }}
        >
          <div className="detail-body">
            <h2>Review the import.</h2>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {preview && (
              <>
                <p>
                  {preview.ready} changed records · {preview.unchanged}{" "}
                  unchanged · {preview.conflicts.length} conflicts ·{" "}
                  {preview.unknown.length} unknown IDs.
                </p>
                <p>
                  Conflicting or unknown records are skipped. Each applied
                  assessment receives an audit entry; original annotation
                  sources are retained.
                </p>
                {payload ? (
                  <button
                    className="primary full-width"
                    onClick={apply}
                    disabled={busy || !preview.ready}
                  >
                    {busy ? "Importing…" : `Apply ${preview.ready} assessments`}
                  </button>
                ) : (
                  <p>{preview.applied} assessments applied.</p>
                )}
              </>
            )}
          </div>
        </TraceDialog>
      )}
    </>
  );
}

export {
  Avatar,
  IconButton,
  api,
  date,
  ago,
  download,
  Empty,
  eventIcon,
  SpaceDirectory,
  CuratorDirectory,
  ProposalDirectory,
  Timeline,
  SpaceDetail,
  ProposalDetail,
  ReviewDirectory,
  ReviewImport,
};
