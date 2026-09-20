# Geo community-call attendance

Verified against the live testnet API and Geo's public frontend on 20 September 2026. Community calls were initially deferred in the QA feedback; the user subsequently asked to investigate Geo as the attendance source.

## Source findings

GraphQL contains `Community Call` series (`6e76a82830e14bad93a1097d05ab688a`) and `Community Call Event` occurrences (`0419ca20118b4cdb84dfdb9ed73b50c2`). The event schema includes Participants and Attendees, but the 13 published events found across Atlas's 15 configured spaces have no attendee relationships. This does not establish that the calls had no attendees.

Geo's own [attendance client](https://github.com/geobrowser/geogenesis/blob/master/apps/web/core/community-calls/api.ts) reads a separate, public endpoint:

```text
GET https://www.geobrowser.io/api/community-call/community-call/attendees/{spaceId}/{seriesId}/{occurrenceStartMs}
```

It returns participant space IDs, first join/last leave timestamps, session counts and call-ended state. The route is public; Atlas sends no wallet, Privy or session credentials. It makes no call-joining, recording or mutation requests.

For example, [Health on September 10](https://www.geobrowser.io/api/community-call/community-call/attendees/52c7ae149838b6d47ce0f3b2a5974546/faf77484f5ea4689a4d84f83de302de2/1789060500000) returned Kevin and Ahmed Abdelmalek. Both participant IDs map exactly to existing Atlas account IDs.

The occurrence identifier follows Geo's [matching logic](https://github.com/geobrowser/geogenesis/blob/master/apps/web/core/community-calls/fetch-occurrence-event.ts): prefer Occurence original start (`660686547e2084faef521eaebbc848f8`), then Start time (`2d696bf0510f403e985b8cd1e73feb9b`), then an unambiguous UTC Meeting Time schedule. Do not use the date embedded in the event name or its creation timestamp. Several source records have different displayed and original dates. Duplicate event pages can refer to the same call occurrence.

## Atlas behavior

- The normal sync discovers published events in configured spaces and fetches their public attendance.
- One or more recorded joins in the last 90 days awards **Active community calls** and establishes automatic Active status. The current snapshot and attendance response must be fresh; failed refreshes preserve saved evidence but suppress current attendance tagging.
- Attribution uses participant space IDs, falling back to a UUID identity when a participant space ID is absent. Unknown/anonymous identities, invalid timestamps, zero-session records and ambiguous Atlas ownership cannot award a tag. Display names, event authors, memberships and RSVPs are not attendance evidence.
- Key calls by `(space ID, parent series ID, original occurrence start)`. Rejoins and duplicate source event pages do not multiply call counts.
- Attendance is saved separately from edits, proposals, votes and contribution totals. No reviewer or directory classifications are changed.
- People has an **Active community calls** filter. Cards/profiles show **Community calls** under Includes. Activity details lists matching calls, actual join dates, Geo event pages and raw public attendance records.

## Coverage and request limits

- Published-event discovery: 50 rows per page, at most four pages per sync. Only configured spaces and occurrences in the latest 90 days are queried for attendance.
- Attendance: at most 40 occurrences per sync, two concurrent requests, 15-second timeout, bounded accepted response size.
- Ended calls cache attendance for 24 hours; ongoing calls for 30 minutes. Browsing cards or profiles makes no attendance requests to Geo.
- If discovery is truncated, existing evidence retains its original freshness. A complete discovery removes deleted/expired occurrences. A successful attendance refresh replaces the roster, so removed attendees do not linger.
- Coverage remains partial: calls without published event entities, unsupported floating/time-zone schedules and unmapped identities are not inferred. An empty or failed response is not evidence of a person's inactivity.

## Local verification

13 published event entities resolved to eight unique occurrences within 90 days. Eight attendance requests succeeded: five returned attendance, three returned empty rosters. There are **28 person–call records across 12 linked, listed curators**: Hasnat, Dan Cordie, Jimoh Saheed, Ahmed Anwar, CptMoh, Bertrand Armando, Ahmed Abdelmalek, Kevin, Ali Raza, Arturas Vil, Catalin and Dovile Sv.

Backup and import report: `data/runtime/qa-backups/2026-09-20T13-11-08.905Z-community-calls/`. The refresh changed only community-call data and its coverage entry. Source activity, directory classifications and private reviews were preserved.

Calculation/source checks: 38 targeted tests, including attendance deduplication, stale/failed data, identity attribution, original-slot precedence, cache behavior, request-budget progress and removed attendees. The final full release suite passed 122 tests with no skips. TypeScript and the production build passed. Browser checks cover the filter, evidence links and responsive dialog at desktop/390px/320px; a real-data check verified all 12 matching curators and Kevin's five recorded calls without any attendance requests triggered by browsing.

## Production rollout

Attendance is optional, additive snapshot data persisted through the existing database and storage paths. No migration or new credentials are required. The existing production worker runs a sync immediately on startup and then respects `ATLAS_SYNC_INTERVAL_MS`; deployment does not upload the local snapshot. Verify the deployed `/api/world` has a fresh `Community calls` coverage entry and attendance records after that first sync. Failed upstream requests remain explicit in coverage and do not fabricate attendance.
