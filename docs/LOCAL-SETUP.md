# Run Atlas V2 locally

This guide is for Himanshu or another developer starting from a fresh clone. Run the commands from the `Atlas-V2` directory unless a step says otherwise.

**You need the application, a local Neo4j database, and an approved Atlas data bundle.** Git contains the application but excludes curator snapshots, private reviews, legacy exports and downloaded avatars. `npm ci` alone will not populate the product. Public browsing does not require Privy credentials; testing editor login does.

The commands below use Bash on Linux, macOS, or Windows with WSL2 Ubuntu. On Windows, run Node, npm and the repository commands inside WSL; the development launcher is written for a Unix-style environment. Keep the clone in the Linux home directory, such as `~/projects/Atlas-V2`.

## 1. Install prerequisites and dependencies

Install Git and **Node.js 24.x**, including npm. If you already use `nvm`, the repository includes `.nvmrc`:

```bash
git clone https://github.com/0xTaneja/Atlas-V2.git
cd Atlas-V2
nvm install
nvm use
node --version
npm ci
```

If you have already cloned the repository, start with `cd Atlas-V2`. If Node 24 is installed without `nvm`, skip the two `nvm` commands. `node --version` should start with `v24.`. Repository access, if requested by GitHub, must be granted to your own account.

For the database, choose **one** option in step 3:

