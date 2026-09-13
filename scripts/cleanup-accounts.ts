import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  chmod,
  mkdir,
  open,
  readFile,
  unlink,
  writeFile,
} from "node:fs/promises";
import { resolve } from "node:path";
import { DATA, readJson, writeJson } from "../server/files";
import {
  database,
  closeDatabase,
  getAnnotations,
  persistSnapshot,
  readGraphSnapshot,
} from "../server/database";
import {
  graphql,
  paginate,
  type AccountRecord,
  type IdentityLink,
} from "../server/geo";
import { NETWORK, SPACE_IDS } from "../shared/spaces";
import {
  csvCell,
  type Annotation,
  type Membership,
  type Snapshot,
} from "../shared/model";
import { cleanAccounts } from "../server/account-cleanup";
import { writeCleanupReport } from "./cleanup-report";

const [command, suppliedRun] = process.argv.slice(2);
const base = resolve(DATA, "cleanup");
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

try {
  if (command === "prepare") {
    await database().verifyConnectivity();
    const run = resolve(base, new Date().toISOString().replaceAll(":", "-"));
    await mkdir(run, { recursive: true, mode: 0o700 });
    await chmod(run, 0o700);
    const files: Record<string, string> = {};
    for (const name of [
      "snapshot.json",
      "accounts.json",
      "migration.json",
      "history-state.json",
    ]) {
      const raw = await readFile(resolve(DATA, name), "utf8");
      await writeFile(resolve(run, `before-${name}`), raw, { mode: 0o600 });
      files[`before-${name}`] = hash(raw);
    }
    const records = await database().executeQuery(
      "MATCH (e:ReviewEvent)-[:UPDATED]->(a:Annotation) WHERE e.network=$network RETURN properties(e) AS event,a.id AS curatorId ORDER BY e.id",
      { network: NETWORK },
    );
    for (const [name, data] of Object.entries({
      "database-snapshot": await readGraphSnapshot(),
      annotations: await getAnnotations(),
      audit: records.records.map((r) => r.toObject()),
    })) {
      const raw = JSON.stringify(data);
      await writeFile(resolve(run, `before-${name}.json`), raw, {
        mode: 0o600,
      });
      files[`before-${name}.json`] = hash(raw);
    }
    await writeJson(resolve(run, "manifest.json"), {
      version: 1,
      createdAt: new Date().toISOString(),
      network: NETWORK,
      status: "backed-up",
      files,
    });
    await writeJson(resolve(base, "latest.json"), { run });
    console.log(
      JSON.stringify({ backup: run, files: Object.keys(files).length }),
    );
  } else if (command === "refresh") {
    const run =
      suppliedRun ??
      (
        await readJson<{ run: string }>(resolve(base, "latest.json"), {
          run: "",
        })
      ).run;
    if (!run || !run.startsWith(base + "/"))
      throw new Error("A prepared backup is required.");
    const page = "pageInfo { endCursor hasNextPage }";
    const identity = await paginate<AccountRecord>(
      `query CleanupAccounts($after: Cursor) { spacesConnection(first:100,after:$after,condition:{type:PERSONAL},orderBy:PRIMARY_KEY_ASC) { ${page} nodes {id address page {id name description typeIds} topic {id name description typeIds}} } }`,
      "spacesConnection",
      {},
      50,
    );
    if (!identity.complete)
      throw new Error(
        "Personal-space traversal was incomplete; no live data changed.",
      );
    await writeJson(resolve(run, "source-accounts.json"), identity.nodes);
    console.log(JSON.stringify({ personalAccounts: identity.nodes.length }));
    const profiles = await paginate<any>(
      `query CleanupProfiles($after:Cursor) {entitiesConnection(first:100,after:$after,filter:{and:[{relations:{some:{typeId:{is:"8f151ba4de204e3c9cb499ddf96f48f1"},toEntityId:{is:"7ed45f2bc48b419e8e4664d5ff680b0d"}}}},{relations:{some:{typeId:{is:"8f151ba4de204e3c9cb499ddf96f48f1"},toEntityId:{is:"362c1dbddc6444bba3c4652f38a642d7"}}}}]}) {${page} nodes {id name description spacesByTopicId {id type}}}}`,
      "entitiesConnection",
      {},
      50,
    );
    if (!profiles.complete)
      throw new Error(
        "Profile traversal was incomplete; no live data changed.",
      );
    await writeJson(resolve(run, "source-profiles.json"), profiles.nodes);
    const memberships = [];
    for (const role of ["member", "editor"] as const) {
      const field =
        role === "member" ? "membersConnection" : "editorsConnection";
      const r = await paginate<{ spaceId: string; memberSpaceId: string }>(
        `query CleanupRoles($after:Cursor,$ids:[UUID!]!) {${field}(first:100,after:$after,filter:{spaceId:{in:$ids}},orderBy:PRIMARY_KEY_ASC) {${page} nodes {spaceId memberSpaceId}}}`,
        field,
        { ids: SPACE_IDS },
        50,
      );
      if (!r.complete)
        throw new Error(
          "Roster traversal was incomplete; no live data changed.",
        );
      memberships.push(
        ...r.nodes.map((m) => ({
          accountId: m.memberSpaceId,
          spaceId: m.spaceId,
          role,
        })),
      );
    }
    await writeJson(resolve(run, "source-memberships.json"), memberships);
    await writeJson(resolve(run, "source-check.json"), {
      checkedAt: new Date().toISOString(),
      complete: true,
      accounts: identity.nodes.length,
      profiles: profiles.nodes.length,
      memberships: memberships.length,
    });
    console.log(
      JSON.stringify({
        profiles: profiles.nodes.length,
        memberships: memberships.length,
        run,
      }),
    );
  } else if (command === "actors") {
    const { run } = await readJson<{ run: string }>(
      resolve(base, "latest.json"),
      { run: "" },
    );
    const snapshot = await readJson<any>(
      resolve(run, "before-snapshot.json"),
      null,
    );
    const accounts = await readJson<AccountRecord[]>(
      resolve(run, "source-accounts.json"),
      [],
    );
    const existing = new Set(accounts.map((a) => a.id));
    const wanted = [
      ...new Set<string>(snapshot.curators.flatMap((c: any) => c.accountIds)),
    ].filter((id) => !existing.has(id));
    const rows = [];
    for (let i = 0; i < wanted.length; i += 100) {
      const r = await graphql<any>(
        `
          query CleanupActors($ids: [UUID!]!) {
            spacesConnection(first: 100, filter: { id: { in: $ids } }) {
              nodes {
                id
                type
                address
                page {
                  id
                  name
                  description
                  typeIds
                }
                topic {
                  id
                  name
                  description
                  typeIds
                }
              }
            }
          }
        `,
        { ids: wanted.slice(i, i + 100) },
      );
      rows.push(...r.spacesConnection.nodes);
    }
    await writeJson(resolve(run, "source-other-accounts.json"), rows);
    console.log(
      JSON.stringify({
        checked: wanted.length,
        found: rows.length,
        types: rows.reduce(
          (m: any, x: any) => ((m[x.type] = (m[x.type] ?? 0) + 1), m),
          {},
        ),
      }),
    );
  } else if (command === "verify") {
    const run =
      suppliedRun ??
      (
        await readJson<{ run: string }>(resolve(base, "latest.json"), {
          run: "",
        })
      ).run;
    const manifest = await readJson<any>(resolve(run, "manifest.json"), null);
    assert.equal(manifest.status, "applied");
    for (const [name, expected] of Object.entries(manifest.files))
      assert.equal(
        hash(await readFile(resolve(run, name), "utf8")),
        expected,
        `Backup checksum: ${name}`,
      );
    const before = await readJson<Snapshot>(
      resolve(run, "before-snapshot.json"),
      null!,
    );
    const after = await readJson<Snapshot>(
      resolve(DATA, "snapshot.json"),
      null!,
    );
    assert.equal(hash(JSON.stringify(after)), manifest.appliedSnapshotHash);
    assert.deepEqual(await readGraphSnapshot(), after, "Database/cache parity");
    assert.deepEqual(
      after.activities,
      before.activities,
      "Activity history preserved",
    );
    assert.deepEqual(after.proposals, before.proposals, "Proposals preserved");
    assert.deepEqual(
      after.spaces,
      before.spaces,
      "Space definitions preserved",
    );
    assert.equal(
      after.fetchedAt,
      before.fetchedAt,
      "Activity freshness not overstated",
    );
    assert(
      before.curators.every((c) =>
        after.curators.some((next) => next.id === c.id),
      ),
      "All original record IDs retained",
    );
    const accounts = after.curators.flatMap((c) => c.accountIds);
    assert.equal(
      accounts.length,
      new Set(accounts).size,
      "Account links uniquely owned",
    );
    assert(
      before.curators
        .flatMap((c) => c.accountIds)
        .every((id) => accounts.includes(id)),
      "All original account IDs retained",
    );
    assert(
      after.curators
        .filter((c) => c.duplicateOf)
        .every(
          (c) =>
            !c.accountIds.length &&
            after.curators.some(
              (next) => next.id === c.duplicateOf && !next.duplicateOf,
            ),
        ),
      "Aliases point directly to canonical profiles",
    );
    const originalAnnotations = await readJson<Annotation[]>(
      resolve(run, "before-annotations.json"),
      [],
    );
    const annotations = await getAnnotations();
    assert.deepEqual(
      annotations.sort((a, b) => a.curatorId.localeCompare(b.curatorId)),
      originalAnnotations.sort((a, b) =>
        a.curatorId.localeCompare(b.curatorId),
      ),
      "Reviewer assessments unchanged",
    );
    const audit = await database().executeQuery(
      "MATCH (e:ReviewEvent)-[:UPDATED]->(a:Annotation) WHERE e.network=$network RETURN properties(e) AS event,a.id AS curatorId ORDER BY e.id",
      { network: NETWORK },
    );
    assert.deepEqual(
      audit.records.map((r) => r.toObject()),
      await readJson(resolve(run, "before-audit.json"), []),
      "Review audit unchanged",
    );
    const { links } = await readJson<{ links: IdentityLink[] }>(
      resolve(run, "before-migration.json"),
      { links: [] },
    );
    const personal = await readJson<AccountRecord[]>(
      resolve(run, "source-accounts.json"),
      [],
    );
    const other = await readJson<(AccountRecord & { type: string })[]>(
      resolve(run, "source-other-accounts.json"),
      [],
    );
    assert.deepEqual(
      cleanAccounts(after, personal, annotations, links, other).snapshot,
      after,
      "Cleanup is idempotent",
    );
    const result = {
      verifiedAt: new Date().toISOString(),
      originalRecordsRetained: before.curators.length,
      records: after.curators.length,
      accountIds: accounts.length,
      activitiesPreserved: before.activities.length,
      proposalsPreserved: before.proposals.length,
      assessmentsUnchanged: annotations.length,
      backupChecksums: true,
      databaseCacheParity: true,
      idempotent: true,
    };
    await writeJson(resolve(run, "verification.json"), result);
    console.log(JSON.stringify(result, null, 2));
  } else if (
    command === "plan" ||
    command === "apply" ||
    command === "restore"
  ) {
    const run =
      suppliedRun ??
      (
        await readJson<{ run: string }>(resolve(base, "latest.json"), {
          run: "",
        })
      ).run;
    if (!run || !run.startsWith(base + "/"))
      throw new Error("A prepared backup is required.");
    const manifest = await readJson<any>(resolve(run, "manifest.json"), null);
    for (const [name, expected] of Object.entries(manifest.files)) {
      if (hash(await readFile(resolve(run, name), "utf8")) !== expected)
        throw new Error(`Backup checksum mismatch: ${name}`);
    }
    const before = await readJson<Snapshot>(
      resolve(run, "before-snapshot.json"),
      null!,
    );
    const annotations = await readJson<Annotation[]>(
      resolve(run, "before-annotations.json"),
      [],
    );
    if (command === "restore") {
      const lock = await open(resolve(DATA, "sync.lock"), "wx");
      try {
        await lock.writeFile(
          JSON.stringify({
            pid: process.pid,
            operation: "restore-cleanup",
            run,
          }),
        );
        const live = await readGraphSnapshot();
        if (
          hash(JSON.stringify(live)) !== manifest.appliedSnapshotHash ||
          hash(await readFile(resolve(DATA, "snapshot.json"), "utf8")) !==
            manifest.appliedSnapshotHash
        )
          throw new Error(
            "Data changed since cleanup; refusing a blind restore.",
          );
        if (
          JSON.stringify(
            (await getAnnotations()).sort((a, b) =>
              a.curatorId.localeCompare(b.curatorId),
            ),
          ) !==
          JSON.stringify(
            [...annotations].sort((a, b) =>
              a.curatorId.localeCompare(b.curatorId),
            ),
          )
        )
          throw new Error(
            "Reviews changed since cleanup; reconcile before restoring identities.",
          );
        const accounts = await readJson<AccountRecord[]>(
          resolve(run, "before-accounts.json"),
          [],
        );
        await persistSnapshot(
          await readJson<Snapshot>(
            resolve(run, "before-database-snapshot.json"),
            before,
          ),
          accounts,
        );
        for (const name of [
          "snapshot.json",
          "accounts.json",
          "history-state.json",
          "migration.json",
        ])
          await writeFile(
            resolve(DATA, name),
            await readFile(resolve(run, `before-${name}`)),
          );
        await writeJson(resolve(DATA, "cleanup-policy.json"), {
          enabled: false,
        });
        await writeJson(resolve(run, "manifest.json"), {
          ...manifest,
          status: "restored",
          restoredAt: new Date().toISOString(),
        });
        console.log(JSON.stringify({ restored: run }));
      } finally {
        await lock.close();
        await unlink(resolve(DATA, "sync.lock"));
      }
    } else {
      const source = await readJson<{ complete: boolean; checkedAt: string }>(
        resolve(run, "source-check.json"),
        null!,
      );
      if (!source?.complete)
        throw new Error("A complete source check is required.");
      const accounts = await readJson<AccountRecord[]>(
        resolve(run, "source-accounts.json"),
        [],
      );
      const other = await readJson<(AccountRecord & { type: string })[]>(
        resolve(run, "source-other-accounts.json"),
        [],
      );
      const { links } = await readJson<{ links: IdentityLink[] }>(
        resolve(run, "before-migration.json"),
        { links: [] },
      );
      const input = structuredClone(before);
      input.memberships = await readJson<Membership[]>(
        resolve(run, "source-memberships.json"),
        [],
      );
      input.coverage = input.coverage.filter(
        (c) =>
          ![
            "Identity",
            "member roles",
            "editor roles",
            "Directory cleanup",
          ].includes(c.source),
      );
      input.coverage.push({
        source: "Identity",
        state: "partial",
        detail: `Existing records checked against ${accounts.length} current personal accounts on ${source.checkedAt}. Unresolved links remain explicit.`,
      });
      for (const role of ["member", "editor"] as const)
        input.coverage.push({
          source: `${role} roles`,
          state: "complete",
          detail: `${input.memberships.filter((m) => m.role === role).length} source relationships checked on ${source.checkedAt}.`,
        });
      const result = cleanAccounts(input, accounts, annotations, links, other);
      result.snapshot.coverage.push({
        source: "Directory cleanup",
        state: "partial",
        detail: `${result.counts.listed} records in the working directory; ${result.counts.review} awaiting review; ${result.counts.archived} archived records retained. Source identity/roster check: ${source.checkedAt}. Contribution history remains dated ${before.fetchedAt}. Inclusion is not human-identity verification.`,
      });
      await writeJson(resolve(run, "after-snapshot.json"), result.snapshot);
      await writeJson(resolve(run, "decisions.json"), result.decisions);
      const csv = [
        [
          "Record ID",
          "Name",
          "Directory",
          "Reasons",
          "Previous identity",
          "Current identity",
          "Canonical record",
          "Accounts",
          "Added record",
          "Changed",
        ],
        ...result.decisions.map((d) => [
          d.curatorId,
          d.name,
          d.state,
          d.reasons.join("; "),
          d.before?.identity ?? "",
          d.after.identity,
          d.after.duplicateOf ?? "",
          d.after.accountIds.join("; "),
          !d.before,
          d.changed,
        ]),
      ]
        .map((r) => r.map(csvCell).join(","))
        .join("\r\n");
      await writeFile(resolve(run, "review.csv"), "\uFEFF" + csv, {
        mode: 0o600,
      });
      await writeJson(resolve(run, "summary.json"), result.counts);
      if (command === "apply") {
        const lock = await open(resolve(DATA, "sync.lock"), "wx");
        try {
          await lock.writeFile(
            JSON.stringify({
              pid: process.pid,
              operation: "account-cleanup",
              run,
            }),
          );
          if (
            hash(await readFile(resolve(DATA, "snapshot.json"), "utf8")) !==
              manifest.files["before-snapshot.json"] ||
            hash(JSON.stringify(await readGraphSnapshot())) !==
              manifest.files["before-database-snapshot.json"]
          )
            throw new Error(
              "Snapshot changed since backup. Prepare another run before applying.",
            );
          const current = await getAnnotations();
          if (
            JSON.stringify(
              current.sort((a, b) => a.curatorId.localeCompare(b.curatorId)),
            ) !==
            JSON.stringify(
              [...annotations].sort((a, b) =>
                a.curatorId.localeCompare(b.curatorId),
              ),
            )
          )
            throw new Error(
              "Reviews changed since backup; regenerate the cleanup plan.",
            );
          await persistSnapshot(result.snapshot, accounts);
          await writeJson(resolve(DATA, "snapshot.json"), result.snapshot);
          await writeJson(resolve(DATA, "accounts.json"), accounts);
          await writeJson(resolve(DATA, "cleanup-policy.json"), {
            enabled: true,
            version: 1,
            run,
            sourceCheckedAt: source.checkedAt,
            otherActors: other,
          });
          const unchanged =
            JSON.stringify(
              (await getAnnotations()).sort((a, b) =>
                a.curatorId.localeCompare(b.curatorId),
              ),
            ) ===
            JSON.stringify(
              [...annotations].sort((a, b) =>
                a.curatorId.localeCompare(b.curatorId),
              ),
            );
          if (!unchanged)
            throw new Error(
              "Review records changed during cleanup; inspect audit before proceeding.",
            );
          await writeJson(resolve(run, "manifest.json"), {
            ...manifest,
            status: "applied",
            appliedAt: new Date().toISOString(),
            appliedSnapshotHash: hash(JSON.stringify(result.snapshot)),
            annotationsUnchanged: unchanged,
          });
        } finally {
          await lock.close();
          await unlink(resolve(DATA, "sync.lock"));
        }
      }
      await writeCleanupReport(
        run,
        result.decisions,
        result.counts,
        source.checkedAt,
        before.fetchedAt,
        command === "apply",
      );
      console.log(JSON.stringify({ command, run, ...result.counts }, null, 2));
    }
  } else {
    throw new Error("Use prepare, refresh, actors, plan, apply or restore.");
  }
} finally {
  await closeDatabase();
}
