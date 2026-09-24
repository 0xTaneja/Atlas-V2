import { graphql, paginate, timestamp, dedupe } from "./geo";
import { SEMANTIC_TYPES } from "./semantic-activity";
import type { Activity, Debate, Snapshot } from "../shared/model";

/** Geo's Participants relation on Debate records, verified 2026-09-17. */
export const PARTICIPANTS_RELATION = "0b9b1a35206844318f7d2350f958a728";
const PAGE = "pageInfo { endCursor hasNextPage }";
interface DebateRow {
  id: string;
  name: string | null;
  createdAt: string | null;
  spaceIds: string[];
  relationsList: {
    typeEntity: { name: string | null } | null;
    toEntityId: string;
    toEntity: { name: string | null } | null;
  }[];
}
/** Pure mapping: a debate record plus the set of verified personal spaces. */
export function mapDebate(row: DebateRow, personal: Set<string>): Debate | null {
  const createdAt = timestamp(row.createdAt);
  if (!createdAt) return null;
  const rel = (name: string) =>
    row.relationsList.filter((r) => r.typeEntity?.name === name);
  const supported = new Set(rel("Supported by").map((r) => r.toEntityId));
  const opposed = new Set(rel("Opposed by").map((r) => r.toEntityId));
  const participants = [
    ...new Set(rel("Participants").map((r) => r.toEntityId)),
  ]
    .filter((id) => personal.has(id))
    .map((accountId) => ({
      accountId,
      stance: supported.has(accountId)
        ? ("supported" as const)
        : opposed.has(accountId)
          ? ("opposed" as const)
          : null,
    }));
  const claim = rel("Claims")[0];
  const spaceIds = [...new Set(row.spaceIds ?? [])];
  return {
    id: row.id,
    name: row.name?.trim() || "Untitled debate",
    spaceId: spaceIds.length === 1 ? spaceIds[0] : null,
    spaceIds,
    createdAt,
    ...(claim ? { claimId: claim.toEntityId } : {}),
    ...(claim?.toEntity?.name ? { claimName: claim.toEntity.name.trim() } : {}),
    participants,
    ...(rel("Debate videos")[0] ? { videoId: rel("Debate videos")[0].toEntityId } : {}),
    ...(rel("Transcripts")[0] ? { transcriptId: rel("Transcripts")[0].toEntityId } : {}),
  };
}
/** Participation is a contribution of the participant, dated by the debate record.
 * The recording account's edits stay edits; they do not become debates. */
export function debateEvents(debate: Debate): Activity[] {
  return debate.participants.map((p) => ({
    id: `debate:${debate.id}:${p.accountId}`,
    accountId: p.accountId,
    spaceId: debate.spaceId,
    ...(debate.spaceIds.length ? { spaceIds: debate.spaceIds } : {}),
    kind: "debate",
    occurredAt: debate.createdAt,
    title: debate.name,
    sourceId: debate.id,
    entityIds: [debate.id, ...(debate.claimId ? [debate.claimId] : [])],
    ...(debate.claimName ? { target: debate.claimName } : {}),
    ...(p.stance ? { stance: p.stance } : {}),
    attribution: "source",
  }));
}
/** Every Geo debate (a few hundred at most), with participants verified as
 * personal spaces so a claim or organisation can never become a debater. */
export async function syncDebates(snapshot: Snapshot) {
  const r = await paginate<DebateRow>(
    `query AtlasDebates($after: Cursor) { entitiesConnection(first: 50, after: $after, typeId: "${SEMANTIC_TYPES.debate}", orderBy: CREATED_AT_DESC) { ${PAGE} nodes { id name createdAt spaceIds relationsList(first: 60) { typeEntity { name } toEntityId toEntity { name } } } } }`,
    "entitiesConnection",
    {},
    10,
  );
  const candidates = [
    ...new Set(
      r.nodes.flatMap((d) =>
        d.relationsList
          .filter((x) => x.typeEntity?.name === "Participants")
          .map((x) => x.toEntityId),
      ),
    ),
  ];
  const personal = new Set<string>();
  for (let i = 0; i < candidates.length; i += 80) {
    const data = await graphql<{
      spacesConnection: { nodes: { id: string; type: string }[] };
    }>(
      "query AtlasDebateParticipants($ids:[UUID!]!) { spacesConnection(first:100, filter:{id:{in:$ids}}) {nodes{id type}} }",
      { ids: candidates.slice(i, i + 80) },
    );
    for (const s of data.spacesConnection.nodes)
      if (s.type === "PERSONAL") personal.add(s.id);
  }
  const debates = r.nodes
    .map((row) => mapDebate(row, personal))
    .filter((d): d is Debate => !!d);
  const known = new Map((snapshot.debates ?? []).map((d) => [d.id, d]));
  for (const d of debates) known.set(d.id, d);
  snapshot.debates = [...known.values()].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const events = snapshot.debates.flatMap(debateEvents);
  snapshot.activities = dedupe(
    [...snapshot.activities.filter((e) => !e.id.startsWith("debate:")), ...events],
    (e) => e.id,
  );
  snapshot.debateParticipation = snapshot.debates.flatMap((d) =>
    d.participants.map((p) => ({
      relationId: `${d.id}:${p.accountId}`,
      accountId: p.accountId,
      entityId: d.id,
      spaceId: d.spaceId ?? d.spaceIds[0] ?? "",
      recordedAt: d.createdAt,
    })),
  );
  snapshot.coverage = snapshot.coverage.filter((c) => c.source !== "Debates");
  snapshot.coverage.push({
    source: "Debates",
    state: r.complete ? "complete" : "partial",
    detail: `${debates.length} debate records read from Geo with ${events.length} verified participant relationships. Each participant's involvement is a Debate contribution dated by the debate record, with their recorded stance where Geo lists one. The account that published the record is not treated as a participant.`,
  });
}
