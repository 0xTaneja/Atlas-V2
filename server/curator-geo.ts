import { resolve } from "node:path";
import { graphql, timestamp } from "./geo";
import { DATA, readJson } from "./files";
import { SEMANTIC_TYPES } from "./semantic-activity";
import { PARTICIPANTS_RELATION } from "./debates";
import type { Snapshot } from "../shared/model";
import { stanceLabel } from "../shared/votes";

/** Relation type IDs on Geo, verified 2026-09-23. */
const AUTHORS_RELATION = "91a9e2f6e51a48f7997661de8561b690";
const TTL_MS = 10 * 60000,
  MAX_ENTRIES = 200,
  MAX_CONCURRENT = 4,
  VOTE_PAGES = 5;

export class CuratorGeoError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export interface RoleDetail {
  title: string;
  /** Property name → value, as Geo names them (start date, end date, employment type…). */
  details: Record<string, string>;
  description?: string;
}
export interface CuratorGeoDetail {
  fetchedAt: string;
  accountId: string | null;
  profileId: string | null;
  counts: {
    proposals: number | null;
    positionVotes: number | null;
    votes: number | null;
    edits: number | null;
    debates: number | null;
    posts: number | null;
  };
  experience: {
    organization: string;
    organizationId: string;
    details: Record<string, string>;
    description?: string;
    roles: RoleDetail[];
  }[];
  education: {
    school: string;
    schoolId: string;
    details: Record<string, string>;
    description?: string;
    degrees: RoleDetail[];
  }[];
  positions: {
    claimId: string;
    claim: string | null;
    stance: "agrees" | "disagrees";
    at: string;
    spaceId: string | null;
  }[];
  positionsComplete: boolean;
  proposals: {
    id: string;
    name: string;
    spaceId: string;
    version: number;
    createdAt: string;
    executedAt: string | null;
  }[];
  posts: { id: string; name: string; createdAt: string | null; spaceId: string | null }[];
  /** Sections Geo could not answer this time. */
  unavailable: string[];
}
const cache = new Map<string, { at: number; value: Promise<CuratorGeoDetail> }>();
let running = 0;
const queue: (() => void)[] = [];
const slot = () =>
  new Promise<void>((next) => {
    if (running < MAX_CONCURRENT) {
      running++;
      next();
    } else queue.push(next);
  });
const release = () => {
  const next = queue.shift();
  if (next) next();
  else running--;
};
interface ValueRow {
  property: { name: string | null; dataTypeName: string | null } | null;
  text: string | null;
  date: string | null;
  datetime: string | null;
}
const detailsOf = (values: ValueRow[]) => {
  const out: Record<string, string> = {};
  for (const v of values) {
    const key = v.property?.name?.trim().toLowerCase();
    const value = (v.date ?? v.datetime ?? v.text ?? "").toString().trim();
    if (!key || !value || ["name", "description", "score"].includes(key)) continue;
    out[key] ??= value.slice(0, 400);
  }
  return out;
};
interface NestedRelation {
  typeEntity: { name: string | null } | null;
  position: string | null;
  toEntity: {
    id: string;
    name: string | null;
    description: string | null;
    valuesList: ValueRow[];
  } | null;
  /** The role or degree record: dates, the person's own description, and facts
   * such as employment type, status, location and fields of study. */
  entity: {
    valuesList: ValueRow[];
    relationsList: {
      typeEntity: { name: string | null } | null;
      toEntity: { name: string | null } | null;
    }[];
  } | null;
}
/** Relation-shaped facts on a role record that read as details, in display order. */
const RECORD_FACTS = [
  "employment type",
  "employment status",
  "location",
  "location type",
  "fields of study",
  "education status",
];
interface ProfileRelation {
  typeEntity: { name: string | null } | null;
  position: string | null;
  toEntity: { id: string; name: string | null } | null;
  /** The relation's own record: dates and the person's description of the job or degree. */
  entity: {
    description: string | null;
    valuesList: ValueRow[];
    relationsList: NestedRelation[];
  } | null;
}
const byPosition = <T extends { position: string | null }>(rows: T[]) =>
  [...rows].sort((a, b) => (a.position ?? "").localeCompare(b.position ?? ""));
