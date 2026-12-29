/**
 * Земледелие (этап 03): SoilSystem — состояние обработанных клеток, культуры из данных,
 * рост по завершении дня, сбор, повторное плодоношение, качество, лейка.
 *
 * Система чистая: ничего не рисует и не знает о сцене. Проверка рельефа (можно ли
 * вскопать эту клетку карты) передаётся снаружи через TerrainProbe — так система
 * тестируется без карт и одинаково работает на любой ферме.
 *
 * Хранятся только изменённые клетки (Map по ключу «карта|x,y»). Состояния обработки,
 * полива, удобрения и растения независимы: полив не трогает растение, сбор не сбрасывает
 * удобрение и вскопанность.
 */
import type { Quality } from './InventorySystem';

export interface CropStage {
  id: string;
  /** Сколько успешно политых дней длится стадия. */
  days: number;
  /** Кадр в ленте спрайта культуры. */
  frame: number;
}

export interface CropDefinition {
  id: string;
  name: string;
  seedItem: string;
  harvestItem: string;
  /** Сезоны, в которые культура растёт. Смена сезона на недопустимый — растение увядает. */
  seasons: string[];
  stages: CropStage[];
  ripeFrame: number;
  /** Кадр увядания; нет кадра — показывается развитое растение с бурым оттенком. */
  witheredFrame?: number;
  /** Повторное плодоношение: через сколько политых дней после сбора снова созреет. */
  regrowDays?: number;
  harvestQuantity?: number;
  /** Опыт фермерства за сбор. */
  harvestXp: number;
  /** Нужен ли полив созревшему растению (обычно нет). */
  ripeNeedsWater?: boolean;
  /** Ассет-лента стадий роста. */
  sprite: string;
  /** Будущее: многолетник, дерево, теплица, магическая культура. */
  kind?: 'annual' | 'perennial' | 'tree' | 'magic';
}

export interface FertilizerDefinition {
  id: string;
  item: string;
  /** Прибавка к шансам качества. */
  qualityBonus: number;
}

export interface QualityConfig {
  /** Шанс «хорошего»: base + perLevel × уровень фермерства (+ удобрение). */
  good: { base: number; perLevel: number };
  excellent: { fromLevel: number; perLevel: number };
  exceptional: { fromLevel: number; perLevel: number };
}

export interface FarmingConfig {
  /** 0.7.13: находки в лесу и на ферме (как forage в Stardew). Появляются только с готовой иконкой. */
  forage?: { maps: Record<string, [number, number]>; rainBonus?: { tag: string; mult: number }; items: { item: string; seasons: string[]; weight: number }[] };
  /** Напоминания Томаса о смене сезона (этап 06.5): одно письмо на сезон и год. */
  seasonReminders?: { dayOfSeason: number; from: string; messages: { season: string; title: string; text: string }[] };
  /** Объекты мира: деревья, камни, сорняки, предметы на земле. */
  worldObjects?: import('./WorldObjectLifecycle').WorldObjectsConfig;
  farmMaps: string[];
  /** Карты под открытым небом: дождь поливает грядки только здесь. */
  outdoorMaps: string[];
  tillableTiles: string[];
  waterTiles: string[];
  tools: { hoe: { energy: number }; wateringCan: { energy: number; capacity: number } };
  xp: { firstPlantOfCrop: number };
  quality: QualityConfig;
  fertilizers: FertilizerDefinition[];
  crops: CropDefinition[];
  /** Клипы, которых ещё нет в листе персонажа, и их совместимая замена (plant → interact). */
  animationFallbacks?: Record<string, string>;
}

export interface CropInstance {
  cropId: string;
  /** Успешно политых дней роста. */
  daysGrown: number;
  plantedDay: number;
  harvests: number;
  withered?: boolean;
}

export interface SoilCell {
  tilled: boolean;
  watered: boolean;
  fertilizer?: string;
  crop?: CropInstance;
  /** Размещённый объект (пугало, разбрызгиватель — будущие этапы). */
  object?: string;
}

