import neo4j, { type Driver } from "neo4j-driver";
import { createHash, randomUUID } from "node:crypto";
import type { Annotation, Session, Snapshot } from "../shared/model";
import { NETWORK } from "../shared/spaces";
import type { AccountRecord } from "./geo";

let driver: Driver | null = null;
export function database() {
  if (driver) return driver;
  const uri = process.env.NEO4J_URI || "bolt://127.0.0.1:7688";
  if (process.env.NODE_ENV === "production" && !process.env.NEO4J_URI)
    throw new Error("Production Neo4j configuration is required");
  driver = neo4j.driver(
    uri,
    process.env.NEO4J_PASSWORD
      ? neo4j.auth.basic(
          process.env.NEO4J_USER || "neo4j",
          process.env.NEO4J_PASSWORD,
        )
      : undefined,
    { connectionTimeout: 5000, maxTransactionRetryTime: 5000 },
  );
  return driver;
}
export async function closeDatabase() {
  if (driver) {
    await driver.close();
    driver = null;
  }
}
export async function dbReady() {
  try {
    await database().verifyConnectivity();
    return true;
  } catch {
    return false;
  }
}
export async function readGraphSnapshot(): Promise<Snapshot | null> {
  const r = await database().executeQuery(
    "MATCH (s:AtlasSnapshot {id:$id}) RETURN s.json AS json",
    { id: NETWORK },
  );
  return r.records.length ? JSON.parse(r.records[0].get("json")) : null;
}
/** Changes whenever the stored document does: a sync stamps updatedAt and an
 * avatar refresh bumps its write lock. Reading it leaves the document unread. */
