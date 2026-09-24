# Activity and curator analytics

Implemented against `atlas-goals.txt` on 2026-09-16, refined following the 2026-09-17 and 2026-09-20 feedback. See [the latest QA checklist](QA-SEPTEMBER-20.md). This is the active product direction; earlier graph/world design documents describe historical interfaces. Email outreach remains on hold.

## Requested changes

| Request                   | Delivered behavior                                                                                                                                                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Activity first            | Empty URL opens Activity, with the community pulse hero moved out of People. Selectable animated periods open the matching contribution stream.                                                                                                                                                |
| Individual activity       | Person filter uses stable record IDs, works across analytical views, and persists in saved views and exports. Options follow the directory scope: archived bots are absent by default and inspectable only when all canonical source records are explicitly selected.                          |
| Debate contributions      | Verified Geo Debate type, edit-history authorship, contribution filter and source inspection. Debate recording is distinct from debate participation; speakers are never attributed by their names.                                                                                            |
| Longer history            | 7, 30, 90, 180, 365 days and all available history; 90 days by default. Existing history is reused, with no extra Geo requests from analytics navigation.                                                                                                                                      |
| People directory          | Renamed navigation; recent contributions and most recent activity are defaults; filters are visible immediately.                                                                                                                                                                               |
| Followers                 | All available imported **X, GitHub and LinkedIn** counts on cards and exports, with ascending/descending sorting per platform. Numeric threshold filters removed. Missing counts remain unknown and sort last; zero is a real count. Counts are historical, not live social-platform metrics.  |
| Activity on cards         | Stronger recent-work summaries, contribution rhythm and automatic activity status, with reduced-motion support.                                                                                                                                                                                |
| Active / Inactive         | Automatic 90-day observation labels. They do not overwrite reviewer classifications, risk, directory cleanup, or account type.                                                                                                                                                                 |
| Team roles                | Since 24 September: Geo team roles (Core Team, Core Dev, Content Editor, Content Dev) are assigned; S1 Curator and Debater are observed from the join date and debate participation, and a retained manual value reads as none.                                                                |
| Stars and tiers           | 1–2 stars Copper; 3 Silver; 4 Gold; 5 Platinum. New ordinary saves normalize the tier on the server. Imported legacy values remain preserved until the record is edited. Unrated legacy tiers are displayed as legacy values.                                                                  |
| Proposal context          | Author, space, version, timing, state, recorded tallies, detail reader and direct Geo proposal links.                                                                                                                                                                                          |
| Remove graphs             | Topics / Skills / Space graph view removed from the active profile UI. Factual tags, social links, filters, memberships and profile comparisons remain. The profile has Overview, Milestones and Activity.                                                                                     |
| Simplify evidence         | Optional **Save to review** in the profile source reader; old immutable citations and their numbering remain intact.                                                                                                                                                                           |
| Remove shared connections | The profile no longer contains “FOLLOW THE CONNECTIONS / Shared spaces.” Actual membership and contribution spaces remain available.                                                                                                                                                           |
| Milestone layout          | Toolbar participates in normal layout; a responsive timeline separates date, title, description and source action. Switching profiles/views resets the content scroll position.                                                                                                                |
| Visual refinement         | Light cream navigation, forest contribution panels, raspberry selections/actions, larger labels, unified metric strips and restrained card borders. Source, profile, directory and editor surfaces share the same tokens in `src/refinement.css`.                                              |
| Confirmed bots            | Manually assessed automation is archived by cleanup, even if it has memberships or prior positive assessments. History stays available under explicit all-record/archive views. Web Knowledge was classified and archived locally at the user's request, with a backup and review audit entry. |
| Email / re-engagement     | **On hold.** No curator email harvesting, templates, sends or outreach scheduling added. Existing Privy sign-in is unaffected.                                                                                                                                                                 |

The 90-day activity rule, star mapping and simplified source action are documented defaults and can be adjusted without rewriting source history.

## New workflows

