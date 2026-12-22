# Everroot Valley — world resource lifecycle, rocks and weeds

Status: native artwork + integration contract. Do not claim runtime implementation until Claude integrates and tests it. This stage extends the same lifecycle and pickup service proposed in SEASONAL_WORLD_AND_TREE_LIFECYCLE.md; no duplicate systems.

## 1. Verified current behavior
Inspected main at d96c142b5aa921c6671d5e686a30b74ccbdf952c.
- `src/scenes/WorldScene.ts`, `hitDebris()` immediately sets `removed: true`, deletes view and collider, invalidates navigation; no intermediate rock damage. It adds reward directly to inventory and displays a full-bag toast but doesn't preserve leftovers in world. Bonus quartz can also disappear if inventory cannot accept it.
- `public/data/entities.json` identifies `entity.rock_small` (breakable), `entity.rock_large` (breakable, large), `entity.weeds` (cuttable). The authored small rock is 16×16; large boulder 32×32; weeds have four 16×16 seasonal frames.
- `public/data/items.json` defines existing `item.stone`, `item.quartz`, `item.fiber`, pickaxe and scythe. No new copper/iron ore or mine gameplay in this art pass.
- Current axe/tree lifecycle is tracked separately. If Claude has begun the forestry implementation, extend its domain service and persistence instead of resurrecting `hitDebris()` or implementing a second drop inventory.

## 2. State machine and proposed balance
Maintain existing item IDs, reward amounts/probabilities, tool energy and XP baseline per accepted hit, map IDs and collider definitions.
| Existing entity | Tool | Proposed successful impacts | Base reward | Existing bonus |
|---|---|---:|---|---|
| entity.rock_small | item.tool.pickaxe | 2 | item.stone ×2 | item.quartz ×1, 25% |
| entity.rock_large | item.tool.pickaxe | 4 | item.stone ×8 | item.quartz ×2, 60% |
| entity.weeds | item.tool.scythe | 1 | item.fiber ×1 | none |

These hit counts are proposed starting balance; do not hard-code in unrelated code. Tool cost 2 and XP 3 for pickaxe, 1 and XP 1 for scythe are current content data. Respect valid impact events; a miss, wrong tool, blocked target, no energy or repeated event must not advance HP, drops or quests. No separate damage to people, animals or other objects.

### Rock
1. `intact`: full health, existing logical footprint remains solid.
2. `damaged`: first successful hit produces shake (80–120 ms), short chip FX and impact sound. Rock stays present and solid. Large rock sprite shows fine crack after first hit, deep crack after two or three hits. Small rock uses the stronger deep-crack frame after the first hit because the fine crack is subtle at 16px; the fine-crack frame may appear briefly as impact feedback.
3. `breaking`: on final impact play a short 200–350 ms collapse into rubble. Freeze subsequent damage; reserve deterministic pickup positions outside blocked cells. Do not unlock movement until the rubble transition completes.
4. `cleared`: remove solid collider once, invalidate nav once; drop existing stone item and the independently calculated bonus quartz if earned. Each pile visibly uses correct sprite; small pickup bounce/settle is visual only. No guaranteed quartz for every rock.
5. `collected`: pickup consumed only to extent actual item transfer succeeded. Bag full → pile remains; partial insert → reduced quantity. Pickup may be by proximity or explicit interaction consistent with already chosen forestry UX; not through obstacles.

Do not spawn a persistent blocking rubble entity that requires another unexplained hit after final mining. For decorative/non-breakable rocks, never activate these states. Preserve old scene appearance for them.

### Weeds
1. `standing` uses current seasonal weed sprite and logical collision. A successful scythe action plays short clipping animation/FX, sound and one fiber pickup.
2. `cut`: replace with matching season stubble frame, remove collision once. Stubble is a purely cosmetic, non-blocking state and does not generate another reward. It disappears after next day transition (or planting on this tile if allowed).
3. Optional later regrowth: only on explicitly eligible, unmanaged outdoor slots; never on cultivated, occupied, protected, quest-critical, NPC path or portal locations. Use deterministic date + slot seed on discrete day transition; no real-time spawn loop, no reappearance during reload/day. Defer natural regrowth until base interaction is stable and balance approved. Existing farm cleared counts are not reset or farm-grindable.

