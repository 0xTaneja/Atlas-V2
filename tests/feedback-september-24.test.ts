import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  blankAnnotation,
  CLASSIFICATIONS,
  normalizeRole,
  normalizeStatus,
  STATUS,
  type Activity,
  type Curator,
  type Snapshot,
} from "../shared/model";
import { reviewSchema } from "../shared/review-schema";
import {
  communityRoles,
  hasCommunityRole,
  matchesGeoTeam,
} from "../shared/roles";
import {
  curatorContextIndex,
  emptyDirectoryFilters,
  filterCurators,
} from "../shared/curator-context";
import { publicLinks } from "../shared/profile-links";
import {
  emptyVisitStore,
  isVisitPage,
  pruneVisits,
  recordVisit,
  utcDay,
  VisitLog,
  visitReport,
  visitorKey,
} from "../server/visits";
import { cleanAccounts, KNOWN_AUTOMATION } from "../server/account-cleanup";
import type { AccountRecord } from "../server/geo";

const person = (id: string, extra: Partial<Curator> = {}): Curator => ({
  id,
  accountIds: [`${id}-account`],
  legacyIds: [],
  name: id,
  description: "",
  avatar: "",
  skills: [],
  identity: "resolved",
  directory: "listed",
  ...extra,
});
const debate = (accountId: string, sourceId: string): Activity => ({
  id: `debate:${sourceId}:${accountId}`,
  sourceId,
  kind: "debate",
  accountId,
  spaceId: "space",
  occurredAt: "2026-09-01T00:00:00.000Z",
  title: "A debate",
  attribution: "source",
  stance: "supported",
});
const snapshot = (curators: Curator[], activities: Activity[] = []): Snapshot => ({
  version: 2,
  network: "geo-testnet",
  fetchedAt: "2026-09-24T00:00:00.000Z",
  curators,
  spaces: [
    {
      id: "space",
      name: "Space",
      kind: "canonical",
      color: "#fff",
      description: "",
      memberCount: null,
      editorCount: null,
    },
  ],
  memberships: [{ accountId: "editor-account", spaceId: "space", role: "editor" }],
  activities,
  proposals: [],
  coverage: [],
  syncErrors: [],
});

test("classification keeps four choices; every older value reads as Dormant", () => {
  assert.deepEqual([...CLASSIFICATIONS], ["new", "active", "duplicate", "dormant"]);
  assert.equal(STATUS.active.label, "Confirmed curator");
  for (const legacy of ["inactive", "sybil", "dormant-sybil"] as const) {
    assert.equal(normalizeStatus(legacy), "dormant");
    assert.equal(STATUS[legacy].label, "Dormant");
  }
  assert.equal(normalizeStatus(undefined), "new");
  assert.equal(normalizeStatus("duplicate"), "duplicate");
  assert.equal(normalizeRole("s1-curator"), "");
  assert.equal(normalizeRole("debater"), "");
  assert.equal(normalizeRole("content-devs"), "content-devs");
  assert.equal(normalizeRole(undefined), "");
  const { curatorId, updatedAt, updatedBy, provenance, conflicts, ...fields } =
    blankAnnotation("a");
  assert.equal(reviewSchema.safeParse({ ...fields, status: "dormant" }).success, true);
  assert.equal(
    reviewSchema.safeParse({ ...fields, status: "sybil" }).success,
    false,
    "a legacy Sybil value still needs its evidence rule",
  );
  assert.equal(
    reviewSchema.safeParse({ ...fields, status: "inactive" }).success,
    true,
    "older backups still import",
  );
});

