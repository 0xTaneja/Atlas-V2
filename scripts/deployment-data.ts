import { constants } from "node:fs";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, resolve, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { database, closeDatabase, initDatabase } from "../server/database";
import { ROOT, STORAGE, DATA } from "../server/files";
import {
  exportGraph,
  graphDigest,
  restoreGraph,
  sha256,
  validateGraph,
} from "../server/transfer";
import { NETWORK } from "../shared/spaces";
import { z } from "zod";

const runtimeFiles = [
  "snapshot.json",
  "accounts.json",
  "migration.json",
  "history-state.json",
  "cleanup-policy.json",
];
const allowed = (path: string) =>
  path === "graph.json" ||
  runtimeFiles.some((n) => path === `data/runtime/${n}`) ||
  /^data\/legacy\/[^/]+\.json$/.test(path) ||
  /^public\/(avatars|avatars-small)\/(?!.*(?:^|\/)\.\.?\/)[A-Za-z0-9_./-]+\.(png|jpe?g|gif|webp|avif|json)$/i.test(
    path,
  );
const manifestSchema = z
  .object({
    version: z.literal(1),
    network: z.literal(NETWORK),
    createdAt: z.string(),
    files: z.record(
      z.string(),
      z
        .object({
          bytes: z.number().int().nonnegative(),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
        })
        .strict(),
    ),
    graph: z
      .object({
        nodes: z.number().int(),
        edges: z.number().int(),
        sha256: z.string(),
      })
      .strict(),
  })
  .strict();
