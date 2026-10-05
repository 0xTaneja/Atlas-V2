import test from "node:test";
import assert from "node:assert/strict";
import { mapGeoProfile, profileLink } from "../server/geo-profiles";
import { debateEvents, mapDebate } from "../server/debates";
import { positions, voteTitle } from "../server/votes";
import { countryPoint } from "../shared/countries";
import { inGroup, joinedAt, peopleGroup, seasonOf } from "../shared/seasons";
import { matchesKind } from "../shared/analytics";
import type { Activity, Curator, Snapshot } from "../shared/model";

const curator = (id: string, extra: Partial<Curator> = {}): Curator => ({
  id,
  accountIds: [id],
  legacyIds: [],
  name: id,
  description: "",
  avatar: "",
  skills: [],
  identity: "resolved",
  directory: "listed",
  ...extra,
});
const snapshot = (extra: Partial<Snapshot> = {}): Snapshot => ({
  version: 2,
  network: "geo-testnet",
  fetchedAt: "2026-09-23T00:00:00Z",
  curators: [],
  spaces: [],
  memberships: [],
  activities: [],
  proposals: [],
  coverage: [],
  syncErrors: [],
  ...extra,
});

test("profile links accept handles and platform URLs, reject other hosts and junk", () => {
  assert.equal(profileLink("X", "journeyingjew")?.url, "https://x.com/journeyingjew");
  assert.equal(profileLink("X", "@handle")?.platform, "x");
  assert.equal(profileLink("GitHub", "https://github.com/octocat")?.label, "GitHub");
  assert.equal(profileLink("LinkedIn", "linkedin.com/in/someone")?.url, "https://linkedin.com/in/someone");
  assert.equal(profileLink("LinkedIn", "https://evil.example/in/someone"), null);
  assert.equal(profileLink("X", ""), null);
  assert.equal(profileLink("X", "n/a"), null);
  assert.equal(profileLink("GitHub", "https://user:pw@github.com/x"), null);
  const site = profileLink("Website", "https://example.org/about#x");
  assert.equal(site?.platform, "website");
  assert.equal(site?.url, "https://example.org/about");
  // A generic URL property still names a known platform from its host.
  assert.equal(profileLink("Web URL", "https://www.youtube.com/@channel")?.platform, "youtube");
  assert.equal(profileLink("Substack", "https://someone.substack.com")?.platform, "substack");
  assert.equal(profileLink("Website", "javascript:alert(1)"), null);
});

test("country lookup matches names, aliases and trailing words", () => {
  assert.equal(countryPoint("United States")?.name, "United States");
  assert.equal(countryPoint("USA")?.name, "United States");
  assert.equal(countryPoint("accra ghana")?.name, "Ghana");
  assert.equal(countryPoint("Lisbon, Portugal")?.name, "Portugal");
  assert.equal(countryPoint("Planet Earth"), null);
  assert.equal(countryPoint("🌏"), null);
});

const row = {
  id: "profile-1",
  createdAt: "1769705656",
  valuesList: [
    { propertyId: "p1", spaceId: "acct", text: "Preston", property: { name: "Name", dataTypeName: "Text" } },
    { propertyId: "p2", spaceId: "acct", text: "journeyingjew", property: { name: "X", dataTypeName: "Text" } },
    { propertyId: "p3", spaceId: "acct", text: "", property: { name: "GitHub", dataTypeName: "Text" } },
    { propertyId: "p4", spaceId: "other", text: "https://example.org", property: { name: "Website", dataTypeName: "Text" } },
    { propertyId: "p5", spaceId: "acct", text: "1", property: { name: "Score", dataTypeName: "Integer" } },
  ],
  relationsList: [
    { position: "a1", spaceId: "acct", toEntityId: "geo", typeEntity: { name: "Works at" }, toEntity: { id: "geo", name: "Geo", valuesList: [] } },
    { position: "a2", spaceId: "acct", toEntityId: "emp", typeEntity: { name: "Employment" }, toEntity: { id: "emp", name: "Deloitte", valuesList: [] } },
    { position: "a3", spaceId: "acct", toEntityId: "role", typeEntity: { name: "Roles" }, toEntity: { id: "role", name: "Researcher", valuesList: [] } },
    { position: "a4", spaceId: "acct", toEntityId: "skill", typeEntity: { name: "Skills" }, toEntity: { id: "skill", name: "Market research", valuesList: [] } },
    { position: "a5", spaceId: "acct", toEntityId: "uni", typeEntity: { name: "Education" }, toEntity: { id: "uni", name: "Purdue", valuesList: [] } },
    { position: "a6", spaceId: "acct", toEntityId: "city", typeEntity: { name: "Lives in" }, toEntity: { id: "city", name: "Lahore", valuesList: [{ propertyId: "g", text: null, point: "31.558,74.35071", property: { name: "Geo location" } }] } },
    { position: "a8", spaceId: "acct", toEntityId: "b2", typeEntity: { name: "Blocks" }, toEntity: { id: "b2", name: null, valuesList: [{ propertyId: "m", text: "Second paragraph", point: null, property: { name: "Markdown content" } }] } },
    { position: "a7", spaceId: "acct", toEntityId: "b1", typeEntity: { name: "Blocks" }, toEntity: { id: "b1", name: null, valuesList: [{ propertyId: "m", text: "## Bio", point: null, property: { name: "Markdown content" } }] } },
    { position: "a9", spaceId: "acct", toEntityId: "tpl", typeEntity: { name: "Blocks" }, toEntity: { id: "tpl", name: null, valuesList: [{ propertyId: "m", text: "**// Delete this text below to create your own content.**", point: null, property: { name: "Markdown content" } }] } },
    { position: "b1", spaceId: "acct", toEntityId: "cover", typeEntity: { name: "Cover" }, toEntity: { id: "cover", name: null, valuesList: [{ propertyId: "8a743832c0944a62b6650c3cc2f9c7bc", text: "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi", point: null, property: { name: "Image URL" } }] } },
  ],
};

