import { chromium, expect, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ROOT } from "../server/files";
import type { Session, Snapshot } from "../shared/model";

// Provider and session fixtures exist only in this isolated browser context.
// Production authentication has no test flag, bypass, or fixture account.
const base = process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174";
const output = resolve(ROOT, "artifacts");
await mkdir(output, { recursive: true });
const snapshot: Snapshot = JSON.parse(
  await readFile(resolve(ROOT, "data/runtime/snapshot.json"), "utf8"),
);
const curator =
  snapshot.curators.find((c) => c.name === "Bertrand Armando") ??
  snapshot.curators[0];
const record = `${base}/#curator/${encodeURIComponent(curator.id)}`;
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
});
const errors: string[] = [];
const checks: string[] = [];
function track(page: Page) {
  page.on("pageerror", (e) => errors.push(e.message));
}
async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(output, name) });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
}
async function fixture(invited = true) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  let session: Session = { role: "visitor" };
  let exchanges = 0;
  let moduleReplaced = false;
  await context.route("**/src/auth/PrivyAccess.tsx*", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const reactImport = source.match(
      /from\s+["']([^"']*\/react\.js[^"']*)["']/,
    )?.[1];
    if (!reactImport)
      throw new Error(
        "React module was not found in Vite's transformed login component.",
      );
    const rewritten = source.replace(
      /(["'])[^"']*\/@privy-io_react-auth\.js[^"']*\1/,
      '"/__atlas_auth_fixture__.js"',
    );
    expect(rewritten).not.toBe(source);
    moduleReplaced = true;
    await context.route("**/__atlas_auth_fixture__.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `
      import React from ${JSON.stringify(reactImport)};
      const listeners = new Set();
      let signed = sessionStorage.getItem('atlas.test-provider') === 'yes';
      const change = value => { signed = value; sessionStorage.setItem('atlas.test-provider', value ? 'yes' : 'no'); listeners.forEach(fn => fn()); };
      const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
      const getAccessToken = async () => 'isolated-browser-fixture';
      const logout = async () => change(false);
      export const PrivyProvider = ({children}) => children;
      export const Captcha = () => null;
      export function usePrivy() {
        const authenticated = React.useSyncExternalStore(subscribe, () => signed);
        return {ready:true, authenticated, user:authenticated ? {email:{address:'editor@example.com'}} : null, getAccessToken, logout};
      }
      export function useLoginWithEmail(options) { return {
        sendCode: async ({email}) => { if (email === 'failure@example.com') throw new Error('isolated delivery failure'); },
        loginWithCode: async ({code}) => {
          if (code !== '123456') { options.onError?.(); throw new Error('isolated invalid code'); }
          change(true); options.onComplete?.();
        }
      }; }
      export function useLoginWithOAuth() { return {
        state:{status:'initial'}, initOAuth:async () => {sessionStorage.setItem('atlas.test-provider', 'yes'); location.reload();}
      }; }
    `,
      }),
    );
    await route.fulfill({ response, body: rewritten });
  });
  await context.route("**/api/auth/config", (route) =>
    route.fulfill({
      json: {
        provider: "privy",
        enabled: true,
        appId: "isolated-browser-fixture",
      },
    }),
  );
  await context.route("**/api/session", (route) =>
    route.fulfill({ json: session }),
  );
  await context.route("**/api/reviews", (route) => route.fulfill({ json: [] }));
  await context.route("**/api/auth/privy", async (route) => {
    exchanges++;
    const body = route.request().postDataJSON();
    expect(Object.keys(body)).toEqual(["mode"]);
    expect(route.request().headers().authorization).toBe(
      "Bearer isolated-browser-fixture",
    );
    if (body.mode === "editor" && !invited) {
      await route.fulfill({
        status: 403,
        json: {
          error:
            "This email has not been invited as an Atlas editor. Ask the Atlas owner to grant access, or continue as a curator.",
        },
      });
      return;
    }
    session = {
      role: body.mode,
      userId: "did:privy:browser-fixture",
      displayName: "Atlas editor preview",
      email: "editor@example.com",
      authProvider: "privy",
      privyAppId: "isolated-browser-fixture",
    };
    await route.fulfill({ json: session });
  });
  await context.route("**/api/auth/logout", (route) => {
    session = { role: "visitor" };
    return route.fulfill({ json: session });
  });
  const page = await context.newPage();
  track(page);
  await page.goto(record);
  await expect(
    page.getByRole("button", { name: "Editor sign in", exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await page
    .getByRole("button", { name: "Editor sign in", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeEnabled({ timeout: 60000 });
  expect(moduleReplaced).toBeTruthy();
  return { page, context, exchanges: () => exchanges, session: () => session };
}
try {
  const publicPage = await browser.newPage();
  track(publicPage);
  const modules: string[] = [];
  publicPage.on("request", (request) => modules.push(request.url()));
  await publicPage.goto(record);
  await expect(publicPage.locator(".case-heading h2")).toHaveText(
    curator.name,
    { timeout: 60000 },
  );
  expect(modules.some((url) => /PrivyAccess|@privy-io/.test(url))).toBeFalsy();
  await publicPage
    .getByRole("button", { name: "Editor sign in", exact: true })
    .click();
  const config = await (
    await publicPage.request.get(`${base}/api/auth/config`)
  ).json();
  if (!config.enabled) {
    await expect(
      publicPage.getByText("Email sign-in is being set up", { exact: true }),
    ).toBeVisible();
    await capture(publicPage, "auth-setup-pending.png");
    checks.push(
      "Unconfigured real server displays setup status without granting access",
    );
  }
  await publicPage.close();
  checks.push("Public browsing does not load the Privy SDK");

  const email = await fixture();
  const page = email.page;
  await capture(page, "auth-editor-signin.png");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("failure@example.com");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await expect(page.getByRole("alert")).toContainText("couldn't send a code");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("editor@example.com");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  await page.getByLabel("Verification code", { exact: true }).fill("000000");
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.getByRole("alert")).toContainText("could not be verified");
  await page.getByRole("button", { name: "Change email" }).click();
  await expect(page.getByLabel("Email address", { exact: true })).toHaveValue(
    "editor@example.com",
  );
  await page.getByRole("button", { name: "Continue with email" }).click();
  await capture(page, "auth-email-code.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, "auth-email-mobile.png");
  await page.getByLabel("Verification code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(
    page.getByRole("button", { name: "Write assessment", exact: true }),
  ).toBeEnabled({ timeout: 15000 });
  expect(email.exchanges()).toBe(1);
  expect(email.session().role).toBe("editor");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await capture(page, "auth-editor-workspace.png");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Write assessment", exact: true }),
  ).toBeEnabled({ timeout: 60000 });
  await page.locator(".account-button").click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Write assessment", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Editor sign in", exact: true }),
  ).toBeVisible();
  expect(email.session().role).toBe("visitor");
  await email.context.close();
  checks.push(
    "Email delivery/invalid-code recovery, change email, resend cooldown and phone layout",
  );
  checks.push(
    "One session exchange opens editor tools; reload retains session; sign-out removes editor access",
  );

  const denied = await fixture(false);
  await denied.page
    .getByRole("button", { name: "Continue with Google" })
    .click();
  await expect(denied.page.getByRole("alert")).toContainText(
    "has not been invited",
    { timeout: 60000 },
  );
  expect(denied.session().role).toBe("visitor");
  await expect(
    denied.page.getByRole("button", { name: "Write assessment", exact: true }),
  ).toHaveCount(0);
  await denied.page
    .getByRole("button", { name: "Curator", exact: true })
    .click();
  await denied.page
    .getByRole("button", { name: "Continue as curator", exact: true })
    .click();
  await expect(denied.page.getByRole("dialog")).toHaveCount(0);
  expect(denied.session().role).toBe("curator");
  await denied.context.close();
  checks.push(
    "Uninvited Google account receives no editor access; explicit curator sign-in remains available",
  );

  const google = await fixture();
  await google.page
    .getByRole("button", { name: "Continue with Google" })
    .click();
  await expect(
    google.page.getByRole("button", { name: "Write assessment", exact: true }),
  ).toBeEnabled({ timeout: 60000 });
  expect(google.session().role).toBe("editor");
  expect(google.exchanges()).toBe(1);
  await expect(google.page.locator(".case-heading h2")).toHaveText(
    curator.name,
  );
  expect(
    await google.page.evaluate(() =>
      sessionStorage.getItem("atlas.login-intent"),
    ),
  ).toBeNull();
  await google.context.close();
  checks.push(
    "Google-style full-page return restores editor intent and record; exchange runs once and clears intent",
  );
  expect(errors).toEqual([]);
  await writeFile(
    resolve(output, "auth-validation.json"),
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        checks,
        runtimeErrors: errors,
        provider:
          "Isolated browser fixture; real Google and email delivery require Privy configuration",
      },
      null,
      2,
    ) + "\n",
  );
  for (const check of checks) console.log(`PASS: ${check}`);
} finally {
  await browser.close();
}
