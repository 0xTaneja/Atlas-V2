# Atlas V2 architecture

```mermaid
flowchart LR
  Geo[Geo testnet GraphQL and entity history] --> Worker[Bounded synchronization worker]
  Legacy[Preserved Atlas records and marks] --> Migration[ID migration and conflict report]
  Migration --> Graph[(Neo4j)]
  Worker --> Graph
  Worker --> Cache[Durable factual snapshot and cursors]
  Graph --> API[Atlas Node API]
  Cache -. public read fallback .-> API
  API --> Trace[React Trace workspace and SVG community graph]
  Trace --> Auth[Privy Google or email verification]
  Auth --> API
  API --> Reviews[Editor authorization and revision checks]
  Reviews --> Graph
```

## Boundaries

Railway runs the API and supervised sync worker in one service, with Neo4j in a separate private service. `ATLAS_STORAGE_ROOT` relocates operational state and image caches to one durable volume; the API exposes only the two image-cache directories. Frontend builds use repository assets and do not depend on the runtime volume. `ATLAS_SETUP_MODE` closes source and authentication routes during transfer while retaining a liveness endpoint and an explicit readiness check. [Deployment and transfer procedure](RAILWAY.md).

The deployment transfer format is separate from the editor classification-import format. It carries the complete supported Atlas graph and file checksums, excluding login sessions. Restore requires an empty graph, recreates stored node properties and relationships in one transaction, and verifies the resulting graph digest. This retains historical audit event IDs and annotation revisions without reseeding or replaying editor actions.

The browser has no database credentials. Public endpoints return factual Geo records and whitelisted public context from the preserved original Atlas profiles. Reviews, migration annotations, audit trails, and classification reports require server-verified editor access. Reviewer writes are scoped to Atlas's database and never submit a Geo transaction.

The curator workspace combines V3 profile hierarchy, V7 source/review flows and V8 cards and small-node graph treatment. `src/CuratorDirectory.tsx` owns public/editor-aware filters, CSV and three-profile comparison; `src/CuratorContext.tsx` keeps profile attributes and authorized review controls visible. `src/workspace.css` applies the shared visual system over the existing layout foundation. The initial route opens Curators; record and directory hashes support browser history. `src/CommunityNetwork.tsx` renders native SVG dots, labels, and curved edges with keyboard focus/activation. Selection dims unrelated nodes without moving the selected node to a hub. Graph selection opens a connection inspector; an explicit Open profile action navigates to the selected curator and starts a new graph context. The component also manages bounded pages, filters, pan/zoom/fit, expansion, and a six-record paginated source section feeding the existing source reader.

`src/network/model.ts` builds displayed pages from factual membership/contribution, exact profile-skill relationships, explicit imported topics and private reviewer-assigned teams. Shared context with the current record sorts first; `focusedNetworkLinks` takes a factual subset for legibility, with selection and an all-connections toggle exposing more of the same page. It reuses the data index in `src/constellation/model.ts`, not the retired Canvas renderer. Avatar nodes identify curators; labelled context icons identify canonical spaces, datasets, skills, topics and teams. Optional colour modes use the imported topic palette or existing authorized manual status/team colours. A stable concentric layout centers the current curator, separates avatar and context nodes, and uses a compact arrangement on narrower screens. The graph reserves space for its controls and limits visible nodes while keeping every matching curator searchable and paginated.

A requestAnimationFrame loop updates only SVG positions and connected curve geometry at approximately 30 FPS; decorative drift is limited to three pixels per axis. Selecting a node adds a gentle dashed highlight over its solid connections. Pause, reduced motion, obscuring dialogs, source-list reading, hidden tabs, and off-screen state suspend motion. React does not rerender on animation frames. No new dependency is introduced, and historical constellation/landscape/campus renderers are absent from the application entry.

`shared/trace.ts` indexes activity by account and groups it using explicit source space IDs. An action spanning multiple spaces remains one global observation. Unknown attribution and external spaces are distinct contexts; neither implies ownership or membership. An unknown context opens its source records rather than implying a shared community. Node motion is independent of activity, presence, and private classification.

