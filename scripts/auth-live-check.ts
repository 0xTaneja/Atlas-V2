import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ROOT } from "../server/files";

// Read-only provider readiness check: never submits an email, OAuth login,
// password, or review. Only public configuration and sanitized statuses are saved.
const base = process.env.ATLAS_PREVIEW_URL || "http://localhost:5174";
const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const providerResponses: { host: string; path: string; status: number }[] = [];
  const providerConfig: Record<string, unknown>[] = [];
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.name));
  page.on("response", async response => {
    const url = new URL(response.url());
    if (url.hostname !== "auth.privy.io" || !/^\/api\/v1\/apps\/[^/]+$/.test(url.pathname)) return;
    providerResponses.push({ host: url.hostname, path: url.pathname, status: response.status() });
    if (!/\/apps\/[^/]+$/.test(url.pathname) || !response.ok()) return;
    try {
      const data = await response.json();
      const allowed = ["email_auth", "google_oauth"];
      providerConfig.push(Object.fromEntries(Object.entries(data).filter(([key]) => allowed.includes(key))));
    } catch { /* A non-JSON public response does not expose provider content. */ }
  });
  const config = await (await page.request.get(`${base}/api/auth/config`)).json();
  expect(config.enabled).toBe(true);
  expect(config.provider).toBe("privy");
  // The bare URL is the landing page; the workspace holds the account button.
  await page.goto(`${base}/#activity`);
  await expect(page.locator(".account-button")).toBeVisible({ timeout: 60000 });
  await page.locator(".account-button").click();
  await page.getByRole("button", { name: "Editor", exact: true }).click();
  await expect(page.getByRole("button", { name: "Continue with Google", exact: true })).toBeEnabled({ timeout: 60000 });
  await expect(page.getByRole("button", { name: "Continue with email", exact: true })).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(output, "auth-live-signin.png") });
  expect(runtimeErrors).toEqual([]);
  const result = { checkedAt: new Date().toISOString(), liveProvider: true, signInControlsReady: true, providerResponses, providerConfig, runtimeErrors, limit: "No email or Google authorization was submitted; account sign-in remains a user action." };
  await writeFile(resolve(output, "auth-live-validation.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
