# Latest QA validation — 2026-09-20

The current QA changes are described in [QA-SEPTEMBER-20.md](QA-SEPTEMBER-20.md). The final release suite, including community-call attendance and the formatting follow-up, passed **122 tests, zero failures and zero skips** against a separate native Neo4j instance on port 7699. Browser checks cover desktop, 390px and 320px layouts, member/editor separation, follower sorting, multiple work tags, community-call evidence, proposal before/after values, retry/pagination, existing editor saves/conflicts and reduced motion. `npm run build` passes; the existing optional authentication bundle-size advisory remains.

A read-only live-source check (`node --import tsx scripts/qa-source-check.ts`) verified the actual Geo schemas: 12 sampled dataset edits, 10 story/post edits, 18 explicit participant relationships and a proposal with 39 changed entities. All sampled history and proposal requests succeeded. Six sampled proposals had no fact-check relation changes; the classification path is tested with a source-shaped fixture, and the UI does not fabricate a match. Source sampling remains partial.

The refreshed local preview was also checked without API fixtures: follower sorting, automatic work tags, the Crypto editor roster, and all 39 entities in a real Geo proposal opened successfully with no browser errors. A first-load People-link check was added to the browser runner.

A factual refresh now contains **1,158 source records, 27,078 activity records and 671 proposals**. The default directory remains **423 records**. Twelve newly discovered records were placed in review. Existing directory/alias decisions and all private assessments were preserved; no cleanup classifier or historical traversal was run. Before-state and verification report: `data/runtime/qa-backups/2026-09-20T09-26-59.784Z/`.

Release preflight confirmed Railway's Atlas-V2 service in Rushab's Projects uses this repository's `main` branch and the `/atlas` volume. Setup mode is off, the sync worker is enabled and the existing 30-minute interval is preserved. The production worker starts a sync immediately after launch; community-call attendance and typed-work enrichment therefore populate from Geo after deployment. This release requires no database migration, local snapshot import or new environment variables. Runtime backups, downloaded public source data and browser screenshots are ignored by Git. Earlier validation entries below are historical.

---

# Atlas curator workspace validation

## Debates, directory exclusion and visual refinement — 2026-09-17

**102 tests passed, 0 failed, 0 skipped.** The final production build and browser runner pass. The existing deferred Privy chunk-size advisory remains. Integration checks used a separate temporary native Neo4j instance. Test files now run sequentially so one test's temporary review cannot enter another test's classification export. The temporary database was stopped after validation; the local preview database remains running.

The browser runner checks person/type filters, saved person views, debate source reading, absence of Graph and Shared spaces, milestone toolbar separation, editor workflows, and 390px/320px layouts. Profile rhythm text has explicit contrast regression checks against its new background. Desktop and mobile screenshots, including the real directory and profile, were visually inspected under `artifacts/analytics/`. These are targeted checks, not a claim of a complete accessibility audit.

The local source refresh contains **1,146 records, 25,951 activity entries and 13 debate-related edits**. All sampled debate edits are attributed to **Debates bot**, the recording account; they are not assigned to the named speakers. The source sample is partial and no historical backfill was run. **423 records remain in the default directory.** Web Knowledge was explicitly assessed as automation and archived, with its history preserved, a revisioned audit entry, and a private pre-change backup. Database/cache parity, unrelated-review preservation and exclusion after the next cleanup were verified. The person selector and curator queue omit archived bots by default; explicit archive/all-source inspection remains available.

Local backup and verification report: `data/runtime/refinement-backups/2026-09-17T08-45-58.129Z/`. No changes were made to Railway. The current visual system is light cream navigation, forest contribution surfaces, raspberry interaction states and shared typography. Graphs remain removed at the user's request.

## Activity and analytics — 2026-09-16/17

**97 tests passed, 0 failed, 0 skipped.** The production build passes. Database checks ran against an isolated temporary native Neo4j instance, including authenticated saves, role changes, star-to-tier normalization, follow-up fields, revision conflicts, audit history, private exports, and public access controls. No production state was changed.

