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
    // Public Geo profile facts: the first five joined in Season 1, the rest in Season 2.
    geoProfile: {
      version: 2,
      checkedAt: at(0),
      joinedAt: i < 5 ? `2026-02-0${i + 1}T00:00:00.000Z` : `2026-09-0${i}T00:00:00.000Z`,
      links: [
        { platform: "x", label: "X", url: `https://x.com/fixture${i}` },
        ...(i % 2
          ? []
          : [{ platform: "github", label: "GitHub", url: `https://github.com/fixture${i}` }]),
        ...(i === 0 ? [{ platform: "website", label: "Website", url: "https://example.org/" }] : []),
      ],
      ...(i === 0
        ? { location: { name: "Lahore", lat: 31.558, lng: 74.35071, source: "geo" as const, relation: "lives-in" as const } }
        : i === 1
          ? { location: { name: "United States", lat: 37.1, lng: -95.7, source: "country-lookup" as const, relation: "country" as const } }
          : {}),
      organizations: i === 0 ? ["Geo"] : [],
      roles: i === 0 ? ["Researcher"] : [],
      skills: [],
      education: i === 0 ? ["Purdue University"] : [],
      ...(i === 0 ? { geoTeam: true } : {}),
    },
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
// One recorded debate: Maya Chen for the claim, with Geo's current tally.
snapshot.debates = [
  {
    id: "edit-0-7",
    name: "Maya Chen vs. Sam Ortiz on Open data should stay free",
    spaceId: "space-0",
    spaceIds: ["space-0"],
    createdAt: at(2),
    claimId: "claim-1",
    claimName: "Open data should stay free",
    participants: [{ accountId: "account-0", stance: "supported" }],
    votes: { agree: 3, disagree: 1 },
  },
];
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
          ? "Maya Chen vs. Sam Ortiz on Open data should stay free"
          : [
              "Updated research sources",
              "Voted on a community proposal",
              "Published new knowledge relationships",
            ][j % 3],
      // A debate contribution is participation, with the stance Geo recorded.
      ...(i === 0 && j === 7
        ? { stance: "supported", target: "Open data should stay free" }
        : {}),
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
    // Live per-person detail from Geo, answered by the fixture for person-0 only.
    if (/^\/curators\/[^/]+\/geo$/.test(path)) {
      if (!path.includes("person-0"))
        return json({ error: "Could not read this profile from Geo." }, 502);
      return json({
        fetchedAt: at(0),
        accountId: "account-0",
        profileId: "profile-0",
        counts: { proposals: 12, positionVotes: 30, votes: 40, edits: 200, debates: 1, posts: 2 },
        experience: [
          {
            organization: "Geo",
            organizationId: "org-geo",
            details: {},
            roles: [
              {
                title: "Head of Product",
                details: { "start date": "2026-07-01Z", "employment type": "Full-time" },
                description: "Leads product work.",
              },
            ],
          },
        ],
        education: [
          {
            school: "Purdue University",
            schoolId: "school-purdue",
            details: {},
            degrees: [{ title: "Bachelor of Science", details: { "start date": "2014-08-01Z", "end date": "2018-12-01Z" } }],
          },
        ],
        positions: [
          { claimId: "claim-1", claim: "Open data should stay free", stance: "agrees", at: at(2), spaceId: "space-0" },
        ],
        positionsComplete: true,
        proposals: [
          { id: "proposal-open", name: "Expand the scientific research collection", spaceId: "space-0", version: 2, createdAt: at(4), executedAt: null },
        ],
        posts: [{ id: "post-1", name: "My first post", createdAt: at(30), spaceId: "account-0" }],
        unavailable: [],
      });
    }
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
    // Page-view beacons are accepted; the editors' report is a fixture.
    if (path === "/visits" && route.request().method() === "POST")
      return route.fulfill({ status: 204 });
    if (path === "/visits")
      return json({
        days: 30,
        from: at(29).slice(0, 10),
        to: at(0).slice(0, 10),
        pages: [
          { page: "activity", views: 42, visitors: 17 },
          { page: "curator", views: 30, visitors: 12 },
          { page: "landing", views: 21, visitors: 15 },
        ],
        daily: Array.from({ length: 30 }, (_, i) => ({
          day: at(29 - i).slice(0, 10),
          views: (i * 7) % 11,
          visitors: (i * 3) % 5,
        })),
        totals: { views: 93, visitors: 44 },
      });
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
/** Profile sections are tabs on the profile page; a count badge can follow
 * the label directly ("Debates1"), so the name must only end the word. */
