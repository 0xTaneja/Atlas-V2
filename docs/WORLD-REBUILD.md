# Atlas world rebuild — reference review, 2026-09-06

Status: the complete 15-space campus is implemented in `Atlas-V2`, replacing the static-image world. Phaser 4.2.1 owns the scene; React retains the factual directories and private review interface. The user explicitly requested the full rebuild before the next review, superseding the proposed Crypto + AI milestone. Questions and answers stay in chat. See [research and inspected source references](../../planning/gather-research-2026-09-06/RESEARCH.md) and the [validation record](VALIDATION.md).

## User feedback

The current world does not fill the screen convincingly, exposes a flat green background, feels like an embedded image, has no curator movement, and does not resemble the supplied Gather references closely enough. The user wants a stronger Atlas identity and is open to the libraries/assets needed to achieve it.

The prior world-complete status was overstated. Working data/review functionality and passing browser smoke tests do not establish that the intended spatial experience was delivered.

## References inspected

- `../../gather1.png`: actually an AVIF image despite its extension; decoded to PNG under `/tmp/atlas-gather-review/` for inspection. Bright top-down rooms, clear floor patterns, independently readable desks/chairs/characters, compact nameplates, and close camera framing.
- `../../gather2.png`: PNG; narrow navigation rail, optional side panel, contextual overlays, and connected pixel rooms. Its communications UI is reference material; social communication remains deferred under the existing user decision.
- `../../gather.mp4`: 73.58 seconds, 1920×1080, 60 fps. Fifteen sequential frames sampled at five-second intervals across the video were inspected. They show room/desk focus, contextual profile actions, the explorer changing location, meeting transitions, and an overview mode. Audio was not used for this visual review.

## Diagnosis of the rejected renderer (before this rebuild)

| Finding | Evidence | Required change |
| --- | --- | --- |
| One flattened campus illustration | `src/World.tsx`: loads `/world/campus.png` and draws it across a 3200-unit square | Build a world from tile layers, separate objects, collision regions, and interaction zones |
| Flat green edges | Canvas is filled `#354a30`; camera bounds clamp its center without accounting for viewport/zoom | Derive camera bounds/minimum zoom from viewport and map geometry; provide actual terrain around the play area |
| Starting zoom cannot fill wider screens | 3200 × 0.5 = 1600 rendered pixels, less than a 1920px viewport | Make the camera responsive; choose a close, readable spawn view |
| Stationary curator representations | Fixed six offsets per space; no continuous update loop | Add persistent actor positions, directional animation frames, walking/idle states and valid routes |
| WASD pans the picture | Key handlers modify camera x/y | Explorer movement and a follow camera, with optional separate inspection mode |
| No physical room model | No walkable grid, collision data, doors, or object depth ordering | Model floors/walls/props/doorways and draw actors behind/in front of objects correctly |
| Generic repeated character pose | `src/sprites.ts` produces one pose with palette variations | Consistent animated character assets with directional frames |
| Dashboard overlays dominate interactions | `App.tsx` opens broad workspaces and details over scenery | Compact world controls and contextual inspectors; retain fast directory/review workflows |

At 1920px width and the old initial 0.5 zoom, that map was narrower than the viewport even when centered correctly. Changing the page background color could not solve this or the missing world behavior.

Research correction: Gather's documented Classic custom maps also use background and foreground images. The problem is not image use itself; Atlas lacks the separate collision/interaction map, independently behaving actors and objects, appropriate layering, and camera framing. Static scenery may be baked into images or cached layers while the world retains those structures. [Gather custom-map documentation](https://support.gather.town/articles/7871402936-custom-map-overview).

## Recommended approach

Use a 2D top-down pixel world with a consistent tile/character scale and a closer initial camera, following the supplied references. Phaser manages world rendering, input, animation, collisions, and camera behavior. Tiled-format maps describe editable rooms, floor/wall layers, props, collision shapes, doors, and interaction zones. React owns accessible UI panels and forms. The existing factual API, identity model, reviews, Neo4j database, and ingestion worker continue to provide data.

This recommendation is a choice for Atlas, not a claim about Gather's private implementation. PixiJS is another capable rendering option, but Phaser packages more of the game behavior this revision requires. A 3D engine would require a different art direction and is not needed to reproduce these 2D references.

The asset pipeline matters as much as the engine. Use a consistent modular tileset and actual directional animation sheets. A large generated illustration is not the substitute for that asset set. Repeated tiles can be batched or cached internally for performance while retaining their semantic map structure.

## Atlas-specific interactions

- Each of the 15 requested spaces has a recognizable room or area and a source-bound ID.
- A proposal board opens that space's proposal list.
- Research shelves/terminals open sourced edits and contributions.
- Selecting a curator opens a compact inspector with global/per-space activity and its evidence.
- Private review controls retain server-enforced editor access, even if represented by an in-world workstation.
- Search can locate a curator or space immediately; users do not have to walk through the whole map to perform a review.
- Curators belonging to multiple spaces remain one identity. Repeated representations or visual travel must not alter global counts.

