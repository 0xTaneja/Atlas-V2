import { spawn, type ChildProcess } from "node:child_process";
import { isAbsolute, resolve } from "node:path";
import { access, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import {
  ROOT,
  STORAGE,
  DATA,
  LEGACY,
  AVATARS,
  AVATAR_THUMBNAILS,
} from "./files";

export function validateProduction(env: NodeJS.ProcessEnv) {
  if (!env.ATLAS_STORAGE_ROOT || !isAbsolute(env.ATLAS_STORAGE_ROOT))
    throw new Error(
      "Set ATLAS_STORAGE_ROOT to an absolute persistent volume path.",
    );
  if (env.RAILWAY_DEPLOYMENT_ID && !env.RAILWAY_VOLUME_MOUNT_PATH)
    throw new Error("Attach a Railway volume before starting Atlas.");
  if (
    env.RAILWAY_VOLUME_MOUNT_PATH &&
    resolve(env.RAILWAY_VOLUME_MOUNT_PATH) !== resolve(env.ATLAS_STORAGE_ROOT)
  )
    throw new Error(
      "ATLAS_STORAGE_ROOT must match the Railway volume mount path.",
    );
  if (!env.NEO4J_URI || !env.NEO4J_PASSWORD || !env.NEO4J_USER)
    throw new Error(
      "Set NEO4J_URI, NEO4J_USER and NEO4J_PASSWORD for the production database.",
    );
  for (const key of ["ATLAS_SETUP_MODE", "ATLAS_WORKER_ENABLED"])
    if (env[key] && !["true", "false"].includes(env[key]!))
      throw new Error(`${key} must be true or false.`);
  if (env.ATLAS_SETUP_MODE !== "true") {
    let origin: URL;
    try {
      origin = new URL(env.ATLAS_ORIGIN || "");
    } catch {
      throw new Error("Set ATLAS_ORIGIN to the exact HTTPS deployment origin.");
    }
    if (origin.protocol !== "https:" || origin.origin !== env.ATLAS_ORIGIN)
      throw new Error(
        "ATLAS_ORIGIN must be an HTTPS origin without a trailing slash or path.",
      );
    if (
      !env.PRIVY_APP_ID ||
      !env.PRIVY_APP_SECRET ||
      !env.ATLAS_EDITOR_EMAILS?.trim()
    )
      throw new Error(
        "Configure Privy and ATLAS_EDITOR_EMAILS before leaving setup mode.",
      );
  }
}

export async function prepareStorage() {
  for (const directory of [STORAGE, DATA, LEGACY, AVATARS, AVATAR_THUMBNAILS])
    await mkdir(directory, { recursive: true, mode: 0o700 });
  const probe = resolve(STORAGE, `.atlas-write-${randomUUID()}`);
  await writeFile(probe, "", { flag: "wx", mode: 0o600 });
  await unlink(probe);
  await access(resolve(ROOT, "dist/index.html"));
  // Railway mounts a volume to only one deployment at a time. A previous
  // container's PID is not meaningful in this one; discard only its lock.
  const deployment = process.env.RAILWAY_DEPLOYMENT_ID;
  const lock = resolve(DATA, "sync.lock");
  const old = await readFile(lock, "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    },
  );
  if (old && deployment && process.env.RAILWAY_VOLUME_MOUNT_PATH) {
    const previous = JSON.parse(old) as { deploymentId?: string };
    if (previous.deploymentId) await unlink(lock);
  }
}

export interface ServiceCommand {
  name: string;
  command: string;
  args: string[];
}
export async function supervise(
  commands: ServiceCommand[],
  graceMs = 8000,
): Promise<number> {
  const children: ChildProcess[] = [];
  const groups = process.platform !== "win32";
  let stopping = false;
  let exitCode = 0;
  let timer: NodeJS.Timeout | undefined;
  const signalChildren = (signal: NodeJS.Signals) => {
    for (const child of children) {
      if (!child.pid) continue;
      try {
        groups ? process.kill(-child.pid, signal) : child.kill(signal);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
  };
  const stop = (code: number) => {
    if (stopping) return;
    stopping = true;
    exitCode = code;
    signalChildren("SIGTERM");
    timer = setTimeout(() => signalChildren("SIGKILL"), graceMs);
  };
  const onSignal = () => stop(0);
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", onSignal);
  try {
    await Promise.all(
      commands.map(
        ({ name, command, args }) =>
          new Promise<void>((done) => {
            const child = spawn(command, args, {
              cwd: ROOT,
              env: process.env,
              stdio: "inherit",
              detached: groups,
            });
            children.push(child);
            child.once("error", () => {
              console.error(`Atlas ${name} could not start.`);
              stop(1);
              done();
            });
            child.once("exit", () => {
              if (!stopping) {
                console.error(
                  `Atlas ${name} stopped unexpectedly; restarting the service.`,
                );
                stop(1);
              }
              done();
            });
          }),
      ),
    );
  } finally {
    // Reap grandchildren even when a parent exits before they do.
    signalChildren("SIGKILL");
    if (timer) clearTimeout(timer);
    process.removeListener("SIGTERM", onSignal);
    process.removeListener("SIGINT", onSignal);
  }
  return exitCode;
}
