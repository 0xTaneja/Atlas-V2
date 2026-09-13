import {
  INTERNAL_ROLES,
  type Activity,
  type Annotation,
  type Curator,
  type Snapshot,
} from "../../shared/model";
import { matchesCurator } from "../../shared/curator-context";
import { buildConstellationIndex, skillKey } from "../constellation/model";

export type NetworkGrouping = "spaces" | "skills" | "topics" | "teams";
export type Relation = "all" | "member" | "editor" | "contributed";
export interface NetworkNode {
  key: string;
  id: string;
  name: string;
  kind: "curator" | "space" | "dataset" | "skill" | "topic" | "team";
  x: number;
  y: number;
  radius: number;
  detail: string;
  curator?: Curator;
}
export interface NetworkLink {
  key: string;
  from: string;
  to: string;
  relation: string;
}
/** Copy names the provenance of a relationship rather than implying collaboration. */
export function relationshipLabel(relation: string) {
  const labels: Record<string, string> = {
    member: "Member",
    editor: "Editor",
    contributed: "Contributed in the selected period",
    "profile skill": "Listed on profile",
    "imported topic": "Topic from original Atlas",
    "reviewer-assigned team": "Assigned by a reviewer",
  };
  return relation
    .split(" · ")
    .map((part) => labels[part] ?? part)
    .join(" · ");
}
export const groupingDescription: Record<NetworkGrouping, string> = {
  spaces:
    "Select a space to see its recorded members, editors and contributors.",
  skills: "Select a skill to see which curators list it on their profiles.",
  topics: "Select a topic to see its curators from original Atlas.",
  teams: "Select a team to see its private reviewer assignments.",
};
export function networkIndex(snapshot: Snapshot, events: Activity[]) {
  return buildConstellationIndex(snapshot, events);
}
export function buildNetwork({
  snapshot,
  index,
  anchorId,
  grouping,
  scope,
  relation,
  query,
  page,
  groupPage,
  compact,
  annotations = [],
}: {
  snapshot: Snapshot;
  index: ReturnType<typeof networkIndex>;
  anchorId: string;
  grouping: NetworkGrouping;
  scope: string;
  relation: Relation;
  query: string;
  page: number;
  groupPage: number;
  compact: boolean;
  annotations?: Annotation[];
}) {
  const connections = new Map<string, Map<string, Set<string>>>();
  for (const [space, people] of index.peopleBySpace)
    for (const [person, relations] of people) {
      const entries = connections.get(person) ?? new Map<string, Set<string>>();
      entries.set(space, relations);
      connections.set(person, entries);
    }
  const matchRelation = (relations: Set<string>) =>
    relation === "all" || relations.has(relation);
  const matches = snapshot.curators.filter((c) => {
    // Keep the ordinary graph aligned with the directory. Explicit searches and
    // investigations opened on an outside record can still reach every source.
    if (
      !query.trim() &&
      (index.curators.get(anchorId)?.directory ?? "listed") === "listed" &&
      c.id !== anchorId &&
      (c.directory ?? "listed") !== "listed"
    )
      return false;
    if (!matchesCurator(c, query)) return false;
    const entries = connections.get(c.id);
    if (scope !== "all")
      return !!entries?.get(scope) && matchRelation(entries.get(scope)!);
    return (
      relation === "all" ||
      (!!entries && [...entries.values()].some(matchRelation))
    );
  });
  const anchorRecord = index.curators.get(anchorId);
  const anchorSpaces = connections.get(anchorId) ?? new Map();
  const anchorSkills = new Set(anchorRecord?.skills.map(skillKey) ?? []);
  const byAnnotation = new Map(annotations.map((a) => [a.curatorId, a]));
  const sharedContext = (c: Curator) =>
    grouping === "skills"
      ? c.skills.filter((s) => anchorSkills.has(skillKey(s))).length
      : grouping === "topics"
        ? Number(
            !!c.profileContext?.topic &&
              c.profileContext.topic === anchorRecord?.profileContext?.topic,
          )
        : grouping === "teams"
          ? Number(
              !!byAnnotation.get(c.id)?.internalRole &&
                byAnnotation.get(c.id)?.internalRole ===
                  byAnnotation.get(anchorId)?.internalRole,
            )
          : [...(connections.get(c.id)?.keys() ?? [])].filter((id) =>
              anchorSpaces.has(id),
            ).length;
  // Prioritize actual shared context. Name/identity ordering is only a stable tie breaker, never a score.
  const density = (c: Curator) => connections.get(c.id)?.size ?? 0;
  matches.sort(
    (a, b) =>
      sharedContext(b) - sharedContext(a) ||
      Number(b.identity === "resolved") - Number(a.identity === "resolved") ||
      Number(density(a) === 0) - Number(density(b) === 0) ||
      density(a) - density(b) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
  const anchor = matches.find((c) => c.id === anchorId);
  const rest = matches.filter((c) => c.id !== anchor?.id);
  const pageSize = (compact ? 4 : 6) - (anchor ? 1 : 0);
  const pageCount = Math.max(1, Math.ceil(rest.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const people = [
    ...(anchor ? [anchor] : []),
    ...rest.slice(currentPage * pageSize, (currentPage + 1) * pageSize),
  ];
  let groups: Omit<NetworkNode, "x" | "y">[];
  if (grouping === "spaces") {
    groups = snapshot.spaces
      .filter((s) => scope === "all" || s.id === scope)
      .map((s) => ({
        key: `space:${s.id}`,
        id: s.id,
        name: s.name,
        kind: s.kind === "dataset" ? "dataset" : "space",
        radius: s.kind === "dataset" ? 7 : 10,
        detail: s.kind === "dataset" ? "Dataset space" : "Canonical space",
      }));
    const known = new Set(groups.map((g) => g.id));
    for (const c of people)
      for (const [id, relations] of connections.get(c.id) ?? []) {
        if (
          known.has(id) ||
          (scope !== "all" && scope !== id) ||
          !matchRelation(relations)
        )
          continue;
        known.add(id);
        groups.push({
          key: `space:${id}`,
          id,
          name: `Geo space ${id.slice(0, 7)}…`,
          kind: "space",
          radius: 8,
          detail: "Outside mapped spaces",
        });
      }
  } else if (grouping === "skills") {
    const keys = [
      ...new Set(people.flatMap((c) => c.skills.map(skillKey).filter(Boolean))),
    ];
    keys.sort(
      (a, b) =>
        (index.peopleBySkill.get(b)?.size ?? 0) -
          (index.peopleBySkill.get(a)?.size ?? 0) || a.localeCompare(b),
    );
    groups = keys.map((id) => ({
      key: `skill:${id}`,
      id,
      name: index.skillLabels.get(id) ?? id,
      kind: "skill",
      radius: 9,
      detail: "Shared profile skill",
    }));
  } else {
    const ids = [
      ...new Set(
        people
          .map((c) =>
            grouping === "topics"
              ? c.profileContext?.topic
              : byAnnotation.get(c.id)?.internalRole,
          )
          .filter(Boolean),
      ),
    ] as string[];
    groups = ids.map((id) => ({
      key: `${grouping}:${id}`,
      id,
      name:
        grouping === "teams"
          ? INTERNAL_ROLES[id as keyof typeof INTERNAL_ROLES].label
          : id,
      kind: grouping === "teams" ? "team" : "topic",
      radius: 10,
      detail:
        grouping === "teams"
          ? "Private reviewer-assigned team"
          : "Topic from original Atlas",
    }));
  }
  // Keep the current curator's contexts in the first window, with the most shared
  // first. Contexts without a visible relationship remain reachable by paging.
  const hasContext = (c: Curator, g: Omit<NetworkNode, "x" | "y">) => {
    if (grouping === "spaces") {
      const relations = connections.get(c.id)?.get(g.id);
      return !!relations && matchRelation(relations);
    }
    if (grouping === "skills")
      return c.skills.some((s) => skillKey(s) === g.id);
    if (grouping === "topics") return c.profileContext?.topic === g.id;
    return byAnnotation.get(c.id)?.internalRole === g.id;
  };
  groups.sort(
    (a, b) =>
      Number(!!anchor && hasContext(anchor, b)) -
        Number(!!anchor && hasContext(anchor, a)) ||
      people.filter((c) => hasContext(c, b)).length -
        people.filter((c) => hasContext(c, a)).length ||
      a.name.localeCompare(b.name),
  );
  const groupSize = compact ? 4 : 6;
  const groupPages = Math.max(1, Math.ceil(groups.length / groupSize));
  const currentGroupPage = Math.min(groupPage, groupPages - 1);
  const shownGroups = groups.slice(
    currentGroupPage * groupSize,
    (currentGroupPage + 1) * groupSize,
  );
  const nodes: NetworkNode[] = shownGroups.map((g) => ({ ...g, x: 0, y: 0 }));
  people.forEach((c) =>
    nodes.push({
      key: `curator:${c.id}`,
      id: c.id,
      kind: "curator",
      name: c.name,
      curator: c,
      x: 0,
      y: 0,
      radius: 14,
      detail:
        c.identity === "resolved"
          ? "Geo curator"
          : "Unresolved source identity",
    }),
  );
  const links: NetworkLink[] = [];
  for (const c of people)
    for (const g of shownGroups) {
      let detail = "";
      if (grouping === "spaces") {
        const relations = connections.get(c.id)?.get(g.id);
        if (relations && matchRelation(relations))
          detail = relation === "all" ? [...relations].join(" · ") : relation;
      } else if (grouping === "skills" && c.skills.map(skillKey).includes(g.id))
        detail = "profile skill";
      else if (grouping === "topics" && c.profileContext?.topic === g.id)
        detail = "imported topic";
      else if (
        grouping === "teams" &&
        byAnnotation.get(c.id)?.internalRole === g.id
      )
        detail = "reviewer-assigned team";
      if (detail)
        links.push({
          key: `${c.id}:${g.key}`,
          from: `curator:${c.id}`,
          to: g.key,
          relation: detail,
        });
    }
  return {
    nodes,
    links,
    people,
    total: matches.length,
    pageCount,
    currentPage,
    groupPages,
    currentGroupPage,
    groupTotal: groups.length,
  };
}

/** A legible local map: the current record's links plus one real shared context per peer. */
export function focusedNetworkLinks(
  links: NetworkLink[],
  anchorId: string,
  selected: string | null,
) {
  const anchor = `curator:${anchorId}`,
    contexts = new Set(links.filter((e) => e.from === anchor).map((e) => e.to));
  const peers = new Set<string>();
  return links.filter((e) => {
    if (e.from === anchor || e.from === selected || e.to === selected)
      return true;
    if (contexts.has(e.to) && !peers.has(e.from)) {
      peers.add(e.from);
      return true;
    }
    return false;
  });
}
/** Stable concentric layout. Selection changes emphasis, never node positions. */
export function layoutNetwork(
  nodes: NetworkNode[],
  width: number,
  height: number,
  compact: boolean,
  anchorId = nodes.find((n) => n.kind === "curator")?.id,
) {
  const anchor = nodes.find((n) => n.kind === "curator" && n.id === anchorId);
  const peers = nodes.filter((n) => n.kind === "curator" && n !== anchor);
  const contexts = nodes.filter((n) => n.kind !== "curator");
  const cx = width / 2,
    cy = height / 2 - 12;
  const rx = Math.max(30, width / 2 - (compact ? 60 : 80));
  const ry = Math.max(25, height / 2 - 70);
  return nodes.map((node) => {
    if (node === anchor)
      return { ...node, x: cx, y: cy, radius: compact ? 29 : 34 };
    const person = node.kind === "curator";
    const index = (person ? peers : contexts).indexOf(node);
    let x: number, y: number;
    if (compact) {
      // A tall mobile canvas gives labels their own row at each orbit.
      const positions = person
        ? [
            [0, -1],
            [-1, 0.05],
            [1, 0.05],
            [0, 1],
          ]
        : [
            [-0.84, -0.51],
            [0.84, -0.51],
            [-0.84, 0.65],
            [0.84, 0.65],
          ];
      const p = positions[index % positions.length];
      x = cx + p[0] * rx;
      y = cy + p[1] * ry;
    } else {
      const angle =
        -Math.PI / 2 +
        (index * Math.PI * 2) /
          Math.max(1, person ? peers.length : contexts.length) +
        (person ? 0 : Math.PI / 6);
      x = cx + Math.cos(angle) * rx * (person ? 1 : 0.59);
      y = cy + Math.sin(angle) * ry * (person ? 1 : 0.56);
    }
    return { ...node, x, y, radius: person ? (compact ? 22 : 24) : 17 };
  });
}
export function edgePath(
  a: { x: number; y: number },
  b: { x: number; y: number },
  i: number,
) {
  return `M${a.x} ${a.y} Q${(a.x + b.x) / 2 + (i % 2 ? 22 : -22)} ${(a.y + b.y) / 2 + 25} ${b.x} ${b.y}`;
}