export interface FarmingState {
  cells: [string, SoilCell][];
  can: { water: number; capacity: number };
  /** Культуры, которые игрок уже сажал / собирал (опыт за разнообразие выдаётся один раз). */
  planted: string[];
  harvested: string[];
}

export type FarmFail =
  | 'not_farm'
  | 'not_tillable'
  | 'blocked'
  | 'already_tilled'
  | 'not_tilled'
  | 'already_watered'
  | 'can_empty'
  | 'occupied'
  | 'wrong_season'
  | 'unknown_seed'
  | 'no_crop'
  | 'not_ripe'
  | 'withered';

export type FarmResult<T = object> = ({ ok: true } & T) | { ok: false; reason: FarmFail };

/** Проверка рельефа клетки: тайл карты, препятствия, вода. Предоставляется сценой. */
export interface TerrainProbe {
  tillable(mapId: string, x: number, y: number): boolean;
  blocked(mapId: string, x: number, y: number): boolean;
}

export interface DayGrowthReport {
  grew: number;
  ripened: number;
  waitingForWater: number;
  withered: number;
}

const key = (mapId: string, x: number, y: number) => `${mapId}|${x},${y}`;
export const parseKey = (k: string): { mapId: string; x: number; y: number } => {
  const [mapId, xy] = k.split('|');
  const [x, y] = xy.split(',').map(Number);
  return { mapId, x, y };
};

export class FarmingSystem {
  private cells = new Map<string, SoilCell>();
  private readonly cropsById = new Map<string, CropDefinition>();
  private readonly cropsBySeed = new Map<string, CropDefinition>();
  can = { water: 0, capacity: 0 };
  private planted = new Set<string>();
  private harvested = new Set<string>();

  constructor(readonly config: FarmingConfig) {
    for (const c of config.crops) {
      if (this.cropsById.has(c.id)) throw new Error(`Повторный id культуры: ${c.id}`);
      if (!c.stages.length) throw new Error(`У культуры ${c.id} нет стадий`);
      this.cropsById.set(c.id, c);
      this.cropsBySeed.set(c.seedItem, c);
    }
    this.reset();
  }

  // ---------- Определения ----------

  crop(id: string): CropDefinition | undefined {
    return this.cropsById.get(id);
  }

  cropForSeed(itemId: string): CropDefinition | undefined {
    return this.cropsBySeed.get(itemId);
  }

  /** Полный срок роста до первого урожая (сумма стадий). */
  growDays(c: CropDefinition): number {
    return c.stages.reduce((s, st) => s + st.days, 0);
  }

  /**
   * Сколько дней, считая сегодняшний посев, культура ещё может расти до смены на
   * неподходящий сезон — с учётом следующих разрешённых сезонов подряд (кукуруза лето→осень,
   * горох весна→лето). Посадка в день d при поливе каждый день созреет на d + growDays.
   */
  daysAvailable(c: CropDefinition, season: string, day: number, daysPerSeason = 28): number {
    const order = ['spring', 'summer', 'autumn', 'winter'];
    if (!c.seasons.includes(season)) return 0;
    let total = daysPerSeason - day;
    let i = order.indexOf(season);
    for (let k = 0; k < 3; k++) {
      i = (i + 1) % 4;
      if (!c.seasons.includes(order[i])) break;
      total += daysPerSeason;
    }
    return total;
  }

  isFarmMap(mapId: string): boolean {
    return this.config.farmMaps.includes(mapId);
  }

  // ---------- Клетки ----------

  cell(mapId: string, x: number, y: number): SoilCell | undefined {
    return this.cells.get(key(mapId, x, y));
  }

  cellsOn(mapId: string): { x: number; y: number; cell: SoilCell }[] {
    const out: { x: number; y: number; cell: SoilCell }[] = [];
    for (const [k, cell] of this.cells) {
      const p = parseKey(k);
      if (p.mapId === mapId) out.push({ x: p.x, y: p.y, cell });
    }
    return out;
  }

