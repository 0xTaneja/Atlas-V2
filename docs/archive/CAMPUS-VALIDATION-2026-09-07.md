# Atlas V2 validation — updated 2026-09-07

This is a working local preview, backed by the user-selected Geo testnet. It has not replaced the original Atlas or been deployed to production.

## Checks completed

| Check                       | Result                                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm test`                  | 20 passed, 0 failed, 0 skipped; includes actual isolated Neo4j security/concurrency tests and campus navigation/collision tests |
| `npm run build`             | TypeScript and production client build passed                                                                           |
| `npm run test:world`        | Passed 2026-09-07 with actual avatar thumbnails: 15 rooms, 240 props, 176 curator representations; desktop/mobile interactions and reduced motion; zero page errors |
| `npm run test:browser`      | Data/review flow passed before the renderer replacement; full regression rerun pending for the new campus |
| Original Atlas preservation | All 10 original code/marks files match the pre-build SHA-256 manifest                                                   |
| Migration                   | 657/657 legacy rows retained; 189 missing-avatar records retained; 217 assessments carry review questions               |
| Annotation preservation     | No automatic inactivity applied; no display-name identity merges; saved reviewer revisions are protected from reseeding |
| Live source sync            | Successive worker runs completed without source errors and advanced bounded history cursors                             |

The browser checks cover all 15 space cards, Crypto details, curator search/details, proposal listings, private-review gates, denied access to private files, responsive directories, and the editor form. Editor form checks use browser-only fixtures clearly labeled in screenshots. Real signed login, nonce replay rejection, access revocation, unchanged JSON export/import, duplicate import rejection, and concurrent writes are tested against isolated Neo4j test records. Tests do not authorize anyone on the real preview server or change real curator classifications.

The build emits size advisories for lazy Phaser (~1,375 kB before gzip, ~358 kB gzip) and wallet signing (~654 kB before gzip). Initial application JS is ~262 kB before gzip (~82 kB gzip); scene/engine and signing code load separately.

The new world tests verify routes from the commons into all 15 rooms, reachable proposal boards, furniture/wall exclusion, cross-room doorway routes, map/source consistency, and camera bounds at mobile, tablet, desktop, and ultrawide sizes. The extended browser runner exercises real keyboard/pointer controls, travel, proposal boards, curator search, mobile movement, and reduced motion.

The WSL environment has about 8 GB of RAM and was using almost all 2 GB of swap during earlier browser verification. Earlier runs crashed. Rendering work was reduced through static architecture reuse, offscreen culling, repeated-floor batching for Canvas, stable text styles, and sleeping the render loop while search/data workspaces cover the world. Large source portraits were also replaced in the UI with generated thumbnails (237 files, 1.3 MB total; originals retained). The complete run passed after restarting the preview on 2026-09-07, with actual thumbnails enabled.

The successful long run recorded a **7 FPS headless Canvas sample**. This is a functional validation result, not a claim of smooth performance on target devices. The hardware WebGL path remains available; profiling in the user's normal browser and on physical mobile devices remains necessary. The exact checks and sample are saved in [campus-validation.json](../../artifacts/campus-validation.json).

## Snapshot evidence

At **2026-09-06 10:13 UTC**, the saved snapshot contained:

- 15/15 requested spaces, 1,249 member relationships, and 260 editor relationships.
- 882 personal spaces and 830 Person + Space profile entities traversed.
- 1,034 curator records, 3,134 observed action records, and 225 accumulated proposal records.
- 1,000 global edit rows and 2,000 historical value/relation rows traversed by resumable backfill.
- 12 recent comment entities and 12 ranking entities inspected, yielding 28 source change-to-edit mappings in that refresh.
- Zero sync errors in that run.

These are snapshot counts, not exhaustive historic totals or a verified count of unique humans. New snapshots continue to arrive. The UI exposes source, age, time window, unknown identities, and coverage limits.

One edit can have several source space mappings. It remains one global action. Both opened and closed value/relation versions can map to an edit. A personal-space action establishes observed global activity without becoming activity in another space. Missing history does not assign an inactivity classification.

Read-only API queries and responses are preserved in [the probe directory](../../../planning/atlas-v2-api-probes/). The [complete DAO example](../../../planning/atlas-v2-api-probes/dao-contribution-complete.json) records the changed value, author edit, canonical space, and profile identity chain. The [comment history probe](../../../planning/atlas-v2-api-probes/comment-version-attribution.json) records a small personal-space contribution. Source timestamps and opaque version keys are preserved separately.

## Screenshots

- [Full-HD campus](../../artifacts/campus-desktop.png)
- [Campus overview](../../artifacts/campus-overview.png)
- [Mobile world and movement controls](../../artifacts/campus-mobile.png)
- [Interactive proposal board](../../artifacts/campus-proposal-board.png)
- [Spaces directory](../../artifacts/spaces-desktop.png)
- [Space details](../../artifacts/space-detail.png)
- [Curator details](../../artifacts/curator-detail.png)
- [Mobile curator directory](../../artifacts/curators-mobile.png)
- [Editor workspace — browser fixture](../../artifacts/review-workspace-fixture.png)
- [Editor assessment form — browser fixture](../../artifacts/review-form-fixture.png)

Screenshots are local validation artifacts and are excluded from Git. Their displayed counts reflect the snapshot available when captured.

## Remaining limits

- The real editor allowlist is empty pending approved public wallet addresses. The login flow defaults to Ethereum wallet signatures; email and smart-contract-wallet login are not implemented.
- Recent source reads and history traversal are bounded. Full historic proposal-version browsing, older lifecycle reconciliation, complete action pagination, and complete vote/history attribution remain open.
- Proposal payload URIs are retained as evidence; Atlas does not claim that a matching proposal title identifies a published edit.
- Membership dates and inferred departures are unknown unless supported by source evidence. Testnet resets can invalidate historical completeness assumptions.
- Legacy identity and mark ambiguities are preserved for review. They are not resolved by guessing a name match.
- The world now includes a full 15-room Phaser campus, independent furniture/characters, directional walking and reading/resting poses, A* routes, physical collision, follow/free cameras, minimap, direct travel, and touch movement. Up to 12 ambient representations are shown per room with the limit disclosed; every curator remains accessible through search/directories. Motion does not imply actual online presence.
- `layout.ts` is the map authoring source and exports the Tiled-compatible map and floor tiles. An in-app world editor and synchronized visitor presence/chat/voice/video are deferred.
- Wider accessibility/contrast testing, low-end-device performance profiling, production hosting, HTTPS, and authenticated database setup are release work.

## Recoverability

The original Atlas remains available separately. Its pre-build code/marks archive is `planning/backups/atlas-before-v2-2026-09-06.tar.gz`; the manifest is [source-checksums.json](../data/legacy/source-checksums.json). Preserved legacy inputs can regenerate the migration report and initial source cache with `npm run migrate`. V2 JSON reports back up classification fields and provenance; back up Neo4j itself to retain the complete audit history and database state.

Stop the V2 worker/API before restoring a V2 database backup. A source sync never writes review classifications. A failed or interrupted history checkpoint replays from its saved cursor and deduplicates source IDs. Do not replace the old Atlas deployment until a production preview is separately configured and reviewed.
