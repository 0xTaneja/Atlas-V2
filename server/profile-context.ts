import { resolve } from "node:path";
import type { Curator, Snapshot } from "../shared/model";
import { readJson, LEGACY } from "./files";

interface PublicLegacyProfile {
  entityId: string;
  theme?: string;
  socialLinks?: Partial<Record<"x" | "github" | "linkedin", string>>;
  xFollowers?: number;
  ghFollowers?: number;
  liFollowers?: number;
}
export function publicSocialUrl(
  raw: unknown,
  platform: "x" | "github" | "linkedin",
) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const text = raw.trim();
  if (/^(n\/?a|none|null|undefined|unavailable|-)$/i.test(text)) return null;
  const defaults = {
    x: "https://x.com/",
    github: "https://github.com/",
    linkedin: "https://www.linkedin.com/in/",
  };
  const allowed = {
    x: ["x.com", "twitter.com"],
    github: ["github.com"],
    linkedin: ["linkedin.com"],
  };
  try {
    const value = /^[\w.-]+\.[a-z]{2,}\//i.test(text)
      ? `https://${text}`
      : /^@?[\w-]+$/.test(text)
        ? defaults[platform] + text.replace(/^@/, "")
        : text;
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "");
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !allowed[platform].includes(host) ||
      url.username ||
      url.password ||
      url.pathname === "/"
    )
      return null;
    url.protocol = "https:";
    url.search = "";
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}
export function withProfileContext(
  snapshot: Snapshot,
  rows: PublicLegacyProfile[],
): Snapshot {
  const byId = new Map(rows.map((row) => [row.entityId, row]));
  return {
    ...snapshot,
    curators: snapshot.curators.map((c) => {
      // Ambiguous/multiple legacy associations stay unresolved; never join by display name.
      if (c.legacyIds.length !== 1) return c;
      const row = byId.get(c.legacyIds[0]);
      if (!row) return c;
      const links: NonNullable<Curator["profileContext"]>["links"] = [];
      const counts: Partial<Record<"x" | "github" | "linkedin", number>> = {};
      for (const platform of ["x", "github", "linkedin"] as const) {
        const url = publicSocialUrl(row.socialLinks?.[platform], platform);
        const followers =
          row[
            platform === "github"
              ? "ghFollowers"
              : platform === "linkedin"
                ? "liFollowers"
                : "xFollowers"
          ];
        if (
          typeof followers === "number" &&
          Number.isFinite(followers) &&
          followers >= 0
        )
          counts[platform] = followers;
        if (!url) continue;
        links.push({
          platform,
          url,
          ...(typeof followers === "number" &&
          Number.isFinite(followers) &&
          followers >= 0
            ? { followers }
            : {}),
        });
      }
      return {
        ...c,
        profileContext: {
          source: "Original Atlas",
          ...(typeof row.theme === "string" && row.theme.trim()
            ? { topic: row.theme.trim() }
            : {}),
          links,
          followers: counts,
        },
      };
    }),
  };
}
let legacyProfiles: Promise<PublicLegacyProfile[]> | undefined;
export async function addProfileContext(snapshot: Snapshot) {
  legacyProfiles ??= readJson<PublicLegacyProfile[]>(
    resolve(LEGACY, "curators.json"),
    [],
  );
  return withProfileContext(snapshot, await legacyProfiles);
}
