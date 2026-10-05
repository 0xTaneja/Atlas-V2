# Atlas V2

Atlas is a workspace for exploring the people, contributions and relationships shaping Geo.

## Product

- **Activity first:** a contribution overview with individual-person filters, 7-day through all-history windows, the contribution mix, a closer look at changes, and a stream that switches between contributions and achievements. The four figure cards stay behind a small **+**. Debate participation is attributed to each verified participant.
- **Season 1 curators, Season 2 curators and Geo contributors:** three pages that never overlap. Curators are split by when they joined Geo (before or from 15 August 2026); Geo contributors are the people on Geo's public team list, plus assigned Geo roles for signed-in editors. Filters: topic, space, contribution type, activity (observed status and work labels), community role (season, debater, space editor) and Geo team; editors add classification, tier and stars. Follower sorting, every public link a person lists, each person's last debate, profile comparison and CSV exports.
- **Debates:** every recorded Geo debate, latest first or by the most voted claim, filtered by space and searchable: who took part and their stance, the claim's current agree and disagree positions read from Geo at sync time, and the most active debaters.
- **Person pages:** Geo's profile facts (cover, role, school, location, joined date, bio, experience, education, links), figures read live from Geo behind a small **+**, and tabs for debates, positions on claims, proposals, posts, activity and achievements.
- **Map:** a globe of curators placed by the location on their Geo profile.
- **What changed?:** consecutive-period contribution comparisons with person/source drilldowns. Editors can open **More stats** for engagement figures and page-visit counts; both are hidden by default.
- **Governance and spaces:** proposal states, tallies, execution timing, live proposed-data comparisons, full space windows with separate Members and Editors tabs, and a Space health tab with contribution concentration and participation comparisons.
- **Editor reviews:** a one-line quick assessment (observed status, classification, stars with linked tier, Geo team role) that saves as it changes, on cards, profiles and the Team assessments page; a full assessment with notes, source citations, ownership, priority and due dates. Classifications are Unreviewed, Confirmed curator, Duplicate / test and Dormant. Revision checks and audit history protect saved work.
- **Landing page:** the bare URL introduces Atlas and explains how it works, from Geo's public record through the sync worker and Neo4j to the workspace; every workspace link (`#activity`, `#curators`, `#curator/…`) still opens the workspace directly.
- **Google/email access:** Privy authentication with server-verified identities and explicit editor invitations. Public browsing requires no login.

Automatic Active / Inactive labels describe a 90-day observation rule, with Unknown for insufficient or stale data. They are shown beside every profile and are never a classification. Atlas writes its own reviews; it does not remove curators or submit governance changes to Geo. Email outreach is on hold.

See [the 24 September final feedback round](docs/FEEDBACK-SEPTEMBER-24.md), [the profile, season, debate and map changes](docs/PROFILES-SEASONS-MAP.md), [the 20 September QA changes and tag rules](docs/QA-SEPTEMBER-20.md) and [metric definitions](docs/ACTIVITY-ANALYTICS.md).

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
