/**
 * 0.7.16: этажи Корней (DUNGEON.md §3). Каждый этаж собирается по семени мира и номеру —
 * один и тот же этаж всегда одинаков, но каждый номер свой. Размер заметно разный, как в шахтах
 * Stardew: тесный лаз, пещера, большой зал; особые этажи; камень-памятка каждые 11; страж — каждые 111.
 *
 * Карта — сетка клеток: 0 стена, 1 пол. Пещера = несколько «комнат» (круги и прямоугольники
 * разной величины), соединённых извилистыми ходами, плюс мягкая эрозия края, чтобы стены
 * не были ровными. Всё проходимо: от входа можно дойти до каждой клетки пола.
 */
import { Rng } from './CombatCore';

export type FloorKind = 'crawl' | 'cave' | 'hall' | 'special' | 'memory' | 'guardian';
export type SpecialKind = 'pantry' | 'nest' | 'dark' | 'flooded' | 'collapse' | 'quiet';

export const STRATUM_SIZE = 111;
export const MEMORY_EVERY = 11;

export interface FloorPlan {
  floor: number;
  stratum: number;
  kind: FloorKind;
  special?: SpecialKind;
  w: number;
  h: number;
  /** w*h клеток: 0 стена, 1 пол. */
  cells: Uint8Array;
  entry: { x: number; y: number };
  /** Камни: клетка и что внутри. */
  rocks: { x: number; y: number; ore: string | null }[];
  enemies: { x: number; y: number; family: string }[];
  chests: { x: number; y: number }[];
  /** Готовое место лестницы (у памятки и стража — сразу видно). */
  ladder: { x: number; y: number } | null;
  memoryStone: { x: number; y: number } | null;
  /** Провал вниз на несколько этажей. */
  hole: { x: number; y: number; depth: number } | null;
}

export interface StratumRules {
  /** Семьи яруса и их «вес» в выборке. */
  families: [string, number][];
  /** Руда яруса: id и шанс в камне. */
  ores: [string, number][];
}

export function stratumOf(floor: number): number {
  return Math.min(9, Math.floor((Math.max(1, floor) - 1) / STRATUM_SIZE) + 1);
}

export function isGuardianFloor(floor: number): boolean {
  return floor > 0 && floor % STRATUM_SIZE === 0;
}

export function isMemoryFloor(floor: number): boolean {
  return floor > 0 && floor % MEMORY_EVERY === 0 && !isGuardianFloor(floor);
}

