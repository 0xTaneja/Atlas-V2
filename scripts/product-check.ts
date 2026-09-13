import { chromium, expect } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Snapshot } from "../shared/model";
import { ROOT } from "../server/files";

const base = process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174";
const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const snapshot = JSON.parse(
  await readFile(resolve(ROOT, "data/runtime/snapshot.json"), "utf8"),
) as Snapshot;
const curator = snapshot.curators.find(
  (c) => c.name === "Ali Raza" && c.directory === "listed",
)!;
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox"],
});
const errors: string[] = [];
const checks: string[] = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1050 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await expect(page.locator(".person-card")).toHaveCount(12, {
    timeout: 60000,
  });
  await expect(page.locator(".community-pulse")).toBeVisible();
  await expect(page.locator(".queue-list")).not.toBeVisible();
  await page.screenshot({
    path: resolve(output, "product-directory.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page
    .locator(".community-pulse .ribbon-bars .has-activity")
    .last()
    .click();
  await expect(
    page.getByRole("button", { name: "Clear period selection" }),
  ).toBeVisible();
  await expect(
    page.locator('.community-pulse [aria-pressed="true"]'),
  ).toHaveCount(1);
  checks.push("directory period selects contributing records");
  await page.getByRole("button", { name: "Clear period selection" }).click();
  const spaceButton = page.locator(".workspace-discover > button").first();
  const spaceName = await spaceButton.locator("span").innerText();
  await spaceButton.click();
  await expect(page.locator(".directory-active-filters")).toContainText(
    spaceName,
  );
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  checks.push("sidebar space opens its filtered directory");
  await spaceButton.click();
  await expect(page.locator(".directory-active-filters")).toContainText(spaceName);
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await page.goto(`${base}/#curator/${encodeURIComponent(curator.id)}`);
  await expect(page.locator(".contribution-story")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Curator overview", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".story-event").first()).toBeVisible();
  await expect(page.locator(".curator-context")).toBeVisible();
  await page.screenshot({
    path: resolve(output, "product-overview.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.locator(".story-rhythm .ribbon-bars .quiet-period").last().click();
  await expect(page.locator(".story-empty")).toBeVisible();
  await expect(page.locator(".story-event")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear period selection" }).click();
  await page.locator(".story-rhythm .ribbon-bars .has-activity").last().click();
  await expect(page.locator(".story-event").first()).toBeVisible();
  await page.screenshot({
    path: resolve(output, "product-period.png"),
    fullPage: true,
    animations: "disabled",
  });
  checks.push(
    "profile periods select matching sources; quiet periods stay empty",
  );
  await page.getByRole("button", { name: "Clear period selection" }).click();
  await page.locator(".story-space").first().click();
  await expect(page.locator('.story-space[aria-pressed="true"]')).toHaveCount(
    1,
  );
  await page.getByRole("button", { name: "Clear space focus" }).click();
  checks.push("space focus coordinates overview and sources");
  await page.locator(".story-event").first().click();
  await expect(page.locator(".source-reader")).toBeVisible();
  await page.screenshot({
    path: resolve(output, "product-source.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Close source reader" }).click();
  await page.getByRole("button", { name: "Community graph view" }).click();
  await expect(page.locator(".community-network")).toBeVisible();
  await page.screenshot({
    path: resolve(output, "product-graph.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page
    .getByRole("button", { name: "Evidence list", exact: true })
    .click();
  await expect(
    page.locator(".activity-list .reader-event").first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Curator overview", exact: true })
    .click();
  checks.push("overview, graph, activity and source reader remain connected");
  const peer = page.locator(".story-peer").first();
  const peerName = await peer.locator("strong").innerText();
  await peer.click();
  await expect(page.locator(".case-heading h2")).toHaveText(peerName);
  await expect(page.locator(".contribution-story")).toBeVisible();
  checks.push("shared memberships open the related curator");
  for (const [name, width, height] of [
    ["laptop", 1366, 900],
    ["mobile", 390, 844],
    ["compact", 320, 740],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(base);
    await expect(page.locator(".person-card").first()).toBeVisible();
    await page.screenshot({
      path: resolve(output, `product-directory-${name}.png`),
      fullPage: true,
      animations: "disabled",
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.goto(`${base}/#curator/${encodeURIComponent(curator.id)}`);
    await expect(page.locator(".contribution-story")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: resolve(output, `product-overview-${name}.png`),
      fullPage: true,
      animations: "disabled",
    });
    const body = page.locator(".overview-workbench .canvas-area");
    expect(await body.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
      true,
    );
    checks.push(`${name} directory/profile reflow`);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page
      .locator(".ribbon-bars button span")
      .first()
      .evaluate((e) => getComputedStyle(e).animationName),
  ).toBe("none");
  checks.push("reduced motion disables entrance animation");
  expect(errors).toEqual([]);
  const result = {
    checkedAt: new Date().toISOString(),
    checks,
    pageErrors: errors,
  };
  await writeFile(
    resolve(output, "product-validation.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
