import { chromium, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { ROOT } from "../server/files";
import {
  blankAnnotation,
  type Annotation,
  type Snapshot,
} from "../shared/model";

await mkdir(resolve(ROOT, "artifacts"), { recursive: true });
async function capture(target: Page, options: { path: string }) {
  // Freeze only while capturing a still artifact, then restore the current UI mode.
  const running = await target.evaluate(() => {
    const scene = (window as any).__atlasWorld;
    if (!scene) return false;
    const active = scene.game.loop.running;
    scene.game.loop.sleep();
    return active;
  });
  try {
    await target.screenshot({ ...options, timeout: 60000 });
  } finally {
    if (running)
      await target
        .evaluate(() => {
          const scene = (window as any).__atlasWorld;
          if (scene && !scene.dataModel.blocked) scene.game.loop.wake();
        })
        .catch(() => {});
  }
}
let browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 1512, height: 982 },
  deviceScaleFactor: 1,
});
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto("http://127.0.0.1:5174", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('.phaser-world[data-ready="true"]', {
    timeout: 60000,
  });
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeVisible();
  await capture(page, { path: resolve(ROOT, "artifacts/world-desktop.png") });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Spaces", exact: true })
    .click();
  await expect(page.locator(".space-card")).toHaveCount(15);
  await capture(page, {
    path: resolve(ROOT, "artifacts/spaces-desktop.png"),
  });
  await page.locator(".space-card").first().click();
  await expect(
    page.getByRole("complementary", { name: "Details" }),
  ).toBeVisible();
  await expect(page.locator(".space-hero h2")).toHaveText("Crypto");
  await capture(page, { path: resolve(ROOT, "artifacts/space-detail.png") });
  await page
    .getByRole("button", { name: "Close details", exact: true })
    .click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Curators", exact: true })
    .click();
  await expect(page.locator(".curator-row").first()).toBeVisible();
  await page
    .getByRole("textbox", { name: "Search curators" })
    .fill("Bertrand Armando");
  await expect(page.locator(".curator-row")).toHaveCount(1);
  await page.locator(".curator-row").click();
  await expect(page.locator(".curator-hero h2")).toHaveText("Bertrand Armando");
  await capture(page, {
    path: resolve(ROOT, "artifacts/curator-detail.png"),
  });
  await page
    .getByRole("button", { name: "Close details", exact: true })
    .click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Proposals", exact: true })
    .click();
  await expect(page.locator(".proposal-row").first()).toBeVisible();
  await capture(page, {
    path: resolve(ROOT, "artifacts/proposals-desktop.png"),
  });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Review", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Sign in as an editor" }),
  ).toBeVisible();
  await capture(page, { path: resolve(ROOT, "artifacts/review-access.png") });
  const privateResult = await page.request.get(
    "http://127.0.0.1:5174/api/reviews",
  );
  expect(privateResult.status()).toBe(403);
  const privateFile = await page.request.get(
    "http://127.0.0.1:5174/data/legacy/geo-atlas-marks-2026-04-21-1.json",
  );
  expect(privateFile.status()).toBe(403);
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "World", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, { path: resolve(ROOT, "artifacts/world-mobile.png") });
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Curators", exact: true })
    .click();
  await expect(page.locator(".curator-row").first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  await capture(page, {
    path: resolve(ROOT, "artifacts/curators-mobile.png"),
  });

  // Exercise editor UI with browser-only fixtures. Real access is tested against
  // the API in security.test.ts; this does not grant access or write a real review.
  const snapshot = (await (
    await page.request.get("http://127.0.0.1:5174/api/world")
  ).json()) as Snapshot;
  // Release the public world's textures before opening another complete campus.
  await browser.close();
  console.log(
    "Public browser flows passed: spaces, profiles, proposals, access gates, and mobile layout.",
  );
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
    args: ["--no-sandbox"],
  });
  const editorPage = await browser.newPage({
    viewport: { width: 1512, height: 982 },
  });
  editorPage.on("pageerror", (e) => errors.push(e.message));
  const curator = snapshot.curators.find((c) => c.name === "Bertrand Armando")!;
  let assessment: Annotation = {
    ...blankAnnotation(curator.id),
    conflicts: ["Browser fixture: confirm the imported tier."],
    provenance: ["Browser test fixture only"],
  };
  let saved = false;
  await editorPage.route("**/api/session", (route) =>
    route.fulfill({
      json: {
        role: "editor",
        address: "0x0000000000000000000000000000000000000001",
      },
    }),
  );
  await editorPage.route("**/api/reviews", (route) =>
    route.fulfill({ json: [assessment] }),
  );
  await editorPage.route("**/api/reviews/*", async (route) => {
    if (route.request().method() !== "PUT")
      return route.fulfill({
        status: 405,
        json: { error: "Unexpected fixture request" },
      });
    const draft = route.request().postDataJSON();
    expect(draft.status).toBe("active");
    expect(draft.tier).toBe("gold");
    expect(draft.resolveConflicts).toBe(true);
    expect(draft.revision).toBe(0);
    assessment = {
      ...assessment,
      ...draft,
      conflicts: [],
      revision: 1,
      updatedAt: new Date().toISOString(),
    };
    saved = true;
    await route.fulfill({ json: assessment });
  });
  await editorPage.goto("http://127.0.0.1:5174", {
    waitUntil: "domcontentloaded",
  });
  await editorPage.waitForSelector('.phaser-world[data-ready="true"]', {
    timeout: 60000,
  });
  await editorPage
    .getByRole("navigation")
    .getByRole("button", { name: "Review", exact: true })
    .click();
  await editorPage.waitForSelector('.phaser-world[data-ready="true"]', {
    timeout: 60000,
  });
  expect(
    await editorPage.evaluate(
      () => (window as any).__atlasWorld.game.loop.running,
    ),
  ).toBe(false);
  await expect(editorPage.locator(".review-row").first()).toBeVisible();
  await expect(editorPage.locator(".review-row")).toHaveCount(
    Math.min(60, snapshot.curators.length),
  );
  if (snapshot.curators.length > 60) {
    await editorPage
      .getByRole("button", { name: "Show more assessments", exact: true })
      .click();
    await expect(editorPage.locator(".review-row")).toHaveCount(
      Math.min(120, snapshot.curators.length),
    );
  }
  await editorPage
    .getByRole("textbox", { name: "Search reviews", exact: true })
    .fill("Bertrand Armando");
  await expect(editorPage.locator(".review-row")).toHaveCount(1);
  await editorPage
    .getByRole("textbox", { name: "Search reviews", exact: true })
    .fill("");
  await editorPage
    .getByRole("combobox", { name: "Filter reviews" })
    .selectOption("conflicts");
  await expect(editorPage.locator(".review-row")).toHaveCount(1);
  await capture(editorPage, {
    path: resolve(ROOT, "artifacts/review-workspace-fixture.png"),
  });
  await editorPage.locator(".review-row").click();
  await editorPage
    .locator(".tabs")
    .getByRole("button", { name: "review", exact: true })
    .click();
  await editorPage
    .getByRole("combobox", { name: /^Classification/ })
    .selectOption("active");
  await editorPage.getByLabel("Curator tier").selectOption("gold");
  await editorPage
    .getByLabel("Evidence & review notes")
    .fill("Browser fixture: inspect source evidence before classifying.");
  await editorPage.getByRole("checkbox").check();
  await capture(editorPage, {
    path: resolve(ROOT, "artifacts/review-form-fixture.png"),
  });
  await editorPage
    .getByRole("button", { name: "Save team assessment" })
    .click();
  await expect(editorPage.locator(".manual-assessment")).toContainText("gold");
  expect(saved).toBe(true);
  await expect(editorPage.getByRole("checkbox")).toHaveCount(0);
  await editorPage.close();
  expect(errors).toEqual([]);
  console.log(
    "Browser flows passed: world, all 15 spaces, curator lookup, proposals, restricted reviews, private-file access, mobile layout. Screenshots saved in artifacts/.",
  );
} catch (error) {
  const active = browser.contexts().flatMap((context) => context.pages())[0];
  if (active) {
    await active
      .screenshot({
        path: resolve(ROOT, "artifacts/browser-check-failure.png"),
      })
      .catch(() => {});
    console.error(
      await active
        .evaluate(() => ({
          workspace: document.querySelector(".workspace h2")?.textContent,
          worldReady: document
            .querySelector(".phaser-world")
            ?.getAttribute("data-ready"),
          blocked: (window as any).__atlasWorld?.dataModel.blocked,
          running: (window as any).__atlasWorld?.game.loop.running,
        }))
        .catch(() => ({})),
    );
  }
  throw error;
} finally {
  await browser.close();
}
