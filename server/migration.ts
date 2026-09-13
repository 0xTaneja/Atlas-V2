import type { Annotation, Curator } from "../shared/model";
import { blankAnnotation } from "../shared/model";
import { canonicalId, NETWORK } from "../shared/spaces";

interface LegacyRow {
  entityId: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  spaces?: string[];
  skills?: string[];
}
interface Marks {
  ratings?: Record<string, number>;
  badges?: Record<string, string>;
  statuses?: Record<string, string>;
}
export function migrateLegacy(
  rows: LegacyRow[],
  sources: { name: string; marks: Marks; automated?: boolean }[],
  avatars: Record<string, string>,
  teams: { key: string; names: string[] }[] = [],
) {
  const curators: Curator[] = [];
  const annotations: Annotation[] = [];
  const links: { curatorId: string; candidateSpaceIds: string[] }[] = [];
  for (const row of rows) {
    const id = `${NETWORK}:legacy:${row.entityId}`;
    const cid = /\/ipfs\/([a-zA-Z0-9]+)/.exec(row.avatarUrl ?? "")?.[1];
    const avatar = cid
      ? avatars[cid]
        ? `/avatars/ipfs/${avatars[cid]}`
        : `https://ipfs.io/ipfs/${cid}`
      : /^\.\/avatars\/[a-z-]+\.png$/.test(row.avatarUrl ?? "")
        ? row.avatarUrl!.slice(1)
        : "";
    curators.push({
      id,
      accountIds: [],
      legacyIds: [row.entityId],
      name: row.name,
      description: row.description ?? "",
      avatar,
      skills: row.skills ?? [],
      identity: "legacy",
    });
    links.push({
      curatorId: id,
      candidateSpaceIds: (row.spaces ?? []).flatMap((s) => {
        const m = /\/space\/([0-9a-f-]+)/i.exec(s);
        return m ? [canonicalId(m[1])] : [];
      }),
    });
    const a = blankAnnotation(id);
    const manual = sources.filter((s) => !s.automated);
    const badges = manual.flatMap((s) =>
      s.marks.badges?.[row.entityId]
        ? [{ badge: s.marks.badges[row.entityId], source: s.name }]
        : [],
    );
    a.provenance = badges.map((b) => `${b.source}: ${b.badge}`);
    a.rating =
      manual.find((s) => s.marks.ratings?.[row.entityId])?.marks.ratings?.[
        row.entityId
      ] ?? 0;
    a.legacyBadge = badges[0]?.badge;
    if (new Set(badges.map((b) => b.badge)).size > 1)
      a.conflicts.push(
        "The two manual snapshots disagree. Original effective badge retained; tier awaits review.",
      );
    switch (a.legacyBadge) {
      case "blue":
        a.internalRole = "core-team";
        break;
      case "purple":
        a.internalRole = "content-editors";
        break;
      case "green":
        a.status = "active";
        break;
      case "yellow":
        a.status = "inactive";
        break;
      case "black":
        a.status = "duplicate";
        a.accountType = "test";
        break;
      case "pink":
        a.conflicts.push(
          "Legacy Elite badge retained. Confirm Platinum mapping.",
        );
        break;
      case "red":
        a.conflicts.push(
          "Legacy Orange badge retained. Confirm activity and tier.",
        );
        break;
      case "orange":
        a.conflicts.push("Legacy grey badge has no agreed classification.");
        break;
    }
    const roleMap: Record<string, Annotation["internalRole"]> = {
      "geo-core": "core-team",
      "geo-content": "content-editors",
      "geo-dev": "core-devs",
    };
    const namedRoles = teams
      .filter((t) =>
        t.names.some(
          (n) => n.trim().toLowerCase() === row.name.trim().toLowerCase(),
        ),
      )
      .map((t) => roleMap[t.key])
      .filter(Boolean);
    if (namedRoles.length) {
      a.provenance.push(
        `Atlas/config.js named roles: ${namedRoles.join(", ")}`,
      );
      if (
        rows.filter(
          (r) => r.name.trim().toLowerCase() === row.name.trim().toLowerCase(),
        ).length === 1 &&
        namedRoles.length === 1
      )
        a.internalRole = namedRoles[0];
      else
        a.conflicts.push(
          "Named team configuration maps to multiple roles or profiles; confirm the intended role.",
        );
    }
    for (const s of sources.filter((s) => s.automated))
      if (s.marks.statuses?.[row.entityId]) {
        a.provenance.push(
          `${s.name}: automatic ${s.marks.statuses[row.entityId]} (not applied)`,
        );
        a.conflicts.push(
          "Automatic inactivity suggestion requires current activity evidence.",
        );
      }
    if (a.legacyBadge || a.rating || a.conflicts.length || a.internalRole)
      annotations.push(a);
  }
  return {
    curators,
    annotations,
    links,
    report: {
      sourceRows: rows.length,
      retainedRows: curators.length,
      missingAvatars: curators.filter((c) => !c.avatar).length,
      needsReview: annotations.filter((a) => a.conflicts.length).length,
      automaticInactivityApplied: 0,
      mergedByName: 0,
    },
  };
}
