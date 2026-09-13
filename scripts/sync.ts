import { open, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { DATA, readJson, writeJson } from "../server/files";
import {
  syncGeo,
  ensureActivityActors,
  type IdentityLink,
} from "../server/geo";
import {
  closeDatabase,
  dbReady,
  initDatabase,
  persistSnapshot,
  getAnnotations,
} from "../server/database";
import type { Snapshot } from "../shared/model";
import { backfillAttribution, type HistoryState } from "../server/history";
import { cleanAccounts } from "../server/account-cleanup";
import { refreshAvatars } from "../server/avatars";

const lockPath = resolve(DATA, "sync.lock");
let lock;
try {
  lock = await open(lockPath, "wx");
} catch {
  throw new Error(
    "Sync is already running, or migration has not initialized data/runtime.",
  );
}
await lock.writeFile(
  JSON.stringify({
    pid: process.pid,
    startedAt: new Date().toISOString(),
    deploymentId: process.env.RAILWAY_DEPLOYMENT_ID,
  }),
);
let cleaned = false;
async function cleanup() {
  if (cleaned) return;
  cleaned = true;
  await lock!.close();
  await unlink(lockPath).catch(() => {});
  await closeDatabase();
}
process.once("SIGTERM", () => {
  void cleanup().then(() => process.exit(143));
});
process.once("SIGINT", () => {
  void cleanup().then(() => process.exit(130));
});
try {
  const before = await readJson<Snapshot | null>(
    resolve(DATA, "snapshot.json"),
    null,
  );
  if (!before) throw new Error("Run npm run migrate first.");
  const { links } = await readJson<{ links: IdentityLink[] }>(
    resolve(DATA, "migration.json"),
    { links: [] },
  );
  console.log(
    "Syncing Geo identities, configured spaces, memberships, and observed activity…",
  );
  const result = await syncGeo(before, links);
  const state = await readJson<HistoryState>(
    resolve(DATA, "history-state.json"),
    {},
  );
  let nextState: HistoryState | null = null;
  try {
    nextState = await backfillAttribution(result.snapshot, state);
  } catch (e) {
    result.snapshot.syncErrors.push(
      `Historical attribution: ${(e as Error).message}`,
    );
    result.snapshot.coverage.push({
      source: "Historical attribution",
      state: "unavailable",
      detail:
        "Historical traversal will retry from its saved cursor. Existing data was retained.",
    });
  }
  ensureActivityActors(result.snapshot);
  const ready = await dbReady();
  const policy = await readJson<{
    enabled: boolean;
    otherActors?: (import("../server/geo").AccountRecord & { type: string })[];
  }>(resolve(DATA, "cleanup-policy.json"), { enabled: false });
  if (policy.enabled) {
    if (ready) {
      const cleaned = cleanAccounts(
        result.snapshot,
        result.accounts,
        await getAnnotations(),
        links,
        policy.otherActors ?? [],
      );
      result.snapshot = cleaned.snapshot;
      result.snapshot.coverage.push({
        source: "Directory cleanup",
        state: "partial",
        detail: `${cleaned.counts.listed} directory records; ${cleaned.counts.review} awaiting review; ${cleaned.counts.archived} archived records retained. Inclusion is separate from identity verification and risk assessments.`,
      });
    } else {
      // An outage must not discard reviewer-backed inclusion decisions.
      for (const curator of result.snapshot.curators)
        curator.directory ??= "review";
      result.snapshot.coverage.push({
        source: "Directory cleanup",
        state: "unavailable",
        detail:
          "Existing inclusion decisions retained while reviewer storage is unavailable. Newly discovered records await review.",
      });
    }
  }
  try {
    const avatars = await refreshAvatars(result.snapshot, {
      isolateAssets: true,
    });
    result.snapshot.syncErrors.push(...avatars.errors);
  } catch {
    result.snapshot.coverage = result.snapshot.coverage.filter(
      (c) => c.source !== "Profile avatars",
    );
    result.snapshot.coverage.push({
      source: "Profile avatars",
      state: "unavailable",
      detail:
        "Avatar refresh was interrupted. Previous images retained; retry on the next sync.",
    });
  }
  await writeJson(resolve(DATA, "snapshot.json"), result.snapshot);
  if (nextState)
    await writeJson(resolve(DATA, "history-state.json"), nextState);
  await writeJson(resolve(DATA, "accounts.json"), result.accounts);
  if (ready) {
    await initDatabase();
    await persistSnapshot(result.snapshot, result.accounts);
  } else
    console.log(
      "Neo4j unavailable: source snapshot cached; editor persistence remains unavailable.",
    );
  console.log(
    JSON.stringify(
      {
        fetchedAt: result.snapshot.fetchedAt,
        curators: result.snapshot.curators.length,
        memberships: result.snapshot.memberships.length,
        activities: result.snapshot.activities.length,
        proposals: result.snapshot.proposals.length,
        coverage: result.snapshot.coverage,
        errors: result.snapshot.syncErrors,
      },
      null,
      2,
    ),
  );
} finally {
  await cleanup();
}