  get cellCount(): number {
    return this.cells.size;
  }

  private put(mapId: string, x: number, y: number, cell: SoilCell): void {
    const k = key(mapId, x, y);
    if (!cell.tilled && !cell.crop && !cell.fertilizer && !cell.object) this.cells.delete(k);
    else this.cells.set(k, cell);
  }

  // ---------- Мотыга ----------

  canTill(mapId: string, x: number, y: number, terrain: TerrainProbe): FarmResult {
    if (!this.isFarmMap(mapId)) return { ok: false, reason: 'not_farm' };
    const c = this.cell(mapId, x, y);
    if (c?.tilled) return { ok: false, reason: 'already_tilled' };
    if (!terrain.tillable(mapId, x, y)) return { ok: false, reason: 'not_tillable' };
    if (terrain.blocked(mapId, x, y)) return { ok: false, reason: 'blocked' };
    return { ok: true };
  }

  till(mapId: string, x: number, y: number, terrain: TerrainProbe): FarmResult {
    const check = this.canTill(mapId, x, y, terrain);
    if (!check.ok) return check;
    const c = this.cell(mapId, x, y) ?? { tilled: false, watered: false };
    this.put(mapId, x, y, { ...c, tilled: true });
    return { ok: true };
  }

  /** Увядшее растение убирается мотыгой или косой; вскопанность и удобрение сохраняются. */
  clearWithered(mapId: string, x: number, y: number): boolean {
    const c = this.cell(mapId, x, y);
    if (!c?.crop?.withered) return false;
    this.put(mapId, x, y, { ...c, crop: undefined });
    return true;
  }

  // ---------- Лейка ----------

  canWater(mapId: string, x: number, y: number): FarmResult {
    const c = this.cell(mapId, x, y);
    if (!c?.tilled) return { ok: false, reason: 'not_tilled' };
    if (c.watered) return { ok: false, reason: 'already_watered' };
    if (this.can.water <= 0) return { ok: false, reason: 'can_empty' };
    return { ok: true };
  }

  water(mapId: string, x: number, y: number): FarmResult {
    const check = this.canWater(mapId, x, y);
    if (!check.ok) return check;
    const c = this.cell(mapId, x, y)!;
    this.put(mapId, x, y, { ...c, watered: true });
    this.can.water -= 1;
    return { ok: true };
  }

  refill(): number {
    const added = this.can.capacity - this.can.water;
    this.can.water = this.can.capacity;
    return added;
  }

  // ---------- Посадка ----------

  canPlant(mapId: string, x: number, y: number, seedItem: string, season: string): FarmResult<{ crop: CropDefinition }> {
    const crop = this.cropForSeed(seedItem);
    if (!crop) return { ok: false, reason: 'unknown_seed' };
    const c = this.cell(mapId, x, y);
    if (!c?.tilled) return { ok: false, reason: 'not_tilled' };
    if (c.crop) return { ok: false, reason: 'occupied' };
    if (!crop.seasons.includes(season)) return { ok: false, reason: 'wrong_season' };
    return { ok: true, crop };
  }

  /** Посадить. Возвращает firstOfCrop — впервые ли игрок сажает эту культуру (опыт один раз). */
  plant(mapId: string, x: number, y: number, seedItem: string, season: string, day: number): FarmResult<{ crop: CropDefinition; firstOfCrop: boolean }> {
    const check = this.canPlant(mapId, x, y, seedItem, season);
    if (!check.ok) return check;
    const c = this.cell(mapId, x, y)!;
    this.put(mapId, x, y, { ...c, crop: { cropId: check.crop.id, daysGrown: 0, plantedDay: day, harvests: 0 } });
    const firstOfCrop = !this.planted.has(check.crop.id);
    this.planted.add(check.crop.id);
    return { ok: true, crop: check.crop, firstOfCrop };
  }