const roleDetails = (rows: NestedRelation[], relation: string): RoleDetail[] =>
  byPosition(rows.filter((r) => r.typeEntity?.name === relation && r.toEntity?.name?.trim()))
    .map((r) => {
      const record = detailsOf(r.entity?.valuesList ?? []);
      for (const fact of r.entity?.relationsList ?? []) {
        const key = fact.typeEntity?.name?.trim().toLowerCase();
        const value = fact.toEntity?.name?.trim();
        if (!key || !value || !RECORD_FACTS.includes(key)) continue;
        record[key] = record[key] ? `${record[key]}, ${value}` : value;
      }
      const description = record.description;
      delete record.description;
      return {
        title: r.toEntity!.name!.trim(),
        details: record,
        ...(description ? { description: description.slice(0, 2000) } : {}),
      };
    })
    // Newest first, as Geo lists them; records without dates keep their position.
    .sort((a, b) =>
      (b.details["start date"] ?? "").localeCompare(a.details["start date"] ?? ""),
    )
    .slice(0, 12);

async function fetchDetail(
  accountId: string | null,
  profileId: string | null,
): Promise<CuratorGeoDetail> {
  const unavailable: string[] = [];
  const guard = async <T>(section: string, task: () => Promise<T>, fallback: T) => {
    try {
      return await task();
    } catch {
      unavailable.push(section);
      return fallback;
    }
  };
  const counts = await guard(
    "counts",
    async () => {
      if (!accountId) return null;
      const r = await graphql<{
        proposals: { totalCount: number };
        positionVotes: { totalCount: number };
        votes: { totalCount: number };
        edits: { totalCount: number };
        debates: { totalCount: number };
      }>(
        `query AtlasCuratorCounts($a: UUID!) {
          proposals: proposalsConnection(first: 0, filter: {proposedBy: {is: $a}}) { totalCount }
          positionVotes: votesConnection(first: 0, filter: {voterId: {is: $a}, voteKind: {is: 1}}) { totalCount }
          votes: votesConnection(first: 0, filter: {voterId: {is: $a}}) { totalCount }
          edits: editVersionsConnection(first: 0, filter: {createdById: {is: $a}}) { totalCount }
          debates: entitiesConnection(first: 0, typeId: "${SEMANTIC_TYPES.debate}", filter: {relations: {some: {typeId: {is: "${PARTICIPANTS_RELATION}"}, toEntityId: {is: $a}}}}) { totalCount }
        }`,
        { a: accountId },
      );
      return {
        proposals: r.proposals.totalCount,
        positionVotes: r.positionVotes.totalCount,
        votes: r.votes.totalCount,
        edits: r.edits.totalCount,
        debates: r.debates.totalCount,
      };
    },
    null,
  );
  const profile = await guard(
    "profile",
    async () => {
      if (!profileId) return null;
      const r = await graphql<{
        entity: {
          relationsList: ProfileRelation[];
          posts: {
            totalCount: number;
            nodes: {
              fromEntity: {
                id: string;
                name: string | null;
                createdAt: string | null;
                spaceIds: string[];
              } | null;
            }[];
          };
        } | null;
      }>(
        `query AtlasCuratorProfile($p: UUID!, $authors: UUID!) { entity(id: $p) {
          relationsList(first: 80) { typeEntity { name } position toEntity { id name }
            entity { description valuesList(first: 30) { property { name dataTypeName } text date datetime } relationsList(first: 30) { typeEntity { name } position toEntity { id name description valuesList(first: 30) { property { name dataTypeName } text date datetime } } entity { valuesList(first: 30) { property { name dataTypeName } text date datetime } relationsList(first: 40) { typeEntity { name } toEntity { name } } } } } }
          posts: backlinks(first: 10, filter: {typeId: {is: $authors}}) { totalCount nodes { fromEntity { id name createdAt spaceIds } } }
        } }`,
        { p: profileId, authors: AUTHORS_RELATION },
      );
      return r.entity;
    },
    null,
  );
  const experience = byPosition(
    (profile?.relationsList ?? []).filter(
      (r) => ["Employment", "Works at"].includes(r.typeEntity?.name ?? "") && r.toEntity?.name?.trim(),
    ),
  )
    .map((r) => ({
      organization: r.toEntity!.name!.trim(),
      organizationId: r.toEntity!.id,
      details: detailsOf(r.entity?.valuesList ?? []),
      ...(r.entity?.description?.trim()
        ? { description: r.entity.description.trim().slice(0, 2000) }
        : {}),
      roles: roleDetails(r.entity?.relationsList ?? [], "Roles"),
    }))
    .filter((row, i, all) => all.findIndex((x) => x.organizationId === row.organizationId) === i)
    // Current job first: the organisation whose latest role has no end date, then by start.
    .sort((a, b) => {
      const key = (row: typeof a) => {
        const r = row.roles[0];
        if (!r) return "0";
        return `${r.details["end date"] ? "0" : "1"}${r.details["start date"] ?? ""}`;
      };
      return key(b).localeCompare(key(a));
    })
    .slice(0, 20);
  const education = byPosition(
    (profile?.relationsList ?? []).filter(
      (r) => r.typeEntity?.name === "Education" && r.toEntity?.name?.trim(),
    ),
  )
    .map((r) => ({
      school: r.toEntity!.name!.trim(),
      schoolId: r.toEntity!.id,
      details: detailsOf(r.entity?.valuesList ?? []),
      ...(r.entity?.description?.trim()
        ? { description: r.entity.description.trim().slice(0, 2000) }
        : {}),
      degrees: roleDetails(r.entity?.relationsList ?? [], "Degree"),
    }))
    .slice(0, 20);
  const posts = (profile?.posts.nodes ?? [])
    .filter((n) => n.fromEntity)
    .map((n) => ({
      id: n.fromEntity!.id,
      name: n.fromEntity!.name?.trim() || "Untitled post",
      createdAt: timestamp(n.fromEntity!.createdAt),
      spaceId: n.fromEntity!.spaceIds[0] ?? null,
    }))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const votes = await guard(
    "positions",
    async () => {
      if (!accountId) return { rows: [], complete: true };
      const rows: { objectId: string; vote: number; spaceId: string | null; blockTimestamp: string }[] = [];
      let after: string | null = null,
        complete = false;
      for (let page = 0; page < VOTE_PAGES; page++) {
        const r: {
          votesConnection: {
            pageInfo: { endCursor: string; hasNextPage: boolean };
            nodes: typeof rows;
          };
        } = await graphql(
          "query AtlasCuratorPositions($a: UUID!, $after: Cursor) { votesConnection(first: 100, after: $after, filter: {voterId: {is: $a}, voteKind: {is: 1}}, orderBy: CREATED_AT_DESC) { pageInfo { endCursor hasNextPage } nodes { objectId vote spaceId blockTimestamp } } }",
          { a: accountId, after },
        );
        rows.push(...r.votesConnection.nodes);
        if (!r.votesConnection.pageInfo.hasNextPage) {
          complete = true;
          break;
        }
        after = r.votesConnection.pageInfo.endCursor;
      }
      return { rows, complete };
    },
    { rows: [], complete: false },
  );
  const latest = new Map<string, (typeof votes.rows)[number]>();
  for (const v of votes.rows) if (!latest.has(v.objectId)) latest.set(v.objectId, v);
  const current = [...latest.values()].filter((v) => v.vote === 0 || v.vote === 1);
  const claimIds = current.map((v) => v.objectId).slice(0, 300);
  const names = new Map<string, string>();
  await guard(
    "claim names",
    async () => {
      for (let i = 0; i < claimIds.length; i += 100) {
        const r = await graphql<{ entitiesConnection: { nodes: { id: string; name: string | null }[] } }>(
          "query AtlasClaimNames($ids: [UUID!]!) { entitiesConnection(first: 100, filter: {id: {in: $ids}}) { nodes { id name } } }",
          { ids: claimIds.slice(i, i + 100) },
        );
        for (const n of r.entitiesConnection.nodes) if (n.name?.trim()) names.set(n.id, n.name.trim());
      }
    },
    undefined,
  );
  const positions = current
    .map((v) => ({
      claimId: v.objectId,
      claim: names.get(v.objectId) ?? null,
      stance: (stanceLabel({ kind: 1, value: v.vote }) === "agrees" ? "agrees" : "disagrees") as
        | "agrees"
        | "disagrees",
      at: timestamp(v.blockTimestamp) ?? v.blockTimestamp,
      spaceId: v.spaceId,
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const proposals = await guard(
    "proposals",
    async () => {
      if (!accountId) return [];
      const r = await graphql<{
        proposalsConnection: {
          nodes: {
            id: string;
            spaceId: string;
            createdAt: string;
            executedAt: string | null;
            currentVersion: number;
            proposalVersionsConnection: { nodes: { proposalVersion: number; name: string | null }[] };
          }[];
        };
      }>(
        "query AtlasCuratorProposals($a: UUID!) { proposalsConnection(first: 20, filter: {proposedBy: {is: $a}}, orderBy: CREATED_AT_DESC) { nodes { id spaceId createdAt executedAt currentVersion proposalVersionsConnection(first: 1, orderBy: PRIMARY_KEY_DESC) { nodes { proposalVersion name } } } } }",
        { a: accountId },
      );
      return r.proposalsConnection.nodes.flatMap((n) => {
        const createdAt = timestamp(n.createdAt);
        return createdAt
          ? [
              {
                id: n.id,
                name: n.proposalVersionsConnection.nodes[0]?.name?.trim() || "Untitled proposal",
                spaceId: n.spaceId,
                version: n.currentVersion,
                createdAt,
                executedAt: timestamp(n.executedAt),
              },
            ]
          : [];
      });
    },
    [],
  );
  return {
    fetchedAt: new Date().toISOString(),
    accountId,
    profileId,
    counts: {
      proposals: counts?.proposals ?? null,
      positionVotes: counts?.positionVotes ?? null,
      votes: counts?.votes ?? null,
      edits: counts?.edits ?? null,
      debates: counts?.debates ?? null,
      posts: profile?.posts.totalCount ?? null,
    },
    experience,
    education,
    positions,
    positionsComplete: votes.complete,
    proposals,
    posts,
    unavailable,
  };
}
/** Live per-person detail from Geo for the profile page: bounded, cached for ten
 * minutes per person, at most four Geo conversations at once. Nothing here is
 * written to the snapshot or the database. */
export async function readCuratorGeo(id: unknown): Promise<CuratorGeoDetail> {
  if (typeof id !== "string" || id.length > 200)
    throw new CuratorGeoError(400, "Invalid curator reference.");
  const snapshot = await readJson<Snapshot | null>(resolve(DATA, "snapshot.json"), null);
  const curator = snapshot?.curators.find((c) => c.id === id);
  if (!curator) throw new CuratorGeoError(404, "Curator not found.");
  const accountId = curator.accountIds[0] ?? null,
    profileId = curator.profileId ?? null;
  if (!accountId && !profileId)
    throw new CuratorGeoError(404, "This record has no verified Geo identity to look up.");
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = (async () => {
    await slot();
    try {
      return await fetchDetail(accountId, profileId);
    } finally {
      release();
    }
  })();
  cache.set(id, { at: Date.now(), value });
  value.catch(() => cache.delete(id));
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  return value;
}
