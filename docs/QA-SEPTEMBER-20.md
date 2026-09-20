# Armando QA — 20 September 2026

Implements `../atlas-goals-updated.txt` from the workspace. This supersedes the earlier 30-day status and X-only directory controls. Web Knowledge classification is a separate discussion; this change does not make a new private classification decision.

## Delivered

- Atlas capitalization in the application brand and startup state.
- X, GitHub and LinkedIn follower counts on each person card and in CSV exports. All retained nonnegative numeric counts are exposed even when the corresponding social URL is unavailable. Counts are imported from the original Atlas, not refreshed from social platforms.
- Ascending and descending follower sorting for each platform. Unknown values always sort last; recorded zeroes remain zero. Numeric threshold controls removed.
- Automatic Active / Inactive uses 90 days. Unknown remains for missing identity/history, stale snapshots, or source failures that prevent a negative conclusion. It does not write a risk or reviewer classification. Choosing a status clears the recent-contributions filter so inactive people remain discoverable.
- Multiple activity tags on cards and profiles, with a shared explanation dialog and a directory filter. One primary label is shown: Very active takes precedence over Less active, then Active. When both volume tags apply, a separate “Volume down” trend preserves Less active without repeating the status. Work chips are abbreviated to S1, S2 and Injection; their full labels and evidence remain in Activity details. Inactive and Unknown are not promoted by work tags.
- Community-call attendance, sourced from Geo's public call service and matched by account ID, adds the Community calls chip and Active community calls filter. Verified attendance within 90 days also establishes automatic Active status without increasing authored contribution totals. Activity details lists each call, its actual join date and both Geo event and attendance links.
- Space cards show source Member and Editor counts, editor previews, and unique saved proposal counts. Proposal counts are not relabeled totals of unrelated edits or votes.
- A large space window with searchable Members and Editors tabs, Proposals, and Activity. All rows can be reached with Show more; both roles can apply to the same person. Role totals count Geo accounts, while rosters show linked person records. Activity uses the selected period; proposal totals use all saved versions, deduplicated by proposal ID.
- A proposal reader showing entity properties, relations and content blocks as before/after changes. Names provided by Geo replace raw identifiers where available. Snapshot voting metadata and the latest source comparison identify their respective versions.
- Pagination, explicit source-unavailable/decoding-error states, retry and direct Geo links. A failed page preserves already-loaded changes. Plain text rendering avoids executing source content.
- Retention removed from navigation, active views and saved-view choices. Old Retention hashes open Activity.
- More Pinkberry accents, larger card avatars, hover transitions, responsive readers and reduced-motion support.

## Activity tag rules

These are automatic observations, independent of reviewer roles and assessments. Multiple labels can coexist. Invalid/future events and duplicate edit identities are excluded; ambiguous account ownership cannot award a label to two people. Snapshots older than two days suppress current-work tags.

| Tag                    | Initial rule                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Very active            | At least 20 unique recorded contributions in the latest 30 days. This is a documented starting threshold, not a Geo protocol rule.                                                                                                                                                                                           |
| Less active            | Fewer recorded contributions in the latest 30 days than the preceding 30 days. Suppressed on unavailable source coverage. Both Less active and Very active can apply.                                                                                                                                                        |
| Active S2              | Entity votes or ranking edits recorded in the latest 90 days, or explicit Participants relationships on debate records created within that period. A debate recorder is not automatically a participant. Debate record creation dates do **not** establish when the debate took place; the label explanation discloses this. |
| Active injection       | Authored edits to records explicitly typed by Geo as News story, Tweet or Post, in the latest 90 days.                                                                                                                                                                                                                       |
| Active S1              | Authored edits to explicit Dataset records, or proposed ADD/UPDATE changes to Geo's Fact-check relationship, in the latest 90 days. A claim's name, skill or biography is not evidence of fact-checking.                                                                                                                     |
| Active community calls | At least one verified account attendance record with an actual join time in the last 90 days. Attendance must have been checked within two days; failed refreshes do not award a current tag. Multiple sessions and duplicate event pages count once per occurrence.                                                         |

