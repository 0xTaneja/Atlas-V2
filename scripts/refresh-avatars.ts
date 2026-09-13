import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { resolve } from "node:path";
import { DATA, ROOT, STORAGE, readJson, writeJson } from "../server/files";
import {
  database,
  closeDatabase,
  getAnnotations,
  persistAvatarSnapshot,
  readGraphSnapshot,
} from "../server/database";
import { csvCell, type Annotation, type Snapshot } from "../shared/model";
import type { refreshAvatars } from "../server/avatars";

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
type Result = Awaited<ReturnType<typeof refreshAvatars>>;
const base = resolve(DATA, "avatar-refresh");
const sorted = (rows: Annotation[]) =>
  [...rows].sort((a, b) => a.curatorId.localeCompare(b.curatorId));

async function collect(run: string, retryFailed = false) {
  await database().verifyConnectivity();
  const before = await readJson<Snapshot>(
    resolve(DATA, "snapshot.json"),
    null!,
  );
  assert(before, "Source snapshot required");
  assert.deepEqual(
    await readGraphSnapshot(),
    before,
    "Database/cache must agree before avatar refresh",
  );
  const annotations = await getAnnotations();
  await closeDatabase();
  await mkdir(run, { recursive: true, mode: 0o700 });
  for (const [name, data] of Object.entries({
    "before-snapshot": before,
    "before-annotations": annotations,
  }))
    await writeFile(resolve(run, name + ".json"), JSON.stringify(data), {
      mode: 0o600,
    });
  await writeJson(resolve(run, "manifest.json"), {
    status: "backed-up",
    snapshotHash: hash(JSON.stringify(before)),
    annotationsHash: hash(JSON.stringify(annotations)),
  });
  await writeJson(resolve(base, "latest.json"), { run });
  console.log(
    JSON.stringify({
      backup: run,
      records: before.curators.length,
      linkedProfiles: new Set(
        before.curators.map((c) => c.profileId).filter(Boolean),
      ).size,
    }),
  );
  const next = structuredClone(before);
  let batch = 0;
  const { refreshAvatars } = await import("../server/avatars");
  const result = await refreshAvatars(next, {
    force: true,
    retryFailed,
    onBatch: async (rows) => {
      await writeJson(resolve(run, `source-${++batch}.json`), rows);
      console.log(
        `Checked avatar metadata batch ${batch}: ${rows.length} profiles`,
      );
    },
    onProgress: (done, total) => {
      if (done % 20 === 0 || done === total)
        console.log(`Avatar assets checked: ${done}/${total}`);
    },
  });
  await writeJson(resolve(run, "result.json"), result);
  await writeJson(resolve(run, "after-snapshot.json"), next);
}

async function lockRun(run: string) {
  const path = resolve(DATA, "sync.lock");
  const existing = await readJson<{
    pid: number;
    operation: string;
    run: string;
  } | null>(path, null);
  if (existing?.operation === "avatar-refresh" && existing.run === run) {
    let stopped = false;
    try {
      process.kill(existing.pid, 0);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ESRCH") stopped = true;
      else throw e;
    }
    if (stopped)
      await rename(path, resolve(run, `interrupted-lock-${existing.pid}.json`));
  }
  const file = await open(path, "wx");
  await file.writeFile(
    JSON.stringify({ pid: process.pid, operation: "avatar-refresh", run }),
  );
  return async () => {
    await file.close();
    await unlink(path);
  };
}

