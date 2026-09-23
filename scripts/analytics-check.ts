import { chromium, expect as baseExpect, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  blankAnnotation,
  tierForRating,
  type Activity,
  type Annotation,
  type Snapshot,
} from "../shared/model";
import { emptyReview } from "../shared/trace";

// All API responses are isolated fixtures. This check never changes a real review.
const expect = baseExpect.configure({ timeout: 30000 });
const output = resolve("artifacts/analytics");
await mkdir(output, { recursive: true });
const now = Date.now(),
  at = (days: number) => new Date(now - days * 86400000).toISOString();
const names = [
  "Maya Chen",
  "Alex Rivera",
  "Sam Patel",
  "Ava Morgan",
  "Leo Costa",
  "Nina Park",
  "Noah Reed",
  "Aria Stone",
];
const snapshot: Snapshot = {
  version: 2,
  network: "TESTNET",
  fetchedAt: at(0),
  syncErrors: [],
  coverage: [
    {
      source: "Published edits",
      state: "partial",
      detail:
        "Isolated browser fixture. Historical source coverage is partial.",
    },
  ],
  curators: names.map((name, i) => ({
    id: `person-${i}`,
    accountIds: [`account-${i}`],
    legacyIds: [],
    name,
    description:
      "Researching shared knowledge and contributing to the Geo community.",
    avatar: "",
    skills:
      i === 0
        ? [
            "Research",
            "Writing",
            "Data analysis",
            "Debate",
            "Community building",
            "Software engineering",
            "Very long multidisciplinary research methodology",
            "Design",
          ]
        : [i % 2 ? "Design" : "Research"],
    identity: "resolved",
    directory: "listed",
    profileContext: {
      source: "Original Atlas",
      topic: "Knowledge",
      links: [
        {
          platform: "x",
          url: `https://x.com/fixture${i}`,
          ...(i % 2 ? {} : { followers: 1200 + i * 200 }),
        },
      ],
    },
  })),
  spaces: ["Science", "Technology", "Culture"].map((name, i) => ({
    id: `space-${i}`,
    name,
    kind: "canonical",
    color: ["#527c75", "#927d63", "#7e79a3"][i],
    description: `${name} community`,
    memberCount: 8,
    editorCount: 2,
  })),
  memberships: names.map((_, i) => ({
    accountId: `account-${i}`,
    spaceId: `space-${i % 3}`,
    role: "member",
  })),
  activities: [],
  proposals: [
    {
      id: "proposal-open",
      accountId: "account-0",
      spaceId: "space-0",
      name: "Expand the scientific research collection",
      version: 2,
      createdAt: at(4),
      executedAt: null,
      unexecutableAt: null,
      startsAt: at(3),
      endsAt: at(-3),
      mode: "MAJORITY",
      yes: "4",
      no: "1",
      abstain: "0",
      actions: [{ type: "Publish", targetId: "collection", contentUri: null }],
    },
    {
      id: "proposal-done",
      accountId: "account-1",
      spaceId: "space-1",
      name: "Improve technology source coverage",
      version: 1,
      createdAt: at(40),
      executedAt: at(36),
      unexecutableAt: null,
      startsAt: at(39),
      endsAt: at(37),
      mode: "MAJORITY",
      yes: "6",
      no: "0",
      abstain: "1",
      actions: [],
    },
  ],
};
snapshot.curators.push({
  id: "archived-automation",
  accountIds: ["bot-account"],
  name: "Web Knowledge",
  directory: "archived",
  identity: "resolved",
  legacyIds: [],
  description: "Archived automation fixture",
  avatar: "",
  skills: [],
});
const ages = [
  [180, 172, 150, 122, 96, 62, 3, 2, 1],
  [50, 42, 20, 1],
  [150, 140, 120],
  [4, 3, 1],
  [180, 171, 30, 12, 1],
  [100, 95, 25],
  [8, 1],
  [120, 100],
];
ages.forEach((dates, i) =>
  dates.forEach((age, j) =>
    snapshot.activities.push({
      id: `event-${i}-${j}`,
      sourceId: `edit-${i}-${j}`,
      accountId: `account-${i}`,
      spaceId: `space-${j % 3}`,
      kind:
        i === 0 && j === 7
          ? "debate"
          : j % 4 === 1
            ? "governance-vote"
            : "edit",
      occurredAt: at(age),
      title:
        i === 0 && j === 7
          ? "Recorded a community debate"
          : [
              "Updated research sources",
              "Voted on a community proposal",
              "Published new knowledge relationships",
            ][j % 3],
      attribution: "source",
    } as Activity),
  ),
);
snapshot.activities.find(
  (e) => e.accountId === "account-0" && e.occurredAt === at(1),
)!.workTypes = ["injection", "dataset"];
snapshot.memberships.push({
  accountId: "account-0",
  spaceId: "space-0",
  role: "editor",
});
snapshot.communityCalls = [
  {
    id: "call-occurrence-0",
    spaceId: "space-0",
    seriesId: "call-series-0",
    eventIds: ["call-event-0"],
    name: "Science weekly community call",
    startsAt: at(7),
    checkedAt: at(0),
    state: "available",
    ended: true,
    attendees: [
      {
        accountId: "account-0",
        firstJoinedAt: at(7),
        lastLeftAt: at(7 - 1 / 24),
        sessionCount: 2,
      },
    ],
  },
];
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.ATLAS_BROWSER_EXECUTABLE,
  args: ["--no-sandbox"],
});
const base = process.env.ATLAS_PREVIEW_URL || "http://127.0.0.1:5174";
const errors: string[] = [];
let editor = false,
  failSave = false;
