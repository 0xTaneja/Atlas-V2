import type { CSSProperties, ReactNode } from "react";
import {
  Briefcase,
  CalendarDays,
  Globe2,
  Link as LinkIcon,
  MapPin,
  MessageSquareQuote,
  PenLine,
  Rss,
  Send,
  ShieldCheck,
  Star,
} from "lucide-react";
import type { Annotation, Curator } from "../shared/model";
import {
  displayedTier,
  INTERNAL_ROLES,
  normalizeRole,
  normalizeStatus,
  STATUS,
  TIERS,
} from "../shared/model";
import { TOPICS } from "../shared/curator-context";
import { geoSpaceUrl } from "../shared/spaces";
import { headline, publicLinks } from "../shared/profile-links";
import { joinedAt, seasonOf } from "../shared/seasons";

const compactCount = (n: number) =>
  Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Brand marks for the platforms people actually list; anything else gets a generic icon. */
export function PlatformIcon({ platform, size = 14 }: { platform: string; size?: number }) {
  const props = { viewBox: "0 0 24 24", width: size, height: size, fill: "currentColor", "aria-hidden": true } as const;
  switch (platform) {
    case "x":
      return (
        <svg {...props}>
          <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
        </svg>
      );
    case "github":
      return <GithubIcon size={size} />;
    case "linkedin":
      return <LinkedinIcon size={size} />;
    case "facebook":
      return (
        <svg {...props}>
          <path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.6 1.6-1.6h1.7V4.4c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.3H7.4V14h2.8v8h3.3Z" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...props}>
          <path d="M12 7.2A4.8 4.8 0 1 0 12 16.8 4.8 4.8 0 0 0 12 7.2Zm0 7.9a3.1 3.1 0 1 1 0-6.2 3.1 3.1 0 0 1 0 6.2ZM17 5.9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2ZM12 2.2c-2.7 0-3 0-4.1.1-1 .1-1.8.2-2.4.5a4.9 4.9 0 0 0-2.8 2.8c-.3.6-.4 1.4-.5 2.4C2.2 9 2.2 9.3 2.2 12s0 3 .1 4.1c.1 1 .2 1.8.5 2.4a4.9 4.9 0 0 0 2.8 2.8c.6.3 1.4.4 2.4.5 1.1.1 1.4.1 4.1.1s3 0 4.1-.1c1-.1 1.8-.2 2.4-.5a4.9 4.9 0 0 0 2.8-2.8c.3-.6.4-1.4.5-2.4.1-1.1.1-1.4.1-4.1s0-3-.1-4.1c-.1-1-.2-1.8-.5-2.4a4.9 4.9 0 0 0-2.8-2.8c-.6-.3-1.4-.4-2.4-.5-1.1-.1-1.4-.1-4.1-.1Zm0 1.8c2.6 0 2.9 0 4 .1.9 0 1.5.2 1.8.3.5.2.8.4 1.1.7.3.3.5.7.7 1.1.1.3.3.9.3 1.8.1 1.1.1 1.4.1 4s0 2.9-.1 4c0 .9-.2 1.5-.3 1.8-.2.5-.4.8-.7 1.1-.3.3-.7.5-1.1.7-.3.1-.9.3-1.8.3-1.1.1-1.4.1-4 .1s-2.9 0-4-.1c-.9 0-1.5-.2-1.8-.3-.5-.2-.8-.4-1.1-.7-.3-.3-.5-.7-.7-1.1-.1-.3-.3-.9-.3-1.8C4 14.9 4 14.6 4 12s0-2.9.1-4c0-.9.2-1.5.3-1.8.2-.5.4-.8.7-1.1.3-.3.7-.5 1.1-.7.3-.1.9-.3 1.8-.3 1.1-.1 1.4-.1 4-.1Z" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...props}>
          <path d="M23 7.2a2.9 2.9 0 0 0-2-2C19.2 4.7 12 4.7 12 4.7s-7.2 0-9 .5a2.9 2.9 0 0 0-2 2C.5 9 .5 12 .5 12s0 3 .5 4.8a2.9 2.9 0 0 0 2 2c1.8.5 9 .5 9 .5s7.2 0 9-.5a2.9 2.9 0 0 0 2-2c.5-1.8.5-4.8.5-4.8s0-3-.5-4.8ZM9.7 15.1V8.9l6 3.1-6 3.1Z" />
        </svg>
      );
    case "telegram":
      return <Send size={size} />;
    case "substack":
    case "medium":
      return <Rss size={size} />;
    case "website":
      return <Globe2 size={size} />;
    default:
      return <LinkIcon size={size} />;
  }
}
/** Public facts from the Geo profile: current role and organisation, location,
 * and when the person joined Geo, with the curator season that follows from it. */
