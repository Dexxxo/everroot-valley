/**
 * Общий жизненный цикл объектов мира: деревья (лесозаготовка), камни и сорняки (добыча).
 * Одно состояние в WorldState, одни подбираемые предметы на земле для дров, камня, кварца
 * и волокна. Отдельных систем на каждый ресурс нет: вид объекта задаётся данными.
 *
 * Деревья:
 *
 *   standing → (удары топора, hp) → felled: пень + лежащий ствол → ствол разрублен (дрова на
 *   землю) → пень выкорчеван (дрова на землю) → место свободно.
 *
 * Состояние — в WorldState (переопределение объекта карты `data.forestry`), поэтому переживает
 * выход с карты, сон и сохранение. Отображение строится из состояния. Падение — только
 * анимация сцены: логически дерево уже повалено, поэтому загрузка «во время падения» сразу
 * показывает пень и ствол, без повторных наград. Награды — подбираемые предметы на земле
 * (`pickups`), создаются ровно один раз и не теряются при полной сумке.
 */
import type { Box } from '../data/types';
import type { WorldState } from '../core/WorldState';
import { hashRoll } from './FarmingSystem';

export type FallDir = 'left' | 'right' | 'up' | 'down' | 'collapse';

export interface SpeciesConfig {
  /** Ударов до падения. */
  hp: number;
  /** Ударов, чтобы разрубить ствол, и сколько дров с него. */
  logHp: number;
  logWood: number;
  /** Ударов, чтобы выкорчевать пень, и сколько дров с него. */
  stumpHp: number;
  stumpWood: number;
  /** Кадры листа veg.tree_lifecycle. */
  frames: { stump: number; horizontal: number; vertical: number; winterStump: number };
}

export interface WorldObjectsConfig {
  /** Лист кадров пня, ствола, дров и щепок. */
  atlas: string;
  frames: { woodPickup: number; woodChips: number; winterHorizontal: number; winterVertical: number };
  rewardItem: string;
  fallDurationMs: number;
  /** Карты, где дерево можно рубить (в городе деревья под защитой). */
  maps: string[];
  species: Record<string, SpeciesConfig>;
  /** Размер ствола на земле (px): длина вдоль падения и толщина. */
  /** visual — видимая длина рисунка ствола (по горизонтали и стоя), px на экране. */
  log: { length: number; thickness: number; visual?: { horizontal: number; vertical: number } };
  stump: { w: number; h: number };
  /**
   * Масштаб рисунков пня, ствола и дров из атласа жизненного цикла. Атлас нарисован крупнее
   * самих деревьев (бревно 18–20 px при стволе 7–8 px), поэтому до перерисовки — 0.5:
   * толщина бревна совпадает со стволом, пень — с основанием дерева.
   */
  partScale?: number;
  /** Камни и сорняки (добыча): тот же модуль, те же подбираемые предметы. */
  resources?: ResourcesConfig;
  planting?: {
    species: Record<string, { item: string; days: number; frame: number }>;
    spacing: number;
    weedRegrowDays: number;
  };
}

export interface ResourceKind {
  /** Успешных ударов до разрушения. */
  hp: number;
  /** Кадр повреждения по числу полученных ударов (1-й удар → [0], …). */
  damageFrames?: number[];
  /** Кадр краткой вспышки при ударе (мелкая трещина). */
  impactFrame?: number;
  /** Кадр разрушения (осыпь), показывается при распаде. */
  rubbleFrame?: number;
  /** Сорняки: стерня по сезону (весна, лето, осень, зима). */
  cutFramesBySeason?: number[];
  /** Звук удара. */
  sfx: string;
}

export interface ResourcesConfig {
  atlas: string;
  /** Карты, где объекты разрушаются по циклу (иначе — прежняя расчистка). */
  maps: string[];
  chipFrame: number;
  /** Кадр предмета на земле: item → кадр атласа ресурсов. */
  pickupFrames: Record<string, number>;
  kinds: Record<string, ResourceKind>;
}

/** Награда объекта: предмет, количество, шанс (нет — всегда). */
export interface Reward {
  item: string;
  qty: number;
  chance?: number;
}

