import {
  closeDatabase,
  initDatabase,
  persistSnapshot,
  seedAnnotations,
} from "../server/database";
import { DATA, readJson } from "../server/files";
import { resolve } from "node:path";
import type { Annotation, Snapshot } from "../shared/model";
try {
  await initDatabase();
  const snapshot = await readJson<Snapshot | null>(
    resolve(DATA, "snapshot.json"),
    null,
  );
  if (snapshot) await persistSnapshot(snapshot);
  const migration = await readJson<{ annotations: Annotation[] }>(
    resolve(DATA, "migration.json"),
    { annotations: [] },
  );
  await seedAnnotations(migration.annotations);
  console.log(
    "Neo4j constraints, graph, and initial annotations are ready. Existing reviews preserved.",
  );
} finally {
  await closeDatabase();
}
