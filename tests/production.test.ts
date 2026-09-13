import test from "node:test";
import assert from "node:assert/strict";
import { execFile, fork, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { once } from "node:events";
import { validateProduction } from "../server/production";
import { validateGraph } from "../server/transfer";
import { NETWORK } from "../shared/spaces";

const root = resolve(import.meta.dirname, "..");
const configuration = {
  ATLAS_STORAGE_ROOT: "/atlas",
  NEO4J_URI: "bolt://neo4j.internal:7687",
  NEO4J_USER: "neo4j",
  NEO4J_PASSWORD: "test-only-database-password",
  ATLAS_SETUP_MODE: "true",
  ATLAS_WORKER_ENABLED: "false",
};
test("production rejects missing volumes, ambiguous flags and invalid public origins", () => {
  assert.doesNotThrow(() => validateProduction(configuration));
  assert.throws(
    () =>
      validateProduction({ ...configuration, ATLAS_STORAGE_ROOT: "relative" }),
    /absolute/,
  );
  assert.throws(
    () =>
      validateProduction({ ...configuration, RAILWAY_DEPLOYMENT_ID: "test" }),
    /Attach a Railway volume/,
  );
  assert.throws(
    () =>
      validateProduction({
        ...configuration,
        RAILWAY_VOLUME_MOUNT_PATH: "/different",
      }),
    /match/,
  );
  assert.throws(
    () => validateProduction({ ...configuration, ATLAS_WORKER_ENABLED: "yes" }),
    /true or false/,
  );
  assert.throws(
    () =>
      validateProduction({
        ...configuration,
        ATLAS_SETUP_MODE: "false",
        ATLAS_ORIGIN: "http://atlas.example",
      }),
    /HTTPS/,
  );
  assert.throws(
    () =>
      validateProduction({
        ...configuration,
        ATLAS_SETUP_MODE: "false",
        ATLAS_ORIGIN: "https://atlas.example/",
      }),
    /trailing slash/,
  );
  assert.throws(
    () =>
      validateProduction({
        ...configuration,
        ATLAS_SETUP_MODE: "false",
        ATLAS_ORIGIN: "https://atlas.example",
      }),
    /Privy/,
  );
});
test("transfer rejects login sessions, duplicate IDs and dangling relationships", () => {
  const graph = {
    version: 1,
    network: NETWORK,
    nodes: [
      { label: "AtlasSnapshot", properties: { id: NETWORK, json: "{}" } },
    ],
    edges: [],
  };
  assert.doesNotThrow(() => validateGraph(graph));
  assert.throws(
    () => validateGraph({ ...graph, nodes: [...graph.nodes, ...graph.nodes] }),
    /duplicate/,
  );
  assert.throws(() =>
    validateGraph({
      ...graph,
      nodes: [
        ...graph.nodes,
        { label: "AtlasSession", properties: { id: "test-session" } },
      ],
    }),
  );
  assert.throws(
    () =>
      validateGraph({
        ...graph,
        edges: [
          {
            type: "UPDATED",
            from: { label: "ReviewEvent", id: "missing" },
            to: { label: "Annotation", id: "missing" },
          },
        ],
      }),
    /endpoint/,
  );
});
test("transfer verification rejects corrupted files before any database access", async () => {
  const bundle = await mkdtemp(resolve(tmpdir(), "atlas-corrupt-transfer-"));
  try {
    await writeFile(resolve(bundle, "graph.json"), "{}");
    await writeFile(
      resolve(bundle, "manifest.json"),
      JSON.stringify({
        version: 1,
        network: NETWORK,
        createdAt: new Date().toISOString(),
        files: { "graph.json": { bytes: 2, sha256: "0".repeat(64) } },
        graph: { nodes: 0, edges: 0, sha256: "0".repeat(64) },
      }),
    );
    await assert.rejects(
      promisify(execFile)(
        process.execPath,
        ["--import", "tsx", "scripts/deployment-data.ts", "verify", bundle],
        {
          cwd: root,
          env: { ...process.env, NEO4J_URI: "bolt://127.0.0.1:1" },
        },
      ),
      (error: unknown) => {
        assert.match(
          (error as { stderr: string }).stderr,
          /Transfer checksum failed for graph.json/,
        );
        return true;
      },
    );
  } finally {
    await rm(bundle, { recursive: true, force: true });
  }
});
async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), 4000);
  try {
    await exited;
  } finally {
    clearTimeout(timer);
  }
}
test(
  "production serves fresh mounted images, keeps private files private and reports setup readiness",
  { timeout: 15000 },
  async () => {
    const storage = await mkdtemp(resolve(tmpdir(), "atlas-storage-test-"));
    let child: ChildProcess | undefined;
    try {
      await mkdir(resolve(storage, "public/avatars"), { recursive: true });
      await mkdir(resolve(storage, "data/legacy"), { recursive: true });
      await writeFile(
        resolve(storage, "data/legacy/private.json"),
        '"private-fixture-marker"',
      );
      child = fork(resolve(root, "tests/fixtures/api-host.ts"), [], {
        execArgv: ["--import", "tsx"],
        silent: true,
        env: {
          ...process.env,
          ATLAS_STORAGE_ROOT: storage,
          NEO4J_URI: "bolt://127.0.0.1:1",
          NODE_ENV: "production",
          ATLAS_SETUP_MODE: "true",
          ATLAS_TEST: "1",
        },
      });
      const [address] = (await once(child, "message")) as [{ port: number }];
      const url = `http://127.0.0.1:${address.port}`;
      assert.equal((await fetch(`${url}/api/health`)).status, 200);
      const ready = await fetch(`${url}/api/ready`);
      assert.equal(ready.status, 503);
      assert.deepEqual(await ready.json(), {
        ready: false,
        source: false,
        database: false,
        setup: true,
      });
      assert.equal((await fetch(`${url}/api/world`)).status, 503);
      assert.equal(
        (
          await fetch(`${url}/api/auth/challenge`, {
            method: "POST",
            headers: { Origin: "https://atlas.example" },
          })
        ).status,
        503,
      );
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=",
        "base64",
      );
      await writeFile(resolve(storage, "public/avatars/new.png"), png);
      const avatar = await fetch(`${url}/avatars/new.png`);
      assert.equal(avatar.status, 200);
      assert.match(avatar.headers.get("content-type") ?? "", /image\/png/);
      assert.deepEqual(Buffer.from(await avatar.arrayBuffer()), png);
      assert.equal((await fetch(`${url}/avatars/missing.png`)).status, 404);
      for (const path of [
        "/data/legacy/private.json",
        "/avatars/%2e%2e/%2e%2e/data/legacy/private.json",
        "/backups/graph.json",
      ])
        assert.doesNotMatch(
          await (await fetch(url + path)).text(),
          /private-fixture-marker/,
        );
    } finally {
      if (child) await stop(child);
      await rm(storage, { recursive: true, force: true });
    }
  },
);
test(
  "production supervisor stops child and grandchild processes on shutdown or sibling failure",
  { timeout: 15000 },
  async () => {
    for (const mode of ["signal", "failure"]) {
      const folder = await mkdtemp(resolve(tmpdir(), "atlas-supervisor-test-"));
      const child = spawn(
        process.execPath,
        ["--import", "tsx", "tests/fixtures/supervisor.ts", folder, mode],
        { cwd: root, stdio: "ignore" },
      );
      const exited = once(child, "exit");
      try {
        let pids: number[] = [];
        for (let attempt = 0; attempt < 100; attempt++) {
          try {
            pids = JSON.parse(
              await readFile(resolve(folder, "pids.json"), "utf8"),
            );
            break;
          } catch {}
          await new Promise((r) => setTimeout(r, 30));
        }
        assert.equal(pids.length, 2, "Both service and grandchild started");
        if (mode === "signal") child.kill("SIGTERM");
        const [code] = await exited;
        assert.equal(code, mode === "signal" ? 0 : 1);
        for (const pid of pids) {
          const info = await readFile(`/proc/${pid}/stat`, "utf8").catch(
            () => "",
          );
          assert.ok(
            !info || info.slice(info.lastIndexOf(")") + 2).startsWith("Z "),
            "Descendant is stopped",
          );
        }
      } finally {
        await stop(child);
        await rm(folder, { recursive: true, force: true });
      }
    }
  },
);