async function finish(run: string, restore = false) {
  const before = await readJson<Snapshot>(
    resolve(run, "before-snapshot.json"),
    null!,
  );
  const after = await readJson<Snapshot>(
    resolve(run, "after-snapshot.json"),
    null!,
  );
  const annotations = await readJson<Annotation[]>(
    resolve(run, "before-annotations.json"),
    [],
  );
  const result = await readJson<Result>(resolve(run, "result.json"), null!);
  const manifest = await readJson<any>(resolve(run, "manifest.json"), null);
  assert.equal(
    hash(JSON.stringify(before)),
    manifest.snapshotHash,
    "Backup checksum",
  );
  assert.equal(
    hash(JSON.stringify(annotations)),
    manifest.annotationsHash,
    "Assessment backup checksum",
  );
  const release = await lockRun(run);
  try {
    await database().verifyConnectivity();
    assert.deepEqual(
      sorted(await getAnnotations()),
      sorted(annotations),
      "Assessments unchanged",
    );
    const cached = await readJson<Snapshot>(
      resolve(DATA, "snapshot.json"),
      null!,
    );
    const db = await readGraphSnapshot();
    if (restore) {
      assert.deepEqual(db, after, "Cannot restore over a later source update");
      assert.deepEqual(cached, after);
      await persistAvatarSnapshot(after, before);
      await writeJson(resolve(DATA, "snapshot.json"), before);
      await writeJson(resolve(run, "manifest.json"), {
        ...manifest,
        status: "restored",
        restoredAt: new Date().toISOString(),
      });
      console.log(JSON.stringify({ restored: run }));
      return;
    }
    assert(
      [hash(JSON.stringify(before)), hash(JSON.stringify(after))].includes(
        hash(JSON.stringify(cached)),
      ),
      "Cache changed during avatar refresh",
    );
    const facts = (s: Snapshot) => ({
      ...s,
      coverage: s.coverage.filter((c) => c.source !== "Profile avatars"),
      curators: s.curators.map(({ avatar, avatarSource, ...c }) => c),
    });
    assert.deepEqual(facts(after), facts(before), "Only avatars changed");
    for (const c of result.changes.filter((c) => c.status === "available")) {
      const full = resolve(STORAGE, "public" + c.after),
        small = resolve(
          STORAGE,
          "public" + c.after.replace("/avatars/", "/avatars-small/") + ".webp",
        );
      assert(
        (await stat(full)).size > 0 && (await stat(small)).size > 0,
        "Both avatar variants exist",
      );
    }
    if (hash(JSON.stringify(db)) !== hash(JSON.stringify(after))) {
      assert.deepEqual(db, before, "Database changed during avatar refresh");
      await persistAvatarSnapshot(before, after);
    }
    await writeJson(resolve(DATA, "snapshot.json"), after);
    assert.deepEqual(
      await readGraphSnapshot(),
      after,
      "Avatar cache/database parity",
    );
    assert.deepEqual(
      sorted(await getAnnotations()),
      sorted(annotations),
      "All assessments preserved",
    );
    const previousImages = new Map(
      before.curators.map((c) => [c.id, c.avatar]),
    );
    const reported = after.curators.map((c) => ({
      curatorId: c.id,
      name: c.name,
      directory: c.directory,
      before: previousImages.get(c.id),
      after: c.avatar,
      ...c.avatarSource,
    }));
    const scoped = (scope: string) => {
      const rows = reported.filter(
        (c) => scope === "all" || c.directory === scope,
      );
      return {
        records: rows.length,
        available: rows.filter((c) => c.status === "available").length,
        noGeoAvatar: rows.filter((c) => c.status === "none").length,
        unresolved: rows.filter((c) => c.status === "unresolved").length,
        ambiguous: rows.filter((c) => c.status === "ambiguous").length,
        unavailable: rows.filter((c) => c.status === "unavailable").length,
        filled: rows.filter((c) => !c.before && c.after).length,
        cleared: rows.filter((c) => c.before && !c.after).length,
        updated: rows.filter((c) => c.before !== c.after).length,
        withImage: rows.filter((c) => c.after).length,
      };
    };
    const summary = {
      checkedAt: result.checkedAt,
      profilesReturned: result.profiles,
      recordsCheckedThisRun: result.checked,
      metadataErrors: result.errors,
      directory: scoped("listed"),
      all: scoped("all"),
      reviewsUnchanged: annotations.length,
    };
    await writeJson(resolve(run, "summary.json"), summary);
    await writeJson(resolve(run, "manifest.json"), {
      ...manifest,
      status: "applied",
      afterSnapshotHash: hash(JSON.stringify(after)),
      appliedAt: new Date().toISOString(),
      avatarOnly: true,
      assetsVerified: true,
    });
    const rows = [
      [
        "Record ID",
        "Name",
        "Directory",
        "Geo avatar status",
        "Explanation",
        "Previous image",
        "Current image",
        "Geo image URI",
        "Checked at",
      ],
      ...reported.map((c) => [
        c.curatorId,
        c.name,
        c.directory,
        c.status,
        c.detail,
        c.before,
        c.after,
        c.url,
        c.checkedAt,
      ]),
    ];
    await writeFile(
      resolve(run, "review.csv"),
      "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
      { mode: 0o600 },
    );
    await writeFile(
      resolve(run, "REPORT.md"),
      `# Geo avatar refresh\n\nChecked ${result.checkedAt}. ${result.profiles} linked Geo profiles returned.\n\n| Main directory | Records |\n|---|---:|\n| Current Geo image cached | ${summary.directory.available} |\n| No avatar published in Geo | ${summary.directory.noGeoAvatar} |\n| Profile link unresolved | ${summary.directory.unresolved} |\n| Multiple source images | ${summary.directory.ambiguous} |\n| Metadata or image unavailable | ${summary.directory.unavailable} |\n| Previously empty avatars filled | ${summary.directory.filled} |\n| Records displaying an image, including historical images | ${summary.directory.withImage} |\n\nAcross all records: ${summary.all.filled} missing avatars filled, ${summary.all.available} current Geo images cached, ${summary.all.noGeoAvatar} profiles have no avatar relation. ${summary.all.cleared} previous images were cleared after confirming source absence.\n\nEvery record has a reason in [review.csv](review.csv) and [result.json](result.json). Current source images are cached locally with full and thumbnail versions. Confirmed absence removes the previous image; download failures or unresolved links retain a previous image if available. No display-name matching or generated portraits were used.\n\nOnly avatar fields and avatar coverage changed; all directory decisions, account links, ${before.activities.length} activities, ${before.proposals.length} proposals and ${annotations.length} assessments are preserved. Contribution history was not refreshed.\n\n## Backup and restore\n\nThe previous snapshot and assessments are backed up here; hashes are in manifest.json. Original image files remain intact. The earlier account-cleanup backup remains untouched; its guarded restore requires reconciling this newer avatar snapshot.\n\nFrom Atlas-V2:\n\n\`\`\`bash\nnode --import tsx scripts/refresh-avatars.ts restore '${run}'\n\`\`\`\n\nRestore refuses to overwrite later source or assessment changes. The regular worker refreshes avatar metadata at most daily; a later sync can fetch avatars again.\n\nVerification confirmed database/cache parity, all image variants and unchanged assessments. Refreshes now separate image processing from an avatar-only database update to limit memory use.\n`,
      { mode: 0o600 },
    );
    console.log(JSON.stringify({ run, ...summary }, null, 2));
  } finally {
    await release();
  }
}

