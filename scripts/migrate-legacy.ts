import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { DATA, ROOT, readJson, writeJson } from "../server/files";
import { migrateLegacy } from "../server/migration";
import { NETWORK, SPACE_SPECS } from "../shared/spaces";
import type { Snapshot } from "../shared/model";

const legacy = resolve(ROOT, "data/legacy");
const rows = await readJson<Parameters<typeof migrateLegacy>[0] | null>(
  resolve(legacy, "curators.json"),
  null,
);
if (!rows)
  throw new Error(
    "Private legacy profiles are missing. Restore data/legacy/curators.json before migrating; see data/README.md. No migration was written.",
  );
const files = await readdir(resolve(ROOT, "public/avatars/ipfs")).catch(
  (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  },
);
const avatars = Object.fromEntries(files.map((f) => [f.split(".")[0], f]));
const sources = await Promise.all(
  [
    "geo-atlas-marks-2026-04-21-1.json",
    "geo-atlas-marks-2026-04-21-2.json",
    "geo-atlas-auto-marks.json",
  ].map(async (name) => ({
    name,
    marks: await readJson(resolve(legacy, name), {}),
    automated: name.includes("auto"),
  })),
);
const result = migrateLegacy(
  rows,
  sources,
  avatars,
  await readJson(resolve(legacy, "team-roles.json"), []),
);
await writeJson(resolve(DATA, "migration.json"), result);
const snapshot: Snapshot = {
  version: 2,
  network: NETWORK,
  fetchedAt: null,
  curators: result.curators,
  spaces: SPACE_SPECS.map(([id, name, kind, color, description]) => ({
    id,
    name,
    kind,
    color,
    description,
    memberCount: null,
    editorCount: null,
  })),
  memberships: [],
  activities: [],
  proposals: [],
  syncErrors: [],
  coverage: [
    {
      source: "Legacy profiles",
      state: "complete",
      detail: `${result.curators.length} workspace profiles preserved. Identity resolution pending Geo sync.`,
    },
    {
      source: "Geo activity",
      state: "unavailable",
      detail:
        "Run the source sync. Profile timestamps are not used as contribution evidence.",
    },
  ],
};
const existing = await readJson<Snapshot | null>(
  resolve(DATA, "snapshot.json"),
  null,
);
if (!existing) await writeJson(resolve(DATA, "snapshot.json"), snapshot);
else {
  const migrated = new Map(result.curators.map((c) => [c.id, c]));
  existing.curators = existing.curators.map((c) => ({
    ...c,
    avatar: migrated.get(c.id)?.avatar ?? c.avatar,
  }));
  await writeJson(resolve(DATA, "snapshot.json"), existing);
}
console.log(JSON.stringify(result.report, null, 2));