test("community roles are observed: season, debater, space editor and Geo's team list", () => {
  const debater = person("debater", {
    geoProfile: {
      checkedAt: "",
      joinedAt: "2026-02-01T00:00:00.000Z",
      links: [],
      organizations: [],
      roles: [],
      skills: [],
      education: [],
    },
  });
  const editor = person("editor", {
    geoProfile: {
      checkedAt: "",
      joinedAt: "2026-09-01T00:00:00.000Z",
      links: [],
      organizations: [],
      roles: [],
      skills: [],
      education: [],
      geoTeam: true,
    },
  });
  const nobody = person("nobody");
  const s = snapshot(
    [debater, editor, nobody],
    [
      debate("debater-account", "d1"),
      debate("debater-account", "d1"),
      debate("debater-account", "d2"),
    ],
  );
  const roles = communityRoles(debater, s, s.activities, null);
  assert.deepEqual(roles, {
    season: "s1",
    debater: true,
    debates: 2,
    editor: false,
    geoTeam: false,
  });
  assert.equal(hasCommunityRole(roles, "debater"), true);
  assert.equal(hasCommunityRole(roles, "s1"), true);
  assert.equal(hasCommunityRole(roles, "s2"), false);
  const editorRoles = communityRoles(editor, s, s.activities, null);
  assert.equal(editorRoles.editor, true);
  assert.equal(editorRoles.geoTeam, true);
  assert.equal(editorRoles.season, "s2");
  assert.equal(communityRoles(nobody, s, [], null).season, null);
  // Geo's list is public; an assigned role matches only for editors and is
  // ignored, never a silent empty page, for visitors.
  const a = { ...blankAnnotation("editor"), internalRole: "core-devs" as const };
  assert.equal(matchesGeoTeam("geo", editorRoles, undefined, false), true);
  assert.equal(matchesGeoTeam("core-devs", editorRoles, a, true), true);
  assert.equal(matchesGeoTeam("core-team", editorRoles, a, true), false);
  assert.equal(matchesGeoTeam("core-team", editorRoles, a, false), true);
  const index = curatorContextIndex(s, s.activities);
  const ids = (extra: Partial<typeof emptyDirectoryFilters>, asEditor = false) =>
    filterCurators(s, index, { ...emptyDirectoryFilters, ...extra }, [a], asEditor, {
      events: (c) => s.activities.filter((e) => c.accountIds.includes(e.accountId!)),
      firstObserved: () => null,
    }).map((c) => c.id);
  assert.deepEqual(ids({ role: "debater" }), ["debater"]);
  assert.deepEqual(ids({ role: "editor" }), ["editor"]);
  assert.deepEqual(ids({ team: "geo" }), ["editor"]);
  assert.deepEqual(ids({ team: "core-devs" }, true), ["editor"]);
  assert.deepEqual(ids({ team: "core-devs" }), ["debater", "editor", "nobody"]);
  assert.deepEqual(ids({ status: "dormant" }, true), []);
  assert.deepEqual(
    ids({ status: "dormant" }, true).length,
    0,
  );
  const dormant = { ...blankAnnotation("nobody"), status: "sybil" as const };
  assert.deepEqual(
    filterCurators(s, index, { ...emptyDirectoryFilters, status: "dormant" }, [dormant], true).map(
      (c) => c.id,
    ),
    ["nobody"],
    "a legacy Sybil record answers the Dormant filter",
  );
});

test("a Geo profile link keeps the historical follower count of the same platform", () => {
  const c = person("p", {
    geoProfile: {
      checkedAt: "",
      joinedAt: null,
      links: [{ platform: "x", label: "X", url: "https://x.com/p" }],
      organizations: [],
      roles: [],
      skills: [],
      education: [],
    },
    profileContext: {
      source: "Original Atlas",
      links: [{ platform: "x", url: "https://x.com/p", followers: 2400 }],
    },
  });
  assert.deepEqual(publicLinks(c), [
    { platform: "x", label: "X", url: "https://x.com/p", followers: 2400 },
  ]);
});

