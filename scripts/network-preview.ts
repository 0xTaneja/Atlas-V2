import { chromium, expect } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Snapshot } from "../shared/model";
import { ROOT } from "../server/files";

// Records only public exploration using the existing factual snapshot.
const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const snapshot = JSON.parse(
  await readFile(resolve(ROOT, "data/runtime/snapshot.json"), "utf8"),
) as Snapshot;
const curator =
  snapshot.curators.find((c) => c.name === "Bertrand Armando") ??
  snapshot.curators[0];
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
});
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  recordVideo: {
    dir: resolve(output, "network-recording"),
    size: { width: 1600, height: 1000 },
  },
});
const page = await context.newPage();
const started = Date.now();
try {
  await page.goto(
    `${process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174"}/#curator/${encodeURIComponent(curator.id)}`,
  );
  await expect(page.locator(".community-network")).toBeVisible({
    timeout: 60000,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const trimStart = (Date.now() - started) / 1000;
  await page.waitForTimeout(1500);
  await page.screenshot({ path: resolve(output, "network-preview.png") });
  const person = page.getByRole("button", {
    name: `Select curator: ${curator.name}`,
    exact: true,
  });
  // Keyboard activation avoids the video cursor obscuring a small node's label.
  await person.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(3400);
  await page.getByRole("button", { name: "Clear graph selection" }).click();
  await page
    .getByRole("button", { name: "Select space: AI", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(2700);
  await page.getByRole("button", { name: "Clear graph selection" }).click();
  await page
    .locator(".network-grouping")
    .getByRole("button", { name: "Skills", exact: true })
    .click();
  await page.waitForTimeout(1400);
  await page
    .getByRole("button", { name: "Select skill: Writing", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(3000);
  await page
    .locator(".network-grouping")
    .getByRole("button", { name: "Spaces", exact: true })
    .click();
  await page.getByRole("button", { name: "Expand graph", exact: true }).click();
  await page.waitForTimeout(2100);
  await page.getByRole("button", { name: "Exit expanded graph" }).click();
  await page.getByRole("button", { name: "View curator sources" }).click();
  await page.waitForTimeout(1300);
  await page.locator(".network-source").first().click();
  await expect(
    page.getByRole("complementary", { name: "Source record reader" }),
  ).toBeVisible();
  await page.waitForTimeout(1800);
  const video = page.video()!;
  await context.close();
  await video.saveAs(resolve(output, "network-walkthrough-raw.webm"));
  await writeFile(
    resolve(output, "network-recording.json"),
    JSON.stringify(
      { trimStart, curatorId: curator.id, publicSourceData: true },
      null,
      2,
    ),
  );
  console.log(
    `Public graph walkthrough recorded. Trim ${trimStart.toFixed(2)} seconds of snapshot loading.`,
  );
} finally {
  await browser.close();
}
