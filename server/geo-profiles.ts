import { graphql } from "./geo";
import { cacheGeoCover, ipfsImageUri } from "./avatars";
import { countryPoint } from "../shared/countries";
import type {
  Curator,
  GeoProfile,
  ProfileLink,
  Snapshot,
} from "../shared/model";

/** Geo's public "Geo team" list and the list-item relation type, verified 2026-09-23. */
export const GEO_TEAM_LIST = "ec0f35a0466c444791dbbb6811170760";
const COLLECTION_ITEM = "a99f9ce12ffa4dac8c61f6310d46064a";
/** Image URL property on image entities (shared with avatars). */
const IMAGE_PROPERTY = "8a743832c0944a62b6650c3cc2f9c7bc";
const RECHECK_MS = 24 * 3600000;
const COVER_BUDGET = 25;
/** Bump when mapGeoProfile changes so every profile is reread on the next sync. */
export const PROFILE_VERSION = 2;

/** Text properties that hold a public link, keyed by Geo's property name. */
const LINK_PROPERTIES: Record<string, { platform: string; base?: string; hosts?: string[] }> = {
  x: { platform: "x", base: "https://x.com/", hosts: ["x.com", "twitter.com"] },
  twitter: { platform: "x", base: "https://x.com/", hosts: ["x.com", "twitter.com"] },
  github: { platform: "github", base: "https://github.com/", hosts: ["github.com"] },
  linkedin: {
    platform: "linkedin",
    base: "https://www.linkedin.com/in/",
    hosts: ["linkedin.com"],
  },
  website: { platform: "website" },
  "web url": { platform: "website" },
  substack: { platform: "substack", hosts: ["substack.com"] },
  facebook: { platform: "facebook", base: "https://www.facebook.com/", hosts: ["facebook.com", "fb.com"] },
  instagram: { platform: "instagram", base: "https://www.instagram.com/", hosts: ["instagram.com"] },
  youtube: { platform: "youtube", hosts: ["youtube.com", "youtu.be"] },
  telegram: { platform: "telegram", base: "https://t.me/", hosts: ["t.me", "telegram.me"] },
  farcaster: { platform: "farcaster", base: "https://warpcast.com/", hosts: ["warpcast.com", "farcaster.xyz"] },
  bluesky: { platform: "bluesky", base: "https://bsky.app/profile/", hosts: ["bsky.app"] },
  mastodon: { platform: "mastodon" },
  medium: { platform: "medium", base: "https://medium.com/@", hosts: ["medium.com"] },
  discord: { platform: "discord", hosts: ["discord.gg", "discord.com"] },
  tiktok: { platform: "tiktok", base: "https://www.tiktok.com/@", hosts: ["tiktok.com"] },
  lens: { platform: "lens", hosts: ["hey.xyz", "lenster.xyz"] },
};
export const LINK_LABELS: Record<string, string> = {
  x: "X",
  github: "GitHub",
  linkedin: "LinkedIn",
  website: "Website",
  substack: "Substack",
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  telegram: "Telegram",
  farcaster: "Farcaster",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
  medium: "Medium",
  discord: "Discord",
  tiktok: "TikTok",
  lens: "Lens",
};
const hostOf = (url: URL) => url.hostname.replace(/^www\./, "");

/** Turns a Geo profile text value into a safe public https link, or null. Handles
 * become platform URLs; full URLs must sit on the platform's own host. */
export function profileLink(property: string, raw: unknown): ProfileLink | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || /^(n\/?a|none|null|undefined|unavailable|-)$/i.test(text))
    return null;
  const spec = LINK_PROPERTIES[property.trim().toLowerCase()];
  try {
    let url: URL;
    if (/^https?:\/\//i.test(text)) url = new URL(text);
    else if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(text)) url = new URL(`https://${text}`);
    else if (spec?.base && /^@?[\w.-]{1,80}$/.test(text))
      url = new URL(spec.base + text.replace(/^@/, ""));
    else return null;
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
      return null;
    url.protocol = "https:";
    url.hash = "";
    const host = hostOf(url);
    let platform = spec?.platform;
    if (spec?.hosts && !spec.hosts.some((h) => host === h || host.endsWith("." + h)))
      return null;
    if (!platform || platform === "website") {
      // A generic URL still names its platform when it points at a known host.
      const known = Object.values(LINK_PROPERTIES).find(
        (s) => s.hosts?.some((h) => host === h || host.endsWith("." + h)),
      );
      platform = known?.platform ?? "website";
    }
    // "https://github.com/" names nobody; "https://someone.substack.com/" does.
    if (
      platform !== "website" &&
      url.pathname === "/" &&
      spec?.hosts?.includes(host)
    )
      return null;
    return {
      platform,
      label: LINK_LABELS[platform] ?? property.trim(),
      url: url.href,
    };
  } catch {
    return null;
  }
}
interface ProfileRow {
  id: string;
  createdAt: string | null;
  valuesList: {
    propertyId: string;
    spaceId: string;
    text: string | null;
    property: { name: string | null; dataTypeName: string | null } | null;
  }[];
  relationsList: {
    position: string | null;
    spaceId: string;
    toEntityId: string;
    typeEntity: { name: string | null } | null;
    toEntity: {
      id: string;
      name: string | null;
      valuesList: {
        propertyId: string;
        text: string | null;
        point: string | null;
        property: { name: string | null } | null;
      }[];
    } | null;
  }[];
}
/** Geo orders profile relations by their fractional position; the current job or
 * latest school comes first, so the first name is the headline. */