/** Срезанные сорняки: стерня до конца дня, без коллизии и наград. */
export interface Stubble {
  id: string;
  mapId: string;
  x: number;
  y: number;
  frame: number;
  day: number;
}

export interface TreeState {
  hp: number;
  felled?: boolean;
  dir?: FallDir;
  /** Точка ствола (центр низа) и его коробка коллизии. */
  log?: { x: number; y: number; box: Box; hp: number; cleared?: boolean };
  stump?: { hp: number; cleared?: boolean };
  /** Сезон падения — для зимнего вида ствола. */
  season?: string;
}

export interface PlantedTree {
  id: string;
  mapId: string;
  entity: string;
  x: number;
  y: number;
  plantedDay: number;
}
export type GrowthStage = 'seedling' | 'sapling' | 'mature';

/** 28-day seasons: age is counted in warm days; winter pauses the clock. */
export function warmGrowthDays(start: number, today: number, cap: number): number {
  let age = 0;
  for (let d = start; d < today && age < cap; d++) if (Math.floor((d - 1) / 28) % 4 !== 3) age++;
  return age;
}

export interface Pickup {
  id: string;
  mapId: string;
  item: string;
  qty: number;
  x: number;
  y: number;
}

export type HitResult =
  | { kind: 'none' }
  | { kind: 'damaged'; part: 'tree' | 'log' | 'stump'; hp: number; max: number }
  | { kind: 'felled'; dir: FallDir }
  | { kind: 'cleared'; part: 'log' | 'stump'; pickup: Pickup; treeGone: boolean; extraPickups?: Pickup[] }
  | { kind: 'broken'; hp: number; pickups: Pickup[]; stubble?: Stubble };

const PICKUPS_KEY = '__world_pickups';
const STUBBLE_KEY = '__world_stubble';
const PLANTINGS_KEY = '__world_plantings';

export interface LifecycleDeps {
  /** Награды объекта (из данных инструмента: yield и bonusYield). */
  rewards: (defId: string) => Reward[];
  /** Зерно мира: бонус (кварц) считается один раз на объект и не перебрасывается. */
  seed: () => number;
}

export class WorldObjectLifecycle {
  constructor(
    readonly config: WorldObjectsConfig,
    private readonly world: WorldState,
    private readonly deps: LifecycleDeps = { rewards: () => [], seed: () => 0 },
  ) {}

  species(defId: string): SpeciesConfig | undefined {
    return this.config.species[defId];
  }

  /** Дерево этого вида на этой карте рубится по жизненному циклу. */
  isChoppable(defId: string, mapId: string): boolean {
    return !!this.species(defId) && this.config.maps.includes(mapId);
  }

  state(id: string, defId: string): TreeState {
    const s = this.world.getEntityOverride(id)?.data?.forestry as TreeState | undefined;
    return s ? structuredClone(s) : { hp: this.species(defId)?.hp ?? 1 };
  }

  /**
   * Ствол, лежащий с прежней геометрией (до исправления масштаба), переносится в нынешнюю:
   * положение выводится из пня и направления падения. Один раз, состояние сохраняется.
   */
  fitLog(id: string, defId: string, x: number, y: number): void {
    const st = this.state(id, defId);
    if (!st.felled || !st.log || st.log.cleared || !st.dir) return;
    const place = this.logPlacement(x, y, st.dir);
    const b = st.log.box;
    if (b.x === place.box.x && b.y === place.box.y && b.w === place.box.w && b.h === place.box.h && st.log.x === place.x && st.log.y === place.y) return;
    this.save(id, { ...st, log: { ...st.log, ...place } });
  }

  private save(id: string, s: TreeState): void {
    this.world.updateEntity(id, { data: { forestry: s } });
  }

  /** All dynamic trees are persisted separately from the original Tiled map. */
  plantedTrees(mapId?: string): PlantedTree[] {
    const list = (this.world.getEntityOverride(PLANTINGS_KEY)?.data?.list as PlantedTree[] | undefined) ?? [];
    return list.filter(t => (!mapId || t.mapId === mapId) && !this.world.getEntityOverride(t.id)?.removed).map(t => ({ ...t }));
  }

