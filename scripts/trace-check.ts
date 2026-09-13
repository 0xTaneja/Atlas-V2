import { chromium, expect, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ROOT } from "../server/files";
import {
  blankAnnotation,
  type Annotation,
  type Snapshot,
} from "../shared/model";
import { curatorActivity, indexActivity, traceGroups } from "../shared/trace";

const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const snapshot = JSON.parse(
  await readFile(resolve(ROOT, "data/runtime/snapshot.json"), "utf8"),
) as Snapshot;
const index = indexActivity(snapshot);
const curator = snapshot.curators
  .filter((c) => (c.directory ?? "listed") === "listed" && curatorActivity(c, index, 30).length > 5)
  .sort(
    (a, b) =>
      traceGroups(b, snapshot, curatorActivity(b, index, 30)).filter(
        (g) => g.events.length,
      ).length -
      traceGroups(a, snapshot, curatorActivity(a, index, 30)).filter(
        (g) => g.events.length,
      ).length,
  )[0];
if (!curator)
  throw new Error(
    "The browser check needs a source curator with observed activity.",
  );
const other = snapshot.curators.find(
  (c) => c.id !== curator.id && (c.directory ?? "listed") === "listed" && curatorActivity(c, index, 30).length > 0,
)!;
const base = process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174";
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox"],
});
const errors: string[] = [];
function track(page: Page) {
  page.setDefaultTimeout(45000);
  page.on("pageerror", (e) => errors.push(e.message));
}
async function capture(page: Page, name: string) {
  if (await page.locator(".network-stage").count()) {
    const stage = (await page.locator(".network-stage").boundingBox())!;
    for (const dot of await page.locator(".network-node-dot").all()) {
      const bounds = (await dot.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(stage.x);
      expect(bounds.y).toBeGreaterThanOrEqual(stage.y);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(
        stage.x + stage.width,
      );
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(
        stage.y + stage.height,
      );
    }
    const controls = (await page.locator(".network-tools").boundingBox())!;
    expect(stage.y + stage.height).toBeLessThanOrEqual(controls.y);
  }
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(output, name) });
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
}
async function openSource(page: Page) {
  const clear = page.getByRole("button", { name: "Clear graph selection" });
  if (await clear.count()) await clear.click();
  await page.getByRole("button", { name: "View curator sources" }).click();
  await expect(
    page.getByRole("region", { name: "Curator graph sources" }),
  ).toBeVisible();
  await page.locator(".network-source").first().click();
}