- **What changed?** compares consecutive periods for each person: first observed, returned, no recent contributions, increased or decreased work. Each result opens its underlying sources or an authorized editor review. An **editors-only Stats section** (`shared/analytics.ts#engagementStats`, `src/EngagementStats.tsx`) leads the page for signed-in editors; visitors never see it, and the figures are not computed for them: distinct-contributor tiles for the last 24 hours, 7 days and 30 days, each compared with the equal preceding window; a directory share, new and returned counts; and daily and weekly contributor charts. The cards below filter by change state from the "Every change" menu. The section is gated on the editor role (`editor` prop, `src/ActivityWorkspace.tsx`), because engagement statistics describe the community rather than a single contribution record, and the tiles open the named people behind each number. The gate is a UI one: the underlying snapshot is public, so the numbers are derivable by anyone with it. These figures come from `buildAnalytics`, so they share its population, dedup, filter and stale-snapshot rules, and they count *contributors* — Atlas has no login or session data, so "active" always means at least one recorded contribution in the window, never a site visit.
- Each change state (more contributions, fewer, first observed, returned, no recent contributions) has its own colour in `src/refinement.css`, always paired with an icon and a label. A tiny previous count is shown as a multiplier (`1,240×`) rather than an unreadable percentage; first observed and returned show "New"/"Back" instead of a percentage computed from zero. The page animates with the `motion` package, gated by `prefers-reduced-motion` through `MotionConfig`.
- **Retention removed:** its navigation, view and saved-view choice were removed following QA; old `#retention` links open Activity. The historical pure cohort helper remains covered by tests.
- **Achievements** (called milestones before 24 September) identify the earliest recorded contribution, proposal and governance vote; three distinct contribution days; work explicitly attributed to three spaces; and the first observed return after a 30-day gap. Every achievement opens the supporting source. On Activity they are a lens on the contribution stream; on a profile they are a tab.
- **Governance reporting** exposes a proposal register, execution and voting states, recorded tallies, and median creation-to-execution time. State filters and direct proposal links connect reporting to inspection.
- **Space health** compares contributions and contributors, returning contributors and the share of work attributed to the two most active contributors. This is a concentration measure, not a quality or trust score.
- **Saved views** retain up to eight named sets of public filters in the current browser. They are dynamic filter presets, not shared server-side cohorts. They contain no private assessments.
- **Exports and briefs** provide a CSV comparison and a deterministic Markdown contribution summary. The brief is generated from the same calculations, without an external AI service or new data disclosure.
- **Review follow-up** adds an optional owner, normal/high/urgent priority, UTC due date and reason. The team directory supports follow-up, overdue and urgent filters. These fields use the existing authenticated, revision-checked save and audit trail. They send no notifications.
- **Community-call participation** adds a filter and profile/card tag using Geo's public attendance records, with call-level evidence links. See [source contracts and coverage](COMMUNITY-CALLS.md). Attendance stays separate from authored contribution metrics.

## Metric contract

Calculations live in `shared/analytics.ts`; UI lives in `src/ActivityWorkspace.tsx`. Existing private classifications are not analytical source facts.

### Population and deduplication

Default population: listed directory records. An explicit alternative includes all canonical source records, including review/archive states. Aliases with `duplicateOf` are excluded. An account linked to multiple canonical records anywhere in the snapshot is excluded from person-attributed analytics; it is never counted as several people. The definitions panel reports excluded actions and ambiguous accounts. “People” remains the product term; a record is not proof of a unique human.

Source activity and proposal events use stable, version-aware citation identity. A multi-space action counts once globally and once in each explicitly attributed space. Space totals therefore must not be summed into a global total. Typed debate/comment/ranking changes remain part of their underlying edit; filters can select them without manufacturing an extra global event.

### Debates

Geo's actual Debate Type is `fd51f93520634617be397b672b23364c`, verified against its type and instances on 2026-09-17. Other records named Debate are Skills, Tags or Pages and are not interchangeable.

Since 23 September every debate record is read each sync (`server/debates.ts`). A **Debate contribution belongs to each verified participant**: the Participants relation must point at a personal space, and the stance comes from Supported by or Opposed by when Geo lists one. The event is dated by the debate record's creation time, which the page discloses is not necessarily when the debate took place. Editing a debate record remains an ordinary edit with a `debate` observed context; the recording account is never treated as a participant, and the Debate filter matches participation only. Comment and ranking edits keep their typed contexts as before.

The local refresh discovered 13 unique debate-related edit records. It preserved earlier history, avatars, directory decisions and unrelated private reviews. Historical traversal was not advanced. These local records and the Web Knowledge assessment are private runtime data and are not included in Git or deployed automatically.

### Time

All analytical windows end at the valid source snapshot timestamp, capped at the current time. Invalid/future-dated actions do not enter counts. The current period is `(start, snapshot]`; the previous period is `(previousStart, start]`. UTC dates define distinct active days. Charts, profile activity and directory windows share this cutoff.

All-history expands contribution visibility and the included first-observed cohorts/milestones. Comparisons and comparison exports remain two consecutive **90-day** windows; these are labeled separately. Analytics never invents history older than the available source records.

