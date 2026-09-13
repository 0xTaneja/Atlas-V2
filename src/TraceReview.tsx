import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  Clock3,
  LockKeyhole,
  Pin,
  Trash2,
} from "lucide-react";
import { Avatar, api, date, download } from "./DataViews";
import TraceDialog from "./TraceDialog";
import {
  INTERNAL_ROLES,
  STATUS,
  TIERS,
  type Annotation,
  type Curator,
  type ReviewCitation,
} from "../shared/model";
import { activityLabel, emptyReview, reviewMarkdown } from "../shared/trace";
import { reviewSchema } from "../shared/review-schema";

export function Assessment({
  curator,
  draft,
  onChange,
  onClose,
  onSaved,
  onReload,
  onSource,
}: {
  curator: Curator;
  draft: Annotation;
  onChange: (a: Annotation) => void;
  onClose: () => void;
  onSaved: (a: Annotation) => void;
  onReload: () => Promise<void>;
  onSource: (p: ReviewCitation) => void;
}) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [resolveConflicts, setResolveConflicts] = useState(false);
  const [audit, setAudit] = useState<
    | { at: string; actor: string; previous: string | null; next: string }[]
    | null
  >(null);
  const review = draft.review ?? emptyReview();
  const change = <K extends keyof Annotation>(key: K, value: Annotation[K]) =>
    onChange({ ...draft, [key]: value });
  const save = async (state: "follow-up" | "completed") => {
    const {
      status,
      tier,
      internalRole,
      rating,
      notes,
      riskState,
      accountType,
      revision,
    } = draft;
    const fields = {
      status,
      tier,
      internalRole,
      rating,
      notes,
      riskState,
      accountType,
      revision,
      resolveConflicts,
      review: { ...review, state },
    };
    const parsed = reviewSchema.safeParse(fields);
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join(" "));
      return;
    }
    if (state === "completed" && draft.conflicts.length && !resolveConflicts) {
      setError(
        "Resolve the preserved migration questions before completing this review.",
      );
      return;
    }
    setSaving(true);
    setError("");
    try {
      onSaved(
        await api<Annotation>(`/reviews/${encodeURIComponent(curator.id)}`, {
          method: "PUT",
          body: JSON.stringify(parsed.data),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <TraceDialog
      title="Write assessment"
      onClose={() => {
        if (!saving) onClose();
      }}
      className="assessment-dialog"
    >
      <div className="assessment-header">
        <Avatar curator={curator} large />
        <div>
          <span className="eyebrow">Private curator review</span>
          <h2>{curator.name}</h2>
          <p>Follow the source. Document your judgment.</p>
        </div>
      </div>
      <div className="assessment-layout">
        <div className="review-editor">
          <label className="field" htmlFor="assessment-notes">
            Your assessment{" "}
            <small>Use [1], [2] to cite attached sources.</small>
          </label>
          <textarea
            id="assessment-notes"
            disabled={saving}
            value={draft.notes}
            maxLength={20000}
            onChange={(e) => change("notes", e.target.value)}
            placeholder="What did you observe? Explain your classification and what remains uncertain…"
          />
          <div className="citation-heading">
            <Pin size={14} />
            <strong>Attached evidence</strong>
            <span>{review.citations.length} sources</span>
          </div>
          {!review.citations.length && (
            <p className="muted">
              No sources attached. You can keep this review for follow-up while
              you gather evidence.
            </p>
          )}
          {review.citations.map((p) => (
            <div className="review-citation" key={p.number}>
              <button onClick={() => onSource(p)}>
                <span className="pin-number">{p.number}</span>
                <span>
                  <strong>{p.event.title || "Untitled source record"}</strong>
                  <small>
                    {activityLabel[p.event.kind]} · {date(p.event.occurredAt)}
                  </small>
                </span>
              </button>
              <button
                className="icon-button"
                disabled={saving}
                aria-label={`Remove citation ${p.number}`}
                onClick={() =>
                  change("review", {
                    ...review,
                    citations: review.citations.filter(
                      (c) => c.number !== p.number,
                    ),
                  })
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <p className="assessment-context">
            Sources retain their captured version when saved. Review notes and
            classifications are private to the editor workspace.
          </p>
          {draft.conflicts.length > 0 && (
            <div className="migration-note">
              <b>Preserved migration questions</b>
              {draft.conflicts.map((c, i) => (
                <p key={i}>{c}</p>
              ))}
            </div>
          )}
          <details className="source-details">
            <summary>Preserved annotation sources</summary>
            {draft.provenance.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            {draft.legacyBadge && <p>Legacy badge: {draft.legacyBadge}</p>}
            {!draft.provenance.length && <p>No imported annotation sources.</p>}
          </details>
          <button
            className="text-link"
            onClick={() =>
              api<typeof audit>(
                `/reviews/${encodeURIComponent(curator.id)}/audit`,
              )
                .then(setAudit)
                .catch((e) => setError(e.message))
            }
          >
            <Clock3 size={14} />
            View review history
          </button>
          {audit && (
            <div className="audit-log">
              {audit.length ? (
                audit.map((entry, i) => (
                  <details key={i}>
                    <summary>
                      {date(entry.at)} · {entry.actor}
                    </summary>
                    <pre>{entry.next}</pre>
                  </details>
                ))
              ) : (
                <p>No changes since migration.</p>
              )}
            </div>
          )}
        </div>
        <div className="review-properties">
          <fieldset disabled={saving}>
            <label className="field">
              Classification
              <select
                aria-label="Classification"
                value={draft.status}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    status: e.target.value as Annotation["status"],
                    tier: ["active", "inactive"].includes(e.target.value)
                      ? draft.tier
                      : "",
                  })
                }
              >
                {Object.entries(STATUS).map(([v, s]) => (
                  <option key={v} value={v}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Curator tier
              <select
                aria-label="Curator tier"
                value={draft.tier}
                disabled={!["active", "inactive"].includes(draft.status)}
                onChange={(e) =>
                  change("tier", e.target.value as Annotation["tier"])
                }
              >
                <option value="">Not assigned</option>
                {Object.keys(TIERS).map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Internal role
              <select
                aria-label="Internal role"
                value={draft.internalRole}
                onChange={(e) =>
                  change(
                    "internalRole",
                    e.target.value as Annotation["internalRole"],
                  )
                }
              >
                <option value="">None</option>
                {Object.entries(INTERNAL_ROLES).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <details
              className="advanced-review"
              open={
                draft.riskState !== "none" || draft.accountType !== "unknown"
              }
            >
              <summary>Risk, account type & rating</summary>
              <label className="field">
                Risk assessment
                <select
                  aria-label="Risk assessment"
                  value={draft.riskState}
                  onChange={(e) =>
                    change(
                      "riskState",
                      e.target.value as Annotation["riskState"],
                    )
                  }
                >
                  <option value="none">No assessment</option>
                  <option value="suspected">Needs investigation</option>
                  <option value="confirmed">Confirmed with evidence</option>
                </select>
              </label>
              <label className="field">
                Account type
                <select
                  aria-label="Account type"
                  value={draft.accountType}
                  onChange={(e) =>
                    change(
                      "accountType",
                      e.target.value as Annotation["accountType"],
                    )
                  }
                >
                  {["unknown", "human", "automation", "test"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Rating
                <select
                  aria-label="Rating"
                  value={draft.rating}
                  onChange={(e) => change("rating", Number(e.target.value))}
                >
                  <option value={0}>Unrated</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
              </label>
            </details>
            {draft.conflicts.length > 0 && (
              <label className="resolve-checkbox">
                <input
                  type="checkbox"
                  checked={resolveConflicts}
                  onChange={(e) => setResolveConflicts(e.target.checked)}
                />
                I reviewed and resolved the migration questions.
              </label>
            )}
            <p className="muted">
              Classification is a team decision. A gap in observed history does
              not establish inactivity.
            </p>
          </fieldset>
        </div>
      </div>
      {error && (
        <div className="assessment-error" role="alert">
          <p>{error}</p>
          {error.includes("Another editor") && (
            <button
              className="secondary"
              onClick={() =>
                onReload()
                  .then(onClose)
                  .catch((e) => setError(e.message))
              }
            >
              Discard draft and load saved version
            </button>
          )}
        </div>
      )}
      <footer className="assessment-footer">
        <span>
          <LockKeyhole size={12} />
          Revision {draft.revision} · Saved with your identity
        </span>
        <div>
          <button
            className="secondary"
            disabled={saving}
            onClick={() => save("follow-up")}
          >
            {saving ? "Saving…" : "Keep for follow-up"}
          </button>
          <button
            className="primary"
            disabled={saving}
            onClick={() => save("completed")}
          >
            Complete review <ArrowRight size={15} />
          </button>
        </div>
      </footer>
    </TraceDialog>
  );
}
export function CompletedReview({
  curator,
  annotation,
  onClose,
  onNext,
  onEdit,
}: {
  curator: Curator;
  annotation: Annotation;
  onClose: () => void;
  onNext: () => void;
  onEdit: () => void;
}) {
  return (
    <TraceDialog
      title="Saved assessment"
      onClose={onClose}
      className="completion-dialog"
    >
      <div className="completion">
        <span className="complete-mark">
          <Check size={24} />
        </span>
        <h2>A review with a record.</h2>
        <p>
          {curator.name} ·{" "}
          {annotation.review?.state === "completed"
            ? "Review completed"
            : "Saved for follow-up"}
        </p>
        <article className="review-document">
          <span className="eyebrow">Atlas · Private team assessment</span>
          <h3>{curator.name}</h3>
          <div className="review-status">
            <i style={{ background: STATUS[annotation.status].color }} />
            {STATUS[annotation.status].label}
            {annotation.tier && <span> · {annotation.tier}</span>}
          </div>
          <p>{annotation.notes || "No written assessment."}</p>
          <div className="document-citations">
            {annotation.review?.citations.map((p) => (
              <p key={p.number}>
                [{p.number}] {p.event.title} · {date(p.event.occurredAt)}
                <small>{p.event.sourceId}</small>
              </p>
            ))}
          </div>
          <small>
            Revision {annotation.revision} · {date(annotation.updatedAt)} ·{" "}
            {annotation.updatedBy}
          </small>
        </article>
        <div className="completion-actions">
          <button
            className="secondary"
            onClick={() =>
              download(
                `atlas-review-${curator.id.replace(/[^a-z0-9-]/gi, "-")}.md`,
                reviewMarkdown(curator, annotation),
                "text/markdown",
              )
            }
          >
            <ArrowDownToLine size={15} />
            Export review
          </button>
          <button className="secondary" onClick={onEdit}>
            Edit assessment
          </button>
          <button className="primary" onClick={onNext}>
            Next review <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </TraceDialog>
  );
}
