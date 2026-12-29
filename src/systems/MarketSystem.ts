/**
 * 0.7.15: живая экономика долины.
 *
 * 1. Спрос недели. Каждую неделю (дни 1–7, 8–14… сезона) скупщики из Валемонта
 *    просят два урожая текущего сезона дороже (+50%), а один в переизбытке (−25%).
 *    Выбор детерминирован семенем мира и номером недели — сохранения его не хранят.
 *    Спрос виден в утренней сводке, в лавке семян (у семян нужного урожая) и в ящике продажи.
 * 2. Мельница (после «Тропы» и набора «Мельница» в Книге общины): зерно → мука за ночь.
 *    Мука стоит дороже зерна, её любит Сандра.
 */
import type { PriceModifier } from './EconomySystem';

export interface MarketData {
  version: number;
  weekly: { boost: number; count: number; glut: number };
  /** Урожаи, которые никогда не попадают в спрос (подарочные, редкие). */
  exclude?: string[];
  mill?: MillData;
}

export interface MillData {
  /** Флаг, с которого мельница работает. */
  openFlag: string;
  /** Сколько единиц зерна за один заход. */
  capacity: number;
  /** С этим флагом (починены крылья) вместимость больше. */
  capacityFlag?: string;
  capacityUpgraded?: number;
  recipes: { input: string; output: string; ratio: number }[];
}

export interface WeekMarket {
  week: number;
  up: string[];
  down: string | null;
  /** Последний день недели (включительно). */
  untilDay: number;
}

export interface MarketDeps {
  seed: () => number;
  today: () => number;
  /** Сезон этого сквозного дня (спрос считается по сезону дня продажи, а не по сегодняшнему). */
  seasonOf: (day: number) => string;
  /** Урожаи сезона: id предмета урожая. */
  seasonCrops: (season: string) => string[];
  itemName: (id: string) => string;
}

function roll(seed: number, n: number): number {
  let h = (seed ^ Math.imul(n + 7919, 2654435761)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const weekOf = (totalDay: number): number => Math.floor((Math.max(1, totalDay) - 1) / 7);

export class MarketSystem {
  constructor(
    readonly data: MarketData,
    private readonly deps: MarketDeps,
  ) {}

  /** Спрос недели, в которую входит этот день. */
  week(day = this.deps.today()): WeekMarket {
    const week = weekOf(day);
    const untilDay = week * 7 + 7;
    const pool = [...new Set(this.deps.seasonCrops(this.deps.seasonOf(day)))].filter((id) => !this.data.exclude?.includes(id)).sort();
    // Перемешать детерминированно (Фишер — Йетс на семени недели).
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(roll(this.deps.seed(), week * 31 + i) * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const up = pool.slice(0, Math.min(this.data.weekly.count, Math.max(0, pool.length - 1)));
    const down = pool.length > up.length ? pool[up.length] : null;
    return { week, up, down, untilDay };
  }

  /** Модификаторы цен для PriceList. */
  modifiers(day = this.deps.today()): PriceModifier[] {
    const w = this.week(day);
    const out: PriceModifier[] = w.up.map((itemId) => ({ itemId, multiplier: this.data.weekly.boost, reason: 'спрос недели', untilDay: w.untilDay }));
    if (w.down) out.push({ itemId: w.down, multiplier: this.data.weekly.glut, reason: 'переизбыток', untilDay: w.untilDay });
    return out;
  }

  /** Множитель спроса для предмета сегодня (1 — обычная цена). */
  multiplier(itemId: string, day = this.deps.today()): number {
    const w = this.week(day);
    if (w.up.includes(itemId)) return this.data.weekly.boost;
    if (w.down === itemId) return this.data.weekly.glut;
    return 1;
  }

  /** Строка для утренней сводки. */
  line(day = this.deps.today()): string | null {
    const w = this.week(day);
    if (!w.up.length) return null;
    const pct = (m: number) => `${m > 1 ? '+' : '−'}${Math.round(Math.abs(m - 1) * 100)}%`;
    const names = w.up.map((id) => this.deps.itemName(id).toLowerCase()).join(' и ');
    const left = w.untilDay - day;
    const when = left === 0 ? 'последний день' : `ещё ${left + 1} дн.`;
    let s = `Скупщики из Валемонта: ${names} ${pct(this.data.weekly.boost)} (${when})`;
    if (w.down) s += `, ${this.deps.itemName(w.down).toLowerCase()} в переизбытке ${pct(this.data.weekly.glut)}`;
    return `${s}.`;
  }
}

// ---------------------------------------------------------------- Мельница

export interface MillJob {
  input: string;
  output: string;
  qty: number;
  readyDay: number;
}

export interface MillState {
  jobs: MillJob[];
  total: number;
}

export interface MillDeps {
  today: () => number;
  flag: (k: string) => unknown;
  count: (id: string) => number;
  take: (id: string, qty: number) => boolean;
  /** Положить в сумку; возвращает, сколько не влезло. */
  give: (id: string, qty: number) => number;
}

export class MillSystem {
  state: MillState = { jobs: [], total: 0 };

  constructor(
    readonly data: MillData,
    private readonly deps: MillDeps,
  ) {}

  get open(): boolean {
    return Boolean(this.deps.flag(this.data.openFlag));
  }

  capacity(): number {
    const d = this.data;
    return d.capacityFlag && this.deps.flag(d.capacityFlag) ? (d.capacityUpgraded ?? d.capacity) : d.capacity;
  }

  /** Сколько ещё можно засыпать сегодня. */
  room(): number {
    const today = this.deps.today();
    const busy = this.state.jobs.filter((j) => j.readyDay > today).reduce((n, j) => n + j.qty, 0);
    return Math.max(0, this.capacity() - busy);
  }

  /** Засыпать зерно: готово к следующему утру. */
  grind(input: string, qty: number): { ok: true; qty: number } | { ok: false; reason: 'closed' | 'recipe' | 'none' | 'full' } {
    if (!this.open) return { ok: false, reason: 'closed' };
    const r = this.data.recipes.find((x) => x.input === input);
    if (!r) return { ok: false, reason: 'recipe' };
    const n = Math.min(qty, this.deps.count(input), this.room());
    if (n <= 0) return { ok: false, reason: this.room() <= 0 ? 'full' : 'none' };
    if (!this.deps.take(input, n)) return { ok: false, reason: 'none' };
    this.state.jobs.push({ input, output: r.output, qty: n * r.ratio, readyDay: this.deps.today() + 1 });
    return { ok: true, qty: n };
  }

  ready(): MillJob[] {
    const today = this.deps.today();
    return this.state.jobs.filter((j) => j.readyDay <= today);
  }

  /** Забрать готовую муку (сколько влезло в сумку). */
  collect(): { output: string; qty: number }[] {
    const out: { output: string; qty: number }[] = [];
    for (const j of this.ready()) {
      const left = this.deps.give(j.output, j.qty);
      const got = j.qty - left;
      if (got > 0) out.push({ output: j.output, qty: got });
      this.state.total += got;
      j.qty = left;
    }
    this.state.jobs = this.state.jobs.filter((j) => j.qty > 0);
    return out;
  }

  serialize(): MillState {
    return JSON.parse(JSON.stringify(this.state));
  }

  deserialize(s: Partial<MillState> | undefined): void {
    this.state = { jobs: (s?.jobs ?? []).map((j) => ({ ...j })), total: s?.total ?? 0 };
  }

  reset(): void {
    this.state = { jobs: [], total: 0 };
  }
}
