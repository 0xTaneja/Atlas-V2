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
  CLASSIFICATIONS,
  GEO_TEAM_ROLES,
  normalizeRole,
  normalizeStatus,
  STATUS,
  tierForRating,
  type Annotation,
  type Curator,
  type ReviewCitation,
} from "../shared/model";
import { activityLabel, emptyReview, reviewMarkdown } from "../shared/trace";
import { reviewSchema } from "../shared/review-schema";
import { RatingStars } from "./CuratorContext";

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
    onChange({
      ...draft,
      [key]: value,
      ...(key === "rating" ? { tier: tierForRating(Number(value)) } : {}),
    });
  const workflow = review.workflow ?? {
    owner: "",
    priority: "normal" as const,
    dueAt: null,
    reason: "",
  };
  const setWorkflow = (patch: Partial<typeof workflow>) =>
    onChange({
      ...draft,
      review: { ...review, workflow: { ...workflow, ...patch } },
    });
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
      status: normalizeStatus(status),
      tier: tierForRating(rating),
      internalRole: normalizeRole(internalRole),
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
            <strong>Saved review sources</strong>
            <span>{review.citations.length} sources</span>
          </div>
          {!review.citations.length && (
            <p className="muted">
              No sources saved. You can keep this review for follow-up while you
              gather evidence.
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
                value={normalizeStatus(draft.status)}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    status: e.target.value as Annotation["status"],
                    tier: tierForRating(draft.rating),
                  })
                }
              >
                {CLASSIFICATIONS.map((v) => (
                  <option key={v} value={v}>
                    {STATUS[v].label}
                  </option>
                ))}
              </select>
              <small>
                Active or inactive is observed automatically and shown beside
                the profile; it is not a classification.
              </small>
            </label>
            <div className="field review-rating-field">
              <span>Curator rating & tier</span>
              <RatingStars
                rating={draft.rating}
                onChange={(rating) => change("rating", rating)}
                disabled={saving}
              />
              <strong>{tierForRating(draft.rating) || "Unrated"}</strong>
              <small>1–2★ Copper · 3★ Silver · 4★ Gold · 5★ Platinum</small>
              {!!draft.tier && draft.tier !== tierForRating(draft.rating) && (
                <small>
                  Previous tier: {draft.tier}. Saving aligns it with the star
                  rating.
                </small>
              )}
            </div>
            <label className="field">
              Geo team
              <select
                aria-label="Geo team"
                value={normalizeRole(draft.internalRole)}
                onChange={(e) =>
                  change(
                    "internalRole",
                    e.target.value as Annotation["internalRole"],
                  )
                }
              >
                <option value="">Not on the Geo team</option>
                {Object.entries(GEO_TEAM_ROLES).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r.label}
                  </option>
                ))}
              </select>
              <small>
                Season and debater roles are observed from Geo, not assigned.
              </small>
            </label>
            <details className="review-workflow" open={!!review.workflow}>
              <summary>Follow-up ownership & timing</summary>
              <label className="field">
                Owner
                <input
                  aria-label="Review owner"
                  maxLength={120}
                  value={workflow.owner}
                  placeholder="Teammate name or handle"
                  onChange={(e) => setWorkflow({ owner: e.target.value })}
                />
              </label>
              <label className="field">
                Priority
                <select
                  aria-label="Review priority"
                  value={workflow.priority}
                  onChange={(e) =>
                    setWorkflow({
                      priority: e.target.value as typeof workflow.priority,
                    })
                  }
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
              <label className="field">
                Review by (UTC)
                <input
                  aria-label="Review due date"
                  type="date"
                  value={workflow.dueAt?.slice(0, 10) ?? ""}
                  onChange={(e) =>
                    setWorkflow({
                      dueAt: e.target.value
                        ? new Date(
                            `${e.target.value}T23:59:59.000Z`,
                          ).toISOString()
                        : null,
                    })
                  }
                />
              </label>
              <label className="field">
                Follow-up reason
                <textarea
                  aria-label="Follow-up reason"
                  maxLength={1000}
                  rows={3}
                  value={workflow.reason}
                  placeholder="What should be checked next?"
                  onChange={(e) => setWorkflow({ reason: e.target.value })}
                />
              </label>
              <small>
                Private team coordination. Saving a follow-up sends no email or
                notification.
              </small>
            </details>
            <details
              className="advanced-review"
              open={
                draft.riskState !== "none" || draft.accountType !== "unknown"
              }
            >
              <summary>Risk & account type</summary>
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
            <i
              style={{
                background: STATUS[normalizeStatus(annotation.status)].color,
              }}
            />
            {STATUS[normalizeStatus(annotation.status)].label}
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
