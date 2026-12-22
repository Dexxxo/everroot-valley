# Everroot Valley — Visual Depth / asset pack 01

Status: art SOURCE package, not runtime integration. Based on the manifest at 31c06024 (0.6.3): 254 registered, 6 missing (all P2); the number of registered assets does not measure density, quality or variety of the playable world. Preserve the actual approved Everroot art and original visual identity.

## Visual priority
1. Finish the asset contract: register the already-created seasonal crops/seeds/harvest icons when farming is integrated; use the existing hero farm-action source and align to the exact 32×48 frames before enabling clips; farmwear requires exact layers and remains pending. Use the new two-panel concept below to finish shipping and shop panels.
2. Farm/town: replace uniform large surfaces with authored clusters and negative space; create varied calm grass tiles, dirt/stone transitions, path edge variants, orchard groups, garden edges, waterfront reeds, and props near buildings. Never fill usable farm plots or choke exits. Keep strong character/ground contrast. At 16×16 base tiles, ground is less contrasty than actionable plants/objects.
3. HUD: icons support labels, not replace button accessibility. Use compact collapsible quest tracker, meaningful icons for bag, map, diary, build etc.; preserve make/buy interactions and touch controls. Keep primary action routes visible; no icons that imply unavailable systems.
4. Seasons: a coherent seasonal terrain atlas, seasonal canopy/flower combinations, weather/time-of-day visual pass, season-specific NPC portrait/clothing changes later. Don't recolor everything with a flat filter.
5. Interiors: key rooms (farmhouse, seed shop, jewelry shop, gallery, town hall) meaningful zones and props; navigation continues to use existing maps/IDs. Later flesh out animation, water, falling petals, dust, crop harvest feedback, lanterns, shop signs.

## New source art
- `docs/art/visual_world_props_source.png`: intended 4×4 16 original props. Review actual positions; source grid is not an exact atlas.
- `docs/art/visual_hud_icons_source.png`: intended 5×4 20 original GUI icons. Review actual positions; source grid is not an exact atlas.
- `docs/art/visual_panels_source.png`: two concept backgrounds (shipping report above, trade below).
- `docs/design/visual_pack_01_candidate.json`: suggested IDs/export contracts, NOT live data.

### Source export & quality gates
- Identify each actual silhouette manually before slicing; do not assume exact cell boundaries; leave transparent gutters, clean any stray alpha pixels/color fringe, don't bake dark or colored matte. Test over light parchment, deep brown, grass and path. If a source fails, mark blocked rather than hide it.
- Grid world: base tile 16×16; crop/resize pixel art carefully, no blur; inspect at 1× and 3×. Use a clean silhouette and integer anchor at center of base/contact (target (w/2,h−2) unless existing convention dictates otherwise); sort by anchor Y, not upper-left. Dimensions and IDs below are candidate suggestions; reconcile against existing manifest and duplicate IDs. 
- UI: 32×32 per exported icon, 2px transparent safe area; optionally 48×48 high-density UI variant if renderer supports it. Keep original warm colors, readable in monochrome silhouette; do not force upscale existing item sprites. Don't overwrite tool or item icons.
- Panels: final paths already in manifest, shipping report 480×360 `public/assets/ui/panel_shipping_report.png` and trade 560×380 `public/assets/ui/panel_trade.png`; the generated top panel is wider than 4:3 and bottom panel much wider than required, so recompose borders using a nine-slice or request corrected standalone art; do not squash the artwork to fit; content area empty, borders at most 40px, no embedded UI text; test on mobile. Use app-native buttons/list/scroll rather than paint text. Review header placement in trade and ensure it doesn't collide with runtime title.
- Decorative placement is authored and deterministic. Respect reserved cultivable plots, door/portal approaches, NPC schedules/pathing, quest and shop anchors. Avoid collisions by default for small scenery; solid large objects are explicit data footprints, not image bounds. No changes to saves or progression for decorative objects.
- Before activation run current project's build/test/manifest commands; new asset IDs only after dimension & alpha validation. Test 360px mobile portrait, 768px landscape, and 1920×1080 desktop; no clipped labels, icon overflow, duplicate placeholders, camera/movement regression, inaccessible doors. Compare farm/town screenshots to the approved visual concept with reduced repetitive ground, clear interaction cues and intentional grouping. 
- Do not change existing item IDs, NPC IDs, map transitions, calendar, economy or relationship logic in this art pass. If Claude is finishing another stage, merge this as separate visual integration commit when stable.

## Proposed props (row-major; source identity must be verified)
| ID suffix | Export px | footprint | Collision guidance |
|---|---|---|---|
| firewood | 48x40 | 2x1 | solid only if placed as intentional object |
| hay_bale | 32x32 | 1x1 | solid optional |
| seed_supply_crate | 48x40 | 2x1 | solid optional |
| stone_edging | 48x24 | 2x1 | walkable unless designated wall |
| produce_basket | 32x32 | 1x1 | walkable decorative |
| garden_pot | 32x40 | 1x1 | solid optional |
| rain_barrel | 32x40 | 1x1 | solid optional |
| compost_bin | 48x48 | 2x2 | solid optional |
| pond_reeds | 48x40 | 2x1 | walkable |
| fern | 32x32 | 1x1 | walkable |
| woodland_mushrooms | 32x32 | 1x1 | walkable |
| mossy_branch | 48x32 | 2x1 | walkable |
| bird_bath | 32x48 | 1x1 | solid optional |
| flower_trellis | 48x64 | 2x1 | solid optional; sort at base, top can overlap |
| market_sign | 32x48 | 1x1 | solid optional; no interaction unless assigned |
| wildflower_planter | 48x40 | 2x1 | solid optional |

## Proposed GUI icons (row-major)
| ID suffix | Activation |
|---|---|
| bag | existing bag menu |
| map | existing map |
| journal | existing diary |
| quest | existing quest tracker |
| build | existing construction |
| calendar | show only for implemented calendar |
| mail | existing letters if available |
| harvest | shipping/harvest report |
| watering | existing tool category |
| farming | farming skill when available |
| fishing | planned; hidden until implemented |
| mining | planned; hidden until implemented |
| foraging | planned; hidden until implemented |
| cooking | planned; hidden until implemented |
| crafting | planned; hidden until implemented |
| social | existing NPC journal or dialogue category |
| painting | NPC profession/quest tag |
| trade | existing shop category |
| wardrobe | planned; hidden until implemented |
| home | home/build menu if implemented |

Use existing `docs/ART_BIBLE.md`, `docs/PROTOCOL.md`, manifest and visual reference as the final authority. Source art is new original material, not an exact copy of any existing game.
