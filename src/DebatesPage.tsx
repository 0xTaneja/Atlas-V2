import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Layers3,
  MessageSquareQuote,
  Scale,
  Search,
  ThumbsDown,
  ThumbsUp,
  Video,
  X,
} from "lucide-react";
import type { Activity, Snapshot } from "../shared/model";
import {
  debaters,
  debateViews,
  sortDebates,
  type DebateSort,
  type DebateView,
} from "../shared/debates";
import { DAY, snapshotTime } from "../shared/analytics";
import { geoEntityUrl } from "../shared/spaces";
import { Avatar, ago, date } from "./DataViews";
import InfiniteScroll from "./InfiniteScroll";

const BATCH = 30;
const SORTS: [DebateSort, string][] = [
  ["latest", "Latest first"],
  ["votes", "Most voted claim"],
  ["participants", "Most participants"],
];

/** Every recorded Geo debate: when it was recorded, in which space, who took
 * part with which stance, and how the debated claim is voted now. */
export default function DebatesPage({
  snapshot,
  days,
  onOpen,
  onSpace,
  onSource,
}: {
  snapshot: Snapshot;
  /** The workspace time window; 0 means all available history. */
  days: number;
  onOpen: (curatorId: string) => void;
  onSpace: (spaceId: string) => void;
  onSource: (event: Activity) => void;
}) {
  const all = useMemo(() => debateViews(snapshot), [snapshot]);
  const asOf = snapshotTime(snapshot);
  const [space, setSpace] = useState("all"),
    [sort, setSort] = useState<DebateSort>("latest"),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(BATCH);
  useEffect(() => setLimit(BATCH), [space, sort, query, days]);
  const inWindow = useMemo(
    () =>
      all.filter(
        (r) => !days || Date.parse(r.debate.createdAt) > asOf - days * DAY,
      ),
    [all, days, asOf],
  );
  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      sortDebates(
        inWindow.filter(
          (r) =>
            (space === "all" ||
              r.debate.spaceId === space ||
              r.debate.spaceIds.includes(space)) &&
            (!q ||
              `${r.debate.claimName ?? ""} ${r.debate.name} ${r.participants
                .map((p) => p.curator?.name ?? "")
                .join(" ")}`
                .toLowerCase()
                .includes(q)),
        ),
        sort,
      ),
    [inWindow, space, q, sort],
  );
  const spaceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of inWindow) {
      const id = r.debate.spaceId ?? r.debate.spaceIds[0];
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [inWindow]);
  const people = useMemo(() => debaters(inWindow), [inWindow]);
  const latest = inWindow[0]?.debate.createdAt ?? null;
  const events = useMemo(
    () => new Map(snapshot.activities.filter((e) => e.kind === "debate").map((e) => [e.id, e])),
    [snapshot],
  );
  const windowLabel = days ? `in the last ${days} days` : "in all available history";
  return (
    <div className="workspace-body debates-page">
      <p className="debates-summary">
        <MessageSquareQuote size={14} />
        <b>{inWindow.length.toLocaleString()}</b> debates {windowLabel}
        {all.length !== inWindow.length && (
          <> · {all.length.toLocaleString()} recorded in total</>
        )}{" "}
        · <b>{spaceCounts.size}</b> spaces · <b>{people.length}</b> people took
        part{latest && <> · last recorded {ago(latest)}</>}
      </p>
      <div className="debates-toolbar">
        <label className="field-search">
          <Search size={16} />
          <input
            aria-label="Search debates"
            placeholder="Search claims, debates or people…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button aria-label="Clear debate search" onClick={() => setQuery("")}>
              <X size={14} />
            </button>
          )}
        </label>
        <label className="directory-filter-field">
          <span>Space</span>
          <select
            aria-label="Debate space"
            value={space}
            onChange={(e) => setSpace(e.target.value)}
          >
            <option value="all">Every space</option>
            {snapshot.spaces
              .filter((s) => spaceCounts.has(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {spaceCounts.get(s.id)}
                </option>
              ))}
          </select>
        </label>
        <label className="directory-filter-field">
          <span>Sort by</span>
          <select
            aria-label="Sort debates"
            value={sort}
            onChange={(e) => setSort(e.target.value as DebateSort)}
          >
            {SORTS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="debates-layout">
        <div className="debates-list">
          {rows.slice(0, limit).map((row) => (
            <DebateCard
              key={row.debate.id}
              row={row}
              onOpen={onOpen}
              onSpace={onSpace}
              event={
                row.participants
                  .map((p) => events.get(`debate:${row.debate.id}:${p.accountId}`))
                  .find(Boolean) ?? null
              }
              onSource={onSource}
            />
          ))}
          {!rows.length && (
            <div className="people-empty">
              <MessageSquareQuote size={24} />
              <h3>No debates match</h3>
              <p>
                {all.length
                  ? "Try another space, a wider time window or a different search."
                  : "Debate records appear here after the next sync reads them from Geo."}
              </p>
            </div>
          )}
          <InfiniteScroll
            shown={limit}
            total={rows.length}
            step={BATCH}
            noun="debates"
            onMore={setLimit}
          />
        </div>
        <aside className="debates-side" aria-label="Most active debaters">
          <h3>Most active debaters</h3>
          <p className="debates-side-note">Recorded debates {windowLabel}.</p>
          <ol className="debaters-list">
            {people.slice(0, 10).map((p) => (
              <li key={p.curator.id}>
                <button onClick={() => onOpen(p.curator.id)}>
                  <Avatar curator={p.curator} />
                  <span>
                    <strong>{p.curator.name}</strong>
                    <small>
                      {p.debates} debate{p.debates === 1 ? "" : "s"} · last{" "}
                      {ago(p.last)}
                    </small>
                  </span>
                  <ArrowUpRight size={13} />
                </button>
              </li>
            ))}
            {!people.length && (
              <li className="debaters-empty">No recorded participants {windowLabel}.</li>
            )}
          </ol>
          <p className="debates-side-note">
            Dates are when Geo recorded the debate. Stances come from Geo's
            Supported by and Opposed by relations. Votes are the current agree
            and disagree positions on the debated claim, read from Geo at the
            last sync; a count marked "observed" uses only the votes the
            snapshot holds.
          </p>
        </aside>
      </div>
    </div>
  );
}