async function profileTab(page: Page, name: string) {
  await page
    .locator(".profile-tab-list button")
    .filter({ hasText: new RegExp(`^${name}(?![A-Za-z])`) })
    .click();
}
async function checkProfileActivity(page: Page) {
  await profileTab(page, "Activity");
  const canvas = page.locator(".profile-workbench .profile-scroll");
  await canvas.evaluate((e) => {
    e.scrollTop = 0;
  });
  const tabs = (await page.locator(".profile-tabs").boundingBox())!;
  const feed = (await page.locator(".activity-list").boundingBox())!;
  const footer = (await page.locator(".scope-message").boundingBox())!;
  expect(feed.y).toBeGreaterThanOrEqual(tabs.y + tabs.height - 1);
  expect(footer.y).toBeGreaterThanOrEqual(feed.y + feed.height - 1);
  // Keyboard focus can reach the last visible record; it is contained by the
  // scrollable page instead of spilling out of an absolutely positioned box.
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
  // The four figure cards stay behind a small plus; the mix and the closer
  // look are the default view.
  await expect(page.locator(".insight-metrics")).toHaveCount(0);
  await expect(page.locator(".contribution-mix")).toBeVisible();
  await expect(page.locator(".closer-look")).toBeVisible();
  await capture(page, "activity-desktop");
  await page
    .getByRole("button", { name: "Show contribution figures", exact: true })
    .click();
  await expect(page.locator(".insight-metrics .insight-metric")).toHaveCount(4);
  await capture(page, "activity-figures-open");
  await page
    .getByRole("button", { name: "Hide contribution figures", exact: true })
    .click();
  await expect(page.locator(".insight-metrics")).toHaveCount(0);
  // Achievements are a lens on the stream, not a section of their own.
  await expect(
    page.getByRole("navigation", { name: "Activity insights" }),
  ).not.toContainText("Milestones");
  await page.getByRole("button", { name: "Achievements", exact: true }).click();
  await expect(page.locator(".milestone-feed article").first()).toBeVisible();
  await capture(page, "activity-achievements");
  await page.getByRole("button", { name: "Contributions", exact: true }).click();
  await expect(page.locator(".insight-sources > article").first()).toBeVisible();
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
  ).toContainText("Took part in a Geo debate, supporting the claim");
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
  await expect(page.locator(".engagement")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Show more stats", exact: true }),
  ).toHaveCount(0);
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
  await expect(
    page.getByRole("navigation", { name: "Activity insights" }),
  ).not.toContainText("Space health");
  // Space health lives on the Spaces page; the old #health link lands there.
  await page.goto(`${base}/#health`);
  await expect(page.locator(".space-health .insight-table tbody tr")).toHaveCount(3);
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }).locator(".active"),
  ).toHaveText(/Spaces/);
  await capture(page, "health-desktop");
  await page.locator(".space-health .space-health-name").first().click();
  await expect(page.getByRole("dialog", { name: "Space record" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Directory", exact: true }).click();
  await expect(page.locator(".space-card").first()).toBeVisible();
  await page.goto(`${base}/#activity`);
  await expect(page.locator(".intelligence-workspace")).toBeVisible();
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
    .getByRole("button", { name: "Season 1 curators", exact: true })
    .click();
  // One Activity filter replaces the status and tag pair; skill, linked
  // profile and identity filters are gone.
  await expect(page.getByLabel("Filter by activity")).toHaveValue("");
  await expect(page.getByLabel("Sort curators")).toHaveValue("recent");
  await expect(page.getByLabel("Contribution type")).toBeVisible();
  await expect(page.getByLabel("Community role")).toBeVisible();
  await expect(page.getByLabel("Geo team")).toBeVisible();
  await expect(page.getByLabel("Filter curator activity")).toHaveCount(0);
  await expect(page.getByLabel("Filter by activity tag")).toHaveCount(0);
  await expect(page.getByLabel("Profile skill")).toHaveCount(0);
  await expect(page.getByLabel("Linked profile")).toHaveCount(0);
  await expect(page.getByLabel("Classification")).toHaveCount(0);
  await expect(page.locator(".community-pulse")).toHaveCount(0);
  await expect(page.locator(".insight-metrics")).toHaveCount(0);
  // Season 1 holds the four February joiners; Maya Chen, on Geo's team, is a
  // Geo contributor and belongs to that page instead.
  await expect(page.locator(".people-caption b")).toHaveText("4");
  await expect(
    page.locator(".person-heading strong").filter({ hasText: "Maya Chen" }),
  ).toHaveCount(0);
  // Season 1 holds one person whose last contribution is older than 90 days.
  await page.getByLabel("Filter by activity").selectOption("status:inactive");
  await expect(page.locator(".person-card")).toHaveCount(1);
  await expect(page.locator(".person-card .auto-status")).toHaveText("Inactive");
  await page.getByLabel("Filter by activity").selectOption("");
  await page.getByLabel("Sort curators").selectOption("followers:x:desc");
  // Cards list only the links a person actually has, with imported counts:
  // the Season 1 person with the most X followers has 2,000.
  await expect(page.locator(".person-links").first()).toContainText("GitHub");
  await expect(page.locator(".person-links").first()).toContainText("2K");
  await expect(page.locator(".person-links").first()).not.toContainText(
    "LinkedIn",
  );
  await expect(page.locator(".follower-counts")).toHaveCount(0);
  await expect(page.locator(".person-card .profile-facts").first()).toContainText(
    "Joined",
  );
  // Season 2 holds the three people whose Geo profile was created after 15 August.
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Season 2 curators", exact: true })
    .click();
  await expect(page.locator(".people-caption b")).toHaveText("3");
  await expect(
    page.locator(".person-heading strong").filter({ hasText: "Maya Chen" }),
  ).toHaveCount(0);
  // Geo contributors: Geo's team list, with the observed Debater role and the
  // person's last debate on the card.
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Geo contributors", exact: true })
    .click();
  await expect(page.locator(".people-caption b")).toHaveText("1");
  await expect(page.locator(".person-card .profile-facts")).toContainText("Geo team");
  await expect(page.locator(".person-card .profile-facts")).toContainText("Debater");
  await expect(page.locator(".person-last-debate")).toContainText("Last debate");
  await page.getByLabel("Community role").selectOption("debater");
  await expect(page.locator(".person-card")).toHaveCount(1);
  await page.getByLabel("Community role").selectOption("");
  await page.getByLabel("Geo team").selectOption("geo");
  await expect(page.locator(".person-card")).toHaveCount(1);
  await page.getByLabel("Geo team").selectOption("");
  await capture(page, "geo-contributors");
  // Debates: every recorded debate with participants, stance and the claim's vote.
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Debates", exact: true })
    .click();
  await expect(page.locator(".debate-row")).toHaveCount(1);
  await expect(page.locator(".debate-row h3")).toHaveText("Open data should stay free");
  await expect(page.locator(".debate-row .stance-chip")).toHaveText(/For/);
  await expect(page.locator(".debate-row-votes")).toContainText("3 agree");
  await expect(page.locator(".debaters-list")).toContainText("Maya Chen");
  await page.getByLabel("Debate space").selectOption("space-1");
  await expect(page.locator(".debate-row")).toHaveCount(0);
  await page.getByLabel("Debate space").selectOption("all");
  await page.getByLabel("Sort debates").selectOption("votes");
  await expect(page.locator(".debate-row")).toHaveCount(1);
  await capture(page, "debates-desktop");
  await page.locator(".debate-participant button").first().click();
  await expect(page.locator(".profile-title h2")).toHaveText("Maya Chen");
  await capture(page, "season-2");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Map", exact: true })
    .click();
  await expect(page.locator(".globe-people ol li")).toHaveCount(2);
  await expect(page.locator(".globe-frame canvas")).toBeVisible();
  await capture(page, "map-desktop");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Season 1 curators", exact: true })
    .click();
  await page.getByLabel("Sort curators").selectOption("followers:x:desc");
  const descendingFirst = await page
    .locator(".person-heading strong")
    .first()
    .innerText();
  await page.getByLabel("Sort curators").selectOption("followers:x:asc");
  expect(
    await page.locator(".person-heading strong").first().innerText(),
  ).not.toBe(descendingFirst);
  // The work labels belong to Maya Chen, who is a Geo contributor.
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Geo contributors", exact: true })
    .click();
  await page
    .getByLabel("Filter by activity")
    .selectOption("tag:active-injection");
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
    .getByLabel("Filter by activity")
    .selectOption("tag:active-community-calls");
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
  await page.getByLabel("Filter by activity").selectOption("");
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
  // The next page loads by itself as the short list fits the dialog; the
  // fixture fails that first cursor request once, and Retry recovers.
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
  await expect(page.locator(".profile-title h2")).toHaveText("Maya Chen");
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
  // The hero and Overview use the live Geo record; Debates lists participation.
  await expect(page.locator(".profile-headline").first()).toContainText(
    "Head of Product",
  );
  await expect(page.locator(".profile-timeline").first()).toContainText(
    "Jul 2026 – Present",
  );
  await expect(
    page.locator(".profile-tab-list button").filter({ hasText: /^Debates/ }),
  ).toContainText("1");
  await profileTab(page, "Debates");
  await expect(page.locator(".debate-card")).toHaveCount(1);
  await expect(page.locator(".debate-card")).toContainText("Supported");
  await profileTab(page, "Positions");
  await expect(page.locator(".position-row")).toContainText(
    "Open data should stay free",
  );
  await capture(page, "profile-positions");
  // Profile figures stay behind the plus; the hint still states them.
  await expect(page.locator(".profile-stats")).toHaveCount(0);
  await expect(page.locator(".profile-strip .reveal-hint")).toContainText("debate");
  await page.getByRole("button", { name: "Show figures", exact: true }).click();
  await expect(page.locator(".profile-stats button")).toHaveCount(4);
  await page.getByRole("button", { name: "Hide figures", exact: true }).click();
  await profileTab(page, "Achievements");
  await expect(page.locator(".curator-milestones")).toContainText(
    "Three contribution days",
  );
  await expect(page.locator(".community-network")).toHaveCount(0);
  await expect(page.locator(".curator-context")).toHaveCount(0);
  await capture(page, "profile-achievements");
  const toolbar = (await page.locator(".profile-tabs").boundingBox())!;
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
  // Quick assessment in the hero saves on each change, without a dialog.
  const quick = page.locator(".profile-review .quick-assessment");
  await expect(quick.locator(".auto-status")).toHaveText("Active");
  await quick.getByRole("button", { name: "Rate 3 out of 5 stars" }).click();
  await expect(quick.locator(".quick-state")).toContainText("Saved");
  expect(reviews.get("person-0")?.rating).toBe(3);
  expect(reviews.get("person-0")?.tier).toBe("silver");
  await quick
    .getByLabel("Classification for Maya Chen")
    .selectOption("dormant");
  await expect(quick.locator(".quick-state")).toContainText("Saved");
  expect(reviews.get("person-0")?.status).toBe("dormant");
  expect(reviews.get("person-0")?.revision).toBe(2);
  await quick
    .getByLabel("Geo team role for Maya Chen")
    .selectOption("content-editors");
  await expect(page.locator(".profile-review .review-badges")).toContainText(
    "Content Editor",
  );
  await capture(page, "profile-quick-assessment");
  await profileTab(page, "Achievements");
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
  // Only the four Geo roles are offered; seasons and debaters are observed.
  await expect(
    assessment.getByLabel("Geo team", { exact: true }).locator("option"),
  ).toHaveCount(5);
  await expect(
    assessment.getByLabel("Classification", { exact: true }).locator("option"),
  ).toHaveCount(4);
  await expect(
    assessment.getByLabel("Classification", { exact: true }),
  ).not.toContainText("Sybil");
  await assessment
    .getByLabel("Geo team", { exact: true })
    .selectOption("core-devs");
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
  await assessment
    .getByLabel("Geo team", { exact: true })
    .selectOption("core-team");
  await assessment.getByRole("button", { name: "Keep for follow-up" }).click();
  const savedDialog = page.getByRole("dialog", { name: "Saved assessment" });
  await expect(savedDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(savedDialog).toHaveCount(0);
  expect(reviews.get("person-0")?.internalRole).toBe("core-team");
  // Team assessments: one quick-assessment row per person, no metric cards.
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Team assessments", exact: true })
    .click();
  await expect(page.locator(".review-summary")).toHaveCount(0);
  await expect(page.locator(".review-directory .review-row")).toHaveCount(8);
  await expect(
    page.locator(".review-directory .review-row .quick-assessment"),
  ).toHaveCount(8);
  const row = page
    .locator(".review-directory .review-row")
    .filter({ hasText: "Alex Rivera" });
  await row.getByRole("button", { name: "Rate 5 out of 5 stars" }).click();
  await expect(row.locator(".quick-state")).toContainText("Saved");
  expect(reviews.get("person-1")?.tier).toBe("platinum");
  await page.getByRole("combobox", { name: "Filter reviews" }).selectOption("dormant");
  await expect(page.locator(".review-directory .review-row")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Filter reviews" }).selectOption("all");
  await capture(page, "team-assessments");
  // What changed hides engagement and visit statistics behind "More stats".
  await page.goto(`${base}/#changes`);
  await expect(page.locator(".engagement")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Show more stats", exact: true })
    .click();
  await expect(page.locator(".engagement-tile").first()).toBeVisible();
  await expect(page.locator(".visit-table tbody tr")).toHaveCount(3);
  await expect(page.locator(".visit-totals")).toContainText("93");
  await capture(page, "changes-more-stats");
  await page
    .getByRole("button", { name: "Hide more stats", exact: true })
    .click();
  await expect(page.locator(".engagement")).toHaveCount(0);
  await page.goto(`${base}/#curator/person-0`);
  await expect(page.locator(".profile-title h2")).toHaveText("Maya Chen");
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
    for (const label of ["What changed?", "Governance"]) {
      await tab(mobile, label);
      await fits(mobile);
    }
    await capture(mobile, `governance-mobile-${width}`);
    await mobile.goto(`${base}/#health`);
    await expect(mobile.locator(".space-health")).toBeVisible();
    await capture(mobile, `health-mobile-${width}`);
    await mobile.goto(`${base}/#geo-contributors`);
    await expect(mobile.getByLabel("Filter by activity")).toBeVisible();
    await capture(mobile, `people-mobile-${width}`);
    await mobile.goto(`${base}/#debates`);
    await expect(mobile.locator(".debate-row")).toHaveCount(1);
    await capture(mobile, `debates-mobile-${width}`);
    await mobile.goto(`${base}/#geo-contributors`);
    await mobile
      .getByLabel("Filter by activity")
      .selectOption("tag:active-community-calls");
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
    await mobile.getByLabel("Filter by activity").selectOption("");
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
    await profileTab(mobile, "Achievements");
    await capture(mobile, `achievements-mobile-${width}`);
    const bar = (await mobile.locator(".profile-tabs").boundingBox())!;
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
  // Landing page: no figure cards, the workspace section first, and the
  // technical overview at the bottom.
  const landing = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  await setup(landing);
  await landing.goto(`${base}/`);
  await expect(landing.locator(".landing-hero")).toBeVisible();
  await expect(landing.locator(".landing-figures")).toHaveCount(0);
  await expect(landing.locator(".mock-metrics")).toHaveCount(0);
  await expect(landing.locator("#features-title")).toContainText(
    "From a single edit",
  );
  await expect(landing.locator("#how-title")).toBeVisible();
  await expect(landing.locator(".how-pipeline li")).toHaveCount(5);
  await expect(landing.locator(".how-stage.is-graph")).toContainText("Neo4j");
  await expect(landing.locator(".feature-card")).toHaveCount(6);
  await expect(landing.locator(".landing-features")).not.toContainText(
    "Milestones",
  );
  await landing.evaluate(() =>
    document.getElementById("how-it-works")?.scrollIntoView(),
  );
  await capture(landing, "landing-desktop");
  await landing.close();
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
