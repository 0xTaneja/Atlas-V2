# Atlas curator workspace: product and UI refinement

Updated 2026-09-09. Implemented in `Atlas-V2` following the request to combine the useful parts of V3, V7 and V8. This is ready for the user's visual review; it is not a new design approval recorded on their behalf.

## What Atlas needs to make easy

Atlas helps someone understand a curator, inspect their contributions across Geo spaces, and record a reasoned team assessment. Its primary objects are people, spaces, contributions, proposals and reviews. The graph is one way to explore relationships between those objects.

The earlier V7 implementation gave evidence and review mechanics most of the screen, while profile identity was in a separate dialog and the directory was a sparse list. The original Atlas exposed biographies, topics, skills, social links and review marks much more directly. That missing context mattered more than adding another visual effect.

The revised entry page is the curator directory. Opening a person keeps their identity, profile context and editor assessment alongside either their connections or their activity. Sources lead into the existing citation and review workflow.

## References researched and decisions made

These are references for interaction and hierarchy, not copied product screens or downloaded artwork.

| Reference | Relevant principle | Atlas implementation |
| --- | --- | --- |
| [Linear's 2026 design refresh](https://linear.app/now/behind-the-latest-design-refresh) | Consistent headers, restrained borders, quieter navigation and warmer neutral surfaces | Dark forest navigation, a warm stone workspace, fewer competing accents and consistent controls across directory, profile and review views |
| [Attio record pages](https://attio.com/help/reference/managing-your-data/records/create-and-view-records) and [record configuration](https://attio.com/help/reference/managing-your-data/records/configure-record-pages) | Keep identity and attributes visible while exploring related information | Persistent curator profile on desktop; direct skills, social links, memberships and private review controls; full profile dialog on narrow screens |
| [Obsidian graph](https://obsidian.md/help/plugins/graph) | A local graph, filters and selected connections make a network readable | Preserve V8's small connected dots, prioritize actual shared context and let selection reveal direct connections |
| [Kumu focus](https://docs.kumu.io/guides/focus) | Limit visible context while keeping wider relationships available | Focused connections by default, with an explicit switch to all connections on the visible page |
| [Contact intelligence design on Dribbble](https://dribbble.com/shots/27527067-Sales-CRM-Profile-Page-Contact-Intelligence-UI-Closr) | Profile details and activity belong in one workspace | Richer identity context beside contribution evidence, without a dashboard of aggregate statistic tiles |

From the saved designs: V3 contributes the editorial person heading and substantial profile context; V7 contributes record tabs, source reading, citations and the assessment workflow; V8 contributes curator cards, side-by-side comparison and small connected nodes. `design/` and the original `Atlas/` were retained.

The visualization remains 2D SVG. Depth comes from surface hierarchy, subtle shadows, selection and restrained movement. A 3D camera would add navigation cost without clarifying who contributed what. Existing Lucide icons and locally hosted DM Sans are retained. The subsequent [2026-09-10 typography refinement](TYPOGRAPHY.md) replaces Georgia record and assessment titles with semibold DM Sans; Georgia remains in the wordmark. It also introduces a consistent ink/blue-grey/teal palette. There is no additional renderer, paid asset requirement or remote font dependency.

## Original Atlas feature audit

Reviewed `Atlas/index.html`, `config.js`, `members.js`, the profile/directory/filter/compare/export/mark flows in `app.js`, the graph implementation in `galaxy.js`, `atlas-priority.md`, and the preserved legacy data and migration model. The saved V3, V7 and V8 notes and screenshots were also inspected.

| Original behavior | Refined V2 behavior | Important distinction |
| --- | --- | --- |
| Curator cards and detail profile | Cards/list toggle, substantial biography, topic, skills, social links, activity and membership context; persistent profile on desktop | All 1,078 source records remain discoverable, including unresolved identities and missing avatars |
| Biography/skill/social search | Accent-insensitive token search over names, bios, skills, topics, IDs and imported social URLs | Display names are never used to join identities |
| Topic categories | Imported topic tags on cards/profiles; topic filter and graph grouping/colour mode | These are original profile topics, not evidence of present activity or a reviewer assessment |
| X, GitHub and LinkedIn | Actual preserved links restored by exact legacy row ID; historical follower counts in full profiles | Counts are labelled historical; this does not add a live follower refresh or verify old suspended/deleted-account labels |
| Clickable skills | Skills filter the directory and form exact normalized graph connections | Shared skills do not imply collaboration or quality |
| Organisation/team grouping | Editor-only team filter, graph grouping and node colour mode | Uses the existing migrated/shared `internalRole`; no new name-based role assignment |
| Status, tier and category colours | Editor badges, filters, assessment controls and status/team graph colour modes | Status, tier, team and topic are separate concepts; priority colours are preserved |
| Stars | Visible editor rating control in the profile, card/compare ratings and rating filters | These are the existing shared reviewer stars; personal bookmarks or a separate per-user rating system are not added |
| Legacy colour marks | Retained in annotation provenance, the assessment's legacy badge display and editor CSV | Ambiguous legacy colours are not automatically translated into new classifications |
| Compare up to three people | Select two or three cards; aligned side-by-side bios, skills, spaces, social links and observed activity; editor marks when authorized | Contribution counts reflect the selected time window and available history |
| CSV and JSON marks backup | Directory CSV includes public profile context; editor CSV adds classifications; existing private JSON review backup/import retained | CSV formula escaping remains; no private columns in visitor exports |
| Galaxy movement and connections | Small dots with thin curved links, subtle drift, selected-connection animation, pan/zoom/fit, paging and reduced-motion support | Motion is decorative; it does not encode presence, activity status or risk |

The original's searchable topic/skill/category tags are represented here. Arbitrary new free-form team tags, favourites, automatic Sybil decisions, member removal and Geo governance writes are not introduced by this UI work.

## Data and presentation rules

- Public enrichment is a whitelisted projection in `server/profile-context.ts`: topic, approved-platform HTTPS links and finite nonnegative historical counts. It reads the preserved legacy file once, joins only a single exact legacy ID, and never exposes marks, notes, internal roles or risks. It does not rewrite Neo4j or the factual cache.
- Directory counts deduplicate proposal versions and multi-space actions. Membership totals and last observed activity are separate from actions in the selected window. Default ordering is explicitly labelled **Contributions in window**, not a quality or trust score; recent and alphabetical sorting remain available.
- Graph pages prioritize shared recorded spaces, exact skills, explicit imported topics or authorized reviewer-assigned teams. Focused edges are a subset of real page edges: all current-curator edges plus one shared context per peer. Selection reveals all edges to the selected node; the all-connections switch exposes the full page. Paging/search remain available.
- Team/status colours and private ratings are editor-only. Signing out clears the private review state and removes those controls. Source data does not create an automatic classification.
- Missing biographies, images, skills, links or relationships stay explicit. Initials are a fallback, not a fabricated portrait. Unknown spaces and unattributed sources are not converted into fictional graph relationships.
- Card hover, filter entry and graph motion are subtle. Graph motion pauses for dialogs, source reading, hidden tabs and reduced-motion settings. Keyboard and mobile source/review flows remain available.

## 2026-09-22 addendum: engagement stats and change-state colour

Following manager feedback, `src/EngagementStats.tsx` adds a Stats section to the top of *What changed?* for editors only (tiles, a daily bar chart and a weekly line chart), and the change cards below it were redesigned; they now follow the card layout in `code.html`, with one shared bar colour for every card's histogram. Five change-state colour tokens (`--state-*-ink/-tint/-bar`) were added to `src/refinement.css` alongside the existing ink/blue-grey/teal palette; each state pairs a colour with an icon and a label rather than relying on colour alone. The page's entrance, count-up and filter transitions use the `motion` package, gated by `prefers-reduced-motion`. See [PLAN.md](../PLAN.md) for the full design rationale and [ACTIVITY-ANALYTICS.md](ACTIVITY-ANALYTICS.md) for the metric definitions.

## 2026-09-23 addendum: landing page

The bare URL now opens a landing page (`src/landing/`) instead of Activity. This reverses the earlier "empty URL opens Activity" behaviour; `showsLanding()` in `src/landing/entry.ts` is the single switch if Activity should lead again. Every workspace hash route, pending sign-in intents and Privy's `privy_oauth_*` return still open the workspace directly. Editor sign-in on the landing page reuses the existing short-lived login intent, so the workspace opens with its own sign-in dialog.

The page reuses the workspace's palette (the `.landing` scope shares the tokens in `refinement.css`, including the change-state colours), the Community pulse panel, `AnimatedNumber`, `stateIcon`, `activityPeriods` and the `motion` presets; no dependency was added. Its figures and the hero's contribution rhythm come from the public snapshot with the Community pulse rules (listed directory records, version-aware deduplication, windows ending at the snapshot). While the snapshot loads the figures hold empty shapes, and without one the page says so rather than showing numbers. Illustrations use the product's vocabulary and abstract lines in place of names, so no real curator or review appears. The hero dot is static: the figures describe a snapshot, not a live feed.

Depth comes from CSS 3D rather than WebGL: a tilted miniature of the Activity screen that settles flat on scroll and leans toward a fine pointer, floating cards at different depths, pointer-tilt cards and a ring of Geo's canonical spaces. The ring's floor is painted as a separate layer, because inside the labels' 3D context Chromium can sort it above the labels. Reduced motion keeps a static tilt, drops pointer and scroll movement and shows final figures.

## Verification and remaining work

See [validation results and actual application captures](VALIDATION.md). The public preview uses the existing factual cache. Editor captures are labelled isolated test fixtures. Live database login, durable writes, backup round-trip and concurrency still require the unavailable Neo4j instance; no Docker commands, database resets or real allowlist changes were made.

The prior data backlog remains: full proposal lifecycle reconciliation, exhaustive comment/ranking history, some identity ambiguities and deployment/authentication configuration. This UI refinement does not claim to resolve those ingestion or operational gaps. The user's assessment of this visual direction is the next product input.
