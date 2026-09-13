import { chromium, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import {
  ROOMS,
  PROPS,
  canStand,
  createCollisionGrid,
} from "../src/world/layout";

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox", "--disable-gpu"],
});
const page = await browser.newPage({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1,
});
const errors: string[] = [];
// Diagnostic switch only; normal validation always uses the actual avatar assets.
if (process.env.ATLAS_SKIP_AVATARS === "1")
  await page.route("**/avatars/**", (route) => route.abort());
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.text().startsWith("Campus click:")) console.log(m.text());
});
const grid = createCollisionGrid();
const diagnostic = () =>
  page.evaluate(() => (window as any).__atlasWorld.diagnostics());
const screenPoint = (x: number, y: number) =>
  page.evaluate(
    ({ x, y }) => {
      const c = (window as any).__atlasWorld.cameras.main;
      return {
        x: (x - c.scrollX - c.width / 2) * c.zoom + c.width / 2,
        y: (y - c.scrollY - c.height / 2) * c.zoom + c.height / 2,
      };
    },
    { x, y },
  );
try {
  await page.goto("http://127.0.0.1:5174", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('.phaser-world[data-ready="true"]', {
    timeout: 60000,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    (window as any).__atlasClicks = [];
    document.addEventListener(
      "click",
      (e) => {
        const el = (e.target as Element).closest("button");
        (window as any).__atlasClicks.push({
          label: el?.getAttribute("aria-label"),
          text: el?.textContent?.slice(0, 80),
          x: e.clientX,
          y: e.clientY,
        });
        console.log(
          "Campus click:",
          el?.getAttribute("aria-label"),
          el?.textContent?.slice(0, 50),
        );
      },
      true,
    );
  });
  const initial = await diagnostic();
  console.log("World loaded; checking full viewport and ambient movement.");
  expect(initial.roomCount).toBe(15);
  expect(initial.propCount).toBe(240);
  expect(initial.actors.length).toBeGreaterThan(30);
  expect(await page.locator(".phaser-world canvas").boundingBox()).toEqual({
    x: 0,
    y: 0,
    width: 1920,
    height: 1080,
  });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: "artifacts/campus-desktop.png" });
  // Full-HD coverage is checked above; use the standard laptop viewport for the long flow.
  await page.setViewportSize({ width: 1512, height: 982 });
  const before = await diagnostic();
  await page.waitForTimeout(3000);
  const after = await diagnostic();
  expect(
    after.actors.some(
      (a: any, i: number) =>
        Math.hypot(a.x - before.actors[i].x, a.y - before.actors[i].y) > 2,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Pause curator movement", exact: true })
    .click();
  await page.waitForTimeout(200);
  const paused = await diagnostic();
  await page.waitForTimeout(700);
  expect((await diagnostic()).actors.map((a: any) => [a.x, a.y])).toEqual(
    paused.actors.map((a: any) => [a.x, a.y]),
  );
  await page
    .getByRole("button", { name: "Resume curator movement", exact: true })
    .click();
  // Keyboard movement changes a physical position; typing in search must not.
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
  });
  const start = (await diagnostic()).explorer;
  await page.keyboard.down("s");
  await expect
    .poll(async () => (await diagnostic()).explorer.y - start.y, {
      timeout: 7000,
    })
    .toBeGreaterThan(40);
  await page.keyboard.up("s");
  expect((await diagnostic()).explorer.y - start.y).toBeGreaterThan(40);
  await page
    .getByRole("textbox", { name: "Find a curator or space" })
    .fill("wasd");
  const typing = (await diagnostic()).explorer;
  await page.keyboard.type("wasd");
  await page.waitForTimeout(300);
  expect((await diagnostic()).explorer.x).toBeCloseTo(typing.x, 0);
  expect((await diagnostic()).explorer.y).toBeCloseTo(typing.y, 0);
  await page.getByRole("button", { name: "Clear search", exact: true }).click();
  console.log(
    "Search state after clearing",
    await page.evaluate(() => ({
      query: (
        document.querySelector(
          '[aria-label="Find a curator or space"]',
        ) as HTMLInputElement
      ).value,
      close: !!document.querySelector('[aria-label="Close search"]'),
      hash: location.hash,
    })),
  );
  await page.getByRole("button", { name: "Close search", exact: true }).click();
  console.log("Ambient pause, keyboard movement, and typing isolation passed.");
  // Every space is reachable from the actual travel control.
  for (const room of ROOMS) {
    await page
      .getByRole("combobox", { name: "Travel to a space" })
      .selectOption(room.id);
    await expect(page.locator(".campus-location b")).toHaveText(room.name);
    const d = await diagnostic();
    expect(d.colliding).toBe(false);
    expect(canStand(grid, d.explorer.x, d.explorer.y)).toBe(true);
    console.log(`Travel passed: ${room.name}`);
  }
  await page
    .getByRole("button", { name: "Campus overview", exact: true })
    .click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "artifacts/campus-overview.png" });
  const corners = await page.evaluate(() => {
    const c = (window as any).__atlasWorld.cameras.main;
    return [c.getWorldPoint(0, 0), c.getWorldPoint(c.width, c.height)].map(
      (p) => ({ x: p.x, y: p.y }),
    );
  });
  expect(corners[0].x).toBeGreaterThanOrEqual(-1);
  expect(corners[0].y).toBeGreaterThanOrEqual(-1);
  expect(corners[1].x).toBeLessThanOrEqual(5249);
  expect(corners[1].y).toBeLessThanOrEqual(3201);
  // Click a real proposal-board sprite, then verify the matching data tab.
  const room = ROOMS[0];
  await page
    .getByRole("button", { name: `Locate ${room.name}`, exact: true })
    .focus();
  await page.keyboard.press("Space");
  await expect(page.locator(".campus-location b")).toHaveText(room.name);
  await page.waitForTimeout(300);
  const board = PROPS.find(
    (p) => p.roomId === room.id && p.action === "proposals",
  )!;
  const target = await screenPoint(board.x, board.y - 65);
  await page.mouse.click(target.x, target.y);
  await expect(page.locator(".space-hero h2")).toHaveText(room.name);
  await expect(page.locator(".detail-panel .tabs button.active")).toHaveText(
    "proposals",
  );
  await page.screenshot({ path: "artifacts/campus-proposal-board.png" });
  await page.getByRole("button", { name: "Enter this space" }).click();
  console.log(
    "Overview bounds, keyboard minimap, and proposal-board interaction passed.",
  );
  await expect(
    page.getByRole("complementary", { name: "Details" }),
  ).toHaveCount(0);
  // A long command into a wall must stop at the wall.
  await page.evaluate(() => {
    const w = (window as any).__atlasWorld;
    w.explorer.x = 304;
    w.explorer.y = 592;
    w.explorer.path = [];
    w.follow();
    (document.activeElement as HTMLElement)?.blur();
  });
  await page.keyboard.down("a");
  await page.waitForTimeout(650);
  await page.keyboard.up("a");
  const wall = (await diagnostic()).explorer;
  expect(wall.x).toBeGreaterThan(280);
  expect((await diagnostic()).colliding).toBe(false);
  // Pointer route to a desk target resolves to nearby walkable floor.
  await page.evaluate(() => {
    const w = (window as any).__atlasWorld;
    w.walkTo({ x: 438, y: 516 });
  });
  for (let i = 0; i < 18; i++) {
    await page.waitForTimeout(150);
    expect((await diagnostic()).colliding).toBe(false);
  }
  // Clicking a curator opens their real profile, without a fabricated identity.
  await page
    .getByRole("textbox", { name: "Find a curator or space" })
    .fill("Bertrand Armando");
  await page
    .locator(".search-results button")
    .filter({ hasText: "Bertrand Armando" })
    .click();
  await expect(page.locator(".curator-hero h2")).toHaveText("Bertrand Armando");
  await page.screenshot({ path: "artifacts/campus-curator.png" });
  await page
    .getByRole("button", { name: "Close details", exact: true })
    .click();
  const measured = (await diagnostic()).fps;
  console.log(
    "Collision routes and curator lookup passed; checking mobile controls.",
  );
  // Responsive world coverage and actual mobile movement controls.
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("combobox", { name: "Travel to a space" })
    .selectOption(ROOMS[1].id);
  await page.waitForTimeout(450);
  expect(await page.locator(".phaser-world canvas").boundingBox()).toEqual({
    x: 0,
    y: 0,
    width: 390,
    height: 844,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await expect(
    page.getByRole("group", { name: "Explorer movement controls" }),
  ).toBeVisible();
  const stick = await page.locator(".touch-joystick").boundingBox();
  const mobileStart = (await diagnostic()).explorer;
  await page.mouse.move(
    stick!.x + stick!.width / 2,
    stick!.y + stick!.height - 13,
  );
  await page.mouse.down();
  await expect
    .poll(async () => (await diagnostic()).explorer.y - mobileStart.y, {
      timeout: 7000,
    })
    .toBeGreaterThan(20);
  await page.mouse.up();
  expect((await diagnostic()).explorer.y).toBeGreaterThan(mobileStart.y + 20);
  await page.screenshot({ path: "artifacts/campus-mobile.png" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(200);
  const reduced = await diagnostic();
  await page.waitForTimeout(500);
  expect((await diagnostic()).actors.map((a: any) => [a.x, a.y])).toEqual(
    reduced.actors.map((a: any) => [a.x, a.y]),
  );
  expect(errors).toEqual([]);
  await writeFile(
    "artifacts/campus-validation.json",
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        rooms: 15,
        props: 240,
        actors: initial.actors.length,
        measuredHeadlessFps: Math.round(measured),
        errors,
        checks: [
          "full viewport",
          "ambient movement",
          "pause and resume",
          "keyboard movement",
          "typing isolation",
          "all 15 room travel controls",
          "proposal board interaction",
          "walls and path collision",
          "curator identity lookup",
          "mobile movement",
          "reduced motion",
        ],
      },
      null,
      2,
    ),
  );
  console.log(
    `Campus browser checks passed: 15 rooms, ${initial.actors.length} curator representations, keyboard/pointer/touch movement, boards, collision, responsive canvas, reduced motion. Headless sample: ${Math.round(measured)} FPS.`,
  );
} catch (error) {
  await page
    .screenshot({ path: "artifacts/campus-check-failure.png" })
    .catch(() => {});
  console.error(
    JSON.stringify(
      await page
        .evaluate(() => {
          const w = (window as any).__atlasWorld,
            d = w?.diagnostics();
          return {
            ready: d?.ready,
            explorer: d?.explorer,
            fps: d?.fps,
            keys: w?.keys ? [...w.keys] : [],
            focus: document.activeElement?.tagName,
            blocked: w?.dataModel.blocked,
            clicks: (window as any).__atlasClicks,
          };
        })
        .catch(() => ({})),
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser.close();
}
