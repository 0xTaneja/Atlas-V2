# Atlas V2

Atlas is a curator workspace for exploring the people, contributions and relationships shaping Geo, and recording source-backed team assessments.

## Product

- **Activity first:** an animated contribution overview with individual-person filters, 7-day through all-history windows, contribution mix, source inspection and saved public views. Debates are attributed to the accounts recording them in Geo.
- **People:** visible filters, recent contributions by default, X / GitHub / LinkedIn follower sorting, automatic activity labels and multiple work tags, profile comparison and CSV exports.
- **What changed?:** consecutive-period contribution comparisons with person/source drilldowns.
- **Milestones:** source-backed contribution progress on individual profiles.
- **Governance and space health:** proposal states, tallies, execution timing, live proposed-data comparisons, full space windows with separate Members and Editors tabs, contribution concentration and participation comparisons.
- **Editor reviews:** private classifications, linked stars/tiers, S1 Curator and Debater roles, optional source citations, ownership, priority and due dates. Revision checks and audit history protect saved work.
- **Landing page:** the bare URL introduces Atlas with figures read from the current source snapshot; every workspace link (`#activity`, `#curators`, `#curator/…`) still opens the workspace directly.
- **Google/email access:** Privy authentication with server-verified identities and explicit editor invitations. Public browsing requires no login.

Automatic Active / Inactive labels describe a 90-day observation rule, with Unknown for insufficient or stale data. They do not overwrite team assessments or establish a Sybil classification. Atlas writes its own reviews; it does not remove curators or submit governance changes to Geo. Email outreach is on hold.

See [the latest QA changes and tag rules](docs/QA-SEPTEMBER-20.md) and [metric definitions](docs/ACTIVITY-ANALYTICS.md).

## Stack

React 19, TypeScript, Vite, native SVG/CSS visualization, Express, Neo4j and Privy. Geo testnet GraphQL and entity history supply the observed records. Node **24** is the supported runtime; `.nvmrc` records the version. The native local database requires Java **21**.

## Build a clean checkout

```bash
git clone https://github.com/0xTaneja/Atlas-V2.git
cd Atlas-V2
npm ci
npm run build
```

The source builds without the operational dataset or downloaded avatars. The repository includes source, tests, fonts and original artwork. Private legacy marks, database files, runtime caches, sessions, credentials, backups and downloaded avatars are excluded. See [data provisioning and deployment handoff](data/README.md).

## Run the workspace

Starting from a fresh clone? Follow the [step-by-step local setup guide](docs/LOCAL-SETUP.md) for dependencies, Docker or native Neo4j, the approved data import, editor login and troubleshooting.

Install the native Neo4j distribution and provision the existing private dataset using the [database/access guide](docs/AUTH-SETUP.md) and [data guide](data/README.md). No reset is needed for an existing workspace.

In one terminal:

```bash
npm run dev:db
```

In another:

```bash
npm run dev:email
```

The email launcher asks for the Privy app ID, a hidden app secret and approved editor emails. Values stay in the process environment. `npm run dev` starts public browsing without configuring authentication.

Open **http://localhost:5174** for the landing page, or **http://localhost:5174/#activity** for the workspace. The API listens on port **4310**; native Neo4j uses Bolt **7688** and HTTP **7475**, bound to loopback. Docker is optional and is not required by the native development flow.

After provisioning the source state, run `npm run worker` to enable bounded synchronization and periodic avatar refresh. Without a source snapshot, the API explicitly reports an uninitialized workspace rather than showing invented records.

For an approved first import, `npm run migrate` preserves supplied legacy records and migration conflicts, followed by `npm run db:init` and `npm run sync`. These are data operations, not routine startup or deployment commands; restoring an existing deployment preserves its current reviews and cleanup decisions.

## Configuration

Supply configuration through the process environment or a deployment secret manager. Do not commit credential files.

| Variable                       | Purpose                                                            |
| ------------------------------ | ------------------------------------------------------------------ |
| `PRIVY_APP_ID`                 | Public Privy app identifier                                        |
| `PRIVY_APP_SECRET`             | Server-only Privy secret                                           |
| `PRIVY_CLIENT_ID`              | Optional public client identifier                                  |
| `ATLAS_EDITOR_EMAILS`          | Exact invited, verified editor email addresses                     |
| `ATLAS_EDITOR_WALLETS`         | Compatibility invitations for existing signed-wallet API sessions  |
| `ATLAS_ORIGIN`                 | Exact browser origin for authentication and write checks           |
| `NEO4J_URI`                    | Database connection; local default `bolt://127.0.0.1:7688`         |
| `NEO4J_USER`, `NEO4J_PASSWORD` | Authenticated database credentials                                 |
| `PORT`                         | API port; default `4310`                                           |
| `ATLAS_SYNC_INTERVAL_MS`       | Worker interval; default five minutes, minimum one minute          |
| `ATLAS_STORAGE_ROOT`           | Persistent storage root; Railway volume mount `/atlas`             |
| `ATLAS_SETUP_MODE`             | `true` closes the API during the initial private data restore      |
| `ATLAS_WORKER_ENABLED`         | Enable the supervised production worker after restore verification |

Privy login methods and allowed origins must be configured in its dashboard. An invited email must also be verified by the provider; signing in alone does not grant editor access. Removing an invitation revokes access on subsequent API requests. Google/email access does not prove ownership of a Geo profile or confer Geo permissions.

## Validation

```bash
npm test
npm run build
```

The tests cover analytics boundaries, retention eligibility, milestones, governance, factual relationships, migration, profile projection, cleanup, authentication and durable review evidence. Database integration tests require Neo4j; they report an explicit skip when it is unavailable. The classification backup round-trip also requires an installed source snapshot. With no source dataset in either Neo4j or the local cache, the public API test checks the empty-workspace response.

The current product browser check needs the running web preview and uses isolated API fixtures. An installed source snapshot enables an additional read-only volume check:

```bash
npx playwright install chromium --only-shell
npm run test:browser
npm run test:auth-browser
```

Editor browser tests use isolated fixtures rather than altering real curator reviews. Screenshots and recordings are generated under the ignored `artifacts/` directory. Historical documentation may link to those local artifacts and private run reports; they are not shipped in Git.

## Deployment status

Railway deployment is prepared. Follow [the Railway deployment guide](docs/RAILWAY.md) to create the two services, attach storage, transfer the existing private dataset and configure Privy. The repository does not include a deployed environment, production credentials or the operational database.

The production application needs the built client, supervised API and worker processes, authenticated Neo4j, durable source/avatar storage, HTTPS, the correct `ATLAS_ORIGIN` and configured Privy origins. The API serves the built client; `npm run start:production` supervises the API and optional worker. `npm start` still runs the standalone API. Data and review history must be transferred separately from source code. The active source remains Geo testnet until a separate migration is chosen.

## Documentation

- [Local setup for a fresh clone](docs/LOCAL-SETUP.md)
- [Architecture and data boundaries](docs/ARCHITECTURE.md)
- [Google/email and native database setup](docs/AUTH-SETUP.md)
- [Operational data handoff](data/README.md)
- [Railway deployment](docs/RAILWAY.md)
- [Connected curator experience](docs/CONNECTED-WORKSPACE.md)
- [Activity analytics and metric definitions](docs/ACTIVITY-ANALYTICS.md)
- [Validation record](docs/VALIDATION.md)
- [Original artwork and font provenance](docs/art/README.md)

The repository retains earlier graph/campus/landscape implementations as design history. They are absent from the active application entry point; their browser scripts target those historical interfaces. Included fonts retain their SIL Open Font License notices.