function DebateCard({
  row,
  event,
  onOpen,
  onSpace,
  onSource,
}: {
  row: DebateView;
  event: Activity | null;
  onOpen: (id: string) => void;
  onSpace: (id: string) => void;
  onSource: (e: Activity) => void;
}) {
  const { debate, space, participants, votes } = row;
  const share = votes.total ? (100 * votes.agree) / votes.total : 50;
  return (
    <article className="debate-row">
      <header className="debate-row-head">
        <time dateTime={debate.createdAt}>{date(debate.createdAt)}</time>
        {space ? (
          <button className="debate-row-space" onClick={() => onSpace(space.id)}>
            <i style={{ background: space.color }} />
            {space.name}
          </button>
        ) : (
          <span className="debate-row-space is-unknown">
            <Layers3 size={11} /> Outside mapped spaces
          </span>
        )}
      </header>
      <h3>{debate.claimName ?? debate.name}</h3>
      {debate.claimName && <p className="debate-row-name">{debate.name}</p>}
      <div className="debate-row-people">
        {participants.map((p) => (
          <span key={p.accountId} className="debate-participant">
            {p.curator ? (
              <button onClick={() => onOpen(p.curator!.id)}>
                <Avatar curator={p.curator} />
                {p.curator.name}
              </button>
            ) : (
              <span className="debate-participant-unknown">Unresolved account</span>
            )}
            <span className={`stance-chip is-${p.stance ?? "none"}`}>
              {p.stance === "supported" ? (
                <ThumbsUp size={11} />
              ) : p.stance === "opposed" ? (
                <ThumbsDown size={11} />
              ) : (
                <Scale size={11} />
              )}
              {p.stance === "supported"
                ? "For"
                : p.stance === "opposed"
                  ? "Against"
                  : "Took part"}
            </span>
          </span>
        ))}
        {!participants.length && (
          <span className="debate-participant-unknown">No verified participants</span>
        )}
      </div>
      {debate.claimId && (
        <div
          className="debate-row-votes"
          title={
            row.votesSource === "geo"
              ? "Current positions on the claim, read from Geo at the last sync"
              : "Positions among the votes the snapshot holds; the true count may be higher"
          }
        >
          <i>
            <b className="is-agree" style={{ width: `${share}%` }} />
          </i>
          <span>
            <ThumbsUp size={11} /> {votes.agree} agree · <ThumbsDown size={11} />{" "}
            {votes.disagree} disagree
            {row.votesSource === "snapshot" && <small> · observed</small>}
          </span>
        </div>
      )}
      <footer className="debate-row-foot">
        <a
          href={geoEntityUrl(debate.spaceId ?? debate.spaceIds[0], debate.id)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open debate in Geo <ArrowUpRight size={12} />
        </a>
        {debate.claimId && (
          <a
            href={geoEntityUrl(debate.spaceId ?? debate.spaceIds[0], debate.claimId)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Claim <ArrowUpRight size={12} />
          </a>
        )}
        {debate.videoId && (
          <a
            href={geoEntityUrl(debate.spaceId ?? debate.spaceIds[0], debate.videoId)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Video size={12} /> Video
          </a>
        )}
        {event && (
          <button className="text-link" onClick={() => onSource(event)}>
            Source record <ArrowUpRight size={12} />
          </button>
        )}
      </footer>
    </article>
  );
}