The new [analytics browser runner](../scripts/analytics-check.ts) passed Activity, What changed?, retention, milestones, governance, space health, saved views, CSV downloads, source reading and saving, editor conflicts and reloads, and 390px/320px layouts with reduced motion. Screenshots were visually inspected. The local snapshot was exercised read-only with **1,102 records and 24,815 activity entries**. Browser editor actions use isolated fixtures; no real Privy sign-in or email send was submitted.

The [implementation checklist and metric definitions](ACTIVITY-ANALYTICS.md) specify partial-history limits, cohort eligibility, observation cutoffs, historical follower counts, and integrations that need additional source access. Email outreach remains on hold. These changes have not been deployed. The existing deferred Privy bundle-size advisory remains.

Earlier sections below are historical validation records for previous product versions.

## Railway preparation — 2026-09-13

**78 tests passed, 0 failed, 0 skipped.** The production build passes. A separate source-only release, without the private dataset or downloaded avatars, also passed `npm ci` and `npm run build`. `railway.json` validates against Railway's official JSON schema. The current Railway CLI's volume-upload and SSH command syntax was checked.

A private logical transfer containing **27,627 nodes, 32,145 relationships and 1,436 operational files** was restored into a separate native Neo4j 5.26.30 database. Every file checksum and the complete graph digest match. The restore preserves exact review JSON, revisions and audit history, excludes login sessions, and rejects a second import into the populated target. The original source dataset and database remain in place.

The clean release's actual production launcher was exercised against that restored store. Chromium loaded a curator profile, its graph and six contribution sources without runtime errors. Public requests to private reviews were denied. Avatar files added after the build were immediately served from the mounted storage. Restarting retained the snapshot, graph and images. A prior Railway sync lock was recovered, and a worker on an empty volume waited without generating or syncing data. Supervisor tests cover terminating service descendants on shutdown and sibling failure; setup-mode tests cover closed source/login routes and explicit readiness responses.

The private [machine-readable results](../artifacts/railway-validation.json) and transfer archive stay outside Git. See [the deployment guide](RAILWAY.md) for the account steps. No Railway service was created or deployed during preparation. Cloud build execution, volume mounting, private DNS, HTTPS and real editor email/Google sign-in remain checks to complete on the deployed services. The existing deferred Privy bundle-size advisory remains.

## Repository preparation — 2026-09-13

A separate checkout containing only the files selected for Git passed `npm ci` and `npm run build` without private source data or an avatar cache. Privy's optional Solana packages are aligned on kit 5.5.1 with TypeScript 5.9.3, using normal peer resolution. Both Privy SDK versions are unchanged. Missing private legacy profiles stop migration before it writes any output.

The clean checkout passed **72 tests with one explicit skip** for the classification backup round-trip, which requires the private source snapshot. The populated workspace passed **all 73 tests**, including that round-trip, nonce replay rejection, editor revocation, review concurrency and durable evidence. No production validation was bypassed. The connected Privy panel also loaded with no browser runtime errors after the dependency alignment; no email or OAuth login was submitted.

Credentials, private legacy exports, runtime/database files, downloaded avatar caches and local test artifacts are excluded from Git. The source snapshot checksum still matches the avatar-refresh backup. Deployment must restore operational data separately, as described in [the handoff guide](../data/README.md).

## Relationship map — completed 2026-09-13

The [revised graph](RELATIONSHIP-MAP.md) replaces tiny dots and overlapping bottom panels with an avatar map, explicit connection inspection and a separate six-record paginated contribution list. Graph selection no longer changes the profile until the user chooses **Open profile**. Narrowing the viewport preserves the selected view.

**72 tests passed, 0 failed, 0 skipped.** Production build and the complete public/editor browser regression pass, including pan/zoom, keyboard selection, grouping, source reading, citation attachment, assessment validation, save failure recovery, conflict recovery and logout. The editor regression uses an isolated session/review fixture and local logout configuration; it does not retest a live Privy authorization.

The [targeted graph runner](../scripts/graph-check.ts) additionally checks source ownership, curator/context inspection, page changes, labels within the canvas, and clickable bottom contributions above the review dock across desktop, laptop, short-window and phone layouts. [Results](../artifacts/graph-check.json) and [review previews](RELATIONSHIP-MAP.md).