const names = (row: ProfileRow, relation: string) =>
  [
    ...new Set(
      row.relationsList
        .filter((r) => r.typeEntity?.name === relation && r.toEntity?.name?.trim())
        .sort((a, b) => (a.position ?? "").localeCompare(b.position ?? ""))
        .map((r) => r.toEntity!.name!.trim()),
    ),
  ].slice(0, 40);
const parsePoint = (point: string | null | undefined) => {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(point ?? "");
  if (!m) return null;
  const lat = Number(m[1]),
    lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};
/** Pure mapping from a Geo profile record to Atlas's public profile facts. */
export function mapGeoProfile(
  curator: Curator,
  row: ProfileRow,
  checkedAt: string,
  geoTeam: Set<string>,
): GeoProfile {
  const own = new Set(curator.accountIds);
  const links = new Map<string, ProfileLink>();
  const textValues = row.valuesList
    .filter((v) => v.property?.dataTypeName === "Text" && v.text?.trim())
    .sort((a, b) => Number(own.has(b.spaceId)) - Number(own.has(a.spaceId)));
  for (const v of textValues) {
    const property = v.property?.name?.trim() ?? "";
    if (!property || ["name", "description", "markdown content"].includes(property.toLowerCase()))
      continue;
    const known = property.toLowerCase() in LINK_PROPERTIES;
    if (!known && !/^https?:\/\//i.test(v.text!.trim())) continue;
    const link = profileLink(property, v.text);
    if (link && !links.has(link.url)) links.set(link.url, link);
  }
  const place = (relation: string) =>
    row.relationsList.find(
      (r) => r.typeEntity?.name === relation && r.toEntity?.name?.trim(),
    );
  const lives = place("Lives in"),
    country = place("Country of residence");
  let location: GeoProfile["location"];
  for (const [rel, kind] of [
    [lives, "lives-in"],
    [country, "country"],
  ] as const) {
    if (!rel) continue;
    const name = rel.toEntity!.name!.trim();
    const point = parsePoint(rel.toEntity!.valuesList.find((v) => v.point)?.point);
    if (point) {
      location = { name, ...point, source: "geo", relation: kind };
      break;
    }
    const lookup = countryPoint(name);
    if (lookup && !location)
      location = { name, lat: lookup.lat, lng: lookup.lng, source: "country-lookup", relation: kind };
    else if (!location) location = { name, source: "geo", relation: kind };
  }
  const blocks = row.relationsList
    .filter((r) => r.typeEntity?.name === "Blocks" && r.toEntity)
    .sort((a, b) => (a.position ?? "").localeCompare(b.position ?? ""))
    .map((r) =>
      r.toEntity!.valuesList.find((v) => v.property?.name === "Markdown content")?.text?.trim() ?? "",
    )
    .filter((text) => text && !/delete this text/i.test(text));
  const coverText = row.relationsList
    .find((r) => r.typeEntity?.name === "Cover" && r.toEntity)
    ?.toEntity!.valuesList.find((v) => v.propertyId === IMAGE_PROPERTY)?.text;
  const coverUri = coverText ? ipfsImageUri(coverText) : null;
  const created = Number(row.createdAt);
  return {
    version: PROFILE_VERSION,
    checkedAt,
    joinedAt:
      Number.isFinite(created) && created > 0
        ? new Date(created * 1000).toISOString()
        : null,
    links: [...links.values()].slice(0, 12),
    ...(location ? { location } : {}),
    organizations: [...names(row, "Works at"), ...names(row, "Employment")].filter(
      (v, i, all) => all.indexOf(v) === i,
    ),
    roles: names(row, "Roles"),
    skills: names(row, "Skills"),
    education: names(row, "Education"),
    ...(blocks.length ? { bio: blocks.join("\n\n").slice(0, 20000) } : {}),
    ...(coverUri ? { coverUri } : {}),
    // A previously cached cover survives until the source image changes.
    ...(coverUri && curator.geoProfile?.coverUri === coverUri && curator.geoProfile.cover
      ? { cover: curator.geoProfile.cover }
      : {}),
    ...(geoTeam.has(row.id) ? { geoTeam: true } : {}),
  };
}
async function geoTeamMembers(): Promise<Set<string>> {
  const r = await graphql<{
    entity: { relationsList: { toEntityId: string }[] } | null;
  }>(
    `query AtlasGeoTeam($id: UUID!, $type: UUID!) { entity(id: $id) { relationsList(first: 200, filter: {typeId: {is: $type}}) { toEntityId } } }`,
    { id: GEO_TEAM_LIST, type: COLLECTION_ITEM },
  );
  return new Set(r.entity?.relationsList.map((r) => r.toEntityId) ?? []);
}
const PROFILE_QUERY = `query AtlasProfileContext($ids: [UUID!]!) { entitiesConnection(first: 50, filter: {id: {in: $ids}}) { nodes { id createdAt valuesList(first: 60) { propertyId spaceId text property { name dataTypeName } } relationsList(first: 150) { position spaceId toEntityId typeEntity { name } toEntity { id name valuesList(first: 20) { propertyId text point property { name } } } } } } }`;

/** Reads every linked Geo profile at most once a day and stores the public facts
 * Atlas shows on cards, season pages, profiles and the map. Bounded: at most 25
 * new cover images are fetched per run; the rest wait for the next sync. */
export async function syncGeoProfiles(snapshot: Snapshot, now = Date.now()) {
  const checkedAt = new Date(now).toISOString();
  const due = snapshot.curators.filter(
    (c) =>
      c.profileId &&
      !c.duplicateOf &&
      (!c.geoProfile ||
        c.geoProfile.version !== PROFILE_VERSION ||
        now - Date.parse(c.geoProfile.checkedAt) > RECHECK_MS),
  );
  const byProfile = new Map<string, Curator[]>();
  for (const c of due) byProfile.set(c.profileId!, [...(byProfile.get(c.profileId!) ?? []), c]);
  const ids = [...byProfile.keys()];
  let geoTeam = new Set<string>();
  let teamError = "";
  try {
    geoTeam = await geoTeamMembers();
  } catch (e) {
    teamError = (e as Error).message;
  }
  let updated = 0,
    failed = 0;
  for (let offset = 0; offset < ids.length; offset += 50) {
    const wanted = ids.slice(offset, offset + 50);
    try {
      const r = await graphql<{ entitiesConnection: { nodes: ProfileRow[] } }>(
        PROFILE_QUERY,
        { ids: wanted },
      );
      for (const row of r.entitiesConnection.nodes)
        for (const curator of byProfile.get(row.id) ?? []) {
          const previous = curator.geoProfile;
          curator.geoProfile = mapGeoProfile(
            curator,
            row,
            checkedAt,
            teamError ? new Set(previous?.geoTeam ? [row.id] : []) : geoTeam,
          );
          if (curator.geoProfile.skills.length && !curator.skills.length)
            curator.skills = curator.geoProfile.skills;
          updated++;
        }
    } catch {
      failed++;
    }
  }
  if (!teamError)
    for (const c of snapshot.curators)
      if (c.geoProfile && c.profileId)
        c.geoProfile.geoTeam = geoTeam.has(c.profileId) || undefined;
  let covers = 0,
    coverFailures = 0;
  for (const c of snapshot.curators) {
    const p = c.geoProfile;
    if (!p?.coverUri || p.cover || covers >= COVER_BUDGET) continue;
    try {
      p.cover = await cacheGeoCover(p.coverUri);
      covers++;
    } catch {
      coverFailures++;
    }
  }
  const total = snapshot.curators.filter((c) => c.geoProfile).length;
  const located = snapshot.curators.filter((c) => c.geoProfile?.location?.lat != null).length;
  snapshot.coverage = snapshot.coverage.filter((c) => c.source !== "Profile context");
  snapshot.coverage.push({
    source: "Profile context",
    state: failed && !updated ? "unavailable" : "partial",
    detail: `${total} Geo profiles carry public context (links, location, roles, skills, bio, cover, joined date); ${updated} refreshed this run, ${failed} batches unavailable. ${located} people have a mappable location. ${covers} cover images cached${coverFailures ? `, ${coverFailures} failed` : ""}. Profiles are rechecked daily. Geo team membership comes from Geo's public list${teamError ? " (unavailable this run; previous values kept)" : ""}.`,
  });
}
