import { chromium, expect } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Snapshot } from "../shared/model";
import { ROOT } from "../server/files";

const snapshot = JSON.parse(
  await readFile(resolve(ROOT, "data/runtime/snapshot.json"), "utf8"),
) as Snapshot;
const base = process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174";
const paths = [
  ...new Set(
    snapshot.curators
      .filter((c) => c.avatarSource?.status === "available")
      .map((c) => c.avatar),
  ),
];
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox"],
});
const failures: string[] = [];
const errors: string[] = [];
const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await expect(page.locator(".people-directory")).toBeVisible({
    timeout: 60000,
  });
  const report = await page.evaluate(async (paths) => {
    const urls = paths.flatMap((path) => [
      path,
      path.replace("/avatars/", "/avatars-small/") + ".webp",
    ]);
    let next = 0;
    const failed: string[] = [];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (next < urls.length) {
          const url = urls[next++];
          const image = new Image();
          image.src = url;
          try {
            await image.decode();
            if (!image.naturalWidth || !image.naturalHeight) failed.push(url);
          } catch {
            failed.push(url);
          }
          image.src = "";
        }
      }),
    );
    return { urlsChecked: urls.length, failed };
  }, paths);
  failures.push(...report.failed);
  expect(failures).toEqual([]);
  const person = snapshot.curators.find(
    (c) => c.name === "Fawaz Nadeem" && c.directory === "listed",
  )!;
  expect(person.avatarSource?.status).toBe("available");
  const search = page.getByRole("textbox", {
    name: "Search curators",
    exact: true,
  });
  await search.fill(person.name);
  const card = page
    .locator(".person-card")
    .filter({ has: page.locator("strong", { hasText: person.name }) });
  await expect(card).toHaveCount(1);
  const avatar = card.locator(".avatar");
  await expect(avatar.locator("img")).toHaveCSS("opacity", "1");
  expect(
    await avatar
      .locator("img")
      .evaluate((i: HTMLImageElement) => i.naturalWidth > 0),
  ).toBe(true);
  await page.screenshot({
    path: resolve(output, "avatar-refreshed.png"),
    fullPage: true,
  });
  const thumbnail =
    person.avatar.replace("/avatars/", "/avatars-small/") + ".webp";
  await page.route("**" + thumbnail, (route) => route.abort());
  await page.reload();
  await search.fill(person.name);
  await expect(avatar.locator("img")).toHaveAttribute("src", person.avatar);
  await expect(avatar.locator("img")).toHaveCSS("opacity", "1");
  expect(
    await avatar
      .locator("img")
      .evaluate((i: HTMLImageElement) => i.naturalWidth > 0),
  ).toBe(true);
  await page.route("**" + person.avatar, (route) => route.abort());
  await page.reload();
  await search.fill(person.name);
  await expect(avatar.locator("img")).toHaveCount(0);
  await expect(avatar).toHaveAttribute(
    "title",
    "The avatar image could not be loaded.",
  );
  await expect(avatar).toContainText("FN");
  const absent = snapshot.curators.find(
    (c) => c.directory === "listed" && c.avatarSource?.status === "none",
  )!;
  await search.fill(absent.name);
  const absentCard = page
    .locator(".person-card")
    .filter({ has: page.locator("strong", { hasText: absent.name }) })
    .first();
  await expect(absentCard.locator(".avatar img")).toHaveCount(0);
  await expect(absentCard.locator(".avatar")).toHaveAttribute(
    "title",
    absent.avatarSource!.detail,
  );
  expect(errors).toEqual([]);
  const result = {
    checkedAt: new Date().toISOString(),
    recordsWithCurrentGeoImage: snapshot.curators.filter(
      (c) => c.avatarSource?.status === "available",
    ).length,
    uniqueImages: paths.length,
    ...report,
    thumbnailFallbackPassed: true,
    failedImageInitialsPassed: true,
    confirmedAbsencePassed: true,
    pageErrors: errors,
  };
  await writeFile(
    resolve(output, "avatar-validation.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