The entry bundle is 122.86 KB gzip and CSS is 26.65 KB gzip. The existing deferred Privy chunk-size advisory remains. No rendering dependency was added. The source snapshot checksum matches the avatar-refresh backup. Original Atlas, account-cleanup decisions and real curator assessments are unchanged.

## Connected curator experience — 2026-09-10

The [connected workspace](CONNECTED-WORKSPACE.md) adds an interactive directory activity timeline and a curator overview that joins contributions, dates, spaces and shared memberships. Graph/activity exploration and editor reviews retain their existing workflows.

**69 tests passed, 0 failed, 0 skipped.** TypeScript/build and the complete public/editor browser runner pass. The targeted product runner covers period/space filtering, sources, related curators and 1600/1366/390/320-pixel layouts. The expanded typography audit covers both the directory and profile, with all sampled text treatments passing their contrast targets. [Product checks](../artifacts/product-validation.json), [contrast measurements](../artifacts/typography-validation.json), and [screenshots/design rationale](CONNECTED-WORKSPACE.md).

This change affects presentation and navigation. Source records, cleanup decisions, avatar refreshes and real editor assessments are preserved. Earlier sections below record previous refinements.

## Avatar refresh — 2026-09-10

The [Geo avatar refresh](AVATAR-REFRESH.md) checked all 857 linked profile IDs and filled 32 previously blank images in the directory, 102 across all records. All image retrieval failures were resolved; 84 directory profiles have no source avatar relation, while three unresolved links and three conflicting source images remain explicit.

**66 tests passed, 0 failed, 0 skipped.** TypeScript and production build pass. The targeted Chromium check decoded all 950 full/thumbnail files and verified image fallback, confirmed absence and a newly filled curator card without page errors. [Results](../artifacts/avatar-validation.json). Database/cache parity, unchanged assessments and non-avatar data, and both backup checksums were verified. The earlier full public/editor browser results below remain applicable; this change used the targeted avatar browser runner.

## Account cleanup — 2026-09-10

The later [account cleanup](ACCOUNT-CLEANUP.md) is applied: 424 directory records, 641 awaiting review and 37 archived records, all accessible through the directory selector. Every original V2 record ID is retained, with 24 additional accounts found in current rosters. Identity and membership evidence was checked on September 10; the 24,815 activities and 271 proposals remain the unchanged September 6 history snapshot.

**62 tests passed, 0 failed, 0 skipped**, including six cleanup tests. TypeScript/build and the complete public/editor browser runner pass. New browser assertions cover directory/review/archive/all scopes. A separate database verification confirms all 378 assessments and review audit history are unchanged, backup checksums are valid, database/cache snapshots agree, and cleanup is idempotent. Backup and per-record human-review artifacts are under the private run directory documented above. The older counts below describe the pre-cleanup snapshot.

Updated 2026-09-10. The current interface combines V3 profile hierarchy, V7 reviews and V8 curator cards/connected nodes. The user likes this refinement and requested Google/email editor access. Privy is integrated and the local process is now configured with the supplied credentials and both requested editor emails. The original Atlas and saved design files remain unchanged. See [the research and feature audit](UI-REFINEMENT.md); earlier world validation is retained in [the historical record](archive/CAMPUS-VALIDATION-2026-09-07.md).

## Checks

The 2026-09-10 typography refinement applies a shared type scale and palette across the directory, profiles, graphs, comparisons, review forms and sign-in. [Design decisions](TYPOGRAPHY.md) and [rendered contrast/layout measurements](../artifacts/typography-validation.json) are recorded separately. The targeted text audit samples 13 treatments; all pass, with a minimum of 4.9:1. Directory reflow checks cover laptop, phone and compact viewports. These checks do not establish a complete accessibility audit.

The final typography build and complete public/editor browser runner pass, including graph interaction, comparison, mobile navigation, assessment save/conflict recovery, and logout. Public screenshots, the walkthrough and isolated editor screenshots have been refreshed. The connected Privy panel is also checked without submitting a login. The existing model/security suite's last result remains 56 passed; it was not repeated for presentation-only changes.

