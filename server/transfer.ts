import neo4j, { type Driver } from "neo4j-driver";
import { createHash } from "node:crypto";
import { z } from "zod";
import { NETWORK } from "../shared/spaces";

const labels = [
  "AtlasSnapshot",
  "Curator",
  "GeoAccount",
  "Space",
  "Activity",
  "Proposal",
  "Annotation",
  "ReviewEvent",
] as const;
const relations = [
  "HAS_ACCOUNT",
  "MEMBER_OF",
  "EDITOR_OF",
  "PERFORMED",
  "IN_SPACE",
  "UPDATED",
] as const;
const scalar = z.union([
  z.string(),
  z.boolean(),
  z
    .number()
    .finite()
    .refine((n) => !Number.isInteger(n) || Number.isSafeInteger(n)),
]);
const properties = z
  .record(z.string(), z.union([scalar, z.array(scalar)]))
  .refine((p) => typeof p.id === "string");
const endpoint = z.object({ label: z.enum(labels), id: z.string() }).strict();
export const graphSchema = z
  .object({
    version: z.literal(1),
    network: z.literal(NETWORK),
    nodes: z.array(z.object({ label: z.enum(labels), properties }).strict()),
    edges: z.array(
      z
        .object({ type: z.enum(relations), from: endpoint, to: endpoint })
        .strict(),
    ),
  })
  .strict();
export type GraphTransfer = z.infer<typeof graphSchema>;
export const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const key = (label: string, id: string) => JSON.stringify([label, id]);
export function validateGraph(raw: unknown): GraphTransfer {
  const graph = graphSchema.parse(raw);
  const ids = new Set<string>();
  for (const node of graph.nodes) {
    const id = key(node.label, String(node.properties.id));
    if (ids.has(id))
      throw new Error("The transfer contains duplicate node IDs.");
    ids.add(id);
  }
  for (const edge of graph.edges)
    if (
      !ids.has(key(edge.from.label, edge.from.id)) ||
      !ids.has(key(edge.to.label, edge.to.id))
    )
      throw new Error(
        "The transfer contains a relationship without its endpoint.",
      );
  const snapshots = graph.nodes.filter((n) => n.label === "AtlasSnapshot");
  if (snapshots.length !== 1 || snapshots[0].properties.id !== NETWORK)
    throw new Error(
      "The transfer must contain exactly the current Atlas source snapshot.",
    );
  return graph;
}
function plain(value: unknown): unknown {
  if (neo4j.isInt(value)) {
    if (!value.inSafeRange())
      throw new Error("A database integer cannot be transferred losslessly.");
    return value.toNumber();
  }
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, plain(v)]),
    );
  return value;
}
export function graphDigest(graph: GraphTransfer) {
  const nodes = graph.nodes.map((n) => JSON.stringify(plain(n))).sort();
  const edges = graph.edges.map((e) => JSON.stringify(plain(e))).sort();
  return sha256(JSON.stringify({ nodes, edges }));
}
export async function exportGraph(driver: Driver): Promise<GraphTransfer> {
  const result = await driver.executeQuery(
    `
    MATCH (n) WHERE NOT n:AtlasSession
    RETURN 'node' AS kind, labels(n) AS labels, properties(n) AS properties,
      null AS type, null AS sourceLabels, null AS sourceId, null AS targetLabels, null AS targetId
    UNION ALL
    MATCH (a)-[r]->(b) WHERE NOT a:AtlasSession AND NOT b:AtlasSession
    RETURN 'edge' AS kind, [] AS labels, properties(r) AS properties,
      type(r) AS type, labels(a) AS sourceLabels, a.id AS sourceId, labels(b) AS targetLabels, b.id AS targetId
  `,
    {},
    { routing: neo4j.routing.READ },
  );
  const nodes: unknown[] = [],
    edges: unknown[] = [];
  for (const record of result.records) {
    const r = record.toObject();
    if (r.kind === "node") {
      if (r.labels.length !== 1)
        throw new Error("Unexpected database labels; transfer stopped.");
      nodes.push({ label: r.labels[0], properties: plain(r.properties) });
    } else {
      if (
        r.sourceLabels.length !== 1 ||
        r.targetLabels.length !== 1 ||
        Object.keys(r.properties).length
      )
        throw new Error("Unexpected relationship schema; transfer stopped.");
      edges.push({
        type: r.type,
        from: { label: r.sourceLabels[0], id: r.sourceId },
        to: { label: r.targetLabels[0], id: r.targetId },
      });
    }
  }
  return validateGraph({ version: 1, network: NETWORK, nodes, edges });
}
function databaseProperty(value: unknown): unknown {
  if (typeof value === "number" && Number.isSafeInteger(value))
    return neo4j.int(value);
  if (Array.isArray(value)) return value.map(databaseProperty);
  return value;
}
// Restore only into an empty target, in one transaction, preserving stored JSON,
// revisions, audit event IDs and all source relationships. Login sessions are excluded.
export async function restoreGraph(driver: Driver, raw: unknown) {
  const graph = validateGraph(raw);
  const session = driver.session();
  const tx = session.beginTransaction();
  try {
    const existing = await tx.run("MATCH (n) RETURN count(n) AS count");
    if (Number(existing.records[0].get("count")) !== 0)
      throw new Error(
        "Target database is not empty. No records were overwritten.",
      );
    for (const label of labels) {
      const rows = graph.nodes
        .filter((n) => n.label === label)
        .map((n) =>
          Object.fromEntries(
            Object.entries(n.properties).map(([k, v]) => [
              k,
              databaseProperty(v),
            ]),
          ),
        );
      for (let start = 0; start < rows.length; start += 1000)
        await tx.run(`UNWIND $rows AS row CREATE (n:${label}) SET n = row`, {
          rows: rows.slice(start, start + 1000),
        });
    }
    const groups = new Map<string, GraphTransfer["edges"]>();
    for (const edge of graph.edges) {
      const group = JSON.stringify([edge.type, edge.from.label, edge.to.label]);
      const rows = groups.get(group) ?? [];
      rows.push(edge);
      groups.set(group, rows);
    }
    for (const edges of groups.values()) {
      const first = edges[0];
      for (let start = 0; start < edges.length; start += 1000)
        await tx.run(
          `UNWIND $rows AS row MATCH (a:${first.from.label} {id:row.from.id}), (b:${first.to.label} {id:row.to.id}) CREATE (a)-[:${first.type}]->(b)`,
          { rows: edges.slice(start, start + 1000) },
        );
    }
    const counts = await tx.run(
      "CALL { MATCH (n) RETURN count(n) AS nodes } CALL { MATCH ()-[r]->() RETURN count(r) AS edges } RETURN nodes, edges",
    );
    if (
      Number(counts.records[0].get("nodes")) !== graph.nodes.length ||
      Number(counts.records[0].get("edges")) !== graph.edges.length
    )
      throw new Error("Restored graph counts differ; transaction rolled back.");
    await tx.commit();
  } catch (error) {
    await tx.rollback().catch(() => {});
    throw error;
  } finally {
    await session.close();
  }
}
