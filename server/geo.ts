import { enrichProposalWork } from "./proposal-work";
import { syncCommunityCalls } from "./community-calls";
import {
  GEO_ENDPOINT,
  NETWORK,
  SPACE_IDS,
  canonicalId,
} from "../shared/spaces";
import type {
  Activity,
  Curator,
  Membership,
  Proposal,
  Snapshot,
} from "../shared/model";
import { editKind, syncSemanticActivity } from "./semantic-activity";
import { syncDebates } from "./debates";
import { syncGeoProfiles } from "./geo-profiles";
import { resolveVoteTargets, voteTitle } from "./votes";

export async function graphql<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(GEO_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(25000),
      });
      if (!response.ok) throw new Error(`Geo HTTP ${response.status}`);
      const result = (await response.json()) as {
        data?: T;
        errors?: { message: string }[];
      };
      if (result.errors?.length || !result.data)
        throw new Error(
          `Geo GraphQL: ${result.errors?.map((e) => e.message).join("; ") ?? "No data"}`,
        );
      return result.data;
    } catch (error) {
      last = error;
      if (attempt < 2)
        await new Promise((r) => setTimeout(r, 600 * 2 ** attempt));
    }
  }
  throw last;
}
interface Connection<T> {
  nodes: T[];
  pageInfo: { endCursor: string; hasNextPage: boolean };
  totalCount?: number;
}
export async function paginate<T>(
  query: string,
  field: string,
  variables: Record<string, unknown>,
  maxPages = 20,
): Promise<{ nodes: T[]; complete: boolean; cursor: string | null }> {
  let after: string | null = (variables.after as string) ?? null;
  const nodes: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const data: Record<string, Connection<T>> = await graphql<
      Record<string, Connection<T>>
    >(query, { ...variables, after });
    const connection: Connection<T> = data[field];
    if (!connection) throw new Error(`Missing ${field}`);
    nodes.push(...connection.nodes);
    if (!connection.pageInfo.hasNextPage)
      return { nodes, complete: true, cursor: null };
    if (
      !connection.pageInfo.endCursor ||
      connection.pageInfo.endCursor === after
    )
      throw new Error("Geo pagination did not advance");
    after = connection.pageInfo.endCursor;
  }
  return { nodes, complete: false, cursor: after };
}
export function timestamp(value: string | null): string | null {
  if (!value || value === "0") return null;
  const d = /^\d+$/.test(value)
    ? new Date(Number(value) * 1000)
    : new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(d.valueOf()) ? null : d.toISOString();
}
const PAGE = "pageInfo { endCursor hasNextPage }";
export interface AccountRecord {
  id: string;
  address: string;
  page: {
    id: string;
    name: string | null;
    description: string | null;
    typeIds: string[];
  } | null;
  topic: {
    id: string;
    name: string | null;
    description: string | null;
    typeIds: string[];
  } | null;
}
export interface IdentityLink {
  curatorId: string;
  candidateSpaceIds: string[];
}
export function legacyAccountCandidates(
  links: IdentityLink[],
  knownPersonalSpaces: Set<string>,
) {
  const candidates = new Map<string, string[]>();
  for (const link of links) {
    const personal = [
      ...new Set(
        link.candidateSpaceIds.filter((id) => knownPersonalSpaces.has(id)),
      ),
    ];
    if (personal.length !== 1) continue;
    candidates.set(personal[0], [
      ...(candidates.get(personal[0]) ?? []),
      link.curatorId,
    ]);
  }
  return candidates;
}
export async function syncGeo(previous: Snapshot, links: IdentityLink[]) {
  const next: Snapshot = structuredClone(previous);
  next.syncErrors = [];
  next.coverage = [];
  const safe = async (source: string, task: () => Promise<void>) => {
    try {
      await task();
    } catch (e) {
      next.syncErrors.push(`${source}: ${(e as Error).message}`);
      next.coverage.push({
        source,
        state: "unavailable",
        detail: "Sync failed; previously saved records retained.",
      });
    }
  };
  let accounts: AccountRecord[] = [];
  await safe("Identity", async () => {
    const q = `query AtlasAccounts($after: Cursor) { spacesConnection(first: 100, after: $after, condition: {type: PERSONAL}, orderBy: PRIMARY_KEY_ASC) { ${PAGE} nodes { id address page { id name description typeIds } topic { id name description typeIds } } } }`;
    const r = await paginate<AccountRecord>(q, "spacesConnection", {});
    accounts = r.nodes;
    const accountSet = new Set(accounts.map((a) => a.id));
    const candidates = legacyAccountCandidates(links, accountSet);
    const safeLegacy = new Set(
      [...candidates.values()].filter((ids) => ids.length === 1).flat(),
    );
    next.curators = next.curators.map((c) =>
      c.legacyIds.length && !safeLegacy.has(c.id)
        ? { ...c, accountIds: [], profileId: undefined, identity: "legacy" }
        : c,
    );
    const curators = new Map(next.curators.map((c) => [c.id, c]));
    for (const account of accounts) {
      const linked = candidates.get(account.id) ?? [];
      const existing = next.curators.find((c) =>
        c.accountIds.includes(account.id),
      );
      const profile = account.page ?? account.topic;
      let match =
        existing ?? (linked.length === 1 ? curators.get(linked[0]) : undefined);
      if (match?.profileId && profile?.id && match.profileId !== profile.id)
        match = undefined;
      const id = match?.id ?? `${NETWORK}:account:${account.id}`;
      const curator: Curator = {
        ...match,
        id,
        accountIds: [...new Set([...(match?.accountIds ?? []), account.id])],
        profileId: profile?.id,
        legacyIds: match?.legacyIds ?? [],
        name:
          profile?.name ||
          match?.name ||
          `Unresolved ${account.id.slice(0, 8)}`,
        description: profile?.description || match?.description || "",
        avatar: match?.avatar ?? "",
        skills: match?.skills ?? [],
        identity: profile?.name ? "resolved" : "unresolved",
      };
      curators.set(id, curator);
    }
    next.curators = [...curators.values()];
    next.coverage.push({
      source: "Identity",
      state: r.complete ? "complete" : "partial",
      detail: `${accounts.length} personal spaces resolved through source relationships. Unlinked legacy profiles remain visible.`,
    });
  });
  await safe("Spaces", async () => {
    const r = await graphql<{
      spacesConnection: {
        nodes: {
          id: string;
          topic: { name: string } | null;
          page: { name: string } | null;
          members: { totalCount: number };
          editors: { totalCount: number };
        }[];
      };
    }>(
      `
        query AtlasSpaces($ids: [UUID!]!) {
          spacesConnection(first: 30, filter: { id: { in: $ids } }) {
            nodes {
              id
              topic {
                name
              }
              page {
                name
              }
              members(first: 0) {
                totalCount
              }
              editors(first: 0) {
                totalCount
              }
            }
          }
        }
      `,
      { ids: SPACE_IDS },
    );
    for (const row of r.spacesConnection.nodes) {
      const s = next.spaces.find((s) => s.id === row.id);
      if (s) {
        s.memberCount = row.members.totalCount;
        s.editorCount = row.editors.totalCount;
        s.sourceName = row.topic?.name ?? row.page?.name;
      }
    }
    next.coverage.push({
      source: "Spaces",
      state:
        r.spacesConnection.nodes.length === SPACE_IDS.length
          ? "complete"
          : "partial",
      detail: `${r.spacesConnection.nodes.length} of ${SPACE_IDS.length} configured spaces found.`,
    });
  });
  await safe("Profile discovery", async () => {
    const q = `query AtlasProfiles($after: Cursor) { entitiesConnection(first: 100, after: $after, filter: {and: [{relations: {some: {typeId: {is: "8f151ba4de204e3c9cb499ddf96f48f1"}, toEntityId: {is: "7ed45f2bc48b419e8e4664d5ff680b0d"}}}}, {relations: {some: {typeId: {is: "8f151ba4de204e3c9cb499ddf96f48f1"}, toEntityId: {is: "362c1dbddc6444bba3c4652f38a642d7"}}}}]}) { ${PAGE} nodes { id name description spacesByTopicId { id type } } } }`;
    const r = await paginate<any>(q, "entitiesConnection", {});
    const profiles = new Set(
      next.curators.flatMap((c) => (c.profileId ? [c.profileId] : [])),
    );
    const ids = new Set(next.curators.map((c) => c.id));
    for (const p of r.nodes) {
      if (profiles.has(p.id)) continue;
      const id = `${NETWORK}:profile:${p.id}`;
      if (ids.has(id)) continue;
      const accountIds = p.spacesByTopicId
        .filter((s: any) => s.type === "PERSONAL")
        .map((s: any) => s.id);
      // A personal-space relationship can attach a profile to an existing unresolved account.
      const linked = next.curators.filter((c) =>
        c.accountIds.some((a) => accountIds.includes(a)),
      );
      if (linked.length === 1 && !linked[0].profileId) {
        linked[0].profileId = p.id;
        linked[0].name = p.name || linked[0].name;
        linked[0].description = p.description || linked[0].description;
        linked[0].identity = "resolved";
      } else
        next.curators.push({
          id,
          accountIds: [],
          profileId: p.id,
          legacyIds: [],
          name: p.name || `Unresolved ${p.id.slice(0, 8)}`,
          description: p.description || "",
          avatar: "",
          skills: [],
          identity: "unresolved",
        });
      profiles.add(p.id);
      ids.add(id);
    }
    next.coverage.push({
      source: "Profile discovery",
      state: r.complete ? "complete" : "partial",
      detail: `${r.nodes.length} Person + Space profiles discovered. Profiles without a verified personal-space link remain separate; display names are never used to merge them.`,
    });
  });
  for (const role of ["member", "editor"] as const)
    await safe(`${role} roles`, async () => {
      const field =
        role === "member" ? "membersConnection" : "editorsConnection";
      const q = `query AtlasRoles($after: Cursor, $ids: [UUID!]!) { ${field}(first: 100, after: $after, filter: {spaceId: {in: $ids}}, orderBy: PRIMARY_KEY_ASC) { ${PAGE} nodes { spaceId memberSpaceId } } }`;
      const r = await paginate<{ spaceId: string; memberSpaceId: string }>(
        q,
        field,
        { ids: SPACE_IDS },
      );
      const rows: Membership[] = r.nodes.map((n) => ({
        accountId: n.memberSpaceId,
        spaceId: n.spaceId,
        role,
      }));
      // A partial roster is not evidence that an old membership disappeared.
      next.memberships = r.complete
        ? [...next.memberships.filter((m) => m.role !== role), ...rows]
        : dedupe(
            [...next.memberships, ...rows],
            (m) => `${m.accountId}:${m.spaceId}:${m.role}`,
          );
      next.coverage.push({
        source: `${role} roles`,
        state: r.complete ? "complete" : "partial",
        detail: `${rows.length} source relationships loaded.`,
      });
    });
  await safe("Proposals", async () => {
    const q = `query AtlasProposals($after: Cursor) { proposalsConnection(first: 50, after: $after, orderBy: CREATED_AT_DESC) { ${PAGE} nodes { id spaceId proposedBy createdAt executedAt unexecutableAt currentVersion proposalVersionsConnection(first: 1, orderBy: PRIMARY_KEY_DESC) { nodes { proposalVersion name votingMode startTime endTime yesCount noCount abstainCount proposalActionsByProposalIdAndProposalVersionConnection(first: 20) { ${PAGE} nodes { actionType targetId contentUri } } } } } } }`;
    const r = await paginate<any>(q, "proposalsConnection", {}, 4);
    const proposals: Proposal[] = [];
    const events: Activity[] = [];
    for (const n of r.nodes) {
      const v = n.proposalVersionsConnection.nodes.find(
        (v: any) => v.proposalVersion === n.currentVersion,
      );
      if (!v) continue;
      const createdAt = timestamp(n.createdAt);
      if (!createdAt) continue;
      proposals.push({
        id: n.id,
        spaceId: n.spaceId,
        accountId: n.proposedBy,
        name: v.name || "Untitled proposal",
        version: n.currentVersion,
        createdAt,
        executedAt: timestamp(n.executedAt),
        unexecutableAt: timestamp(n.unexecutableAt),
        mode: v.votingMode,
        yes: v.yesCount,
        no: v.noCount,
        abstain: v.abstainCount,
        startsAt: timestamp(v.startTime),
        endsAt: timestamp(v.endTime),
        actions:
          v.proposalActionsByProposalIdAndProposalVersionConnection.nodes.map(
            (a: any) => ({
              type: a.actionType,
              targetId: a.targetId,
              contentUri: a.contentUri,
            }),
          ),
      });
      events.push({
        id: `proposal:${n.id}`,
        accountId: n.proposedBy,
        spaceId: n.spaceId,
        kind: "proposal",
        occurredAt: createdAt,
        title: v.name || "Submitted a proposal",
        sourceId: n.id,
        version: n.currentVersion,
        attribution: "source",
      });
    }
    next.proposals = dedupe([...next.proposals, ...proposals], (p) => p.id);
    next.activities = dedupe([...next.activities, ...events], (e) => e.id);
    next.coverage.push({
      source: "Proposals",
      state: r.complete ? "complete" : "partial",
      detail: `${proposals.length} recently created proposals checked across Geo, including personal and unmapped spaces. Older proposal updates require historical reconciliation.`,
    });
  });
  await safe("Governance votes", async () => {
    const q = `query AtlasGovernanceVotes($after: Cursor) { proposalVotesConnection(first: 100, after: $after, orderBy: CREATED_AT_DESC) { ${PAGE} nodes { proposalId proposalVersion voterId spaceId vote createdAt } } }`;
    const r = await paginate<any>(q, "proposalVotesConnection", {}, 3);
    next.activities = dedupe(
      [
        ...next.activities,
        ...r.nodes.flatMap((n) => {
          const at = timestamp(n.createdAt);
          return at
            ? [
                {
                  id: `governance-vote:${n.proposalId}:${n.proposalVersion}:${n.voterId}`,
                  accountId: n.voterId,
                  spaceId: n.spaceId,
                  kind: "governance-vote" as const,
                  occurredAt: at,
                  title: `Voted ${String(n.vote).toLowerCase()} on a proposal`,
                  sourceId: n.proposalId,
                  version: n.proposalVersion,
                  attribution: "source" as const,
                },
              ]
            : [];
        }),
      ],
      (e) => e.id,
    );
    next.coverage.push({
      source: "Governance votes",
      state: r.complete ? "complete" : "partial",
      detail: `${r.nodes.length} recent votes observed across Geo, including spaces outside the map.`,
    });
  });
  await safe("Entity votes", async () => {
    const q = `query AtlasEntityVotes($after: Cursor) { votesConnection(first: 100, after: $after, orderBy: CREATED_AT_DESC) { ${PAGE} nodes { id voterId objectId spaceId blockTimestamp voteKind vote } } }`;
    const r = await paginate<any>(q, "votesConnection", {}, 3);
    const known = new Map(next.activities.map((e) => [e.id, e]));
    next.activities = dedupe(
      [
        ...next.activities,
        ...r.nodes.flatMap((n) => {
          const at = timestamp(n.blockTimestamp);
          if (!at) return [];
          const vote =
            Number.isInteger(n.voteKind) && Number.isInteger(n.vote)
              ? { kind: Number(n.voteKind), value: Number(n.vote) }
              : undefined;
          const prior = known.get(`entity-vote:${n.id}`);
          return [
            {
              ...prior,
              id: `entity-vote:${n.id}`,
              accountId: n.voterId,
              spaceId: n.spaceId,
              kind: "entity-vote" as const,
              occurredAt: at,
              title: prior?.target
                ? voteTitle(vote, prior.target)
                : voteTitle(vote),
              sourceId: n.objectId,
              ...(vote ? { vote } : {}),
              attribution: "source" as const,
            },
          ];
        }),
      ],
      (e) => e.id,
    );
    next.coverage.push({
      source: "Entity votes",
      state: r.complete ? "complete" : "partial",
      detail: `${r.nodes.length} source vote events observed. Positions (agree/disagree on claims) are identified by Geo's vote kind and value.`,
    });
  });
  await safe("Vote targets", () => resolveVoteTargets(next));
  await safe("Published edits", async () => {
    const q = `query AtlasEdits($after: Cursor) { editVersionsConnection(first: 100, after: $after, orderBy: VERSION_KEY_DESC) { ${PAGE} nodes { editId createdById createdAt versionKey name } } }`;
    const r = await paginate<any>(q, "editVersionsConnection", {}, 3);
    next.activities = dedupe(
      [
        ...next.activities,
        ...r.nodes.flatMap((n) => {
          const at = timestamp(n.createdAt);
          return at
            ? [
                {
                  id: `edit:${n.editId}:${n.versionKey}`,
                  accountId: n.createdById,
                  spaceId: null,
                  kind: "edit" as const,
                  occurredAt: at,
                  title: n.name || "Published a Geo edit",
                  sourceId: n.editId,
                  attribution: n.createdById
                    ? ("source" as const)
                    : ("unknown" as const),
                },
              ]
            : [];
        }),
      ],
      (e) => e.id,
    );
    next.coverage.push({
      source: "Published edits",
      state: "partial",
      detail: `${r.nodes.length} recent edit versions observed globally. Space attribution is unavailable for these records; they count only toward global observed activity.`,
    });
  });
  await safe("Debates, comments and rankings", () =>
    syncSemanticActivity(next),
  );
  await safe("Debates", () => syncDebates(next));
  await safe("Proposal work types", () => enrichProposalWork(next));
  await safe("Community calls", () => syncCommunityCalls(next).then(() => {}));
  await safe("Profile context", () => syncGeoProfiles(next));
  ensureActivityActors(next);
  const previousEvents = new Map(previous.activities.map((e) => [e.id, e]));
  for (const event of next.activities) {
    const known = previousEvents.get(event.id);
    if (event.id.startsWith("edit:") && known) {
      event.workTypes = [
        ...new Set([...(known.workTypes ?? []), ...(event.workTypes ?? [])]),
      ];
      if (known.spaceIds?.length && !event.spaceIds?.length) {
        event.spaceIds = known.spaceIds;
        event.spaceId = known.spaceId;
      }
      if (known.observedKinds?.length) {
        event.observedKinds = [
          ...new Set([...known.observedKinds, ...(event.observedKinds ?? [])]),
        ];
        event.kind = editKind(event.observedKinds);
        event.entityIds = [
          ...new Set([...(known.entityIds ?? []), ...(event.entityIds ?? [])]),
        ];
      }
    }
  }
  next.activities.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const priorProposals = new Map(
    previous.proposals.map((p) => [`${p.id}:${p.version}`, p]),
  );
  for (const p of next.proposals)
    p.workTypes = [
      ...new Set([
        ...(priorProposals.get(`${p.id}:${p.version}`)?.workTypes ?? []),
        ...(p.workTypes ?? []),
      ]),
    ];
  next.proposals.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  next.fetchedAt = new Date().toISOString();
  return { snapshot: next, accounts };
}
export function ensureActivityActors(next: Snapshot) {
  const known = new Set(next.curators.flatMap((c) => c.accountIds));
  for (const id of new Set([
    ...next.activities.map((e) => e.accountId),
    ...next.memberships.map((m) => m.accountId),
  ]))
    if (id && !known.has(id)) {
      next.curators.push({
        id: `${NETWORK}:account:${id}`,
        accountIds: [id],
        legacyIds: [],
        name: `Unresolved ${id.slice(0, 8)}`,
        description: "",
        avatar: "",
        skills: [],
        identity: "unresolved",
      });
      known.add(id);
    }
}
export function dedupe<T>(rows: T[], key: (row: T) => string): T[] {
  return [...new Map(rows.map((r) => [key(r), r])).values()];
}
