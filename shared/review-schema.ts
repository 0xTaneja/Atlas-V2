import { z } from "zod";
import type { Annotation, Curator, ReviewRecord, Snapshot } from "./model";
import { citationKey, proposalEvent } from "./trace";
const id = z.string().min(1).max(500);
const timestamp = z.string().datetime({ offset: true });
const eventSchema = z
  .object({
    id,
    accountId: id.nullable(),
    spaceId: id.nullable(),
    kind: z.enum([
      "edit",
      "proposal",
      "governance-vote",
      "entity-vote",
      "comment",
      "debate",
      "ranking",
    ]),
    spaceIds: z.array(id).max(100).optional(),
    entityIds: z.array(id).max(500).optional(),
    workTypes: z
      .array(z.enum(["injection", "dataset", "fact-check"]))
      .max(3)
      .optional(),
    observedKinds: z
      .array(z.enum(["comment", "ranking", "debate"]))
      .max(3)
      .optional(),
    occurredAt: timestamp,
    title: z.string().max(10000),
    sourceId: id,
    version: z.number().int().min(0).optional(),
    attribution: z.enum(["source", "unknown"]),
    vote: z
      .object({ kind: z.number().int().min(0), value: z.number().int().min(0) })
      .strict()
      .optional(),
    target: z.string().max(10000).optional(),
    stance: z.enum(["supported", "opposed"]).optional(),
  })
  .strict();
const proposalSchema = z
  .object({
    workTypes: z
      .array(z.enum(["injection", "dataset", "fact-check"]))
      .max(3)
      .optional(),
    id,
    spaceId: id,
    accountId: id,
    name: z.string().max(10000),
    version: z.number().int().min(0),
    createdAt: timestamp,
    executedAt: timestamp.nullable(),
    unexecutableAt: timestamp.nullable(),
    mode: z.string().max(100),
    yes: z.string().max(100),
    no: z.string().max(100),
    abstain: z.string().max(100),
    startsAt: timestamp.nullable(),
    endsAt: timestamp.nullable(),
    actions: z
      .array(
        z
          .object({
            type: z.string().max(500),
            targetId: id.nullable(),
            contentUri: z.string().max(5000).nullable(),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
export const traceReviewSchema = z
  .object({
    state: z.enum(["open", "follow-up", "completed"]),
    citations: z
      .array(
        z
          .object({
            number: z.number().int().positive(),
            event: eventSchema,
            proposal: proposalSchema.optional(),
            capturedAt: timestamp,
            snapshotAt: timestamp.nullable(),
          })
          .strict(),
      )
      .max(100),
    nextCitationNumber: z.number().int().positive().max(1000000),
    windowDays: z.union([
      z.literal(0),
      z.literal(7),
      z.literal(30),
      z.literal(90),
      z.literal(180),
      z.literal(365),
    ]),
    scope: id,
    snapshotAt: timestamp.nullable(),
    workflow: z
      .object({
        owner: z.string().max(120),
        priority: z.enum(["normal", "high", "urgent"]),
        dueAt: timestamp.nullable(),
        reason: z.string().max(1000),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (
      new Set(r.citations.map((c) => c.number)).size !== r.citations.length ||
      new Set(r.citations.map((c) => citationKey(c.event))).size !==
        r.citations.length ||
      r.citations.some((c) => c.number >= r.nextCitationNumber)
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Citation numbers and source references must be unique; removed numbers cannot be reused.",
      });
  });
export const reviewSchema = z
  .object({
    // `inactive`, `sybil` and `dormant-sybil` stay accepted so older backups
    // import; the workspace reads and saves them as `dormant`.
    status: z.enum([
      "new",
      "active",
      "duplicate",
      "dormant",
      "inactive",
      "sybil",
      "dormant-sybil",
    ]),
    tier: z.enum(["", "platinum", "gold", "silver", "copper"]),
    internalRole: z.enum([
      "",
      "core-team",
      "core-devs",
      "content-editors",
      "content-devs",
      "s1-curator",
      "debater",
    ]),
    rating: z.number().int().min(0).max(5),
    notes: z.string().max(20000),
    riskState: z.enum(["none", "suspected", "confirmed"]),
    accountType: z.enum(["unknown", "human", "automation", "test"]),
    revision: z.number().int().min(0),
    resolveConflicts: z.boolean().optional(),
    review: traceReviewSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      (v.status === "sybil" || v.status === "dormant-sybil") &&
      (v.riskState !== "confirmed" || !v.notes.trim())
    )
      ctx.addIssue({
        code: "custom",
        message:
          "A retained Sybil classification needs confirmed risk and an evidence note; choose Dormant instead.",
      });
    if (
      v.review?.state === "completed" &&
      (!v.notes.trim() || v.status === "new")
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Choose a classification and write an assessment before completing the review.",
      });
  });
/** New attachments are reconstructed from our factual snapshot. Existing captures stay immutable. */
export function resolveReviewEvidence(
  review: ReviewRecord,
  previous: Annotation,
  curator: Curator,
  snapshot: Snapshot,
): ReviewRecord {
  if (
    previous.review &&
    review.nextCitationNumber < previous.review.nextCitationNumber
  )
    throw new Error(
      "Citation numbers cannot move backwards. Reload the current review.",
    );
  const old = new Map(
    previous.review?.citations.map((c) => [citationKey(c.event), c]) ?? [],
  );
  const events = new Map(snapshot.activities.map((e) => [citationKey(e), e]));
  for (const p of snapshot.proposals) {
    const event = proposalEvent(p);
    if (!events.has(citationKey(event))) events.set(citationKey(event), event);
  }
  return {
    ...review,
    citations: review.citations.map((pin) => {
      const saved = old.get(citationKey(pin.event));
      if (saved) {
        if (saved.number !== pin.number)
          throw new Error("An attached citation cannot be renumbered.");
        return saved;
      }
      if (pin.number < (previous.review?.nextCitationNumber ?? 1))
        throw new Error("A removed citation number cannot be reused.");
      const event = events.get(citationKey(pin.event));
      if (
        !event ||
        !event.accountId ||
        !curator.accountIds.includes(event.accountId)
      )
        throw new Error(
          "This source is not available for this curator. Refresh the source history before attaching it.",
        );
      const proposal =
        event.version == null
          ? undefined
          : snapshot.proposals.find(
              (p) => p.id === event.sourceId && p.version === event.version,
            );
      return {
        number: pin.number,
        event,
        ...(proposal ? { proposal } : {}),
        capturedAt: new Date().toISOString(),
        snapshotAt: snapshot.fetchedAt,
      };
    }),
  };
}
