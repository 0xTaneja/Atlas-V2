# Campus asset prompt specifications

Normalized production specifications for the built-in image-generation calls. Requested dimensions describe composition; the selected outputs' actual dimensions are recorded in the provenance table. Each sheet is used as separate objects/frames, never as a flattened world screenshot.

## Furniture sheet

Create an original premium, crisp pixel-art game asset sheet on a truly transparent background. Square composition, requested 1024 × 1024, four columns and four rows with generous transparent padding around each isolated object. Orthographic RPG top-down with drawn three-quarter depth; furniture fronts are horizontal, not rotated into an isometric diamond. Cohesive cozy cream/oak palette, blue-gray outlines, lavender and teal accents, warm lighting, detailed plants. No floor, people, interface, text, labels, logos, watermark, or painted checkerboard. Bottom-align objects within their cells; retain their full silhouettes.

Exact row order:

1. Dual-monitor work desk; filled bookshelf; lavender sofa; large potted plant.
2. Round collaborative table; notice/proposal board; server rack; laboratory bench.
3. Globe on a pedestal; leafy tree in a planter; small courtyard fountain; wooden bench.
4. Coffee counter; upholstered armchair; office chair; freestanding display.

## Directional character sheet

Create a new original transparent 8-column × 4-row character sprite sheet, requested 2048 × 1024 with 256-pixel cells. Premium RPG pixel art matching the furniture perspective, outline treatment, and warmth. Full-body small human characters with readable directional walking poses and consistent anchors and scale. No environment, lettering, furniture, interface, logos, or painted transparency pattern.

Four stable illustrative designs, one per row:

1. Tan skin, short dark hair, teal jacket, navy trousers.
2. Dark brown skin, curly hair, lavender sweater.
3. Light skin, copper bob, coral cardigan, cream trousers.
4. Brown skin, black bun, mustard overshirt, dark trousers.

Columns: two downward walking frames, two leftward walking frames, two upward walking frames, two rightward walking frames. Keep head/body identity consistent while alternating the stepping legs. The runtime mirrors the selected side-facing frames for the opposite direction.

## Reading and resting sheet

Use the directional character sheet as an identity and style reference. Create a matching four-column × four-row sheet, requested 1024 × 1024, with the same four character designs in the same row order. Real transparent background, isolated full-body figures, consistent pixel style and scale. Each row contains: front-facing reading; a second reading/page-turn pose; seated facing away; seated facing forward with a book in the lap. Include no chair or other furniture, no scenery, text, or interface. Preserve generous transparent separation.

## Alpha correction of the resting sheet

Edit the generated resting sheet. Remove only the painted checkerboard background and replace it with actual RGBA transparency. Preserve all 16 character poses, their positions, scale, colors, details, and pixel-art treatment. Do not add a solid background or redraw the subjects. Keep empty space truly transparent.
