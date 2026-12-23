#!/usr/bin/env node
/**
 * Южный лес (docs/EVERWOOD_BIOME_AND_SOUTH_FOREST_PLAN.md): компактная природная локация
 * 48×36 ниже фермы. Детерминированная раскладка, дальше её можно править руками.
 *
 *   северный вход (4 клетки) → тропа → центральная поляна
 *     ├─ запад: дубовые рощи группами по 3–6
 *     ├─ юг: сосновый бор
 *     └─ восток: каменистая опушка (камни группами, уступы, мох)
 *
 * Тропы и поляна зарезервированы: на них нет стволов, и деревья стоят так, чтобы им было
 * куда упасть. Подлесок расставляет tools/place-understory.mjs (вызывается отсюда).
 *
 *   node tools/generate-south-forest.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeUnderstory } from './place-understory.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FT = Object.fromEntries(JSON.parse(readFileSync(resolve(root, 'public/data/tilesets/farm_tileset.tsj'), 'utf8')).tiles.map((t) => [t.type, t.id]));
const TS = 16;
const W = 48;
const H = 36;

const prop = (k, v) => ({ name: k, type: typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? 'float' : 'string', value: v });
const tileLayer = (name, data) => ({ name, type: 'tilelayer', x: 0, y: 0, width: W, height: H, opacity: 1, visible: true, data: data.map((t) => (t < 0 ? 0 : t + 1)) });
const group = (name, objects) => ({ name, type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true, objects });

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
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ground = new Array(W * H).fill(FT.grass_a);
const detail = new Array(W * H).fill(-1);
const set = (a, x, y, t) => x >= 0 && y >= 0 && x < W && y < H && (a[y * W + x] = t);
const get = (a, x, y) => a[y * W + x];

// Трава: в лесу темнее и гуще, на поляне светлее.
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const n = noise2(x, y, 5, 11) * 0.8 + (hash2(x, y, 3) - 0.5) * 0.2;
    set(ground, x, y, n < 0.42 ? FT.grass_overgrown : n < 0.62 ? FT.grass_a : n < 0.8 ? FT.grass_b : FT.grass_c);
  }

// Тропы: ломаные из центра поляны.
const CLEAR = { x: 24, y: 17 };
const ENTRY = { x0: 22, x1: 25 };
const reserve = new Set();
const key = (x, y) => `${x},${y}`;
function stroke(pts, width) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.ceil(len * 3);
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    for (let k = 0; k <= n; k++) {
      // тропа слегка петляет поперёк направления
      const t = k / n, w = (noise2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 3, 31) - 0.5) * 3.2 * Math.sin(Math.PI * t);
      const cx = a.x + (b.x - a.x) * t + nx * w, cy = a.y + (b.y - a.y) * t + ny * w;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const x = Math.round(cx + dx), y = Math.round(cy + dy);
          const d = Math.hypot(x - cx, y - cy);
          if (d <= width / 2) set(ground, x, y, FT.dirt_road);
          if (d <= width / 2 + 2) reserve.add(key(x, y));
        }
    }
  }
}
// Поляна.
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - CLEAR.x, (y - CLEAR.y) * 1.25);
    if (d <= 4.6) {
      set(ground, x, y, hash2(x, y, 7) < 0.5 ? FT.grass_c : FT.grass_b);
      if (d > 1.6 && hash2(x, y, 8) < 0.22) set(detail, x, y, [FT.flowers_white, FT.flowers_yellow, FT.clover, FT.flowers_blue][Math.floor(hash2(x, y, 9) * 4)]);
    }
    if (d <= 6.2) reserve.add(key(x, y));
  }
stroke([{ x: 23.5, y: 0 }, { x: 23.5, y: 4 }, { x: 22.2, y: 8 }, { x: 23.2, y: 12 }, CLEAR], 3.0);
stroke([CLEAR, { x: 19, y: 15.6 }, { x: 15, y: 17.4 }, { x: 11, y: 16.4 }, { x: 8, y: 17.6 }], 2.0);
stroke([CLEAR, { x: 25.4, y: 21 }, { x: 23.8, y: 24.5 }, { x: 25.2, y: 28.5 }], 2.0);
stroke([CLEAR, { x: 29, y: 15.8 }, { x: 33, y: 17.2 }, { x: 37.5, y: 15.6 }], 2.0);

// Лесная кромка по краю: 2 клетки чащи плюс волна, кольцо forest_edge внутри; северный вход открыт.
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const entry = y <= 4 && x >= ENTRY.x0 && x <= ENTRY.x1;
    if (entry) continue;
    const wobble = Math.floor(noise2(x, y, 4, 21) * 3);
    const t = 2 + wobble + (noise2(x, y, 9, 23) > 0.6 ? 1 : 0);
    const dEdge = Math.min(x, y, W - 1 - x, H - 1 - y);
    if (dEdge < t && !reserve.has(key(x, y))) set(detail, x, y, FT.forest_dense);
  }
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    if (get(detail, x, y) !== FT.forest_dense) continue;
    const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < W && ny < H && get(detail, nx, ny) !== FT.forest_dense && get(detail, nx, ny) !== FT.forest_edge;
    });
    if (open) set(detail, x, y, FT.forest_edge);
  }
const isForest = (x, y) => get(detail, x, y) === FT.forest_dense || get(detail, x, y) === FT.forest_edge;

// ---------- Объекты ----------
let oid = 1;
const objects = [];
const counters = {};
const point = (kind, entity, x, y) => {
  counters[kind] = (counters[kind] ?? 0) + 1;
  objects.push({ id: oid++, name: `south_forest:${kind}_${String(counters[kind]).padStart(3, '0')}`, type: entity, x: Math.round(x), y: Math.round(y), width: 0, height: 0, point: true, rotation: 0, visible: true, properties: [prop('entity', entity)] });
};
const placed = [];
const r = mulberry32(4821);
// Свободно ли место: не тропа и не поляна (с запасом), не чаща, не рядом с другим объектом.
function freeSpot(px, py, minDist, fallRoom = 0) {
  const tx = Math.floor(px / TS), ty = Math.floor((py - 2) / TS);
  for (let dy = -fallRoom; dy <= fallRoom; dy++)
    for (let dx = -fallRoom; dx <= fallRoom; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      if ((dx === 0 && dy === 0) || Math.abs(dx) + Math.abs(dy) <= 1) if (isForest(x, y) || reserve.has(key(x, y))) return false;
    }
  if (reserve.has(key(tx, ty)) || isForest(tx, ty)) return false;
  // место для падения: хотя бы одно направление на 2 клетки без чащи и тропы
  if (fallRoom) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const ok = dirs.some(([dx, dy]) => [1, 2].every((s) => !isForest(tx + dx * s, ty + dy * s) && !reserve.has(key(tx + dx * s, ty + dy * s))));
    if (!ok) return false;
  }
  return placed.every((p) => Math.hypot(p.x - px, p.y - py) >= minDist);
}
function cluster(kind, entity, cx, cy, n, spread, minDist, fallRoom) {
  let made = 0;
  for (let tries = 0; made < n && tries < 400; tries++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * spread;
    const px = (cx + Math.cos(a) * d) * TS + 8, py = (cy + Math.sin(a) * d * 0.8) * TS + 14;
    if (!freeSpot(px, py, minDist, fallRoom)) continue;
    placed.push({ x: px, y: py });
    point(kind, entity, px, py);
    made++;
  }
  return made;
}
// Запад — дубы.
cluster('tree_oak', 'entity.tree_oak', 9, 10, 5, 4, 44, 1);
cluster('tree_oak', 'entity.tree_oak', 10, 24, 5, 4, 44, 1);
cluster('tree_oak', 'entity.tree_oak', 16, 29, 3, 3, 44, 1);
// Юг — сосны одной группой с краями.
cluster('tree_pine', 'entity.tree_pine', 28, 30, 6, 5, 40, 1);
cluster('tree_pine', 'entity.tree_pine', 36, 28, 3, 3, 40, 1);
// Переходная полоса — редкие смешанные.
cluster('tree_oak', 'entity.tree_oak', 17, 9, 1, 2, 44, 1);
cluster('tree_pine', 'entity.tree_pine', 33, 9, 2, 3, 40, 1);
// Восток — камни группами.
cluster('rock_large', 'entity.rock_large', 39, 11, 2, 3, 34, 0);
cluster('rock_small', 'entity.rock_small', 39, 11, 3, 4, 26, 0);
cluster('rock_large', 'entity.rock_large', 40, 22, 1, 2, 34, 0);
cluster('rock_small', 'entity.rock_small', 40, 22, 3, 4, 26, 0);
cluster('rock_small', 'entity.rock_small', 33, 25, 2, 3, 26, 0);
// Кусты и ветки.
cluster('bush', 'entity.bush', 6, 16, 2, 4, 34, 0);
cluster('bush', 'entity.bush', 31, 21, 1, 3, 34, 0);
cluster('bush', 'entity.bush', 18, 22, 2, 3, 34, 0);
cluster('twig', 'entity.twig', 13, 13, 2, 4, 24, 0);
cluster('twig', 'entity.twig', 30, 26, 2, 4, 24, 0);
cluster('twig', 'entity.twig', 35, 13, 1, 3, 24, 0);

// Густота леса: ели в бору, раскидистые дубы в дубраве (декор, не рубятся), ягодник у опушек.
cluster('tree_spruce', 'entity.tree_spruce', 30, 31, 5, 6, 34, 0);
cluster('tree_spruce', 'entity.tree_spruce', 38, 30, 2, 3, 34, 0);
cluster('tree_spruce', 'entity.tree_spruce', 42, 15, 2, 4, 34, 0);
cluster('tree_oak_broad', 'entity.tree_oak_broad', 6, 9, 2, 3, 40, 0);
cluster('tree_oak_broad', 'entity.tree_oak_broad', 7, 26, 3, 4, 40, 0);
cluster('tree_oak_broad', 'entity.tree_oak_broad', 14, 31, 2, 3, 40, 0);
cluster('berry_shrub', 'entity.berry_shrub', 12, 6, 2, 4, 30, 0);
cluster('berry_shrub', 'entity.berry_shrub', 36, 6, 1, 3, 30, 0);
// Высокая трава пятнами в лесу — не на тропах и не на поляне.
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    if (reserve.has(key(x, y)) || isForest(x, y) || get(detail, x, y) !== -1) continue;
    if (noise2(x, y, 4, 41) > 0.62 && hash2(x, y, 42) < 0.55) set(detail, x, y, FT.tall_grass);
  }

// 0.7.2: точки осмотра для «Двух сторон леса» — на концах западной и восточной троп
// (ближайшая к цели клетка тропы), без новой графики и без привязки к рубимым деревьям.
function trailEnd(tx, ty) {
  let best = null;
  for (let y = ty - 3; y <= ty + 3; y++)
    for (let x = tx - 3; x <= tx + 3; x++)
      if (get(ground, x, y) === FT.dirt_road) {
        const d = Math.hypot(x - tx, y - ty);
        if (!best || d < best.d) best = { x, y, d };
      }
  return best;
}
const inspect = (name, t, prompt, script, flag) => ({
  id: oid++, name, type: 'inspect', x: t.x * TS - 8, y: t.y * TS - 4, width: 32, height: 24, rotation: 0, visible: true,
  properties: [prop('prompt', prompt), prop('script', script), prop('condition', 'story.w2.survey.accepted'), prop('doneFlag', flag)],
});
const westPt = trailEnd(8, 17), eastPt = trailEnd(37, 16);

const zones = [
  inspect('inspect.survey_west', westPt, 'Осмотреть дубраву', 'dialogue.w2.survey_west', 'story.w2.survey.west'),
  inspect('inspect.survey_east', eastPt, 'Осмотреть каменистую опушку', 'dialogue.w2.survey_east', 'story.w2.survey.east'),
  { id: oid++, name: 'spawn.from_farm', type: 'spawn', x: 23 * TS, y: 3 * TS, width: 16, height: 16, rotation: 0, visible: true, properties: [prop('facing', 'down')] },
  { id: oid++, name: 'exit.farm', type: 'exit', x: ENTRY.x0 * TS, y: 0, width: (ENTRY.x1 - ENTRY.x0 + 1) * TS, height: TS, rotation: 0, visible: true, properties: [prop('target', 'map.farm'), prop('spawn', 'spawn.from_south_forest'), prop('facing', 'up')] },
];

const map = {
  type: 'map', version: '1.10', tiledversion: '1.10.2', orientation: 'orthogonal', renderorder: 'right-down',
  width: W, height: H, tilewidth: TS, tileheight: TS, infinite: false, nextlayerid: 7, nextobjectid: oid,
  properties: [prop('id', 'map.south_forest'), prop('name', 'Южный лес'), prop('generatedBy', 'tools/generate-south-forest.mjs')],
  tilesets: [{ firstgid: 1, source: '../tilesets/farm_tileset.tsj' }],
  layers: [tileLayer('Ground', ground), tileLayer('Decorations', detail), tileLayer('Overlays', new Array(W * H).fill(-1)), group('Entities', objects), group('Zones', zones), group('Lighting', [])].map((l, i) => ({ ...l, id: i + 1 })),
};
const n = placeUnderstory(map, { prefix: 'south_forest', seed: 7033, fern: 14, moss: 10, roots: 10, ledge: 3 });
writeFileSync(resolve(root, 'public/data/maps/south_forest.tmj'), JSON.stringify(map));
console.log(`south_forest.tmj: ${W}×${H}, объектов ${objects.length} (${Object.entries(counters).map(([k, v]) => `${k} ${v}`).join(', ')}), подлесок ${n}`);
