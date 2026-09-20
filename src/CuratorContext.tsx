import { useState, type CSSProperties } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  Globe2,
  LockKeyhole,
  Star,
} from "lucide-react";
import type { Activity, Annotation, Curator, Snapshot } from "../shared/model";
import { displayedTier, INTERNAL_ROLES, STATUS, TIERS } from "../shared/model";
import { TOPICS } from "../shared/curator-context";
import { geoSpaceUrl } from "../shared/spaces";
import { Avatar, ago } from "./DataViews";
import { followerCount } from "../shared/analytics";

export function FollowerCounts({ curator }: { curator: Curator }) {
  return (
    <div className="follower-counts" aria-label="Follower counts">
      {(
        [
          ["x", "X"],
          ["github", "GitHub"],
          ["linkedin", "LinkedIn"],
        ] as const
      ).map(([platform, name]) => {
        const count = followerCount(curator, platform);
        return (
          <span
            key={platform}
            title={`${name}: ${count === null ? "unavailable" : count.toLocaleString() + " followers"}. Imported from the original Atlas; not a live count.`}
          >
            <small>{name}</small>
            <b>{count === null ? "—" : count.toLocaleString()}</b>
          </span>
        );
      })}
      <small className="follower-provenance">Followers · imported counts</small>
    </div>
  );
}

