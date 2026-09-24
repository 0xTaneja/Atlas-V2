# Final feedback round — 24 September 2026

Implements `../armando-final-feedback.txt`. The theme is a quieter default interface: figures and statistics stay behind a small control, the people filters shrink to the ones that mean something, classification stops describing activity, and assessment becomes one line per person.

## Landing page

- The figures band under the hero (People in the directory, Contributing people, Recorded contributions, Proposals observed) is removed. After the hero, the page starts with "From a single edit to the whole community." The hero's miniature shows the contribution mix instead of the four metric cards, and its tabs are the three the product has now.
- The Milestones feature card is replaced by a Map card. The Space health card now says it lives on the Spaces page.
- A new **How it works** section sits before the closing panel: the five stages (Geo testnet, sync worker, Neo4j, Atlas API, workspace) as a pipeline, then four notes on what Neo4j holds, why there is a snapshot, what the browser computes and what stays private. It has a navigation entry.

## Activity

- The four cards under "Contributions, in context" (Recorded contributions, Contributing people, Returning contributors, Changes to explore) are hidden for everyone, editors included. A small **+** with the label "Contribution figures" opens them; the choice is remembered per browser (`src/Reveal.tsx`).
- The default view is the contribution mix and "Worth a closer look", then the stream.
- **Achievements** replace Milestones. They are a lens on the contribution stream rather than a tab: a switch on the stream shows firsts, repeat participation, governance and cross-space work for the same person, space, type and period filters. The profile tab is called Achievements. `#milestones` opens the Activity overview.
- The Activity tabs are Overview, What changed? and Governance. **Space health** moved to the Spaces page as its second tab; `#health` opens it there, and the sidebar highlights Spaces. Every tab now leads to a page that exists in the sidebar.

## What changed?

- For editors, the engagement figures and charts sit behind **More stats** and are hidden by default. Visitors never see them.
- **Visits** join them: `POST /api/visits` records the page name the browser opened (`src/visits.ts`, a beacon; honours Do Not Track). The server (`server/visits.ts`) counts views per page per UTC day and one visitor per browser per page per day as a salted hash of address and user agent, with a new salt each day, so no address is stored and days cannot be joined. Ninety days are kept in `data/runtime/visits.json`. `GET /api/visits?days=` is editor-only and feeds the table and daily bars under More stats. Production sets `trust proxy` so the forwarded address is hashed rather than the load balancer's.

## People

- Filters are now: Topic category, Space, Contribution type, **Activity** (one select: the automatic status and the work labels), **Community role** (Season 1 curator, Season 2 curator, Debater, Space editor, all observed), **Geo team** (Geo's public team list; the four assigned roles for editors) and, for editors, Classification, Curator tier and Reviewer stars. Profile skill, Linked profile, the curator-activity select with "Unresolved identity", and the separate Activity tag select are gone. The default population is every listed person; sorting by recent contribution keeps the active ones first.
- **Debaters** are observed from debate participation, so the filter answers. Cards show "Debater · n" and "Space editor" facts. Season roles come from the Geo join date as before.
- **Classification** has four values: Unreviewed, Confirmed curator, Duplicate / test and Dormant. Sybil and Dormant Sybil are gone; saved records with Inactive, Sybil or Dormant Sybil read and save as Dormant (`normalizeStatus`). Active or inactive is the observed 90-day status shown beside every profile and is not a classification.
- **Geo team** roles are Core Team, Core Dev, Content Editor and Content Dev. S1 Curator and Debater are no longer assignable; a retained manual value reads as none (`normalizeRole`), because both are observed now.
- **Web Knowledge** is archived in every deployment: `server/account-cleanup.ts` lists known automation accounts by Geo account ID, so the record leaves the directory, the person selector and the queue on the next sync without a private assessment having to travel with it.

## Quick assessment

- `src/QuickAssessment.tsx` is one line: the observed status, a classification select, the star rating (the tier follows) and the Geo team select. Every change saves immediately through the existing review API with the record's revision, keeps notes, sources and follow-up untouched, and reopens a completed review only when the record is sent back to Unreviewed. A conflict reloads the saved assessments and says so.
- It appears on every people card for editors, in the profile hero (where it replaces the star row and the "Edit assessment" button; "Notes & sources" opens the full dialog), and on **Team assessments**, which is now one row per person with the quick assessment and no summary cards. The full assessment dialog offers the same four classifications and four Geo roles.

## Profiles

- The figure tiles (contributions, debates, positions, proposals) are behind a **+** labelled Figures; the hint line still states the numbers.
- Layout polish: the breadcrumb, hero, tabs, About/Experience cards, contribution rhythm, the two lists under it, the Activity feed and Achievements now share one 1,560px measure and one card style, so every left edge lines up. The "Latest contributions" list no longer scrolls inside the page (the page is the only scroller). The status chip keeps its explanation button beside it instead of at the far edge. A Geo description cut at the source's limit ends with an ellipsis and a "Read the full bio on Geo" link instead of mid-word.

## Verification

- `npm test`: 138 tests, 137 pass, 1 skipped (database isolation). New tests cover classification and role normalisation, observed roles and filters, the follower-count merge on Geo links, visit counting, retention and the file-backed log, and the known-automation archive rule.
- `npx tsc --noEmit` clean; `npm run test:browser` covers the hidden figures, the achievements lens, Space health under Spaces, the new filters, the quick assessment in the hero and on Team assessments, More stats with visits, the landing page, and phone widths.
