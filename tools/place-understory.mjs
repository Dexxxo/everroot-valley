#!/usr/bin/env node
/**
 * Подлесок (docs/FOREST_UNDERSTORY_ART.md): папоротник, мох, корни и каменные уступы
 * естественными группами по кромке леса — не равномерной сыпью по центру фермы.
 *
 * Детерминированно (свой seed на карту) и повторяемо: прежние объекты `<map>:under_*`
 * удаляются и расставляются заново. Карту фермы правит на месте (генератор фермы не
 * запускается), город вызывается из tools/generate-settlement-maps.mjs.
 *
 *   node tools/place-understory.mjs            — ферма и город
 *   node tools/place-understory.mjs farm       — только ферма
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TS = 16;

const PLANS = {
  'farm.tmj': { prefix: 'farm', seed: 7031, fern: 11, moss: 8, roots: 8, ledge: 2 },
  'settlement.tmj': { prefix: 'settlement', seed: 7032, fern: 7, moss: 4, roots: 5, ledge: 0 },
};

const FOREST = new Set(['forest_dense', 'forest_edge']);
const GRASSY = new Set(['grass_a', 'grass_b', 'grass_c', 'grass_overgrown', 'grass_shadow', 'clover']);
const BAD_DECOR = /fence|lily|reeds|stone_path|bridge|gate/;

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296);
}

function tileNames() {
  const ts = JSON.parse(readFileSync(resolve(root, 'public/data/tilesets/farm_tileset.tsj'), 'utf8'));
  const names = new Map();
  for (const t of ts.tiles ?? []) {
    const n = t.properties?.find((p) => p.name === 'name')?.value;
    if (n) names.set(t.id, n);
  }
  return names;
}

export function placeUnderstory(map, plan, names = tileNames()) {
  const W = map.width, H = map.height;
  const layer = (n) => map.layers.find((l) => l.name === n);
  const ent = layer('Entities');
  ent.objects = ent.objects.filter((o) => !String(o.name).startsWith(`${plan.prefix}:under_`));
  const at = (l, x, y) => {
    const g = l?.data?.[y * W + x] ?? 0;
    return g ? names.get(g - 1) ?? '' : '';
  };
  const ground = layer('Ground'), deco = layer('Decorations'), paths = layer('Paths');
  const entOf = (o) => o.properties?.find((p) => p.name === 'entity')?.value ?? o.type;
  const objs = ent.objects.map((o) => ({ x: o.x, y: o.y, e: entOf(o) }));
  const zones = (layer('Zones')?.objects ?? []).map((z) => ({ x: z.x + (z.width || 16) / 2, y: z.y + (z.height || 16) / 2 }));
  const trees = objs.filter((o) => /tree/.test(o.e));
  const rocks = objs.filter((o) => /rock/.test(o.e));

  // Кромка леса: трава в 1–2 клетках от лесного тайла.
  const nearForest = (x, y) => {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) if (FOREST.has(at(ground, x + dx, y + dy)) || FOREST.has(at(deco, x + dx, y + dy))) return true;
    return false;
  };
  const okTile = (x, y) =>
    x > 1 && y > 1 && x < W - 2 && y < H - 2 && GRASSY.has(at(ground, x, y)) && !FOREST.has(at(deco, x, y)) && !BAD_DECOR.test(at(deco, x, y)) && !at(paths, x, y) &&
    // соседи тоже не дорога/вода — не на краю тропы
    [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => !/path|road|water|dirt|sand/.test(at(ground, x + dx, y + dy)) && !at(paths, x + dx, y + dy));

  const placed = [];
  const far = (p, list, d) => list.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= d);
  const free = (p, minObj) => far(p, placed, 30) && far(p, zones, 40) && far(p, objs.filter((o) => !/tree|rock|weeds|twig/.test(o.e)), 40) && far(p, objs, minObj);

  const r = rng(plan.seed);
  const edge = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (okTile(x, y) && nearForest(x, y)) edge.push({ x, y });
  if (!edge.length) return 0;
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const toPoint = (t) => ({ x: t.x * TS + 8, y: t.y * TS + 14 });
  let id = 0;
  const put = (kind, p) => {
    placed.push(p);
    ent.objects.push({ id: map.nextobjectid++, name: `${plan.prefix}:under_${kind}_${String(id++).padStart(3, "0")}`, type: `entity.understory_${kind}`, x: p.x, y: p.y, width: 0, height: 0, point: true, rotation: 0, visible: true, properties: [{ name: 'entity', type: 'string', value: `entity.understory_${kind}` }] });
  };

  // Папоротник: маленькими группами по 2–3 на кромке.
  for (let n = 0, tries = 0; n < plan.fern && tries < 4000; tries++) {
    const c = toPoint(pick(edge));
    if (!free(c, 22)) continue;
    put('fern', c);
    n++;
    for (let k = 0; k < 2 && n < plan.fern; k++) {
      const t = { x: Math.round((c.x + (r() - 0.5) * 56 - 8) / TS), y: Math.round((c.y + (r() - 0.5) * 40 - 14) / TS) };
      if (!okTile(t.x, t.y)) continue;
      const p = toPoint(t);
      if (Math.hypot(p.x - c.x, p.y - c.y) < 18 || !far(p, objs, 22) || !far(p, placed, 18) || !far(p, zones, 40)) continue;
      put('fern', p);
      n++;
    }
  }
  // Корни: сбоку от взрослых деревьев у кромки.
  for (let n = 0, tries = 0; n < plan.roots && tries < 3000; tries++) {
    const t = pick(trees);
    if (!t) break;
    const side = r() < 0.5 ? -1 : 1;
    const p = { x: Math.round(t.x + side * (16 + r() * 8)), y: Math.round(t.y + 2 + r() * 4) };
    const tile = { x: Math.floor(p.x / TS), y: Math.floor(p.y / TS) };
    if (!okTile(tile.x, tile.y) || !nearForest(tile.x, tile.y)) continue;
    if (!far(p, placed, 30) || !far(p, zones, 40) || !far(p, objs.filter((o) => o !== t), 22)) continue;
    put('roots', p);
    n++;
  }
  // Мох: у камней и в тени кромки.
  for (let n = 0, tries = 0; n < plan.moss && tries < 3000; tries++) {
    const base = rocks.length && r() < 0.6 ? pick(rocks) : null;
    const p = base ? { x: Math.round(base.x + (r() < 0.5 ? -1 : 1) * (18 + r() * 8)), y: Math.round(base.y + (r() - 0.5) * 8) } : toPoint(pick(edge));
    const tile = { x: Math.floor(p.x / TS), y: Math.floor((p.y - 1) / TS) };
    if (!okTile(tile.x, tile.y)) continue;
    if (!base && !nearForest(tile.x, tile.y)) continue;
    if (!far(p, placed, 28) || !far(p, zones, 40) || !far(p, objs.filter((o) => o !== base), 20)) continue;
    put('moss', p);
    n++;
  }
  // Уступ: рядом с камнями у кромки леса, не на пути.
  for (let n = 0, tries = 0; n < plan.ledge && tries < 3000; tries++) {
    const t = toPoint(pick(edge));
    if (!rocks.some((q) => Math.hypot(q.x - t.x, q.y - t.y) < 120) && rocks.length) continue;
    if (!free(t, 40)) continue;
    put('ledge', t);
    n++;
  }
  return placed.length;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  const only = process.argv[2];
  const names = tileNames();
  for (const [file, plan] of Object.entries(PLANS)) {
    if (only && !file.startsWith(only)) continue;
    const p = resolve(root, 'public/data/maps', file);
    const map = JSON.parse(readFileSync(p, 'utf8'));
    const n = placeUnderstory(map, plan, names);
    writeFileSync(p, JSON.stringify(map));
    console.log(`${file}: подлесок ${n}`);
  }
}

export { PLANS };
