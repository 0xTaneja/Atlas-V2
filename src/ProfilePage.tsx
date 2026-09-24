import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Award,
  Briefcase,
  CalendarDays,
  Compass,
  FileText,
  GraduationCap,
  Layers3,
  List,
  LockKeyhole,
  MapPin,
  MessageSquareQuote,
  Newspaper,
  Scale,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { Activity, Annotation, Curator, Snapshot } from "../shared/model";
import { headline } from "../shared/profile-links";
import { joinedAt, seasonOf } from "../shared/seasons";
import { positions, stanceLabel } from "../shared/votes";
import { geoSpaceUrl, geoProposalUrl } from "../shared/spaces";
import { api } from "./api";
import { Avatar, date } from "./DataViews";
import ActivityTags from "./ActivityTags";
import Markdown from "./Markdown";
import QuickAssessment from "./QuickAssessment";
import Reveal, { useReveal } from "./Reveal";
import { ProfileFacts, ReviewBadges, SocialLinks } from "./CuratorContext";
import type { CuratorGeoDetail } from "../server/curator-geo";

export type ProfileTab =
  | "overview"
  | "debates"
  | "positions"
  | "proposals"
  | "posts"
  | "activity"
  | "achievements";
const geoEntityUrl = (spaceId: string | null | undefined, id: string) =>
  spaceId
    ? `https://www.geobrowser.io/space/${encodeURIComponent(spaceId)}/${encodeURIComponent(id)}`
    : `https://www.geobrowser.io/${encodeURIComponent(id)}`;
