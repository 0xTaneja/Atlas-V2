import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
try {
  await page.goto("http://127.0.0.1:5174", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('.phaser-world[data-ready="true"]', {
    timeout: 60000,
  });
  await page.evaluate(() => {
    (window as any).__clicks = [];
    document.addEventListener(
      "click",
      (e) => {
        const el = (e.target as Element).closest("button");
        (window as any).__clicks.push({
          label: el?.getAttribute("aria-label"),
          text: el?.textContent,
          x: e.clientX,
          y: e.clientY,
        });
      },
      true,
    );
  });
  const client = await page.context().newCDPSession(page);
  await client.send("Profiler.enable");
  await client.send("Profiler.start");
  const samples = [];
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(3000);
    const sample = await page.evaluate(() => {
      const scene = (window as any).__atlasWorld;
      return {
        fps: scene.game.loop.actualFps,
        renderer: document
          .querySelector(".phaser-world")
          ?.getAttribute("data-renderer"),
        blur: getComputedStyle(document.querySelector(".glass")!)
          .backdropFilter,
        memory: (performance as any).memory?.usedJSHeapSize,
        children: scene.children.length,
        textures: Object.keys(scene.textures.list).length,
      };
    });
    samples.push(sample);
    console.log(sample);
    if (i === 0)
      await page
        .getByRole("textbox", { name: "Find a curator or space" })
        .fill("wasd");
  }
  const { profile } = await client.send("Profiler.stop");
  const hot = profile.nodes
    .filter((n) => n.hitCount)
    .sort((a, b) => (b.hitCount ?? 0) - (a.hitCount ?? 0))
    .slice(0, 25)
    .map((n) => ({
      fn: n.callFrame.functionName,
      file: n.callFrame.url.split("/").pop(),
      line: n.callFrame.lineNumber,
      hits: n.hitCount,
    }));
  await writeFile(
    "artifacts/campus-cpu-profile.json",
    JSON.stringify({ samples, hot, profile }),
  );
  console.log(hot);
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  console.log(
    await page.evaluate(() => ({
      clicks: (window as any).__clicks,
      details: document.querySelector(".detail-panel h2")?.textContent,
      close: !!document.querySelector('[aria-label="Close search"]'),
    })),
  );
  if (
    await page
      .getByRole("button", { name: "Close search", exact: true })
      .count()
  )
    await page
      .getByRole("button", { name: "Close search", exact: true })
      .click();
  console.log(
    await page.evaluate(() => ({
      clicks: (window as any).__clicks,
      details: document.querySelector(".detail-panel h2")?.textContent,
    })),
  );
} finally {
  await browser.close();
}