function seedFor(world: number, floor: number): number {
  let h = (world ^ Math.imul(floor + 1, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return (h ^ (h >>> 16)) >>> 0 || 1;
}

const between = (r: Rng, a: number, b: number) => a + Math.floor(r.next() * (b - a + 1));

/** Какой это этаж и какого размера. */
export function floorKind(world: number, floor: number): { kind: FloorKind; special?: SpecialKind; w: number; h: number } {
  if (isGuardianFloor(floor)) return { kind: 'guardian', w: 40, h: 40 };
  if (isMemoryFloor(floor)) return { kind: 'memory', w: 18, h: 14 };
  const r = new Rng(seedFor(world, floor) ^ 0x51ed);
  const roll = r.next();
  if (roll < 0.25) return { kind: 'crawl', w: between(r, 14, 20), h: between(r, 10, 14) };
  if (roll < 0.7) return { kind: 'cave', w: between(r, 28, 40), h: between(r, 20, 30) };
  if (roll < 0.9) return { kind: 'hall', w: between(r, 50, 64), h: between(r, 36, 48) };
  const specials: SpecialKind[] = ['pantry', 'nest', 'dark', 'flooded', 'collapse', 'quiet'];
  return { kind: 'special', special: specials[Math.floor(r.next() * specials.length)], w: between(r, 24, 34), h: between(r, 18, 26) };
}

export function generateFloor(world: number, floor: number, rules: StratumRules): FloorPlan {
  const info = floorKind(world, floor);
  const { w, h } = info;
  const r = new Rng(seedFor(world, floor));
  const cells = new Uint8Array(w * h);
  const at = (x: number, y: number) => (x < 1 || y < 1 || x >= w - 1 || y >= h - 1 ? 0 : cells[y * w + x]);
  const set = (x: number, y: number, v: number) => {
    if (x >= 1 && y >= 1 && x < w - 1 && y < h - 1) cells[y * w + x] = v;
  };
  const blob = (cx: number, cy: number, rx: number, ry: number) => {
    for (let y = cy - ry; y <= cy + ry; y++)
      for (let x = cx - rx; x <= cx + rx; x++) {
        const nx = (x - cx) / (rx + 0.5);
        const ny = (y - cy) / (ry + 0.5);
        if (nx * nx + ny * ny <= 1 + (r.next() - 0.5) * 0.35) set(x, y, 1);
      }
  };

  // Комнаты: сколько и какие — по типу этажа.
  const rooms: { x: number; y: number }[] = [];
  const count = info.kind === 'crawl' || info.kind === 'memory' ? 1 + (info.kind === 'crawl' ? between(r, 0, 1) : 0) : info.kind === 'hall' ? between(r, 4, 7) : info.kind === 'guardian' ? 1 : between(r, 3, 5);
  for (let i = 0; i < count; i++) {
    const big = info.kind === 'guardian' ? 16 : info.kind === 'hall' ? between(r, 6, 10) : info.kind === 'crawl' || info.kind === 'memory' ? between(r, 4, 6) : between(r, 4, 7);
    const rx = Math.min(big, Math.floor(w / 2) - 2);
    const ry = Math.min(Math.max(3, Math.round(big * (0.6 + r.next() * 0.4))), Math.floor(h / 2) - 2);
    const x = info.kind === 'guardian' ? Math.floor(w / 2) : between(r, rx + 1, w - rx - 2);
    const y = info.kind === 'guardian' ? Math.floor(h / 2) : between(r, ry + 1, h - ry - 2);
    blob(x, y, rx, ry);
    rooms.push({ x, y });
  }
  // Ходы между соседними комнатами — извилистые, ширина 2–3.
  rooms.sort((a, b) => a.x - b.x);
  for (let i = 1; i < rooms.length; i++) {
    let { x, y } = rooms[i - 1];
    const to = rooms[i];
    const width = between(r, 1, 2);
    let guard = 0;
    while ((x !== to.x || y !== to.y) && guard++ < 500) {
      if (r.next() < 0.6) x += Math.sign(to.x - x);
      else y += Math.sign(to.y - y);
      if (r.next() < 0.12) y += r.next() < 0.5 ? -1 : 1;
      for (let oy = 0; oy <= width; oy++) for (let ox = 0; ox <= width; ox++) set(x + ox - 1, y + oy - 1, 1);
    }
  }
  // Эрозия края: стены не ровные.
  for (let pass = 0; pass < 2; pass++)
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        if (at(x, y)) continue;
        const n = at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1);
        if (n >= 3 && r.next() < 0.5) set(x, y, 1);
      }

  // Вход — в первой комнате; всё недостижимое от входа заливаем стеной.
  const entry = { ...rooms[0] };
  const seen = new Uint8Array(w * h);
  const stack = [entry.y * w + entry.x];
  seen[stack[0]] = 1;
  const floorCells: number[] = [];
  while (stack.length) {
    const i = stack.pop()!;
    floorCells.push(i);
    const x = i % w;
    const y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const j = (y + dy) * w + (x + dx);
      if (!seen[j] && at(x + dx, y + dy)) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  for (let i = 0; i < cells.length; i++) if (cells[i] && !seen[i]) cells[i] = 0;

  // Раскладка: от входа подальше, не друг на друге.
  const used = new Set<number>([entry.y * w + entry.x]);
  const far = (minDist: number) => {
    for (let tries = 0; tries < 400; tries++) {
      const i = floorCells[Math.floor(r.next() * floorCells.length)];
      const x = i % w;
      const y = (i / w) | 0;
      if (used.has(i) || Math.hypot(x - entry.x, y - entry.y) < minDist) continue;
      used.add(i);
      return { x, y };
    }
    return null;
  };
  const area = floorCells.length;
  const plan: FloorPlan = { floor, stratum: stratumOf(floor), kind: info.kind, special: info.special, w, h, cells, entry, rocks: [], enemies: [], chests: [], ladder: null, memoryStone: null, hole: null };

  if (info.kind === 'memory') {
    plan.memoryStone = far(3);
    plan.ladder = far(4);
    return plan;
  }
  if (info.kind === 'guardian') {
    plan.ladder = null; // ворота открываются только после победы
    return plan;
  }
  const quiet = info.special === 'quiet';
  const pantry = info.special === 'pantry';
  const rockCount = quiet ? 0 : Math.round(area * (info.kind === 'crawl' ? 0.04 : 0.07));
  for (let i = 0; i < rockCount; i++) {
    const p = far(2);
    if (!p) break;
    let ore: string | null = null;
    for (const [id, ch] of rules.ores) if (!ore && r.next() < ch) ore = id;
    plan.rocks.push({ ...p, ore });
  }
  const total = rules.families.reduce((n, [, wgt]) => n + wgt, 0);
  const pick = () => {
    let x = r.next() * total;
    for (const [id, wgt] of rules.families) if ((x -= wgt) <= 0) return id;
    return rules.families[0][0];
  };
  const enemyCount = quiet || pantry ? 0 : info.special === 'nest' ? between(r, 10, 16) : info.kind === 'crawl' ? between(r, 1, 3) : info.kind === 'hall' ? between(r, 8, 14) : between(r, 4, 8);
  const nestFamily = info.special === 'nest' ? pick() : null;
  for (let i = 0; i < enemyCount; i++) {
    const p = far(6);
    if (!p) break;
    plan.enemies.push({ ...p, family: nestFamily ?? pick() });
  }
  const chestCount = pantry ? between(r, 3, 5) : info.kind === 'hall' ? between(r, 1, 3) : r.next() < 0.15 ? 1 : 0;
  for (let i = 0; i < chestCount; i++) {
    const p = far(5);
    if (p) plan.chests.push(p);
  }
  // Тихая комната и кладовая: лестница видна сразу.
  if (quiet || pantry || plan.rocks.length === 0) plan.ladder = far(5);
  // Провал вниз — редкий риск.
  if (!quiet && r.next() < 0.08 && floor % STRATUM_SIZE < STRATUM_SIZE - 6) {
    const p = far(4);
    if (p) plan.hole = { ...p, depth: between(r, 3, 5) };
  }
  return plan;
}

/**
 * Лестница под камнем (DUNGEON.md §3.3): чем больше камней разбито, тем выше шанс;
 * последний камень открывает её наверняка — этаж нельзя «перебрать» и остаться без выхода.
 */
export function ladderUnderRock(broken: number, total: number, roll: number): boolean {
  if (total <= 0) return true;
  const left = total - broken;
  if (left <= 0) return true;
  const base = 0.02 + 0.5 * (broken / total) ** 2;
  return roll < Math.max(base, 1 / (left + 1));
}

/** Можно ли пройти к стражу: все четыре чаши полны (DUNGEON.md §9). */
export function gateOpen(bowls: { need: number; given: number }[]): boolean {
  return bowls.length === 4 && bowls.every((b) => b.given >= b.need);
}
