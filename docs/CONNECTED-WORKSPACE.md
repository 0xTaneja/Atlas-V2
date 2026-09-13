# Connected curator workspace — September 10, 2026

The previous interface opened a curator into a large relationship graph, placed recent work underneath it, and kept profile context in a separate column. The directory repeated its people list in the global navigation. Those choices made it difficult to understand a curator's work before choosing among several tools.

The revised flow is **find a person → understand their contributions → explore a source or relationship → record an assessment**. This implementation is ready for visual feedback; it does not record design approval on the user's behalf.

## What changed

- **Directory:** a community activity timeline opens a period's contributing records. Cards include small contribution patterns. Space shortcuts lead directly to filtered people; selecting a shortcut again reapplies it after filters have been cleared. The duplicate directory queue is removed from this view.
- **Curator overview:** identity anchors the page. Recorded activity, dated contributions, space context and shared memberships form the first view. Selecting a period narrows the source list; selecting a space narrows the same overview. Empty periods remain visible and explicitly have no recorded activity.
- **Connected exploration:** Overview, Graph and Activity share the selected curator and activity window. Contributions open the existing source reader; shared memberships open related curators. Biography, social links, skills and memberships occupy one quieter desktop rail. The avatar opens the full profile, and narrow screens also expose a Profile button.
- **Editor workflow:** existing classifications, stars, evidence attachments, drafts, save/conflict handling, imports and exports remain available. Public exploration leads with the work; the private assessment workflow follows the evidence.
- **Visual system:** a forest navigation rail, warm neutral surfaces, larger contribution titles, consistent spacing and fewer competing controls. The activity panels provide a clear visual focus.
- **Motion:** contribution bars enter with a short stagger; selecting a period or space reveals the corresponding source list. Card hover and graph selection respond to interaction. Reduced-motion preferences disable entrance and transition effects. These animations do not represent live presence or new incoming activity.

## Design rationale

[Linear's account of its interface redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) describes aligning headers, sidebars and panels to reduce noise and make content hierarchy clearer. That informed the treatment of Atlas's global navigation, record header and related context. The curator remains the primary object throughout exploration.

The interface uses the existing React, SVG and CSS stack. Period selectors are keyboard-accessible buttons; their height is derived from recorded activity. The [revised relationship map](RELATIONSHIP-MAP.md) uses explicit inspection, a separate source list, and retained navigation and motion controls. This approach supports interactive exploration without adding a camera or another renderer to the reading workflow.

## Data semantics

The UI uses the existing factual snapshot. It does not refresh contribution history, change the 424/641/37 directory decisions, modify avatars or write real assessments. Source freshness remains visible.

Period bins include quiet dates, exclude unknown/future timestamps, cover the selected window and stay bounded for all-history views. Duplicate source rows are counted once, while proposal versions retain their identity. Shared-space suggestions use explicit membership overlap; they do not infer collaboration, influence, quality or trust. Directory activity totals refer to the directory's source records, not verified unique humans. Missing observations do not produce an inactivity or Sybil classification.

## Validation and review artifacts

- **69 tests pass**, with no failures or skips. Three new tests verify contribution binning, date bounds, empty history, deduplication and proposal-version identity.
- TypeScript and production build pass. The existing deferred Privy chunk-size advisory remains.
- The complete public/editor browser runner passes: graph navigation, sources, comparison, mobile layouts, assessment validation, save failure recovery, completion, conflict recovery and logout. Editor writes use the existing isolated browser fixture.
- The targeted product runner passes directory/space/period navigation, source selection, shared memberships, and desktop, laptop, 390-pixel and 320-pixel reflow checks. [Results](../artifacts/product-validation.json).
- All 35 sampled directory/profile text treatments pass their contrast targets (minimum 4.71:1), along with additional compact layout checks. [Measurements](../artifacts/typography-validation.json). This is a targeted audit rather than a complete accessibility assessment.

[Directory](../artifacts/product-directory.png) · [Curator overview](../artifacts/product-overview.png) · [Selected period](../artifacts/product-period.png) · [Source reader](../artifacts/product-source.png) · [Graph](../artifacts/product-graph.png) · [Phone overview](../artifacts/product-overview-mobile.png) · [Editor overview, isolated fixture](../artifacts/product-editor-overview.png).

The updated public walkthrough is [workspace-walkthrough.mp4](../artifacts/workspace-walkthrough.mp4), 25 seconds / 1.44 MB. Before-change screenshots are `artifacts/product-before-directory.png` and `artifacts/product-before-profile.png`; changed entry files were copied to `artifacts/product-backup/` before implementation. A final checksum comparison confirms the source snapshot is unchanged from the completed avatar refresh.

Run `node --import tsx scripts/product-check.ts` for the focused interaction checks, `npm run test:browser` for the full workflow, and `node --import tsx scripts/workspace-preview.ts` to record a public preview. Existing source-ingestion and deployment limitations remain in [README.md](../README.md).
