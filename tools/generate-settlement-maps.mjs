#!/usr/bin/env node
/**
 * Этап 03: стартовая часть Эвервуда (map.settlement) и интерьер семенной лавки (map.shop).
 * Этап 04.3: интерьер лавки-студии Арденов (map.arden_house) — мастерская Фариса и студия Селин.
 * Как и остальные карты, генерируется один раз и дальше правится в Tiled.
 *
 *   npm run map:settlement
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeUnderstory, PLANS } from './place-understory.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tsj = (f) => JSON.parse(readFileSync(resolve(root, 'public/data/tilesets', f), 'utf8'));
const FT = Object.fromEntries(tsj('farm_tileset.tsj').tiles.map((t) => [t.type, t.id]));
const IT = Object.fromEntries(tsj('interior_tileset.tsj').tiles.map((t) => [t.type, t.id]));
const TS = 16;

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const prop = (k, v) => ({ name: k, type: typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? 'float' : 'string', value: v });

function makeMap({ id, name, W, H, tileset, props = [], layers }) {
  return {
    type: 'map', version: '1.10', tiledversion: '1.10.2', orientation: 'orthogonal', renderorder: 'right-down',
    width: W, height: H, tilewidth: TS, tileheight: TS, infinite: false, nextlayerid: layers.length + 1, nextobjectid: 1000,
    properties: [prop('id', id), prop('name', name), prop('generatedBy', 'tools/generate-settlement-maps.mjs'), ...props],
    tilesets: [{ firstgid: 1, source: `../tilesets/${tileset}` }],
    layers: layers.map((l, i) => ({ ...l, id: i + 1 })),
  };
}
const tileLayer = (name, data, W, H) => ({ name, type: 'tilelayer', x: 0, y: 0, width: W, height: H, opacity: 1, visible: true, data: data.map((t) => (t < 0 ? 0 : t + 1)) });
const group = (name, objects) => ({ name, type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true, objects });

// ---------------- Эвервуд (07.0: квартал 64×44) ----------------
// Раскладка по мастер-плану EVERWOOD_TOWN_AND_STORY_PLAN.md: западный вход с фермы, главная
// улица (ряды 20–23), четыре северных двора (Томас, лавка, Ардены, ратуша), площадь с фонтаном,
// два пустующих двора на юге, набережная с закрытым мостом, закрытые восточная дорога и
// северная лесная тропа. Все прежние ID объектов и зон сохранены; точки жителей и праздников
// перенесены таблицей (docs/EVERWOOD_070_MIGRATION.md).
{
  const W = 64;
  const H = 44;
  const ground = new Array(W * H).fill(FT.grass_a);
  const detail = new Array(W * H).fill(-1);
  const paths = new Array(W * H).fill(-1);
  const set = (a, x, y, t) => x >= 0 && y >= 0 && x < W && y < H && (a[y * W + x] = t);
  const get = (a, x, y) => a[y * W + x];
  const hash2 = (x, y, salt) => {
    let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const noise2 = (x, y, cell, salt) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    const fx = (x - gx * cell) / cell, fy = (y - gy * cell) / cell;
    const sm = (t) => t * t * (3 - 2 * t);
    const a = hash2(gx, gy, salt), b = hash2(gx + 1, gy, salt), c = hash2(gx, gy + 1, salt), d = hash2(gx + 1, gy + 1, salt);
    const top = a + (b - a) * sm(fx), bot = c + (d - c) * sm(fx);
    return top + (bot - top) * sm(fy);
  };
  // Трава пятнами.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const n = noise2(x, y, 6, 5) * 0.85 + (hash2(x, y, 9) - 0.5) * 0.15;
      set(ground, x, y, n < 0.5 ? FT.grass_a : n < 0.68 ? FT.grass_b : FT.grass_c);
    }
  // Река на юге: песок, мелководье, глубина. Камыши и кувшинки — накладкой поверх воды.
  const RIVER = 40;
  for (let x = 0; x < W; x++) {
    set(ground, x, RIVER, FT.shore_sand);
    set(ground, x, RIVER + 1, FT.water_shallow);
    for (let y = RIVER + 2; y < H; y++) set(ground, x, y, FT.water_deep);
  }
  // Лес по краям: север, запад, восток (проходы: запад — ферма, восток — дорога, север — тропа).
  const NPATH = [30, 31];
  for (let y = 0; y < RIVER; y++)
    for (let x = 0; x < W; x++) {
      const north = y < 3 && !NPATH.includes(x);
      const west = x < 2 && (y < 19 || y > 24);
      const east = x >= W - 2 && (y < 19 || y > 24);
      if (north || west || east) set(detail, x, y, (y === 2 && north) || (x === 1 && west) || (x === W - 2 && east) ? FT.forest_edge : FT.forest_dense);
    }
  // Главная улица: камень по всей длине, грунтовая дорога за городом (запад — к ферме, восток — закрыта).
  const pathCells = new Set();
  const stone = (x, y) => pathCells.add(`${x},${y}`);
  for (let x = 0; x < W; x++)
    for (let y = 20; y <= 23; y++) {
      if (x < 3 || x >= W - 3) set(ground, x, y, FT.dirt_road);
      else stone(x, y);
    }
  // Площадь 21×13 с круглым газоном вокруг фонтана (не пустое каменное поле): цветы по
  // кругу, дорожки к фонтану с четырёх сторон.
  const ring = new Set();
  for (let y = 24; y <= 36; y++)
    for (let x = 22; x <= 42; x++) {
      const dx = (x - 32.5) / 6.2, dy = (y - 30.5) / 4.2;
      const inRing = dx * dx + dy * dy <= 1 && !(x === 32 || x === 33) && !(y === 30 || y === 31);
      if (inRing) ring.add(`${x},${y}`);
      else stone(x, y);
    }
  // Дорожки к дверям северных домов (крыльцо).
  const porch = (cx, w = 2) => {
    for (let y = 18; y <= 19; y++) for (let x = cx; x < cx + w; x++) stone(x, y);
  };
  porch(8); // Томас (дверь x=144)
  porch(24); // лавка (дверь x=395)
  porch(36); // Ардены (дверь x=589)
  porch(53); // ратуша (дверь x=864)
  // Северная лесная тропа (закрыта калиткой у опушки).
  for (let y = 3; y <= 19; y++) for (const x of NPATH) set(ground, x, y, FT.dirt_road);
  for (let y = 0; y < 3; y++) for (const x of NPATH) set(ground, x, y, FT.dirt_road);
  // Двор A: от улицы вдоль западной стены дома к крыльцу.
  for (let y = 24; y <= 34; y++) for (const x of [6, 7]) stone(x, y);
  for (let x = 6; x <= 12; x++) for (const y of [34, 35]) stone(x, y);
  // Двор B: от улицы вдоль восточной стены к крыльцу.
  for (let y = 24; y <= 34; y++) for (const x of [57, 58]) stone(x, y);
  for (let x = 52; x <= 58; x++) for (const y of [34, 35]) stone(x, y);
  // К мосту: от площади до берега; мост — по воде до края карты.
  for (let y = 37; y <= RIVER; y++) for (const x of [32, 33]) stone(x, y);
  for (let y = RIVER + 1; y < H; y++) for (const x of [32, 33]) set(ground, x, y, FT.wooden_bridge);
  // Каменные дорожки — автотайлы поверх травы (маска N=1, E=2, S=4, W=8).
  for (const key of pathCells) {
    const [x, y] = key.split(',').map(Number);
    const m = (pathCells.has(`${x},${y - 1}`) ? 1 : 0) | (pathCells.has(`${x + 1},${y}`) ? 2 : 0) | (pathCells.has(`${x},${y + 1}`) ? 4 : 0) | (pathCells.has(`${x - 1},${y}`) ? 8 : 0);
    set(paths, x, y, FT[`stone_path_edge_${m}`]);
  }
  // Восточная дорога закрыта: поперёк — забор из сезонного тайлсета (видимая граница = коллизия).
  for (let y = 19; y <= 24; y++) set(detail, W - 3, y, y === 19 || y === 24 ? FT.fence_post : FT.fence_v);
  // Камыши и кувшинки у берега, галька на песке.
  for (let x = 1; x < W - 1; x++) {
    if ([31, 32, 33, 34].includes(x)) continue;
    const r = hash2(x, RIVER, 77);
    if (r < 0.22) set(detail, x, RIVER + 1, FT.reeds);
    else if (r < 0.32) set(detail, x, RIVER + 2, FT.lily_pads);
    if (hash2(x, RIVER, 78) < 0.18) set(detail, x, RIVER, FT.pebbles);
  }
  // Газон площади: клевер и цветы гуще, чем на лугу, но не сплошь.
  for (const key of ring) {
    const [x, y] = key.split(',').map(Number);
    const r = hash2(x, y, 55);
    if (r < 0.75) set(detail, x, y, [FT.flowers_pink, FT.flowers_white, FT.flowers_yellow, FT.clover, FT.flowers_blue][Math.floor(hash2(x, y, 56) * 5)]);
  }
  // Цветы — только на свободной траве, прозрачные тайлы поверх непрозрачного грунта.
  const busy = (x, y) => pathCells.has(`${x},${y}`) || get(detail, x, y) >= 0 || ![FT.grass_a, FT.grass_b, FT.grass_c].includes(get(ground, x, y));
  for (let y = 3; y < RIVER; y++)
    for (let x = 2; x < W - 2; x++) {
      if (busy(x, y) || (y >= 18 && y <= 24)) continue;
      const r = hash2(x, y, 31);
      if (r < 0.045) set(detail, x, y, [FT.flowers_yellow, FT.flowers_white, FT.flowers_pink, FT.flowers_blue, FT.clover][Math.floor(hash2(x, y, 32) * 5)]);
    }

  let oid = 1;
  const point = (name, entity, x, y) => ({ id: oid++, name, type: entity, x, y, width: 0, height: 0, point: true, rotation: 0, visible: true, properties: [prop('entity', entity)] });
  const zone = (name, type, x, y, w, h, props = {}) => ({ id: oid++, name, type, x, y, width: w, height: h, rotation: 0, visible: true, properties: Object.entries(props).map(([k, v]) => prop(k, v)) });

  const STREET_N = 296; // нижний край северных домов (крыльцо над улицей)
  const objects = [
    // Северный ряд — прежние ID.
    point('settlement:house_thomas', 'entity.house_thomas', 144, STREET_N),
    point('settlement:shop', 'entity.shop_seeds', 384, STREET_N),
    point('settlement:jeweler', 'entity.jeweler_workshop', 624, STREET_N),
    point('settlement:townhall', 'entity.townhall', 864, STREET_N),
    // Южные пустующие дома.
    point('settlement:house_a', 'entity.house_village_a', 176, 528),
    point('settlement:house_b', 'entity.house_village_b', 848, 528),
    // Вход с фермы.
    point('settlement:sign_farm', 'entity.signpost_farm', 56, 312),
    point('settlement:wayfinder', 'entity.town_wayfinder', 344, 400),
    // Площадь.
    point('settlement:fountain', 'entity.garden_fountain', 520, 508),
    point('settlement:easel', 'entity.easel', 424, 452),
    point('settlement:bench_a', 'entity.garden_bench', 440, 548),
    point('settlement:plaza_bed_w', 'entity.garden_flowerbed', 456, 462),
    point('settlement:plaza_bed_e', 'entity.garden_flowerbed', 584, 462),
    point('settlement:bench_b', 'entity.garden_bench', 600, 548),
    point('settlement:lantern_w', 'entity.garden_lantern', 340, 598),
    point('settlement:lantern_e', 'entity.garden_lantern', 700, 598),
    point('settlement:lantern_n', 'entity.garden_lantern', 264, 318),
    point('settlement:lantern_ne', 'entity.garden_lantern', 760, 318),
    point('settlement:notice_board', 'entity.town_notice_board', 712, 404),
    point('settlement:planter_a', 'entity.town_stone_planter', 336, 436),
    point('settlement:planter_b', 'entity.town_stone_planter', 704, 436),
    // Дворы: Томас — рассада и ящики; Ардены — столик Селин; ратуша — клумба.
    point('settlement:thomas_bench', 'entity.yard_thomas_potting_bench', 232, 300),
    point('settlement:seed_crates', 'entity.town_seed_crates', 296, 304),
    point('settlement:selin_table', 'entity.yard_selin_artist_table', 728, 304),
    point('settlement:civic_bed', 'entity.yard_civic_flowerbed', 944, 300),
    point('settlement:arch', 'entity.town_stone_arch', 288, 470),
    point('settlement:hedge_a1', 'entity.town_hedge_border', 248, 420),
    point('settlement:hedge_a2', 'entity.town_hedge_border', 296, 420),
    point('settlement:hedge_b1', 'entity.town_hedge_border', 760, 432),
    point('settlement:fence_a', 'entity.yard_fence_panel', 248, 560),
    point('settlement:fence_b', 'entity.yard_fence_panel', 776, 560),
    point('settlement:flowerbed_a', 'entity.garden_flowerbed', 256, 610),
    point('settlement:flowerbed_b', 'entity.garden_flowerbed', 768, 610),
    // Закрытые пути: видимые преграды с осмотром.
    point('settlement:route_north', 'entity.route_gate_forest', 496, 56),
    point('settlement:route_south', 'entity.route_barrier_road', 528, 664),
    point('settlement:route_east_sign', 'entity.route_sign_east', 936, 316),
    point('settlement:route_south_sign', 'entity.route_sign_south', 568, 648),
    point('settlement:river_bench', 'entity.garden_bench', 440, 636),
  ];
  // Деревья группами: цветущие и яблони — во дворах, дубы — у ратуши и площади, хвоя — к лесной тропе.
  const trees = [
    ['settlement:tree_0', 'entity.tree_pine', 440, 140], ['settlement:tree_1', 'entity.tree_oak', 984, 120], ['settlement:tree_2', 'entity.tree_blossom', 56, 200],
    ['settlement:tree_3', 'entity.tree_pine', 568, 120], ['settlement:tree_4', 'entity.tree_oak', 760, 236], ['settlement:tree_5', 'entity.tree_blossom', 96, 452],
    ['settlement:tree_6', 'entity.tree_pine', 424, 76], ['settlement:tree_7', 'entity.tree_oak', 312, 632], ['settlement:tree_8', 'entity.tree_blossom', 280, 520],
    ['settlement:tree_9', 'entity.tree_pine', 584, 72], ['settlement:tree_10', 'entity.tree_oak', 728, 632],
  ];
  for (const [id, ent, x, y] of trees) objects.push(point(id, ent, x, y));
  [['settlement:bush_0', 200, 120], ['settlement:bush_1', 664, 156], ['settlement:bush_2', 888, 600], ['settlement:bush_3', 120, 600]].forEach(([id, x, y]) => objects.push(point(id, 'entity.bush', x, y)));
  [
    ['settlement:decor_oak_broad', 'entity.tree_oak_broad', 960, 220],
    ['settlement:decor_apple', 'entity.tree_apple', 72, 560],
    ['settlement:decor_spruce', 'entity.tree_spruce', 536, 60],
    ['settlement:decor_berry_a', 'entity.berry_shrub', 232, 200],
    ['settlement:decor_berry_b', 'entity.berry_shrub', 928, 520],
  ].forEach(([id, ent, x, y]) => objects.push(point(id, ent, x, y)));

  const zones = [
    zone('spawn.from_farm', 'spawn', 3 * TS, 21 * TS + 4, 16, 16, { facing: 'right' }),
    zone('spawn.shop_door', 'spawn', 387, STREET_N + 6, 16, 12, { facing: 'down' }),
    zone('spawn.arden_door', 'spawn', 581, STREET_N + 6, 16, 12, { facing: 'down' }),
    zone('exit.farm', 'exit', 0, 20 * TS, TS, 4 * TS, { target: 'map.farm', spawn: 'spawn.from_settlement', facing: 'left' }),
  ];
  const map = makeMap({
    id: 'map.settlement', name: 'Эвервуд', W, H, tileset: 'farm_tileset.tsj',
    layers: [tileLayer('Ground', ground, W, H), tileLayer('Paths', paths, W, H), tileLayer('Decorations', detail, W, H), tileLayer('Overlays', new Array(W * H).fill(-1), W, H), group('Entities', objects), group('Zones', zones), group('Lighting', [])],
  });
  map.nextobjectid = oid;
  placeUnderstory(map, PLANS['settlement.tmj']);
  // 0.7.11: город строит tools/maps/build_town_plan.py (генплан 96×72). Этот блок больше не пишет settlement.tmj.
  void map;
  console.log('settlement.tmj: пропущен — см. tools/maps/build_town_plan.py');
}

// ---------------- Семенная лавка ----------------
{
  const W = 14;
  const H = 10;
  const DOOR = [6, 7];
  const blank = () => new Array(W * H).fill(-1);
  const ground = blank();
  const walls = blank();
  const windows = blank();
  const doors = blank();
  const set = (a, x, y, t) => (a[y * W + x] = t);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (x === 0 || x === W - 1) set(walls, x, y, IT.wall_side);
      else if (y === 0) set(walls, x, y, IT.wall_top);
      else if (y >= 1 && y <= 3) set(walls, x, y, IT.wall_face);
      else if (y === H - 1) {
        if (DOOR.includes(x)) {
          set(doors, x, y, IT.door_mat);
          set(ground, x, y, IT.threshold);
        } else set(walls, x, y, IT.wall_top);
      } else set(ground, x, y, IT.floor_base);
    }
  for (const x of [3, 10]) set(windows, x, 2, IT.window);
  let oid = 1;
  const o = (name, type, x, y, w, h, props = {}) => ({ id: oid++, name, type, x, y, width: w, height: h, rotation: 0, visible: true, ...(w === 0 ? { point: true } : {}), properties: Object.entries(props).map(([k, v]) => prop(k, v)) });
  const map = makeMap({
    id: 'map.shop', name: 'Семенная лавка', W, H, tileset: 'interior_tileset.tsj',
    props: [prop('indoor', true)],
    layers: [
      tileLayer('Ground', ground, W, H),
      tileLayer('Walls', walls, W, H),
      tileLayer('Windows', windows, W, H),
      tileLayer('Doors', doors, W, H),
      group('Entities', [
        { ...o('shop:counter', 'entity.shop_counter', 7 * TS, 6 * TS, 0, 0), properties: [prop('entity', 'entity.shop_counter')] },
        { ...o('shop:shelf_l', 'entity.shop_shelf', 2 * TS + 8, 5 * TS, 0, 0), properties: [prop('entity', 'entity.shop_shelf')] },
        { ...o('shop:shelf_r', 'entity.shop_shelf', 11 * TS + 8, 5 * TS, 0, 0), properties: [prop('entity', 'entity.shop_shelf')] },
      ]),
      group('Zones', [
        o('spawn.entry', 'spawn', 7 * TS - 8, 8 * TS, 16, 8, { facing: 'up' }),
        o('exit.settlement', 'exit', DOOR[0] * TS, (H - 1) * TS + 6, 2 * TS, 10, { target: 'map.settlement', spawn: 'spawn.shop_door', facing: 'down' }),
        o('room.main', 'room', 1 * TS, 4 * TS, 12 * TS, 5 * TS, { floor: 'floor.wood_oak', wallpaper: 'wall.wood_panel', wallTop: 1, wallBottom: 4 }),
      ]),
      group('Lighting', [
        o('shop:window_l', 'light', 3 * TS + 8, 4 * TS + 4, 0, 0, { asset: 'light.window_glow', radius: 36, when: 'day', color: '#fff2d0' }),
        o('shop:window_r', 'light', 10 * TS + 8, 4 * TS + 4, 0, 0, { asset: 'light.window_glow', radius: 36, when: 'day', color: '#fff2d0' }),
      ]),
    ],
  });
  map.nextobjectid = oid;
  writeFileSync(resolve(root, 'public/data/maps/shop.tmj'), JSON.stringify(map));
  console.log(`shop.tmj: ${W}×${H}`);
}

// ---------------- Лавка и студия Арденов (этап 04.3) ----------------
{
  const W = 16;
  const H = 11;
  const DOOR = [7, 8];
  const blank = () => new Array(W * H).fill(-1);
  const ground = blank();
  const walls = blank();
  const windows = blank();
  const doors = blank();
  const set = (a, x, y, t) => (a[y * W + x] = t);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (x === 0 || x === W - 1) set(walls, x, y, IT.wall_side);
      else if (y === 0) set(walls, x, y, IT.wall_top);
      else if (y >= 1 && y <= 3) set(walls, x, y, IT.wall_face);
      else if (y === H - 1) {
        if (DOOR.includes(x)) {
          set(doors, x, y, IT.door_mat);
          set(ground, x, y, IT.threshold);
        } else set(walls, x, y, IT.wall_top);
      } else set(ground, x, y, IT.floor_base);
    }
  for (const x of [3, 11]) set(windows, x, 2, IT.window);
  let oid = 1;
  const o = (name, type, x, y, w, h, props = {}) => ({ id: oid++, name, type, x, y, width: w, height: h, rotation: 0, visible: true, ...(w === 0 ? { point: true } : {}), properties: Object.entries(props).map(([k, v]) => prop(k, v)) });
  const ent = (name, entity, x, y) => ({ ...o(name, entity, x, y, 0, 0), properties: [prop('entity', entity)] });
  const map = makeMap({
    id: 'map.arden_house', name: 'Лавка и студия Арденов', W, H, tileset: 'interior_tileset.tsj',
    props: [prop('indoor', true)],
    layers: [
      tileLayer('Ground', ground, W, H),
      tileLayer('Walls', walls, W, H),
      tileLayer('Windows', windows, W, H),
      tileLayer('Doors', doors, W, H),
      group('Entities', [
        // Мастерская Фариса (слева): верстак у стены, витрина для покупателей у входа.
        ent('arden:workbench', 'entity.arden_workbench', 4 * TS, 6 * TS),
        ent('arden:display', 'entity.arden_display', 3 * TS + 8, 8 * TS + 8),
        // Студия Селин (справа): мольберт у окна, шкаф с красками у стены.
        ent('arden:easel', 'entity.arden_artist_easel', 11 * TS + 8, 7 * TS),
        ent('arden:pigments', 'entity.arden_pigment_shelf', 13 * TS + 12, 5 * TS),
        // Дверь на лестницу в жилые комнаты.
        ent('arden:inner_door', 'entity.arden_inner_door', 8 * TS + 8, 4 * TS),
      ]),
      group('Zones', [
        o('spawn.entry', 'spawn', 7 * TS + 4, 9 * TS, 16, 8, { facing: 'up' }),
        o('exit.settlement', 'exit', DOOR[0] * TS, (H - 1) * TS + 6, 2 * TS, 10, { target: 'map.settlement', spawn: 'spawn.arden_door', facing: 'down' }),
        o('room.main', 'room', 1 * TS, 4 * TS, 14 * TS, 6 * TS, { floor: 'floor.wood_oak', wallpaper: 'wall.wood_panel', wallTop: 1, wallBottom: 4 }),
      ]),
      group('Lighting', [
        o('arden:window_l', 'light', 3 * TS + 8, 4 * TS + 4, 0, 0, { asset: 'light.window_glow', radius: 36, when: 'day', color: '#fff2d0' }),
        o('arden:window_r', 'light', 12 * TS + 8, 4 * TS + 4, 0, 0, { asset: 'light.window_glow', radius: 44, when: 'day', color: '#fff2d0' }),
      ]),
    ],
  });
  map.nextobjectid = oid;
  writeFileSync(resolve(root, 'public/data/maps/arden_house.tmj'), JSON.stringify(map));
  console.log(`arden_house.tmj: ${W}×${H}`);
}