  plantingSpecies(item: string): string | undefined {
    return Object.entries(this.config.planting?.species ?? {}).find(([, value]) => value.item === item)?.[0];
  }

  plantedTree(id: string): PlantedTree | undefined {
    return this.plantedTrees().find(t => t.id === id);
  }

  growthStage(id: string, today: number): GrowthStage {
    const t = this.plantedTree(id);
    const cfg = t && this.config.planting?.species[t.entity];
    if (!t || !cfg) return 'mature';
    const age = warmGrowthDays(t.plantedDay, today, cfg.days);
    return age >= cfg.days ? 'mature' : age >= Math.ceil(cfg.days / 3) ? 'sapling' : 'seedling';
  }

  /** Checks and consumes the exact selected sapling only after the plot is legal. */
  plantTree(item: string, mapId: string, x: number, y: number, today: number, available: () => boolean, consume: () => boolean): PlantedTree | null {
    const cfg = this.config.planting;
    const def = this.plantingSpecies(item);
    if (!cfg || !def || !this.isChoppable(def, mapId) || !Number.isFinite(x) || !Number.isFinite(y) ||
        !Number.isInteger(today) || today < 1 || Math.floor((today - 1) / 28) % 4 === 3) return null;
    const all = this.plantedTrees();
    if (all.some(t => t.mapId === mapId && Math.hypot(t.x - x, t.y - y) < cfg.spacing) || !available() || !consume()) return null;
    const previous = this.world.getEntityOverride(PLANTINGS_KEY)?.data?.next as number | undefined;
    const next = (previous ?? 0) + 1;
    const t: PlantedTree = { id: `planted:${next}`, mapId, entity: def, x, y, plantedDay: today };
    this.world.updateEntity(PLANTINGS_KEY, { data: { list: [...all, t], next } });
    return { ...t };
  }

  /** A young tree can be lifted with the axe; its sapling is returned as a pickup. */
  removeYoung(id: string, today: number): Pickup | null {
    const t = this.plantedTree(id);
    const cfg = t && this.config.planting?.species[t.entity];
    if (!t || !cfg || this.growthStage(id, today) === 'mature') return null;
    this.world.updateEntity(id, { removed: true });
    return this.addPickup({ id: `${id}#sapling`, mapId: t.mapId, item: cfg.item, qty: 1, x: t.x, y: t.y });
  }

  /** A cut weed can regrow only at its old spot and after the prior loot was collected. */
  /** Older saves did not store a cut date: start a fresh cooldown on first farm visit. */
  scheduleOldWeed(id: string, today: number): void {
    const ov = this.world.getEntityOverride(id);
    const life = ov?.data?.life as { hits?: number; clearedDay?: number } | undefined;
    if (ov?.removed && life?.clearedDay === undefined && this.config.planting)
      this.world.updateEntity(id, { data: { life: { hits: life?.hits ?? 1, cleared: true, clearedDay: today } } });
  }

  canRegrowWeed(id: string, today: number): boolean {
    const days = this.config.planting?.weedRegrowDays;
    const ov = this.world.getEntityOverride(id);
    const cut = (ov?.data?.life as { clearedDay?: number } | undefined)?.clearedDay;
    return !!days && !!ov?.removed && cut !== undefined && Number.isInteger(cut) && cut >= 1 && today >= cut &&
      Math.floor((today - 1) / 28) % 4 !== 3 && warmGrowthDays(cut, today, days) >= days &&
      !this.pickups().some(p => p.id === `${id}#item.fiber`);
  }

  regrowWeed(id: string, today: number, available: () => boolean): boolean {
    if (!this.canRegrowWeed(id, today) || !available()) return false;
    this.world.updateEntity(id, { removed: false, data: { life: { hits: 0 } } });
    return true;
  }

  /** Коробка пня в мире (центр — точка дерева). */
  stumpBox(x: number, y: number): Box {
    const { w, h } = this.config.stump;
    return { x: x - w / 2, y: y - h, w, h };
  }