Contribution-volume windows end at the source snapshot time; Active / Inactive uses current time. Missing tags do not establish an absence of work: typed enrichment is a bounded recent sample. Participants are stored separately from authored contributions and do not increase contribution totals.

## Source contracts and request limits

Geo's public [proposal diff reader](https://github.com/geobrowser/geogenesis/blob/master/apps/web/core/io/subgraph/fetch-proposal-diffs.ts) and [schema](https://github.com/geobrowser/geogenesis/blob/master/apps/web/core/io/rest/schemas/proposal-diff.ts) informed the source integration. The live endpoints were also checked directly on 20 September:

- `GET /proposals/:id/status`
- `GET /versioned/proposals/:id/diff?spaceId=...&limit=20&cursor=...`
- `POST /graphql` for content types, edit-version keys and verified personal-space relationships.

The public Atlas endpoint validates UUIDs and cursor length, fixes the Geo host, limits response size/time/concurrency, validates the response shape and identity, and shares a bounded five-minute cache. It does not fetch arbitrary URLs supplied by users.

Semantic sync inspects 12 recent records in each category (comments, rankings, debates, injection, datasets), up to three spaces and ten versions per entity. History requests run three at a time. The work-type additions preserve the stable global edit ID. The fact-check pass samples six recent proposals and their first 20 changed entities; older or later-page work may be unclassified. Navigation/filtering never triggers a full sync.

## Verification and review

- Final calculation, API, privacy and database suite, including community-call and formatting follow-ups: 122 tests passed with zero skips.
- Browser workflows: desktop plus 390px/320px, including tag coexistence, sorting, role tabs, pagination/retry, editor saves, keyboard dismissal and reduced motion.
- Production build passed.
- Read-only live-source probe: 12 dataset edits, 10 injection edits, 18 participant relationships, 39 entities in a real proposal. No history-request failures in the probe.
- Refreshed local facts: 1,158 source records, 27,078 activities and 671 proposals. Existing 423-person directory and private reviews preserved; 12 new records await review. Before-state backup and report: `data/runtime/qa-backups/2026-09-20T09-26-59.784Z/`.
- Live browser check opened follower sorting, work tags, real editors and all 39 changed entities in a Geo proposal without browser errors.
- Railway release preflight verified the existing production worker and volume; new source enrichments run during the first sync after deployment, without importing the local dataset.

The initial 20-contribution threshold and use of retained social counts were communicated while implementation continued. Fresh social counts would require a separate authorized integration/access plan. Community calls were initially deferred, then implemented after the user requested probing Geo's attendance source; see [the source findings](COMMUNITY-CALLS.md). Source coverage limitations remain visible rather than being filled with inferred activity.

## Follow-up: card formatting and profile Activity

- Consolidated duplicated automatic status/volume badges in both People and profile headings. A single info button opens explanations without resizing the card. Editor classifications are explicitly prefixed “Review” on cards.
- Aligned card sections and follower columns, and assigned explicit grid areas to list rows. Mobile profile headings place controls below the identity rather than squeezing names and labels between the avatar and controls.
- Fixed the Activity feed's inherited absolute positioning: it previously overflowed a fixed-height cream box onto the white canvas, while its summary occupied the top of the list. The toolbar, feed and summary now use a single cream surface in normal layout with one scroll container. Dates remain visible on mobile; the summary follows the full rendered list.
- Follow-up validation: 12 targeted QA tests, TypeScript, the production build, and browser checks covering cards/lists, keyboard dismissal/focus, source readers and 320px/390px layouts. The browser check explicitly verifies toolbar/list/footer order and shared backgrounds.
- Read-only live-data check: Very active cards show one status, opening explanations preserves card height, and CptMoh's 889-record history scrolls correctly with source readers at 1600px, 390px and 320px. Preview captures are in `artifacts/analytics/qa-live-*.png`.
- Community-call tagging was subsequently implemented from Geo attendance; no manual-data workflow or attendance inferred from names, memberships, RSVPs or event authors was introduced.
