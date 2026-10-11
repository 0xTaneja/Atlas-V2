import { readProposalContent, ProposalContentError } from "./proposal-content";
import { readCuratorGeo, CuratorGeoError } from "./curator-geo";
import express, { type ErrorRequestHandler } from "express";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { z } from "zod";
import { DATA, ROOT, AVATARS, AVATAR_THUMBNAILS, readJson } from "./files";
import {
  dbReady,
  closeDatabase,
  hasGraphSnapshot,
  getAnnotations,
  getAudit,
  RevisionConflict,
  saveAnnotation,
} from "./database";
import {
  challenge,
  logout,
  requireEditor,
  requireOrigin,
  sessionFor,
  verifyLogin,
} from "./auth";
import {
  reviewSchema,
  traceReviewSchema,
  resolveReviewEvidence,
} from "../shared/review-schema";
import { csvCell, tierForRating, type Snapshot } from "../shared/model";
import { authConfig, createPrivyLogin } from "./privy";
import { isVisitPage, VisitLog } from "./visits";
import { plainWorld, publicWorld } from "./world";

export const app = express();
app.disable("x-powered-by");
// Railway terminates TLS ahead of the service; the first forwarded address is the reader's.
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
export const visits = new VisitLog();
// Evidence-bearing workspace backups can exceed the per-review request limit.
app.use(
  "/api/reviews/import",
  requireOrigin,
  requireEditor,
  express.json({ limit: "32mb" }),
);
app.use(express.json({ limit: "2mb" }));
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});
app.get("/api/health", async (_req, res) =>
  res.json({ database: (await dbReady()) ? "ready" : "unavailable" }),
);
app.get("/api/ready", async (_req, res) => {
  const source = existsSync(resolve(DATA, "snapshot.json"));
  const database = await hasGraphSnapshot().catch(() => false);
  const setup = process.env.ATLAS_SETUP_MODE === "true";
  const ready = source && database && !setup;
  res.status(ready ? 200 : 503).json({ ready, source, database, setup });
});
// Provisioning can serve its health endpoint while private data is restored.
app.use("/api", (_req, res, next) => {
  if (process.env.ATLAS_SETUP_MODE === "true") {
    res
      .status(503)
      .json({ error: "Atlas is being prepared. Please try again shortly." });
    return;
  }
  next();
});
app.get("/api/world", async (req, res) => {
  const world = await publicWorld();
  if (!world) {
    res
      .status(503)
      .json({ error: "Atlas is preparing its first source snapshot." });
    return;
  }
  // The workspace polls every minute; an unchanged snapshot answers 304 with no body.
  res.setHeader("ETag", world.etag);
  res.setHeader("Vary", "Accept-Encoding");
  // Compared directly: fetch adds Cache-Control: no-cache to any request that
  // carries If-None-Match, which Express's req.fresh treats as a forced reload.
  const tags = req.get("If-None-Match")?.split(",") ?? [];
  if (tags.some((t) => t.trim().replace(/^W\//, "") === world.etag)) {
    res.status(304).end();
    return;
  }
  res.type("json");
  const encoding = req.acceptsEncodings("br", "gzip");
  if (encoding === "br" || encoding === "gzip") {
    res.setHeader("Content-Encoding", encoding);
    res.send(encoding === "br" ? world.br : world.gzip);
  } else res.send(await plainWorld(world));
});
app.get("/api/proposals/:id/content", async (req, res) => {
  try {
    res.json(
      await readProposalContent({
        id: req.params.id,
        spaceId: req.query.spaceId,
        ...(req.query.cursor === undefined ? {} : { cursor: req.query.cursor }),
      }),
    );
  } catch (e) {
    res
      .status(e instanceof ProposalContentError ? e.status : 502)
      .json({
        error:
          e instanceof ProposalContentError
            ? e.message
            : "Could not load the proposed data.",
      });
  }
});
app.get("/api/curators/:id/geo", async (req, res) => {
  try {
    res.json(await readCuratorGeo(req.params.id));
  } catch (e) {
    res.status(e instanceof CuratorGeoError ? e.status : 502).json({
      error:
        e instanceof CuratorGeoError
          ? e.message
          : "Could not read this profile from Geo.",
    });
  }
});
app.get("/api/session", async (req, res) => {
  try {
    res.json(await sessionFor(req));
  } catch {
    res.json({ role: "visitor", unavailable: true });
  }
});
// Page-view counts. The browser sends only the page name; the server keeps a
// salted daily hash for the visitor count and never the address itself.
app.post("/api/visits", requireOrigin, async (req, res) => {
  const page = req.body?.page;
  if (!isVisitPage(page)) {
    res.status(400).json({ error: "Unknown page." });
    return;
  }
  await visits
    .record({
      page,
      address: req.ip ?? "",
      agent: String(req.headers["user-agent"] ?? "").slice(0, 300),
    })
    .catch(() => {});
  res.status(204).end();
});
app.get("/api/visits", requireEditor, async (req, res) => {
  const days = Number(req.query.days ?? 30);
  res.json(await visits.report(Number.isFinite(days) ? days : 30));
});
app.post("/api/auth/challenge", requireOrigin, challenge);
app.get("/api/auth/config", (_req, res) => res.json(authConfig()));
app.post("/api/auth/privy", requireOrigin, createPrivyLogin());
app.post("/api/auth/verify", requireOrigin, verifyLogin);
app.post("/api/auth/logout", requireOrigin, logout);
app.get("/api/reviews", requireEditor, async (_req, res) =>
  res.json(await getAnnotations()),
);
app.get("/api/reviews/:id/audit", requireEditor, async (req, res) =>
  res.json(await getAudit(String(req.params.id))),
);
app.put("/api/reviews/:id", requireOrigin, requireEditor, async (req, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: parsed.error.issues.map((i) => i.message).join(" ") });
    return;
  }
  const id = String(req.params.id);
  const snapshot = await readJson<Snapshot | null>(
    resolve(DATA, "snapshot.json"),
    null,
  );
  if (!snapshot?.curators.some((c) => c.id === id)) {
    res.status(404).json({ error: "Curator not found." });
    return;
  }
  const { blankAnnotation } = await import("../shared/model");
  const previous =
    (await getAnnotations()).find((a) => a.curatorId === id) ??
    blankAnnotation(id);
  const { resolveConflicts, ...fields } = parsed.data;
  if (previous.revision !== fields.revision) {
    res.status(409).json({
      error: "Another editor changed this record. Reload before saving.",
    });
    return;
  }
  try {
    if (
      fields.review?.state === "completed" &&
      previous.conflicts.length &&
      !resolveConflicts
    ) {
      res.status(400).json({
        error:
          "Resolve the preserved migration questions before completing this review.",
      });
      return;
    }
    if (fields.review) {
      try {
        fields.review = traceReviewSchema.parse(
          resolveReviewEvidence(
            fields.review,
            previous,
            snapshot.curators.find((c) => c.id === id)!,
            snapshot,
          ),
        );
      } catch (e) {
        res.status(400).json({ error: (e as Error).message });
        return;
      }
    }
    res.json(
      await saveAnnotation(
        {
          ...previous,
          ...fields,
          tier: tierForRating(fields.rating),
          curatorId: id,
          conflicts: resolveConflicts ? [] : previous.conflicts,
        },
        res.locals.session.userId,
        parsed.data.revision,
      ),
    );
  } catch (e) {
    if (e instanceof RevisionConflict) {
      res.status(409).json({ error: e.message });
      return;
    }
    throw e;
  }
});
app.post(
  "/api/reviews/import",
  requireOrigin,
  requireEditor,
  async (req, res) => {
    const envelope = z
      .object({
        version: z.literal(2),
        network: z.string(),
        annotations: z.array(z.unknown()).max(2000),
        dryRun: z.boolean().default(true),
        exportedAt: z.string().optional(),
      })
      .strict()
      .safeParse(req.body);
    if (!envelope.success) {
      res.status(400).json({
        error: "Use an Atlas V2 JSON export, containing at most 2,000 records.",
      });
      return;
    }
    const snapshot = await readJson<Snapshot | null>(
      resolve(DATA, "snapshot.json"),
      null,
    );
    if (!snapshot || envelope.data.network !== snapshot.network) {
      res
        .status(400)
        .json({ error: "The import belongs to a different source network." });
      return;
    }
    const existing = new Map(
      (await getAnnotations()).map((a) => [a.curatorId, a]),
    );
    const ids = new Set<string>();
    const known = new Set(snapshot.curators.map((c) => c.id));
    const changed: import("../shared/model").Annotation[] = [];
    const conflicts: string[] = [];
    const unknown: string[] = [];
    let unchanged = 0;
    const full = z
      .object({
        curatorId: z.string(),
        status: z.string(),
        tier: z.string(),
        internalRole: z.string(),
        rating: z.number(),
        notes: z.string(),
        riskState: z.string(),
        accountType: z.string(),
        revision: z.number(),
        updatedAt: z.string(),
        updatedBy: z.string(),
        legacyBadge: z.string().optional(),
        provenance: z.array(z.string()).max(100),
        conflicts: z.array(z.string()).max(100),
        review: traceReviewSchema.optional(),
      })
      .strict();
    for (const row of envelope.data.annotations) {
      const parsed = full.safeParse(row);
      if (!parsed.success) {
        res.status(400).json({
          error:
            "The import contains malformed annotations. No changes were applied.",
        });
        return;
      }
      const a = parsed.data;
      const fields = {
        status: a.status,
        tier: a.tier,
        internalRole: a.internalRole,
        rating: a.rating,
        notes: a.notes,
        riskState: a.riskState,
        accountType: a.accountType,
        revision: a.revision,
        ...(a.review ? { review: a.review } : {}),
      };
      if (!reviewSchema.safeParse(fields).success || ids.has(a.curatorId)) {
        res.status(400).json({
          error:
            "The import contains invalid or duplicate records. No changes were applied.",
        });
        return;
      }
      ids.add(a.curatorId);
      if (!known.has(a.curatorId)) {
        unknown.push(a.curatorId);
        continue;
      }
      const before = existing.get(a.curatorId);
      if (
        before &&
        Object.keys(fields).every(
          (k) =>
            k === "revision" ||
            JSON.stringify((before as any)[k]) ===
              JSON.stringify((a as any)[k]),
        ) &&
        JSON.stringify(before.provenance) === JSON.stringify(a.provenance) &&
        JSON.stringify(before.conflicts) === JSON.stringify(a.conflicts) &&
        before.legacyBadge === a.legacyBadge
      ) {
        unchanged++;
        continue;
      }
      if ((before?.revision ?? 0) !== a.revision) {
        conflicts.push(a.curatorId);
        continue;
      }
      // A pre-Trace backup has no review field: preserve the current evidence record.
      if (!a.review && before?.review)
        a.review = traceReviewSchema.parse(before.review);
      if (!reviewSchema.safeParse({ ...fields, review: a.review }).success) {
        res.status(400).json({
          error:
            "The imported assessment is incompatible with its saved review state. No changes were applied.",
        });
        return;
      }
      if (a.review?.state === "completed" && a.conflicts.length) {
        res.status(400).json({
          error:
            "A completed review cannot contain unresolved migration questions.",
        });
        return;
      }
      changed.push(a as import("../shared/model").Annotation);
    }
    if (envelope.data.dryRun) {
      res.json({
        ready: changed.length,
        unchanged,
        conflicts,
        unknown,
        applied: 0,
      });
      return;
    }
    let applied = 0;
    for (const a of changed) {
      try {
        await saveAnnotation(a, res.locals.session.userId, a.revision);
        applied++;
      } catch (e) {
        if (e instanceof RevisionConflict) conflicts.push(a.curatorId);
        else {
          res.status(503).json({
            error: `Import stopped after ${applied} records. Reload reviews before retrying.`,
            applied,
            conflicts,
            unknown,
          });
          return;
        }
      }
    }
    res.json({ ready: changed.length, unchanged, conflicts, unknown, applied });
  },
);
app.get("/api/reports/classifications", requireEditor, async (req, res) => {
  const annotations = await getAnnotations();
  const snapshot = await readJson<Snapshot | null>(
    resolve(DATA, "snapshot.json"),
    null,
  );
  if (req.query.format === "json") {
    res.attachment("atlas-classifications-v2.json").json({
      version: 2,
      network: snapshot?.network,
      exportedAt: new Date().toISOString(),
      annotations,
    });
    return;
  }
  const header = [
    "Curator ID",
    "Name",
    "Account IDs",
    "Status",
    "Tier",
    "Internal role",
    "Rating",
    "Risk",
    "Account type",
    "Notes",
    "Updated by",
    "Updated at",
    "Legacy badge",
    "Provenance",
    "Conflicts",
    "Review state",
    "Evidence references",
  ];
  const rows = annotations.map((a) => {
    const c = snapshot?.curators.find((c) => c.id === a.curatorId);
    return [
      a.curatorId,
      c?.name,
      c?.accountIds.join(" | "),
      a.status,
      a.tier,
      a.internalRole,
      a.rating,
      a.riskState,
      a.accountType,
      a.notes,
      a.updatedBy,
      a.updatedAt,
      a.legacyBadge,
      a.provenance.join(" | "),
      a.conflicts.join(" | "),
      a.review?.state ?? "open",
      a.review?.citations
        .map((c) => `[${c.number}] ${c.event.sourceId} (${c.event.occurredAt})`)
        .join(" | ") ?? "",
    ];
  });
  res
    .type("text/csv")
    .attachment("atlas-curator-report.csv")
    .send(
      "\uFEFF" +
        [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n"),
    );
});
// Serve current volume files, including images added after the frontend build.
// Never expose the storage root, private imports, or legacy exports.
for (const [route, directory] of [
  ["/avatars", AVATARS],
  ["/avatars-small", AVATAR_THUMBNAILS],
]) {
  app.use(
    route,
    express.static(directory, {
      dotfiles: "deny",
      fallthrough: false,
      maxAge: "1h",
    }),
  );
}
if (existsSync(resolve(ROOT, "dist"))) {
  app.use(express.static(resolve(ROOT, "dist")));
  app.get("/{*path}", (_req, res) =>
    res.sendFile(resolve(ROOT, "dist/index.html")),
  );
}
const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  if ([403, 404].includes(error?.status)) {
    res.status(error.status).end();
    return;
  }
  console.error(error instanceof Error ? error.name : "ServerError");
  res
    .status(503)
    .json({ error: "Atlas could not complete this request. Please retry." });
};
app.use(onError);
if (process.env.ATLAS_TEST !== "1") {
  const port = Number(process.env.PORT || 4310);
  const host =
    process.env.HOST ||
    (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  const server = app.listen(port, host, () =>
    console.log(`Atlas API listening on ${host}:${port}`),
  );
  const shutdown = () => {
    server.close(
      () =>
        void visits
          .flush()
          .finally(closeDatabase)
          .finally(() => process.exit(0)),
    );
    server.closeIdleConnections();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