**56 passed, 0 failed, 0 skipped** in `npm test` after restoring native Neo4j. TypeScript and the production build pass. The production entry chunk is approximately 118.5 KB gzip; Privy loads only when configured sign-in is opened. The provider SDK retains a size advisory for one of its deferred chunks. It requires optional Solana bundling peers even though embedded wallets are explicitly disabled. The real SDK also imports successfully in Chromium without runtime polyfill errors.

- `npm test`: migration precedence, factual activity accounting, API privacy, origin checks, citation identity/numbering, proposal versions, source capture, completion validation, and exports, plus retained historical renderer model checks.
- `tests/network.test.ts`: actual membership/contribution edges; exact normalized skills; unresolved identities retained separately; no inferred edge from unknown spaces/authors; memberships survive an empty activity window; bounded pages reach every matching curator while retaining the current record; finite desktop/phone layouts and curved paths.
- `tests/curator-context.test.ts`: exact-ID public profile enrichment; no private marks or name-based identity joins; safe platform URLs; historical count validation; version-aware activity accounting; biography/social/skill search; membership versus contribution filters; editor-only classification/team/rating filters.
- `npm run build`: type checking, local avatar derivatives, and the production client build. No new rendering dependency was added.
- `npm run test:browser`: real cached source data for public exploration and an isolated browser-only review store for editor tests. No real curator classifications are changed.
- `tests/auth.test.ts`: verified email/Google identity, explicit editor invitations, rejection of unverified imported accounts, current-list revocation, app changes, actual Privy ES256 verification with ephemeral test keys, wrong audience/issuer, expired/tampered tokens, forbidden origins, ignored client-forged identity fields, and sanitized provider/storage failures.
- `npm run test:auth-browser`: real Atlas public records and isolated provider/session fixtures; Google-style full-page return, email error/retry, invalid code, change email, resend cooldown, mobile layout, single session exchange, uninvited account rejection, explicit curator access, editor tools, reload, and logout. No runtime errors. [Machine-readable result](../artifacts/auth-validation.json).

The full desktop/mobile graph and editor review browser runner also passed after the auth integration, including saved reviews, revision-conflict recovery, exports, and clearing private evidence on logout. Its first run alongside the unit suite exceeded the initial source-loading timeout; the standalone rerun passed with no runtime errors. The interactive setup launcher was checked in a terminal with dummy input: the secret prompt did not echo, and invalid app configuration was rejected without starting another server.

**Native Neo4j is available again.** The actual database session/login, backup round-trip, transaction concurrency, and persisted evidence checks now pass. The preserved snapshot and migration annotations initialize the local store without resetting reviews. Docker was not used.

**Live Privy readiness:** the supplied server credentials passed a read-only authenticated Privy request, and both requested editor invitations were checked in the running API configuration. The real browser SDK loaded the configured app with no runtime errors. Its public configuration reports email login enabled and Google disabled. The user can use an email code now; Google needs the dashboard toggle. No verification email, OAuth authorization, or real editor login was submitted. Those final account interactions remain for the user. Configuration is process-only and must be supplied again after restart. See [setup instructions](AUTH-SETUP.md) and [the live readiness result](../artifacts/auth-live-validation.json).

## Browser and visual coverage

Checked at desktop 1600×1000, laptop 1280×720, and phone 390×844, with an additional compact 640×480 directory check. The workspace now uses blue-grey navigation, neutral surfaces, a teal action colour, larger reading text and semibold DM Sans headings. Graph labels and controls use the same visual system. Assessment actions stay visible while scrolling. Selecting a node dims unrelated nodes and highlights direct links without recentering the graph. Curator selection changes the open record while retaining the graph arrangement.

