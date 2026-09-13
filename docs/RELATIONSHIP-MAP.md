# Relationship map — September 13, 2026

The graph previously put names on tiny dots, changed profiles as soon as a curator was selected, and placed a two-record contribution strip into the same fixed area as the map. A second fixed evidence block made the bottom of the workspace difficult to read.

The revised Graph is a relationship explorer within the existing curator workspace:

- The current curator anchors an animated 2D map. Real profile photos (with the existing fallback), separate labels, context icons, curved links and selection emphasis make people distinguishable from spaces, skills, topics and teams.
- Selecting a node inspects it. The panel names the actual relationship: member, editor, contribution in the selected period, a listed profile skill, an imported topic, or a private reviewer assignment. **Open profile** explicitly navigates to the selected person. Shared context is not represented as proof of collaboration.
- The first context page prioritizes the current curator's actual connections. Desktop maps display up to six curators and six contexts; narrower maps show four of each. Pagination and explicit search retain access to other records. **Show all links** reveals all recorded edges between the displayed nodes; **Simplify map** restores the focused subset.
- Contributions have their own section, six records per page, with dates, action types, source reading and citation state. Space selection filters the current curator's records; selecting a peer explicitly retains the current curator's ownership until their profile is opened.
- The canvas scrolls in normal document flow above the evidence dock. The connection inspector replaces the duplicate profile rail in Graph; biography, skills, social links and editor ratings remain available in Overview and the full profile. Opening Graph resets the previous view's scroll position. Resizing preserves the view the user selected.
- Zoom, fit, drag, expand, keyboard navigation, pause and reduced motion remain available. Animation is decorative and never implies live presence or new activity.

React, SVG and CSS remain the rendering stack. Avatar nodes reuse Atlas's image handling. No new rendering dependency, source sync, classification or authentication change is included. The snapshot checksum matches the avatar-refresh backup.

## Review and verification

72 tests, the production build and the complete public/editor browser regression pass.

- [Desktop map](../artifacts/graph-desktop.png), [selected connection](../artifacts/graph-connection.png), [editor contributions](../artifacts/graph-editor-contributions.png), [phone](../artifacts/graph-mobile.png).
- [Targeted browser results](../artifacts/graph-check.json): inspection versus navigation, source ownership, relationship provenance, six-record pagination, clickable bottom records, editor attachment, reduced motion, and layouts at 1600, 1366, 1280, 390 and 320 pixels, including a 600-pixel-high window.
- `scripts/trace-check.ts` covers the complete existing public/editor workflows, including reviews, failure recovery, conflict recovery and logout. Editor browser writes use an isolated fixture rather than real curator assessments.
- `tests/network.test.ts` checks factual relationships, current-curator placement, curator/context pagination and source-specific relationship labels. `npm test` and `npm run build` remain the normal repository checks.
- [Recorded walkthrough](../artifacts/graph-walkthrough.mp4).

Implementation backup: `artifacts/graph-backup/`. This delivery is ready for visual review; it does not record design approval on the user's behalf.
