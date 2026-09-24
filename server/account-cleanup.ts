import type { Annotation, Curator, Snapshot } from "../shared/model";
import type { AccountRecord, IdentityLink } from "./geo";
import { ensureActivityActors } from "./geo";

const PERSON = "7ed45f2bc48b419e8e4664d5ff680b0d";
const SPACE = "362c1dbddc6444bba3c4652f38a642d7";
const normalize = (s: string) =>
  s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const personProfile = (a: AccountRecord) =>
  [a.page, a.topic].find(
    (p) =>
      p?.typeIds.includes(PERSON) &&
      p.typeIds.includes(SPACE) &&
      p.name?.trim(),
  );
const hasDecision = (a?: Annotation) =>
  Boolean(
    a &&
    (a.revision ||
      a.notes ||
      a.legacyBadge ||
      a.internalRole ||
      a.tier ||
      a.rating ||
      a.status !== "new"),
  );
const retainedByReview = (a?: Annotation) =>
  Boolean(
    a &&
    (a.internalRole ||
      a.tier ||
      a.rating ||
      a.status === "active" ||
      a.status === "inactive" ||
      a.status === "dormant" ||
      a.review?.state === "completed"),
  );
/** Source accounts the team has identified as automated publishing, archived in
 * every deployment without waiting for a private assessment to be transferred. */
export const KNOWN_AUTOMATION: Record<string, string> = {
  cc0bf85a27c217d75993bc785a15b198:
    "Web Knowledge: automated content account, assessed by the team on 2026-09-20",
};

export interface CleanupDecision {
  curatorId: string;
  name: string;
  state: NonNullable<Curator["directory"]>;
  reasons: string[];
  before: Curator | null;
  after: Curator;
  changed: boolean;
}