The runner checks real relationship links; bounded curator pages and retained anchor; exact profile-skill connections; relationship filters; graph search and its empty state; visible motion; pause; keyboard activation; pan, zoom, fit, labels, and expanded view; modal suspension; reduced motion; source popover and reader; scopes; all 15 space cards; curator directory; global search; record tabs and browser history; mobile activity/graph modes; and horizontal overflow. New checks cover topic and team graph modes, focused/all page connections, directory cards/list layouts, compound filters, public social links, two/three-profile comparison and its maximum, public/editor CSV columns, and directory/record browser history. Screenshot checks assert dots remain within their SVG bounds and graph controls sit below the plotting area, including short laptop layouts.

The editor scenario checks visible profile stars and persistence, team graph controls, classification/team/star filtering, private exports, attached citations, independent tab drafts, migration conflict resolution, failed-save preservation, completion, Markdown export, reload, stable numbering after detach, revision-conflict recovery, follow-up, mobile assessment layout, and clearing private controls/evidence on logout. Editor screenshots depict an isolated test assessment on real public source records, not actual team classifications.

The [current public walkthrough](../artifacts/workspace-walkthrough.mp4) shows the directory, profile comparison, persistent profile, animated connections, skills, focused/all connections and the source reader. It is captured from the running application by `scripts/workspace-preview.ts`. Loading time is trimmed from the exported video; its timing metadata is in `artifacts/workspace-recording.json`.

## Captured views

- [Connected live Privy sign-in panel](../artifacts/auth-live-signin.png)
- [Google/email editor sign-in — provider fixture](../artifacts/auth-editor-signin.png)
- [Email verification code — provider fixture](../artifacts/auth-email-code.png)
- [Phone email verification — provider fixture](../artifacts/auth-email-mobile.png)
- [Editor workspace after login — isolated session](../artifacts/auth-editor-workspace.png)
- [Real server's unconfigured sign-in notice](../artifacts/auth-setup-pending.png)
- [Curator directory](../artifacts/workspace-curators.png)
- [Side-by-side comparison](../artifacts/workspace-compare.png)
- [Public profile and connections](../artifacts/workspace-profile.png)
- [Shared skills](../artifacts/workspace-skills.png)
- [Source reader](../artifacts/workspace-source.png)
- [Laptop](../artifacts/workspace-laptop.png)
- [Phone graph](../artifacts/workspace-mobile.png)
- [Phone curator directory](../artifacts/workspace-mobile-curators.png)
- [Editor profile — isolated test assessment](../artifacts/workspace-editor-profile.png)
- [Editor filters — isolated test assessment](../artifacts/workspace-editor-curators.png)
- [Assessment — isolated fixture](../artifacts/trace-editor-assessment.png)
- [Completed review — isolated fixture](../artifacts/trace-editor-completed.png)
- [Mobile assessment — isolated fixture](../artifacts/trace-editor-mobile-assessment.png)

## Source and product bounds

The factual snapshot was captured on 2026-09-06 at 19:01 UTC: 1,078 curator records, 15 named spaces, 1,511 membership/editor relationships, 24,815 activity records, and 271 proposals. These are observed records, not a count of unique humans or exhaustive history. Existing backfill, attribution, and proposal-history limits remain visible in the source coverage panel.

The graph shows up to eight curators and fifteen spaces on desktop, or four curators and six connection groups on compact screens. The displayed counts identify this subset; search and pagination reach all matching records. Skills pages show up to twelve groups on desktop. Selection counts explicitly refer to visible connections. Default dot colours identify record type; optional modes use imported topics or authorized manual status/team fields. Graph pages prioritize actual shared context. Focused connections are explicitly a subset of the page; selection and the all-connections switch expose additional recorded edges. Motion is decorative and implies neither online presence nor a classification.

Sources without an attributed space remain accessible through the source list and Activity view, without an invented space connection. The reader presents indexed metadata and available version/tally details; full original content is read in Geo. Missing source bodies, unknown space attribution, and unavailable activity are not filled with prototype content. Unsaved drafts survive switching tabs within the page; durable storage requires an explicit save.

Public social links and topic labels come from the original Atlas cache, matched by a single exact legacy ID. Historical follower counts are labelled as such. No current social-account availability or fresh follower statistics are claimed. Reviewer stars and marks remain private.