const reviews = new Map<string, Annotation>();
async function setup(page: Page, source = snapshot) {
  let failedNextPage = false;
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api", "");
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (path === "/world") return json(source);
    if (path.endsWith("/content")) {
      const next = new URL(route.request().url()).searchParams.has("cursor");
      if (next && !failedNextPage) {
        failedNextPage = true;
        return json({ error: "Geo is temporarily unavailable." }, 502);
      }
      return json({
        proposalId: "proposal-open",
        spaceId: "space-0",
        version: 2,
        status: "ACTIVE",
        fetchedAt: at(0),
        pagination: {
          cursor: next ? null : "next-page",
          hasMore: !next,
          totalEntities: 2,
        },
        entities: [
          {
            entityId: next ? "next-entity" : "research-entity",
            name: next ? "Additional sources" : "Research collection",
            values: [
              {
                propertyId: "description",
                propertyName: "Description",
                spaceId: "space-0",
                type: "TEXT",
                before: "Original sources",
                after: "Expanded peer-reviewed sources",
              },
            ],
            relations: [],
            blocks: [],
          },
        ],
      });
    }
    if (path === "/health") return json({ database: "ready" });
    if (path === "/session")
      return json(
        editor
          ? {
              role: "editor",
              userId: "fixture-editor",
              displayName: "Review editor",
              authProvider: "wallet",
            }
          : { role: "visitor" },
      );
    if (path === "/auth/config")
      return json({ provider: "wallet", configured: true });
    if (path === "/auth/logout") {
      editor = false;
      return json({ role: "visitor" });
    }
    if (path === "/reviews") return json(editor ? [...reviews.values()] : []);
    if (path.endsWith("/audit")) return json([]);
    if (path.startsWith("/reviews/") && route.request().method() === "PUT") {
      if (failSave)
        return json(
          {
            error: "Another editor changed this record. Reload before saving.",
          },
          409,
        );
      const id = decodeURIComponent(path.slice("/reviews/".length)),
        fields = route.request().postDataJSON();
      const saved = {
        ...blankAnnotation(id),
        ...fields,
        tier: tierForRating(fields.rating),
        revision: fields.revision + 1,
        updatedAt: at(0),
        updatedBy: "fixture-editor",
      } as Annotation;
      reviews.set(id, saved);
      return json(saved);
    }
    return json({ error: `Unexpected fixture request ${path}` }, 404);
  });
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
}
async function capture(page: Page, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    );
  });
  await fits(page);
  await page.screenshot({
    path: resolve(output, `${name}.png`),
    fullPage: true,
  });
}
async function tab(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Activity insights" })
    .getByRole("button", { name, exact: true })
    .click();
}
async function checkProfileActivity(page: Page) {
  await page
    .getByRole("button", { name: "Evidence list", exact: true })
    .click();
  const canvas = page.locator(".activity-workbench .canvas-area");
  await canvas.evaluate((e) => {
    e.scrollTop = 0;
  });
  const bar = (await page.locator(".canvas-topbar").boundingBox())!;
  const feed = (await page.locator(".activity-list").boundingBox())!;
  const footer = (await page.locator(".scope-message").boundingBox())!;
  expect(feed.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  expect(footer.y).toBeGreaterThanOrEqual(feed.y + feed.height - 1);
  const surfaces = await canvas.evaluate((e) => {
    const colors = [".canvas-topbar", ".activity-list", ".scope-message"].map(
      (selector) =>
        getComputedStyle(e.querySelector(selector)!).backgroundColor,
    );
    return {
      background: getComputedStyle(e).backgroundColor,
      toolbar: colors[0],
      list: colors[1],
      footer: colors[2],
    };
  });
  expect(surfaces.toolbar).toBe(surfaces.background);
  for (const color of [surfaces.list, surfaces.footer])
    expect([surfaces.background, "rgba(0, 0, 0, 0)"]).toContain(color);
  // Keyboard focus can reach the last visible record; it is contained by the
  // scrollable canvas instead of spilling out of an absolutely positioned box.
  await page.locator(".activity-list .reader-event").last().focus();
  await expect(
    page.locator(".activity-list .reader-event").last(),
  ).toBeInViewport();
  await canvas.evaluate((e) => {
    e.scrollTop = 0;
  });
}
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  await setup(page);
  await page.goto(`${base}/#curators`);
  await expect(page.getByLabel("Sort curators")).toBeVisible();
  await page.goto(`${base}/#activity`);
  await expect(page.locator(".intelligence-workspace")).toBeVisible();
  await expect(page.getByLabel("Activity time window")).toHaveValue("90");
  await expect(page.locator(".community-pulse")).toBeVisible();
  await expect(
    page
      .getByLabel("Analytics person")
      .locator("option")
      .filter({ hasText: "Web Knowledge" }),
  ).toHaveCount(0);
  await capture(page, "activity-desktop");
  await page
    .getByLabel("Analytics person", { exact: true })
    .selectOption("person-0");
  await page.getByLabel("Analytics contribution type").selectOption("debate");
  await expect(page.locator(".person-focus")).toContainText("Maya Chen");
  await expect(page.locator(".insight-sources > article")).toHaveCount(1);
  await capture(page, "person-debate-filter");
  await page
    .getByRole("button", { name: /^Open source:/ })
    .first()
    .click();
  await expect(
    page.getByRole("complementary", { name: "Source record reader" }),
  ).toContainText("Recorded an edit to a Geo debate");
  await page.keyboard.press("Escape");
  await page
    .getByLabel("Analytics person", { exact: true })
    .selectOption("person-1");
  await expect(page.locator(".insight-sources > article")).toHaveCount(0);
  await page
    .getByLabel("Analytics person", { exact: true })
    .selectOption("all");
  await page.getByLabel("Analytics contribution type").selectOption("all");
  await page.getByLabel("Activity time window").selectOption("180");
  await page.getByLabel("Activity time window").selectOption("0");
  await expect(page.locator(".analytics-definitions")).toContainText("90");
  await page.getByLabel("Activity time window").selectOption("90");
  await tab(page, "What changed?");
  await expect(page.locator(".change-card").first()).toBeVisible();
  await page
    .getByRole("button", { name: "Inspect contributions" })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("button", { name: /^Open source:/ })
    .first()
    .click();
  await expect(
    page.getByRole("complementary", { name: "Source record reader" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  if (await page.getByRole("dialog").count())
    await page.keyboard.press("Escape");
  await capture(page, "changes-desktop");
  await expect(
    page.getByRole("button", { name: "Retention", exact: true }),
  ).toHaveCount(0);
  await tab(page, "Milestones");
  await expect(page.locator(".milestone-feed")).toBeVisible();
  await tab(page, "Governance");
  await expect(
    page.getByRole("link", { name: "Open proposal" }).first(),
  ).toHaveAttribute(
    "href",
    "https://www.geobrowser.io/space/space-0/governance?proposalId=proposal-open",
  );
  await capture(page, "governance-desktop");
  await page.getByLabel("Governance proposal state").selectOption("Executed");
  await expect(page.locator(".governance-register > article")).toHaveCount(1);
  await page.getByLabel("Governance proposal state").selectOption("all");
  await tab(page, "Space health");
  await capture(page, "health-desktop");
  await page.getByLabel("Analytics space").selectOption("space-1");
  await page
    .getByLabel("Analytics person", { exact: true })
    .selectOption("person-0");
  await page.getByRole("button", { name: "Save view", exact: true }).click();
  await page.getByLabel("Name this view").fill("Technology weekly");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  await page
    .getByRole("button", { name: "Technology weekly", exact: true })
    .click();
  await expect(page.getByLabel("Analytics space")).toHaveValue("space-1");
  await expect(
    page.getByLabel("Analytics person", { exact: true }),
  ).toHaveValue("person-0");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export comparison" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "People", exact: true })
    .click();
  await expect(page.getByLabel("Filter curator activity")).toHaveValue(
    "observed",
  );
  await expect(page.getByLabel("Sort curators")).toHaveValue("recent");
  await expect(page.getByLabel("Filter by activity tag")).toBeVisible();
  await expect(page.locator(".community-pulse")).toHaveCount(0);
  await page.getByLabel("Sort curators").selectOption("followers:x:desc");
  await expect(page.locator(".follower-counts").first()).toContainText(
    "GitHub",
  );
  await expect(page.locator(".follower-counts").first()).toContainText(
    "LinkedIn",
  );
  const descendingFirst = await page
    .locator(".person-heading strong")
    .first()
    .innerText();
  await page.getByLabel("Sort curators").selectOption("followers:x:asc");
  expect(
    await page.locator(".person-heading strong").first().innerText(),
  ).not.toBe(descendingFirst);
  await page
    .getByLabel("Filter by activity tag")
    .selectOption("active-injection");
  await expect(page.locator(".person-card")).toHaveCount(1);
  await expect(page.locator(".activity-summary .auto-status")).toHaveCount(1);
  await expect(
    page.locator(".activity-tags").getByLabel("Active S1", { exact: true }),
  ).toHaveText("S1");
  await expect(
    page
      .locator(".activity-tags")
      .getByLabel("Active injection", { exact: true }),
  ).toHaveText("Injection");
  await page
    .getByRole("button", {
      name: "Explain activity for Maya Chen",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Activity details" }),
  ).toContainText("Active injection");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", {
      name: "Explain activity for Maya Chen",
      exact: true,
    }),
  ).toBeFocused();
  await page
    .getByLabel("Filter by activity tag")
    .selectOption("active-community-calls");
  await expect(page.locator(".person-card")).toHaveCount(1);
  await expect(
    page
      .locator(".activity-tags")
      .getByLabel("Active community calls", { exact: true }),
  ).toHaveText("Community calls");
  await page
    .getByRole("button", {
      name: "Explain activity for Maya Chen",
      exact: true,
    })
    .click();
  const attendanceDialog = page.getByRole("dialog", {
    name: "Activity details",
  });
  await expect(attendanceDialog).toContainText("1 community call");
  await expect(
    attendanceDialog.getByRole("link", {
      name: "Science weekly community call",
    }),
  ).toHaveAttribute(
    "href",
    "https://www.geobrowser.io/space/space-0/call-event-0",
  );
  await expect(
    attendanceDialog.getByRole("link", { name: "View Geo attendance record" }),
  ).toHaveAttribute("href", /\/attendees\/space-0\/call-series-0\/\d+$/);
  await capture(page, "community-call-evidence");
  await page.keyboard.press("Escape");
  await page.getByLabel("Filter by activity tag").selectOption("");
  await capture(page, "people-desktop");
  await page.getByRole("button", { name: "Curator list", exact: true }).click();
  await capture(page, "people-list-desktop");
  await page
    .getByRole("button", { name: "Curator cards", exact: true })
    .click();
  await page.goto(`${base}/#spaces`);
  await page.locator(".space-card").first().click();
  const spaceDialog = page.getByRole("dialog", { name: "Space record" });
  await expect(spaceDialog).toBeVisible();
  expect((await spaceDialog.boundingBox())!.width).toBeGreaterThan(900);
  await spaceDialog.getByRole("tab", { name: "Editors", exact: true }).click();
  await expect(spaceDialog.locator(".roster")).toContainText("Maya Chen");
  await capture(page, "space-editors-desktop");
  await spaceDialog
    .getByRole("tab", { name: "Proposals", exact: true })
    .click();
  await spaceDialog.locator(".compact-proposals button").first().click();
  const proposalDialog = page.getByRole("dialog", { name: "Proposal record" });
  await expect(proposalDialog.locator(".proposal-reader")).toContainText(
    "Expanded peer-reviewed sources",
  );
  await expect(proposalDialog.locator(".change-before")).toContainText(
    "Original sources",
  );
  await proposalDialog
    .getByRole("button", { name: /Load more changes/ })
    .click();
  await expect(proposalDialog.getByRole("alert")).toContainText(
    "temporarily unavailable",
  );
  await expect(proposalDialog.locator(".changed-entity")).toHaveCount(1);
  await proposalDialog
    .getByRole("button", { name: "Retry", exact: true })
    .click();
  await expect(proposalDialog.locator(".changed-entity")).toHaveCount(2);
  await capture(page, "proposal-data-desktop");
  await page.keyboard.press("Escape");

  await page.goto(`${base}/#curator/person-0`);
  await expect(page.locator(".case-heading h2")).toHaveText("Maya Chen");
  await expect(page.getByText("Shared spaces", { exact: true })).toHaveCount(0);
  await capture(page, "profile-overview");
  const rhythmColors = await page.evaluate(() => ({
    background: getComputedStyle(document.querySelector(".story-rhythm")!)
      .backgroundColor,
    foregrounds: [
      ".story-rhythm-heading h3 > strong",
      ".story-rhythm-heading .product-eyebrow",
      ".story-rhythm .ribbon-readout > span",
      ".story-rhythm .ribbon-dates",
    ].map(
      (selector) => getComputedStyle(document.querySelector(selector)!).color,
    ),
  }));
  const luminance = (color: string) => {
    const channels = color
      .match(/[\d.]+/g)!
      .slice(0, 3)
      .map(Number)
      .map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const background = luminance(rhythmColors.background);
  for (const color of rhythmColors.foregrounds) {
    const text = luminance(color);
    expect(
      (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05),
    ).toBeGreaterThanOrEqual(4.5);
  }
  await page
    .getByRole("button", { name: "Curator milestones", exact: true })
    .click();
  await expect(page.locator(".curator-milestones")).toContainText(
    "Three contribution days",
  );
  await expect(page.locator(".community-network")).toHaveCount(0);
  await capture(page, "profile-milestones");
  const toolbar = (await page.locator(".canvas-topbar").boundingBox())!;
  const milestones = (await page.locator(".curator-milestones").boundingBox())!;
  expect(milestones.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height - 1);
  await checkProfileActivity(page);
  await capture(page, "profile-activity");
  await expect(
    page.getByRole("button", { name: "Personal graph", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Write assessment", exact: true }),
  ).toHaveCount(0);

  editor = true;
  await page.reload();
  await expect(
    page.locator(".queue-list").getByText("Web Knowledge", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Curator milestones", exact: true })
    .click();
  await page.locator(".curator-milestones button").first().click();
  await page
    .getByRole("button", { name: "Save to review", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Write assessment", exact: true })
    .click();
  const assessment = page.getByRole("dialog", { name: "Write assessment" });
  await expect(assessment.locator(".review-citation")).toHaveCount(1);
  await assessment
    .getByLabel("Your assessment")
    .fill("Investigate the recent contribution pattern with the space team.");
  await assessment
    .getByLabel("Team", { exact: true })
    .selectOption("s1-curator");
  await assessment
    .getByRole("button", { name: "Rate 4 out of 5 stars" })
    .click();
  await assessment
    .getByText("Follow-up ownership & timing", { exact: true })
    .click();
  await assessment.getByLabel("Review owner").fill("Space team");
  await assessment.getByLabel("Review priority").selectOption("urgent");
  await assessment.getByLabel("Review due date").fill("2026-10-01");
  await assessment
    .getByLabel("Follow-up reason")
    .fill("Discuss research coverage at the next review.");
  await capture(page, "editor-follow-up");
  failSave = true;
  await assessment.getByRole("button", { name: "Keep for follow-up" }).click();
  await expect(assessment).toContainText("Another editor changed");
  await expect(assessment.getByLabel("Review owner")).toHaveValue("Space team");
  failSave = false;
  await assessment.getByRole("button", { name: "Keep for follow-up" }).click();
  await expect(
    page.getByRole("dialog", { name: "Saved assessment" }),
  ).toBeVisible();
  expect(reviews.get("person-0")?.tier).toBe("gold");
  expect(reviews.get("person-0")?.review?.citations).toHaveLength(1);
  expect(reviews.get("person-0")?.review?.workflow?.dueAt).toBe(
    "2026-10-01T23:59:59.000Z",
  );
  await page.keyboard.press("Escape");
  await page.reload();
  await page
    .getByRole("button", { name: "Write assessment", exact: true })
    .click();
  await expect(assessment.getByLabel("Review owner")).toHaveValue("Space team");
  await assessment.getByLabel("Team", { exact: true }).selectOption("debater");
  await assessment.getByRole("button", { name: "Keep for follow-up" }).click();
  await page.keyboard.press("Escape");
  expect(reviews.get("person-0")?.internalRole).toBe("debater");
  editor = false;
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Write assessment", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Space team", { exact: true })).toHaveCount(0);

  for (const width of [390, 320]) {
    const mobile = await browser.newPage({
      viewport: { width, height: 844 },
      reducedMotion: "reduce",
    });
    await setup(mobile);
    await mobile.goto(`${base}/#activity`);
    await expect(mobile.locator(".intelligence-workspace")).toBeVisible();
    await capture(mobile, `activity-mobile-${width}`);
    for (const label of ["What changed?", "Governance", "Space health"]) {
      await tab(mobile, label);
      await fits(mobile);
    }
    await capture(mobile, `health-mobile-${width}`);
    await mobile.goto(`${base}/#curators`);
    await expect(mobile.getByLabel("Filter by activity tag")).toBeVisible();
    await capture(mobile, `people-mobile-${width}`);
    await mobile
      .getByLabel("Filter by activity tag")
      .selectOption("active-community-calls");
    await mobile
      .getByRole("button", {
        name: "Explain activity for Maya Chen",
        exact: true,
      })
      .click();
    await expect(
      mobile.getByRole("dialog", { name: "Activity details" }),
    ).toContainText("Science weekly community call");
    await capture(mobile, `community-call-evidence-mobile-${width}`);
    await mobile.keyboard.press("Escape");
    await mobile.getByLabel("Filter by activity tag").selectOption("");
    await mobile
      .getByRole("button", { name: "Curator list", exact: true })
      .click();
    await capture(mobile, `people-list-mobile-${width}`);
    await mobile.goto(`${base}/#spaces`);
    await mobile.locator(".space-card").first().click();
    await mobile.getByRole("tab", { name: "Editors", exact: true }).click();
    await capture(mobile, `space-editors-mobile-${width}`);
    await mobile.getByRole("tab", { name: "Proposals", exact: true }).click();
    await mobile.locator(".compact-proposals button").first().click();
    await expect(mobile.locator(".proposal-reader")).toContainText(
      "Expanded peer-reviewed sources",
    );
    await capture(mobile, `proposal-data-mobile-${width}`);
    await mobile.keyboard.press("Escape");
    await mobile.goto(`${base}/#curator/person-0`);
    await mobile
      .getByRole("button", { name: "Curator milestones", exact: true })
      .click();
    await capture(mobile, `milestones-mobile-${width}`);
    const bar = (await mobile.locator(".canvas-topbar").boundingBox())!;
    const timeline = (await mobile
      .locator(".curator-milestones")
      .boundingBox())!;
    expect(timeline.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
    await checkProfileActivity(mobile);
    await capture(mobile, `profile-activity-mobile-${width}`);
    await expect(
      mobile.getByRole("button", { name: "Personal graph", exact: true }),
    ).toHaveCount(0);
    await mobile.close();
  }
  try {
    const real = JSON.parse(
      await readFile(resolve("data/runtime/snapshot.json"), "utf8"),
    ) as Snapshot;
    const realPage = await browser.newPage({
      viewport: { width: 1600, height: 1000 },
    });
    await setup(realPage, real);
    await realPage.goto(`${base}/#activity`);
    await expect(realPage.locator(".intelligence-workspace")).toBeVisible();
    await capture(realPage, "activity-local-snapshot");
    await expect(
      realPage
        .getByLabel("Analytics person")
        .locator("option")
        .filter({ hasText: "Web Knowledge" }),
    ).toHaveCount(0);

    await realPage.goto(`${base}/#curators`);
    await realPage.getByLabel("Search curators").fill("Web Knowledge");
    await expect(
      realPage
        .locator(".person-heading strong")
        .filter({ hasText: /^Web Knowledge$/ }),
    ).toHaveCount(0);
    await realPage.getByLabel("Search curators").fill("");
    await capture(realPage, "people-local-snapshot");
    await realPage.locator(".person-open").first().click();
    await expect(realPage.locator(".contribution-story")).toBeVisible();
    await capture(realPage, "profile-local-snapshot");
    console.log(
      `Read-only real snapshot check: ${real.curators.length} people, ${real.activities.length} activity records.`,
    );
    await realPage.close();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  expect(errors).toEqual([]);
  console.log(
    "Analytics browser checks passed: navigation, filters, source drilldowns, saved views, exports, editor conflicts/saves, responsive layouts, and reduced motion.",
  );
} finally {
  await browser.close();
}