Missing, invalid, future or more-than-two-day-old snapshot times display a stale state: cards and profiles say "Status paused" with the snapshot age, and the automatic status filter treats those people as unknown. Automatic activity status uses the actual current time: a valid contribution or verified community-call attendance within 90 days is Active; older recorded work with a fresh source is Inactive; missing activity/account mappings, stale data, or a source failure preventing a negative conclusion remain Unknown. Attendance additionally requires an available call response checked within two days. Partial history is disclosed. An automatic label does not establish a Sybil identity or replace a team assessment.

### Retention

First observed means the earliest matching contribution currently available, **not signup or activation time**. Space/type filters anchor cohorts to the first matching contribution. Monday UTC groups first-observed weeks.

Return intervals are measured from each person's first event: W1 is days `[7,14)`, W4 `[28,35)`, W8 `[56,63)`, W12 `[84,91)`. A person enters numerator and denominator only when the whole interval has ended by the snapshot cutoff. Pending intervals show no percentage, rather than a false zero. Partial cohort rows show eligible and pending counts. Backfilled records can change both cohort placement and observed return rates.

The selected date range selects first-observed cohort weeks; earlier matching history still establishes each person's true observed starting point. Returning contributors on Overview means a current-period contribution and any earlier observed contribution. “Returned” in What changed?/Space health is narrower: work after a completely quiet comparison period, with older history available.

### Governance

The register selects proposals **created** in the chosen period and attributed to the selected person population and space. It uses the latest available version per proposal ID. Proposal states and execution timings stop at the snapshot cutoff. “Voting ended” is not “Rejected”; “Unexecutable” is retained as the source's state. Yes/No/Abstain may represent voting power and are not assumed to be unique-voter counts. The median uses valid nonnegative creation-to-execution durations, not finalization SLA estimates. Older proposal updates may still be absent from the source cache.

## Analytics alignment

The inspected analytics work informed feature categories; Atlas implements its own curator-specific behavior and calculations. This is not a claim of exhaustive feature parity across all branches and integrations.

| Analytics category                                                   | Atlas interpretation / availability                                                                                                                                          |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Acquisition and activation                                           | First observed contribution cohorts and source-backed milestones. True signup/acquisition events are unavailable here.                                                       |
| Retention                                                            | Removed from the product following QA.                                                                                                                                       |
| User history                                                         | People profiles, global/scoped contributions, milestones and comparisons.                                                                                                    |
| Governance                                                           | Proposal states, timing, tallies, author context and direct source links.                                                                                                    |
| Cohorts / segments                                                   | Visible public filters, browser-local saved views and contributor drilldowns.                                                                                                |
| Engagement change                                                    | Consecutive-window comparisons, contributing days and space health.                                                                                                          |
| Bot / identity quality                                               | Existing directory cleanup, canonical mappings, alias exclusion, ambiguity reporting, private account/risk reviews. No classifier trained or bots guessed from low activity. |
| Follow-up operations                                                 | Private owner, priority, due date and review reason. Outreach is held.                                                                                                       |
| Reporting / metric definitions                                       | CSV, deterministic brief, coverage status and explicit calculation rules.                                                                                                    |
| Cross-app sessions, browsing, acquisition channels, session duration | Requires an authorized telemetry/event source and cross-app identity contract. Geo contribution history cannot supply these facts. Not implemented with fabricated proxies.  |
| Shared saved cohorts, scheduled reports, messaging integrations      | Further server storage/integration work; browser presets and manual exports are implemented now. Email remains explicitly held.                                              |

## Verification

- `npm run build`: production type-check and bundle.
- `node --import tsx --test --test-concurrency=1 tests/*.test.ts`: calculation, source, authentication, privacy and production checks. Database checks are explicit skips when unavailable. Sequential files prevent shared temporary-database fixtures from contaminating other integration tests.
- `ATLAS_TEST_DB_ISOLATED=1 NEO4J_URI=bolt://127.0.0.1:7699 node --import tsx --test --test-concurrency=1 tests/review-workflow.test.ts tests/security.test.ts`: use only an isolated temporary Neo4j database. The workflow test creates its own source file and records, checks tier normalization, roles, workflow, conflicts, audit, export and public exclusion, and removes only its test artifacts.
- `npm run test:browser` against a running Vite preview: intercepted source/session/review fixtures, source reading/saving, failed-save draft preservation, successful saves and reloads, roles, tiers, saved views, exports, all new tabs, 390px/320px layouts and reduced motion. If installed, the local snapshot is also read for realistic volume checks; it is not modified.

Validation artifacts are ignored under `artifacts/analytics/`. No production database migration or reseed is needed: optional workflow fields are serialized inside the existing review JSON. Deployment is a separate action; this implementation does not deploy itself.