  /** Где ляжет ствол при падении в направлении dir (точка привязки и коробка). */
  logPlacement(x: number, y: number, dir: FallDir): { x: number; y: number; box: Box } {
    // Длина рисунка ствола 60 px, коллизия чуть короче (концы не цепляют героя).
    // Рисунок ствола в атласе: 60 px вдоль, 53 px стоя; на экране — с масштабом partScale.
    const { length: L, thickness: T } = this.config.log;
    const k = this.config.partScale ?? 1;
    const V = this.config.log.visual?.horizontal ?? 60 * k;
    const VV = this.config.log.visual?.vertical ?? 53 * k;
    switch (dir) {
      case 'right': {
        const cx = Math.round(x + 2 + V / 2);
        return { x: cx, y: y + 1, box: { x: cx - L / 2, y: y + 1 - T, w: L, h: T } };
      }
      case 'left': {
        const cx = Math.round(x - 2 - V / 2);
        return { x: cx, y: y + 1, box: { x: cx - L / 2, y: y + 1 - T, w: L, h: T } };
      }
      case 'down':
        return { x, y: Math.round(y + 2 + VV), box: { x: x - T / 2, y: y + 2 + (VV - L) / 2, w: T, h: L } };
      case 'up':
        return { x, y: Math.round(y - 7), box: { x: x - T / 2, y: y - 7 - VV + (VV - L) / 2, w: T, h: L } };
      default:
        // Нет места: ствол у самого пня (короткая коллизия под пнём).
        return { x, y: y + 5, box: { x: x - 8, y: y - 1, w: 16, h: 6 } };
    }
  }

  /**
   * Удар по стоящему дереву. На последнем ударе дерево сразу логически повалено: в
   * состоянии появляются пень и ствол (направление выбирает сцена — свободное место).
   */
  hitTree(id: string, defId: string, x: number, y: number, chooseDir: () => FallDir, season: string, today?: number, power = 1): HitResult {
    const sp = this.species(defId);
    if (!sp || this.world.getEntityOverride(id)?.removed || (this.plantedTree(id) && (today === undefined || this.growthStage(id, today) !== 'mature'))) return { kind: 'none' };
    const s = this.state(id, defId);
    if (s.felled) return { kind: 'none' };
    s.hp = Math.max(0, s.hp - Math.max(1, Math.floor(power)));
    if (s.hp > 0) {
      this.save(id, s);
      return { kind: 'damaged', part: 'tree', hp: s.hp, max: sp.hp };
    }
    const dir = chooseDir();
    const place = this.logPlacement(x, y, dir);
    s.felled = true;
    s.dir = dir;
    s.season = season;
    s.log = { ...place, hp: sp.logHp };
    s.stump = { hp: sp.stumpHp };
    this.save(id, s);
    return { kind: 'felled', dir };
  }

  /** Удар по стволу или пню. Последний удар — дрова на землю (ровно один раз). */
  hitPart(id: string, defId: string, part: 'log' | 'stump', x: number, y: number, mapId: string, power = 1): HitResult {
    const sp = this.species(defId);
    const s = this.state(id, defId);
    const p = part === 'log' ? s.log : s.stump;
    if (!sp || !s.felled || !p || p.cleared) return { kind: 'none' };
    p.hp = Math.max(0, p.hp - Math.max(1, Math.floor(power)));
    if (p.hp > 0) {
      this.save(id, s);
      return { kind: 'damaged', part, hp: p.hp, max: part === 'log' ? sp.logHp : sp.stumpHp };
    }
    p.cleared = true;
    const at = part === 'log' ? { x: s.log!.x, y: s.log!.y - 2 } : { x, y: y - 2 };
    const pickup = this.addPickup({
      id: `${id}#${part}-wood`,
      mapId,
      item: this.config.rewardItem,
      qty: part === 'log' ? sp.logWood : sp.stumpWood,
      ...at,
    });
    const extraPickups: Pickup[] = [];
    const planted = this.plantedTree(id);
    const seed = planted && this.config.planting?.species[defId];
    if (seed && part === 'log') extraPickups.push(this.addPickup({
      id: `${id}#sapling`, mapId, item: seed.item, qty: 1, x: at.x + 8, y: at.y + 2,
    }));
    this.save(id, s);
    const treeGone = !!(s.log?.cleared && s.stump?.cleared);
    if (treeGone) this.world.updateEntity(id, { removed: true });
    return { kind: 'cleared', part, pickup, treeGone, ...(extraPickups.length ? { extraPickups } : {}) };
  }