`src/App.tsx` coordinates public records, curator tabs, per-curator in-memory drafts, scope/window, source reader, and private editor access. `src/TraceReview.tsx` implements validation, assessment saving, citations, review documents, and exports. `src/DataViews.tsx` retains space/proposal/review directories, source details, and import flows in the new visual system. `src/auth/` owns the Google/email sign-in panel. Modal dialogs trap focus using the native dialog element. No pixel-world renderer is imported by the application entry point.

## Authentication

`GET /api/auth/config` exposes provider readiness and public app/client IDs, never secrets or invited emails. The browser lazily loads `PrivyProvider` only for configured sign-in. Headless Google OAuth, email codes, and Captcha are rendered in Atlas's own dialog. Embedded wallets are disabled. A ten-minute sessionStorage entry holds only the intended workspace mode, allowing a Google full-page return to reopen the appropriate dialog.

`POST /api/auth/privy` checks the browser origin, verifies the bearer token with the official Node SDK, validates the app identity, and retrieves the user directly from Privy. `server/auth-policy.ts` accepts verified email or Google linked accounts, rejects guest/unverified imported accounts, and grants editor access only when a provider-verified email matches `ATLAS_EDITOR_EMAILS`. Email, role, and user ID submitted by the browser cannot confer access. Curator mode remains an explicit lower-privilege choice for invited users.

Both new and retained signed-wallet API authentication reuse opaque 12-hour HttpOnly SameSite=Strict cookie sessions in Neo4j. Cookies are Secure in production. Reviewer identity uses the stable Privy DID; verified email and app ID are recorded in the private session. Every editor request rechecks the configured app and current invitation list. Removing an invitation immediately prevents subsequent private API access. Logout revokes the database session before signing out of Privy and clears in-memory private UI state. Provider exceptions are sanitized and neither tokens nor provider credentials are logged.

`npm run dev:email` prompts for credentials without writing an environment file; the app secret is hidden and passed only to child processes. The native local database launcher uses durable files and loopback-only ports. See [setup and activation](AUTH-SETUP.md). Browser auth fixtures intercept only the isolated test context; no server-side development bypass exists.

Local avatars use bounded 192-pixel derivatives; source files remain intact. Unavailable or still-loading remote images show initials. DM Sans and its license are shipped locally. Shared type and colour tokens in `src/workspace.css` now drive all three active stylesheets: neutral reading surfaces, ink text, blue-grey navigation and teal actions. Product headings use semibold DM Sans; Georgia is confined to the wordmark. [Typography decisions and rendered measurements](TYPOGRAPHY.md) document the scale and verification scope.

## Public profile context

`server/profile-context.ts` enriches `/api/world` after database/cache selection. It reads the preserved `data/legacy/curators.json` once and joins only a single exact `legacyIds` value. The public projection contains topic, normalized platform-restricted HTTPS links and finite historical follower counts. No private annotations are spread from legacy records, and neither the database nor the factual cache is rewritten. Multiple legacy associations remain unresolved.

`shared/curator-context.ts` indexes window events with version-aware deduplication and separately computes memberships and all-history last activity. Search covers public profiles; manual status/tier/team/rating filters use annotations only for editors. Tests cover identity matching, safe URL projection, private-field exclusion, contribution accounting and filter semantics.

## Durable review records

`Annotation.review` is optional, preserving the V2 annotation format and revision system. A review stores open/follow-up/completed state, cited Activity snapshots and available Proposal versions, capture times, source snapshot time, window, scope, and a monotonically increasing citation counter. Existing classifications are not implicitly completed. A completion requires reasoning and a non-Unreviewed classification; outstanding migration questions must be explicitly resolved.

