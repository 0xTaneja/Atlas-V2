import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT, DATA } from "../server/files";
import { closeDatabase, hasGraphSnapshot } from "../server/database";
const interval = Math.max(
  60000,
  Number(process.env.ATLAS_SYNC_INTERVAL_MS || 300000),
);
let stopped = false;
let child: ReturnType<typeof spawn> | null = null;
let wake: (() => void) | null = null;
const stop = () => {
  stopped = true;
  child?.kill("SIGTERM");
  wake?.();
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
try {
  while (!stopped) {
    const installed = existsSync(resolve(DATA, "snapshot.json"));
    const ready =
      installed &&
      (process.env.NODE_ENV !== "production" ||
        (await hasGraphSnapshot().catch(() => false)));
    if (stopped) break;
    if (ready) {
      child = spawn(process.execPath, ["--import", "tsx", "scripts/sync.ts"], {
        cwd: ROOT,
        stdio: "inherit",
      });
      await new Promise<void>((resolve) => {
        child!.once("exit", () => resolve());
        child!.once("error", () => resolve());
      });
      child = null;
    } else
      console.log(
        "Atlas sync is waiting for the restored source snapshot and database.",
      );
    if (!stopped)
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          wake = null;
          resolve();
        }, interval);
        wake = () => {
          clearTimeout(timer);
          wake = null;
          resolve();
        };
      });
  }
} finally {
  await closeDatabase();
}