  /** Удобрение кладётся в вскопанную землю до посадки (как в Stardew Valley). */
  fertilize(mapId: string, x: number, y: number, fertilizerId: string): FarmResult {
    const c = this.cell(mapId, x, y);
    if (!c?.tilled) return { ok: false, reason: 'not_tilled' };
    if (c.fertilizer || (c.crop && c.crop.daysGrown > 0)) return { ok: false, reason: 'occupied' };
    this.put(mapId, x, y, { ...c, fertilizer: fertilizerId });
    return { ok: true };
  }

  // ---------- Рост ----------

  isRipe(inst: CropInstance): boolean {
    const crop = this.crop(inst.cropId);
    return !!crop && !inst.withered && inst.daysGrown >= this.growDays(crop);
  }

  /** Индекс стадии и кадр спрайта для текущего состояния растения. */
  visual(inst: CropInstance): { stage: string; frame: number } {
    const crop = this.crop(inst.cropId);
    if (!crop) return { stage: 'unknown', frame: 0 };
    if (inst.withered) return { stage: 'withered', frame: crop.witheredFrame ?? crop.stages[crop.stages.length - 1].frame };
    if (this.isRipe(inst)) return { stage: 'ripe', frame: crop.ripeFrame };
    let acc = 0;
    for (const st of crop.stages) {
      acc += st.days;
      if (inst.daysGrown < acc) return { stage: st.id, frame: st.frame };
    }
    return { stage: 'ripe', frame: crop.ripeFrame };
  }

  /**
   * Рост за завершившийся день: растение, политое сегодня, получает день роста.
   * Без полива рост стоит, растение не гибнет. Созревшее растение ждёт сбора.
   */
  growDay(): DayGrowthReport {
    const r: DayGrowthReport = { grew: 0, ripened: 0, waitingForWater: 0, withered: 0 };
    for (const c of this.cells.values()) {
      const inst = c.crop;
      if (!inst || inst.withered) continue;
      const crop = this.crop(inst.cropId);
      if (!crop) continue;
      if (this.isRipe(inst)) continue;
      if (!c.watered) {
        r.waitingForWater++;
        continue;
      }
      inst.daysGrown += 1;
      r.grew++;
      if (this.isRipe(inst)) r.ripened++;
    }
    return r;
  }

  /** Новый сезон: культуры, которым он не подходит, увядают. */
  applySeason(season: string): number {
    let n = 0;
    for (const c of this.cells.values()) {
      const inst = c.crop;
      if (!inst || inst.withered) continue;
      const crop = this.crop(inst.cropId);
      if (crop && !crop.seasons.includes(season)) {
        inst.withered = true;
        n++;
      }
    }
    return n;
  }

  /** Утро: вчерашний полив высыхает. */
  dryAll(): void {
    for (const c of this.cells.values()) c.watered = false;
  }

  /** Дождь поливает вскопанные клетки на картах под открытым небом. */
  rainWater(): number {
    let n = 0;
    for (const [k, c] of this.cells) {
      if (!c.tilled || c.watered) continue;
      if (!this.config.outdoorMaps.includes(parseKey(k).mapId)) continue;
      c.watered = true;
      n++;
    }
    return n;
  }

  // ---------- Сбор ----------

  /** Что даст сбор (без изменений) — чтобы заранее проверить место в сумке. */
  peekHarvest(mapId: string, x: number, y: number): FarmResult<{ crop: CropDefinition; itemId: string; quantity: number }> {
    const c = this.cell(mapId, x, y);
    const inst = c?.crop;
    if (!inst) return { ok: false, reason: 'no_crop' };
    if (inst.withered) return { ok: false, reason: 'withered' };
    const crop = this.crop(inst.cropId);
    if (!crop || !this.isRipe(inst)) return { ok: false, reason: 'not_ripe' };
    return { ok: true, crop, itemId: crop.harvestItem, quantity: crop.harvestQuantity ?? 1 };
  }

