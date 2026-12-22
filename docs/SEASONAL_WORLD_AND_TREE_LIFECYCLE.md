# Everroot Valley — seasonal world + world interaction quality gate

Status: art assets and implementation contract; **not yet an implemented game mechanic**.
Read alongside ART_BIBLE.md, PROTOCOL.md, VISUAL_POLISH_PLAN.md and the current runtime.

## Why the art pass changed direction

Verified on main at 4b75ff632db17d6a25e618176b370987220fb2d9:
- `src/scenes/WorldScene.ts`, `hitDebris()`: immediately sets `removed: true`, destroys the view, removes the collider and invalidates navigation on the first matching tool hit.
- `public/data/entities.json`: oak and pine both have `tree,choppable`; blossom trees and bushes are NOT choppable, and should stay protected.
- `public/data/items.json`: axe yield defines wood for twigs and stumps only. Oak and pine lack entries; they can disappear with no wood returned.
- `useSelected()`: applies the generic tool energy/XP on the impact event, even if no matching target; do not duplicate energy/XP when routing tree actions.

This is a functional bug, not just a drawing problem. Do not expand the decorative tree placement until the functional lifecycle passes the acceptance checks.

## Exact native art ready for integration

### Ground
Four original alternative seasonal atlases: `public/assets/tiles/seasons/farm_{spring,summer,autumn,winter}.png` (256×128, RGBA, 16×16 tiles, 16 columns, 8 rows). They preserve all current tile indices (0–127); 52 positions per atlas have seasonal materials/overlays, 76 unchanged. 32–63 keep the EXACT alpha geometry of the stone/dirt road masks in the approved base atlas. 24–25 and separate `tiles.soil` remain the same so tilled/wet soil doesn't visually diverge from the existing farm action system. Existing water, water animation, bridges, cliffs, fences, lily pads and unused slots remain unchanged — seasonal water, ice shore art and snow-covered fences are a future dedicated pass, not implied by this pack.

Original base at development: blob 58804fe1c99d585a6924e899e73d60daceceb4e3. Native tile export/source/checks in `docs/art/seasonal_terrain_source.mjs`; preview is a **static atlas composition**, not a screenshot. 
Renderer should select visual texture per season, retaining a single canonical logical tile index/surface/collision map; no four separate game maps. Apply season on map entry, calendar season transition and load; cache textures; don't allocate on every frame; only swap outdoor terrain on maps using the matching tileset. Interior unchanged. Preserve Tiled firstgid and 0-based lookup. Rebuild relevant visual layers only, not collision/state. Validate transparent overlays remain above opaque base ground.

### Standing vegetation alternatives
Four atlas files in `public/assets/vegetation/seasons/`:
| Candidate asset | Image | Frame | Frame sequence |
|---|---|---|---|
| veg.seasonal.oak_broad | 256×64 | 64×64 | spring, summer, autumn, winter |
| veg.seasonal.orchard_apple | 224×64 | 56×64 | spring, summer, autumn, winter |
| veg.seasonal.spruce_full | 192×64 | 48×64 | spring, summer, autumn, winter |
| veg.seasonal.berry_shrub | 192×32 | 48×32 | spring, summer, autumn, winter |

Existing oak/pine/blossom/bush seasonal frames are preserved. These are additional shapes; use anchor [0.5,1] (2 px breathing room below art), nearest, Y-sort at base, collider data independent from canopy. Orchard and shrub fruit motifs do NOT grant harvest mechanics by themselves. No new harvest item IDs/quest rewards until that feature is actually implemented. Use decorative variants on city maps only if marked non-interactive; don't create invisible interaction prompts.

## PRIORITY: functional forestry before further decoration