Movement is presentation. Ambient walking, sitting or reading must not assert that a real curator is online or performing that activity now. Activity labels and any event-replay mode use observed Geo records with visible time context. Atlas sessions and tracked Geo profiles remain distinct.

## Decisions received in chat — 2026-09-06

1. **Movement:** visitor-controlled explorer plus ambient curator movement accepted for the first implementation. The user may revise this after seeing it, so keep the movement presentation configurable and independent of observed Geo activity.
2. **Layout:** connected knowledge campus with distinct rooms for the 15 spaces, shared corridors/courtyards, and quick search/overview navigation accepted.
3. **Artwork:** prioritize high-quality cohesive environments and animated characters. The user is open to original artwork and premium licensed packs and is willing to pay for results. No specific purchase, price ceiling, or custom commission has been selected; no purchase has been made. This replaces the earlier free-assets-first preference.
4. **2D/3D:** the user accepts the recommended 2D approach if Gather uses it. Gather explicitly describes its workspace as 2D, and its 2026 Gather 2.0 engineering article continues to describe pixel-art assets. The supplied references show fixed-view pixel scenes with drawn depth. Proceed with 2D top-down scenes, layered props, shading, and animated sprites. [Gather's description](https://www.gather.town/blog/best-virtual-meeting-apps), [Gather 2.0 artwork description](https://www.gather.town/blog/behind-the-fix-audio-2026).

## Complete implementation

All 15 rooms share a 5,248 × 3,200 world with corridors, courtyards, 240 separate furniture/landscape objects, physical walls and doors, and independent animated characters. Each room has a proposal board, a contribution terminal, and curator interactions linked to its real source ID. Original art includes directional walking, reading, and resting poses.

Visitors move a separate explorer with WASD/arrows, click-to-walk pathfinding, or the mobile joystick. Follow, drag-pan, zoom, direct travel, search, and the keyboard-accessible minimap provide different ways to explore. Camera bounds account for the viewport at every zoom. Reduced-motion preferences pause ambient animation. Movement and preferences are saved locally.

The scene shows up to 12 deterministic curator representations per room; room captions disclose the shown count alongside the full roster. Search locates any curator, adding a representation if needed. Multiple representations retain one factual curator ID. Observed-activity badges use the selected source window; walking and poses do not assert live presence, contribution, inactivity, or risk.

`src/world/layout.ts` is the authoring source for room geometry, props, and collision footprints. `npm run build:world` exports `public/world/atlas/campus.tmj` and its `floors.png` tileset, and runs automatically before a production build. The map opens in Tiled for inspection. To ship edits, change the layout source and regenerate; arbitrary object edits in Tiled do not override the compiled scene. Floors and the collision layer load from the generated map. Sprite source rectangles are in `frames.json`; original generated PNGs remain intact. See [art provenance and prompt specifications](art/README.md).

Phaser loads lazily. Hardware WebGL is preferred, with Canvas used when the browser reports a software WebGL renderer or no usable context. Offscreen characters are culled and the room representation limit bounds rendering cost while preserving full directory access.

Acceptance checks for the full campus:

- Scenery covers the world viewport at supported desktop/mobile sizes and zoom limits; camera movement exposes no accidental blank margins.
- Directional walk and idle animations run independently of the Geo refresh interval.
- The explorer and curator actors remain on valid routes and respect furniture/walls.
- Camera follow, optional free inspection, minimap, resize, and input focus behave predictably.
- Props and actors overlap correctly; names remain legible at normal zoom.
- Curator selection and the proposal board open the correct source-backed views.
- Opening a panel keeps the world context usable; typing in forms does not move the explorer.
- Reduced-motion behavior and fast non-spatial navigation are retained.
- Visual comparison uses the supplied Gather references. Functional smoke tests alone do not satisfy visual acceptance.

## Library and asset references checked

- [Phaser cameras](https://docs.phaser.io/phaser/concepts/cameras)
- [Phaser animations](https://docs.phaser.io/phaser/concepts/animations)
- [Official Phaser/React integration example](https://phaser.io/news/2024/02/official-phaser-3-and-react-template)
- [Tiled introduction and map layers](https://docs.mapeditor.org/en/stable/manual/introduction/)
- [PixiJS scene objects](https://pixijs.com/8.x/guides/components/scene-objects)
- [Kenney Tiny Town](https://kenney.nl/assets/tiny-town): free CC0 outdoor tiles; simpler than the supplied office references.
- [LimeZu Modern Interiors](https://limezu.itch.io/moderninteriors): modular interiors and character animation assets; free and paid variants with different contents. Asset choice and licensing must be evaluated for the selected variant. Nothing purchased.
