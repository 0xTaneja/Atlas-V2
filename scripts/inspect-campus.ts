import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 1,
});
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
try {
  await page.goto("http://127.0.0.1:5174", { waitUntil: "domcontentloaded" });
  await page
    .waitForSelector('.phaser-world[data-ready="true"]', { timeout: 60000 })
    .catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForTimeout(1600);
  await page.screenshot({ path: "artifacts/campus-initial.png" });
  const data = await page.evaluate(() => ({
    loadError: document.querySelector(".campus-error")?.textContent,
    world: (window as any).__atlasWorld?.diagnostics(),
    canvas: document.querySelector("canvas")?.getBoundingClientRect().toJSON(),
  }));
  await writeFile(
    "artifacts/campus-inspection.json",
    JSON.stringify({ errors, ...data }, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        errors,
        loadError: data.loadError,
        ready: data.world?.ready,
        rooms: data.world?.roomCount,
        props: data.world?.propCount,
        actors: data.world?.actors.length,
        explorer: data.world?.explorer,
        fps: data.world?.fps,
        canvas: data.canvas,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
