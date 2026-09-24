import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Loader2 } from "lucide-react";
import {
  blankAnnotation,
  CLASSIFICATIONS,
  GEO_TEAM_ROLES,
  normalizeRole,
  normalizeStatus,
  STATUS,
  tierForRating,
  type Activity,
  type Annotation,
  type Curator,
  type Snapshot,
} from "../shared/model";
import { reviewSchema } from "../shared/review-schema";
import { activityStatus, snapshotStale } from "../shared/analytics";
import { api } from "./api";
import { RatingStars } from "./CuratorContext";

/** One-line team assessment that saves on every change: the observed activity
 * status beside it, then classification, stars (the tier follows) and Geo
 * team role. Notes, sources and follow-up stay in the full assessment. */
export default function QuickAssessment({
  curator,
  annotation,
  snapshot,
  events,
  canEdit,
  compact = false,
  onSaved,
  onConflict,
  onOpen,
}: {
  curator: Curator;
  /** The saved record; absent while private assessments are still loading. */
  annotation?: Annotation;
  snapshot: Snapshot;
  /** All-history contributions, for the automatic status. */
  events: Activity[];
  canEdit: boolean;
  compact?: boolean;
  onSaved: (a: Annotation) => void;
  /** Another editor saved first: the caller reloads and the row shows the saved record. */
  onConflict: (message: string) => void;
  /** Opens the full assessment (notes, sources, follow-up). */
  onOpen?: () => void;
}) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [flash, setFlash] = useState(false);
  // Set inside the effect, so StrictMode's simulated unmount in development
  // cannot leave the guard false for the component's real life.
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(false), 1800);
    return () => clearTimeout(t);
  }, [flash]);
  const base = annotation ?? blankAnnotation(curator.id);
  const status = normalizeStatus(base.status),
    role = normalizeRole(base.internalRole);
  const observed = activityStatus(curator, events, snapshot);
  const stale = snapshotStale(snapshot);
  const disabled = !canEdit || !annotation || saving;
  const save = async (patch: Partial<Annotation>) => {
    const next = { ...base, ...patch };
    const review = base.review
      ? {
          ...base.review,
          // A record sent back to Unreviewed cannot stay a completed review.
          state:
            base.review.state === "completed" &&
            normalizeStatus(next.status) === "new"
              ? ("open" as const)
              : base.review.state,
        }
      : undefined;
    const fields = {
      status: normalizeStatus(next.status),
      tier: tierForRating(next.rating),
      internalRole: normalizeRole(next.internalRole),
      rating: next.rating,
      notes: next.notes,
      riskState: next.riskState,
      accountType: next.accountType,
      revision: base.revision,
      ...(review ? { review } : {}),
    };
    const parsed = reviewSchema.safeParse(fields);
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join(" "));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await api<Annotation>(
        `/reviews/${encodeURIComponent(curator.id)}`,
        { method: "PUT", body: JSON.stringify(parsed.data) },
      );
      if (!live.current) return;
      onSaved(saved);
      setFlash(true);
    } catch (e) {
      if (!live.current) return;
      const message = (e as Error).message;
      if (message.includes("Another editor")) onConflict(message);
      else setError(message);
    } finally {
      if (live.current) setSaving(false);
    }
  };
  return (
    <div
      className={`quick-assessment ${compact ? "is-compact" : ""}`}
      aria-label={`Quick assessment for ${curator.name}`}
    >
      <span
        className={`auto-status is-${stale ? "stale" : observed}`}
        title={
          stale
            ? "Automatic status is paused while the source snapshot is stale."
            : observed === "active"
              ? "Observed: a recorded contribution in the last 90 days."
              : observed === "inactive"
                ? "Observed: no recorded contribution in the last 90 days."
                : "Observed: not enough attributable history."
        }
      >
        <i aria-hidden="true" />
        {stale
          ? "Paused"
          : observed === "active"
            ? "Active"
            : observed === "inactive"
              ? "Inactive"
              : "Unknown"}
      </span>
      <select
        aria-label={`Classification for ${curator.name}`}
        value={status}
        disabled={disabled}
        onChange={(e) =>
          save({ status: e.target.value as Annotation["status"] })
        }
      >
        {CLASSIFICATIONS.map((v) => (
          <option key={v} value={v}>
            {STATUS[v].label}
          </option>
        ))}
      </select>
      <RatingStars
        rating={base.rating}
        disabled={disabled}
        onChange={(rating) => save({ rating, tier: tierForRating(rating) })}
      />
      <select
        aria-label={`Geo team role for ${curator.name}`}
        value={role}
        disabled={disabled}
        onChange={(e) =>
          save({ internalRole: e.target.value as Annotation["internalRole"] })
        }
      >
        <option value="">No Geo role</option>
        {Object.entries(GEO_TEAM_ROLES).map(([v, r]) => (
          <option key={v} value={v}>
            {r.label}
          </option>
        ))}
      </select>
      <span className="quick-state" role="status">
        {saving ? (
          <>
            <Loader2 size={12} className="spin" /> Saving
          </>
        ) : flash ? (
          <>
            <Check size={12} /> Saved
          </>
        ) : !annotation ? (
          "Loading"
        ) : !canEdit ? (
          "Read only"
        ) : (
          ""
        )}
      </span>
      {onOpen && (
        <button className="text-link quick-open" onClick={onOpen}>
          {compact ? "Notes" : "Full assessment"} <ArrowUpRight size={12} />
        </button>
      )}
      {error && (
        <span className="quick-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
