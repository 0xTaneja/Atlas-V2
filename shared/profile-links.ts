import type { Curator, ProfileLink } from "./model";

export type PublicLink = ProfileLink & { followers?: number };
const LEGACY_LABELS = { x: "X", github: "GitHub", linkedin: "LinkedIn" } as const;

/** Every public link Atlas knows for a person: Geo profile values first, then the
 * platforms retained from the original Atlas export, with their historical
 * follower counts attached by platform. One entry per platform. */
export function publicLinks(curator: Curator): PublicLink[] {
  const counts = curator.profileContext?.followers ?? {};
  const legacyCount = (platform: string) =>
    (platform in counts
      ? counts[platform as keyof typeof counts]
      : undefined) ??
    curator.profileContext?.links.find((l) => l.platform === platform)
      ?.followers;
  const out = new Map<string, PublicLink>();
  for (const link of curator.geoProfile?.links ?? [])
    if (!out.has(link.platform)) {
      const followers = legacyCount(link.platform);
      out.set(link.platform, {
        ...link,
        ...(followers != null ? { followers } : {}),
      });
    }
  for (const link of curator.profileContext?.links ?? [])
    if (!out.has(link.platform))
      out.set(link.platform, {
        platform: link.platform,
        label: LEGACY_LABELS[link.platform],
        url: link.url,
        ...(link.followers != null ? { followers: link.followers } : {}),
      });
  return [...out.values()];
}
/** "Researcher · Geo" from Geo's Roles and Works at relations. */
export function headline(curator: Curator) {
  const role = curator.geoProfile?.roles[0],
    org = curator.geoProfile?.organizations[0];
  return { role, org, text: [role, org].filter(Boolean).join(" · ") };
}
