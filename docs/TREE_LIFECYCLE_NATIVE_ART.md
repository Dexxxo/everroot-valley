# Tree lifecycle — revised native-scale art

Status: **art candidate, not connected to the running game**. Created against main `ec7e1a293eaf6afdd1cabbec58453e1d3bc7bbd8` (0.7.0-alpha.2). The current runtime uses `partScale: 0.5` as a temporary fix for the old atlas. This revision redraws the wood pieces in the scale and palette of the existing upright oak and pine sprites, using the established pixel art, cut surfaces, shading and seasonal snow. It does not change gameplay, maps, the asset registry or saved objects.

- Candidate: `public/assets/vegetation/seasons/tree_lifecycle_native.png`.
- Same 256×256 RGBA PNG, 4×4 frames of 64×64, original row-major indices, hard/binary alpha, transparent outer border, visible bottom at y=62 exclusive in every cell. Nearest-neighbor rendering.
- Static native-scale comparison (magnified 3×): `docs/art/tree_lifecycle_native_comparison.png`. Columns: standing tree, stump, horizontal log, vertical log, wood pickup. Rows: oak and pine. This is an art comparison, not a runtime screenshot.

| Frame | Visual | Visible size, px |
|---:|---|---:|
| 0 | Oak stump | 14×11 |
| 1 | Oak horizontal log | 30×10 |
| 2 | Oak vertical log | 10×28 |
| 3 | Existing oak sapling (unchanged) | 19×21 |
| 4 | Pine stump | 12×10 |
| 5 | Pine horizontal log | 30×9 |
| 6 | Pine vertical log | 9×28 |
| 7 | Existing pine sapling (unchanged) | 17×26 |
| 8 | Wood pickup | 11×8 |
| 9 | Existing split wood (unchanged, optional) | 21×18 |
| 10 | Existing chip effect (unchanged) | 25×16 |
| 11 | Existing fallen branch (unchanged, optional) | 42×29 |
| 12 | Snowy oak stump | 14×11 |
| 13 | Snowy pine stump | 12×10 |
| 14 | Shared snowy horizontal log | 30×10 |
| 15 | Shared snowy vertical log | 10×28 |

## Runtime compatibility observations

- The candidate is deliberately separate from `tree_lifecycle.png`. Switching the asset path and changing `worldObjects.partScale` to 1 must be coordinated. If only the image changes, wood will be scaled twice.
- In `WorldObjectLifecycle.logPlacement()`, current visible-length calculations `V = 60 * k`, `VV = 53 * k` are tied to the old atlas. The new native visible lengths are 30 horizontally and 28 vertically. These placement calculations must follow the selected art rather than multiplying the old lengths by the new scale. Otherwise pieces would move away from the tree. The established log collider is 26×7 and stump collider 12×7; the painted silhouettes extend modestly beyond the physical footprint. There is no reason to enlarge collisions to the 64×64 cell.
- `WorldObjectView` anchors frames at [0.5,1] and uses a +2px vertical correction at native scale, consistent with the 2px transparent base. The old half-scale wood pickup had a separate y-offset mismatch; the new 11×8 frame has the native bottom margin.
- Preserve frame IDs, existing damage/reward logic, fall animation, pickup behavior and persistence. `fitLog()` currently repositions previously saved fallen trees on rebuild; check old saves and blocked/fallback placements with the final dimensions, without resetting progress or duplicating rewards. Verify the four directions, winter, regrown trees, overlaps and mobile input in the running game.
- Existing original atlas stays registered until the coordinated runtime integration.

## Art QA

Checked the actual 16 output frames for dimensions, nonempty alpha bounds, margins, hard alpha and y=62 exclusive. Confirmed frame indices 3, 7, 9, 10 and 11 are pixel-identical to the old atlas (all RGBA channels). Visually inspected the native-scale comparison against the live source oak/pine images. The new trunks are 30px long horizontally, 28px vertically, and the stumps are 12–14px wide. This is static art QA only; no live game or automated gameplay tests were run because runtime code was not modified.
