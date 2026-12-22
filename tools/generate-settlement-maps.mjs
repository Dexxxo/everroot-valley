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

// ---------------- Эвервуд ----------------
{
  const W = 48;
  const H = 30;
  const rnd = mulberry32(20261222);
  const ground = new Array(W * H).fill(FT.grass_a);
  const detail = new Array(W * H).fill(-1);
  const set = (a, x, y, t) => x >= 0 && y >= 0 && x < W && y < H && (a[y * W + x] = t);
  const get = (a, x, y) => a[y * W + x];
  // Этап 05.2: трава пятнами (плавный шум) — rnd() расходуется как раньше, объекты на местах.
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
  for (let i = 0; i < W * H; i++) {
    const r = rnd();
    const x = i % W, y = Math.floor(i / W);
    const n = noise2(x, y, 6, 5) * 0.8 + (r - 0.5) * 0.15;
    ground[i] = n < 0.5 ? FT.grass_a : n < 0.68 ? FT.grass_b : FT.grass_c;
  }
  // Лес по краям (проходы: запад к ферме).
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const edge = y < 3 || y >= H - 2 || x >= W - 2 || (x < 2 && (y < 19 || y > 24));
      if (edge) set(detail, x, y, y === 3 || y === H - 3 || x === W - 3 || x === 2 ? FT.forest_edge : FT.forest_dense);
    }
  // Дорога от фермы.
  for (let x = 0; x < 16; x++) for (const y of [21, 22]) set(ground, x, y, FT.dirt_road);
  for (let x = 0; x < 16; x++) for (const y of [20, 23]) set(ground, x, y, FT.path_edge_grass);
  // Площадь из камня.
  for (let y = 16; y <= 24; y++) for (let x = 16; x <= 38; x++) set(ground, x, y, hash2(x, y, 41) < 0.62 ? FT.stone_path_a : FT.stone_path_b);
  // Дорожки к домам.
  for (let y = 13; y <= 16; y++) for (const x of [9, 10]) set(ground, x, y, FT.stone_path_a);
  for (let x = 10; x <= 16; x++) for (const y of [16]) set(ground, x, y, FT.stone_path_b);
  for (let y = 24; y <= 27; y++) for (const x of [25, 26]) set(ground, x, y, FT.stone_path_a);
  // Цветы и клевер.
  for (let i = 0; i < 70; i++) {
    const x = 3 + Math.floor(rnd() * (W - 6));
    const y = 4 + Math.floor(rnd() * (H - 7));
    if (get(detail, x, y) >= 0 || ![FT.grass_a, FT.grass_b, FT.grass_c].includes(get(ground, x, y))) continue;
    // Прозрачные цветы — в слой декораций поверх травы (раньше заменяли траву: чёрные квадраты).
    set(detail, x, y, [FT.flowers_yellow, FT.flowers_white, FT.flowers_pink, FT.flowers_blue, FT.clover][Math.floor(rnd() * 5)]);
  }

  let oid = 1;
  const point = (name, entity, x, y) => ({ id: oid++, name, type: entity, x, y, width: 0, height: 0, point: true, rotation: 0, visible: true, properties: [prop('entity', entity)] });
  const zone = (name, type, x, y, w, h, props = {}) => ({ id: oid++, name, type, x, y, width: w, height: h, rotation: 0, visible: true, properties: Object.entries(props).map(([k, v]) => prop(k, v)) });

  const objects = [
    point('settlement:shop', 'entity.shop_seeds', 22 * TS, 16 * TS),
    point('settlement:house_thomas', 'entity.house_thomas', 34 * TS, 15 * TS),
    point('settlement:house_a', 'entity.house_village_a', 10 * TS, 13 * TS),
    point('settlement:house_b', 'entity.house_village_b', 26 * TS, 28 * TS - 8),
    point('settlement:sign_farm', 'entity.signpost_farm', 4 * TS, 19 * TS + 8),
    // Этап 04.2: мастерская Фариса и мольберт Селин.
    point('settlement:jeweler', 'entity.jeweler_workshop', 42 * TS, 16 * TS),
    point('settlement:easel', 'entity.easel', 18 * TS + 8, 19 * TS + 12),
    // Этап 05: садовый комплект ChatGPT на площади (фонтан, скамейки у мест обеда, фонари).
    point('settlement:fountain', 'entity.garden_fountain', 20 * TS, 25 * TS),
    point('settlement:bench_a', 'entity.garden_bench', 25 * TS, 21 * TS + 12),
    point('settlement:lantern_w', 'entity.garden_lantern', 17 * TS, 18 * TS + 8),
    point('settlement:lantern_e', 'entity.garden_lantern', 35 * TS, 18 * TS + 12),
  ];
  const trees = [[6, 6], [14, 5], [19, 6], [41, 6], [47, 9], [43, 19], [6, 27], [12, 26], [38, 27], [44, 25], [30, 5]];
  trees.forEach(([x, y], i) => objects.push(point(`settlement:tree_${i}`, i % 3 === 0 ? 'entity.tree_pine' : i % 3 === 1 ? 'entity.tree_oak' : 'entity.tree_blossom', x * TS + 8, y * TS + 12)));
  [[18, 12], [29, 12], [39, 22], [14, 25]].forEach(([x, y], i) => objects.push(point(`settlement:bush_${i}`, 'entity.bush', x * TS + 8, y * TS + 12)));
  // Живое окружение: декоративные сезонные деревья и кусты (не рубятся, без сбора).
  [
    ['settlement:decor_oak_broad', 'entity.tree_oak_broad', 24, 4],
    ['settlement:decor_apple', 'entity.tree_apple', 10, 5],
    ['settlement:decor_spruce', 'entity.tree_spruce', 36, 5],
    ['settlement:decor_berry_a', 'entity.berry_shrub', 34, 8],
    ['settlement:decor_berry_b', 'entity.berry_shrub', 13, 9],
  ].forEach(([id, ent, x, y]) => objects.push(point(id, ent, x * TS + 8, y * TS + 12)));

  const zones = [
    zone('spawn.from_farm', 'spawn', 3 * TS, 21 * TS + 4, 16, 16, { facing: 'right' }),
    zone('spawn.shop_door', 'spawn', 22 * TS + 3, 16 * TS + 8, 16, 12, { facing: 'down' }),
    zone('spawn.arden_door', 'spawn', 42 * TS - 6, 16 * TS + 8, 16, 12, { facing: 'down' }),
    zone('exit.farm', 'exit', 0, 20 * TS, TS, 4 * TS, { target: 'map.farm', spawn: 'spawn.from_settlement', facing: 'left' }),
  ];
  const map = makeMap({
    id: 'map.settlement', name: 'Эвервуд', W, H, tileset: 'farm_tileset.tsj',
    props: [prop('music', 'music.farm_spring_day')],
    layers: [tileLayer('Ground', ground, W, H), tileLayer('Decorations', detail, W, H), tileLayer('Overlays', new Array(W * H).fill(-1), W, H), group('Entities', objects), group('Zones', zones), group('Lighting', [])],
  });
  map.nextobjectid = oid;
  writeFileSync(resolve(root, 'public/data/maps/settlement.tmj'), JSON.stringify(map));
  console.log(`settlement.tmj: ${W}×${H}, объектов ${objects.length}`);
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
