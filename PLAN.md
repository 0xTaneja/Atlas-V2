# Plan: Stats section and activity card redesign

Request from manager: add a **Stats section with engagement metrics and charts** to *What changed?* (for example, how many people are active now, active this week), and **improve the colors and design of the activity card**.

Added by Himanshu: make it feel more fun and polished with **animation, built with the [Motion](https://motion.dev) library** (the `motion` npm package, imported from `motion/react`). See section 3.3.

Status: plan only. No code has been changed.

## 1. What exists today

Activity is the entry page (`src/ActivityWorkspace.tsx`, calculations in `shared/analytics.ts`). Its tabs are Activity, What changed?, Governance, Space health and Milestones.

| Piece | Where | Current behaviour |
| --- | --- | --- |
| What changed? tab | `ActivityWorkspace.tsx` (`view === "changes"`) | Intro text, a search box and change-type dropdown, then a two-column grid of `change-card`s. **No numbers or charts summarise the community.** |
| Activity card (`change-card`) | `ActivityWorkspace.tsx`, styled in `src/analytics.css` | Avatar and name, a small label pill, "previous → latest" counts, a tiny bar ribbon, one sentence, an "Inspect contributions" link and a Review button. |
| Overview metrics | `Metric` tiles in the Activity tab | Recorded contributions, contributing people, returning contributors, changes to explore. All follow the single selected period (7/30/90/180/365/all). |
| Community pulse | `DirectoryPulse` and `ActivityRibbon` in `src/ContributionStory.tsx` | The only real chart: a clickable bar ribbon of contributions per period. |
| Change states | `PersonActivity.change` | `first-observed`, `returned`, `quieter`, `increased`, `decreased`, `steady` (steady is hidden). |

There is no chart library. Charts are hand-built HTML/SVG/CSS. That is fine and should stay that way: the charts stay hand-built.

**Animation today:** only a few CSS keyframes (`contribution-grow`, `insight-enter`, `rhythm-arrive`, `story-arrive`) and a `prefers-reduced-motion` block in most stylesheets. There is no animation library (neither `motion` nor `framer-motion` is in `package.json`). The project is on React 19, which Motion 13 supports.

### Problems with the activity card (from reading the code)

1. **Colour carries almost no meaning.** Six change states, but only two colour treatments: green pill for everything except `quieter` and `decreased`, which get amber. "First observed", "Returned" and "More contributions" all look identical.
2. **Mixed palettes.** `analytics.css` defines its own teal tokens (`--accent: #286e68`, `--rail-bg: #20373b`) while `refinement.css` defines the raspberry/forest system that the docs call the shared one. Cards use hard-coded hexes (`#36715e`, `#eaf3ee`, `#865f2e`, `#92a69f`) instead of tokens.
3. **Weak hierarchy.** The state (the most important fact) is a 10px pill at the far right; the size and direction of the change is never shown as a number. The reader must compare two figures mentally.
4. **Every card is the same size and weight**, so a person who went from 2 to 140 contributions looks like one who went from 3 to 2.
5. **Sparse chart.** The mini ribbon is 28px high, has no label, and its colour never changes with the state.

## 2. Assumptions to confirm with the manager

These change what gets built, so confirm before or during Phase 1.

1. **"Active" means contributed.** Atlas only has Geo contribution history (edits, proposals, votes, and so on). It has no logins, sessions or live presence; `docs/ACTIVITY-ANALYTICS.md` states this and says such metrics are not fabricated. So "people currently active" will be **"contributors in the last 24 hours / 7 days / 30 days"**, labelled as such. True platform-visit numbers would need a telemetry source (out of scope; see section 8).
2. **"Activity card" means the `change-card`** on What changed?. The same colour system would then be applied to the smaller related surfaces: the "Worth a closer look" rows on the Activity tab, and the automatic Active/Inactive status pill on directory cards. If the manager means a different card, only Phase 3 changes.
3. **Stats live at the top of What changed?**, above the filters and cards, as asked. The existing overview tiles on the Activity tab stay as they are.

## 3. Proposed design

### 3.1 Stats section (top of What changed?)

Layout, desktop: a headline row of tiles, then a two-column row of charts. On phones, tiles are two per row and charts stack.

**Tiles** (each shows the number, a change against the previous equal window, and is clickable to open the underlying people list using the existing `PeopleDrill`):

| Tile | Definition |
| --- | --- |
| Active today | Distinct people with a recorded contribution in the 24 hours ending at the snapshot time |
| Active this week | Same, 7 days, vs the previous 7 days |
| Active this month | Same, 30 days, vs the previous 30 days |
| Share of directory | Active this month ÷ listed people in scope, as a percentage |
| New contributors | People whose first observed contribution falls in the current window |
| Returned | People contributing after a completely quiet previous window (the existing `returned` state) |

**Charts** (SVG, no library):

1. **Daily active contributors**: bars for the selected period, one bar per day. Hover/focus shows date and count. This is the "engagement over time" chart.
2. **Weekly active contributors**: line or bars per week (Monday UTC, consistent with existing cohort weeks), with the previous-period trend as a faint reference.
3. **Who is moving**: one stacked bar showing how many people fall in each change state (new, returned, more, fewer, no recent). Each segment filters the card grid below when clicked. This ties the Stats section to the cards.
4. **Activity by day of week** *(optional, drop if the section feels crowded)*.

All charts obey the existing filters (period, space, contribution type, population, person) because they are built from `buildAnalytics` output.

**Honesty rules kept from the existing product:**

- The section header states "Contributors, not visitors" and links to the definitions panel.
- The "as of" date is shown. The bundled local snapshot is dated 2026-09-06; with a stale snapshot (more than two days old) the tiles show the stale state that `buildAnalytics` already computes, instead of implying live data.
- People are canonical directory records, aliases and ambiguous shared accounts are excluded, and archived bots are absent by default. This is inherited by using `buildAnalytics`.

Sample figures from the local snapshot (424 listed people) to show the numbers are meaningful: 14 people in the last day, 52 in the last 7 days, 95 in 30 days, 200 in 90 days.

### 3.2 Activity card redesign

Goals: state readable at a glance, size of change obvious, one shared palette, no meaning by colour alone.

**Structure (top to bottom):**

1. Header: avatar, name (opens profile), and a **state chip with an icon** (arrow up, arrow down, sparkle for first observed, return arrow, moon for quiet).
2. **Delta headline**: large signed number (`+12`, `−5`) with percentage, and "vs previous 90 days" in small text. For first observed and returned, show "New" or "Back" instead of a misleading percentage from zero.
3. Paired bars: previous count against latest count as two proportional horizontal bars sharing a scale, with the counts and active days beside them. This replaces the two plain numbers and arrow.
4. Rhythm ribbon: taller (about 40px), tinted with the card's state colour, with start and end date labels.
5. Explanation sentence (existing `changeExplanation`), then footer actions (existing Inspect and Review).

**Colour system.** Define state tokens once in `src/refinement.css` (the shared system), each as `ink`, `tint` and `bar` values, and remove hard-coded hexes from `analytics.css`. Starting palette, to be tuned against the existing forest/raspberry/stone surface:

| State | Meaning | Ink (text) | Tint (background) | Bar |
| --- | --- | --- | --- | --- |
| More contributions | Growth | `#1f6b4a` | `#e3f0e8` | `#3d9a6b` |
| Fewer contributions | Decline, softer than alarm | `#8a5a1f` | `#f7ecd9` | `#c98a2e` |
| First observed | New to the record | `#255f86` | `#e1eef6` | `#3b86b5` |
| Returned | Came back | `#4f4a8f` | `#ebeaf6` | `#7a74c4` |
| No recent contributions | Quiet, neutral not alarming | `#4f5f66` | `#e8ecee` | `#8b9aa1` |

Rules: chip text must reach WCAG AA (4.5:1) on its tint; state is always paired with an icon and label; raspberry stays reserved for actions and selection, as in the current system; a subtle 3px left border in the state colour gives the card identity without heavy fills. Tokens are checked in light mode only unless the app already supports dark mode (to verify while implementing).

**Interaction and polish:** hover lifts the card a little and strengthens the border; keyboard focus ring on the whole card's primary action; existing entrance animation kept and disabled for `prefers-reduced-motion`; cards sorted by size of change (already done) so the biggest movers lead.

The same tokens then restyle: `change-preview` rows (small state dot and delta), and the directory card's Active/Inactive/Unknown pill.

### 3.3 Motion design (Motion library)

Goal: the page should feel alive and rewarding to open, without slowing anyone down or implying data is more current than it is. Animation explains the data (things grow to their value, cards enter in order) rather than decorating it.

**Setup.** Add the `motion` package and import from `motion/react`. Wrap the Activity workspace in `<MotionConfig reducedMotion="user">` so every animation is automatically reduced for people who ask for less motion, and keep the existing CSS `prefers-reduced-motion` blocks for CSS-driven effects. Put shared timings in one small file (`src/motion.ts`: spring presets, durations, stagger delays) so the whole page has one feel.

**Stats section**

| Element | Animation |
| --- | --- |
| Tiles | Staggered entrance (fade and rise, about 60ms apart) when the tab opens |
| Tile numbers | Count up from zero to the value with a spring when they scroll into view (`useInView`, `animate`); tabular figures so digits do not jitter; final value is always the exact computed number, and the screen-reader text is the final value, not the counting frames |
| Change chips (`+12%`) | Small pop-in after the number settles |
| Daily and weekly bars | Grow up from the baseline with a stagger left to right; the weekly line draws itself (`pathLength`); bars re-animate smoothly, not from scratch, when the period or filters change (`layout` / animated `height`) |
| Chart hover and focus | Hovered bar lifts and brightens; tooltip springs in and follows between bars |
| "Who is moving" bar | Segments expand to their share; clicking a segment animates the card grid below to the filtered set |

**Activity card**

| Element | Animation |
| --- | --- |
| Card entrance | Staggered fade and rise as the grid loads; only the first screenful staggers, later cards appear without delay so long lists do not feel slow |
| Filtering and search | `AnimatePresence` with `layout`, so cards fade out and the rest glide into their new positions instead of jumping |
| Delta figure and paired bars | Number counts up; the two bars grow to their proportions; the "latest" bar overshoots slightly with a spring |
| State chip icon | Gentle one-time flourish on entrance (arrow nudges up or down, sparkle twinkles, moon fades in); not looping |
| Hover / press | Card lifts about 2px with a soft shadow and the state colour strengthens; button press scales to about 0.97 (`whileHover`, `whileTap`) |
| Rhythm ribbon | Bars rise in a wave, tinted to the state colour |
| Expanding "Inspect contributions" | Panel height animates open |

**Rules**
1. **Respect reduced motion.** With reduced motion on, numbers show their final value immediately, bars appear at full size, and only quick opacity changes remain.
2. **Fast and interruptible.** Individual animations 150-500ms; the whole entrance sequence finishes in under about a second; changing a filter mid-animation never leaves the UI in a half state.
3. **Animate only cheap properties** (`transform`, `opacity`; SVG `pathLength`) so scrolling and filtering stay smooth on the 424-person directory and long card lists. Long lists are paged already (30 at a time); animate only the visible page.
4. **Once, not forever.** No looping or attention-grabbing motion. Entrances play once per view, not on every re-render or tab switch back.
5. **Never fake data.** Count-ups end on the true number; nothing suggests live updates. The stale-snapshot notice is static and not animated away.
6. **Lazy-load if it is heavy.** Use Motion's `LazyMotion` with the `domAnimation` feature set and `m` components to keep the bundle small. Check the bundle size before and after with `npm run build` and report the difference.

The existing CSS keyframes on cards are removed where Motion takes over, so there is one animation system per element, not two fighting each other.

## 4. Implementation phases

### Phase 0: Setup and baseline (small)
- Follow `docs/LOCAL-SETUP.md`; start with `npm run dev`. Take before-screenshots of What changed? at 1440px, 768px, 390px and 320px for comparison. (The Playwright browser is not installed here yet; install it with `npx playwright install chromium`, or use the developer's own browser.)

- Install Motion: `npm install motion`. Record the current `vite build` bundle size for comparison.
- Create `src/motion.ts` with shared spring/duration/stagger presets, and add `MotionConfig reducedMotion="user"` around the Activity workspace.

### Phase 1: Engagement calculations (`shared/analytics.ts`)
- Add a pure `engagementStats(analytics, snapshot, now)` returning: tile figures for 24h/7d/30d with previous-window comparisons, the daily and weekly active-contributor series, change-state counts, and the directory share.
- Reuse `history`, `owners` and `asOf` from `buildAnalytics` so dedup, identity and time rules are inherited, not reimplemented.
- Fixed windows end at `asOf` (the snapshot time), using the same `(start, end]` convention as the docs.
- Tests in `tests/analytics.test.ts`: boundary events, empty windows, a shared account counted once, an alias excluded, future-dated events ignored, filters honoured.

### Phase 2: Stats section UI
- New component `src/EngagementStats.tsx` (tiles plus charts), rendered at the top of the `changes` view in `ActivityWorkspace.tsx`. Small chart pieces reuse the ribbon's hover/focus pattern from `ContributionStory.tsx`.
- Chart styling follows the `dataviz` skill (validated palette, accessible labels, tooltips, keyboard focus, text alternative). Styles go in `src/analytics.css`.
- Clicking a tile or the state bar sets the existing drill or change filter; no new navigation model.
- Loading, empty and stale states.
- Motion for this section per 3.3: staggered tile entrance, count-up numbers (small reusable `AnimatedNumber` component), growing bars, self-drawing line, animated tooltips.

### Phase 3: Card redesign
- Add state tokens to `src/refinement.css`; rewrite the `change-card` markup and CSS as in section 3.2; add a small `deltaLabel` helper next to `changeExplanation`.
- Motion for the card per 3.3: staggered entrance, `AnimatePresence` and `layout` for filtering, count-up delta, spring bars, hover and tap feedback. Remove the replaced CSS keyframes (`insight-enter` on cards).
- Apply tokens to `change-preview` and the directory status pill.
- Remove now-unused hex values and the duplicate teal token overrides only where the Activity workspace is the sole user (check `grep` before deleting).

### Phase 4: Responsive, accessibility, docs
- 390px and 320px layouts (tiles wrap two-up; charts stack; no horizontal scroll); reduced motion; keyboard order; screen-reader labels on chart bars.
- Motion polish pass: tune timings so the page feels lively but not slow; check with the browser's performance profiler that filtering a full card page stays smooth; compare bundle size against the Phase 0 baseline.
- Update `docs/ACTIVITY-ANALYTICS.md` (new metric definitions and the contributors-not-visitors statement) and `docs/UI-REFINEMENT.md` (the new palette).

## 5. Files expected to change

| File | Change |
| --- | --- |
| `shared/analytics.ts` | New `engagementStats` and types |
| `tests/analytics.test.ts` | Tests for the above |
| `package.json`, `package-lock.json` | Add `motion` |
| `src/motion.ts` | New: shared animation presets |
| `src/AnimatedNumber.tsx` | New: count-up number, reduced-motion aware |
| `src/EngagementStats.tsx` | New: tiles and charts |
| `src/ActivityWorkspace.tsx` | Render stats; new card markup; `deltaLabel` |
| `src/analytics.css` | Stats and card styles; drop hard-coded colours |
| `src/refinement.css` | Shared state colour tokens |
| `src/CuratorDirectory.tsx`, `src/refinement.css` | Status pill uses the new tokens (Phase 3, small) |
| `docs/ACTIVITY-ANALYTICS.md`, `docs/UI-REFINEMENT.md` | Documentation |

No server, database or data-format changes. One new dependency: `motion`.

## 6. Verification

- `npm run build` (type-check and bundle) and `npm test` must pass.
- New unit tests for the engagement calculations (Phase 1).
- `npm run test:browser`, extended to check that the Stats section renders and that tiles and state filters open the right people/cards.
- Manual visual review at 1440, 768, 390 and 320px, with before/after screenshots for the manager.
- Contrast check on every chip/text pairing; confirm meaning survives in greyscale.
- Motion checks: with `prefers-reduced-motion` on, nothing counts up or slides and final values show immediately; count-ups always end on the exact number (unit-test `AnimatedNumber`'s final value); rapidly switching period and filters leaves no stuck or half-drawn charts; `npm run test:browser` still passes (extend it to wait for animations, or run it with reduced motion, so screenshots and clicks are stable).
- Cross-check tile numbers against a direct count from `data/runtime/snapshot.json` (the figures in section 3.1 were computed that way).

## 7. Risks

| Risk | Handling |
| --- | --- |
| Manager expects live "online now" numbers | Raise it as assumption 1 before Phase 2; label metrics honestly rather than approximate presence |
| Snapshot is older than two days, so "today" reads as nearly empty | Show the as-of date and the existing stale state; do not hide it |
| Screen too busy with tiles, charts and cards | Charts 3 and 4 are optional; charts can collapse behind a toggle on mobile |
| Colour changes clash with the raspberry/forest system | Tokens live in the shared file; palette reviewed in the before/after screenshots |
| Too much animation feels gimmicky or slow | Motion rules in 3.3 (short, once, interruptible); shared presets make it easy to dial everything down in one place |
| Motion adds to the bundle | `LazyMotion` with `domAnimation`; measure before and after |
| Animated layout jank on long card lists | Animate only transform and opacity, only the visible page of 30 |
| Automated browser tests become flaky with animation | Run them with reduced motion or wait for animations to settle |
| Counts differing from the Activity tab | Both use `buildAnalytics`; tile definitions are written next to the figures |

## 8. Out of scope

- Real visits, sessions, time-on-site or "online now": needs an authorised telemetry source and cross-app identity (already noted in `docs/ACTIVITY-ANALYTICS.md`).
- Email or notification features (on hold).
- Server-side or shared saved views.
- Deployment.

## 9. Open questions for the manager

1. Is "contributors in the last day/week/month" acceptable as the meaning of "active"? Is any visit/session data available to Atlas?
2. Is the activity card the *What changed?* card, or the curator card on the People page?
3. Which windows matter most: 24 hours, 7 days, 30 days?
4. Any brand colours or an existing palette to follow instead of the proposed state colours?
5. Is adding the `motion` dependency approved, and how playful should the animation be (subtle and professional, or more energetic)? The plan defaults to lively but short and one-time.
