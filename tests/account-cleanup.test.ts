import test from "node:test";
import assert from "node:assert/strict";
import { cleanAccounts } from "../server/account-cleanup";
import { buildAnalytics, defaultAnalyticsFilters } from "../shared/analytics";
import { blankAnnotation, type Curator, type Snapshot } from "../shared/model";
import type { AccountRecord } from "../server/geo";
import {
  curatorContextIndex,
  emptyDirectoryFilters,
  filterCurators,
} from "../shared/curator-context";

const person = (
  id: string,
  accounts: string[] = [],
  profileId?: string,
): Curator => ({
  id,
  accountIds: accounts,
  profileId,
  legacyIds: [],
  name: id,
  description: "",
  avatar: "",
  skills: [],
  identity: accounts.length ? "resolved" : "unresolved",
});
const account = (
  id: string,
  profileId: string,
  name: string,
): AccountRecord => ({
  id,
  address: "0x0",
  page: {
    id: profileId,
    name,
    description: "",
    typeIds: [
      "7ed45f2bc48b419e8e4664d5ff680b0d",
      "362c1dbddc6444bba3c4652f38a642d7",
    ],
  },
  topic: null,
});
const snapshot = (curators: Curator[]): Snapshot => ({
  version: 2,
  network: "geo-testnet",
  fetchedAt: "2026-09-06T00:00:00Z",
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
  memberships: [],
  activities: [],
  proposals: [],
  coverage: [],
  syncErrors: [],
});

test("cleanup distinguishes participation, missing identity and existing decisions without inventing risk", () => {
  const s = snapshot([
    person("Member", ["m"], "pm"),
    person("Outside", ["o"], "po"),
    person("Unresolved abc", ["u"]),
    person("Inactive"),
    person("Known test", ["t"]),
  ]);
  s.memberships = [
    { accountId: "m", spaceId: "space", role: "member" },
    { accountId: "u", spaceId: "space", role: "member" },
  ];
  const annotations = [
    { ...blankAnnotation("Inactive"), status: "inactive" as const },
    { ...blankAnnotation("Known test"), status: "duplicate" as const },
  ];
  const original = structuredClone({ s, annotations });
  const result = cleanAccounts(
    s,
    [account("m", "pm", "Member"), account("o", "po", "Outside")],
    annotations,
    [],
  );
  assert.deepEqual(
    result.snapshot.curators.map((c) => c.directory),
    ["listed", "review", "review", "listed", "archived"],
  );
  assert.equal(result.snapshot.curators[0].avatar, "");
  assert.deepEqual({ s, annotations }, original);
  assert.equal(result.snapshot.curators.length, s.curators.length);
});

test("confirmed automation stays archived across cleanup and out of default curator analytics", () => {
  const s = snapshot([person("Web Knowledge", ["bot-account"], "bot-profile")]);
  s.memberships = [
    { accountId: "bot-account", spaceId: "space", role: "editor" },
  ];
  s.activities = [
    {
      id: "edit:bot:1",
      accountId: "bot-account",
      spaceId: "space",
      sourceId: "bot",
      kind: "edit",
      occurredAt: s.fetchedAt!,
      title: "Source record retained",
      attribution: "source",
    },
  ];
  const annotations = [
    {
      ...blankAnnotation("Web Knowledge"),
      accountType: "automation" as const,
      status: "active" as const,
      rating: 5,
    },
  ];
  const accounts = [account("bot-account", "bot-profile", "Web Knowledge")];
  const result = cleanAccounts(s, accounts, annotations, []);
  assert.equal(result.snapshot.curators[0].directory, "archived");
  assert.deepEqual(result.snapshot.activities, s.activities);
  assert.deepEqual(
    cleanAccounts(result.snapshot, accounts, annotations, []).snapshot,
    result.snapshot,
  );
  assert.equal(
    buildAnalytics(
      result.snapshot,
      0,
      defaultAnalyticsFilters,
      Date.parse(s.fetchedAt!),
    ).rows.length,
    0,
  );
  assert.equal(
    buildAnalytics(
      result.snapshot,
      0,
      { ...defaultAnalyticsFilters, population: "all" },
      Date.parse(s.fetchedAt!),
    ).rows.length,
    1,
  );
  assert.equal(s.curators[0].directory, undefined);
});

test("an exact profile-only alias is archived while shared-profile accounts remain separate", () => {
  const s = snapshot([
    person("Linked", ["a"], "p"),
    person("Alias", [], "p"),
    person("John Doe", ["b"], "shared"),
    person("John Doe", ["c"], "shared"),
  ]);
  s.curators[3].id = "second";
  s.memberships = s.curators.flatMap((c) =>
    c.accountIds.map((accountId) => ({
      accountId,
      spaceId: "space",
      role: "member" as const,
    })),
  );
  const r = cleanAccounts(
    s,
    [
      account("a", "p", "Linked"),
      account("b", "shared", "John Doe"),
      account("c", "shared", "John Doe"),
    ],
    [],
    [],
  );
  assert.equal(r.snapshot.curators[1].duplicateOf, "Linked");
  assert.equal(r.snapshot.curators[1].directory, "archived");
  assert.deepEqual(
    r.snapshot.curators.slice(2).map((c) => c.accountIds),
    [["b"], ["c"]],
  );
  assert(r.snapshot.curators.slice(2).every((c) => c.directory === "review"));
});