- Docker with the Compose plugin: no separate Java installation is needed.
- Native Neo4j: install Java 21, plus `curl` and `tar`. The launcher expects Neo4j **5.26.30**. Java 21 is supported by [Neo4j 5.26](https://neo4j.com/docs/operations-manual/5/installation/requirements/).

You do not need Railway CLI or production database credentials.

## 2. Use local configuration

Use a fresh terminal without production environment variables. For the commands in this guide, the default configuration is already:

| Setting                 | Local value                                            |
| ----------------------- | ------------------------------------------------------ |
| Browser                 | `http://localhost:5174`                                |
| API                     | `http://127.0.0.1:4310`                                |
| Neo4j connection        | `bolt://127.0.0.1:7688`                                |
| Neo4j HTTP              | `http://localhost:7475`                                |
| Data storage            | This clone's directory                                 |
| Database authentication | Disabled by the supplied local database configurations |

Keep `NEO4J_PASSWORD` unset for these local configurations. Do not use the Railway database URL or password. Keep `ATLAS_STORAGE_ROOT` unset during normal local development; the import command below sets it only for that command. Keep `ATLAS_SETUP_MODE` unset or `false` when running the application, and do not set `NODE_ENV=production`.

There is no required `.env` file. The backend scripts do **not** automatically load one. Supply any overrides through the terminal environment; editor login has an interactive launcher in step 7. The supplied database configurations bind their ports to localhost and are intended for local development.

## 3. Start the local database

### Option A: Docker Compose

Start Docker Desktop or your Docker engine. On Windows, enable Docker's integration with the WSL distribution containing the clone. Then:

```bash
docker compose up -d neo4j
docker compose logs --tail=40 neo4j
```

Wait for the Neo4j log to say `Started.`. The repository's `compose.yaml` provides the port mappings, persistent volume and local authentication settings.

The container keeps running in the background. Skip Option B and continue to step 4. Do not start both database options: they use the same ports.

### Option B: Native Neo4j, without Docker

First install Java 21 using your operating system's package manager or JDK installer. Confirm the terminal uses it:

```bash
java -version
```

Download and extract Neo4j once:

```bash
mkdir -p data/runtime/neo4j
curl -fL https://dist.neo4j.org/neo4j-community-5.26.30-unix.tar.gz -o data/runtime/neo4j/neo4j-community-5.26.30-unix.tar.gz
tar -xzf data/runtime/neo4j/neo4j-community-5.26.30-unix.tar.gz -C data/runtime/neo4j
npm run dev:db
```

Wait for `Started.` and **leave this terminal running**. Open a second terminal, enter the same clone and use Node 24 for the remaining steps. This launcher keeps the database under `data/runtime/neo4j/store`; stopping the process does not remove it.

## 4. Import the approved development data once

Ask Rushab for an approved **`atlas-transfer.tar.gz`** bundle. This contains operational data, including private reviews and legacy records; it is shared separately from Git. Use the team-approved copy. A fresh Geo sync cannot recreate existing reviewer decisions, cleanup state or audit history.

Start with a **new, empty local database**. Keep the Atlas app and sync worker stopped during import. Do not run `db:init` or `migrate` before this restore.

Create an incoming directory:

```bash
mkdir -p data/incoming
```

Place the received archive at `data/incoming/atlas-transfer.tar.gz`. Then:

```bash
tar -xzf data/incoming/atlas-transfer.tar.gz -C data/incoming
npm run deployment:verify -- data/incoming/atlas-transfer
ATLAS_STORAGE_ROOT="$PWD" ATLAS_SETUP_MODE=true ATLAS_WORKER_ENABLED=false npm run deployment:import -- data/incoming/atlas-transfer
```

Verification should print `"verified":true`; import should print `"restored":true`. The import restores the graph, reviews, source cache and avatars and verifies the graph digest. Existing login sessions are excluded. The environment values on the import line apply only to that command, so setup mode will not remain enabled afterward.

**Do this once, not on every startup or `git pull`.** Import refuses a populated database rather than overwriting it. If it reports that the database is not empty, check whether you have already restored this workspace. Do not delete a database containing work to make the error disappear.

Without a supplied bundle, you can install dependencies and run `npm run build`, but the live app will show its uninitialized-data message. `npm run sync` also requires an existing source snapshot. Request the bundle before expecting the full product to load.

## 5. Run the app

With the local database running and import complete:

```bash
npm run dev
```

This starts both the Express API and Vite frontend. Leave this terminal open, then visit:

**http://localhost:5174**

People, profiles, activity, spaces, proposals and the other public views should load from the imported snapshot. No login is needed to browse. The sync worker does not start automatically in development.

## 6. Check that setup is complete

In another terminal:

```bash
curl -fsS http://127.0.0.1:4310/api/health
curl -fsS http://127.0.0.1:4310/api/ready
```

Expected responses:

```json
{ "database": "ready" }
```

```json
{ "ready": true, "source": true, "database": true, "setup": false }
```

The first response confirms database connectivity. The second confirms that both the stored graph snapshot and source files are installed. Open People and a person's Activity to check the browser flow. Counts depend on when the bundle was created; local counts need not match the continuously syncing production site.

## 7. Optional: test editor login

Public UI work can use `npm run dev`. To test private assessments, obtain an approved development Privy app's **App ID and App Secret** from the owner, or configure a development app you control. Enable email login and allow `http://localhost:5174` in Privy. Enable Google as well if you intend to test that method; see [authentication setup](AUTH-SETUP.md).

Stop `npm run dev` with Ctrl+C, keep the database running, and launch:

```bash
npm run dev:email
```

Enter the requested values:

1. `PRIVY_APP_ID`: the development app ID.
2. `PRIVY_APP_SECRET`: the corresponding secret; input is hidden.
3. `ATLAS_EDITOR_EMAILS`: your exact sign-in email, or comma-separated invited emails for this local instance.

The launcher starts the API and frontend. Open `http://localhost:5174`, choose **Editor sign in** and sign in with an invited email. If the dialog offers Curator and Editor modes, choose **Editor**. Signing in successfully as a curator does not grant editor access.

Credentials stay in the launcher process and must be supplied again after stopping it. Local invitations affect only your local API; they do not grant production access. With the local database configuration above, test review saves change only your local copy.

## 8. Optional: refresh Geo data

An imported snapshot is enough for UI development. To refresh it, run this in another terminal from the same clone:

```bash
npm run sync
```

This contacts Geo and updates local source data, bounded history, work tags, community-call attendance and cached avatars. Existing cleanup policy can also update the local directory during sync. Refreshing an older bundle is useful when current activity tags have expired because its source checks are stale.

For continuous sync, use a 30-minute interval:

```bash
ATLAS_SYNC_INTERVAL_MS=1800000 npm run worker
```

The worker syncs immediately, then waits between runs. Run one worker per local workspace. Do not also run a manual sync while that worker is syncing. Ctrl+C stops it.

## 9. Stop, restart and update

Stop the app and any worker with Ctrl+C. For the database:

- Docker: `docker compose stop neo4j` preserves its volume.
- Native: Ctrl+C in the `npm run dev:db` terminal preserves its store.

Next time, start the same database option and run `npm run dev` or `npm run dev:email`. **Do not repeat the import.**

To update the code after committing or otherwise preserving your local edits:

```bash
git pull --ff-only
npm ci
npm run build
```

Restart the development app. These commands do not replace the local dataset.

## Troubleshooting

| Symptom                                       | What to check                                                                                                                     |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `nvm: command not found`                      | Install Node 24 directly or set up your Node version manager; `nvm` itself is optional.                                           |
| Docker cannot connect                         | Start the Docker engine and check WSL integration, or use the native option.                                                      |
| Native launcher says Neo4j is missing         | Confirm `data/runtime/neo4j/neo4j-community-5.26.30/bin/neo4j` exists and Java 21 is available in that terminal.                  |
| Port 5174 or 4310 is already in use           | Stop the earlier Atlas launcher; run either `dev` or `dev:email`, not both.                                                       |
| Database port 7688 is occupied                | Check for another Neo4j instance; use only one database option.                                                                   |
| Health says `database: unavailable`           | Wait for Neo4j startup, confirm `bolt://127.0.0.1:7688`, and remove inherited production credentials from this terminal.          |
| Atlas says it is preparing its first snapshot | Complete the approved data import; cloning and starting an empty database do not install source data.                             |
| Readiness has `setup: true`                   | Remove an exported `ATLAS_SETUP_MODE=true` from the app's terminal and restart the app.                                           |
| Readiness has `source: false`                 | Check `data/runtime/snapshot.json` and ensure the app uses the same storage root as import.                                       |
| Import says target database is not empty      | It may already be installed. Verify readiness; do not overwrite existing local work.                                              |
| Editor sign-in says setup is missing          | Restart with `npm run dev:email` and provide both Privy values. A plain `.env` file is not loaded by the API scripts.             |
| Editor email is not invited                   | Include the exact verified email in the launcher's local invitation list and select Editor mode.                                  |
| Google is unavailable                         | Check the development Privy app's login methods and allowed origins; email login can be used when enabled.                        |
| Activity tags are missing or marked unknown   | Check the snapshot age and coverage. Old or failed source checks intentionally suppress current tags; run a local sync if needed. |
| Sync says it is already running               | Check whether the worker or another sync is active. If a prior crash left a lock, ask the maintainer before clearing it.          |

## Validation commands for development

```bash
npm run build
npm test
```

Database-dependent tests may skip when their prerequisites are absent. Do not point tests at production. Tests intended for a fully isolated database require a separate test instance; do not set `ATLAS_TEST_DB_ISOLATED=1` for your everyday imported database.

With the development app running, the product browser checks use isolated API fixtures:

```bash
npx playwright install chromium --only-shell
npm run test:browser
```

## Maintainer: prepare the data handoff

Only an owner with access to an approved populated workspace should prepare the bundle. Keep the database running, stop that workspace's sync worker and avoid review writes during export. From the configured source workspace:

```bash
npm run deployment:export
```

The command prints the archive location under `backups/railway-<timestamp>/atlas-transfer.tar.gz` and its checksum. It detects active syncs or source changes and excludes login sessions. Share the approved archive through the team's private file channel. The archive contains review data and is not a Git attachment. Himanshu imports it into his own empty local database using step 4; no access to the live Railway database is required.