`shared/review-schema.ts` is shared by the form and server. New API attachments are reconstructed from the server’s snapshot and must belong to the reviewed curator. Previously persisted captures are immutable on ordinary review saves and survive source-cache eviction. Removing evidence does not recycle its number. Proposal citations distinguish source versions, so an earlier capture can coexist with a newer version. Concurrency is checked before attachment validation and again inside the Neo4j write transaction. The full optional review object is serialized with the annotation and included in the existing before/after audit event, requiring no database reset or reseed.

Private JSON backups include review state and captured evidence. Imports validate those records; older backups without a review field preserve existing evidence. The import parser permits 32 MB after editor/origin checks, with a 31 MB file selection limit. Ordinary review requests retain a 2 MB limit. Unsaved notes and attachments are never placed in localStorage, exported publicly, or used to infer classifications.

## Identity

| Record      | Key                                                     | Meaning                                                    |
| ----------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| Curator     | Network + legacy row, account, or unresolved profile ID | Atlas record with explicit provenance                      |
| Geo account | Network + personal-space ID                             | The actor used by Geo memberships and activity             |
| Profile     | Geo profile entity ID                                   | Profile content; different from account-space ID           |
| Space       | Network + space ID                                      | Canonical, dataset, or an external activity space          |
| Activity    | Network + source event identity                         | One observed action; edits include their exact version key |
| Annotation  | Curator ID + monotonically increasing revision          | Private reviewer assessment                                |
| Audit event | Generated UUID                                          | Immutable before/after assessment and actor                |

Legacy URL lists are candidates, not proof of ownership of every listed space. A legacy record can bind automatically only when there is one unambiguous personal-space candidate. Shared or multiple candidates stay unresolved. Explicit profile/account mismatches are not merged. A null `space.topic` can be resolved through `space.page`.

## Neo4j graph

`Curator-[:HAS_ACCOUNT]->GeoAccount`, `GeoAccount-[:MEMBER_OF|EDITOR_OF]->Space`, and `GeoAccount-[:PERFORMED]->Activity-[:IN_SPACE]->Space` represent factual source relationships. A multi-space edit has one Activity node and multiple IN_SPACE edges.

Annotations are independent of source sync. ReviewEvent nodes retain before/after JSON, actor, and time. A transaction obtains a write lock on the annotation node before checking its revision, so concurrent edits cannot silently overwrite each other.

The factual read projection is stored as a versioned AtlasSnapshot node. A file cache supports public reads when Neo4j is unavailable. Source data and annotation exports use separate formats and separate access rules.

## Activity and history

Version keys are opaque decimal strings, not JavaScript floating-point identifiers or activity timestamps. Event timestamps are normalized separately. The inspected API emits Unix seconds for proposals/votes and timezone-less datetimes for some edit records; the latter are interpreted as UTC and covered by conversion tests.

The public source rejects or times out on some version-key-filtered history queries. The worker traverses value/relation history in primary-key order and resolves the returned version keys to edit authors. Both validFromKey and validToKey participate, so an edit that only closes old records can still be observed. Ambiguous author mappings are skipped.

Comment/ranking attribution uses source Type IDs and the documented per-entity version history. It does not equate a container owner or a profile timestamp with the author. Typed changes merge into the underlying edit event, rather than adding another global contribution count.

Cursor state is written after the factual cache. A replay after an interrupted checkpoint is deduplicated by stable event IDs. Complete membership pages can replace a role roster; partial or failed pages cannot establish that a curator left a space.

## External references inspected

- [Vite application/build documentation](https://vite.dev/guide/)
- [Neo4j JavaScript driver](https://neo4j.com/docs/javascript-manual/current/)
- [Geo entity-history router](https://github.com/geobrowser/gaia/blob/main/api/src/versioned/router.ts)
- [Geo version-history queries, including closed versions](https://github.com/geobrowser/gaia/blob/main/api/src/versioned/queries.ts)

Live query evidence from 2026-09-05/06 is retained in the sibling `planning/atlas-v2-api-probes/` directory. Source-code documentation is supporting evidence; live behavior and bounded samples determine the implemented contract.