  // ---------- Совместимость ----------

  /**
   * Сейвы промежуточной сборки 06.6 хранили состояние в data.resource (версия 1). Переводит
   * его в общий формат один раз: удары, поваленное дерево, ствол, пень, предметы на земле.
   * Возвращает true, если объект после перевода убран с карты.
   */
  adoptLegacy(id: string, defId: string, x: number, y: number, mapId: string): boolean {
    const ov = this.world.getEntityOverride(id);
    const raw = ov?.data?.resource as
      | { version?: number; hp?: number; logHp?: number; stumpHp?: number; log?: { vertical?: boolean }; drops?: { id?: string; item?: string; quantity?: number; x?: number; y?: number }[] }
      | undefined;
    if (!raw || raw.version !== 1 || ov?.data?.legacyAdopted || ov?.removed) return false;
    const int = (v: unknown, max: number) => (Number.isInteger(v) ? Math.max(0, Math.min(max, v as number)) : 0);
    for (const d of Array.isArray(raw.drops) ? raw.drops : []) {
      if (typeof d?.id !== 'string' || typeof d.item !== 'string' || !Number.isInteger(d.quantity) || (d.quantity ?? 0) <= 0) continue;
      this.addPickup({ id: `${id}#legacy-${d.id}`, mapId, item: d.item, qty: d.quantity!, x: Number.isFinite(d.x) ? d.x! : x, y: Number.isFinite(d.y) ? d.y! : y });
    }
    const sp = this.species(defId);
    const kind = this.resourceKind(defId);
    let removed = false;
    if (sp) {
      const hp = int(raw.hp, sp.hp);
      if (hp > 0) this.save(id, { hp });
      else {
        const logHp = int(raw.logHp, sp.logHp);
        const stumpHp = int(raw.stumpHp, sp.stumpHp);
        const dir: FallDir = raw.log?.vertical ? 'down' : 'right';
        const place = this.logPlacement(x, y, dir);
        this.save(id, { hp: 0, felled: true, dir, log: { ...place, hp: logHp, cleared: logHp === 0 }, stump: { hp: stumpHp, cleared: stumpHp === 0 } });
        removed = logHp === 0 && stumpHp === 0;
      }
    } else if (kind) {
      const hp = int(raw.hp, kind.hp);
      this.world.updateEntity(id, { data: { life: { hits: kind.hp - hp, ...(hp === 0 ? { cleared: true } : {}) } } });
      removed = hp === 0;
    } else removed = int(raw.hp, 1) === 0; // ветка или старый пень
    this.world.updateEntity(id, { ...(removed ? { removed: true } : {}), data: { legacyAdopted: true } });
    return removed;
  }

  // ---------- Камни и сорняки ----------

  resourceKind(defId: string): ResourceKind | undefined {
    return this.config.resources?.kinds[defId];
  }

  /** Объект разрушается по циклу на этой карте. */
  isResource(defId: string, mapId: string): boolean {
    return !!this.resourceKind(defId) && !!this.config.resources?.maps.includes(mapId);
  }

  /** Сколько успешных ударов уже получил объект. */
  hits(id: string): number {
    return ((this.world.getEntityOverride(id)?.data?.life as { hits?: number } | undefined)?.hits ?? 0) as number;
  }

