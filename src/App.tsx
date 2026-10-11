import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  ChevronRight,
  Clock3,
  Compass,
  FileText,
  Globe2,
  HeartPulse,
  Info,
  Layers3,
  List,
  Loader2,
  LockKeyhole,
  MessageSquareQuote,
  PanelLeft,
  Pin,
  Plus,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  Avatar,
  api,
  ago,
  date,
  Empty,
  eventIcon,
  IconButton,
  SpaceDirectory,
  ProposalDirectory,
  SpaceDetail,
  ProposalDetail,
  ReviewDirectory,
} from "./DataViews";
import ActivityWorkspace, {
  CuratorAchievements,
  SpaceHealth,
  type AnalyticsView,
} from "./ActivityWorkspace";
import { snapshotTime, validEvents } from "../shared/analytics";
import CuratorDirectory from "./CuratorDirectory";
import ContributionStory from "./ContributionStory";
import ProfilePage, { type ProfileTab } from "./ProfilePage";
import GlobeMap from "./GlobeMap";
import DebatesPage from "./DebatesPage";
import { recordVisit } from "./visits";
import type { PeopleGroup } from "../shared/seasons";
import { matchesCurator } from "../shared/curator-context";
import TraceDialog from "./TraceDialog";
import InfiniteScroll from "./InfiniteScroll";
import { fetchWorld, takePreloadedSnapshot } from "./snapshotPreload";
import Login from "./auth/Login";
import { clearLoginIntent, pendingLoginMode } from "./auth/intent";
import { Assessment, CompletedReview } from "./TraceReview";
import {
  activityLabel,
  citationKey,
  curatorActivity,
  emptyReview,
  eventSpaces,
  indexActivity,
  proposalEvent,
  reviewReason,
  traceGroups,
} from "../shared/trace";
import {
  blankAnnotation,
  normalizeStatus,
  STATUS,
  type Activity,
  type Annotation,
  type Curator,
  type ReviewCitation,
  type Session,
  type Snapshot,
} from "../shared/model";
import { geoSpaceUrl, geoProposalUrl } from "../shared/spaces";

type View =
  | "trace"
  | "season-1"
  | "season-2"
  | "geo-contributors"
  | "debates"
  | "map"
  | "spaces"
  | "proposals"
  | "reports"
  | AnalyticsView;
type Detail = { type: "space" | "proposal"; id: string } | null;
const caseCode = (c: Curator) => `AT–${c.id.slice(-8).toUpperCase()}`;
const viewTitle: Record<View, string> = {
  trace: "Curator reviews",
  "season-1": "Season 1 curators",
  "season-2": "Season 2 curators",
  "geo-contributors": "Geo contributors",
  debates: "Debates",
  map: "Map",
  changes: "What changed?",
  governance: "Governance",
  spaces: "Spaces",
  proposals: "Proposals",
  activity: "Activity",
  reports: "Team assessments",
};
const viewDescription: Partial<Record<View, string>> = {
  "season-1": "Curators who joined Geo before 15 August 2026.",
  "season-2": "Curators who joined Geo from 15 August 2026.",
  "geo-contributors":
    "People on Geo's own team: the public Geo team list, plus assigned Geo roles for signed-in editors.",
  debates:
    "Every recorded Geo debate: who took part, their stance, and how the claim is voted.",
  map: "Curators placed by the location on their Geo profile.",
  spaces: "Canonical spaces and dataset commons, and the people sustaining them.",
  reports: "Classify, rate and flag people in one line each; open a profile for notes and sources.",
};
/** Older links still open #curators, #health and #milestones: the first season
 * page, the Spaces page on its health tab, and the Activity overview. */
const ROUTE_ALIASES: Record<string, View> = {
  curators: "season-1",
  health: "spaces",
  milestones: "activity",
};
const routeView = (route: string): View | null =>
  ROUTE_ALIASES[route] ??
  (Object.hasOwn(viewTitle, route) ? (route as View) : null);
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
/** The three people pages and the group each one shows. */
const PEOPLE_GROUPS: Partial<Record<View, PeopleGroup>> = {
  "season-1": "s1",
  "season-2": "s2",
  "geo-contributors": "geo",
};
const PEOPLE_VIEWS = new Set<View>(Object.keys(PEOPLE_GROUPS) as View[]);