test("profile mapping keeps only public facts, orders bio blocks and drops template text", () => {
  const c = curator("acct", { profileId: "profile-1" });
  const p = mapGeoProfile(c, row, "2026-09-23T00:00:00Z", new Set(["profile-1"]));
  assert.equal(p.joinedAt, "2026-01-29T16:54:16.000Z");
  assert.deepEqual(p.links.map((l) => l.platform), ["x", "website"]);
  assert.deepEqual(p.location, { name: "Lahore", lat: 31.558, lng: 74.35071, source: "geo", relation: "lives-in" });
  assert.deepEqual(p.organizations, ["Geo", "Deloitte"]);
  assert.deepEqual(p.roles, ["Researcher"]);
  assert.deepEqual(p.skills, ["Market research"]);
  assert.deepEqual(p.education, ["Purdue"]);
  assert.equal(p.bio, "## Bio\n\nSecond paragraph");
  assert.equal(p.coverUri, "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi");
  assert.equal(p.cover, undefined);
  assert.equal(p.geoTeam, true);
  // A country name without coordinates is placed by lookup; unknown names stay named only.
  const country = mapGeoProfile(c, { ...row, relationsList: [{ position: null, spaceId: "acct", toEntityId: "us", typeEntity: { name: "Country of residence" }, toEntity: { id: "us", name: "United States", valuesList: [] } }] }, "2026-09-23T00:00:00Z", new Set());
  assert.equal(country.location?.source, "country-lookup");
  assert.equal(country.location?.relation, "country");
  assert.equal(country.geoTeam, undefined);
  const earth = mapGeoProfile(c, { ...row, relationsList: [{ position: null, spaceId: "acct", toEntityId: "e", typeEntity: { name: "Lives in" }, toEntity: { id: "e", name: "Planet Earth", valuesList: [] } }] }, "2026-09-23T00:00:00Z", new Set());
  assert.deepEqual(earth.location, { name: "Planet Earth", source: "geo", relation: "lives-in" });
});

test("seasons split on the profile Joined date with an activity fallback; Geo contributors form their own group", () => {
  const s1 = curator("a", { geoProfile: { checkedAt: "", joinedAt: "2026-02-06T00:00:00Z", links: [], organizations: [], roles: [], skills: [], education: [] } });
  const s2 = curator("b", { geoProfile: { checkedAt: "", joinedAt: "2026-08-15T00:00:00Z", links: [], organizations: [], roles: [], skills: [], education: [] } });
  const team = curator("t", { geoProfile: { checkedAt: "", joinedAt: "2026-02-06T00:00:00Z", links: [], organizations: [], roles: [], skills: [], education: [], geoTeam: true } });
  const noProfile = curator("c");
  assert.equal(seasonOf(s1, null), "s1");
  assert.equal(seasonOf(s2, null), "s2");
  assert.equal(seasonOf(noProfile, "2026-09-01T00:00:00Z"), "s2");
  assert.equal(seasonOf(noProfile, null), null);
  assert.equal(joinedAt(noProfile, "2026-09-01T00:00:00Z").source, "activity");
  // A space editor is still a curator of their season, never on another season's page.
  assert.equal(peopleGroup(s1, null), "s1");
  assert.equal(inGroup(s1, "s2", null), false);
  assert.equal(peopleGroup(s2, null), "s2");
  assert.equal(peopleGroup(noProfile, null), "s1", "an unknown join date reads as Season 1");
  // Geo's team is a separate group whatever the join date; the public list
  // counts for everyone, an assigned Geo role only for editors with annotations.
  assert.equal(peopleGroup(team, null), "geo");
  assert.equal(inGroup(team, "s1", null), false);
  const role = { curatorId: "b", status: "new" as const, tier: "" as const, internalRole: "core-team" as const, rating: 0, notes: "", riskState: "none" as const, accountType: "unknown" as const, revision: 0, updatedAt: "", updatedBy: "", provenance: [], conflicts: [] };
  assert.equal(peopleGroup(s2, null, role), "geo");
  assert.equal(peopleGroup(s2, null, { ...role, internalRole: "debater" }), "s2", "a retained Debater value is not a Geo role");
});