const hueOf = (id: string) =>
  [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
const count = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString();
/** Details Geo attaches to a job or degree record, shown in a sensible order. */
const DETAIL_ORDER = [
  "start date",
  "end date",
  "employment type",
  "location",
  "location type",
  "field of study",
  "grade",
];
const detailLine = (details: Record<string, string>) => {
  const keys = [
    ...DETAIL_ORDER.filter((k) => k in details),
    ...Object.keys(details).filter(
      (k) => !DETAIL_ORDER.includes(k) && !/uri|code|id$/.test(k),
    ),
  ];
  const start = details["start date"],
    end = details["end date"];
  const span = start
    ? `${monthYear(start)} – ${end ? monthYear(end) : "Present"}`
    : end
      ? `Until ${monthYear(end)}`
      : "";
  return [
    span,
    ...keys
      .filter((k) => k !== "start date" && k !== "end date")
      .map((k) => details[k]),
  ]
    .filter(Boolean)
    .join(" · ");
};
const monthYear = (raw: string) => {
  const t = Date.parse(raw);
  return Number.isFinite(t)
    ? new Date(t).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : raw;
};
const detailCache = new Map<string, CuratorGeoDetail>();
/** Geo stores a profile description of at most about 500 characters; a long
 * one that stops without punctuation was cut by the source. */
const descriptionCut = (text: string) =>
  text.trim().length >= 480 && !/[.!?…)"'”’]$/.test(text.trim());

export default function ProfilePage({
  curator,
  snapshot,
  allEvents,
  firstObserved,
  tab,
  onTab,
  editor,
  annotation,
  canEdit,
  onQuickSave,
  onConflict,
  onAssess,
  onOpen,
  onSource,
  onSkill,
  controls,
  scopeControl,
  panels,
}: {
  curator: Curator;
  snapshot: Snapshot;
  /** Every recorded contribution of this person, all history. */
  allEvents: Activity[];
  firstObserved: string | null;
  tab: ProfileTab;
  onTab: (tab: ProfileTab) => void;
  editor: boolean;
  /** The saved private assessment, once loaded. */
  annotation?: Annotation;
  canEdit: boolean;
  onQuickSave: (a: Annotation) => void;
  onConflict: (message: string) => void;
  onAssess: () => void;
  onOpen: (type: "space" | "curator" | "proposal", id: string) => void;
  onSource: (event: Activity) => void;
  onSkill: (skill: string) => void;
  /** Time window and coverage controls, rendered top right of the hero. */
  controls: ReactNode;
  scopeControl: ReactNode;
  panels: { overview: ReactNode; activity: ReactNode; achievements: ReactNode };
}) {
  const p = curator.geoProfile;
  const joined = joinedAt(curator, firstObserved);
  const season = seasonOf(curator, firstObserved);
  const [figuresOpen, toggleFigures] = useReveal("profile-figures");
  const [detail, setDetail] = useState<CuratorGeoDetail | null>(
    detailCache.get(curator.id) ?? null,
  );
  const [detailError, setDetailError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!curator.profileId && !curator.accountIds.length) return;
    const cached = detailCache.get(curator.id);
    setDetail(cached ?? null);
    setDetailError("");
    if (cached) return;
    let live = true;
    setLoading(true);
    api<CuratorGeoDetail>(`/curators/${encodeURIComponent(curator.id)}/geo`)
      .then((d) => {
        detailCache.set(curator.id, d);
        if (live) setDetail(d);
      })
      .catch((e) => live && setDetailError((e as Error).message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [curator.id]);
  const debates = useMemo(() => {
    const rows = (snapshot.debates ?? [])
      .filter((d) =>
        d.participants.some((x) => curator.accountIds.includes(x.accountId)),
      )
      .map((d) => ({
        debate: d,
        me: d.participants.find((x) => curator.accountIds.includes(x.accountId))!,
        others: d.participants
          .filter((x) => !curator.accountIds.includes(x.accountId))
          .map((x) => ({
            ...x,
            curator: snapshot.curators.find((c) => c.accountIds.includes(x.accountId)),
          })),
        event: allEvents.find((e) => e.kind === "debate" && e.sourceId === d.id),
      }));
    // A participation event whose debate record is not in the snapshot still lists.
    const known = new Set(rows.map((r) => r.debate.id));
    for (const e of allEvents)
      if (e.kind === "debate" && !known.has(e.sourceId)) {
        known.add(e.sourceId);
        rows.push({
          debate: {
            id: e.sourceId,
            name: e.title,
            spaceId: e.spaceId,
            spaceIds: e.spaceIds ?? (e.spaceId ? [e.spaceId] : []),
            createdAt: e.occurredAt,
            ...(e.target ? { claimName: e.target } : {}),
            participants: [{ accountId: e.accountId ?? "", stance: e.stance ?? null }],
          },
          me: { accountId: e.accountId ?? "", stance: e.stance ?? null },
          others: [],
          event: e,
        });
      }
    return rows.sort((a, b) => b.debate.createdAt.localeCompare(a.debate.createdAt));
  }, [snapshot, curator, allEvents]);
  const localPositions = useMemo(() => positions(allEvents), [allEvents]);
  // The live record names the current job precisely; the snapshot headline is the fallback.
  const head = useMemo(() => {
    const job = detail?.experience[0];
    if (job)
      return {
        role: job.roles[0]?.title,
        org: job.organization,
        text: [job.roles[0]?.title, job.organization].filter(Boolean).join(" · "),
      };
    return headline(curator);
  }, [detail, curator]);
  const localProposals = useMemo(
    () => allEvents.filter((e) => e.kind === "proposal"),
    [allEvents],
  );
  const memberships = snapshot.memberships.filter((m) =>
    curator.accountIds.includes(m.accountId),
  );
  const spaceRoles = [...new Set(memberships.map((m) => m.spaceId))].map((id) => ({
    id,
    space: snapshot.spaces.find((s) => s.id === id),
    editor: memberships.some((m) => m.spaceId === id && m.role === "editor"),
  }));
  const skills = [...new Set([...(p?.skills ?? []), ...curator.skills])].slice(0, 16);
  const stats: { key: ProfileTab; label: string; value: string; note: string }[] = [
    {
      key: "activity",
      label: "Contributions",
      value: count(allEvents.length),
      note: "In Atlas's snapshot",
    },
    {
      key: "debates",
      label: "Debates",
      value: count(detail?.counts.debates ?? debates.length),
      note: detail ? "On Geo" : "In snapshot",
    },
    {
      key: "positions",
      label: "Positions",
      value: count(detail ? detail.positions.length : localPositions.length),
      note: detail ? "Current stances on Geo" : "In snapshot",
    },
    {
      key: "proposals",
      label: "Proposals",
      value: count(detail?.counts.proposals ?? localProposals.length),
      note: detail ? "On Geo" : "In snapshot",
    },
  ];
  const tabs: [ProfileTab, string, ReactNode, number | null][] = [
    ["overview", "Overview", <Compass size={14} />, null],
    ["debates", "Debates", <MessageSquareQuote size={14} />, detail?.counts.debates ?? debates.length],
    ["positions", "Positions", <Scale size={14} />, detail ? detail.positions.length : localPositions.length],
    ["proposals", "Proposals", <FileText size={14} />, detail?.counts.proposals ?? localProposals.length],
    ["posts", "Posts", <Newspaper size={14} />, detail?.counts.posts ?? null],
    ["activity", "Activity", <List size={14} />, null],
    ["achievements", "Achievements", <Award size={14} />, null],
  ];
  return (
    <div className="profile-page">
      <header className="profile-hero">
        <div
          className={`profile-cover ${p?.cover ? "has-image" : ""}`}
          style={{ "--avatar-hue": hueOf(curator.id) } as React.CSSProperties}
        >
          {p?.cover && <img src={p.cover} alt="" loading="lazy" decoding="async" />}
        </div>
        <div className="profile-identity">
          <Avatar curator={curator} large />
          <div className="profile-title">
            <h2>{curator.name}</h2>
            {head.text && (
              <p className="profile-headline">
                <Briefcase size={14} />
                {head.role ? (
                  <>
                    {head.role}
                    {head.org && (
                      <>
                        {" "}
                        <span>at</span> {head.org}
                      </>
                    )}
                  </>
                ) : (
                  head.org
                )}
              </p>
            )}
            {!!p?.education.length && (
              <p className="profile-headline">
                <GraduationCap size={14} />
                {p.education[0]}
                {p.education.length > 1 && <span> +{p.education.length - 1}</span>}
              </p>
            )}
            <ProfileFacts curator={curator} firstObserved={firstObserved} withHeadline={false} />
            <ActivityTags curator={curator} events={allEvents} snapshot={snapshot} />
          </div>
          <div className="profile-controls">{controls}</div>
        </div>
        <div className="profile-strip">
          <Reveal
            id="profile-figures"
            label="Figures"
            hint={stats.map((s) => `${s.value} ${s.label.toLowerCase()}`).join(" · ")}
            open={figuresOpen}
            onToggle={toggleFigures}
          >
            <div className="profile-stats" aria-label="Profile figures">
              {stats.map((s) => (
                <button key={s.key} onClick={() => onTab(s.key)} title={s.note}>
                  <strong>{s.value}</strong>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </Reveal>
          <div className="profile-links">
            <SocialLinks curator={curator} empty="No public links on the Geo profile" />
            {curator.accountIds[0] && (
              <a
                className="profile-geo"
                href={geoSpaceUrl(curator.accountIds[0])}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open in Geo <ArrowUpRight size={13} />
              </a>
            )}
          </div>
        </div>
        {editor && (
          <section className="profile-review" aria-label="Team assessment">
            <h3>
              <LockKeyhole size={12} /> Team assessment
              <small>Saves as you change it</small>
            </h3>
            <QuickAssessment
              curator={curator}
              annotation={annotation}
              snapshot={snapshot}
              events={allEvents}
              canEdit={canEdit}
              onSaved={onQuickSave}
              onConflict={onConflict}
            />
            <div className="profile-review-foot">
              <ReviewBadges annotation={annotation} />
              <button className="secondary" disabled={!canEdit} onClick={onAssess}>
                Notes & sources <ArrowUpRight size={12} />
              </button>
            </div>
          </section>
        )}
      </header>
      <nav className="profile-tabs" aria-label="Profile sections">
        <div className="profile-tab-list">
          {tabs.map(([key, label, icon, n]) => (
            <button
              key={key}
              aria-current={tab === key ? "page" : undefined}
              onClick={() => onTab(key)}
            >
              {icon}
              {label}
              {n != null && <b>{count(n)}</b>}
            </button>
          ))}
        </div>
        {(tab === "overview" || tab === "activity") && scopeControl}
      </nav>
      {loading && tab !== "overview" && tab !== "activity" && tab !== "achievements" && (
        <p className="profile-live-note" role="status">
          Reading the current record from Geo…
        </p>
      )}
      {detailError && tab !== "overview" && (
        <p className="profile-live-note is-error" role="alert">
          {detailError} Showing what the Atlas snapshot holds.
        </p>
      )}
      {tab === "overview" && (
        <div className="profile-overview">
          <div className="profile-about-grid">
            <section className="profile-section">
              <h3>About</h3>
              {p?.bio ? (
                <Markdown text={p.bio} />
              ) : (
                <p className="profile-prose">
                  {curator.description || "This Geo profile has no biography yet."}
                  {/* Geo's description field is cut at about 500 characters; say so instead of ending mid-word. */}
                  {descriptionCut(curator.description) && (
                    <>
                      …{" "}
                      <a
                        className="profile-read-more"
                        href={geoSpaceUrl(curator.accountIds[0] ?? "")}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Read the full bio on Geo <ArrowUpRight size={12} />
                      </a>
                    </>
                  )}
                </p>
              )}
              {p?.bio && curator.description && !p.bio.includes(curator.description.slice(0, 60)) && (
                <p className="profile-prose is-secondary">{curator.description}</p>
              )}
              {!!skills.length && (
                <div className="profile-skills">
                  {skills.map((s) => (
                    <button key={s} onClick={() => onSkill(s)} title={`Find curators with ${s}`}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </section>
            <section className="profile-section">
              <h3>Experience</h3>
              {detail?.experience.length ? (
                <ol className="profile-timeline">
                  {detail.experience.map((job) => (
                    <li key={job.organizationId}>
                      <Briefcase size={15} />
                      <div>
                        <strong>{job.organization}</strong>
                        {job.roles.map((r) => (
                          <div className="profile-role" key={r.title}>
                            <span>{r.title}</span>
                            {detailLine(r.details) && <small>{detailLine(r.details)}</small>}
                          </div>
                        ))}
                        {detailLine(job.details) && <small>{detailLine(job.details)}</small>}
                        {job.description && <p>{job.description}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : p?.organizations.length ? (
                <ol className="profile-timeline">
                  {p.organizations.map((org) => (
                    <li key={org}>
                      <Briefcase size={15} />
                      <div>
                        <strong>{org}</strong>
                        {p.roles.length > 0 && <span>{p.roles.join(" · ")}</span>}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="profile-empty">No employment listed on the Geo profile.</p>
              )}
              <h3>Education</h3>
              {detail?.education.length ? (
                <ol className="profile-timeline">
                  {detail.education.map((school) => (
                    <li key={school.schoolId}>
                      <GraduationCap size={15} />
                      <div>
                        <strong>{school.school}</strong>
                        {school.degrees.map((d) => (
                          <div className="profile-role" key={d.title}>
                            <span>{d.title}</span>
                            {detailLine(d.details) && <small>{detailLine(d.details)}</small>}
                          </div>
                        ))}
                        {detailLine(school.details) && <small>{detailLine(school.details)}</small>}
                        {school.description && <p>{school.description}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : p?.education.length ? (
                <ol className="profile-timeline">
                  {p.education.map((school) => (
                    <li key={school}>
                      <GraduationCap size={15} />
                      <div>
                        <strong>{school}</strong>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="profile-empty">No education listed on the Geo profile.</p>
              )}
              <h3>Spaces</h3>
              {spaceRoles.length ? (
                <div className="profile-spaces">
                  {spaceRoles.map(({ id, space, editor: isEditor }) => (
                    <button key={id} onClick={() => onOpen("space", id)}>
                      <i style={{ background: space?.color ?? "#a0a6a5" }} />
                      {space?.name ?? `Geo space ${id.slice(0, 7)}…`}
                      <small>{isEditor ? "Editor" : "Member"}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="profile-empty">No membership recorded in the tracked spaces.</p>
              )}
              <p className="profile-footnote">
                <CalendarDays size={12} />
                {joined.at
                  ? `${joined.source === "profile" ? "Joined Geo" : "First seen"} ${date(joined.at)}${season ? ` · Season ${season === "s1" ? 1 : 2}` : ""}.`
                  : "Join date unknown."}{" "}
                {p?.location && (
                  <>
                    <MapPin size={12} /> {p.location.name}.
                  </>
                )}{" "}
                {p?.geoTeam && (
                  <>
                    <ShieldCheck size={12} /> Geo team.
                  </>
                )}
              </p>
            </section>
          </div>
          {panels.overview}
        </div>
      )}
      {tab === "debates" && (
        <section className="profile-section profile-list">
          <h3>
            Debates{" "}
            <span>
              {debates.length} in the snapshot
              {detail?.counts.debates != null && detail.counts.debates !== debates.length
                ? ` · ${detail.counts.debates} on Geo`
                : ""}
            </span>
          </h3>
          {debates.map(({ debate, me, others, event }) => (
            <article className="debate-card" key={debate.id} data-stance={me.stance ?? "none"}>
              <div className="debate-head">
                <span className={`stance-chip is-${me.stance ?? "none"}`}>
                  {me.stance === "supported" ? <ThumbsUp size={12} /> : me.stance === "opposed" ? <ThumbsDown size={12} /> : <Scale size={12} />}
                  {me.stance === "supported" ? "Supported" : me.stance === "opposed" ? "Opposed" : "Took part"}
                </span>
                <span className="debate-meta">
                  <Layers3 size={12} />
                  {snapshot.spaces.find((s) => s.id === (debate.spaceId ?? debate.spaceIds[0]))?.name ?? "Geo space"} · {date(debate.createdAt)}
                </span>
              </div>
              <h4>{debate.claimName ?? debate.name}</h4>
              {debate.claimName && <p className="debate-title">{debate.name}</p>}
              {!!others.length && (
                <p className="debate-others">
                  With{" "}
                  {others.map((o, i) => (
                    <span key={o.accountId}>
                      {i > 0 && ", "}
                      {o.curator ? (
                        <button onClick={() => onOpen("curator", o.curator!.id)}>{o.curator.name}</button>
                      ) : (
                        "an unresolved account"
                      )}
                      {o.stance ? ` (${o.stance})` : ""}
                    </span>
                  ))}
                </p>
              )}
              <footer>
                {event && (
                  <button className="text-link" onClick={() => onSource(event)}>
                    Source record <ArrowUpRight size={12} />
                  </button>
                )}
                <a href={geoEntityUrl(debate.spaceId ?? debate.spaceIds[0], debate.id)} target="_blank" rel="noopener noreferrer">
                  Open debate in Geo <ArrowUpRight size={12} />
                </a>
              </footer>
            </article>
          ))}
          {!debates.length && <p className="profile-empty">No recorded debate participation.</p>}
          <p className="profile-footnote">
            Dates are when Geo recorded the debate. Stances come from Geo's Supported by and Opposed by relations.
          </p>
        </section>
      )}
      {tab === "positions" && (
        <section className="profile-section profile-list">
          <h3>
            Positions on claims{" "}
            <span>
              {detail
                ? `${detail.positions.length} current${detail.positionsComplete ? "" : " (first 500 votes)"}`
                : `${localPositions.length} in the snapshot`}
            </span>
          </h3>
          {(detail
            ? detail.positions.map((x) => ({
                key: x.claimId,
                claim: x.claim ?? "Untitled claim",
                stance: x.stance,
                at: x.at,
                spaceId: x.spaceId,
                claimId: x.claimId,
                event: undefined as Activity | undefined,
              }))
            : localPositions.map((e) => ({
                key: e.id,
                claim: e.target ?? "Untitled claim",
                stance: stanceLabel(e.vote!) ?? "agrees",
                at: e.occurredAt,
                spaceId: e.spaceId,
                claimId: e.sourceId,
                event: e as Activity | undefined,
              }))
          ).map((x) => (
            <article className="position-row" key={x.key} data-stance={x.stance}>
              <span className={`stance-chip is-${x.stance === "agrees" ? "supported" : "opposed"}`}>
                {x.stance === "agrees" ? <ThumbsUp size={12} /> : <ThumbsDown size={12} />}
                {x.stance === "agrees" ? "Agrees" : "Disagrees"}
              </span>
              <div>
                <strong>{x.claim}</strong>
                <small>
                  {snapshot.spaces.find((s) => s.id === x.spaceId)?.name ?? "Geo space"} · {date(x.at)}
                </small>
              </div>
              {x.event ? (
                <button className="icon-button" aria-label="Open source record" onClick={() => onSource(x.event!)}>
                  <ArrowUpRight size={14} />
                </button>
              ) : (
                <a href={geoEntityUrl(x.spaceId, x.claimId)} target="_blank" rel="noopener noreferrer" aria-label="Open claim in Geo">
                  <ArrowUpRight size={14} />
                </a>
              )}
            </article>
          ))}
          {!(detail ? detail.positions.length : localPositions.length) && (
            <p className="profile-empty">No positions on claims yet.</p>
          )}
          <p className="profile-footnote">
            A position is the latest agree or disagree per claim; withdrawn votes are not shown.
            {detail?.counts.positionVotes != null && ` ${detail.counts.positionVotes.toLocaleString()} position votes recorded on Geo in total.`}
          </p>
        </section>
      )}
      {tab === "proposals" && (
        <section className="profile-section profile-list">
          <h3>
            Proposals{" "}
            <span>
              {detail?.counts.proposals != null
                ? `${detail.counts.proposals.toLocaleString()} on Geo · latest ${detail.proposals.length}`
                : `${localProposals.length} in the snapshot`}
            </span>
          </h3>
          {(detail?.proposals ?? []).map((pr) => {
            const known = snapshot.proposals.some((s) => s.id === pr.id);
            return (
              <article className="position-row" key={pr.id}>
                <span className="proposal-mark">
                  <FileText size={14} />
                </span>
                <div>
                  <strong>{pr.name}</strong>
                  <small>
                    {snapshot.spaces.find((s) => s.id === pr.spaceId)?.name ?? "Geo space"} · {date(pr.createdAt)} · {pr.executedAt ? "Executed" : "Not executed"}
                  </small>
                </div>
                {known ? (
                  <button className="icon-button" aria-label="Open proposal" onClick={() => onOpen("proposal", pr.id)}>
                    <ArrowUpRight size={14} />
                  </button>
                ) : (
                  <a href={geoProposalUrl(pr.spaceId, pr.id)} target="_blank" rel="noopener noreferrer" aria-label="Open proposal in Geo">
                    <ArrowUpRight size={14} />
                  </a>
                )}
              </article>
            );
          })}
          {!detail &&
            localProposals.slice(0, 30).map((e) => (
              <article className="position-row" key={e.id}>
                <span className="proposal-mark">
                  <FileText size={14} />
                </span>
                <div>
                  <strong>{e.title}</strong>
                  <small>
                    {snapshot.spaces.find((s) => s.id === e.spaceId)?.name ?? "Geo space"} · {date(e.occurredAt)}
                  </small>
                </div>
                <button className="icon-button" aria-label="Open proposal" onClick={() => onOpen("proposal", e.sourceId)}>
                  <ArrowUpRight size={14} />
                </button>
              </article>
            ))}
          {!(detail?.proposals.length ?? localProposals.length) && (
            <p className="profile-empty">No proposals recorded.</p>
          )}
        </section>
      )}
      {tab === "posts" && (
        <section className="profile-section profile-list">
          <h3>
            Posts <span>{detail?.counts.posts != null ? `${detail.counts.posts} on Geo` : ""}</span>
          </h3>
          {(detail?.posts ?? []).map((post) => (
            <article className="position-row" key={post.id}>
              <span className="proposal-mark">
                <Newspaper size={14} />
              </span>
              <div>
                <strong>{post.name}</strong>
                <small>{post.createdAt ? date(post.createdAt) : "Undated"}</small>
              </div>
              <a href={geoEntityUrl(post.spaceId, post.id)} target="_blank" rel="noopener noreferrer" aria-label="Open post in Geo">
                <ArrowUpRight size={14} />
              </a>
            </article>
          ))}
          {!detail?.posts.length && !loading && (
            <p className="profile-empty">
              {detail ? "No posts authored on Geo." : "Posts are read live from Geo when available."}
            </p>
          )}
        </section>
      )}
      {tab === "activity" && panels.activity}
      {tab === "achievements" && panels.achievements}
    </div>
  );
}
