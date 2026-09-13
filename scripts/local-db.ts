import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { DATA } from "../server/files";

if (process.env.NODE_ENV === "production")
  throw new Error(
    "This loopback-only database launcher is for local development.",
  );
const runtime = resolve(DATA, "neo4j");
const distribution = resolve(runtime, "neo4j-community-5.26.30");
const executable = resolve(distribution, "bin/neo4j");
if (!existsSync(executable))
  throw new Error(
    "Install Neo4j Community 5.26.30 under data/runtime/neo4j first. See docs/AUTH-SETUP.md.",
  );
const config = resolve(runtime, "config");
await mkdir(config, { recursive: true });
// Equivalent to the existing local Compose setup, with durable files outside the distribution.
await writeFile(
  resolve(config, "neo4j.conf"),
  [
    `server.directories.data=${resolve(runtime, "store")}`,
    `server.directories.logs=${resolve(runtime, "logs")}`,
    `server.directories.run=${resolve(runtime, "run")}`,
    "server.default_listen_address=127.0.0.1",
    "server.default_advertised_address=localhost",
    "server.bolt.enabled=true",
    "server.bolt.listen_address=127.0.0.1:7688",
    "server.bolt.advertised_address=localhost:7688",
    "server.http.enabled=true",
    "server.http.listen_address=127.0.0.1:7475",
    "server.http.advertised_address=localhost:7475",
    "server.https.enabled=false",
    "dbms.security.auth_enabled=false",
    "server.memory.heap.initial_size=256m",
    "server.memory.heap.max_size=512m",
    "server.memory.pagecache.size=256m",
    "dbms.usage_report.enabled=false",
    "",
  ].join("\n"),
);
const child = spawn(executable, ["console"], {
  stdio: "inherit",
  env: { ...process.env, NEO4J_CONF: config },
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