test("debate records become participant contributions with stance; recorders and non-personal targets are excluded", () => {
  const debate = mapDebate(
    {
      id: "d1",
      name: "A vs B on X",
      createdAt: "1789493748",
      spaceIds: ["space"],
      relationsList: [
        { typeEntity: { name: "Participants" }, toEntityId: "a", toEntity: { name: "Space a" } },
        { typeEntity: { name: "Participants" }, toEntityId: "b", toEntity: { name: "Space b" } },
        { typeEntity: { name: "Participants" }, toEntityId: "org", toEntity: { name: "An org" } },
        { typeEntity: { name: "Supported by" }, toEntityId: "a", toEntity: null },
        { typeEntity: { name: "Opposed by" }, toEntityId: "b", toEntity: null },
        { typeEntity: { name: "Claims" }, toEntityId: "claim", toEntity: { name: "X is true" } },
        { typeEntity: { name: "Debate videos" }, toEntityId: "vid", toEntity: null },
      ],
    },
    new Set(["a", "b"]),
  )!;
  assert.deepEqual(debate.participants, [
    { accountId: "a", stance: "supported" },
    { accountId: "b", stance: "opposed" },
  ]);
  assert.equal(debate.claimName, "X is true");
  assert.equal(debate.videoId, "vid");
  const events = debateEvents(debate);
  assert.equal(events.length, 2);
  assert.equal(events[0].id, "debate:d1:a");
  assert.equal(events[0].kind, "debate");
  assert.equal(events[0].stance, "supported");
  assert.equal(events[0].target, "X is true");
  assert.equal(events[0].occurredAt, "2026-09-15T17:35:48.000Z");
  assert.equal(matchesKind(events[0], "debate"), true);
  const recording: Activity = { id: "edit:1:1", sourceId: "1", accountId: "bot", spaceId: null, kind: "edit", observedKinds: ["debate"], occurredAt: "2026-09-15T00:00:00Z", title: "Recorded", attribution: "source" };
  assert.equal(matchesKind(recording, "debate"), false);
  assert.equal(matchesKind({ ...recording, observedKinds: ["comment"] }, "comment"), true);
  assert.equal(mapDebate({ id: "d2", name: null, createdAt: null, spaceIds: [], relationsList: [] }, new Set()), null);
});

test("vote titles follow Geo's kind and value; positions keep the latest non-withdrawn vote per claim", () => {
  assert.equal(voteTitle({ kind: 1, value: 0 }, "Claim A"), "Agreed: Claim A");
  assert.equal(voteTitle({ kind: 1, value: 1 }, "Claim A"), "Disagreed: Claim A");
  assert.equal(voteTitle({ kind: 1, value: 2 }, "Claim A"), "Withdrew a position: Claim A");
  assert.equal(voteTitle({ kind: 0, value: 0 }, "Debate"), "Upvoted: Debate");
  assert.equal(voteTitle(undefined), "Voted on a Geo entity");
  const vote = (id: string, claim: string, value: number, at: string): Activity => ({ id, sourceId: claim, accountId: "a", spaceId: null, kind: "entity-vote", occurredAt: at, title: "", attribution: "source", vote: { kind: 1, value } });
  const rows = positions([
    vote("1", "c1", 1, "2026-09-01T00:00:00Z"),
    vote("2", "c1", 0, "2026-09-02T00:00:00Z"),
    vote("3", "c2", 0, "2026-09-01T00:00:00Z"),
    vote("4", "c2", 2, "2026-09-03T00:00:00Z"),
    { ...vote("5", "c3", 0, "2026-09-01T00:00:00Z"), vote: { kind: 0, value: 0 } },
  ]);
  assert.deepEqual(rows.map((r) => [r.sourceId, r.vote!.value]), [["c1", 0]]);
});
