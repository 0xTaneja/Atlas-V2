import { spawn } from "node:child_process";
import { ROOT } from "../server/files";
const interval = Math.max(
  60000,
  Number(process.env.ATLAS_SYNC_INTERVAL_MS || 300000),
);
let stopped = false;
let child: ReturnType<typeof spawn> | null = null;
const stop = () => {
  stopped = true;
  child?.kill("SIGTERM");
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
while (!stopped) {
  child = spawn(process.execPath, ["--import", "tsx", "scripts/sync.ts"], {
    cwd: ROOT,
    stdio: "inherit",
  });
  await new Promise<void>((resolve) => {
    child!.once("exit", () => resolve());
    child!.once("error", () => resolve());
  });
  child = null;
  if (!stopped)
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, interval);
      const wake = () => {
        clearTimeout(timer);
        resolve();
      };
      process.once("SIGINT", wake);
      process.once("SIGTERM", wake);
      setTimeout(() => {
        process.removeListener("SIGINT", wake);
        process.removeListener("SIGTERM", wake);
      }, interval + 1).unref();
    });
}