try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  track(page);
  await page.goto(`${base}/#curator/${encodeURIComponent(curator.id)}`);
  await expect(page.locator(".case-heading h2")).toHaveText(curator.name, {
    timeout: 60000,
  });
  await expect(page.locator(".contribution-story")).toBeVisible();
  await page.getByRole("button", { name: "Community graph view", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Editor sign in", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Write assessment", exact: true }),
  ).toHaveCount(0);
  const network = page.locator(".community-network");
  await expect(network).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Connection details" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Rate 5 out of 5 stars" }),
  ).toHaveCount(0);
  await expect(
    page
      .getByLabel("Colour curator nodes by")
      .locator('option[value="status"]'),
  ).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.locator(".network-node.is-curator")).toHaveCount(6);
  await expect(page.locator(".network-node-dot")).toHaveCount(12);
  expect(await page.locator(".network-link").count()).toBeGreaterThan(0);
  expect(
    await page
      .locator(".network-node-dot")
      .evaluateAll((dots) =>
        Math.max(...dots.map((dot) => Number(dot.getAttribute("r")))),
      ),
  ).toBeLessThanOrEqual(34);
  const anchor = page.getByRole("button", {
    name: `Select curator: ${curator.name}`,
    exact: true,
  });
  const beforeMotion = await anchor.getAttribute("transform");
  await expect
    .poll(() => anchor.getAttribute("transform"))
    .not.toBe(beforeMotion);
  await page.getByRole("button", { name: "Pause graph animation" }).click();
  await expect(network).toHaveAttribute("data-motion", "paused");
  const held = await anchor.getAttribute("transform");
  await page.waitForTimeout(250);
  expect(await anchor.getAttribute("transform")).toBe(held);
  await capture(page, "network-desktop.png");
  await anchor.focus();
  await page.keyboard.press("Enter");
  await expect(anchor).toHaveAttribute("aria-pressed", "true");
  expect(await anchor.getAttribute("transform")).toBe(held);
  expect(
    await page.locator(".network-link.is-connected").count(),
  ).toBeGreaterThan(0);
  expect(await page.locator(".network-node.is-dimmed").count()).toBeGreaterThan(
    0,
  );
  await page.waitForTimeout(250);
  await capture(page, "network-selected.png");
  await page.getByRole("button", { name: "Clear graph selection" }).click();
  const focusedCount = await page.locator(".network-link").count();
  await page
    .getByRole("button", { name: "Show all visible connections" })
    .click();
  expect(await page.locator(".network-link").count()).toBeGreaterThanOrEqual(
    focusedCount,
  );
  await page.getByRole("button", { name: "Show focused connections" }).click();
  const firstPeople = await page
    .locator(".network-node.is-curator")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-node-key")));
  await page.getByRole("button", { name: "Next curators in graph" }).click();
  expect(
    await page
      .locator(".network-node.is-curator")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("data-node-key")),
      ),
  ).not.toEqual(firstPeople);
  await expect(anchor).toBeVisible();
  await page
    .getByRole("button", { name: "Previous curators in graph" })
    .click();
  await page.getByRole("button", { name: "Hide graph labels" }).click();
  await expect(page.locator(".network-label")).toHaveCount(0);
  await page.getByRole("button", { name: "Show graph labels" }).click();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(page.locator(".network-stage")).toHaveAttribute(
    "data-zoom",
    "1.20",
  );
  await page.getByRole("button", { name: "Fit graph", exact: true }).click();
  await expect(page.locator(".network-stage")).toHaveAttribute(
    "data-zoom",
    "1.00",
  );
  const stageBounds = (await page.locator(".network-stage").boundingBox())!;
  const beforePan = await page
    .locator(".network-camera")
    .getAttribute("transform");
  const panY = Math.max(stageBounds.y + 10, (await page.locator(".canvas-topbar").boundingBox())!.y + 80);
  await page.mouse.move(stageBounds.x + 10, panY);
  await page.mouse.down();
  await page.mouse.move(stageBounds.x + 75, panY + 30, { steps: 4 });
  await page.mouse.up();
  expect(
    await page.locator(".network-camera").getAttribute("transform"),
  ).not.toBe(beforePan);
  await page.getByRole("button", { name: "Fit graph", exact: true }).click();
  await page.getByRole("button", { name: "Expand graph", exact: true }).click();
  await expect(network).toHaveAttribute("data-expanded", "true");
  await page.waitForTimeout(300);
  await capture(page, "network-expanded.png");
  expect(
    (await page.locator(".workbench").boundingBox())!.width,
  ).toBeGreaterThan(1500);
  await page.getByRole("button", { name: "Exit expanded graph" }).click();
  await page
    .locator(".network-grouping")
    .getByRole("button", { name: "Skills", exact: true })
    .click();
  await expect(page.locator(".network-node.is-skill").first()).toBeVisible();
  expect(
    await page
      .locator(".network-link")
      .evaluateAll((links) =>
        links.every((e) => e.getAttribute("data-relation") === "profile skill"),
      ),
  ).toBeTruthy();
  await capture(page, "network-skills.png");
  await page
    .locator(".network-grouping")
    .getByRole("button", { name: "Topics", exact: true })
    .click();
  await expect(page.locator(".network-node.is-topic").first()).toBeVisible();
  expect(
    await page
      .locator(".network-link")
      .evaluateAll((links) =>
        links.every(
          (e) => e.getAttribute("data-relation") === "imported topic",
        ),
      ),
  ).toBeTruthy();
  await page.getByLabel("Colour curator nodes by").selectOption("topic");
  await page.getByLabel("Colour curator nodes by").selectOption("type");
  await page
    .locator(".network-grouping")
    .getByRole("button", { name: "Spaces", exact: true })
    .click();
  await page.getByLabel("Connection type").selectOption("editor");
  expect(
    await page
      .locator(".network-link")
      .evaluateAll((links) =>
        links.every((e) => e.getAttribute("data-relation") === "editor"),
      ),
  ).toBeTruthy();
  await page.getByLabel("Connection type").selectOption("all");
  await page
    .getByLabel("Find a curator in the graph")
    .fill("no-curator-with-this-name-xyz");
  await expect(page.locator(".network-empty")).toContainText(
    "No curators match",
  );
  await page.getByRole("button", { name: "Clear graph search" }).click();
  const nextPerson = page.locator(".network-node.is-curator").nth(1);
  const nextName = (await nextPerson.getAttribute("aria-label"))!.replace(
    "Select curator: ",
    "",
  );
  const nextPosition = await nextPerson.getAttribute("transform");
  await nextPerson.click();
  await expect(page.locator(".case-heading h2")).toHaveText(curator.name);
  await expect(page.locator(".network-inspected h4")).toHaveText(nextName);
  expect(await nextPerson.getAttribute("transform")).toBe(nextPosition);
  await anchor.click();
  await expect(page.locator(".case-heading h2")).toHaveText(curator.name);
  await page.getByRole("button", { name: "Resume graph animation" }).click();
  await page
    .getByRole("button", { name: "Open curator profile", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(network).toHaveAttribute("data-motion", "paused");
  await page.keyboard.press("Escape");
  await expect(network).toHaveAttribute("data-motion", "playing");
  await page.getByRole("button", { name: "Pause graph animation" }).click();
  await openSource(page);
  await expect(
    page.getByRole("complementary", { name: "Source record reader" }),
  ).toBeVisible();
  await expect(
    page.getByText("Observed source metadata", { exact: true }),
  ).toBeVisible();
  await capture(page, "network-source-reader.png");
  await page.getByRole("button", { name: "Close source reader" }).click();
  const firstSpace = traceGroups(
    curator,
    snapshot,
    curatorActivity(curator, index, 30),
  )[0].id;
  await page.getByLabel("Focus on a space").selectOption(firstSpace);
  await page
    .getByRole("button", { name: "Evidence list", exact: true })
    .click();
  await expect(
    page.locator(".activity-list .reader-event").first(),
  ).toBeVisible();
  await page.getByRole("button", { name: /All spaces/ }).click();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "Spaces", exact: true }).click();
  await expect(page.locator(".space-card")).toHaveCount(15);
  await page.locator(".space-card").first().click();
  await expect(
    page.getByRole("dialog", { name: "Space record" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await nav.getByRole("button", { name: "Curators", exact: true }).click();
  await expect(page.locator(".person-card")).toHaveCount(12);
  await expect(page.getByLabel("Sort curators")).toHaveValue("contributions");
  if (snapshot.curators.some(c=>c.directory)) {
    const scope = page.getByLabel("Directory records", {exact:true});
    await expect(scope).toHaveValue("listed");
    await expect(page.locator(".people-caption")).toContainText(String(snapshot.curators.filter(c=>c.directory==="listed").length));
    await scope.selectOption("review");
    await expect(page.locator(".people-caption")).toContainText(String(snapshot.curators.filter(c=>c.directory==="review").length));
    await scope.selectOption("archived");
    await expect(page.locator(".person-card")).toHaveCount(Math.min(12,snapshot.curators.filter(c=>c.directory==="archived").length));
    await scope.selectOption("all");
    await expect(page.locator(".people-caption")).toContainText(snapshot.curators.length.toLocaleString());
    await scope.selectOption("listed");
  }
  await capture(page, "workspace-curators.png");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(page.getByLabel("Classification", { exact: true })).toHaveCount(
    0,
  );
  await page.getByLabel("Topic category").selectOption("Engineering & AI");
  await page.getByLabel("Linked profile").selectOption("github");
  expect(await page.locator(".person-card").count()).toBeGreaterThan(0);
  for (const card of await page.locator(".person-card").all()) {
    await expect(card.locator(".topic-tag")).toHaveText("Engineering & AI");
    await expect(
      card.getByRole("link", { name: /^GitHub profile for/ }),
    ).toBeVisible();
  }
  await page.getByLabel("Profile skill").selectOption("Writing");
  expect(await page.locator(".person-card").count()).toBeGreaterThan(0);
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  for (let i = 0; i < 3; i++)
    await page.locator(".person-compare").nth(i).click();
  await expect(page.locator(".person-compare").nth(3)).toBeDisabled();
  await page
    .getByRole("button", { name: "Compare profiles", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Compare curator profiles" }),
  ).toBeVisible();
  await expect(page.locator(".comparison-grid > article")).toHaveCount(3);
  await expect(page.locator(".comparison-grid .review-badges")).toHaveCount(0);
  await capture(page, "workspace-compare.png");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Clear comparison" }).click();
  await page.getByRole("button", { name: "Curator list", exact: true }).click();
  await expect(page.locator(".people-grid")).toHaveClass(/is-list/);
  await fits(page);
  await page
    .getByRole("button", { name: "Curator cards", exact: true })
    .click();
  const publicDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await (
    await publicDownloadPromise
  ).saveAs(resolve(output, "workspace-public-curators.csv"));
  const publicCsv = await readFile(
    resolve(output, "workspace-public-curators.csv"),
    "utf8",
  );
  expect(publicCsv.split("\n")[0]).toContain("GitHub");
  expect(publicCsv.split("\n")[0]).not.toContain("Classification");
  await page
    .getByRole("textbox", { name: "Search curators" })
    .fill(curator.name);
  await expect(page.locator(".curator-row").first()).toBeVisible();
  await page.locator(".curator-row").first().click();
  await expect(page.locator(".case-heading h2")).toHaveText(curator.name);
  await page.goBack();
  await expect(page.locator(".people-directory")).toBeVisible();
  await page.goForward();
  await expect(page.locator(".case-heading h2")).toHaveText(curator.name);
  await page.keyboard.press("Control+k");
  await page
    .getByRole("textbox", { name: "Search all Atlas records" })
    .fill(other.name);
  await page.locator(".search-result").first().click();
  await expect(page.locator(".case-heading h2")).toHaveText(other.name);
  await page.goBack();
  await expect(page.locator(".case-heading h2")).toHaveText(curator.name);
  await fits(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page
    .getByRole("button", { name: "Community graph view", exact: true })
    .click();
  await page.waitForTimeout(1600);
  await capture(page, "network-laptop.png");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(network).toHaveAttribute("data-motion", "reduced");
  await expect(
    page.getByRole("button", { name: "Pause graph animation" }),
  ).toBeDisabled();
  await fits(page);
  console.log(
    "PASS: relationship map avatars, factual connections, stable selection, drift/pause, keyboard, pan/zoom, filters, paging, sources, modal suspension, reduced motion, directories and laptop layout",
  );
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  track(mobile);
  await mobile.goto(`${base}/#curator/${encodeURIComponent(curator.id)}`);
  await expect(mobile.locator(".contribution-story")).toBeVisible({ timeout: 60000 });
  await mobile.getByRole("button", { name: "Evidence list", exact: true }).click();
  await expect(mobile.locator(".activity-list")).toBeVisible({
    timeout: 60000,
  });
  await capture(mobile, "trace-real-mobile.png");
  await fits(mobile);
  await mobile.locator(".reader-event").first().click();
  await expect(
    mobile.getByRole("complementary", { name: "Source record reader" }),
  ).toBeVisible();
  await capture(mobile, "trace-real-mobile-source.png");
  await fits(mobile);
  await mobile.getByRole("button", { name: "Close source reader" }).click();
  await mobile
    .getByRole("button", { name: "Community graph view", exact: true })
    .click();
  await mobile.waitForTimeout(1600);
  await capture(mobile, "network-mobile.png");
  await openSource(mobile);
  await expect(
    mobile.getByRole("complementary", { name: "Source record reader" }),
  ).toBeVisible();
  await mobile.getByRole("button", { name: "Close source reader" }).click();
  await expect(mobile.locator(".network-node.is-curator")).toHaveCount(4);
  await mobile.getByRole("button", { name: "Next connection groups" }).click();
  await capture(mobile, "network-mobile-paged.png");
  await fits(mobile);
  await mobile.getByRole("button", { name: "Toggle review queue" }).click();
  await mobile
    .getByRole("navigation")
    .getByRole("button", { name: "Curators", exact: true })
    .click();
  await expect(mobile.locator(".curator-row").first()).toBeVisible();
  await fits(mobile);
  await mobile.close();
  console.log(
    "PASS: mobile overview, activity, source reader, navigation and overflow",
  );
  // Only this browser context receives a simulated editor session and isolated review store.
  // The running API, real allowlist, and Neo4j annotations are never modified by this check.
  const editor = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  track(editor);
  const saved = new Map<string, Annotation>();
  let failure = 0;
  let role = "editor";
  const original = {
    ...blankAnnotation(curator.id),
    internalRole: "core-team" as const,
    rating: 3,
    provenance: ["Browser check fixture"],
    conflicts: ["Reconcile legacy classification"],
  };
  saved.set(curator.id, original);
  await editor.route("**/api/health", (r) =>
    r.fulfill({ json: { database: "ready" } }),
  );
  await editor.route("**/api/session", (r) =>
    r.fulfill({
      json: { role, userId: "browser-test-editor", displayName: "Test editor" },
    }),
  );
  // The editor session here is a fixture, not a Privy browser session. Keep
  // logout verification local; the separate auth runner exercises the SDK.
  await editor.route("**/api/auth/config", (r) =>
    r.fulfill({ json: { enabled: false, appId: null } }),
  );
  await editor.route("**/api/auth/logout", (r) => {
    role = "visitor";
    return r.fulfill({ json: { role } });
  });
  await editor.route("**/api/reviews**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.pathname.endsWith("/audit")) return route.fulfill({ json: [] });
    if (request.method() === "GET")
      return route.fulfill({ json: [...saved.values()] });
    if (request.method() === "PUT") {
      if (failure) {
        const status = failure;
        failure = 0;
        return route.fulfill({
          status,
          json: {
            error:
              status === 409
                ? "Another editor changed this record. Reload before saving."
                : "Database temporarily unavailable. Your draft was not saved.",
          },
        });
      }
      const id = decodeURIComponent(url.pathname.split("/").at(-1)!);
      const body = request.postDataJSON();
      const prior = saved.get(id) ?? blankAnnotation(id);
      expect(body.revision).toBe(prior.revision);
      expect(body.review).toBeTruthy();
      const { resolveConflicts, ...fields } = body;
      const row = {
        ...prior,
        ...fields,
        curatorId: id,
        revision: prior.revision + 1,
        updatedBy: "browser-test-editor",
        updatedAt: new Date().toISOString(),
        conflicts: resolveConflicts ? [] : prior.conflicts,
      };
      saved.set(id, row);
      return route.fulfill({ json: row });
    }
    throw new Error(
      `Unexpected review write in browser test: ${request.method()} ${url.pathname}`,
    );
  });
  await editor.goto(`${base}/#curator/${encodeURIComponent(curator.id)}`);
  await expect(
    editor.getByRole("button", { name: "Write assessment", exact: true }),
  ).toBeEnabled({ timeout: 60000 });
  await expect(editor.locator(".contribution-story")).toBeVisible();
  await editor.screenshot({path:resolve(output,"product-editor-overview.png"),fullPage:true});
  await editor.getByRole("button", { name: "Community graph view", exact: true }).click();
  await capture(editor, "network-editor-desktop.png");
  await editor.getByRole("button", { name: "Curator overview", exact: true }).click();
  await editor.getByRole("button", { name: "Rate 5 out of 5 stars" }).click();
  await expect(
    editor.getByRole("button", { name: "Rate 5 out of 5 stars" }),
  ).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: "Community graph view", exact: true }).click();
  await editor
    .locator(".network-grouping")
    .getByRole("button", { name: "Teams", exact: true })
    .click();
  await expect(editor.locator(".network-node.is-team").first()).toBeVisible();
  await editor.getByLabel("Colour curator nodes by").selectOption("team");
  await editor
    .locator(".network-grouping")
    .getByRole("button", { name: "Spaces", exact: true })
    .click();
  await editor.getByLabel("Colour curator nodes by").selectOption("type");
  await openSource(editor);
  await editor.getByRole("button", { name: "Attach source to review" }).click();
  await expect(editor.locator(".citation-chip")).toHaveCount(1);
  await editor.getByRole("button", { name: "Close source reader" }).click();
  await editor
    .getByRole("button", { name: "Write assessment", exact: true })
    .click();
  await editor
    .getByRole("textbox", { name: /Your assessment/ })
    .fill(
      "Activity is observed in the attached source [1]. Wider source coverage remains partial.",
    );
  await editor
    .getByLabel("Classification", { exact: true })
    .selectOption("active");
  await editor.getByLabel("Curator tier", { exact: true }).selectOption("gold");
  await editor
    .getByRole("button", { name: "Complete review", exact: true })
    .click();
  await expect(editor.getByRole("alert")).toContainText("migration questions");
  await editor.getByRole("button", { name: "Close write assessment" }).click();
  await editor.keyboard.press("Control+k");
  await editor
    .getByRole("textbox", { name: "Search all Atlas records" })
    .fill(other.name);
  await editor.locator(".search-result").first().click();
  await editor
    .locator(".document-tab")
    .filter({ hasText: curator.name })
    .locator("button")
    .first()
    .click();
  await editor
    .getByRole("button", { name: "Write assessment", exact: true })
    .click();
  await expect(
    editor.getByRole("textbox", { name: /Your assessment/ }),
  ).toHaveValue(/attached source \[1\]/);
  await editor
    .getByRole("checkbox", { name: /I reviewed and resolved/ })
    .check();
  await capture(editor, "trace-editor-assessment.png");
  failure = 503;
  await editor.getByRole("button", { name: "Keep for follow-up" }).click();
  await expect(editor.getByRole("alert")).toContainText("not saved");
  await expect(
    editor.getByRole("textbox", { name: /Your assessment/ }),
  ).toHaveValue(/attached source \[1\]/);
  await editor
    .getByRole("button", { name: "Complete review", exact: true })
    .click();
  await expect(
    editor.getByRole("dialog", { name: "Saved assessment" }),
  ).toBeVisible();
  expect(saved.get(curator.id)?.review?.citations).toHaveLength(1);
  expect(saved.get(curator.id)?.tier).toBe("gold");
  expect(saved.get(curator.id)?.rating).toBe(5);
  expect(saved.get(curator.id)?.conflicts).toEqual([]);
  await capture(editor, "trace-editor-completed.png");
  const downloadPromise = editor.waitForEvent("download");
  await editor
    .getByRole("button", { name: "Export review", exact: true })
    .click();
  const download = await downloadPromise;
  await download.saveAs(resolve(output, "trace-test-review.md"));
  expect(
    await readFile(resolve(output, "trace-test-review.md"), "utf8"),
  ).toContain("[1]");
  await editor.reload();
  await expect(
    editor.getByRole("button", { name: "Write assessment", exact: true }),
  ).toBeEnabled({ timeout: 60000 });
  await expect(editor.locator(".citation-chip")).toHaveCount(1);
  await expect(editor.locator(".case-state")).toHaveText("Completed");
  await editor.getByRole("button", { name: "Detach citation 1" }).click();
  await editor
    .getByRole("button", { name: "Evidence list", exact: true })
    .click();
  await editor.locator(".reader-event").nth(1).click();
  await editor.getByRole("button", { name: "Attach source to review" }).click();
  await expect(editor.locator(".citation-chip .pin-number")).toHaveText("2");
  await editor.getByRole("button", { name: "Close source reader" }).click();
  await editor
    .getByRole("button", { name: "Write assessment", exact: true })
    .click();
  failure = 409;
  await editor.getByRole("button", { name: "Keep for follow-up" }).click();
  await expect(editor.getByRole("alert")).toContainText("Another editor");
  await editor
    .getByRole("button", { name: "Discard draft and load saved version" })
    .click();
  await expect(editor.locator(".citation-chip .pin-number")).toHaveText("1");
  await editor
    .getByRole("button", { name: "Write assessment", exact: true })
    .click();
  await editor.getByRole("button", { name: "Keep for follow-up" }).click();
  await editor.getByRole("button", { name: "Close saved assessment" }).click();
  await expect(editor.locator(".case-state")).toHaveText("Follow-up");
  await editor
    .getByRole("navigation")
    .getByRole("button", { name: "Curators", exact: true })
    .click();
  await editor.getByRole("button", { name: "Filters", exact: true }).click();
  await editor
    .getByLabel("Classification", { exact: true })
    .selectOption("active");
  await editor
    .getByLabel("Geo team", { exact: true })
    .selectOption("core-team");
  await editor.getByLabel("Reviewer stars", { exact: true }).selectOption("5");
  await expect(editor.locator(".person-card")).toHaveCount(1);
  await expect(editor.locator(".person-card .review-badges")).toContainText(
    "Gold",
  );
  await capture(editor, "workspace-editor-curators.png");
  const privateDownloadPromise = editor.waitForEvent("download");
  await editor.getByRole("button", { name: "Export", exact: true }).click();
  await (
    await privateDownloadPromise
  ).saveAs(resolve(output, "workspace-test-editor-curators.csv"));
  const privateCsv = await readFile(
    resolve(output, "workspace-test-editor-curators.csv"),
    "utf8",
  );
  expect(privateCsv.split("\n")[0]).toContain("Reviewer stars");
  expect(privateCsv).toContain("core-team");
  await editor.locator(".person-open").first().click();
  await editor
    .getByRole("button", { name: "Community graph view", exact: true })
    .click();
  await capture(editor, "workspace-editor-profile.png");
  await editor.setViewportSize({ width: 390, height: 844 });
  await editor
    .getByRole("button", { name: "Write assessment", exact: true })
    .click();
  await capture(editor, "trace-editor-mobile-assessment.png");
  await fits(editor);
  await editor.keyboard.press("Escape");
  await editor.locator(".account-button").click();
  await editor.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    editor.getByRole("button", { name: "Write assessment", exact: true }),
  ).toHaveCount(0);
  await expect(editor.locator(".citation-chip")).toHaveCount(0);
  await expect(editor.locator(".review-badges")).toHaveCount(0);
  await expect(
    editor.getByRole("button", { name: "Rate 5 out of 5 stars" }),
  ).toHaveCount(0);
  await expect(
    editor.getByRole("button", { name: "Editor sign in", exact: true }),
  ).toBeVisible();
  console.log(
    "PASS: isolated editor evidence, tab drafts, validation, failure recovery, completion, reload, stable citations, export, revision conflict and logout",
  );
  expect(errors).toEqual([]);
  console.log("PASS: no browser runtime errors");
} catch (error) {
  for (const [i, context] of browser.contexts().entries()) {
    for (const [j, page] of context.pages().entries()) {
      await page.screenshot({path:resolve(output, `trace-failure-${i}-${j}.png`)}).catch(()=>{});
    }
  }
  throw error;
} finally {
  await browser.close();
}