### State machine
For existing choppable oak/pine only, start with standing tree, use a configurable health counter. Visual state and actual resource are separate:
1. `standing` / `damaged`: each successful axe impact affects exactly one tree once. Suggested initial balance oak 5 impacts, pine 4, energy existing 2 per impact; animate a short trunk/canopy shake and chips, with the world state staying present. Optional understated progress visible on recent impact; no permanent bars everywhere.
2. `falling`: at hp=0 start one non-interactive animation, about 600–800 ms. Use an existing standing sprite from its current seasonal frame pivoting at trunk base; east/west tip and north/south foreshortening can share the renderer and then transition to correctly oriented fallen art. This is a stylized game effect, not physics simulation. Stop repeated impacts while animation is active. Reserve a safe available footprint in world data; if none free, use a short collapse visual and compact log at the base. No overlap with character/NPC paths, doors or quest/portal anchors. Don't knock down or hurt NPCs/players.
3. `felled`: stump remains at original base + separate fallen trunk at deterministic adjacent footprint. Trunk and stump have unique stable child IDs derived from original tree ID. Trunk and stump remain visible if player leaves the map or saves. Colliders: compact at stump/trunk occupancy not whole canopy; recompute only at state transition; invalidate nav once per transition. Preserve original tree ID as persistent root state.
4. `log_chopped`: player uses axe on fallen trunk (suggest 2 hits). Spawn a wood pickup in world once, then remove trunk. Suggested wood: oak 10 / pine 8. Do not spawn inventory reward before this state. Retain a pickup if inventory has no space; partial pickup leaves remainder. Use existing `item.wood` (and existing pickup system if available), no paid or unavailable features.
5. `stump_removed`: separately axe the remaining stump (suggest 3 hits, wood 3 oak / 2 pine); spawn remaining pickup once. Existing authored standalone stumps and twig rewards remain compatible. Avoid double awarding for newly created stumps vs generic `item.tool.axe.use.yield`.
6. Replant/regrow later through farm/tree planting with actual data-backed item, growth stages and clearance. For this stage don't make cleared mature trees instantly respawn. Protect all non-choppable scenic trees. Log/sapling art only registered and displayed once backed by gameplay.

Tables and numbers are proposed balance, not hard-coded promises; tune after actual play. Maintain full compatibility with the previous farm clearing quest: increment `debris.cleared` once per logical tree after the trunk is processed (or preserve current quest author intent explicitly); never count tree, trunk and stump three times. Existing twig/stone/stump objectives remain valid.

### Architecture and persistence
- Extract a testable `WorldObjectLifecycle`/similar domain service. Route appropriate axe impact to it before generic `hitDebris`; legacy debris keeps existing handler until each lifecycle gets its own pass. Do not rewrite FarmActionController, town/NPC schedules or engine.
- Keep state in world/save schema with optional fields and backward-compatible defaults. Define `hp`, `state`, `seasonAtFall` only if needed, `fallDirection`, deterministic child IDs, pickup quantity/reward flags. Save data authoritative; views derived. On loading a pending `falling`, finalize exactly once to stump/log without duplication. Clearing and reloads must not regenerate drops.
- One hit/fall/loot event exactly once, no duplicate XP/rewards from generic tool handler. Check energy/target on successful impact; avoid charging tree action when no valid target; do not modify unrelated tool economics unintentionally. Skill XP remains actual successful actions.
- No automatic item loss when inventory full, no fake UI-only counter. Avoid hidden colliders, per-frame nav rebuild, duplicated map entities or object-ID churn.
- Place art based on explicit type and season; never mark decorative tree as choppable merely due to its sprite. Add feedback sound/small chip FX only at impact; use existing SFX where appropriate.

### Acceptance tests (Claude implements)
1. First 4 oak hits do NOT remove the tree; state and HP saved after each. Last hit starts animation, only one log and stump after animation.
2. Same for pine with configurable health. Protected blossom/city prop unaffected.
3. Axe impact twice in same clip, rapid inputs or map transition cannot double-consume energy/XP/reward. Invalid target does not modify tree.
4. Save and reload damaged tree, during fall, felled log/stump, after rewards, with full inventory. No duplicate wood, no phantom collider; old save defaults work.
5. Test all 4 directions; good free footprint/fallback near edges, fences, farm plots, NPC routes; after cut pathfinder works, no blocked portal.
6. Player chops the log, sees wood drop, collects item; stump is independent. Full bag retains remainder. Wood amount guaranteed and consistent with species.
7. Existing farm tutorial counters and generic rock/twig behavior still work. 
8. Test desktop keyboard/mouse and touch, all four seasons, map travel, sleeping, day advance. Run validate/typecheck/test/build and manifest. Capture actual gameplay footage/screenshots showing standing → hit → falling → fallen log+stump → wood drop → cleared.
9. For future rock/weed/forage/harvest assets use this same rule: first specify the interactive states (idle, working, feedback, transformed, reward), then draw the exact required sprites and write the behavior tests. Do not add only pretty static decorations and claim the feature is complete.

No runtime code, saves, live manifest, logical map/GIDs or existing assets were changed by this art commit.