  /**
   * Удар по камню или сорняку. Последний удар атомарно: объект убран, награды лежат на
   * земле (id — объект + предмет, повтор не добавляет), бонус — по зерну мира и id объекта
   * (как раньше), у сорняка — стерня до конца дня.
   */
  hitResource(id: string, defId: string, x: number, y: number, mapId: string, seasonIndex: number, today: number, power = 1): HitResult {
    const kind = this.resourceKind(defId);
    const ov = this.world.getEntityOverride(id);
    if (!kind || ov?.removed) return { kind: 'none' };
    const hits = Math.min(kind.hp, this.hits(id) + Math.max(1, Math.floor(power)));
    if (hits < kind.hp) {
      this.world.updateEntity(id, { data: { life: { hits } } });
      return { kind: 'damaged', part: 'tree', hp: kind.hp - hits, max: kind.hp };
    }
    this.world.updateEntity(id, { removed: true, data: { life: { hits, cleared: true, ...(kind.cutFramesBySeason ? { clearedDay: today } : {}) } } });
    // 0.7.12: счётчик разбитых камней — для порога Фариса (путь Ремесла).
    if (defId.startsWith('entity.rock')) this.world.setFlag('stats.rocks_broken', Number(this.world.getFlag('stats.rocks_broken') ?? 0) + 1);
    const offsets = [
      [-5, 1],
      [6, 3],
      [0, 6],
    ];
    const pickups: Pickup[] = [];
    for (const [i, r] of this.deps.rewards(defId).entries()) {
      if (r.chance !== undefined && hashRoll(this.deps.seed(), `bonus|${id}`) >= r.chance) continue;
      const [dx, dy] = offsets[i % offsets.length];
      pickups.push(this.addPickup({ id: `${id}#${r.item}`, mapId, item: r.item, qty: r.qty, x: x + dx, y: y + dy }));
    }
    let stubble: Stubble | undefined;
    if (kind.cutFramesBySeason) {
      stubble = { id, mapId, x, y, frame: kind.cutFramesBySeason[seasonIndex % kind.cutFramesBySeason.length], day: today };
      const list = this.stubble().filter((st) => st.day >= today && st.id !== id);
      list.push(stubble);
      this.world.updateEntity(STUBBLE_KEY, { data: { list } });
    }
    return { kind: 'broken', hp: 0, pickups, stubble };
  }

  /** Стерня на карте за сегодняшний день (к следующему дню исчезает). */
  stubble(mapId?: string, today?: number): Stubble[] {
    const all = (this.world.getEntityOverride(STUBBLE_KEY)?.data?.list as Stubble[] | undefined) ?? [];
    return all.filter((st) => (!mapId || st.mapId === mapId) && (today === undefined || st.day === today));
  }

  // ---------- Подбираемые предметы ----------

  pickups(mapId?: string): Pickup[] {
    const all = ((this.world.getEntityOverride(PICKUPS_KEY)?.data?.list as Pickup[] | undefined) ?? []).map((p) => ({ ...p }));
    return mapId ? all.filter((p) => p.mapId === mapId) : all;
  }

  /** 0.7.13: находки — вчерашние на этой карте убираются (завяли), сегодняшние ложатся. */
  setForage(mapId: string, list: Pickup[]): void {
    const rest = this.pickups().filter((p) => !(p.mapId === mapId && p.id.startsWith('forage|')));
    this.setPickups([...rest, ...list]);
  }

  private setPickups(list: Pickup[]): void {
    this.world.updateEntity(PICKUPS_KEY, { data: { list } });
  }

  /** Добавить предмет на землю; повтор того же id ничего не добавляет. */
  private addPickup(p: Pickup): Pickup {
    const list = this.pickups();
    const old = list.find((x) => x.id === p.id);
    if (old) return old;
    list.push(p);
    this.setPickups(list);
    return p;
  }

  /**
   * Подобрать: в сумку уходит, сколько поместилось; остаток лежит на земле.
   * add возвращает, сколько не поместилось.
   */
  collect(pickupId: string, add: (item: string, qty: number) => number): { taken: number; left: number } {
    const list = this.pickups();
    const p = list.find((x) => x.id === pickupId);
    if (!p) return { taken: 0, left: 0 };
    const left = add(p.item, p.qty);
    const taken = p.qty - left;
    if (left <= 0) list.splice(list.indexOf(p), 1);
    else p.qty = left;
    if (taken > 0) this.setPickups(list);
    return { taken, left };
  }
}
