# Southern woodland understory — seasonal art candidate

Scope: original small pixel-art forest decorations for the southern woodland proposed in `EVERWOOD_BIOME_AND_SOUTH_FOREST_PLAN.md`. The assets use the current Everroot Valley bush/weed/rock palette, native footprint, nearest-neighbor sampling, oblique camera and seasonal tint. They are not a new open map or active resource system. No runtime, registry, collision definitions, maps or schedules are modified.

Each file is a single 4-frame strip with spring → summer → autumn → winter, left to right, in the same style as existing `veg.bush` and `veg.weeds`. Nearest, alpha transparent, pivot [0.5,1]; visible lower edge at frame height−2 (exclusive). All paths under `public/assets/vegetation/seasons/`.

| Asset file | Proposed asset ID (not registered) | Frame | Atlas | Visible art |
|---|---|---|---|---|
| `forest_fern.png` | `veg.seasonal.forest_fern` | 32×32 | 128×32 | 19–20×15 |
| `forest_moss.png` | `veg.seasonal.forest_moss` | 32×16 | 128×16 | 24×12 |
| `forest_ledge.png` | `veg.seasonal.forest_ledge` | 48×32 | 192×32 | 36×20 |
| `forest_roots.png` | `veg.seasonal.forest_roots` | 32×16 | 128×16 | 25–26×12 |

## Natural distribution

- Fern: sparse small groups at the edges of the deciduous grove and shaded forest floor, not in front of houses or scattered evenly over the central farm.
- Flat moss: small irregular patches in the denser conifer grove, around the sides and bases of rocks, and near shaded roots. Avoid the visible tile grid and the middle of the path.
- Rocky ledge: mostly in the proposed eastern rocky woodland, clustered near the existing mineable rocks. Its long exposed bedrock silhouette is deliberately different from the round resource rocks. It is **not** mineable; only existing resource entities should enter rock lifecycle. If later registered as an obstacle, use a low footprint based on the native visible base, not the whole 48×32 cell.
- Roots: occasional ground detail close to mature trees, forest edges and understory; never use as a substitute for collectible branches or wood pickups.

Keep fern, moss and roots nonblocking decorative details, even though their art overlaps the ground. Preserve the original species groups and open paths. These should not have their own per-day random spawning or independent resource state machines. Use existing grass/forest terrain and existing choppable trees and mineable rocks. Do not show decorative bedrock in the middle of walkable paths.

Do not recolor the entire woodland with the same tint. Select the relevant pre-rendered seasonal frame while retaining each placed object's identity/position. Winter decoration remains small and visually compatible with the current white-blue seasonal snow. Do not auto-register from filenames or move existing farm elements.

## Verification

Static comparison preview: `docs/art/forest_understory_preview.png`, four rows in the order above, columns spring/summer/autumn/winter. Checked all 16 individual frames for nonempty native silhouettes, exact strip dimensions, binary opacity, transparent borders and the common 2px bottom margin. Seasonal native silhouettes were inspected visually in this preview. Live map integration and collision/playability testing are intentionally still pending.