/** Reversible normalization and roster selection. Never writes reviewer classifications. */
export function cleanAccounts(
  input: Snapshot,
  accounts: AccountRecord[],
  annotations: Annotation[],
  links: IdentityLink[],
  otherActors: (AccountRecord & { type: string })[] = [],
) {
  const snapshot = structuredClone(input);
  const before = new Map(input.curators.map((c) => [c.id, c]));
  const byAccount = new Map(accounts.map((a) => [a.id, a]));
  const byAnnotation = new Map(annotations.map((a) => [a.curatorId, a]));
  const reasons = new Map<string, string[]>();
  const add = (id: string, reason: string) =>
    reasons.set(id, [...new Set([...(reasons.get(id) ?? []), reason])]);
  ensureActivityActors(snapshot);
  const owners = new Map(
    snapshot.curators.flatMap((c) =>
      c.accountIds.map((id) => [id, c] as const),
    ),
  );
  const candidates = new Map(
    links.map((l) => [
      l.curatorId,
      [...new Set(l.candidateSpaceIds.filter((id) => byAccount.has(id)))],
    ]),
  );
  const references = new Map<string, string[]>();
  for (const [id, ids] of candidates)
    if (ids.length === 1)
      references.set(ids[0], [...(references.get(ids[0]) ?? []), id]);

  // Legacy links must be unique on both sides, with a matching name as corroboration.
  // Names never supply a link by themselves, and existing reviewed identities never get absorbed.
  for (const c of snapshot.curators) {
    if (c.accountIds.length || !c.legacyIds.length || c.duplicateOf) continue;
    const ids = candidates.get(c.id) ?? [];
    if (ids.length !== 1 || references.get(ids[0])?.length !== 1) continue;
    const profile = personProfile(byAccount.get(ids[0])!);
    if (!profile || normalize(profile.name!) !== normalize(c.name)) continue;
    const owner = owners.get(ids[0]);
    if (
      owner &&
      (owner.legacyIds.length || hasDecision(byAnnotation.get(owner.id)))
    )
      continue;
    c.accountIds = [ids[0]];
    c.profileId = profile.id;
    c.identity = "resolved";
    owners.set(ids[0], c);
    add(c.id, "resolved-unique-legacy-space-link");
    if (owner) {
      owner.accountIds = owner.accountIds.filter((id) => id !== ids[0]);
      owner.duplicateOf = c.id;
      add(owner.id, "consolidated-unique-legacy-space-link");
    }
  }

  for (const c of snapshot.curators) {
    const name = c.name.trim().replace(/[\t\r\n]+/g, " ");
    const skills = [
      ...new Map(
        c.skills.filter((s) => s.trim()).map((s) => [normalize(s), s.trim()]),
      ).values(),
    ];
    if (name !== c.name || JSON.stringify(skills) !== JSON.stringify(c.skills))
      add(c.id, "normalized-profile-formatting");
    c.name = name;
    c.skills = skills;
    if (c.duplicateOf) continue;
    const profiles = [
      ...new Map(
        c.accountIds.flatMap((id) => {
          const account = byAccount.get(id),
            profile = account && personProfile(account);
          return profile ? [[profile.id, profile] as const] : [];
        }),
      ).values(),
    ];
    if (profiles.length === 1) {
      const p = profiles[0];
      if (c.profileId && c.profileId !== p.id) {
        add(c.id, "source-profile-link-changed-needs-review");
        continue;
      }
      if (c.identity !== "resolved" || c.profileId !== p.id)
        add(c.id, "resolved-source-account-profile");
      if (c.name !== p.name!.trim()) add(c.id, "refreshed-source-name");
      c.profileId = p.id;
      c.name = p.name!.trim();
      c.description = p.description?.trim() || c.description;
      c.identity = "resolved";
    } else if (profiles.length > 1)
      add(c.id, "multiple-source-profiles-needs-review");
  }

  const profiles = new Map<string, Curator[]>();
  for (const c of snapshot.curators)
    if (c.profileId && !c.duplicateOf)
      profiles.set(c.profileId, [...(profiles.get(c.profileId) ?? []), c]);
  for (const group of profiles.values()) {
    const linked = group.filter((c) => c.accountIds.length > 0);
    if (linked.length === 1) {
      for (const c of group)
        if (
          !c.accountIds.length &&
          !c.legacyIds.length &&
          !hasDecision(byAnnotation.get(c.id))
        ) {
          c.duplicateOf = linked[0].id;
          add(c.id, "profile-only-alias-of-linked-account");
        }
    } else if (linked.length > 1) {
      for (const c of group)
        add(c.id, "shared-profile-multiple-accounts-needs-review");
    }
  }

  const memberIds = new Set(snapshot.memberships.map((m) => m.accountId));
  const spaces = new Set(snapshot.spaces.map((s) => s.id));
  const contributorIds = new Set(
    snapshot.activities
      .filter(
        (e) =>
          spaces.has(e.spaceId ?? "") ||
          e.spaceIds?.some((id) => spaces.has(id)),
      )
      .map((e) => e.accountId),
  );
  const observed = new Set(snapshot.activities.map((e) => e.accountId));
  const nonPersonal = new Set(
    otherActors.filter((a) => a.type !== "PERSONAL").map((a) => a.id),
  );
  const decisions: CleanupDecision[] = [];
  for (const c of snapshot.curators) {
    const a = byAnnotation.get(c.id);
    const has = (set: Set<string | null>) =>
      c.accountIds.some((id) => set.has(id));
    if (
      c.accountIds.some(
        (id) =>
          !byAccount.has(id) && !otherActors.some((actor) => actor.id === id),
      )
    )
      add(c.id, "account-not-returned-by-current-source");
    let state: NonNullable<Curator["directory"]> = "review";
    if (c.duplicateOf) {
      state = "archived";
      add(c.id, "preserved-alias-record");
    } else if (a?.status === "duplicate" || a?.accountType === "test") {
      state = "archived";
      add(c.id, "existing-manual-duplicate-test-decision");
    } else if (a?.accountType === "automation") {
      state = "archived";
      add(c.id, "existing-automation-assessment");
    } else if (c.accountIds.some((id) => id in KNOWN_AUTOMATION)) {
      state = "archived";
      add(c.id, "known-automation-account");
    } else if (has(nonPersonal)) {
      add(c.id, "non-personal-space-actor");
    } else if (
      reasons
        .get(c.id)
        ?.some(
          (r) =>
            r === "source-profile-link-changed-needs-review" ||
            r === "multiple-source-profiles-needs-review",
        )
    ) {
      // An existing assessment is kept, but a changed identity needs investigation.
    } else if (
      !retainedByReview(a) &&
      /\b(?:test|testing|bot)\b|^(?:john|jane) doe$|^unresolved\b/i.test(c.name)
    ) {
      add(c.id, "placeholder-test-or-automation-name-needs-review");
    } else if (retainedByReview(a)) {
      state = "listed";
      add(c.id, "preserved-manual-curator-or-team-assessment");
      if (!c.accountIds.length)
        add(c.id, "legacy-identity-still-needs-resolution");
    } else if (
      reasons
        .get(c.id)
        ?.includes("shared-profile-multiple-accounts-needs-review")
    ) {
      // Several accounts pointing at one profile are not proof of a single person.
      // Keep prior reviewed people visible; hold unreviewed counterparts separately.
    } else if (c.identity !== "resolved" || !c.accountIds.length) {
      add(c.id, "identity-needs-resolution");
    } else if (has(memberIds) || has(contributorIds)) {
      state = "listed";
      add(
        c.id,
        has(memberIds)
          ? "tracked-space-membership"
          : "tracked-space-contribution",
      );
    } else {
      add(
        c.id,
        has(observed)
          ? "activity-outside-or-without-tracked-space-attribution"
          : "no-observed-tracked-space-relationship",
      );
    }
    c.directory = state;
    const previous = before.get(c.id) ?? null;
    decisions.push({
      curatorId: c.id,
      name: c.name,
      state,
      reasons: reasons.get(c.id) ?? [],
      before: previous,
      after: c,
      changed: JSON.stringify(previous) !== JSON.stringify(c),
    });
  }
  return {
    snapshot,
    decisions,
    counts: {
      records: snapshot.curators.length,
      listed: decisions.filter((d) => d.state === "listed").length,
      review: decisions.filter((d) => d.state === "review").length,
      archived: decisions.filter((d) => d.state === "archived").length,
      resolved: decisions.filter(
        (d) =>
          d.before &&
          d.before.identity !== "resolved" &&
          d.after.identity === "resolved",
      ).length,
      aliases: decisions.filter((d) => d.after.duplicateOf).length,
      addedFromRoster: decisions.filter((d) => !d.before).length,
    },
  };
}
