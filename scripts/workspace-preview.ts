import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ROOT } from "../server/files";

// Read-only preview against the running public application; no simulated people or reviews.
const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
});
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  recordVideo: {
    dir: resolve(output, "workspace-recording"),
    size: { width: 1600, height: 1000 },
  },
});
const page = await context.newPage();
const started = Date.now();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174");
  await expect(page.locator(".people-grid")).toBeVisible({ timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
  const trimStart = (Date.now() - started) / 1000;
  await page.screenshot({ path: resolve(output, "workspace-curators.png") });
  await page.waitForTimeout(1800);
  await page.locator(".person-compare").nth(0).click();
  await page.locator(".person-compare").nth(2).click();
  await page
    .getByRole("button", { name: "Compare profiles", exact: true })
    .click();
  await page.screenshot({ path: resolve(output, "workspace-compare.png") });
  await page.waitForTimeout(2500);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Clear comparison" }).click();
  await page
    .getByRole("textbox", { name: "Search curators" })
    .fill("Bertrand Armando");
  await page.waitForTimeout(600);
  await page.locator(".person-open").first().click();
  await expect(page.locator(".contribution-story")).toBeVisible();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: resolve(output, "workspace-profile.png") });
  await page.locator(".story-rhythm .ribbon-bars .has-activity").last().click();
  await page.waitForTimeout(1600);
  await page.getByRole("button", {name:"Clear period selection"}).click();
  await page.waitForTimeout(1300);
  await page.getByRole("button", { name: "Community graph view", exact: true }).click();
  await expect(page.locator(".community-network")).toBeVisible();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: resolve(output, "workspace-profile-graph.png") });
  await page
    .getByRole("button", {
      name: "Select curator: Bertrand Armando",
      exact: true,
    })
    .focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: "Clear graph selection" }).click();
  await page
    .locator(".network-grouping")
    .getByRole("button", { name: "Skills", exact: true })
    .click();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: resolve(output, "workspace-skills.png") });
  await page
    .locator(".network-grouping")
    .getByRole("button", { name: "Spaces", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Show all visible connections" })
    .click();
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: "Show focused connections" }).click();
  await page.getByRole("button", { name: "View curator sources" }).click();
  await page.waitForTimeout(1000);
  await page.locator(".network-source").first().click();
  await expect(
    page.getByRole("complementary", { name: "Source record reader" }),
  ).toBeVisible();
  await page.screenshot({ path: resolve(output, "workspace-source.png") });
  await page.waitForTimeout(2200);
  const trimEnd = (Date.now() - started) / 1000;
  await page.getByRole("button", { name: "Close source reader" }).click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: resolve(output, "workspace-laptop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: resolve(output, "workspace-mobile.png") });
  await page.getByRole("button", { name: "Toggle review queue" }).click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Curators", exact: true })
    .click();
  await expect(page.locator(".person-card").first()).toBeVisible();
  await page.screenshot({
    path: resolve(output, "workspace-mobile-curators.png"),
  });
  expect(errors).toEqual([]);
  const video = page.video()!;
  await context.close();
  await video.saveAs(resolve(output, "workspace-walkthrough-raw.webm"));
  await writeFile(
    resolve(output, "workspace-recording.json"),
    JSON.stringify(
      {
        trimStart,
        trimEnd,
        publicSourceData: true,
        generatedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log("Workspace screenshots and public walkthrough recorded.");
} finally {
  await browser.close();
}