const [command, suppliedRun] = process.argv.slice(2);
try {
  if (command === "collect" || command === "collect-retry") {
    if (!suppliedRun?.startsWith(base + "/"))
      throw new Error("An avatar run path is required");
    await collect(suppliedRun, command === "collect-retry");
  } else if (command === "apply" || command === "restore") {
    const run =
      suppliedRun ??
      (
        await readJson<{ run: string }>(resolve(base, "latest.json"), {
          run: "",
        })
      ).run;
    if (!run.startsWith(base + "/")) throw new Error("Invalid avatar run path");
    await finish(run, command === "restore");
  } else {
    if (command && command !== "retry")
      throw new Error(
        "Use retry, apply, restore, or no arguments for a full refresh",
      );
    const run = resolve(base, new Date().toISOString().replaceAll(":", "-"));
    await new Promise<void>((success, failure) => {
      const child = spawn(
        process.execPath,
        [
          "--import",
          "tsx",
          "scripts/refresh-avatars.ts",
          command === "retry" ? "collect-retry" : "collect",
          run,
        ],
        { cwd: ROOT, stdio: "inherit" },
      );
      child.once("error", failure);
      child.once("exit", (code, signal) =>
        code === 0
          ? success()
          : failure(
              new Error(
                `Avatar collection stopped: ${signal ?? code}. Staged files retained at ${run}`,
              ),
            ),
      );
    });
    await finish(run);
  }
} finally {
  await closeDatabase();
}
