# Tree lifecycle art — actual native-size export
Read `SEASONAL_WORLD_AND_TREE_LIFECYCLE.md` first, which specifies the observed bug, state machine, persistence, rewards, compatibility and tests. The visual atlas is ready at `public/assets/vegetation/seasons/tree_lifecycle.png`; not registered or called by runtime yet.

- 256×256 PNG RGBA, precisely 4 columns × 4 rows, 64×64 per cell. 16 frames in row-major order. Anchor [0.5,1], visible art sits 2px above bottom, nearest. Each frame has a transparent outer border. Actual shapes deliberately vary from 19–60 px; do not assign collisions equal to cell dimensions.
- Source `docs/art/tree_lifecycle_source.png`, technical export `docs/art/tree_lifecycle_export.mjs`, static 3× preview `docs/art/tree_lifecycle_preview.png`, machine-readable mappings `docs/design/tree_lifecycle_art_candidate.json`.

| Frame | Visual |
|---:|---|
| 0 | oak stump |
| 1 | oak fallen trunk, horizontal |
| 2 | oak fallen trunk, vertical |
| 3 | oak sapling (future feature) |
| 4 | pine stump |
| 5 | pine fallen trunk, horizontal |
| 6 | pine fallen trunk, vertical |
| 7 | pine sapling (future feature) |
| 8 | wood pickup |
| 9 | split wood visual (optional) |
| 10 | wood-chip impact FX |
| 11 | fallen branch visual (optional) |
| 12 | snowy oak stump |
| 13 | snowy pine stump |
| 14 | snowy horizontal trunk (shared) |
| 15 | snowy vertical trunk (shared) |

For fall motion, use the existing upright seasonal tree frame as the dynamic sprite; pivot at the trunk, animate before swapping at completion to the correct fallen trunk + stump frames. Use the horizontal projection and flip X for left/right; use vertical projection for up/down with placement and visual foreshortening appropriate to the camera. Never hide the standing tree instantly. Spawn wood pickup frame 8 only when the log/stump is processed; inventory reward uses the existing item.wood. Render wood chips briefly on impact, not as collectible wood. The atlas is not a full falling animation; motion must be implemented by the engine.

Oak/pine default frames 0–2 / 4–6, winter stump 12/13 and log 14/15. The winter trunk is shared; spring/summer/autumn use the same fallen bark art. Do not imply separate seasonal fall animations are already implemented. Both saplings are prepared art only: no invented seed IDs.

Validation: 4081 checks of source extraction, transparent borders, frame occupancy, binary alpha and round-trip pixels. Original generated source had semitransparent edge remnants; native export cleaned weak alpha and uses exact grid. Manual static preview inspected. No live game test possible until Claude wires the lifecycle.
