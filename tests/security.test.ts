import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Wallet } from "ethers";
import { SiweMessage } from "siwe";
import { blankAnnotation } from "../shared/model";
import { DATA } from "../server/files";
import {
  closeDatabase,
  database,
  dbReady,
  deleteSession,
  getAnnotations,
  getAudit,
  initDatabase,
  RevisionConflict,
  saveAnnotation,
} from "../server/database";

process.env.ATLAS_TEST = "1";
const { app } = await import("../server/index");
test("API access controls and Neo4j review concurrency", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;
  const origin = "http://localhost:5174";
  const request = (path: string, options: RequestInit = {}) =>
    fetch(base + path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...options.headers,
      },
    });
  const cookieFrom = (r: Response, name: string) =>
    (
      r.headers.getSetCookie().find((c) => c.startsWith(`${name}=`)) ?? ""
    ).split(";")[0];
  let sessionToken: string | null = null;
  const testId = `atlas-integration-test:${randomUUID()}`;
  try {
    await t.test(
      "visitors cannot read or write classifications, audit history, or reports",
      async () => {
        for (const path of [
          "/api/reviews",
          "/api/reviews/anything/audit",
          "/api/reports/classifications",
          "/api/reports/classifications?format=json",
        ])
          assert.equal((await request(path)).status, 403, path);
        assert.equal(
          (
            await request("/api/reviews/anything", {
              method: "PUT",
              body: JSON.stringify({ role: "editor" }),
            })
          ).status,
          403,
        );
      },
    );
    await t.test("cross-origin sign-in attempts are rejected", async () => {
      assert.equal(
        (
          await request("/api/auth/challenge", {
            method: "POST",
            headers: { Origin: "https://untrusted.example" },
            body: "{}",
          })
        ).status,
        403,
      );
    });
    await t.test(
      "public world payload excludes private annotations or explicitly reports an uninitialized workspace",
      async () => {
        const r = await request("/api/world");
        const body = await r.json();
        if (r.status === 503) {
          // A clean source checkout deliberately contains no private runtime data.
          assert.deepEqual(body, {
            error: "Atlas is preparing its first source snapshot.",
          });
          t.diagnostic(
            "No source snapshot is installed; verified the public empty-workspace response.",
          );
          return;
        }
        assert.equal(r.status, 200);
        assert.equal("annotations" in body, false);
        for (const c of body.curators)
          for (const key of [
            "status",
            "tier",
            "notes",
            "riskState",
            "rating",
            "provenance",
          ])
            assert.equal(key in c, false);
      },
    );
    await t.test(
      "the world payload is compressed and an unchanged snapshot answers 304",
      async () => {
        const first = await request("/api/world", {
          headers: { "Accept-Encoding": "gzip" },
        });
        if (first.status === 503) return;
        const tag = first.headers.get("ETag");
        assert.ok(tag, "the snapshot carries a validator");
        assert.equal(first.headers.get("Content-Encoding"), "gzip");
        const body = await first.json();
        const again = await request("/api/world", {
          headers: { "If-None-Match": tag! },
        });
        assert.equal(again.status, 304);
        assert.equal((await again.arrayBuffer()).byteLength, 0);
        const plain = await request("/api/world", {
          headers: { "Accept-Encoding": "identity" },
        });
        assert.equal(plain.headers.get("Content-Encoding"), null);
        assert.equal(plain.headers.get("ETag"), tag);
        assert.deepEqual(await plain.json(), body);
      },
    );
    if (!(await dbReady())) {
      await t.test(
        "live Neo4j login, backup round-trip, concurrency and durable evidence",
        { skip: "Neo4j unavailable" },
        async () => {},
      );
      return;
    }
    await initDatabase();
    const wallet = Wallet.createRandom();
    process.env.ATLAS_EDITOR_WALLETS = wallet.address.toLowerCase();
    await t.test(
      "a signed, nonce-bound editor login succeeds once; replay fails",
      async (t) => {
        const r = await request("/api/auth/challenge", {
          method: "POST",
          body: "{}",
        });
        const cookie = cookieFrom(r, "atlas_challenge");
        const c = await r.json();
        const message = new SiweMessage({
          domain: c.domain,
          address: wallet.address,
          statement: "Atlas integration test",
          uri: c.uri,
          version: "1",
          chainId: 1,
          nonce: c.nonce,
          issuedAt: new Date().toISOString(),
          expirationTime: c.expiresAt,
        }).prepareMessage();
        const body = JSON.stringify({
          message,
          signature: await wallet.signMessage(message),
          mode: "editor",
        });
        const verified = await request("/api/auth/verify", {
          method: "POST",
          headers: { Cookie: cookie },
          body,
        });
        assert.equal(verified.status, 200);
        assert.equal((await verified.json()).role, "editor");
        const sessionCookie = cookieFrom(verified, "atlas_session");
        sessionToken = sessionCookie.split("=")[1];
        assert.equal(
          (
            await request("/api/reviews", {
              headers: { Cookie: sessionCookie },
            })
          ).status,
          200,
        );
        await t.test(
          "classification backup round-trip and duplicate rejection",
          {
            skip: existsSync(resolve(DATA, "snapshot.json"))
              ? false
              : "Requires an installed source snapshot; see data/README.md",
          },
          async () => {
            const exported = await request(
              "/api/reports/classifications?format=json",
              { headers: { Cookie: sessionCookie } },
            );
            assert.equal(exported.status, 200);
            const report = await exported.json();
            assert.equal(report.version, 2);
            const preview = await request("/api/reviews/import", {
              method: "POST",
              headers: { Cookie: sessionCookie },
              body: JSON.stringify({ ...report, dryRun: true }),
            });
            assert.equal(preview.status, 200);
            const summary = await preview.json();
            assert.equal(summary.ready, 0);
            assert.equal(summary.unchanged, report.annotations.length);
            const duplicate = report.annotations[0] ?? blankAnnotation(testId);
            const invalidImport = await request("/api/reviews/import", {
              method: "POST",
              headers: { Cookie: sessionCookie },
              body: JSON.stringify({
                ...report,
                annotations: [duplicate, duplicate],
                dryRun: false,
              }),
            });
            assert.equal(
              invalidImport.status,
              400,
              "Duplicate import IDs are rejected before writes",
            );
          },
        );
        assert.equal(
          (
            await request("/api/auth/verify", {
              method: "POST",
              headers: { Cookie: cookie },
              body,
            })
          ).status,
          401,
        );
        process.env.ATLAS_EDITOR_WALLETS = "";
        assert.equal(
          (
            await request("/api/reviews", {
              headers: { Cookie: sessionCookie },
            })
          ).status,
          403,
          "Removing editor access takes effect on existing sessions",
        );
      },
    );
    await t.test(
      "concurrent edits detect revision conflicts and retain a complete audit event",
      async () => {
        const a = {
          ...blankAnnotation(testId),
          notes: "Integration test record",
          status: "active" as const,
          tier: "gold" as const,
          review: {
            state: "completed" as const,
            nextCitationNumber: 2,
            windowDays: 30,
            scope: "all",
            snapshotAt: "2026-09-08T12:00:00.000Z",
            citations: [
              {
                number: 1,
                capturedAt: "2026-09-08T12:00:00.000Z",
                snapshotAt: "2026-09-08T12:00:00.000Z",
                event: {
                  id: "test-event",
                  sourceId: "test-source",
                  title: "Isolated test source",
                  accountId: "test-account",
                  spaceId: null,
                  kind: "edit" as const,
                  attribution: "source" as const,
                  occurredAt: "2026-09-08T12:00:00.000Z",
                },
              },
            ],
          },
        };
        const r = await Promise.allSettled([
          saveAnnotation(a, "test-editor-a", 0),
          saveAnnotation({ ...a, notes: "Other update" }, "test-editor-b", 0),
        ]);
        assert.equal(r.filter((r) => r.status === "fulfilled").length, 1);
        const failed = r.find(
          (r) => r.status === "rejected",
        ) as PromiseRejectedResult;
        assert.ok(failed.reason instanceof RevisionConflict);
        const saved = (await getAnnotations()).find(
          (a) => a.curatorId === testId,
        )!;
        assert.equal(saved.revision, 1);
        assert.equal(saved.tier, "gold");
        assert.deepEqual(saved.review, a.review);
        const audit = await getAudit(testId);
        assert.equal(audit.length, 1);
        assert.equal(JSON.parse(audit[0].next).tier, "gold");
        assert.deepEqual(JSON.parse(audit[0].next).review, a.review);
      },
    );
  } finally {
    delete process.env.ATLAS_EDITOR_WALLETS;
    if (sessionToken) await deleteSession(sessionToken);
    if (await dbReady())
      await database().executeQuery(
        "MATCH (a:Annotation {id:$id}) OPTIONAL MATCH (e:ReviewEvent)-[:UPDATED]->(a) DETACH DELETE e,a",
        { id: testId },
      );
    await closeDatabase();
    await new Promise<void>((r) => server.close(() => r()));
  }
});