## 3. Architecture: extend shared forestry service
- Route resource actions to shared WorldObjectLifecycle/ResourceInteraction service; entity definition determines state and valid tool, old generic debris branch retained only for legacy objects not cut/mined through this service.
- `world` persistence should store optional HP/state, deterministic drop IDs (mapId + original entity ID + reward type), quantities, claimed status; weather/world seed bonus evaluated once per rock lifecycle. Existing save without state means intact unless already removed. No daily reroll or reset on reload.
- Entity ID remains stable across damaging and clearing; map view observes state and chooses art frame. Don't recreate map entities or mutate authored tiles to drive states. Colliders and Y-sort foot anchor are game data, not dimensions of sprites.
- Final state transition and drop creation must be atomic/idempotent. If save taken during breaking, load either completes the transition exactly once or resumes visual animation; no double stone or quartz. Old removed entities remain removed.
- Generic tool impact currently spends energy, XP and increments flags outside or in the old debris handler. Ensure exactly one accepted event is charged and counted. Do not double-charge energy or award XP from generic handler after new service completes. Increment `debris.cleared` once per entity at final clearing, not per hit/pickup. Respect previous tree contract and farm quests.
- Shared pickup entity can represent wood, stone, quartz, fiber; no extra item IDs. Keep partial transfer remaining even if one of two drops has full inventory. If world tile unsuitable, spawn in closest allowed deterministic fallback; don't destroy reward. Collision updates + state persistence must not depend on FX callback surviving scene teardown.
- No real-time expensive per-object polling, permanent HP text clutter or invisible collisions.

## 4. Art contract
Native atlas: `public/assets/vegetation/lifecycle/rock_weed_lifecycle.png` (128×128 RGBA, 4×4, 32×32 frame, nearest). Anchor [0.5,1]. Common 32×32 padded frame; small rock, weeds and resource sprites use smaller art within it, so the visible footprint does not become 32×32. Use candidate mapping at `docs/design/rock_weed_lifecycle_candidate.json`.
- Frames 0–3: small intact, cracked, deeply cracked, rubble.
- Frames 4–7: large intact, cracked, deeply cracked, rubble.
- Frames 8–11: stone pickup, quartz pickup, fiber pickup, chip FX.
- Frames 12–15: cut spring, summer, autumn, winter weeds.
Original item icons, weed idle sprites, existing stone sprites and existing logical IDs preserved; choose new damage visuals only for applicable gameplay, not every scenery item.

## 5. Acceptance checks
1. Small rock remains visible/solid after one hit; second clears after animation; large rock remains solid through first three and only fourth clears. Appropriate visual state used, no one-frame disappearance.
2. Wrong tool, wrong facing, depleted energy or repeated impact event cannot mutate state. Energy/XP exactly once per accepted interaction.
3. Verify both rock reward totals AND quartz bonus distribution with seeded deterministic cases (25% and 60% existing thresholds), no reroll after sleeping or reloading. No new inaccessible ore.
4. Save/load at each damaged state; reload during break; visit another map before animation finishes; stable state/drop IDs. No duplicate rewards or old collider.
5. Full bag and partial bag; if stone fits but quartz does not, quartz remains. Visible drop feedback and exact quantities on later collection. Test existing `item.wood` pickup compatibility.
6. Weed cutting animates, leaves appropriate seasonal stubble, one fiber pickup; walk across cut tile, till eligible tile, sleep/season change; no repeated rewards. Do not reintroduce weeds on cleared authored slots.
7. `debris.cleared` once on successful clearing, including existing farm tutorial; no event spam. Forest gameplay still passes its own tests.
8. Mobile control and desktop interaction, 4 seasons, map transition, sleeping and old saves. Run current project checks/build/manifest; provide actual gameplay screenshots or recording.
9. Don't move on to mines, copper ore, crafting, recipes or seasonal weed regrowth until these tests pass.

No runtime scene, registry, save format, logical map, original raw asset or existing item entry changed by this art commit.

## 6. Export verification
High-resolution original source: `docs/art/rock_weed_lifecycle_source.png`. Reproducible technical export: `docs/art/rock_weed_lifecycle_export.mjs` (Node and ImageMagick). Static visual preview: `docs/art/rock_weed_lifecycle_preview.png` (not an engine screenshot). Source had partially transparent edge remnants; native export uses an opacity threshold and fixed scale per rock family so damage frames do not rescale. 2074 checks passed (exact dimensions, transparent cell borders, nontrivial occupancy, binary alpha, roundtrip pixels, distinct states). 14 additional content checks confirmed existing item IDs, eligible tool tags, base yield and bonus quantities/rates from d96c142b. Visual inspection confirmed large cracks distinctly readable; small lighter crack is subtler, hence persistent damaged uses frame 2. Gameplay integration tests remain outstanding.