test("visits count views per page and one visitor per browser per day, storing no address", () => {
  const store = emptyVisitStore();
  const at = Date.parse("2026-09-24T10:00:00.000Z");
  assert.equal(isVisitPage("activity"), true);
  assert.equal(isVisitPage("../etc"), false);
  assert.equal(recordVisit(store, { page: "nope", address: "1.1.1.1", agent: "a", at }), false);
  for (let i = 0; i < 3; i++)
    recordVisit(store, { page: "activity", address: "1.1.1.1", agent: "Browser", at });
  recordVisit(store, { page: "activity", address: "2.2.2.2", agent: "Browser", at });
  recordVisit(store, { page: "curator", address: "1.1.1.1", agent: "Browser", at });
  recordVisit(store, {
    page: "activity",
    address: "1.1.1.1",
    agent: "Browser",
    at: at - 86400000,
  });
  const day = utcDay(at);
  assert.equal(store.days[day].pages.activity.views, 4);
  assert.equal(store.days[day].pages.activity.visitors.length, 2);
  assert.ok(!JSON.stringify(store).includes("1.1.1.1"));
  assert.ok(!JSON.stringify(store).includes("Browser"));
  assert.notEqual(
    visitorKey("salt-a", "1.1.1.1", "Browser"),
    visitorKey("salt-b", "1.1.1.1", "Browser"),
    "a new daily salt breaks cross-day matching",
  );
  const report = visitReport(store, 7, at);
  assert.equal(report.days, 7);
  assert.equal(report.daily.length, 7);
  assert.deepEqual(report.pages, [
    { page: "activity", views: 5, visitors: 3 },
    { page: "curator", views: 1, visitors: 1 },
  ]);
  assert.deepEqual(report.totals, { views: 6, visitors: 3 });
  assert.equal(report.daily.at(-1)!.visitors, 2, "one browser on two pages is one visitor that day");
  assert.equal(visitReport(store, 1, at).totals.views, 5);
  store.days["2026-01-01"] = { salt: "old", pages: { activity: { views: 1, visitors: [] } } };
  pruneVisits(store, at);
  assert.equal("2026-01-01" in store.days, false);
});

test("the visit log persists to its file and reloads", async () => {
  const dir = await mkdtemp(join(tmpdir(), "atlas-visits-"));
  const path = join(dir, "visits.json");
  const log = new VisitLog(path, 1);
  assert.equal(await log.record({ page: "landing", address: "1.1.1.1", agent: "x" }), true);
  assert.equal(await log.record({ page: "nowhere", address: "1.1.1.1", agent: "x" }), false);
  await log.flush();
  const stored = JSON.parse(await readFile(path, "utf8"));
  assert.equal(stored.version, 1);
  const again = new VisitLog(path);
  assert.equal((await again.report(30)).pages[0].page, "landing");
});

test("known automation accounts are archived in every deployment", () => {
  const [accountId] = Object.keys(KNOWN_AUTOMATION);
  const bot = person("Web Knowledge", { accountIds: [accountId], profileId: "bot-profile" });
  const human = person("Human", { accountIds: ["human"], profileId: "human-profile" });
  const account = (id: string, profileId: string, name: string): AccountRecord => ({
    id,
    address: "0x0",
    page: {
      id: profileId,
      name,
      description: "",
      typeIds: ["7ed45f2bc48b419e8e4664d5ff680b0d", "362c1dbddc6444bba3c4652f38a642d7"],
    },
    topic: null,
  });
  const s = snapshot([bot, human]);
  s.memberships = [
    { accountId, spaceId: "space", role: "member" },
    { accountId: "human", spaceId: "space", role: "member" },
  ];
  const result = cleanAccounts(
    s,
    [account(accountId, "bot-profile", "Web Knowledge"), account("human", "human-profile", "Human")],
    [],
    [],
  );
  const decision = (name: string) => result.decisions.find((d) => d.name === name)!;
  assert.equal(decision("Web Knowledge").state, "archived");
  assert.ok(decision("Web Knowledge").reasons.includes("known-automation-account"));
  assert.equal(decision("Human").state, "listed");
});