export async function graphSnapshotVersion(): Promise<string | null> {
  const r = await database().executeQuery(
    "MATCH (s:AtlasSnapshot {id:$id}) RETURN s.updatedAt AS at, s.avatarWriteLock AS lock",
    { id: NETWORK },
  );
  const row = r.records[0];
  return row ? `${row.get("at") ?? ""}:${row.get("lock") ?? 0}` : null;
}
export async function hasGraphSnapshot(): Promise<boolean> {
  const r = await database().executeQuery(
    "MATCH (s:AtlasSnapshot {id:$id}) RETURN s.json IS NOT NULL AS ready",
    { id: NETWORK },
  );
  return r.records[0]?.get("ready") === true;
}
/** Avatar updates change the stored document, without rewriting activity nodes. */
export async function persistAvatarSnapshot(before: Snapshot, after: Snapshot) {
  const facts = (s: Snapshot) => ({
    ...s,
    coverage: s.coverage.filter((c) => c.source !== "Profile avatars"),
    curators: s.curators.map(({ avatar, avatarSource, ...c }) => c),
  });
  if (JSON.stringify(facts(before)) !== JSON.stringify(facts(after)))
    throw new Error("Avatar update contains unrelated changes");
  const session = database().session();
  try {
    await session.executeWrite(async (tx) => {
      const row = await tx.run(
        "MATCH (s:AtlasSnapshot {id:$id}) SET s.avatarWriteLock=coalesce(s.avatarWriteLock,0)+1 RETURN s.json AS json",
        { id: NETWORK },
      );
      if (row.records[0]?.get("json") !== JSON.stringify(before))
        throw new RevisionConflict(
          "Source snapshot changed during avatar refresh",
        );
      await tx.run("MATCH (s:AtlasSnapshot {id:$id}) SET s.json=$json", {
        id: NETWORK,
        json: JSON.stringify(after),
      });
    });
  } finally {
    await session.close();
  }
}
export async function initDatabase() {
  for (const label of [
    "AtlasSnapshot",
    "Curator",
    "GeoAccount",
    "Space",
    "Activity",
    "Proposal",
    "Annotation",
    "ReviewEvent",
    "AtlasSession",
  ]) {
    await database().executeQuery(
      `CREATE CONSTRAINT ${label.toLowerCase()}_id IF NOT EXISTS FOR (n:${label}) REQUIRE n.id IS UNIQUE`,
    );
  }
}
const key = (id: string) => `${NETWORK}:${id}`;
export async function persistSnapshot(
  snapshot: Snapshot,
  accounts: AccountRecord[] = [],
) {
  const session = database().session();
  try {
    await session.executeWrite(async (tx) => {
      await tx.run(
        "MERGE (n:AtlasSnapshot {id:$id}) SET n.json=$json, n.updatedAt=$at",
        {
          id: NETWORK,
          json: JSON.stringify(snapshot),
          at: snapshot.fetchedAt ?? "",
        },
      );
      await tx.run(
        "MATCH (c:Curator)-[r:HAS_ACCOUNT]->() WHERE c.network=$network DELETE r",
        { network: NETWORK },
      );
      await tx.run(
        "UNWIND $rows AS r MERGE (c:Curator {id:r.id}) SET c.name=r.name, c.profileId=r.profileId, c.identity=r.identity, c.network=$network WITH c,r UNWIND r.accounts AS aid MERGE (a:GeoAccount {id:aid}) MERGE (c)-[:HAS_ACCOUNT]->(a)",
        {
          network: NETWORK,
          rows: snapshot.curators.map((c) => ({
            ...c,
            profileId: c.profileId ?? null,
            accounts: c.accountIds.map(key),
          })),
        },
      );
      await tx.run(
        "UNWIND $rows AS r MERGE (s:Space {id:r.id}) SET s.name=r.name, s.kind=r.kind, s.network=$network",
        {
          network: NETWORK,
          rows: snapshot.spaces.map((s) => ({ ...s, id: key(s.id) })),
        },
      );
      await tx.run(
        "UNWIND $rows AS r MERGE (a:GeoAccount {id:r.id}) SET a.address=r.address, a.network=$network",
        {
          network: NETWORK,
          rows: accounts.map((a) => ({
            id: key(a.id),
            address: a.address.toLowerCase(),
          })),
        },
      );
      await tx.run(
        "MATCH (:GeoAccount)-[r:MEMBER_OF|EDITOR_OF]->(s:Space) WHERE s.network=$network DELETE r",
        { network: NETWORK },
      );
      for (const role of ["member", "editor"] as const)
        await tx.run(
          `UNWIND $rows AS r MERGE (a:GeoAccount {id:r.accountId}) WITH a,r MATCH (s:Space {id:r.spaceId}) MERGE (a)-[:${role === "member" ? "MEMBER_OF" : "EDITOR_OF"}]->(s)`,
          {
            rows: snapshot.memberships
              .filter((m) => m.role === role)
              .map((m) => ({
                accountId: key(m.accountId),
                spaceId: key(m.spaceId),
              })),
          },
        );
      await tx.run(
        "UNWIND $rows AS r MERGE (e:Activity {id:r.id}) SET e.kind=r.kind, e.occurredAt=r.occurredAt, e.sourceId=r.sourceId, e.network=$network WITH e,r FOREACH (aid IN CASE WHEN r.accountId IS NULL THEN [] ELSE [r.accountId] END | MERGE (a:GeoAccount {id:aid}) MERGE (a)-[:PERFORMED]->(e)) FOREACH (sid IN r.spaces | MERGE (s:Space {id:sid}) MERGE (e)-[:IN_SPACE]->(s))",
        {
          network: NETWORK,
          rows: snapshot.activities.map((e) => ({
            ...e,
            id: key(e.id),
            accountId: e.accountId ? key(e.accountId) : null,
            spaces: (e.spaceIds ?? (e.spaceId ? [e.spaceId] : [])).map(key),
          })),
        },
      );
      await tx.run(
        "UNWIND $rows AS r MERGE (p:Proposal {id:r.id}) SET p.json=r.json, p.network=$network",
        {
          network: NETWORK,
          rows: snapshot.proposals.map((p) => ({
            id: key(p.id),
            json: JSON.stringify(p),
          })),
        },
      );
    });
  } finally {
    await session.close();
  }
}
export async function seedAnnotations(rows: Annotation[]) {
  await database().executeQuery(
    "UNWIND $rows AS r MERGE (a:Annotation {id:r.id}) ON CREATE SET a.revision=0, a.network=$network WITH a,r WHERE a.revision=0 SET a.json=r.json",
    {
      network: NETWORK,
      rows: rows.map((a) => ({ id: a.curatorId, json: JSON.stringify(a) })),
    },
  );
}
export async function getAnnotations(): Promise<Annotation[]> {
  const r = await database().executeQuery(
    "MATCH (a:Annotation) WHERE a.network=$network RETURN a.json AS json",
    { network: NETWORK },
  );
  return r.records.map((r) => JSON.parse(r.get("json")));
}
export class RevisionConflict extends Error {}
export async function saveAnnotation(
  annotation: Annotation,
  actor: string,
  expectedRevision: number,
) {
  const session = database().session();
  try {
    return await session.executeWrite(async (tx) => {
      // A write dependency obtains the node lock before reading the current revision.
      await tx.run(
        "MERGE (a:Annotation {id:$id}) ON CREATE SET a.revision=0, a.network=$network SET a.lock=coalesce(a.lock,0)+1",
        { id: annotation.curatorId, network: NETWORK },
      );
      const r = await tx.run(
        "MATCH (a:Annotation {id:$id}) RETURN a.revision AS revision, a.json AS previous",
        { id: annotation.curatorId },
      );
      const revision = Number(r.records[0].get("revision"));
      if (revision !== expectedRevision)
        throw new RevisionConflict(
          "Another editor changed this record. Reload before saving.",
        );
      const saved: Annotation = {
        ...annotation,
        revision: revision + 1,
        updatedBy: actor,
        updatedAt: new Date().toISOString(),
      };
      await tx.run(
        "MATCH (a:Annotation {id:$id}) SET a.json=$json, a.revision=$revision CREATE (e:ReviewEvent {id:$eventId, actor:$actor, at:$at, previous:$previous, next:$json, network:$network}) MERGE (e)-[:UPDATED]->(a)",
        {
          id: saved.curatorId,
          json: JSON.stringify(saved),
          revision: neo4j.int(saved.revision),
          eventId: randomUUID(),
          actor,
          at: saved.updatedAt,
          previous: r.records[0].get("previous"),
          network: NETWORK,
        },
      );
      return saved;
    });
  } finally {
    await session.close();
  }
}
export async function getAudit(curatorId: string) {
  const r = await database().executeQuery(
    "MATCH (e:ReviewEvent)-[:UPDATED]->(a:Annotation {id:$id}) RETURN e.actor AS actor,e.at AS at,e.previous AS previous,e.next AS next ORDER BY e.at DESC LIMIT 100",
    { id: curatorId },
  );
  return r.records.map((r) => r.toObject());
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function createSession(token: string, session: Session) {
  await database().executeQuery(
    "CREATE (s:AtlasSession {id:$id, json:$json, expiresAt:$expires})",
    {
      id: digest(token),
      json: JSON.stringify(session),
      expires: Date.now() + 12 * 3600000,
    },
  );
}
export async function readSession(token: string): Promise<Session | null> {
  const r = await database().executeQuery(
    "MATCH (s:AtlasSession {id:$id}) WHERE s.expiresAt>$now RETURN s.json AS json",
    { id: digest(token), now: Date.now() },
  );
  return r.records.length ? JSON.parse(r.records[0].get("json")) : null;
}
export async function deleteSession(token: string) {
  await database().executeQuery("MATCH (s:AtlasSession {id:$id}) DELETE s", {
    id: digest(token),
  });
}
