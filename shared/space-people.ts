import type { Snapshot } from "./model";
/** A role is a source relationship, not inferred from contribution volume. */
export function spacePeople(
  snapshot: Snapshot,
  spaceId: string,
  role: "member" | "editor",
) {
  const accounts = new Set(
    snapshot.memberships
      .filter((m) => m.spaceId === spaceId && m.role === role)
      .map((m) => m.accountId),
  );
  return snapshot.curators
    .filter(
      (c) => !c.duplicateOf && c.accountIds.some((id) => accounts.has(id)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function spaceProposals(snapshot: Snapshot, spaceId: string) {
  const latest = new Map<string, Snapshot["proposals"][number]>();
  for (const p of snapshot.proposals)
    if (
      p.spaceId === spaceId &&
      (!latest.has(p.id) || latest.get(p.id)!.version < p.version)
    )
      latest.set(p.id, p);
  return [...latest.values()].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}