export function TopicTag({ curator }: { curator: Curator }) {
  const topic = curator.profileContext?.topic;
  return topic ? (
    <span
      className="topic-tag"
      title="Topic category imported from the original Atlas"
      style={{ "--topic": TOPICS[topic] ?? "#89929a" } as CSSProperties}
    >
      <i />
      {topic}
    </span>
  ) : (
    <span className="identity-label">
      {curator.identity === "resolved" ? "Geo curator" : "Unresolved identity"}
    </span>
  );
}
export function SocialLinks({
  curator,
  compact = false,
}: {
  curator: Curator;
  compact?: boolean;
}) {
  const links = curator.profileContext?.links ?? [];
  return (
    <div className={`curator-socials ${compact ? "is-compact" : ""}`}>
      {links.map((link) => (
        <a
          href={link.url}
          key={link.platform}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${link.platform === "x" ? "X" : link.platform === "github" ? "GitHub" : "LinkedIn"} profile for ${curator.name}`}
          title={`${link.url}${link.followers != null ? ` · ${link.followers.toLocaleString()} followers in the imported Atlas snapshot` : ""}`}
        >
          {link.platform === "github" ? (
            <GithubIcon />
          ) : link.platform === "linkedin" ? (
            <LinkedinIcon />
          ) : (
            <svg
              viewBox="0 0 24 24"
              width="13"
              height="13"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M18.9 2H22l-6.77 7.74L23.2 22h-6.27l-4.9-7.45L5.5 22H2.4l7.24-8.28L1.8 2h6.43l4.42 6.77L18.9 2Z" />
            </svg>
          )}
          {!compact && (
            <span>
              {link.platform === "x"
                ? "X"
                : link.platform === "github"
                  ? "GitHub"
                  : "LinkedIn"}
            </span>
          )}
          {!compact && link.followers != null && (
            <small>
              {Intl.NumberFormat("en", {
                notation: "compact",
                maximumFractionDigits: 1,
              }).format(link.followers)}
            </small>
          )}
        </a>
      ))}
      {compact && curator.accountIds[0] && (
        <a
          href={geoSpaceUrl(curator.accountIds[0])}
          aria-label={`Geo account for ${curator.name}`}
          title="Open the linked Geo account"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Globe2 size={14} />
        </a>
      )}
    </div>
  );
}
export function ReviewBadges({
  annotation,
  showRole = true,
  labelStatus = false,
}: {
  annotation?: Annotation;
  showRole?: boolean;
  labelStatus?: boolean;
}) {
  if (!annotation) return null;
  const tier = displayedTier(annotation);
  return (
    <div className="review-badges">
      <span
        className="review-badge"
        style={{ "--mark": STATUS[annotation.status].color } as CSSProperties}
      >
        <i />
        {labelStatus && "Review: "}
        {STATUS[annotation.status].label}
      </span>
      {tier && (
        <span
          className="review-badge"
          style={{ "--mark": TIERS[tier] } as CSSProperties}
        >
          <i />
          {tier[0].toUpperCase() + tier.slice(1)}
        </span>
      )}
      {showRole && annotation.internalRole && (
        <span
          className="review-badge"
          style={
            {
              "--mark": INTERNAL_ROLES[annotation.internalRole].color,
            } as CSSProperties
          }
        >
          <i />
          {INTERNAL_ROLES[annotation.internalRole].label}
        </span>
      )}
      {annotation.riskState !== "none" && (
        <span className="risk-label">
          {annotation.riskState === "suspected"
            ? "Concern under review"
            : "Confirmed concern"}
        </span>
      )}
    </div>
  );
}
export function RatingStars({
  rating,
  onChange,
  disabled = false,
}: {
  rating: number;
  onChange?: (rating: number) => void;
  disabled?: boolean;
}) {
  return (
    <div
      className="rating-stars"
      role="group"
      aria-label={`Reviewer rating: ${rating || "unrated"}${rating ? " out of 5" : ""}`}
    >
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button
            key={n}
            disabled={disabled}
            aria-label={`Rate ${n} out of 5 stars`}
            aria-pressed={n === rating}
            onClick={() => onChange(rating === n ? 0 : n)}
          >
            <Star size={16} fill={n <= rating ? "currentColor" : "none"} />
          </button>
        ) : (
          <Star
            key={n}
            size={12}
            fill={n <= rating ? "currentColor" : "none"}
          />
        ),
      )}
      {!onChange && <span>{rating ? `${rating}/5` : "Unrated"}</span>}
    </div>
  );
}
export default function CuratorContext({
  compact = false,
  curator,
  snapshot,
  events,
  editor,
  annotation,
  canEdit,
  onRate,
  onAssess,
  onSkill,
  onSpace,
  onProfile,
}: {
  compact?: boolean;
  curator: Curator;
  snapshot: Snapshot;
  events: Activity[];
  editor: boolean;
  annotation?: Annotation;
  canEdit: boolean;
  onRate: (rating: number) => void;
  onAssess: () => void;
  onSkill: (skill: string) => void;
  onSpace: (id: string) => void;
  onProfile: () => void;
}) {
  const [more, setMore] = useState(false),
    [allSpaces, setAllSpaces] = useState(false);
  const memberships = snapshot.memberships.filter((m) =>
    curator.accountIds.includes(m.accountId),
  );
  const spaceIds = [...new Set(memberships.map((m) => m.spaceId))];
  const last = [
    ...snapshot.activities.filter(
      (e) => e.accountId && curator.accountIds.includes(e.accountId),
    ),
  ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0];
  const skills = [
    ...new Map(
      curator.skills.map((s) => [s.trim().toLowerCase(), s.trim()]),
    ).values(),
  ].filter(Boolean);
  return (
    <aside
      className={`curator-context ${compact ? "context-compact" : ""}`}
      aria-label="Curator profile details"
    >
      <div className="context-cover" aria-hidden="true">
        <span />
        <i />
        <b />
      </div>
      <div className="context-identity">
        <Avatar curator={curator} large />
        <button
          className="context-profile-link"
          aria-label="Open full curator profile"
          onClick={onProfile}
        >
          <ArrowUpRight size={15} />
        </button>
        <TopicTag curator={curator} />
      </div>
      {editor && (
        <section className="context-section context-review">
          <h3>
            <LockKeyhole size={12} /> Team assessment
          </h3>
          {annotation ? (
            <>
              <ReviewBadges annotation={annotation} />
              <RatingStars
                rating={annotation.rating}
                onChange={onRate}
                disabled={!canEdit}
              />
              <button
                className="context-assess"
                disabled={!canEdit}
                onClick={onAssess}
              >
                Edit assessment <ArrowUpRight size={12} />
              </button>
            </>
          ) : (
            <p>Loading private assessment…</p>
          )}
        </section>
      )}
      <div className="context-stats">
        <div>
          <strong>{events.length.toLocaleString()}</strong>
          <span>Actions in window</span>
        </div>
        <div>
          <strong>{spaceIds.length}</strong>
          <span>Memberships</span>
        </div>
      </div>
      <section className="context-section">
        <h3>About</h3>
        <p className={more ? "" : "context-bio"}>
          {curator.description || "This source profile has no biography yet."}
        </p>
        {curator.description.length > 180 && (
          <button className="context-expand" onClick={() => setMore((v) => !v)}>
            {more ? "Show less" : "Read full bio"}
            <ChevronDown size={12} />
          </button>
        )}
      </section>
      <section className="context-section">
        <h3>
          Connect <ArrowUpRight size={12} />
        </h3>
        <SocialLinks curator={curator} />
        {!!curator.profileContext?.links.length && (
          <p className="context-provenance">
            Imported links · historical follower counts
          </p>
        )}
        {curator.accountIds.map((id, i) => (
          <a
            key={id}
            href={geoSpaceUrl(id)}
            className="context-account"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Globe2 size={14} />
            <span>
              {curator.accountIds.length > 1
                ? `Geo account ${i + 1}`
                : "Geo account"}
            </span>
            <ArrowUpRight size={12} />
          </a>
        ))}
        {!curator.accountIds.length &&
          !curator.profileContext?.links.length && (
            <p className="context-empty">No linked accounts available.</p>
          )}
      </section>
      <section className="context-section">
        <h3>
          Skills <span>{skills.length}</span>
        </h3>
        <div className="context-skills">
          {skills.map((skill) => (
            <button
              title={`Find curators with ${skill}`}
              key={skill.toLowerCase()}
              onClick={() => onSkill(skill)}
            >
              {skill}
            </button>
          ))}
          {!skills.length && (
            <p className="context-empty">No skills listed in the source.</p>
          )}
        </div>
      </section>
      <section className="context-section">
        <h3>
          Spaces <span>{spaceIds.length}</span>
        </h3>
        <div className="context-memberships">
          {spaceIds.slice(0, allSpaces ? spaceIds.length : 4).map((id) => {
            const space = snapshot.spaces.find((s) => s.id === id);
            return (
              <button key={id} onClick={() => onSpace(id)}>
                <i style={{ background: space?.color ?? "#a0a6a5" }} />
                <span>{space?.name ?? `Geo space ${id.slice(0, 7)}…`}</span>
                <small>
                  {memberships.some(
                    (m) => m.spaceId === id && m.role === "editor",
                  )
                    ? "Editor"
                    : "Member"}
                </small>
              </button>
            );
          })}
        </div>
        {spaceIds.length > 4 && (
          <button
            className="context-expand"
            onClick={() => setAllSpaces((v) => !v)}
          >
            {allSpaces
              ? "Show fewer spaces"
              : `View all ${spaceIds.length} spaces`}
            <ChevronDown size={12} />
          </button>
        )}
        {!spaceIds.length && (
          <p className="context-empty">No membership recorded.</p>
        )}
      </section>
      <div className="context-last">
        <i />
        <span>
          Last observed activity<strong>{ago(last?.occurredAt ?? null)}</strong>
        </span>
      </div>
    </aside>
  );
}

function GithubIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.4.7-4.1-1.4-4.1-1.4-.6-1.3-1.3-1.6-1.3-1.6-1.1-.7.1-.7.1-.7 1.2.1 1.9 1.2 1.9 1.2 1.1 1.9 2.9 1.4 3.6 1.1.1-.8.4-1.4.8-1.7-2.7-.3-5.5-1.3-5.5-6a4.7 4.7 0 0 1 1.2-3.2 4.3 4.3 0 0 1 .1-3.1s1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.5 1.1.4 2.4.1 3.1a4.7 4.7 0 0 1 1.2 3.2c0 4.7-2.9 5.7-5.6 6 .4.3.8 1 .8 2.1v3.1c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z" />
    </svg>
  );
}
function LinkedinIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M5 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM3 9h4v12H3V9Zm7 0h4v1.6c.6-1.1 2-2.2 4.1-2.2 4 0 4.9 2.8 4.9 6.6v6h-4v-5c0-1.5-.2-3-2-3s-2.2 1.4-2.2 2.9V21H10V9Z" />
    </svg>
  );
}
