import { chromium, expect } from "@playwright/test";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Snapshot } from "../shared/model";
import { curatorActivity, indexActivity } from "../shared/trace";
import { ROOT } from "../server/files";

const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const snapshot = JSON.parse(
  await readFile(resolve(ROOT, "data/runtime/snapshot.json"), "utf8"),
) as Snapshot;
const index = indexActivity(snapshot);
const curator =
  snapshot.curators.find(
    (c) =>
      c.name === "Bertrand Armando" && curatorActivity(c, index, 30).length > 0,
  ) ?? snapshot.curators.find((c) => curatorActivity(c, index, 30).length > 0)!;
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  recordVideo: {
    dir: resolve(output, "landscape-recording"),
    size: { width: 1600, height: 1000 },
  },
});
const page = await context.newPage();
const started = Date.now();
try {
  await page.goto(
    `${process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174"}/#curator/${encodeURIComponent(curator.id)}`,
  );
  await expect(page.locator(".contribution-landscape")).toBeVisible({
    timeout: 60000,
  });
  await page.waitForTimeout(1600);
  const trimStart = (Date.now() - started) / 1000;
  await page.waitForTimeout(1200);
  await page
    .getByRole("button", { name: "Expand visualization", exact: true })
    .click();
  await page.waitForTimeout(1700);
  await page.screenshot({ path: resolve(output, "landscape-expanded.png") });
  await page
    .getByRole("button", { name: "Replay contribution history" })
    .click();
  await page.waitForTimeout(6000);
  await expect(page.locator(".contribution-landscape")).toHaveAttribute(
    "data-motion",
    "replaying",
  );
  await page.screenshot({ path: resolve(output, "landscape-replaying.png") });
  await page.getByRole("button", { name: "Pause history replay" }).click();
  await page
    .getByRole("button", { name: "Jump to latest contribution" })
    .click();
  await page
    .locator(".landscape-grouping")
    .getByRole("button", { name: "Contributions", exact: true })
    .click();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Focus on selected week" }).click();
  await page.waitForTimeout(1700);
  await page
    .getByRole("button", { name: "Explore sources", exact: true })
    .click();
  await page.waitForTimeout(1400);
  await page.locator(".landscape-source").first().click();
  await expect(
    page.getByRole("complementary", { name: "Source record reader" }),
  ).toBeVisible();
  await page.waitForTimeout(1700);
  const video = page.video()!;
  await context.close();
  const source = await video.path();
  await video.saveAs(resolve(output, "landscape-walkthrough-raw.webm"));
  await writeFile(
    resolve(output, "landscape-recording.json"),
    JSON.stringify(
      { trimStart, source, curatorId: curator.id, publicSourceData: true },
      null,
      2,
    ),
  );
  console.log(
    `Public walkthrough captured. Trim first ${trimStart.toFixed(2)} seconds of snapshot loading.`,
  );
} finally {
  await browser.close();
}
