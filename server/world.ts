import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gunzip, gzip } from "node:zlib";
import type { Snapshot } from "../shared/model";
import { graphSnapshotVersion, readGraphSnapshot } from "./database";
import { DATA, readJson } from "./files";
import { addProfileContext } from "./profile-context";

const brotliAsync = promisify(brotliCompress),
  gzipAsync = promisify(gzip),
  gunzipAsync = promisify(gunzip);
const CACHE = resolve(DATA, "snapshot.json");
/** A restore can rewrite the document outside the sync's stamps; this bounds how long that goes unseen. */
const REBUILD_AFTER = 10 * 60_000;

export interface PublicWorld {
  version: string;
  etag: string;
  br: Buffer;
  gzip: Buffer;
  builtAt: number;
}

async function graphVersion() {
  try {
    const version = await graphSnapshotVersion();
    return version && `graph:${version}`;
  } catch {
    return null;
  }
}
async function cacheVersion() {
  const file = await stat(CACHE).catch(() => null);
  return file && `cache:${file.mtimeMs}:${file.size}`;
}
async function build(): Promise<PublicWorld | null> {
  let version = await graphVersion(),
    snapshot: Snapshot | null = null;
  if (version)
    try {
      snapshot = await readGraphSnapshot();
    } catch {
      /* The durable source cache keeps public exploration available during database outages. */
    }
  if (!snapshot) {
    version = await cacheVersion();
    snapshot = await readJson<Snapshot | null>(CACHE, null);
    if (snapshot)
      snapshot.coverage.push({
        source: "Read cache",
        state: "partial",
        detail:
          "Serving the saved Geo snapshot while the graph database is unavailable. Private review writes remain disabled.",
      });
  }
  if (!snapshot || !version) return null;
  // Only the factual snapshot is public. Migration annotations and review records never enter this response.
  const json = Buffer.from(JSON.stringify(await addProfileContext(snapshot)));
  const [br, gz] = await Promise.all([
    brotliAsync(json, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 5,
        [constants.BROTLI_PARAM_SIZE_HINT]: json.length,
      },
    }),
    gzipAsync(json, { level: 6 }),
  ]);
  return {
    version,
    etag: `"${createHash("sha256").update(json).digest("base64url")}"`,
    br,
    gzip: gz,
    builtAt: Date.now(),
  };
}

let current: PublicWorld | null = null,
  pending: Promise<PublicWorld | null> | null = null;
/** The public snapshot, serialized and compressed once per stored version.
 * Every poll checks the version (a few bytes from Neo4j) instead of reading
 * and re-encoding the whole history. */
export async function publicWorld(): Promise<PublicWorld | null> {
  const version = (await graphVersion()) ?? (await cacheVersion());
  if (
    current &&
    current.version === version &&
    Date.now() - current.builtAt < REBUILD_AFTER
  )
    return current;
  pending ??= build()
    .then((world) => (current = world))
    .finally(() => {
      pending = null;
    });
  return pending;
}
export const plainWorld = (world: PublicWorld) => gunzipAsync(world.gzip);