async function walk(directory: string, prefix = ""): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink())
      throw new Error("Transfer directories must not contain symbolic links.");
    if (entry.isDirectory())
      files.push(...(await walk(resolve(directory, entry.name), path)));
    else if (entry.isFile()) files.push(path);
    else throw new Error("Unexpected transfer file type.");
  }
  return files.sort();
}
async function checkBundle(bundle: string) {
  const manifest = manifestSchema.parse(
    JSON.parse(await readFile(resolve(bundle, "manifest.json"), "utf8")),
  );
  const actual = await walk(bundle);
  const expected = [...Object.keys(manifest.files), "manifest.json"].sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error("Transfer file list does not match its manifest.");
  for (const [name, info] of Object.entries(manifest.files)) {
    if (!allowed(name) || name.split("/").some((p) => p === ".." || p === "."))
      throw new Error("Unexpected transfer path.");
    const data = await readFile(resolve(bundle, name));
    if (data.length !== info.bytes || sha256(data) !== info.sha256)
      throw new Error(`Transfer checksum failed for ${name}.`);
  }
  for (const name of [
    "graph.json",
    "data/legacy/curators.json",
    ...runtimeFiles.map((n) => `data/runtime/${n}`),
  ])
    if (!manifest.files[name]) throw new Error(`Transfer is missing ${name}.`);
  const graph = validateGraph(
    JSON.parse(await readFile(resolve(bundle, "graph.json"), "utf8")),
  );
  if (
    graphDigest(graph) !== manifest.graph.sha256 ||
    graph.nodes.length !== manifest.graph.nodes ||
    graph.edges.length !== manifest.graph.edges
  )
    throw new Error("Transfer graph does not match its manifest.");
  const source = JSON.parse(
    await readFile(resolve(bundle, "data/runtime/snapshot.json"), "utf8"),
  );
  const stored = graph.nodes.find((n) => n.label === "AtlasSnapshot")!;
  if (JSON.stringify(source) !== stored.properties.json)
    throw new Error("Source cache and database snapshot differ.");
  return { manifest, graph };
}
async function main() {
  const [action, input] = process.argv.slice(2);
  if (action === "export") {
    if (input)
      throw new Error(
        "Export writes only to the private backups directory; no output argument is needed.",
      );
    if (
      await stat(resolve(DATA, "sync.lock")).then(
        () => true,
        (e: NodeJS.ErrnoException) => {
          if (e.code === "ENOENT") return false;
          throw e;
        },
      )
    )
      throw new Error(
        "Wait for the current sync or avatar update to finish before exporting.",
      );
    const destination = resolve(
      ROOT,
      "backups",
      `railway-${new Date().toISOString().replaceAll(":", "-")}`,
    );
    const bundle = resolve(destination, "atlas-transfer");
    await mkdir(bundle, { recursive: true, mode: 0o700 });
    const before = await exportGraph(database());
    const sourcePaths = [
      ...runtimeFiles.map((n) => `data/runtime/${n}`),
      ...(await walk(resolve(STORAGE, "data/legacy"))).map(
        (n) => `data/legacy/${n}`,
      ),
      // The original Atlas cache includes an obsolete JS manifest; V2 serves images directly.
      ...(await walk(resolve(STORAGE, "public/avatars")))
        .filter((n) => n !== "ipfs/manifest.js")
        .map((n) => `public/avatars/${n}`),
      ...(await walk(resolve(STORAGE, "public/avatars-small"))).map(
        (n) => `public/avatars-small/${n}`,
      ),
    ];
    for (const name of sourcePaths) {
      if (!allowed(name))
        throw new Error("Unexpected source path; export stopped.");
      await mkdir(dirname(resolve(bundle, name)), {
        recursive: true,
        mode: 0o700,
      });
      await copyFile(
        resolve(STORAGE, name),
        resolve(bundle, name),
        constants.COPYFILE_EXCL,
      );
    }
    if (graphDigest(before) !== graphDigest(await exportGraph(database())))
      throw new Error(
        "Database changed during export. Retry while reviews and synchronization are idle.",
      );
    await writeFile(resolve(bundle, "graph.json"), JSON.stringify(before), {
      flag: "wx",
      mode: 0o600,
    });
    const files: Record<string, { bytes: number; sha256: string }> = {};
    for (const name of await walk(bundle)) {
      const content = await readFile(resolve(bundle, name));
      // Every copied operational file must still match the live source.
      if (
        name !== "graph.json" &&
        sha256(content) !== sha256(await readFile(resolve(STORAGE, name)))
      )
        throw new Error(
          "Source files changed during export. Retry after synchronization finishes.",
        );
      files[name] = { bytes: content.length, sha256: sha256(content) };
    }
    await writeFile(
      resolve(bundle, "manifest.json"),
      JSON.stringify(
        {
          version: 1,
          network: NETWORK,
          createdAt: new Date().toISOString(),
          files,
          graph: {
            nodes: before.nodes.length,
            edges: before.edges.length,
            sha256: graphDigest(before),
          },
        },
        null,
        2,
      ),
      { flag: "wx", mode: 0o600 },
    );
    await checkBundle(bundle);
    const archive = resolve(destination, "atlas-transfer.tar.gz");
    const packed = spawnSync(
      "tar",
      ["-czf", archive, "-C", destination, "atlas-transfer"],
      { stdio: "inherit" },
    );
    if (packed.status !== 0)
      throw new Error("Could not package the private transfer archive.");
    const { chmod } = await import("node:fs/promises");
    await chmod(archive, 0o600);
    console.log(
      JSON.stringify({
        archive: relative(ROOT, archive),
        bytes: (await stat(archive)).size,
        files: Object.keys(files).length,
        nodes: before.nodes.length,
        edges: before.edges.length,
        sha256: sha256(await readFile(archive)),
        sessionsIncluded: false,
      }),
    );
    return;
  }
  if (!["verify", "import"].includes(action) || !input)
    throw new Error(
      "Use deployment-data.ts export | verify <bundle-directory> | import <bundle-directory>.",
    );
  const bundle = resolve(input);
  const { manifest, graph } = await checkBundle(bundle);
  if (action === "verify") {
    console.log(
      JSON.stringify({
        verified: true,
        files: Object.keys(manifest.files).length,
        ...manifest.graph,
      }),
    );
    return;
  }
  if (
    process.env.ATLAS_SETUP_MODE !== "true" ||
    process.env.ATLAS_WORKER_ENABLED === "true" ||
    !process.env.ATLAS_STORAGE_ROOT
  )
    throw new Error(
      "Import requires ATLAS_SETUP_MODE=true, ATLAS_WORKER_ENABLED=false and a dedicated ATLAS_STORAGE_ROOT.",
    );
  const count = await database().executeQuery(
    "MATCH (n) RETURN count(n) AS count",
  );
  if (Number(count.records[0].get("count")) !== 0)
    throw new Error(
      "Target database is not empty. No records or files were overwritten.",
    );
  // Matching files permit retrying an interrupted transfer into an empty database.
  for (const [name, info] of Object.entries(manifest.files)) {
    if (name === "graph.json") continue;
    const current = await readFile(resolve(STORAGE, name)).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      },
    );
    if (current && sha256(current) !== info.sha256)
      throw new Error(`Existing ${name} differs. No files were overwritten.`);
  }
  for (const name of Object.keys(manifest.files)) {
    if (name === "graph.json") continue;
    await mkdir(dirname(resolve(STORAGE, name)), {
      recursive: true,
      mode: 0o700,
    });
    await copyFile(
      resolve(bundle, name),
      resolve(STORAGE, name),
      constants.COPYFILE_EXCL,
    ).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "EEXIST") throw e;
    });
  }
  await initDatabase();
  await restoreGraph(database(), graph);
  if (graphDigest(await exportGraph(database())) !== manifest.graph.sha256)
    throw new Error(
      "Restored graph verification failed; keep setup mode enabled.",
    );
  console.log(
    JSON.stringify({
      restored: true,
      files: Object.keys(manifest.files).length - 1,
      nodes: graph.nodes.length,
      edges: graph.edges.length,
      sessionsRestored: false,
    }),
  );
}
try {
  await main();
} catch (error) {
  // Driver errors can contain queries and records. Keep private source data out of logs.
  console.error(
    error instanceof Error && error.name === "Error"
      ? error.message
      : "Transfer failed validation or database access. No existing database was overwritten.",
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