export function ProfileFacts({
  curator,
  firstObserved = null,
  compact = false,
  withHeadline = true,
  debates = 0,
  spaceEditor = false,
}: {
  curator: Curator;
  firstObserved?: string | null;
  compact?: boolean;
  /** Off when the surrounding heading already shows the role and organisation. */
  withHeadline?: boolean;
  /** Distinct Geo debates the person took part in; more than none makes them a debater. */
  debates?: number;
  /** Editor of a tracked space, from Geo's membership roster. */
  spaceEditor?: boolean;
}) {
  const p = curator.geoProfile;
  const head = headline(curator);
  const joined = joinedAt(curator, firstObserved);
  const season = seasonOf(curator, firstObserved);
  const facts: { icon: ReactNode; text: string; title: string }[] = [];
  if (head.text && withHeadline)
    facts.push({
      icon: <Briefcase size={12} />,
      text: head.text,
      title: "Role and organisation listed on the Geo profile",
    });
  if (p?.location)
    facts.push({
      icon: <MapPin size={12} />,
      text: p.location.name,
      title:
        p.location.relation === "country"
          ? "Country of residence on the Geo profile"
          : "Lives in, from the Geo profile",
    });
  if (joined.at)
    facts.push({
      icon: <CalendarDays size={12} />,
      text: `${joined.source === "profile" ? "Joined" : "First seen"} ${monthYear(joined.at)}${season ? ` · S${season === "s1" ? 1 : 2}` : ""}`,
      title:
        joined.source === "profile"
          ? `Geo profile created ${new Date(joined.at).toUTCString()}. Season 1 joined before 15 Aug 2026; Season 2 from that date.`
          : "No Geo profile date; earliest observed contribution shown instead.",
    });
  if (p?.geoTeam)
    facts.push({
      icon: <ShieldCheck size={12} />,
      text: "Geo team",
      title: "Listed in Geo's public Geo team list",
    });
  if (spaceEditor)
    facts.push({
      icon: <PenLine size={12} />,
      text: "Space editor",
      title: "Editor of a tracked space, from Geo's membership roster",
    });
  if (debates > 0)
    facts.push({
      icon: <MessageSquareQuote size={12} />,
      text: `Debater · ${debates}`,
      title: `Took part in ${debates} recorded Geo debate${debates === 1 ? "" : "s"}`,
    });
  if (!facts.length) return null;
  return (
    <ul className={`profile-facts ${compact ? "is-compact" : ""}`} aria-label="Profile facts">
      {facts.map((f) => (
        <li key={f.text} title={f.title}>
          {f.icon}
          <span>{f.text}</span>
        </li>
      ))}
    </ul>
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
/** Whatever public links the person has, on any platform: Geo profile values
 * first, then the original Atlas export with its historical follower counts. */
export function SocialLinks({
  curator,
  compact = false,
  empty,
}: {
  curator: Curator;
  compact?: boolean;
  /** Text shown when there are no links at all (cards say so; rails stay quiet). */
  empty?: string;
}) {
  const links = publicLinks(curator);
  return (
    <div className={`curator-socials ${compact ? "is-compact" : ""}`}>
      {links.map((link) => (
        <a
          href={link.url}
          key={link.platform}
          data-platform={link.platform}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${link.label} profile for ${curator.name}`}
          title={`${link.url}${link.followers != null ? ` · ${link.followers.toLocaleString()} followers in the imported Atlas snapshot` : ""}`}
        >
          <PlatformIcon platform={link.platform} size={compact ? 13 : 14} />
          {/* X's mark is its name, so a text label would just repeat the letter. */}
          {!compact && link.platform !== "x" && <span>{link.label}</span>}
          {!compact && link.followers != null && (
            <small>{compactCount(link.followers)}</small>
          )}
        </a>
      ))}
      {!links.length && empty && <span className="socials-empty">{empty}</span>}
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
  const status = normalizeStatus(annotation.status);
  const role = normalizeRole(annotation.internalRole);
  return (
    <div className="review-badges">
      <span
        className="review-badge"
        style={{ "--mark": STATUS[status].color } as CSSProperties}
      >
        <i />
        {labelStatus && "Review: "}
        {STATUS[status].label}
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
      {showRole && role && (
        <span
          className="review-badge"
          style={{ "--mark": INTERNAL_ROLES[role].color } as CSSProperties}
        >
          <i />
          Geo {INTERNAL_ROLES[role].label}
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
function GithubIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.4.7-4.1-1.4-4.1-1.4-.6-1.3-1.3-1.6-1.3-1.6-1.1-.7.1-.7.1-.7 1.2.1 1.9 1.2 1.9 1.2 1.1 1.9 2.9 1.4 3.6 1.1.1-.8.4-1.4.8-1.7-2.7-.3-5.5-1.3-5.5-6a4.7 4.7 0 0 1 1.2-3.2 4.3 4.3 0 0 1 .1-3.1s1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.5 1.1.4 2.4.1 3.1a4.7 4.7 0 0 1 1.2 3.2c0 4.7-2.9 5.7-5.6 6 .4.3.8 1 .8 2.1v3.1c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z" />
    </svg>
  );
}
function LinkedinIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M5 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM3 9h4v12H3V9Zm7 0h4v1.6c.6-1.1 2-2.2 4.1-2.2 4 0 4.9 2.8 4.9 6.6v6h-4v-5c0-1.5-.2-3-2-3s-2.2 1.4-2.2 2.9V21H10V9Z" />
    </svg>
  );
}