  /**
   * Собрать урожай. Повторно плодоносящие откатываются на regrowDays назад,
   * остальные освобождают клетку. Вскопанность и удобрение сохраняются.
   */
  harvest(mapId: string, x: number, y: number): FarmResult<{ crop: CropDefinition; itemId: string; quantity: number; firstOfCrop: boolean; fertilizer?: string }> {
    const peek = this.peekHarvest(mapId, x, y);
    if (!peek.ok) return peek;
    const c = this.cell(mapId, x, y)!;
    const inst = c.crop!;
    const crop = peek.crop;
    if (crop.regrowDays) {
      inst.daysGrown = Math.max(0, this.growDays(crop) - crop.regrowDays);
      inst.harvests += 1;
      this.put(mapId, x, y, { ...c, crop: inst });
    } else {
      this.put(mapId, x, y, { ...c, crop: undefined });
    }
    const firstOfCrop = !this.harvested.has(crop.id);
    this.harvested.add(crop.id);
    return { ...peek, firstOfCrop, fertilizer: c.fertilizer };
  }

  /**
   * Качество урожая: навык, удобрение и ограниченная воспроизводимая случайность.
   * roll — детерминированное число 0..1 (seed мира + клетка + день), поэтому
   * перезагрузка не меняет результат.
   */
  rollQuality(farmingLevel: number, fertilizer: string | undefined, roll: number): Quality {
    const q = this.config.quality;
    const bonus = this.config.fertilizers.find((f) => f.id === fertilizer)?.qualityBonus ?? 0;
    const exceptional = farmingLevel >= q.exceptional.fromLevel ? (farmingLevel - q.exceptional.fromLevel + 1) * q.exceptional.perLevel + bonus / 4 : 0;
    const excellent = farmingLevel >= q.excellent.fromLevel ? (farmingLevel - q.excellent.fromLevel + 1) * q.excellent.perLevel + bonus / 2 : 0;
    const good = q.good.base + q.good.perLevel * farmingLevel + bonus;
    if (roll < exceptional) return 3;
    if (roll < exceptional + excellent) return 2;
    if (roll < exceptional + excellent + good) return 1;
    return 0;
  }

  // ---------- Сохранение ----------

  serialize(): FarmingState {
    return {
      cells: [...this.cells].map(([k, c]) => [k, { ...c, crop: c.crop ? { ...c.crop } : undefined }]),
      can: { ...this.can },
      planted: [...this.planted],
      harvested: [...this.harvested],
    };
  }

  deserialize(s: FarmingState): void {
    this.cells = new Map((s.cells ?? []).map(([k, c]) => [k, { ...c, crop: c.crop ? { ...c.crop } : undefined }]));
    const cap = this.config.tools.wateringCan.capacity;
    this.can = { capacity: Math.max(cap, s.can?.capacity ?? cap), water: Math.min(s.can?.water ?? cap, Math.max(cap, s.can?.capacity ?? cap)) };
    this.planted = new Set(s.planted ?? []);
    this.harvested = new Set(s.harvested ?? []);
  }

  reset(): void {
    this.cells.clear();
    const cap = this.config.tools.wateringCan.capacity;
    this.can = { water: cap, capacity: cap };
    this.planted.clear();
    this.harvested.clear();
  }
}

/** Детерминированное число 0..1 из seed и строки (качество, погода, события). */
export function hashRoll(seed: number, text: string): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 2654435761) >>> 0;
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
  return (h % 100000) / 100000;
}

/**
 * Автотайлы грядок: маска соседей N=1, E=2, S=4, W=8 → номер варианта 0..15.
 * Одна клетка, края, углы, полосы и сплошные участки получаются из одного набора 4×4.
 */
export function soilMask(isTilled: (x: number, y: number) => boolean, x: number, y: number): number {
  return (isTilled(x, y - 1) ? 1 : 0) | (isTilled(x + 1, y) ? 2 : 0) | (isTilled(x, y + 1) ? 4 : 0) | (isTilled(x - 1, y) ? 8 : 0);
}
