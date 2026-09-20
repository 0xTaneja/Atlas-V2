import {
  type Activity,
  type Annotation,
  type Curator,
  type Proposal,
  type ReviewRecord,
  type Snapshot,
} from "./model";

export const activityLabel: Record<Activity["kind"], string> = {
  edit: "Edit",
  proposal: "Proposal",
  "governance-vote": "Governance vote",
  "entity-vote": "Entity vote",
  comment: "Comment",
  debate: "Debate",
  ranking: "Ranking",
};
export function emptyReview(): ReviewRecord {
  return {
    state: "open",
    citations: [],
    nextCitationNumber: 1,
    windowDays: 30,
    scope: "all",
    snapshotAt: null,
  };
}
export function proposalEvent(p: Proposal): Activity {
  return {
    id: `proposal:${p.id}:${p.version}`,
    sourceId: p.id,
    kind: "proposal",
    ...(p.workTypes?.length ? { workTypes: p.workTypes } : {}),
    accountId: p.accountId,
    spaceId: p.spaceId,
    title: p.name,
    version: p.version,
    occurredAt: p.createdAt,
    attribution: "source",
  };
}
/** A proposal's current event ID can be reused by Geo across versions. */
export function citationKey(event: Activity): string {
  return JSON.stringify(
    event.kind === "proposal"
      ? ["proposal", event.sourceId, event.version ?? null]
      : ["activity", event.id, event.version ?? null],
  );
}
export function eventSpaces(e: Activity): string[] {
  return [
    ...new Set([...(e.spaceIds ?? []), ...(e.spaceId ? [e.spaceId] : [])]),
  ];
}
export function indexActivity(snapshot: Snapshot) {
  const byAccount = new Map<string, Activity[]>();
  const records = new Map(snapshot.activities.map((e) => [citationKey(e), e]));
  for (const proposal of snapshot.proposals) {
    const event = proposalEvent(proposal),
      key = citationKey(event);
    const existing = records.get(key);
    records.set(key, {
      ...existing,
      ...event,
      id: existing?.id ?? event.id,
      workTypes: [
        ...new Set([
          ...(existing?.workTypes ?? []),
          ...(event.workTypes ?? []),
        ]),
      ],
    });
  }
  for (const e of records.values()) {
    if (!e.accountId) continue;
    const rows = byAccount.get(e.accountId) ?? [];
    rows.push(e);
    byAccount.set(e.accountId, rows);
  }
  for (const rows of byAccount.values())
    rows.sort(
      (a, b) =>
        b.occurredAt.localeCompare(a.occurredAt) || a.id.localeCompare(b.id),
    );
  return byAccount;
}
export function curatorActivity(
  c: Curator,
  index: Map<string, Activity[]>,
  days: number,
  now = Date.now(),
) {
  const unique = new Map(
    c.accountIds
      .flatMap((id) => index.get(id) ?? [])
      .map((e) => [citationKey(e), e]),
  );
  return [...unique.values()]
    .filter(
      (e) =>
        Number.isFinite(Date.parse(e.occurredAt)) &&
        Date.parse(e.occurredAt) <= now &&
        (!days || Date.parse(e.occurredAt) > now - days * 86400000),
    )
    .sort(
      (a, b) =>
        Date.parse(b.occurredAt) - Date.parse(a.occurredAt) ||
        a.id.localeCompare(b.id),
    );
}
export interface TraceGroup {
  id: string;
  name: string;
  kind: string;
  roles: string[];
  events: Activity[];
}
export function traceGroups(
  c: Curator,
  snapshot: Snapshot,
  events: Activity[],
): TraceGroup[] {
  const mapped = new Map(snapshot.spaces.map((s) => [s.id, s]));
  const groups = new Map<string, TraceGroup>();
  const add = (id: string) => {
    if (!groups.has(id)) {
      const s = mapped.get(id);
      groups.set(id, {
        id,
        name:
          s?.name ??
          (id === "unattributed"
            ? "Space not attributed"
            : `Geo space ${id.slice(0, 8)}…`),
        kind:
          s?.kind ??
          (id === "unattributed" ? "Unknown space" : "Outside mapped spaces"),
        roles: [],
        events: [],
      });
    }
    return groups.get(id)!;
  };
  for (const m of snapshot.memberships)
    if (c.accountIds.includes(m.accountId)) {
      const g = add(m.spaceId);
      if (!g.roles.includes(m.role)) g.roles.push(m.role);
    }
  for (const e of events) {
    const spaces = eventSpaces(e);
    for (const id of spaces.length ? spaces : ["unattributed"])
      add(id).events.push(e);
  }
  return [...groups.values()].sort(
    (a, b) => b.events.length - a.events.length || a.name.localeCompare(b.name),
  );
}
export function reviewReason(a?: Annotation): string {
  if (a?.conflicts.length) return "Conflicting assessments";
  if (a?.review?.state === "follow-up") return "Follow-up requested";
  if (a?.riskState === "suspected") return "Investigation requested";
  if (a?.review?.state === "completed") return "Completed review";
  if (a?.status && a.status !== "new") return "Existing assessment";
  return "First assessment";
}
export function reviewMarkdown(c: Curator, a: Annotation): string {
  const r = a.review;
  const lines = [
    `# Atlas review: ${c.name}`,
    "",
    `Curator ID: ${c.id}`,
    `Review state: ${r?.state ?? "open"}`,
    `Classification: ${a.status}`,
    `Tier: ${a.tier || "Not assigned"}`,
    `Internal role: ${a.internalRole || "None"}`,
    `Risk assessment: ${a.riskState}`,
    `Account type: ${a.accountType}`,
    `Rating: ${a.rating || "Unrated"}`,
    `Reviewer: ${a.updatedBy}`,
    `Saved: ${a.updatedAt}`,
    `Revision: ${a.revision}`,
    "",
    "## Assessment",
    "",
    a.notes,
    "",
    "## Source references",
    "",
    `Scope: ${r?.scope ?? "all"} · Window: ${r?.windowDays || "all available"} days`,
    `Snapshot: ${r?.snapshotAt ?? "Unknown"}`,
    "History is partial. Missing observations do not establish inactivity.",
    "",
  ];
  for (const pin of r?.citations ?? []) {
    lines.push(
      `[${pin.number}] ${pin.event.title}`,
      `Kind: ${activityLabel[pin.event.kind]} · Observed: ${pin.event.occurredAt}`,
      `Event: ${pin.event.id}`,
      `Source: ${pin.event.sourceId}`,
      `Author account: ${pin.event.accountId ?? "Unknown"}`,
      `Spaces: ${eventSpaces(pin.event).join(", ") || "Not attributed"}`,
      `Captured: ${pin.capturedAt} · Snapshot: ${pin.snapshotAt ?? "Unknown"}`,
      ...(pin.event.version != null ? [`Version: ${pin.event.version}`] : []),
      "",
    );
  }
  return lines.join("\n");
}
