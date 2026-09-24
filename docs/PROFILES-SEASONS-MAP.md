# Geo profile context, seasons, debates and the map — 23 September 2026

This round follows the 20 September QA. The 24 September round ([FEEDBACK-SEPTEMBER-24.md](FEEDBACK-SEPTEMBER-24.md)) later simplified the filters, renamed Milestones to Achievements, and put figures behind small reveal controls; where the two disagree, the later document applies. It adds public Geo profile facts to every person, splits the directory into two curator seasons, makes debate participation a first-class contribution, resolves votes to the claims they were cast on, rebuilds the person page around Geo's own profile model, and adds a globe of curator locations.

## What changed

- **Activity toolbar.** Save view, Export comparison and Download brief sit on the tab row; the filter row holds only filters and no longer wraps the actions underneath at laptop widths.
- **Stale snapshot.** When the source snapshot is more than two days old the cards say "Status paused" with the snapshot age instead of "Activity unknown". The rule itself is unchanged; the label no longer reads as a finding about the person.
- **Contribution type on the people pages.** The same type filter as Activity narrows the events behind every card (counts, recency, sorting and the recent-contributions filter).
- **Season 1 and Season 2 curators** replace the single People entry. The season is the Geo profile's creation time (what Geo shows as "Joined"): before 15 August 2026 UTC is Season 1, from that date Season 2. A person without a Geo profile date falls back to their earliest observed contribution; with neither they are shown in Season 1. Space editors, members of Geo's public "Geo team" list and, for signed-in editors, people with an internal team role appear on both pages. `#curators` still opens Season 1.
- **Geo profile context on every person** (`server/geo-profiles.ts`, stored as `curator.geoProfile`): joined date, public links on any platform, location, organisations, roles, Geo skills, education, the bio written in the profile's text blocks, the cover image and Geo-team membership. Profiles are reread daily or when the mapping version changes.
- **Cards** show the current role and organisation, location, joined month with the season, Geo team, every public link the person lists (with the historical follower count where the original Atlas had one), and debate, position and proposal counts. The fixed X / GitHub / LinkedIn matrix with dashes is gone.
- **Debates.** All Geo debate records are read each sync (`server/debates.ts`). Each verified participant receives a Debate contribution dated by the record, with their stance from Geo's Supported by / Opposed by relations. Editing a debate record is an edit, not participation, so the recording bot no longer supplies the "Debate" filter. The Activity contribution filter and the people-page filter follow this rule.
- **Votes name their target.** Entity votes carry Geo's vote kind and value; the voted record's name is resolved after sync (`server/votes.ts`). A position is the latest agree or disagree per claim.
- **Person page** (`src/ProfilePage.tsx`): cover, identity, role and school, facts, activity labels, figures, links, tabs for Overview, Debates, Positions, Proposals, Posts, Activity and Milestones. Overview holds About (bio blocks rendered by a small safe Markdown renderer), Experience and Education with dates and employment details, Spaces with roles, and the existing contribution rhythm. The left context rail and the canvas toolbar are removed. Editors keep the assessment block, star rating, source reader and review dock.
- **Live per-person detail** (`GET /api/curators/:id/geo`, `server/curator-geo.ts`): counts of proposals, votes, edits, debates and posts on Geo, experience and education records, current positions with claim names, the latest twenty proposals and authored posts. Cached ten minutes per person, at most four Geo conversations at a time, never written to the snapshot or the database. Nothing is invented when Geo does not answer; the tab says so and shows what the snapshot holds.
- **Map** (`src/GlobeMap.tsx`): a rotating globe (d3-geo orthographic projection, world-atlas land outlines) with an avatar marker per location, clusters where several people share a place, hover names, click-through to profiles, drag to turn, and a list that flies to a person. Coordinates come from Geo's place records, or a country centroid when only a country is named (`shared/countries.ts`). People who name an unplaceable location are listed separately. Nobody is placed from IP addresses or activity.

## Data and coverage on 23 September

| Fact | Coverage |
| --- | --- |
| Geo profiles read | 943 |
| Profiles with at least one public link | 433 (280 listed) |
| Profiles with a location, with coordinates | 28 named, 18 mappable |
| Profiles with an organisation | 320 |
| Profiles with a bio in text blocks | 53 |
| Debates on Geo, verified participations | 93, 166 |
| Entity votes naming their target | 1,225 of 1,225 |

Coverage entries `Profile context`, `Debates` and `Vote targets` report each run. The snapshot grew from about 10 MB to 12 MB.

## Rules

- **Season.** `shared/seasons.ts`. Cutoff `2026-08-15T00:00:00Z`. Joined date is the profile entity `createdAt`; the fallback is the earliest observed contribution.
- **Links.** `server/geo-profiles.ts#profileLink`. Handles become platform URLs; full URLs must sit on the platform's host; only https is kept; unknown URL properties are kept as websites, or named by host when the host is a known platform. Email addresses are never published.
- **Location.** Lives in first, then Country of residence. A place record's Geo location point wins; otherwise the name is matched against a country table by whole name, alias, or trailing words ("accra ghana" is Ghana).
- **Debate participation.** Only Participants relations to verified personal spaces count. Stance is Supported by or Opposed by when present. The event date is the debate record's creation time and the page says so.
- **Positions.** Vote kind 1 is a position; value 0 agrees, 1 disagrees, 2 withdraws. Kind 0 is a plain upvote or downvote. Verified against a profile's Positions tab on Geo.
- **Experience.** Read live: Employment and Works at relations; the role record carries start and end dates, employment type and status, location and the person's own description. Current job first.

## Verification

- `npm test`: 132 tests, 131 passed, 0 failed, 1 skipped (isolated database). New tests in `tests/profile-context.test.ts` cover link parsing, country lookup, profile mapping, seasons, debate mapping and vote semantics.
- `npm run build` and TypeScript pass.
- `npm run test:browser` was updated for the season navigation, the links row and the profile tabs.
- Local read-only checks against the refreshed snapshot: the Activity toolbar stays on one row at 1400 and 1180 px; a simulated five-day-old snapshot shows "Status paused"; Season 1 lists 364 people and Season 2 183 with the recent-contributions filter off, 70 of them on both pages; the profile page reports 805 proposals, 219 positions, 3 debates and 4 posts for the reference person, matching Geo; the map places 16 listed people and lists 6 unplaced.

## Not done

- Cover images are fetched 25 per sync, so most of the 81 covers arrive over the following runs.
- The old `.curator-context` rail styles remain in the stylesheets; only the component was removed.
- The map cannot place a city that Geo's place record leaves without coordinates unless its name ends with a country.
