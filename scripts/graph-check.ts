import { chromium, expect, type Page } from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { Snapshot } from "../shared/model";
import { blankAnnotation } from "../shared/model";
import { ROOT } from "../server/files";

const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const snapshot = JSON.parse(
  await readFile(resolve(ROOT, "data/runtime/snapshot.json"), "utf8"),
) as Snapshot;
const curator = snapshot.curators.find(
  (c) => c.name === "Ali Raza" && c.directory === "listed",
)!;
const base = process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174";
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox"],
});
const errors: string[] = [],
  checks: string[] = [];
async function graph(page: Page) {
  page.setDefaultTimeout(45000);
  await page.goto(`${base}/#curator/${encodeURIComponent(curator.id)}`);
  await expect(page.locator(".case-heading h2")).toHaveText(curator.name, {
    timeout: 60000,
  });
  await page
    .getByRole("button", { name: "Curator overview", exact: true })
    .click();
  await expect(page.locator(".contribution-story")).toBeVisible({
    timeout: 60000,
  });
  // Opening Graph must reset the previous view's scroll, including a deeply scrolled overview.
  await page.locator(".canvas-area").evaluate((e) => {
    e.scrollTop = e.scrollHeight;
  });
  await page
    .getByRole("button", { name: "Community graph view", exact: true })
    .click();
  await expect(page.locator(".network-inspector")).toBeVisible();
  await expect
    .poll(() => page.locator(".canvas-area").evaluate((e) => e.scrollTop))
    .toBe(0);
  await page.getByRole("button", { name: "Pause graph animation" }).click();
}
async function layout(page: Page, name: string) {
  const canvas = page.locator(".network-workbench .canvas-area");
  await canvas.evaluate((e) => {
    e.scrollTop = 0;
  });
  await page.waitForTimeout(150);
  expect(await canvas.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
    true,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  const c = (await canvas.boundingBox())!,
    dock = (await page.locator(".review-dock").boundingBox())!;
  expect(c.y + c.height).toBeLessThanOrEqual(dock.y + 1);
  const stage = (await page.locator(".network-stage").boundingBox())!;
  for (const n of await page.locator(".network-node").all()) {
    const circle = (await n.locator(".network-node-dot").boundingBox())!;
    expect(circle.x).toBeGreaterThanOrEqual(stage.x);
    expect(circle.x + circle.width).toBeLessThanOrEqual(stage.x + stage.width);
    expect(circle.y).toBeGreaterThanOrEqual(stage.y);
    expect(circle.y + circle.height).toBeLessThanOrEqual(
      stage.y + stage.height,
    );
    const label = (await n.locator(".network-label").boundingBox())!;
    expect(label.x).toBeGreaterThanOrEqual(stage.x - 1);
    expect(label.x + label.width).toBeLessThanOrEqual(
      stage.x + stage.width + 1,
    );
    expect(label.y + label.height).toBeLessThanOrEqual(stage.y + stage.height);
  }
  await page.screenshot({ path: resolve(output, `graph-${name}.png`) });
  await page.getByRole("button", { name: "View curator sources" }).click();
  await expect(page.locator(".network-source")).toHaveCount(6);
  const first = await page.locator(".network-source").first().innerText();
  await page.getByRole("button", { name: "Next graph sources" }).click();
  expect(await page.locator(".network-source").first().innerText()).not.toBe(
    first,
  );
  const last = page.locator(".network-source").last();
  await last.scrollIntoViewIfNeeded();
  expect(
    await last.evaluate((e) => {
      const b = e.getBoundingClientRect();
      return e.contains(
        document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
      );
    }),
  ).toBe(true);
  await page.screenshot({
    path: resolve(output, `graph-${name}-contributions.png`),
  });
  await last.click();
  await expect(page.locator(".source-reader")).toBeVisible();
  await page.getByRole("button", { name: "Close source reader" }).click();
  await canvas.evaluate((e) => {
    e.scrollTop = 0;
  });
  console.log(`PASS: ${name}`);
  checks.push(
    `${name}: graph and labels fit; six paged sources remain clickable above the evidence dock`,
  );
}
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await graph(page);
  const peer = page.locator(".network-node.is-curator").nth(1);
  const peerName = (await peer.getAttribute("aria-label"))!.replace(
    "Select curator: ",
    "",
  );
  await peer.click();
  await expect(page.locator(".network-inspected h4")).toHaveText(peerName);
  await expect(page.locator(".case-heading h2")).toHaveText(curator.name);
  await expect(page.locator(".network-source-owner")).toContainText(
    curator.name,
  );
  await page
    .getByRole("button", { name: "Open curator profile", exact: true })
    .click();
  await expect(page.locator(".case-heading h2")).toHaveText(peerName);
  checks.push(
    "node selection inspects without navigation; explicit Open profile navigates to the selected person",
  );
  await graph(page);
  const space = page.locator(".network-node.is-space").first();
  const spaceName = (await space.getAttribute("aria-label"))!.replace(
    "Select space: ",
    "",
  );
  await space.click();
  await expect(page.locator(".network-inspected h4")).toHaveText(spaceName);
  await expect(page.locator(".network-related").first()).toContainText(
    /Member|Editor|Contributed/,
  );
  await expect(page.locator(".network-sources-heading")).toContainText(
    spaceName,
  );
  await page.screenshot({ path: resolve(output, "graph-connection.png") });
  await page.getByRole("button", { name: "Clear graph selection" }).click();
  for (const [name, width, height] of [
    ["desktop", 1600, 1000],
    ["laptop", 1366, 768],
    ["short", 1280, 600],
    ["mobile", 390, 844],
    ["compact", 320, 740],
  ] as const) {
    await page.setViewportSize({ width, height });
    await layout(page, name);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".community-network")).toHaveAttribute(
    "data-motion",
    "reduced",
  );
  const transform = await page
    .locator(".network-node.is-current")
    .getAttribute("transform");
  await page.waitForTimeout(180);
  expect(
    await page.locator(".network-node.is-current").getAttribute("transform"),
  ).toBe(transform);
  checks.push(
    "reduced motion holds node positions and disables moving link accents",
  );
  const editor = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  editor.on("pageerror", (e) => errors.push(e.message));
  await editor.route("**/api/session", (r) =>
    r.fulfill({
      json: {
        role: "editor",
        userId: "graph-check-editor",
        displayName: "Graph preview",
      },
    }),
  );
  await editor.route("**/api/reviews**", (r) => {
    if (r.request().method() !== "GET")
      throw Error("Graph check must not save a review");
    return r.fulfill({
      json: r.request().url().endsWith("/audit")
        ? []
        : [{ ...blankAnnotation(curator.id), internalRole: "core-team" }],
    });
  });
  await graph(editor);
  await editor
    .locator(".network-grouping")
    .getByRole("button", { name: "Teams", exact: true })
    .click();
  await expect(editor.locator(".network-node.is-team")).toHaveCount(1);
  await editor.locator(".network-node.is-team").click();
  await expect(editor.locator(".network-related")).toContainText([
    "Assigned by a reviewer",
  ]);
  await editor
    .locator(".network-grouping")
    .getByRole("button", { name: "Spaces", exact: true })
    .click();
  await layout(editor, "editor");
  await editor.getByRole("button", { name: "View curator sources" }).click();
  await editor.locator(".network-source").last().click();
  await editor.getByRole("button", { name: "Attach source to review" }).click();
  await expect(editor.locator(".citation-chip")).toHaveCount(1);
  await editor.getByRole("button", { name: "Close source reader" }).click();
  await editor.setViewportSize({ width: 390, height: 844 });
  await layout(editor, "editor-mobile");
  checks.push(
    "editor teams retain their provenance; source attachment works without obscuring contributions",
  );
  expect(errors).toEqual([]);
  const result = {
    checkedAt: new Date().toISOString(),
    checks,
    pageErrors: errors,
  };
  await writeFile(
    resolve(output, "graph-check.json"),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