export default function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [error, setError] = useState("");
  const [session, setSession] = useState<Session>({ role: "visitor" }),
    [db, setDb] = useState("checking");
  const [annotations, setAnnotations] = useState<Annotation[]>([]),
    [reviewsReady, setReviewsReady] = useState(false),
    [reviewError, setReviewError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Annotation>>({}),
    [tabs, setTabs] = useState<string[]>([]),
    [selected, setSelected] = useState("");
  const [directorySkill, setDirectorySkill] = useState("");
  const [directorySpace, setDirectorySpace] = useState("");
  const [directoryRequest, setDirectoryRequest] = useState(0);
  const [view, setView] = useState<View>(() => {
      const route = window.location.hash.slice(1);
      if (route.startsWith("curator/")) return "trace";
      const mapped = routeView(route);
      return mapped && mapped !== "reports" && mapped !== "trace"
        ? mapped
        : "activity";
    }),
    [queueOpen, setQueueOpen] = useState(() => window.innerWidth > 900),
    [queueFilter, setQueueFilter] = useState("open"),
    [queueQuery, setQueueQuery] = useState(""),
    [queueLimit, setQueueLimit] = useState(60);
  const [days, setDays] = useState(90),
    [scope, setScope] = useState("all"),
    [mode, setMode] = useState<ProfileTab>("overview"),
    [spacesTab, setSpacesTab] = useState<"directory" | "health">(() =>
      window.location.hash === "#health" ? "health" : "directory",
    );
  const [source, setSource] = useState<{
      event: Activity;
      citation?: ReviewCitation;
    } | null>(null),
    [detail, setDetail] = useState<Detail>(null);
  const [login, setLogin] = useState<"curator" | "editor" | null>(
      pendingLoginMode,
    ),
    [coverage, setCoverage] = useState(false),
    [assessment, setAssessment] = useState(false),
    [completion, setCompletion] = useState<Annotation | null>(null);
  const [searchOpen, setSearchOpen] = useState(false),
    [search, setSearch] = useState(""),
    [toast, setToast] = useState("");
  const sessionRef = useRef(session);
  const profileCanvas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    profileCanvas.current?.scrollTo({ top: 0 });
  }, [mode, selected]);
  sessionRef.current = session;
  const editor = session.role === "editor";
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 900px)");
    const collapse = () => {
      if (narrow.matches) setQueueOpen(false);
    };
    narrow.addEventListener("change", collapse);
    return () => {
      narrow.removeEventListener("change", collapse);
    };
  }, []);
  const refresh = useCallback(async () => {
    try {
      setSnapshot(await (takePreloadedSnapshot() ?? fetchWorld()));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  const refreshReviews = useCallback(async () => {
    const identity = sessionRef.current.userId;
    try {
      const rows = await api<Annotation[]>("/reviews");
      if (
        sessionRef.current.role === "editor" &&
        sessionRef.current.userId === identity
      ) {
        setAnnotations(rows);
        setReviewsReady(true);
        setReviewError("");
      }
    } catch (e) {
      if (sessionRef.current.role === "editor") {
        setReviewError((e as Error).message);
        setReviewsReady(false);
      }
    }
  }, []);
  useEffect(() => {
    refresh();
    api<Session>("/session")
      .then(setSession)
      .catch(() => {});
    const health = () =>
      api<{ database: string }>("/health")
        .then((r) => setDb(r.database))
        .catch(() => setDb("unavailable"));
    health();
    // A tab in the background skips polls and catches up when it is shown again.
    const poll = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      refresh();
      health();
    }, 60000);
    const shown = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", shown);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", shown);
    };
  }, [refresh]);
  useEffect(() => {
    setReviewsReady(false);
    setDrafts({});
    setAnnotations([]);
    setAssessment(false);
    setCompletion(null);
    setSource(null);
    if (editor) refreshReviews();
    else if (view === "reports") setView("trace");
  }, [session.role, session.userId]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  // Page-view counts for the editors' visit statistics: the page name only.
  useEffect(() => {
    if (snapshot) recordVisit(view === "trace" ? "curator" : view);
  }, [view, selected, !!snapshot]);
  const byId = useMemo(
    () => new Map(snapshot?.curators.map((c) => [c.id, c]) ?? []),
    [snapshot],
  );
  const annotationById = useMemo(
    () => new Map(annotations.map((a) => [a.curatorId, a])),
    [annotations],
  );
  const activityIndex = useMemo(
    () => (snapshot ? indexActivity(snapshot) : new Map<string, Activity[]>()),
    [snapshot],
  );
  const recent = useMemo(
    () =>
      snapshot
        ? validEvents(snapshot.activities, snapshotTime(snapshot)).filter(
            (e) =>
              !days ||
              Date.parse(e.occurredAt) >
                snapshotTime(snapshot) - days * 86400000,
          )
        : [],
    [snapshot, days],
  );
  const observedCounts = useMemo(
    () =>
      new Map(
        (snapshot?.curators ?? []).map((c) => [
          c.id,
          curatorActivity(
            c,
            activityIndex,
            days,
            snapshot ? snapshotTime(snapshot) : Date.now(),
          ).length,
        ]),
      ),
    [snapshot, activityIndex, days],
  );
  const ordered = useMemo(
    () =>
      [...(snapshot?.curators ?? [])].sort((a, b) => {
        if (editor) {
          const aa = annotationById.get(a.id),
            bb = annotationById.get(b.id);
          const priority = (n?: Annotation) =>
            n?.conflicts.length
              ? 3
              : n?.review?.state === "follow-up"
                ? 2
                : n?.riskState === "suspected"
                  ? 1
                  : 0;
          const diff = priority(bb) - priority(aa);
          if (diff) return diff;
        }
        return (
          (observedCounts.get(b.id) ?? 0) - (observedCounts.get(a.id) ?? 0) ||
          a.name.localeCompare(b.name) ||
          a.id.localeCompare(b.id)
        );
      }),
    [snapshot, editor, annotationById, observedCounts],
  );
  const queueCandidates = useMemo(
    () =>
      ordered.filter((c) =>
        editor
          ? c.directory !== "archived"
          : (c.directory ?? "listed") === "listed",
      ),
    [ordered, editor],
  );
  const queue = useMemo(
    () =>
      queueCandidates.filter(
        (c) =>
          (!editor ||
            (annotationById.get(c.id)?.review?.state === "completed") ===
              (queueFilter === "completed")) &&
          matchesCurator(c, queueQuery),
      ),
    [queueCandidates, editor, annotationById, queueFilter, queueQuery],
  );
  const completedCount = annotations.filter(
    (a) =>
      a.review?.state === "completed" &&
      queueCandidates.some((c) => c.id === a.curatorId),
  ).length;
  const curator = byId.get(selected);
  const localEvents = useMemo(
    () =>
      curator && snapshot
        ? curatorActivity(curator, activityIndex, days, snapshotTime(snapshot))
        : [],
    [curator, snapshot, activityIndex, days],
  );
  const groups = useMemo(
    () =>
      curator && snapshot ? traceGroups(curator, snapshot, localEvents) : [],
    [curator, snapshot, localEvents],
  );
  const scopedGroups = useMemo(
    () => (scope === "all" ? groups : groups.filter((g) => g.id === scope)),
    [groups, scope],
  );
  const scopedEvents = useMemo(
    () => (scope === "all" ? localEvents : (scopedGroups[0]?.events ?? [])),
    [localEvents, scopedGroups, scope],
  );
  const currentAnnotation = curator
    ? annotationById.get(curator.id)
    : undefined;
  const draft = curator
    ? (drafts[curator.id] ?? {
        ...(currentAnnotation ?? blankAnnotation(curator.id)),
        review: currentAnnotation?.review ?? {
          ...emptyReview(),
          windowDays: days,
          scope,
          snapshotAt: snapshot?.fetchedAt ?? null,
        },
      })
    : null;
  const pins = draft?.review?.citations ?? [];
  const canEdit = editor && reviewsReady && db === "ready";
  const dirty = useMemo(
    () =>
      Object.values(drafts).some(
        (d) =>
          !same(
            d,
            annotationById.get(d.curatorId) ?? blankAnnotation(d.curatorId),
          ),
      ),
    [drafts, annotationById],
  );
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  const openCurator = useCallback((id: string, updateHash = true) => {
    setTabs((t) => (t.includes(id) ? t : [...t, id]));
    setSelected(id);
    setView("trace");
    setScope("all");
    setSource(null);
    setDetail(null);
    setAssessment(false);
    setCompletion(null);
    setSearchOpen(false);
    if (window.innerWidth <= 900) setQueueOpen(false);
    if (
      updateHash &&
      window.location.hash !== `#curator/${encodeURIComponent(id)}`
    )
      window.history.pushState(null, "", `#curator/${encodeURIComponent(id)}`);
  }, []);
  const openDetail = (type: "space" | "curator" | "proposal", id: string) => {
    if (type === "curator") openCurator(id);
    else {
      setDetail({ type, id });
      setSearchOpen(false);
    }
  };
  const byIdRef = useRef(byId);
  byIdRef.current = byId;
  useEffect(() => {
    if (!snapshot) return;
    const read = () => {
      const directory =
        window.location.hash === "#retention"
          ? "activity"
          : window.location.hash.slice(1);
      const mapped = directory ? routeView(directory) : "activity";
      if (mapped && mapped !== "trace") {
        setView(
          mapped === "reports" && sessionRef.current.role !== "editor"
            ? "season-1"
            : mapped,
        );
        if (mapped === "spaces")
          setSpacesTab(directory === "health" ? "health" : "directory");
        setSource(null);
        setDetail(null);
        return;
      }
      let id = "";
      const match = window.location.hash.match(
        /^#(curator|space|proposal)\/(.+)$/,
      );
      try {
        id = decodeURIComponent(match?.[2] ?? "");
      } catch {
        setToast("That record link is not valid.");
        return;
      }
      if (match?.[1] === "curator") {
        if (byIdRef.current.has(id)) openCurator(id, false);
        else setToast("That curator is not in the current source snapshot.");
      } else if (match)
        setDetail({ type: match[1] as "space" | "proposal", id });
    };
    read();
    window.addEventListener("hashchange", read);
    window.addEventListener("popstate", read);
    return () => {
      window.removeEventListener("hashchange", read);
      window.removeEventListener("popstate", read);
    };
  }, [!!snapshot, openCurator]);
  useEffect(() => {
    if (
      !selected &&
      ordered.length &&
      view === "trace" &&
      !window.location.hash.startsWith("#curator/")
    )
      openCurator(ordered[0].id, false);
  }, [ordered, selected, view, openCurator]);
  useEffect(() => {
    setQueueLimit(60);
  }, [queueFilter, queueQuery]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      if (
        (e.target as HTMLElement).closest(
          "input,textarea,select,[contenteditable]",
        ) ||
        document.querySelector("dialog[open]")
      )
        return;
      if (e.key === "Escape") {
        setSource(null);
        if (window.innerWidth <= 900) setQueueOpen(false);
      }
      if (!e.ctrlKey && !e.metaKey && (e.key === "j" || e.key === "k")) {
        const index = queue.findIndex((c) => c.id === selected);
        const next =
          queue[
            Math.max(
              0,
              Math.min(queue.length - 1, index + (e.key === "j" ? 1 : -1)),
            )
          ];
        if (next) {
          e.preventDefault();
          openCurator(next.id);
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [queue, selected, openCurator]);
  const updateDraft = (a: Annotation) =>
    setDrafts((d) => ({ ...d, [a.curatorId]: a }));
  const attach = (event: Activity) => {
    if (!draft || !curator || !canEdit) return;
    if (!event.accountId || !curator.accountIds.includes(event.accountId)) {
      setToast("Open this source’s author to attach it to their review.");
      return;
    }
    const review = draft.review ?? emptyReview();
    if (
      review.citations.some((c) => citationKey(c.event) === citationKey(event))
    )
      return;
    if (review.citations.length >= 100) {
      setToast("A review can contain up to 100 source references.");
      return;
    }
    const proposal =
      event.version == null
        ? undefined
        : snapshot?.proposals.find(
            (p) => p.id === event.sourceId && p.version === event.version,
          );
    const existingCapture = currentAnnotation?.review?.citations.find(
      (c) => citationKey(c.event) === citationKey(event),
    );
    updateDraft({
      ...draft,
      review: {
        ...review,
        state: review.state === "completed" ? "open" : review.state,
        citations: [
          ...review.citations,
          existingCapture ?? {
            number: review.nextCitationNumber,
            event,
            ...(proposal ? { proposal } : {}),
            capturedAt: new Date().toISOString(),
            snapshotAt: snapshot?.fetchedAt ?? null,
          },
        ],
        nextCitationNumber:
          review.nextCitationNumber + (existingCapture ? 0 : 1),
        windowDays: days,
        scope,
        snapshotAt: snapshot?.fetchedAt ?? null,
      },
    });
    setToast("Source added. Save the assessment to keep it with your review.");
  };
  const saved = (a: Annotation) => {
    if (sessionRef.current.role !== "editor") return;
    setAnnotations((rows) => [
      ...rows.filter((r) => r.curatorId !== a.curatorId),
      a,
    ]);
    setDrafts((d) => {
      const next = { ...d };
      delete next[a.curatorId];
      return next;
    });
    setAssessment(false);
    setCompletion(a);
    setToast(
      a.review?.state === "completed"
        ? "Review completed and saved."
        : "Assessment saved for follow-up.",
    );
  };
  /** A quick assessment saved: keep the row, and rebase any unsaved notes
   * draft onto the new revision so nothing typed is lost. */
  const quickSaved = (a: Annotation) => {
    if (sessionRef.current.role !== "editor") return;
    setAnnotations((rows) => [
      ...rows.filter((r) => r.curatorId !== a.curatorId),
      a,
    ]);
    setDrafts((d) => {
      const draft = d[a.curatorId];
      if (!draft) return d;
      return {
        ...d,
        [a.curatorId]: {
          ...draft,
          revision: a.revision,
          status: a.status,
          tier: a.tier,
          rating: a.rating,
          internalRole: a.internalRole,
          updatedAt: a.updatedAt,
          updatedBy: a.updatedBy,
        },
      };
    });
  };
  const quickConflict = (message: string) => {
    setToast(message);
    void refreshReviews();
  };
  const nextReview = () => {
    setCompletion(null);
    const next = ordered.find(
      (c) =>
        c.id !== selected &&
        annotationById.get(c.id)?.review?.state !== "completed",
    );
    if (next) openCurator(next.id);
    else setToast("No other open reviews.");
  };
  const sourceInScope = (id: string) => {
    if (groups.some((g) => g.id === id)) {
      setScope(id);
      setMode("activity");
      setSource(null);
    } else if (id !== "unattributed") openDetail("space", id);
  };
  const navigate = (v: View) => {
    if (PEOPLE_VIEWS.has(v)) {
      setDirectorySkill("");
      setDirectorySpace("");
    }
    if (v === "spaces" && view !== "spaces") setSpacesTab("directory");
    setView(v);
    if (v !== "trace" && window.location.hash !== `#${v}`)
      window.history.pushState(null, "", `#${v}`);
    setSource(null);
    if (window.innerWidth <= 900) setQueueOpen(false);
  };
  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!snapshot)
      return { curators: [], spaces: [], proposals: [], events: [] };
    return {
      curators: ordered.filter((c) => matchesCurator(c, q)).slice(0, 8),
      spaces: q
        ? snapshot.spaces
            .filter((s) => s.name.toLowerCase().includes(q))
            .slice(0, 5)
        : [],
      proposals: q
        ? snapshot.proposals
            .filter((p) => `${p.name} ${p.id}`.toLowerCase().includes(q))
            .slice(0, 5)
        : [],
      events:
        q.length >= 2
          ? snapshot.activities
              .filter((e) =>
                `${e.title} ${e.sourceId}`.toLowerCase().includes(q),
              )
              .slice(0, 6)
          : [],
    };
  }, [search, snapshot, ordered]);
  if (!snapshot)
    return (
      <div className="startup">
        <span className="wordmark">
          Atlas <small>Curator intelligence</small>
        </span>
        {error ? (
          <>
            <h1>Source history is unavailable.</h1>
            <p>{error}</p>
            <button className="primary" onClick={refresh}>
              Retry loading Atlas
            </button>
          </>
        ) : (
          <>
            <Loader2 className="spin" size={26} />
            <h1>Opening Atlas.</h1>
            <p>Loading curators and source history…</p>
          </>
        )}
      </div>
    );
  const review = draft?.review ?? emptyReview();
  const windowControls = (
    <>
      <button className="coverage-button" onClick={() => setCoverage(true)}>
        <i />
        {snapshot.coverage.some((c) => c.state !== "complete")
          ? "Partial history"
          : "Source coverage"}
        <Info size={13} />
      </button>
      <select
        className="date-window"
        aria-label="Activity time window"
        value={days}
        onChange={(e) => setDays(Number(e.target.value))}
      >
        {[
          [7, "Last 7 days"],
          [30, "Last 30 days"],
          [90, "Last 90 days"],
          [180, "Last 6 months"],
          [365, "Last year"],
          [0, "All available history"],
        ].map(([v, label]) => (
          <option value={v} key={v}>
            {label}
          </option>
        ))}
      </select>
    </>
  );
  return (
    <div
      className={`atlas-trace product-workspace ${view === "trace" ? "profile-shell" : "directory-shell"} ${editor ? "is-editor" : "is-visitor"} ${queueOpen ? "queue-open" : "queue-collapsed"}`}
    >
      <header className="appbar">
        <div className="app-brand">
          <button
            className="icon-button"
            aria-label="Toggle review queue"
            aria-expanded={queueOpen}
            onClick={() => setQueueOpen((v) => !v)}
          >
            <PanelLeft size={17} />
          </button>
          <button className="wordmark" onClick={() => navigate("activity")}>
            Atlas <small>Curator intelligence</small>
          </button>
        </div>
        <div className="app-location">
          {editor ? <LockKeyhole size={13} /> : <Globe2 size={13} />}
          <span>
            {view === "trace" && !editor ? "Curator explorer" : viewTitle[view]}
          </span>
          <span className="app-slash">/</span>
          <strong>
            {curator && view === "trace" ? curator.name : "Geo community"}
          </strong>
        </div>
        <div className="app-actions">
          <button
            className="search-launch"
            aria-label="Search Atlas"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={16} />
            <kbd>⌘ K</kbd>
          </button>
          <button
            className={`sync-status ${error || db === "unavailable" ? "offline" : ""}`}
            onClick={() => setCoverage(true)}
          >
            <i />
            {error ? "Refresh failed" : `Snapshot ${ago(snapshot.fetchedAt)}`}
          </button>
          <button
            className="account-button"
            onClick={() => setLogin(editor ? "editor" : "curator")}
          >
            <span className="reviewer-avatar">
              {editor ? <ShieldCheck size={14} /> : <Users size={14} />}
            </span>
            <span>
              {editor
                ? "Editor"
                : session.role === "curator"
                  ? "Curator"
                  : "Sign in"}
            </span>
          </button>
        </div>
      </header>
      <div className="workspace">
        {queueOpen && (
          <button
            className="queue-scrim"
            aria-label="Close review queue"
            onClick={() => setQueueOpen(false)}
          />
        )}
        <aside className="review-queue" aria-label="Curator queue">
          <div className="queue-heading">
            <h1>{editor ? "Reviews" : "People"}</h1>
            <IconButton
              label="About the review workspace"
              onClick={() => setCoverage(true)}
            >
              <Info size={14} />
            </IconButton>
          </div>
          {editor ? (
            <div className="queue-filter">
              <button
                className={queueFilter === "open" ? "active" : ""}
                onClick={() => setQueueFilter("open")}
              >
                Open <span>{queueCandidates.length - completedCount}</span>
              </button>
              <button
                className={queueFilter === "completed" ? "active" : ""}
                onClick={() => setQueueFilter("completed")}
              >
                Completed <span>{completedCount}</span>
              </button>
            </div>
          ) : (
            <p className="queue-description">
              People behind the knowledge.
              <br />
              {queueCandidates.length.toLocaleString()}{" "}
              {editor ? "review records" : "directory records"}.
            </p>
          )}
          <label className="queue-search">
            <Search size={14} />
            <input
              type="search"
              aria-label="Filter reviews"
              placeholder={editor ? "Find a review…" : "Find a curator…"}
              value={queueQuery}
              onChange={(e) => setQueueQuery(e.target.value)}
            />
          </label>
          {editor && reviewError && (
            <div className="queue-error" role="alert">
              Reviews unavailable.
              <button onClick={refreshReviews}>Retry</button>
            </div>
          )}
          <div className="queue-list">
            {queue.slice(0, queueLimit).map((c) => {
              const a = annotationById.get(c.id);
              return (
                <button
                  className={`case-entry ${selected === c.id && view === "trace" ? "active" : ""}`}
                  key={c.id}
                  onClick={() => openCurator(c.id)}
                  aria-current={
                    selected === c.id && view === "trace" ? "true" : undefined
                  }
                >
                  <Avatar curator={c} />
                  <span>
                    <strong>{c.name}</strong>
                    <small>
                      {editor
                        ? reviewsReady
                          ? reviewReason(a)
                          : "Loading assessment…"
                        : (c.profileContext?.topic ??
                          (c.identity === "resolved"
                            ? "Geo curator"
                            : "Unresolved identity"))}
                    </small>
                    <em>
                      {editor && a
                        ? STATUS[normalizeStatus(a.status)].label
                        : `${c.skills.length} skills`}
                      {drafts[c.id]
                        ? " · UNSAVED"
                        : editor && a?.review?.state === "completed"
                          ? " · COMPLETED"
                          : ""}
                    </em>
                  </span>
                  <ChevronRight size={12} />
                </button>
              );
            })}
            {!queue.length && (
              <p className="queue-empty">
                No matching{" "}
                {queueFilter === "completed" ? "completed reviews" : "curators"}
                .
              </p>
            )}
            <InfiniteScroll
              shown={queueLimit}
              total={queue.length}
              step={60}
              noun={editor ? "reviews" : "curators"}
              onMore={setQueueLimit}
            />
          </div>
          <nav className="queue-nav" aria-label="Main navigation">
            {(
              [
                ["activity", List, "Activity"],
                ["season-1", Users, "Season 1 curators"],
                ["season-2", UserPlus, "Season 2 curators"],
                ["geo-contributors", BadgeCheck, "Geo contributors"],
                ["debates", MessageSquareQuote, "Debates"],
                ["map", Globe2, "Map"],
                ["changes", Compass, "What changed?"],
                ["governance", FileText, "Governance"],
                ["spaces", Layers3, "Spaces"],
                ...(editor
                  ? [["reports", ShieldCheck, "Team assessments"]]
                  : []),
              ] as const
            ).map(([v, Icon, label]) => (
              <button
                key={v as string}
                className={view === v ? "active" : ""}
                onClick={() => navigate(v as View)}
              >
                <Icon size={15} />
                {label as string}
                <ArrowUpRight size={12} />
              </button>
            ))}
          </nav>
          {view !== "trace" && (
            <div className="workspace-discover">
              <span className="small-label">Explore a space</span>
              {snapshot.spaces
                .filter((s) => s.kind === "canonical")
                .slice(0, 6)
                .map((space) => (
                  <button
                    key={space.id}
                    className={directorySpace === space.id ? "active" : ""}
                    onClick={() => {
                      navigate(PEOPLE_VIEWS.has(view) ? view : "season-1");
                      setDirectorySpace(space.id);
                      setDirectoryRequest((n) => n + 1);
                    }}
                  >
                    <i style={{ background: space.color }} />
                    <span>{space.name}</span>
                    <ChevronRight size={12} />
                  </button>
                ))}
              <p>Follow the people and their work across Geo.</p>
            </div>
          )}
          <div className="queue-bottom">
            <span className="small-label">Geo community workspace</span>
            <p>
              Explore the people.
              <br />
              Understand their contribution.
            </p>
            {!editor && (
              <button className="text-link" onClick={() => setLogin("editor")}>
                Editor workspace <ArrowRight size={13} />
              </button>
            )}
            <div className="keyboard-note">
              <kbd>J</kbd>
              <kbd>K</kbd> Move between curators
            </div>
          </div>
        </aside>
        <main className="workarea">
          <div className="document-tabs" aria-label="Open curator records">
            {tabs.map((id) => {
              const c = byId.get(id);
              if (!c) return null;
              return (
                <div
                  className={`document-tab ${id === selected && view === "trace" ? "active" : ""}`}
                  key={id}
                >
                  <button onClick={() => openCurator(id)}>
                    <Avatar curator={c} />
                    <span>{c.name}</span>
                    {drafts[id] && <i aria-label="Unsaved changes" />}
                  </button>
                  <button
                    className="close-tab"
                    aria-label={`Close ${c.name} tab`}
                    onClick={() => {
                      setTabs((t) => t.filter((v) => v !== id));
                      if (id === selected) {
                        const next = tabs.find((t) => t !== id);
                        if (next) openCurator(next);
                        else {
                          setSelected("");
                          setView("season-1");
                        }
                      }
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}
            <IconButton
              label="Open another curator"
              onClick={() => setSearchOpen(true)}
            >
              <Plus size={16} />
            </IconButton>
          </div>
          {error && (
            <div className="refresh-error" role="status">
              Showing the saved snapshot. {error}
              <button onClick={refresh}>Retry</button>
            </div>
          )}
          {view !== "trace" && (
            <section className="case-heading">
              <div className="profile-heading-main">
                <div>
                  <div className="case-kicker">
                    <span>Atlas / {viewTitle[view]}</span>
                  </div>
                  <h2>{viewTitle[view]}</h2>
                  <p>
                    {viewDescription[view] ??
                      "Explore the people and contributions shaping Geo."}
                  </p>
                </div>
              </div>
              <div className="case-heading-right">{windowControls}</div>
            </section>
          )}
          {view === "trace" && curator && draft ? (
            <>
              <section
                className={`workbench curator-workbench profile-workbench ${mode}-workbench ${source ? "reader-open" : ""}`}
                aria-label="Curator evidence workspace"
              >
                <div className="profile-scroll" ref={profileCanvas}>
                  <div className="profile-kicker case-kicker">
                    <button onClick={() => navigate("season-1")}>People</button>
                    <span>/</span>
                    <span>
                      {editor
                        ? reviewReason(currentAnnotation)
                        : "Profile & contributions"}
                    </span>
                    {editor && (
                      <span className="case-state">
                        {currentAnnotation?.review?.state === "completed"
                          ? "Completed"
                          : currentAnnotation?.review?.state === "follow-up"
                            ? "Follow-up"
                            : "Open review"}
                      </span>
                    )}
                    {curator.directory && curator.directory !== "listed" && (
                      <span className="case-state">
                        {curator.directory === "archived"
                          ? "Archived record"
                          : "Outside the main directory"}
                        {curator.duplicateOf && (
                          <button
                            className="text-button"
                            onClick={() => openCurator(curator.duplicateOf!)}
                          >
                            {" "}
                            Open linked profile
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                  <ProfilePage
                    key={curator.id}
                    curator={curator}
                    snapshot={snapshot}
                    allEvents={curator.accountIds.flatMap(
                      (id) => activityIndex.get(id) ?? [],
                    )}
                    firstObserved={
                      curator.accountIds
                        .map(
                          (id) => activityIndex.get(id)?.at(-1)?.occurredAt ?? null,
                        )
                        .filter((v): v is string => !!v)
                        .sort()[0] ?? null
                    }
                    tab={mode}
                    onTab={setMode}
                    editor={editor}
                    annotation={
                      editor && reviewsReady
                        ? (currentAnnotation ?? blankAnnotation(curator.id))
                        : undefined
                    }
                    canEdit={canEdit}
                    onQuickSave={quickSaved}
                    onConflict={quickConflict}
                    onAssess={() => setAssessment(true)}
                    onOpen={openDetail}
                    onSource={(event) => setSource({ event })}
                    onSkill={(skill) => {
                      setDirectorySkill(skill);
                      setView("season-1");
                      if (location.hash !== "#season-1")
                        history.pushState(null, "", "#season-1");
                    }}
                    controls={windowControls}
                    scopeControl={
                      <div className="scope-control">
                        <button
                          className={scope === "all" ? "active" : ""}
                          onClick={() => setScope("all")}
                        >
                          All spaces <span>{groups.length}</span>
                        </button>
                        <select
                          aria-label="Focus on a space"
                          value={scope}
                          onChange={(e) => setScope(e.target.value)}
                        >
                          <option value="all">Focus on a space</option>
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name} · {g.events.length}
                            </option>
                          ))}
                        </select>
                      </div>
                    }
                    panels={{
                      overview: (
                        <ContributionStory
                          key={`${curator.id}:${scope}:${days}`}
                          curator={curator}
                          snapshot={snapshot}
                          events={scopedEvents}
                          groups={groups}
                          days={days}
                          scope={scope}
                          onScope={(id) => {
                            setScope(id);
                            setSource(null);
                          }}
                          onSource={(event) => setSource({ event })}
                          onActivity={() => setMode("activity")}
                        />
                      ),
                      achievements: (
                        <CuratorAchievements
                          curator={curator}
                          snapshot={snapshot}
                          onSource={(event) => setSource({ event })}
                        />
                      ),
                      activity: (
                        <>
                          <div className="activity-list">
                            <EvidenceList
                              key={`${curator.id}:${scope}:${days}`}
                              events={scopedEvents}
                              snapshot={snapshot}
                              onSource={(event) => setSource({ event })}
                            />
                          </div>
                          <div className="scope-message">
                            <strong>
                              {scopedEvents.length.toLocaleString()} contributions
                            </strong>
                            <span>
                              {" "}
                              ·{" "}
                              {scope === "all"
                                ? "across available histories"
                                : (scopedGroups[0]?.name ?? "Selected space")}{" "}
                              · {days ? `${days} days` : "all available history"}
                            </span>
                          </div>
                        </>
                      ),
                    }}
                  />
                </div>
                {source && (
                  <SourceReader
                    source={source}
                    snapshot={snapshot}
                    onClose={() => setSource(null)}
                    onAttach={() => attach(source.event)}
                    attached={pins.some(
                      (c) => citationKey(c.event) === citationKey(source.event),
                    )}
                    canAttach={
                      canEdit &&
                      !!source.event.accountId &&
                      curator.accountIds.includes(source.event.accountId)
                    }
                    editor={editor}
                    onOpen={openDetail}
                  />
                )}
              </section>
              <section className="review-dock">
                <div className="dock-topline">
                  <div>
                    <Pin size={14} />
                    <strong>
                      {editor ? "Review sources" : "Explore the record"}
                    </strong>
                    {editor && <span>{pins.length} attached</span>}
                  </div>
                  <span>
                    {editor
                      ? drafts[curator.id]
                        ? "Unsaved changes · Save in assessment"
                        : currentAnnotation?.updatedAt
                          ? `Saved ${ago(currentAnnotation.updatedAt)}`
                          : "Private editor workspace"
                      : "Public facts · Private team assessments"}
                  </span>
                </div>
                <div className="dock-body">
                  <div className="evidence-tray">
                    {editor ? (
                      pins.length ? (
                        pins.map((p) => (
                          <span className="citation-chip" key={p.number}>
                            <button
                              onClick={() =>
                                setSource({ event: p.event, citation: p })
                              }
                            >
                              <b className="pin-number">{p.number}</b>
                              <span>{p.event.title || "Source record"}</span>
                            </button>
                            <button
                              aria-label={`Detach citation ${p.number}`}
                              disabled={!canEdit}
                              onClick={() =>
                                updateDraft({
                                  ...draft,
                                  review: {
                                    ...review,
                                    state:
                                      review.state === "completed"
                                        ? "open"
                                        : review.state,
                                    citations: pins.filter(
                                      (c) => c.number !== p.number,
                                    ),
                                  },
                                })
                              }
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))
                      ) : (
                        <span>
                          {!reviewsReady
                            ? "Loading private assessments…"
                            : db !== "ready"
                              ? "Database unavailable. Saved facts remain available."
                              : "Open a contribution and choose Save to review. Sources are optional context for your assessment."}
                        </span>
                      )
                    ) : (
                      <span>
                        Trace a curator’s contributions, memberships, and
                        proposals.
                      </span>
                    )}
                  </div>
                  {editor ? (
                    <div className="dock-actions">
                      {currentAnnotation?.updatedAt && (
                        <button
                          className="secondary saved-review"
                          onClick={() => setCompletion(currentAnnotation)}
                        >
                          Saved assessment
                        </button>
                      )}
                      <button
                        className="primary"
                        disabled={!canEdit}
                        onClick={() => setAssessment(true)}
                      >
                        Write assessment <ArrowRight size={15} />
                      </button>
                    </div>
                  ) : (
                    <button
                      className="primary"
                      onClick={() => setLogin("editor")}
                    >
                      Editor sign in <ArrowRight size={15} />
                    </button>
                  )}
                </div>
              </section>
            </>
          ) : (
            <div className="directory-content">
              {view === "trace" && (
                <Empty title="Select a curator">
                  <button
                    className="secondary"
                    onClick={() => setSearchOpen(true)}
                  >
                    Find a curator
                  </button>
                </Empty>
              )}
              {PEOPLE_VIEWS.has(view) && (
                <CuratorDirectory
                  key={`${view}:${directoryRequest}`}
                  snapshot={snapshot}
                  events={recent}
                  annotations={editor ? annotations : []}
                  editor={editor}
                  canEdit={canEdit}
                  group={PEOPLE_GROUPS[view]}
                  initialSkill={directorySkill}
                  initialSpace={directorySpace}
                  days={days}
                  onOpen={openCurator}
                  onAssess={(id) => {
                    openCurator(id);
                    setAssessment(true);
                  }}
                  onQuickSave={quickSaved}
                  onConflict={quickConflict}
                />
              )}
              {view === "debates" && (
                <DebatesPage
                  snapshot={snapshot}
                  days={days}
                  onOpen={openCurator}
                  onSpace={(id) => openDetail("space", id)}
                  onSource={(event) => setSource({ event })}
                />
              )}
              {view === "map" && (
                <GlobeMap snapshot={snapshot} onOpen={openCurator} />
              )}
              {view === "spaces" && (
                <>
                  <nav className="spaces-tabs" aria-label="Spaces sections">
                    <button
                      aria-current={spacesTab === "directory" ? "page" : undefined}
                      onClick={() => setSpacesTab("directory")}
                    >
                      <Layers3 size={14} />
                      Directory
                    </button>
                    <button
                      aria-current={spacesTab === "health" ? "page" : undefined}
                      onClick={() => setSpacesTab("health")}
                    >
                      <HeartPulse size={14} />
                      Space health
                    </button>
                  </nav>
                  {spacesTab === "health" ? (
                    <SpaceHealth
                      snapshot={snapshot}
                      days={days}
                      onSpace={(id) => openDetail("space", id)}
                      onCurator={openCurator}
                      onSource={(event) => setSource({ event })}
                    />
                  ) : (
                    <SpaceDirectory
                      snapshot={snapshot}
                      events={recent}
                      kind="all"
                      onOpen={(id) => openDetail("space", id)}
                    />
                  )}
                </>
              )}
              {view === "proposals" && (
                <ProposalDirectory
                  snapshot={snapshot}
                  days={days}
                  onOpen={(id) => openDetail("proposal", id)}
                />
              )}
              {(["activity", "changes", "governance"] as string[]).includes(
                view,
              ) && (
                <ActivityWorkspace
                  snapshot={snapshot}
                  days={days}
                  view={view as AnalyticsView}
                  editor={editor}
                  onDays={setDays}
                  onNavigate={navigate}
                  onCurator={openCurator}
                  onSource={(event) => setSource({ event })}
                  onProposal={(id) => openDetail("proposal", id)}
                  onCoverage={() => setCoverage(true)}
                  onReview={
                    canEdit
                      ? (id) => {
                          openCurator(id);
                          setAssessment(true);
                        }
                      : undefined
                  }
                />
              )}
              {view === "reports" &&
                editor &&
                (reviewsReady ? (
                  <ReviewDirectory
                    snapshot={snapshot}
                    annotations={annotations}
                    activityIndex={activityIndex}
                    canEdit={canEdit}
                    onOpen={openCurator}
                    onAssess={(id) => {
                      openCurator(id);
                      setAssessment(true);
                    }}
                    onQuickSave={quickSaved}
                    onConflict={quickConflict}
                    onImported={refreshReviews}
                  />
                ) : (
                  <Empty title="Private assessments unavailable">
                    <button className="secondary" onClick={refreshReviews}>
                      Retry loading reviews
                    </button>
                  </Empty>
                ))}
            </div>
          )}
        </main>
      </div>
      {source && view !== "trace" && (
        <TraceDialog title="Source record" onClose={() => setSource(null)}>
          <SourceReader
            source={source}
            snapshot={snapshot}
            onClose={() => setSource(null)}
            onAttach={() => {}}
            attached={false}
            canAttach={false}
            editor={editor}
            onOpen={openDetail}
          />
        </TraceDialog>
      )}
      {detail && (
        <TraceDialog
          title={detail.type === "space" ? "Space record" : "Proposal record"}
          onClose={() => setDetail(null)}
          className={`record-dialog ${detail.type === "space" ? "space-dialog" : "proposal-dialog"}`}
        >
          <div className="detail-body">
            {detail.type === "space" &&
              (snapshot.spaces.find((s) => s.id === detail.id) ? (
                <SpaceDetail
                  key={detail.id}
                  space={snapshot.spaces.find((s) => s.id === detail.id)!}
                  snapshot={snapshot}
                  events={recent}
                  onOpen={openDetail}
                  initialTab="members"
                />
              ) : (
                <>
                  <h2>Outside mapped spaces</h2>
                  <p>This Geo space is outside Atlas’s named space set.</p>
                  <code>{detail.id}</code>
                  <a
                    className="secondary"
                    href={geoSpaceUrl(detail.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open in Geo <ArrowUpRight size={14} />
                  </a>
                </>
              ))}
            {detail.type === "proposal" &&
              (snapshot.proposals.find((p) => p.id === detail.id) ? (
                <>
                  <ProposalDetail
                    proposal={snapshot.proposals.find(
                      (p) => p.id === detail.id,
                    )!}
                    snapshot={snapshot}
                    onOpen={openDetail}
                  />
                  <button
                    className="primary full-width"
                    onClick={() => {
                      const proposal = snapshot.proposals.find(
                        (p) => p.id === detail.id,
                      )!;
                      const author = snapshot.curators.find((c) =>
                        c.accountIds.includes(proposal.accountId),
                      );
                      const event =
                        snapshot.activities.find(
                          (e) =>
                            e.kind === "proposal" &&
                            e.sourceId === proposal.id &&
                            e.version === proposal.version,
                        ) ?? proposalEvent(proposal);
                      if (author) openCurator(author.id);
                      else {
                        setDetail(null);
                        setView("activity");
                      }
                      setSource({ event });
                    }}
                  >
                    Open proposal source <ArrowRight size={14} />
                  </button>
                </>
              ) : (
                <Empty title="Proposal version unavailable">
                  The source snapshot has not resolved this proposal.
                </Empty>
              ))}
          </div>
        </TraceDialog>
      )}
      {coverage && (
        <TraceDialog
          title="Source coverage"
          onClose={() => setCoverage(false)}
          className="record-dialog"
        >
          <div className="detail-body">
            <span className="eyebrow">{snapshot.network}</span>
            <h2>Keep the context.</h2>
            <p>
              Atlas reports observed source history. A missing observation does
              not establish inactivity, a dormant account, or online presence.
            </p>
            <dl className="facts">
              <div>
                <dt>Snapshot captured</dt>
                <dd>
                  {snapshot.fetchedAt
                    ? new Date(snapshot.fetchedAt).toUTCString()
                    : "Not available"}
                </dd>
              </div>
              <div>
                <dt>Review database</dt>
                <dd>{db}</dd>
              </div>
            </dl>
            {snapshot.coverage.map((c, i) => (
              <section className="coverage-record" key={i}>
                <h3>
                  {c.source}
                  <span>{c.state}</span>
                </h3>
                <p>{c.detail}</p>
              </section>
            ))}
            {snapshot.syncErrors.map((e, i) => (
              <p className="form-error" key={i}>
                {e}
              </p>
            ))}
            <button
              className="secondary"
              onClick={() => {
                refresh();
                setToast("Refreshing source snapshot…");
              }}
            >
              Refresh snapshot
            </button>
          </div>
        </TraceDialog>
      )}
      {login && (
        <TraceDialog
          title="Atlas sign in"
          onClose={() => {
            clearLoginIntent();
            setLogin(null);
          }}
          className="login-host"
        >
          <Login
            mode={login}
            session={session}
            onMode={setLogin}
            onClose={() => setLogin(null)}
            onSession={(s) => {
              setSession(s);
              setLogin(null);
            }}
          />
        </TraceDialog>
      )}
      {assessment && editor && curator && draft && (
        <Assessment
          key={curator.id}
          curator={curator}
          draft={draft}
          onChange={updateDraft}
          onClose={() => setAssessment(false)}
          onSaved={saved}
          onReload={async () => {
            const rows = await api<Annotation[]>("/reviews");
            setAnnotations(rows);
            setDrafts((d) => {
              const n = { ...d };
              delete n[curator.id];
              return n;
            });
          }}
          onSource={(p) => {
            setAssessment(false);
            setSource({ event: p.event, citation: p });
          }}
        />
      )}
      {completion && editor && byId.get(completion.curatorId) && (
        <CompletedReview
          curator={byId.get(completion.curatorId)!}
          annotation={completion}
          onClose={() => setCompletion(null)}
          onNext={nextReview}
          onEdit={() => {
            setCompletion(null);
            setAssessment(true);
          }}
        />
      )}
      {searchOpen && (
        <TraceDialog
          title="Search Atlas"
          onClose={() => setSearchOpen(false)}
          className="search-dialog"
        >
          <div className="search-head">
            <Search size={19} />
            <input
              autoFocus
              aria-label="Search all Atlas records"
              placeholder="Find a curator, space, or source…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="search-results">
            {searchResults.curators.map((c) => (
              <button
                className="search-result"
                key={c.id}
                onClick={() => openCurator(c.id)}
              >
                <Avatar curator={c} />
                <span>
                  <strong>{c.name}</strong>
                  <small>Curator · {caseCode(c)}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
            {searchResults.spaces.map((s) => (
              <button
                className="search-result"
                key={s.id}
                onClick={() => openDetail("space", s.id)}
              >
                <Layers3 size={18} />
                <span>
                  <strong>{s.name}</strong>
                  <small>{s.kind} space</small>
                </span>
              </button>
            ))}
            {searchResults.proposals.map((p) => (
              <button
                className="search-result"
                key={p.id}
                onClick={() => openDetail("proposal", p.id)}
              >
                <FileText size={18} />
                <span>
                  <strong>{p.name}</strong>
                  <small>Proposal · version {p.version}</small>
                </span>
              </button>
            ))}
            {searchResults.events.map((e) => (
              <button
                className="search-result"
                key={e.id}
                onClick={() => {
                  const c = snapshot.curators.find(
                    (c) => e.accountId && c.accountIds.includes(e.accountId),
                  );
                  if (c) openCurator(c.id);
                  else {
                    setSearchOpen(false);
                    setView("activity");
                  }
                  setTimeout(() => setSource({ event: e }), 0);
                }}
              >
                {eventIcon(e.kind)}
                <span>
                  <strong>{e.title}</strong>
                  <small>
                    {activityLabel[e.kind]} · {date(e.occurredAt)}
                  </small>
                </span>
              </button>
            ))}
            {Object.values(searchResults).every((r) => !r.length) && (
              <p className="search-empty">No matching source records.</p>
            )}
          </div>
          <footer className="search-foot">
            {snapshot.curators
              .filter((c) => (c.directory ?? "listed") === "listed")
              .length.toLocaleString()}{" "}
            directory records · {snapshot.spaces.length} spaces{" "}
            <span>Tab to navigate · Enter to open</span>
          </footer>
        </TraceDialog>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function EvidenceList({
  events,
  snapshot,
  onSource,
  showPeople = false,
}: {
  events: Activity[];
  snapshot: Snapshot;
  onSource: (e: Activity) => void;
  showPeople?: boolean;
}) {
  const [limit, setLimit] = useState(60);
  const authors = useMemo(
    () =>
      new Map(
        snapshot.curators.flatMap((c) =>
          c.accountIds.map((id) => [id, c] as const),
        ),
      ),
    [snapshot],
  );
  return (
    <div className="activity-section">
      <h3>
        Observed activity <span>{events.length.toLocaleString()} records</span>
      </h3>
      {events.slice(0, limit).map((e) => {
        const author = e.accountId ? authors.get(e.accountId) : null;
        return (
          <button
            className="reader-event"
            key={e.id}
            onClick={() => onSource(e)}
          >
            <span className="event-symbol">{eventIcon(e.kind)}</span>
            <span>
              <strong>{e.title || "Untitled source record"}</strong>
              <small>
                {showPeople ? `${author?.name ?? "Unresolved author"} · ` : ""}
                {activityLabel[e.kind]} ·{" "}
                {eventSpaces(e).length
                  ? eventSpaces(e)
                      .map(
                        (id) =>
                          snapshot.spaces.find((s) => s.id === id)?.name ??
                          "Outside mapped spaces",
                      )
                      .join(", ")
                  : "Space not attributed"}
              </small>
            </span>
            <time dateTime={e.occurredAt}>{date(e.occurredAt)}</time>
            <ArrowUpRight size={13} />
          </button>
        );
      })}
      {!events.length && (
        <Empty title="No activity observed in this window">
          This does not establish inactivity. Try a wider time window or another
          space.
        </Empty>
      )}
      <InfiniteScroll
        shown={limit}
        total={events.length}
        step={100}
        noun="source records"
        onMore={setLimit}
      />
    </div>
  );
}
function GlobalActivity({
  events,
  snapshot,
  onOpen,
}: {
  events: Activity[];
  snapshot: Snapshot;
  onOpen: (type: "space" | "curator" | "proposal", id: string) => void;
}) {
  const [kind, setKind] = useState("all"),
    [space, setSpace] = useState("all"),
    [source, setSource] = useState<Activity | null>(null);
  const filtered = events.filter(
    (e) =>
      (kind === "all" || e.kind === kind) &&
      (space === "all" || eventSpaces(e).includes(space)),
  );
  return (
    <div className="workspace-body">
      <div className="table-toolbar">
        <select
          aria-label="Activity kind"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="all">Every contribution type</option>
          {Object.entries(activityLabel).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label="Activity space"
          value={space}
          onChange={(e) => setSpace(e.target.value)}
        >
          <option value="all">All spaces</option>
          {snapshot.spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <EvidenceList
        key={`${kind}:${space}`}
        events={filtered}
        snapshot={snapshot}
        onSource={setSource}
        showPeople
      />
      {source && (
        <TraceDialog
          title="Activity source"
          onClose={() => setSource(null)}
          className="record-dialog"
        >
          <SourceReader
            source={{ event: source }}
            snapshot={snapshot}
            canAttach={false}
            attached={false}
            editor={false}
            onAttach={() => {}}
            onClose={() => setSource(null)}
            onOpen={(t, id) => {
              setSource(null);
              onOpen(t, id);
            }}
          />
        </TraceDialog>
      )}
    </div>
  );
}
function SourceReader({
  source,
  snapshot,
  onClose,
  onAttach,
  attached,
  canAttach,
  editor,
  onOpen,
}: {
  source: { event: Activity; citation?: ReviewCitation };
  snapshot: Snapshot;
  onClose: () => void;
  onAttach: () => void;
  attached: boolean;
  canAttach: boolean;
  editor: boolean;
  onOpen: (type: "space" | "curator" | "proposal", id: string) => void;
}) {
  const e = source.event,
    p =
      source.citation?.proposal ??
      snapshot.proposals.find(
        (p) => p.id === e.sourceId && p.version === e.version,
      );
  const author = snapshot.curators.find(
    (c) => e.accountId && c.accountIds.includes(e.accountId),
  );
  return (
    <aside className="source-reader" aria-label="Source record reader">
      <header className="reader-heading">
        <span>
          {source.citation
            ? `Attached source [${source.citation.number}]`
            : "Source record"}
        </span>
        <IconButton label="Close source reader" onClick={onClose}>
          <X size={17} />
        </IconButton>
      </header>
      <div className="reader-scroll">
        <div className="source-metadata">
          <span>
            {eventIcon(e.kind)}
            {activityLabel[e.kind]}
          </span>
          <time>{date(e.occurredAt)}</time>
        </div>
        <h2>{e.title || "Untitled source record"}</h2>
        {author && (
          <button
            className="reader-author"
            onClick={() => onOpen("curator", author.id)}
          >
            <Avatar curator={author} />
            <span>
              <strong>{author.name}</strong>
              <small>Attributed source account</small>
            </span>
            <ArrowUpRight size={14} />
          </button>
        )}
        <div className="source-highlight">
          <span>Observed source metadata</span>
          <p>
            {e.kind === "proposal"
              ? "Submitted a proposal"
              : e.kind === "edit"
                ? "Published an edit"
                : e.kind.includes("vote")
                  ? "Cast an observed vote"
                  : e.kind === "comment"
                    ? "Comment activity observed"
                    : e.kind === "debate"
                      ? `Took part in a Geo debate${e.stance ? `, ${e.stance === "supported" ? "supporting" : "opposing"} the claim` : ""}${e.target ? `: ${e.target}` : ""}. The date is when Geo recorded the debate, not necessarily when it took place`
                      : e.kind === "entity-vote" && e.vote?.kind === 1
                        ? "Took a position on a claim"
                        : "Ranking activity observed"}
            {e.version != null ? ` · version ${e.version}` : ""}.
          </p>
          <small>
            The snapshot contains source metadata. Read the original in Geo for
            its full content.
          </small>
        </div>
        <dl className="source-facts">
          <div>
            <dt>Observed at</dt>
            <dd>{new Date(e.occurredAt).toUTCString()}</dd>
          </div>
          <div>
            <dt>Attribution</dt>
            <dd>
              {e.attribution === "source" ? "Source account" : "Not resolved"}
            </dd>
          </div>
          <div>
            <dt>Source ID</dt>
            <dd>
              <code>{e.sourceId}</code>
            </dd>
          </div>
          <div>
            <dt>Event ID</dt>
            <dd>
              <code>{e.id}</code>
            </dd>
          </div>
          {e.accountId && (
            <div>
              <dt>Author account</dt>
              <dd>
                <code>{e.accountId}</code>
              </dd>
            </div>
          )}
        </dl>
        <h3>Space context</h3>
        {eventSpaces(e).length ? (
          eventSpaces(e).map((id) => (
            <button
              className="source-space"
              key={id}
              onClick={() => onOpen("space", id)}
            >
              <Layers3 size={15} />
              {snapshot.spaces.find((s) => s.id === id)?.name ??
                `Geo space ${id.slice(0, 8)}…`}
              <ArrowUpRight size={13} />
            </button>
          ))
        ) : (
          <p className="unknown-box">
            The source has not attributed this action to a space. It still
            counts in this curator’s global observed activity.
          </p>
        )}
        {e.entityIds?.length ? (
          <details className="source-details">
            <summary>{e.entityIds.length} changed entities</summary>
            {e.entityIds.map((id) => (
              <code key={id}>{id}</code>
            ))}
          </details>
        ) : null}
        {p && (
          <div className="source-proposal">
            <h3>Proposal version {p.version}</h3>
            <dl className="facts">
              <div>
                <dt>Yes / No / Abstain</dt>
                <dd>
                  {p.yes} / {p.no} / {p.abstain}
                </dd>
              </div>
              <div>
                <dt>Executed</dt>
                <dd>{p.executedAt ? date(p.executedAt) : "Not observed"}</dd>
              </div>
            </dl>
            <button
              className="text-link"
              onClick={() => onOpen("proposal", p.id)}
            >
              Read proposal details <ArrowRight size={13} />
            </button>
          </div>
        )}
        <details className="source-details">
          <summary>Capture context</summary>
          <p>
            Snapshot:{" "}
            {source.citation?.snapshotAt ?? snapshot.fetchedAt ?? "Unknown"}
          </p>
          {source.citation && (
            <p>
              Attached: {source.citation.capturedAt}. This citation retains its
              saved source version.
            </p>
          )}
        </details>
        {p && (
          <a
            className="primary full-width"
            href={geoProposalUrl(p.spaceId, p.id)}
            target="_blank"
            rel="noreferrer"
          >
            Open proposal in Geo <ArrowUpRight size={14} />
          </a>
        )}
        {eventSpaces(e).map((id) => (
          <a
            key={id}
            className="text-link source-link"
            href={geoSpaceUrl(id)}
            target="_blank"
            rel="noreferrer"
          >
            Open{" "}
            {snapshot.spaces.find((s) => s.id === id)?.name ?? "source space"}{" "}
            in Geo <ArrowUpRight size={13} />
          </a>
        ))}
        {!eventSpaces(e).length && e.accountId && (
          <a
            className="text-link source-link"
            href={geoSpaceUrl(e.accountId)}
            target="_blank"
            rel="noreferrer"
          >
            Open author’s Geo space <ArrowUpRight size={13} />
          </a>
        )}
      </div>
      <footer className="reader-footer">
        {canAttach ? (
          <button
            className="primary full-width"
            onClick={onAttach}
            disabled={attached}
          >
            {attached ? <Check size={15} /> : <Pin size={15} />}{" "}
            {attached ? "Saved to this review" : "Save to review"}
          </button>
        ) : (
          <p>
            {editor
              ? "Open the author’s profile to save this source to a review."
              : "Explore the source or open the author’s profile. Team reviews are available to editors."}
          </p>
        )}
        <p>Source history is partial. Keep the wider context.</p>
      </footer>
    </aside>
  );
}
