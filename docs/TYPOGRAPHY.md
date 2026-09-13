# Atlas typography and colour refinement

Implemented 2026-09-10 following the user's request to improve font hierarchy, formatting, sizes and colour combinations in the accepted workspace.

DM Sans now carries the complete product interface, including curator names, record titles, comparisons, assessments and sign-in. Georgia remains only in the Atlas wordmark. Existing local font files supply regular, medium, semibold and bold weights; no remote font service or new dependency was added.

| Role | Size | Treatment |
| --- | --- | --- |
| Page / curator record title | 32 / 34 px | Semibold, tight letter spacing; 27 px on phones |
| Assessment / sign-in title | 30 / 28 px | Semibold; 26 px on phones |
| Directory name | 17 px | Semibold, dark ink |
| Reading text | 14 px | Regular, 1.65–1.7 line height |
| Controls / field labels | 13–14 px | Medium or semibold for actions |
| Supporting metadata | 12 px | Consistent contrast, tabular counts where useful |
| Dense technical labels | 11 px | Graph labels, provenance and compact skill chips |
| Phone search and review inputs | 16 px | Avoids input-focus zoom on iOS |

The shared type tokens live in `src/workspace.css` and are used by the existing three application stylesheets. Text uses ink or neutral secondary colours; teal identifies primary actions, links and selected controls. Imported topic colours and manual classification/team colours remain data-driven and retain their meaning.

| Colour role | Value |
| --- | --- |
| Main text | `#20313a` |
| Reading text | `#465b65` |
| Secondary text | `#586b74` |
| Workspace canvas | `#edf1f2` |
| Reading surface | `#fafcfb` |
| Borders | `#d4dfe2` |
| Primary action | `#17655f` |
| Selected surface | `#e1efeb` |
| Navigation | `#1c2c35` |
| Top bar | `#17262e` |

Cards have more space around names and biographies, larger avatars and controls, and a distinct footer. Profile sections and metadata are easier to scan. Fields, dialogs, table views and sign-in share the palette. Assessment actions and the close control stay visible while scrolling. Tier labels use title case without changing stored values.

The browser audit measures representative rendered text against its composed background rather than checking colour tokens alone. All 13 sampled directory/navigation text treatments pass their contrast thresholds; the lowest measured ratio is 4.9:1. Layout checks pass at 1280×720, 390×844 and 640×480. This is a targeted verification, not a claim of a complete accessibility audit. See [the measurements](../artifacts/typography-validation.json) and [current validation](VALIDATION.md).

Visual acceptance remains with the user. The layout, curator data, private review rules and configured Privy access are retained.
