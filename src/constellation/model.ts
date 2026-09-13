import type { Activity, Curator, Snapshot } from "../../shared/model";
import {
  activityLabel,
  citationKey,
  eventSpaces,
  type TraceGroup,
} from "../../shared/trace";

export type Focus = { kind: "curator" | "space" | "skill"; id: string };
export type NodeKind = Focus["kind"] | "source";
export interface ConstellationNode {
  key: string;
  id: string;
  kind: NodeKind;
  label: string;
  detail: string;
  color: string;
  curator?: Curator;
  event?: Activity;
}
export interface ConstellationIndex {
  curators: Map<string, Curator>;
  spaces: Map<string, Snapshot["spaces"][number]>;
  peopleBySpace: Map<string, Map<string, Set<string>>>;
  peopleBySkill: Map<string, Set<string>>;
  skillLabels: Map<string, string>;
  primarySpace: Map<string, string>;
}
export const skillKey = (skill: string) => skill.trim().toLowerCase();
export function buildConstellationIndex(
  snapshot: Snapshot,
  events: Activity[],
): ConstellationIndex {
  const curators = new Map(snapshot.curators.map((c) => [c.id, c]));
  const spaces = new Map(snapshot.spaces.map((s) => [s.id, s]));
  const accounts = new Map<string, string[]>();
  const peopleBySpace = new Map<string, Map<string, Set<string>>>();
  const peopleBySkill = new Map<string, Set<string>>();
  const skillLabels = new Map<string, string>();
  const primarySpace = new Map<string, string>();
  const connect = (space: string, person: string, relation: string) => {
    const people = peopleBySpace.get(space) ?? new Map<string, Set<string>>();
    const relations = people.get(person) ?? new Set<string>();
    relations.add(relation);
    people.set(person, relations);
    peopleBySpace.set(space, people);
  };
  for (const c of snapshot.curators) {
    for (const account of c.accountIds)
      accounts.set(account, [...(accounts.get(account) ?? []), c.id]);
    for (const skill of c.skills) {
      const key = skillKey(skill);
      if (!key) continue;
      const people = peopleBySkill.get(key) ?? new Set<string>();
      people.add(c.id);
      peopleBySkill.set(key, people);
      skillLabels.set(key, skill.trim());
    }
  }
  for (const membership of snapshot.memberships)
    for (const id of accounts.get(membership.accountId) ?? []) {
      connect(membership.spaceId, id, membership.role);
      if (!primarySpace.has(id) && spaces.has(membership.spaceId))
        primarySpace.set(id, membership.spaceId);
    }
  for (const event of events)
    if (event.accountId)
      for (const id of accounts.get(event.accountId) ?? []) {
        for (const space of eventSpaces(event))
          connect(space, id, "contributed");
      }
  return {
    curators,
    spaces,
    peopleBySpace,
    peopleBySkill,
    skillLabels,
    primarySpace,
  };
}
export function personNode(
  c: Curator,
  index: ConstellationIndex,
  detail = "Curator record",
): ConstellationNode {
  return {
    key: `curator:${c.id}`,
    kind: "curator",
    id: c.id,
    label: c.name,
    detail,
    color:
      index.spaces.get(index.primarySpace.get(c.id) ?? "")?.color ?? "#a797bd",
    curator: c,
  };
}
export function focusHub(
  focus: Focus,
  index: ConstellationIndex,
  groups: TraceGroup[],
): ConstellationNode {
  if (focus.kind === "curator") {
    const c = index.curators.get(focus.id)!;
    return personNode(
      c,
      index,
      c.identity === "resolved" ? "Geo curator" : "Identity under review",
    );
  }
  if (focus.kind === "skill")
    return {
      ...focus,
      key: `skill:${focus.id}`,
      label: index.skillLabels.get(focus.id) ?? focus.id,
      detail: "Profile skill",
      color: skillColor(focus.id),
    };
  const group = groups.find((g) => g.id === focus.id),
    space = index.spaces.get(focus.id);
  return {
    ...focus,
    key: `space:${focus.id}`,
    label: space?.name ?? group?.name ?? `Geo space ${focus.id.slice(0, 8)}…`,
    detail:
      focus.id === "unattributed"
        ? "Unattributed space context"
        : (space?.kind ?? "Outside mapped spaces"),
    color: space?.color ?? "#b5a2c9",
  };
}
export function focusNeighbours(
  focus: Focus,
  index: ConstellationIndex,
  groups: TraceGroup[],
  layer: "connections" | "skills" | "sources",
): ConstellationNode[] {
  if (focus.kind === "curator") {
    if (layer === "skills") {
      const skills = index.curators.get(focus.id)?.skills ?? [];
      return [...new Set(skills.map(skillKey).filter(Boolean))].map((id) => ({
        key: `skill:${id}`,
        kind: "skill",
        id,
        label: index.skillLabels.get(id) ?? id,
        detail: `${index.peopleBySkill.get(id)?.size ?? 0} profile records`,
        color: skillColor(id),
      }));
    }
    return groups.map((g) => ({
      key: `space:${g.id}`,
      kind: "space",
      id: g.id,
      label: g.name,
      detail: g.roles.length
        ? `${g.roles.join(" / ")} · ${g.events.length} actions`
        : `${g.events.length} observed actions`,
      color: index.spaces.get(g.id)?.color ?? "#b5a2c9",
    }));
  }
  if (
    focus.kind === "space" &&
    (layer === "sources" || focus.id === "unattributed")
  ) {
    return (groups.find((g) => g.id === focus.id)?.events ?? []).map(
      (event) => ({
        key: `source:${citationKey(event)}`,
        kind: "source",
        id: event.id,
        label: event.title || "Untitled source record",
        detail: `${activityLabel[event.kind]}${event.version == null ? "" : ` · v${event.version}`}`,
        color: "#aa92c2",
        event,
      }),
    );
  }
  const people =
    focus.kind === "skill"
      ? [...(index.peopleBySkill.get(focus.id) ?? [])].map(
          (id) => [id, "Profile skill"] as const,
        )
      : [...(index.peopleBySpace.get(focus.id) ?? [])].map(
          ([id, relations]) => [id, [...relations].join(" / ")] as const,
        );
  return people
    .map(([id, relation]) =>
      personNode(index.curators.get(id)!, index, relation),
    )
    .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}
