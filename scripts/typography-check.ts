import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ROOT } from "../server/files";

const base = process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174";
const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.addInitScript("window.__name = value => value;");
const checks: unknown[] = [];
try {
  await page.goto(base);
  await expect(page.locator(".people-grid")).toBeVisible({ timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  const inspectText = () => page.evaluate(() => {
    const selectors = [
      ".case-heading h2",
      ".case-heading p",
      ".person-heading strong",
      ".person-heading .topic-tag",
      ".person-open > p",
      ".person-activity",
      ".person-footer > button",
      ".queue-nav button.active",
      ".case-entry strong",
      ".case-entry small",
      ".queue-bottom .text-link",
      ".people-caption",
      ".secondary",
      ".pulse-intro h3",
      ".pulse-intro p",
      ".pulse-freshness",
      ".ribbon-readout > span",
      ".ribbon-dates",
      ".story-event strong",
      ".story-event small",
      ".story-section-heading h3",
      ".story-section-heading .product-eyebrow",
      ".story-context .product-eyebrow",
      ".story-space strong",
      ".story-space small",
      ".story-peer strong",
      ".story-peer small",
      ".story-rhythm-heading .product-eyebrow",
      ".story-rhythm-heading > span",
      ".context-section p",
    ];
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    const rgba = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).map((v) => v / 255);
    };
    const blend = (front: number[], back: number[]) => [
      ...front
        .slice(0, 3)
        .map((v, i) => v * front[3] + back[i] * (1 - front[3])),
      1,
    ];
    const luminance = (rgb: number[]) =>
      rgb
        .slice(0, 3)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce(
          (sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i],
          0,
        );
    return selectors.flatMap((selector) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element || !element.getClientRects().length) return [];
      const chain: Element[] = [];
      for (let p: Element | null = element; p; p = p.parentElement)
        chain.unshift(p);
      let background = [1, 1, 1, 1];
      for (const ancestor of chain)
        background = blend(
          rgba(getComputedStyle(ancestor).backgroundColor),
          background,
        );
      const style = getComputedStyle(element);
      const foreground = blend(rgba(style.color), background);
      const fg = luminance(foreground),
        bg = luminance(background);
      const contrast = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      const size = parseFloat(style.fontSize);
      const minimum =
        size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)
          ? 3
          : 4.5;
      return [
        {
          selector,
          font: style.fontFamily,
          size,
          weight: style.fontWeight,
          contrast: +contrast.toFixed(2),
          minimum,
        },
      ];
    });
  });
  const textAudit = await inspectText();
  checks.push({ desktopText: textAudit });
  for (const text of textAudit)
    expect(
      text.contrast,
      `${text.selector} text contrast`,
    ).toBeGreaterThanOrEqual(text.minimum);
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
    { width: 640, height: 480 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(base);
    await expect(page.locator(".people-grid")).toBeVisible({ timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      appbarTop: document.querySelector(".appbar")!.getBoundingClientRect().top,
      scrollY,
    }));
    checks.push({ viewport, layout });
    expect(layout.scrollWidth).toBeLessThanOrEqual(viewport.width + 1);
    expect(layout.appbarTop).toBeGreaterThanOrEqual(0);
    if (viewport.width === 390)
      await page.screenshot({
        path: resolve(output, "typography-mobile-directory.png"),
      });
  }
  await page.setViewportSize({width:1600,height:1000});
  await page.goto(base);
  await page.locator(".person-open").first().click();
  await expect(page.locator(".contribution-story")).toBeVisible();
  await page.emulateMedia({reducedMotion:"reduce"});
  const profileText = await inspectText();
  checks.push({profileText});
  for (const text of profileText) expect(text.contrast,`${text.selector} text contrast`).toBeGreaterThanOrEqual(text.minimum);
  await writeFile(
    resolve(output, "typography-validation.json"),
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        checks,
        scope:
          "Representative rendered text contrast and directory layout; not a complete accessibility audit.",
      },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify(checks));
} finally {
  await browser.close();
}
