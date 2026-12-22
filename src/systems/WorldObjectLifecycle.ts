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
  log: { length: number; thickness: number };
  stump: { w: number; h: number };
  /** Камни и сорняки (добыча): тот же модуль, те же подбираемые предметы. */
  resources?: ResourcesConfig;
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
  | { kind: 'cleared'; part: 'log' | 'stump'; pickup: Pickup; treeGone: boolean }
  | { kind: 'broken'; hp: number; pickups: Pickup[]; stubble?: Stubble };

const PICKUPS_KEY = '__world_pickups';
const STUBBLE_KEY = '__world_stubble';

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

  private save(id: string, s: TreeState): void {
    this.world.updateEntity(id, { data: { forestry: s } });
  }

  /** Коробка пня в мире (центр — точка дерева). */
  stumpBox(x: number, y: number): Box {
    const { w, h } = this.config.stump;
    return { x: x - w / 2, y: y - h, w, h };
  }

  /** Где ляжет ствол при падении в направлении dir (точка привязки и коробка). */
  logPlacement(x: number, y: number, dir: FallDir): { x: number; y: number; box: Box } {
    // Длина рисунка ствола 60 px, коллизия чуть короче (концы не цепляют героя).
    const { length: L, thickness: T } = this.config.log;
    const V = 60;
    switch (dir) {
      case 'right': {
        const cx = x + 4 + V / 2;
        return { x: cx, y: y + 1, box: { x: cx - L / 2, y: y + 1 - T, w: L, h: T } };
      }
      case 'left': {
        const cx = x - 4 - V / 2;
        return { x: cx, y: y + 1, box: { x: cx - L / 2, y: y + 1 - T, w: L, h: T } };
      }
      case 'down':
        return { x, y: y + 2 + 53, box: { x: x - T / 2, y: y + 2 + (53 - L) / 2, w: T, h: L } };
      case 'up':
        return { x, y: y - 14, box: { x: x - T / 2, y: y - 14 - 53 + (53 - L) / 2, w: T, h: L } };
      default:
        // Нет места: ствол у самого пня (короткая коллизия под пнём).
        return { x, y: y + 8, box: { x: x - 12, y: y - 1, w: 24, h: 8 } };
    }
  }

  /**
   * Удар по стоящему дереву. На последнем ударе дерево сразу логически повалено: в
   * состоянии появляются пень и ствол (направление выбирает сцена — свободное место).
   */
  hitTree(id: string, defId: string, x: number, y: number, chooseDir: () => FallDir, season: string): HitResult {
    const sp = this.species(defId);
    if (!sp) return { kind: 'none' };
    const s = this.state(id, defId);
    if (s.felled) return { kind: 'none' };
    s.hp = Math.max(0, s.hp - 1);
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
  hitPart(id: string, defId: string, part: 'log' | 'stump', x: number, y: number, mapId: string): HitResult {
    const sp = this.species(defId);
    const s = this.state(id, defId);
    const p = part === 'log' ? s.log : s.stump;
    if (!sp || !s.felled || !p || p.cleared) return { kind: 'none' };
    p.hp = Math.max(0, p.hp - 1);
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
    this.save(id, s);
    const treeGone = !!(s.log?.cleared && s.stump?.cleared);
    if (treeGone) this.world.updateEntity(id, { removed: true });
    return { kind: 'cleared', part, pickup, treeGone };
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
  hitResource(id: string, defId: string, x: number, y: number, mapId: string, seasonIndex: number, today: number): HitResult {
    const kind = this.resourceKind(defId);
    const ov = this.world.getEntityOverride(id);
    if (!kind || ov?.removed) return { kind: 'none' };
    const hits = this.hits(id) + 1;
    if (hits < kind.hp) {
      this.world.updateEntity(id, { data: { life: { hits } } });
      return { kind: 'damaged', part: 'tree', hp: kind.hp - hits, max: kind.hp };
    }
    this.world.updateEntity(id, { removed: true, data: { life: { hits, cleared: true } } });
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
