import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import type { Snapshot } from "../shared/model";
import { blankAnnotation } from "../shared/model";
import { emptyReview } from "../shared/trace";

test(
  "review API persists workflow, roles, normalized tiers, revision conflicts and private exports",
  {
    skip:
      process.env.ATLAS_TEST_DB_ISOLATED !== "1"
        ? "Requires an explicitly isolated Neo4j database"
        : false,
  },
  async () => {
    assert.match(
      process.env.NEO4J_URI ?? "",
      /^bolt:\/\/(127\.0\.0\.1|localhost):/,
    );
    const root = await mkdtemp(join(tmpdir(), "atlas-review-workflow-"));
    process.env.ATLAS_STORAGE_ROOT = root;
    process.env.ATLAS_TEST = "1";
    const wallet = "0x1111111111111111111111111111111111111111";
    process.env.ATLAS_EDITOR_WALLETS = wallet;
    const id = `workflow-test:${randomUUID()}`,
      token = randomBytes(32).toString("hex");
    const source: Snapshot = {
      version: 2,
      network: "TESTNET",
      fetchedAt: new Date().toISOString(),
      curators: [
        {
          id,
          accountIds: [id],
          name: "Test record",
          legacyIds: [],
          description: "",
          avatar: "",
          skills: [],
          identity: "resolved",
        },
      ],
      spaces: [],
      memberships: [],
      activities: [],
      proposals: [],
      coverage: [],
      syncErrors: [],
    };
    await mkdir(join(root, "data/runtime"), { recursive: true });
    await writeFile(
      join(root, "data/runtime/snapshot.json"),
      JSON.stringify(source),
    );
    const db = await import("../server/database");
    const { app } = await import("../server/index");
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const request = (path: string, init: RequestInit = {}) =>
      fetch(base + path, {
        ...init,
        headers: {
          Origin: "http://localhost:5174",
          "Content-Type": "application/json",
          Cookie: `atlas_session=${token}`,
          ...init.headers,
        },
      });
    try {
      await db.initDatabase();
      await db.createSession(token, {
        role: "editor",
        userId: wallet,
        authProvider: "wallet",
      });
      const annotation = blankAnnotation(id);
      const fields = {
        status: "new",
        tier: "copper",
        rating: 4,
        internalRole: "s1-curator",
        notes: "Review ownership check",
        riskState: "none",
        accountType: "unknown",
        revision: 0,
        review: {
          ...emptyReview(),
          state: "follow-up",
          windowDays: 180,
          workflow: {
            owner: "Research team",
            priority: "urgent",
            dueAt: "2026-10-01T23:59:59.000Z",
            reason: "Check recent contributions",
          },
        },
      };
      const first = await request(`/api/reviews/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(fields),
      });
      assert.equal(first.status, 200, await first.clone().text());
      const saved = await first.json();
      assert.equal(saved.tier, "gold");
      assert.equal(saved.status, annotation.status);
      assert.equal(saved.internalRole, "s1-curator");
      assert.deepEqual(saved.review.workflow, fields.review.workflow);
      assert.equal(saved.review.windowDays, 180);
      assert.equal(saved.revision, 1);
      const stale = await request(`/api/reviews/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(fields),
      });
      assert.equal(stale.status, 409);
      const updated = await request(`/api/reviews/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify({
          ...fields,
          revision: 1,
          rating: 5,
          internalRole: "debater",
        }),
      });
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).tier, "platinum");
      const roundtrip = (await (await request("/api/reviews")).json()).find(
        (r: { curatorId: string }) => r.curatorId === id,
      );
      assert.deepEqual(roundtrip.review.workflow, fields.review.workflow);
      assert.equal(roundtrip.internalRole, "debater");
      const audit = await db.getAudit(id);
      assert.equal(audit.length, 2);
      assert.deepEqual(
        JSON.parse(audit[0].next).review.workflow,
        fields.review.workflow,
      );
      const report = await (
        await request("/api/reports/classifications?format=json")
      ).json();
      assert.deepEqual(
        report.annotations.find(
          (r: { curatorId: string }) => r.curatorId === id,
        ).review.workflow,
        fields.review.workflow,
      );
      const publicResponse = await request("/api/world", {
        headers: { Cookie: "" },
      });
      assert.equal(
        JSON.stringify(await publicResponse.json()).includes("Research team"),
        false,
      );
      assert.equal(
        (await request("/api/reviews", { headers: { Cookie: "" } })).status,
        403,
      );
    } finally {
      await db.deleteSession(token);
      await db
        .database()
        .executeQuery(
          "MATCH (a:Annotation {id:$id}) OPTIONAL MATCH (e:ReviewEvent)-[:UPDATED]->(a) DETACH DELETE e,a",
          { id },
        );
      await db.closeDatabase();
      await new Promise<void>((r) => server.close(() => r()));
      await rm(root, { recursive: true, force: true });
    }
  },
);