export function skillColor(skill: string) {
  const hues = [268, 312, 200, 168, 32, 228, 145, 350];
  const hash = [...skill].reduce(
    (n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619),
    0,
  );
  return `hsl(${hues[Math.abs(hash) % hues.length]}, 48%, 58%)`;
}
export const GOLDEN_ANGLE = 2.39996322972865332;
export function landscapeLayout(count: number, width: number, height: number) {
  const rx = Math.max(90, width * 0.44),
    ry = Math.max(60, height * 0.4);
  const radius = Math.max(
    3.5,
    Math.min(22, Math.sqrt((rx * ry) / Math.max(1, count)) * 0.59),
  );
  return Array.from({ length: count }, (_, i) => {
    const angle = (i + 1) * GOLDEN_ANGLE,
      distance = Math.sqrt((i + 1) / (count + 1.12));
    return {
      x: Math.cos(angle) * distance * rx,
      y: Math.sin(angle) * distance * ry,
      r: radius,
      phase: angle,
    };
  });
}
/** An organic annular Vogel distribution leaves the central portrait and its label clear. */
export function focusLayout(count: number, width: number, height: number) {
  const rx = Math.max(120, width * 0.37),
    ry = Math.max(85, height * 0.34);
  return Array.from({ length: count }, (_, i) => {
    // On narrow canvases a single ring leaves room for the centre portrait's
    // name. The wider annulus keeps Atlas's irregular constellation spacing.
    const compact = width < 600;
    const angle = compact
        ? -Math.PI / 2 + (i * Math.PI * 2) / count
        : (i + 1) * GOLDEN_ANGLE,
      distance = compact
        ? 0.97
        : 0.64 + 0.36 * Math.sqrt((i + 1) / (count + 1));
    return {
      x: Math.cos(angle) * distance * rx,
      y: Math.sin(angle) * distance * ry,
      r: 24,
      phase: angle,
    };
  });
}
export const easeOutCubic = (n: number) =>
  1 - (1 - Math.max(0, Math.min(1, n))) ** 3;
export const easeInOutCubic = (n: number) => {
  const t = Math.max(0, Math.min(1, n));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};
