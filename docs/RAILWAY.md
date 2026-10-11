# Deploy Atlas on Railway

Use one Railway project with two services in the same environment and region:

| Service | Source | Persistent volume | Public access |
| --- | --- | --- | --- |
| `atlas` | This GitHub repository, branch `main` | `/atlas` | HTTPS application domain |
| `neo4j` | Official image `neo4j:5.26.30-community` | `/data` | Private network only |

The Atlas service supervises the API and sync worker together. They share the same source cache and avatar files. The database remains a separate service. Use one replica per service and leave Serverless/App Sleeping off so synchronization and database access stay available. Services with attached volumes have brief downtime during redeploys and cannot use replicas. See [Railway volumes](https://docs.railway.com/volumes/reference).

## 1. Create the project and database

Create an empty Railway project. Add a service from the Docker image **`neo4j:5.26.30-community`** and name it **`neo4j`**. This pins the version used by the existing workspace; use the official image rather than a template that upgrades to Neo4j 2026. See [official image tags](https://hub.docker.com/_/neo4j/).

Attach a volume at **`/data`**. Add these service variables:

| Name | Value |
| --- | --- |
| `DB_PASSWORD` | Generate a long unique password in Railway; retain it in your password manager |
| `NEO4J_AUTH` | `neo4j/${{DB_PASSWORD}}` |
| `NEO4J_server_default__listen__address` | `::` |
| `NEO4J_server_memory_heap_initial__size` | `256m` |
| `NEO4J_server_memory_heap_max__size` | `768m` |
| `NEO4J_server_memory_pagecache_size` | `256m` |
| `NEO4J_dbms_usage__report_enabled` | `false` |
| `NEO4J_db_tx__log_rotation_retention__policy` | `512M size` |

Keep the image's default start command. No public domain, public Bolt proxy, or publicly accessible Neo4j Browser is needed. Wait for the database log to show **Started**. Set the service's memory limit to **2 GB** (Settings → Resource Limits). Without a limit, the operating system's cache of the transaction logs counts as the service's memory and grew past 5 GB in production while the JVM itself stayed near 1 GB; the retention variable keeps those logs to about 512 MB.

The `::` listener accepts private IPv6 connections. Other services reach this service through `neo4j.railway.internal:7687`. [Railway private networking](https://docs.railway.com/networking/private-networking), [reference variables](https://docs.railway.com/variables).

`NEO4J_AUTH` sets the initial database password. Changing that variable later does not rotate the password of an existing database; password rotation requires a database operation as well.

## 2. Add Atlas in setup mode

Connect **`0xTaneja/Atlas-V2`**, branch **`main`**, and name the service **`atlas`**. Attach a volume at **`/atlas`**. Add:

| Name | Initial value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `4310` |
| `ATLAS_STORAGE_ROOT` | `/atlas` |
| `ATLAS_SETUP_MODE` | `true` |
| `ATLAS_WORKER_ENABLED` | `false` |
| `NEO4J_URI` | `bolt://neo4j.railway.internal:7687` |
| `NEO4J_USER` | `neo4j` |
| `NEO4J_PASSWORD` | `${{neo4j.DB_PASSWORD}}` |

The committed `railway.json` supplies the Railpack builder, build command (`npm run build`), start command (`npm run start:production`), startup healthcheck and restart policy. Node 24 is selected by `package.json`. No pre-deploy migration command is required. The production launcher refuses to use ephemeral storage when Railway has no volume attached. [Config as code](https://docs.railway.com/config-as-code/reference).

If the first automatic build starts before these settings are entered, apply the variables and volume, then redeploy. Generate an application domain under the Atlas service's Networking settings, using port **4310**.

At this stage:

- `/api/health` returns HTTP 200; its `database` field should say `ready`.
- `/api/ready` returns HTTP 503 with `setup: true`.
- Public source access, login and reviews remain closed during provisioning.
- Synchronization is disabled. No accounts are seeded or resynchronized automatically.

These are intentional setup states. The startup healthcheck measures whether the API can run; `/api/ready` is the separate data-readiness check.

## 3. Transfer the existing workspace

The operational data is deliberately absent from GitHub. Use the private archive prepared in the existing workspace under `backups/railway-<timestamp>/atlas-transfer.tar.gz`. Do not upload it to the repository or a public download URL.

This archive includes the source graph, exact saved review JSON/revisions, every review audit event and relationship, cleanup policy, identity mappings, history cursors, profile enrichment and cached avatars. Login sessions are excluded, so editors sign in again. It is a logical Atlas transfer, not a physical database/system-user backup.

From a terminal on the machine holding the archive, use a current Railway CLI. The preinstalled CLI in this workspace was older than its file-upload feature, so these commands explicitly use the current version:

```bash
cd /root/armando-project/Atlas-V2
npx --yes @railway/cli@latest login
npx --yes @railway/cli@latest link
```

Select the new project, its production environment and the **atlas** service. The initial deployment must already be running in setup mode. Upload the prepared **directory** (the same verified contents are also available in the archive):

```bash
npx --yes @railway/cli@latest volume --service atlas files upload ./backups/railway-<timestamp>/atlas-transfer /atlas-transfer
```

Replace `<timestamp>` with the actual prepared backup directory. File operations are relative to the selected volume; the uploaded directory will be accessible under `/atlas/atlas-transfer` in the Atlas service. The existing bundle directory avoids requiring archive extraction in the runtime image. [Railway volume file management](https://docs.railway.com/volumes).

Open a remote shell:

```bash
npx --yes @railway/cli@latest ssh --service atlas
```

Inside that remote shell, from the application directory (normally `/app`):

```bash
npm run deployment:verify -- /atlas/atlas-transfer
npm run deployment:import -- /atlas/atlas-transfer
```

The importer verifies all file hashes, requires setup mode and a disabled worker, and refuses a nonempty target database. It never overwrites different existing operational files. The graph restore is one database transaction; the resulting graph is checked against the exported digest. If file copying was interrupted before the database restore, matching files can be reused on retry. Keep setup mode enabled if any verification fails.

Do not run `migrate`, `db:init` or an initial sync in place of the import: they are not a substitute for restoring existing reviews and audit history. A successful import cannot be rerun over the populated database.

## 4. Configure Privy and open the application

On the **atlas** service add:

| Name | Value |
| --- | --- |
| `ATLAS_ORIGIN` | Exact `https://...` application origin, with no trailing slash |
| `PRIVY_APP_ID` | Your Privy app ID |
| `PRIVY_APP_SECRET` | Server secret entered directly into Railway |
| `ATLAS_EDITOR_EMAILS` | Comma-separated invited editor email addresses |
| `ATLAS_SYNC_INTERVAL_MS` | `300000` |

Use the service's Variables panel for secrets; do not add them to GitHub or any `VITE_` variable. Register the exact deployment origin in Privy's allowed domains. Enable Email and, if wanted, Google; the local app previously had Email enabled and Google disabled. Follow any OAuth settings requested by the Privy dashboard. [Privy allowed URLs](https://docs.privy.io/recipes/dashboard/allowed-domains).

After import verification succeeds, change **`ATLAS_SETUP_MODE=false`**, leaving **`ATLAS_WORKER_ENABLED=false`** for the first browser check, and redeploy. Restarting also reloads the restored profile enrichment.

Confirm:

1. `/api/ready` returns HTTP 200 and `ready: true`.
2. The directory initially matches the transferred dataset; curator profiles, connections and avatars load.
3. One of the invited editors can complete real email/Google sign-in, open reviews and save/reload a deliberately chosen test assessment.
4. Visitor sessions cannot read private classifications or audit history.

Then set **`ATLAS_WORKER_ENABLED=true`** and redeploy. The worker starts only after both source storage and the database are present. Its first real sync may update factual counts and avatars; changes after that point are expected and are distinct from the initial import verification.

## 5. Backups and later releases

Enable scheduled backups for **both volumes** in Railway and retain the verified transfer archive outside Railway. Provider volume snapshots are useful recovery points, but they do not by themselves prove a transaction-consistent Neo4j backup; retain tested logical exports or an appropriate Neo4j backup/dump as well. [Railway backups](https://docs.railway.com/volumes/backups).

The export command (`npm run deployment:export`) is intended for an idle workspace: stop synchronization and avoid editor writes while taking a transfer. It refuses an active sync lock and detects source/graph changes during copying. Raw Neo4j stores and authentication tokens are not packaged. New exports go to the private `backups/` directory of the checkout and should be copied to your backup storage.

For subsequent releases, push reviewed changes to GitHub and let Railway build/redeploy `main`. Keep the same volumes and leave setup mode false. Do not rerun the data import or migration. Volume-backed deployments have a brief restart window; the supervisor stops the API, worker and descendant sync/avatar jobs together, and a subsequent Railway container can clear a lock left by an interrupted prior Railway sync.

Keep one writer service for this volume. When changing the storage or database schema in a future release, take a fresh verified backup and plan the rollback separately from the application-code rollback.

## Prepared checks and remaining live checks

The local preparation checks are recorded in [VALIDATION.md](VALIDATION.md). Railway build execution, private DNS, the actual volume mount, HTTPS and real editor email/Google delivery can only be verified after the services exist in your Railway account. The private backup and credentials remain local until you perform the transfer and variable setup above.
