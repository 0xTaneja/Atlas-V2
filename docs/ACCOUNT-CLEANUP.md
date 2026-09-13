# Account cleanup — 2026-09-10

The user authorized a reversible cleanup of the existing Atlas-V2 accounts, with a temporary backup and a report for human review. The original `Atlas/` was left intact.

## Applied result

| Population | Records |
| --- | ---: |
| Main curator directory | 424 |
| Needs human review | 641 |
| Archived and still accessible | 37 |
| All records | 1,102 |

All 1,078 prior V2 record IDs remain. A fresh complete roster traversal discovered 24 additional account IDs; those were resolved through explicit person-profile links and retained. Three redundant records are preserved as aliases: one legacy/account consolidation and two exact profile-only aliases. Accounts sharing a profile were not automatically merged.

The source identity/roster check completed at **2026-09-10 14:47 UTC**, finding 907 personal accounts, 858 Person + Space profiles and 1,603 member/editor relationships across the 15 configured spaces. Existing non-personal actor IDs were checked separately: nine resolve to DAO spaces, and 58 account IDs were not returned. Neither finding is treated as a bot/inactivity verdict.

Contribution history remains the **2026-09-06 19:01 UTC** snapshot. All 24,815 activities and 271 proposals are unchanged. The workspace keeps that older snapshot timestamp and separately describes the newer identity/roster coverage.

## Inclusion rules

- Preserve reviewed curator/team inclusion, including inactive people, unless an existing duplicate/test decision or an identity contradiction requires separate handling.
- Otherwise require a resolved profile and recorded membership/editor role or source-attributed contribution in a tracked space.
- Place unresolved identities, outside-scope records, unreviewed shared-profile accounts, and names suggesting placeholders/test/automation into review. Names only trigger investigation; they never establish a bot or Sybil classification.
- Archive the 34 existing duplicate/test assessments and three redundant aliases, retaining IDs and source history.
- Do not use missing avatars, low contribution counts, same-name matches or source absence to label people as abusive/inactive.
- Trim profile formatting and deduplicate equivalent skill labels. Source identities are linked by IDs; legacy links must be unique and corroborated. Existing reviewed account records cannot be absorbed automatically.

The directory selector offers Directory, Needs review, Archived and All source records. Aliases link to the canonical profile. Editor investigations keep all source records available. Private assessments and audit events are untouched.

## Backup and human review

The private run directory is:

`data/runtime/cleanup/2026-09-10T14-46-28.432Z/`

It contains `REPORT.md`, searchable `review.html`, `review.csv`, complete before/after decisions, fresh source evidence, original snapshot/accounts/history/migration, database snapshot, 378 annotations and review audit backup. SHA-256 hashes are recorded in `manifest.json`. `verification.json` records preservation and database/cache parity checks.

The backup directory has owner-only access and is excluded from Vite serving by the existing `**/data/**` denial. No authentication secrets or sessions were copied.

```bash
node --import tsx scripts/cleanup-accounts.ts verify
node --import tsx scripts/cleanup-accounts.ts restore /absolute/path/to/the/run
```

Restore is provided but has **not been executed against the live cleanup**. It checks backups and refuses to overwrite later source or reviewer changes. It restores the app's source snapshot/cache and disables recurring cleanup; it does not roll back reviewer decisions. The backup is a logical application-data backup, not a physical Neo4j store image.

Subsequent sync runs reapply the policy. If reviewer storage is unavailable, previous directory choices remain and newly discovered records await review. The cleanup utility does not start a background worker.

## Validation

- 62 tests passed, including six cleanup tests for identity safety, ambiguous names, legacy consolidation, evidence preservation, DAO actors, directory access and idempotence.
- TypeScript and production build passed.
- Desktop/mobile public and isolated-editor browser workflows passed, including all four directory scopes, comparison, graph navigation, source inspection, review save/conflict handling and logout.
- Post-apply verification confirmed all original record/account IDs and source activity/proposals are preserved, all 378 assessments and their audit are unchanged, database/cache snapshots agree, and rerunning the cleanup produces the same snapshot.

Human judgment remains necessary for the review population. The 424 directory records are not a certified count of unique human curators.