test("unique legacy source links consolidate an unreviewed account without losing activity or source IDs", () => {
  const legacy = {
    ...person("legacy"),
    legacyIds: ["row-1"],
    identity: "legacy" as const,
    name: "Alice",
  };
  const s = snapshot([legacy, person("account-record", ["a"], "p")]);
  s.activities = [
    {
      id: "e",
      accountId: "a",
      spaceId: "space",
      kind: "edit",
      occurredAt: "2026-09-01T00:00:00Z",
      title: "Edit",
      sourceId: "e",
      attribution: "source",
    },
  ];
  const accounts = [account("a", "p", "Alice")];
  const links = [{ curatorId: "legacy", candidateSpaceIds: ["a"] }];
  const r = cleanAccounts(s, accounts, [], links);
  assert.deepEqual(r.snapshot.curators[0].accountIds, ["a"]);
  assert.equal(r.snapshot.curators[0].identity, "resolved");
  assert.deepEqual(r.snapshot.curators[1].accountIds, []);
  assert.equal(r.snapshot.curators[1].duplicateOf, "legacy");
  assert.deepEqual(r.snapshot.activities, s.activities);
  assert.deepEqual(
    cleanAccounts(r.snapshot, accounts, [], links).snapshot,
    r.snapshot,
  );
  const protectedResult = cleanAccounts(
    s,
    accounts,
    [
      {
        ...blankAnnotation("account-record"),
        notes: "Existing review",
        revision: 1,
      },
    ],
    links,
  );
  assert.deepEqual(protectedResult.snapshot.curators[0].accountIds, []);
  assert.deepEqual(protectedResult.snapshot.curators[1].accountIds, ["a"]);
});

test("same names and ambiguous legacy links never establish an identity join", () => {
  const s = snapshot([
    {
      ...person("legacy"),
      name: "Alice",
      legacyIds: ["row-1"],
      identity: "legacy",
    },
  ]);
  const accounts = [account("a", "p1", "Alice"), account("b", "p2", "Alice")];
  for (const ids of [[], ["a", "b"]]) {
    const r = cleanAccounts(
      s,
      accounts,
      [],
      [{ curatorId: "legacy", candidateSpaceIds: ids }],
    );
    assert.deepEqual(r.snapshot.curators[0].accountIds, []);
    assert.equal(r.snapshot.curators[0].directory, "review");
  }
});

test("DAO actors and changed source profile links stay available for investigation", () => {
  const s = snapshot([person("DAO", ["dao"]), person("Changed", ["a"], "old")]);
  s.memberships = s.curators.map((c) => ({
    accountId: c.accountIds[0],
    spaceId: "space",
    role: "member",
  }));
  const r = cleanAccounts(
    s,
    [account("a", "new", "Someone else")],
    [],
    [],
    [{ ...account("dao", "dp", "DAO"), type: "DAO" }],
  );
  assert(r.snapshot.curators.every((c) => c.directory === "review"));
  assert.equal(r.snapshot.curators[1].profileId, "old");
  assert.equal(r.snapshot.curators[1].name, "Changed");
});

test("fresh roster actors resolve by account ID and directory filters preserve access to every record", () => {
  const s = snapshot([{ ...person("Archived"), directory: "archived" }]);
  s.memberships = [
    { accountId: "new-account", spaceId: "space", role: "editor" },
  ];
  const annotations = [
    { ...blankAnnotation("Archived"), status: "duplicate" as const },
  ];
  const r = cleanAccounts(
    s,
    [account("new-account", "p", "New Person")],
    annotations,
    [],
  );
  const index = curatorContextIndex(r.snapshot, r.snapshot.activities);
  assert.equal(r.counts.addedFromRoster, 1);
  assert.deepEqual(
    filterCurators(
      r.snapshot,
      index,
      emptyDirectoryFilters,
      annotations,
      true,
    ).map((c) => c.name),
    ["New Person"],
  );
  assert.equal(
    filterCurators(
      r.snapshot,
      index,
      { ...emptyDirectoryFilters, directory: "all" },
      annotations,
      false,
    ).length,
    2,
  );
  assert.equal(
    filterCurators(
      r.snapshot,
      index,
      { ...emptyDirectoryFilters, directory: "archived" },
      annotations,
      false,
    )[0].name,
    "Archived",
  );
});
