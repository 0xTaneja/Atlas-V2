# Geo avatar refresh — September 10, 2026

Atlas now fetches avatars from the current Geo profile relations, matched by existing profile IDs. The previous importer retained old image fields and left newly discovered profiles without images. Avatar availability is separate from identity verification and directory inclusion.

All 857 linked profile IDs were checked against `https://api-testnet.geobrowser.io/graphql` at 17:41 UTC. A targeted retry at 17:59 UTC recovered the final four records: one temporary gateway failure, one JPEG decoding warning, and a large JPEG shared by two archived records. No image-download failures remain from this refresh.

| Result | Main directory | All retained records |
|---|---:|---:|
| Total records | 424 | 1,102 |
| Previously blank images filled | **32** | **102** |
| Current Geo image cached | 334 | 528 |
| No avatar relation on the linked Geo profile | 84 | 351 |
| Profile link unresolved | 3 | 220 |
| Multiple conflicting source images | 3 | 3 |
| Download or metadata failures | 0 | 0 |
| Images displayed, including retained historical images | 339 | 568 |

Counts of filled images compare the final state with the snapshot before the first refresh. One directory image, and two across all records, were cleared after Geo confirmed that the linked profile had no avatar relation. Missing metadata and failed downloads never clear a previous image. Three directory records have ambiguous source images; existing images were retained because the source does not identify one authoritative image. Per-record details remain in the private run report. Profile links are not inferred from names.

The downloaded images are stored locally as WebP with 512-pixel full versions and 192-pixel thumbnails. The UI tries the full image if a thumbnail fails, then falls back to initials. The avatar tooltip distinguishes confirmed absence, unresolved source links and loading failures. Image processing runs separately from database persistence; the avatar-only update does not rewrite activity nodes.

## Backups and review

Both runs retain before/after snapshots, assessment backups, source responses, per-record decisions and checksums under `data/runtime/avatar-refresh/`:

- Initial refresh: `2026-09-10T17-41-23.007Z/`.
- Recovery and final retry: `2026-09-10T17-59-25.939Z/`.
- [Final per-record review CSV](../data/runtime/avatar-refresh/2026-09-10T17-59-25.939Z/final-review.csv) compares every record with the original pre-refresh snapshot.
- [Final verification](../data/runtime/avatar-refresh/2026-09-10T17-59-25.939Z/final-verification.json) records cumulative counts and backup checks.

The initial process stopped after applying its snapshot; its staged files were recovered, and database/cache parity was verified before finalizing that run. The final retry used the new avatar-only database update successfully. All 378 assessments, cleanup decisions, account links, 24,815 activities and 271 proposals are preserved. Activity freshness remains September 6; these avatar checks do not claim a full activity refresh.

To restore the exact pre-refresh state, restore the newer run first and then the initial run, from `Atlas-V2`:

```bash
node --import tsx scripts/refresh-avatars.ts restore /root/armando-project/Atlas-V2/data/runtime/avatar-refresh/2026-09-10T17-59-25.939Z
node --import tsx scripts/refresh-avatars.ts restore /root/armando-project/Atlas-V2/data/runtime/avatar-refresh/2026-09-10T17-41-23.007Z
```

Restore refuses to overwrite newer source or assessment changes. Original image files and the earlier account-cleanup backup are retained.

## Keeping avatars current

`npm run avatars:refresh` performs a fresh check independently of activity ingestion. `npm run avatars:refresh -- retry` rechecks records whose last attempt was unavailable. A stopped, fully staged run can be finished with `npm run avatars:refresh -- apply`.

The regular sync worker rechecks avatar metadata after 24 hours, or when a profile link changes. This requires `npm run worker` to be running. Content-addressed images are reused locally; new image URIs receive new cache paths. Fetches use bounded downloads through fixed IPFS gateways. Unsupported URLs, incomplete source pages and conflicting source images remain explicit unresolved states.

## Verification

- 66 tests pass, with no failures or skips; four cover avatar selection, source absence, partial metadata and unsafe/ambiguous source URLs.
- TypeScript and the production build pass. The existing deferred Privy bundle size advisory remains.
- Chromium decoded all 950 full/thumbnail files for 475 unique current images, with zero failures.
- Browser checks passed for a freshly filled directory avatar, thumbnail-to-original fallback, initials after both images fail, and confirmed source absence; no page errors.
- [Browser results](../artifacts/avatar-validation.json) and [updated curator card](../artifacts/avatar-refreshed.png).

Run the targeted browser check with `node --import tsx scripts/avatar-check.ts` while Atlas is running. The earlier full public/editor workflow validation remains documented in [VALIDATION.md](VALIDATION.md).
