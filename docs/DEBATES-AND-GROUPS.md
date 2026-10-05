# Debates page and the three people groups — 5 October 2026

From the 2 October call (`../disc-1.txt`): Armando could not follow debates as a subject in Atlas, and found people on the Season 2 page who were not Season 2 curators.

## Three people groups, no overlap

- **Season 1 curators**: joined Geo before 15 August 2026 (Geo profile creation date, else earliest observed contribution, else Season 1 with that caveat).
- **Season 2 curators**: joined from 15 August 2026.
- **Geo contributors**: people on Geo's public team list; for signed-in editors also anyone with an assigned Geo team role (Core Team, Core Dev, Content Editor, Content Dev).

A Geo contributor is never listed as a curator, whatever their join date. Space editors stay in their own season; the "Space editor" community-role filter finds them. The CSV export's Season column became Group. `shared/seasons.ts` holds the rule (`peopleGroup`, `inGroup`); the old "editors and the Geo team on both pages" rule is gone.

## Debates page

`#debates`, between Geo contributors and Map in the sidebar.

- One line of totals: debates in the selected window, spaces, people who took part, when the last one was recorded.
- Search (claim, debate title, participant), space filter with counts, sort by latest, most voted claim or most participants.
- Each debate: date recorded, space, the claim, the "A vs. B on …" title, every verified participant with their stance (For / Against / Took part) linking to the profile, the claim's current agree and disagree positions as a bar, and links to the debate, the claim and the video on Geo, plus the Atlas source record.
- A side panel ranks the most active debaters in the window with their last debate.
- The workspace time window applies; "All available history" shows every record.

Positions on the debated claims are read from Geo during each sync (`server/debates.ts`, `debateVotes`): twenty claims per request, newest votes first, one latest agree or disagree per voter, withdrawn votes ignored. A debate whose tally could not be read shows the positions among the votes the snapshot holds, marked "observed", which is a lower bound. People cards and the people CSV show each person's last debate.

## Verification

- `npm test`: the suite passes with new tests for the grouping rule, claim tallies (shared and server), debate views and sorting, and the last-debate lookup.
- `npx tsc --noEmit` and `npx vite build` pass. The Playwright script was updated for the new pages but not run in this round, at the user's request.
- The vote query was checked live against Geo on 5 October with two debated claims.
