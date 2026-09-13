# Local data and deployment handoff

Git contains Atlas's application, tests, fonts and original artwork. It does not contain the operational dataset or editor information. All other files below `data/`, downloaded files below `public/avatars/` and `public/avatars-small/`, and `artifacts/` are ignored.

## Existing workspace

Keep these files with the private workspace or transfer them through the deployment's private storage channel:

- `data/legacy/`: original profiles, manual and automatic marks, named team lists, and provenance checksums. The API uses the profiles for public topic/social enrichment; migration uses the remaining exports for private assessments.
- `data/runtime/`: source snapshot, account IDs, migration links, history cursors, cleanup policy, logical backups and local Neo4j storage. Reviewer annotations, audit events and sessions belong in the private database.
- `public/avatars/` and `public/avatars-small/`: original cached images and generated derivatives referenced by the snapshot.

The exact current directory/cleanup state requires the existing database and runtime files. A new sync is not a substitute for restoring reviewer decisions, cleanup policy or identity provenance. Private legacy exports must never be placed under `public/`.

Deployment will provision durable storage and transfer the existing dataset separately from the Git push. Use an appropriate Neo4j backup/restore procedure for the database; do not copy an active physical database store. Application backups are documented in the local cleanup and avatar-refresh reports. Do not run migration or reseeding as an automatic deployment step.

The [Railway guide](../docs/RAILWAY.md) now provides a checked logical transfer using `npm run deployment:export`. It preserves source nodes/relationships and exact annotation/audit records, excluding login sessions. The archive includes a file manifest and graph digest. `deployment:verify` checks the supplied bundle; `deployment:import` requires an empty target database, setup mode, a disabled worker and dedicated storage. Existing reviews are never overwritten by an import.

With `ATLAS_STORAGE_ROOT=/atlas`, the runtime paths become `/atlas/data/runtime`, `/atlas/data/legacy`, `/atlas/public/avatars` and `/atlas/public/avatars-small`. Only the two avatar directories have public HTTP routes. Private data and the incoming transfer bundle remain outside the frontend build and public routes.

## Clean source checkout

`npm ci` and `npm run build` work without local data. The build creates an empty thumbnail manifest when no avatar cache is installed. The API reports that its first source snapshot is not ready until data is provisioned; it does not generate fictional curators.

For an approved first migration, provision the private legacy files, then run `npm run migrate`, `npm run db:init` and `npm run sync` against the intended database. Migration refuses to proceed when the required legacy profiles are absent. Missing cached avatars can use their original IPFS URLs until refreshed. An existing deployment should restore its current state instead.

Credentials are supplied through the process environment or deployment secret manager. No credential file, access token, database export or session store belongs in Git.
