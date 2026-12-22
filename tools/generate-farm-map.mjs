#!/usr/bin/env node
/**
 * Генератор стартовой карты фермы в формате Tiled (.tmj).
 *
 * Карта генерируется один раз детерминированно (фиксированный seed) и дальше может
 * редактироваться вручную в редакторе Tiled (https://www.mapeditor.org/) — игра читает .tmj.
 * Повторный запуск перезапишет файл: после ручной правки в Tiled этот скрипт больше не запускайте.
 *
 *   npm run map:farm
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tileset = JSON.parse(readFileSync(resolve(root, 'public/data/tilesets/farm_tileset.tsj'), 'utf8'));
const T = Object.fromEntries(tileset.tiles.map((t) => [t.type, t.id]));
const SOLID = new Set(tileset.tiles.filter((t) => t.properties.find((p) => p.name === 'collides')?.value).map((t) => t.id));

const W = 60;
const H = 44;
const TS = 16;
const SEED = 20261221;

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;

const ground = new Array(W * H).fill(-1);
const detail = new Array(W * H).fill(-1);
const reserved = new Uint8Array(W * H);
const idx = (x, y) => y * W + x;
const inMap = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const reserve = (x0, y0, x1, y1) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inMap(x, y)) reserved[idx(x, y)] = 1;
};
const isFree = (x0, y0, x1, y1) => {
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (!inMap(x, y) || reserved[idx(x, y)]) return false;
      if (SOLID.has(ground[idx(x, y)]) || SOLID.has(detail[idx(x, y)])) return false;
    }
  return true;
};


// Этап 05.2: плавный детерминированный шум — пятна травы и земли вместо «белого шума».
// Не тратит значения rnd(): координаты объектов и остальная карта остаются прежними.
function hash2(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise2(x, y, cell, salt) {
  const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
  const fx = (x - gx * cell) / cell, fy = (y - gy * cell) / cell;
  const sm = (t) => t * t * (3 - 2 * t);
  const a = hash2(gx, gy, salt), b = hash2(gx + 1, gy, salt), c = hash2(gx, gy + 1, salt), d = hash2(gx + 1, gy + 1, salt);
  const top = a + (b - a) * sm(fx), bot = c + (d - c) * sm(fx);
  return top + (bot - top) * sm(fy);
}

// ---------- Основа: трава ----------
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const r = rnd();
    const n = noise2(x, y, 6, 3) * 0.75 + noise2(x, y, 2, 9) * 0.25 + (r - 0.5) * 0.12;
    ground[idx(x, y)] = n < 0.5 ? T.grass_a : n < 0.68 ? T.grass_b : T.grass_c;
  }

// ---------- Выход в поселение (восток) ----------
const EXIT_Y0 = 20;
const EXIT_Y1 = 23;
const isExitGap = (x, y) => x >= W - 3 && y >= EXIT_Y0 && y <= EXIT_Y1;

// ---------- Лесная граница ----------
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    if (isExitGap(x, y)) continue;
    const border = y < 2 || y >= H - 2 || x < 2 || x >= W - 2;
    const edge = y === 2 || y === H - 3 || x === 2 || x === W - 3;
    if (border) ground[idx(x, y)] = T.forest_dense;
    else if (edge) ground[idx(x, y)] = T.forest_edge;
  }

// ---------- Дом, тропинки ----------
const HOUSE = { x0: 14, y0: 5, x1: 18, y1: 10, anchorX: 16 * TS + 8, anchorY: 11 * TS };
reserve(HOUSE.x0 - 1, HOUSE.y0 - 1, HOUSE.x1 + 1, HOUSE.y1 + 1);

const pathTiles = [];
const setPath = (x, y, tile) => {
  if (!inMap(x, y)) return;
  ground[idx(x, y)] = tile;
  detail[idx(x, y)] = -1;
  reserved[idx(x, y)] = 1;
  pathTiles.push([x, y]);
};
for (let y = 11; y <= 15; y++) setPath(16, y, hash2(16, y, 41) < 0.55 ? T.stone_path_a : T.stone_path_b);
for (let x = 13; x <= 19; x++) if (x !== 16) setPath(x, 11, T.stone_path_b); // площадка у крыльца
for (let x = 17; x <= 40; x++) setPath(x, 15, hash2(x, 15, 41) < 0.6 ? T.stone_path_a : T.stone_path_b);
for (let y = 16; y <= 21; y++) setPath(40, y, T.dirt);
for (let x = 40; x < W; x++) {
  setPath(x, 21, T.dirt_road);
  setPath(x, 22, T.dirt_road);
}
for (let y = EXIT_Y0; y <= EXIT_Y1; y++) for (let x = W - 3; x < W; x++) setPath(x, y, T.dirt_road);
// Края тропинок слегка вытоптаны
for (const [x, y] of [...pathTiles]) {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (inMap(nx, ny) && !reserved[idx(nx, ny)] && ground[idx(nx, ny)] <= T.grass_c && chance(0.35)) ground[idx(nx, ny)] = T.path_edge_grass;
  }
}

// ---------- Пруд ----------
const POND = { cx: 12, cy: 32, rx: 7.2, ry: 5.2 };
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const d = ((x - POND.cx) / POND.rx) ** 2 + ((y - POND.cy) / POND.ry) ** 2;
    if (d < 0.5) ground[idx(x, y)] = T.water_deep;
    else if (d < 1) ground[idx(x, y)] = T.water_shallow;
    else if (d < 1.5) ground[idx(x, y)] = T.shore_sand;
    if (d < 1.9) reserved[idx(x, y)] = 1;
    if (d < 0.45 && chance(0.12)) detail[idx(x, y)] = T.lily_pads;
    if (d >= 0.85 && d < 1 && chance(0.3)) detail[idx(x, y)] = T.reeds;
  }

// ---------- Заросший участок (старые поля) ----------
const FIELD = { x0: 24, y0: 18, x1: 52, y1: 38 };
for (let y = FIELD.y0; y <= FIELD.y1; y++)
  for (let x = FIELD.x0; x <= FIELD.x1; x++) {
    const i = idx(x, y);
    if (reserved[i]) continue;
    // Земля проступает пятнами старых борозд, а не одиночными клетками.
    const bare = chance(0.15);
    const patch = noise2(x, y, 4, 17);
    ground[i] = patch > 0.66 || (bare && patch > 0.5) ? T.dirt : T.grass_overgrown;
  }
// Пятна высокой травы — простое «облачное» распределение
const blobs = Array.from({ length: 14 }, () => ({
  x: FIELD.x0 + rnd() * (FIELD.x1 - FIELD.x0),
  y: FIELD.y0 + rnd() * (FIELD.y1 - FIELD.y0),
  r: 1.5 + rnd() * 3,
}));
for (let y = FIELD.y0 - 2; y <= FIELD.y1 + 2; y++)
  for (let x = FIELD.x0 - 2; x <= FIELD.x1 + 2; x++) {
    if (!inMap(x, y) || reserved[idx(x, y)] || SOLID.has(ground[idx(x, y)])) continue;
    if (blobs.some((b) => Math.hypot(x - b.x, y - b.y) < b.r) && chance(0.75)) detail[idx(x, y)] = T.tall_grass;
  }

// Старый забор вокруг поля — местами сломан
for (let x = FIELD.x0 - 1; x <= FIELD.x1 + 1; x++) {
  const y = FIELD.y0 - 1;
  if (reserved[idx(x, y)] || (x >= 39 && x <= 41)) continue; // калитка у дороги
  const post = x === FIELD.x0 - 1 || x === FIELD.x1 + 1 || x % 6 === 0;
  detail[idx(x, y)] = post ? T.fence_post : chance(0.2) ? T.fence_broken : T.fence_h;
}
for (let y = FIELD.y0; y <= FIELD.y1 + 1; y++) {
  const x = FIELD.x0 - 1;
  if (reserved[idx(x, y)]) continue;
  if (y >= 26 && y <= 27) continue; // пролом
  detail[idx(x, y)] = y === FIELD.y1 + 1 ? T.fence_post : chance(0.15) ? T.fence_broken : T.fence_v;
}

// ---------- Цветы, клевер, галька ----------
for (let y = 3; y < H - 3; y++)
  for (let x = 3; x < W - 3; x++) {
    const i = idx(x, y);
    if (reserved[i] || detail[i] >= 0 || ground[i] > T.grass_c) continue;
    const nearHouse = Math.hypot(x - 16, y - 12) < 9;
    const nearPond = Math.hypot(x - POND.cx, y - POND.cy) < 11;
    const p = nearHouse || nearPond ? 0.09 : 0.025;
    if (chance(p)) detail[i] = pick([T.flowers_yellow, T.flowers_pink, T.flowers_white, T.flowers_blue]);
    else if (chance(0.025)) detail[i] = pick([T.clover, T.pebbles]);
  }

// ---------- Объекты ----------
const objects = [];
let nextObjectId = 1;
const counters = {};
function place(entity, tx, ty, extra = {}) {
  const short = entity.replace('entity.', '');
  counters[short] = (counters[short] ?? 0) + 1;
  const id = extra.id ?? `farm:${short}_${String(counters[short]).padStart(3, '0')}`;
  objects.push({
    id: nextObjectId++,
    name: id,
    type: entity,
    x: extra.px ?? tx * TS + 8,
    y: extra.py ?? (ty + 1) * TS,
    width: 0,
    height: 0,
    point: true,
    rotation: 0,
    visible: true,
    properties: [{ name: 'entity', type: 'string', value: entity }],
  });
  return id;
}

place('entity.house_old', 0, 0, { id: 'farm:house', px: HOUSE.anchorX, py: HOUSE.anchorY });
place('entity.mailbox', 18, 12, { id: 'farm:mailbox' });
reserve(17, 11, 19, 13);
place('entity.shipping_bin', 0, 0, { id: 'farm:shipping_bin', px: 21 * TS, py: 11 * TS });
reserve(19, 9, 22, 11);
place('entity.signpost_settlement', 55, 19, { id: 'farm:signpost_settlement' });
reserve(54, 18, 56, 20);

// Роща цветущих деревьев у дома
for (const [tx, ty] of [[6, 7], [10, 7], [7, 11], [11, 12], [4, 15], [9, 16]]) {
  if (isFree(tx - 1, ty - 1, tx + 1, ty)) {
    place('entity.tree_blossom', tx, ty);
    reserve(tx - 2, ty - 3, tx + 2, ty + 1);
  }
}
// Деревья по краям и в лугах
function scatterTrees(entity, region, count, clearance) {
  let placed = 0;
  for (let attempt = 0; attempt < count * 40 && placed < count; attempt++) {
    const tx = region.x0 + Math.floor(rnd() * (region.x1 - region.x0 + 1));
    const ty = region.y0 + Math.floor(rnd() * (region.y1 - region.y0 + 1));
    if (!isFree(tx - clearance, ty - 2, tx + clearance, ty + 1)) continue;
    place(entity, tx, ty);
    reserve(tx - clearance, ty - 3, tx + clearance, ty + 1);
    placed++;
  }
}
scatterTrees('entity.tree_pine', { x0: 44, y0: 4, x1: 56, y1: 14 }, 9, 1);
scatterTrees('entity.tree_oak', { x0: 3, y0: 4, x1: 56, y1: 16 }, 10, 2);
scatterTrees('entity.tree_oak', { x0: 3, y0: 17, x1: 22, y1: 40 }, 7, 2);
scatterTrees('entity.tree_oak', { x0: 53, y0: 24, x1: 56, y1: 40 }, 4, 1);
scatterTrees('entity.tree_pine', { x0: 24, y0: 39, x1: 56, y1: 40 }, 5, 1);
// Кусты вдоль лесной кромки
for (let i = 0; i < 18; i++) {
  const side = Math.floor(rnd() * 4);
  const tx = side === 2 ? 3 : side === 3 ? W - 4 : 4 + Math.floor(rnd() * (W - 8));
  const ty = side === 0 ? 3 : side === 1 ? H - 4 : 4 + Math.floor(rnd() * (H - 8));
  if (isFree(tx - 1, ty, tx + 1, ty)) {
    place('entity.bush', tx, ty);
    reserve(tx - 1, ty - 1, tx + 1, ty);
  }
}
// Мусор на заросшем участке
for (let y = FIELD.y0; y <= FIELD.y1; y++)
  for (let x = FIELD.x0; x <= FIELD.x1; x++) {
    if (!isFree(x, y, x, y) || !chance(0.17)) continue;
    const r = rnd();
    if (r < 0.05 && isFree(x, y - 1, x + 1, y)) {
      place('entity.rock_large', x, y, { px: (x + 1) * TS });
      reserve(x, y - 1, x + 1, y);
    } else if (r < 0.1 && isFree(x, y, x + 1, y)) {
      place('entity.stump', x, y, { px: (x + 1) * TS });
      reserve(x, y, x + 1, y);
    } else {
      place(r < 0.55 ? 'entity.weeds' : r < 0.78 ? 'entity.rock_small' : 'entity.twig', x, y);
      reserve(x, y, x, y);
    }
  }

// ---------- Зоны ----------
// ---------- Этап 05.2: малый декор ChatGPT (FARM_VISUAL_REFRESH.md) ----------
// Добавляется в конец списка: имена и номера прежних объектов не меняются. Только на
// свободные клетки, вне дорожек и старого поля. Сезонные деревья пока не ставим —
// у них нет сезонных кадров (нужен четырёхсезонный атлас, как у остальных деревьев).
// Места выбраны по карте вручную: трава, вне дорожек, поля (x 24–52, y 18–38) и проходов.
for (const [entity, tx, ty, w] of [
  ['entity.farm_well', 24, 9, 3],
  ['entity.farm_planter', 11, 10, 2],
  ['entity.farm_wheelbarrow', 21, 17, 2],
  ['entity.farm_wildflowers', 10, 13, 2],
  ['entity.farm_wildflowers', 30, 13, 2],
  ['entity.farm_wildflowers', 6, 17, 2],
]) {
  detail[idx(tx, ty)] = -1;
  place(entity, tx, ty, w % 2 ? {} : { px: tx * TS });
}

const zones = [
  { name: 'spawn.house_door', type: 'spawn', x: HOUSE.anchorX - 8, y: HOUSE.anchorY + 6, width: 16, height: 16, facing: 'down' },
  { name: 'spawn.from_settlement', type: 'spawn', x: (W - 4) * TS, y: 21 * TS, width: 16, height: 16, facing: 'left' },
  { name: 'exit.settlement', type: 'exit', x: (W - 1) * TS, y: EXIT_Y0 * TS, width: TS, height: (EXIT_Y1 - EXIT_Y0 + 1) * TS, target: 'map.settlement', spawn: 'spawn.from_farm', facing: 'right' },
].map((z) => ({
  id: nextObjectId++,
  name: z.name,
  type: z.type,
  x: z.x,
  y: z.y,
  width: z.width,
  height: z.height,
  rotation: 0,
  visible: true,
  properties: z.spawn
    ? [
        { name: 'target', type: 'string', value: z.target },
        { name: 'spawn', type: 'string', value: z.spawn },
        { name: 'facing', type: 'string', value: z.facing },
      ]
    : [
        ...(z.facing ? [{ name: 'facing', type: 'string', value: z.facing }] : []),
        ...(z.target ? [{ name: 'target', type: 'string', value: z.target }] : []),
        ...(z.script ? [{ name: 'script', type: 'string', value: z.script }] : []),
      ],
}));

const gid = (arr) => arr.map((t) => (t < 0 ? 0 : t + 1));
const tileLayer = (id, name, data, extra = {}) => ({
  id, name, type: 'tilelayer', x: 0, y: 0, width: W, height: H, opacity: 1, visible: true, data: gid(data), ...extra,
});

const map = {
  type: 'map',
  version: '1.10',
  tiledversion: '1.10.2',
  orientation: 'orthogonal',
  renderorder: 'right-down',
  width: W,
  height: H,
  tilewidth: TS,
  tileheight: TS,
  infinite: false,
  nextlayerid: 7,
  nextobjectid: nextObjectId,
  properties: [
    { name: 'id', type: 'string', value: 'map.farm' },
    { name: 'name', type: 'string', value: 'Ферма' },
    { name: 'music', type: 'string', value: 'music.farm_spring_day' },
    { name: 'generatedBy', type: 'string', value: 'tools/generate-farm-map.mjs' },
  ],
  tilesets: [{ firstgid: 1, source: '../tilesets/farm_tileset.tsj' }],
  layers: [
    tileLayer(1, 'Ground', ground),
    tileLayer(2, 'Decorations', detail),
    tileLayer(3, 'Overlays', new Array(W * H).fill(-1)),
    { id: 4, name: 'Entities', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true, objects },
    { id: 5, name: 'Zones', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true, objects: zones },
    {
      id: 6, name: 'Lighting', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true,
      objects: [
        // Тёплый свет из окон дома ночью (точки подобраны под спрайт building.house_old 80×96).
        { id: nextObjectId++, name: 'farm:house_window_l', type: 'light', x: HOUSE.anchorX - 20, y: HOUSE.anchorY - 30, width: 0, height: 0, point: true, rotation: 0, visible: true,
          properties: [{ name: 'asset', type: 'string', value: 'light.window_glow' }, { name: 'radius', type: 'float', value: 28 }, { name: 'when', type: 'string', value: 'night' }, { name: 'color', type: 'string', value: '#ffcf80' }] },
        { id: nextObjectId++, name: 'farm:house_window_r', type: 'light', x: HOUSE.anchorX + 20, y: HOUSE.anchorY - 30, width: 0, height: 0, point: true, rotation: 0, visible: true,
          properties: [{ name: 'asset', type: 'string', value: 'light.window_glow' }, { name: 'radius', type: 'float', value: 28 }, { name: 'when', type: 'string', value: 'night' }, { name: 'color', type: 'string', value: '#ffcf80' }] },
      ],
    },
  ],
};

writeFileSync(resolve(root, 'public/data/maps/farm.tmj'), JSON.stringify(map));
const counts = objects.reduce((acc, o) => ((acc[o.type] = (acc[o.type] ?? 0) + 1), acc), {});
console.log(`farm.tmj: ${W}×${H}, объектов ${objects.length}`, counts);
