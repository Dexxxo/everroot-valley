import type { Box, FacingDirection } from '../data/types';
import type { InventorySlot } from './InventorySystem';

/**
 * Строительство и обустройство (Build Mode). Чистая логика без графики:
 * размещение, перемещение, поворот, удаление мебели, полы и обои, декор на поверхностях,
 * отмена и повтор. Все операции атомарны: сначала полная проверка, потом изменение.
 *
 * Экономика: покупка и размещение разделены. Размещение забирает предмет мебели из
 * инвентаря, удаление возвращает его (вместе с декором и содержимым хранилища),
 * перемещение и поворот ничего не стоят. История отмены живёт только внутри одного
 * сеанса строительства и не сохраняется — дублировать предметы через отмену,
 * сохранение и загрузку нельзя.
 */

// ---------- Модель данных мебели ----------

export interface InteractionSlotDef {
  id: string;
  action: 'sit' | 'sleep' | 'open_storage' | 'toggle_light' | 'toggle_door' | 'inspect' | string;
  /** Точки подхода (px от левого верхнего угла занимаемой площади); берётся первая достижимая. */
  approaches: [number, number][];
  /** Где находится персонаж во время действия (сидение, сон). */
  position?: [number, number];
  facing: FacingDirection;
  animation: string;
  condition?: Record<string, unknown>;
}

/** Точка взаимодействия в координатах мира (после учёта позиции и ориентации мебели). */
export type WorldSlot = Omit<InteractionSlotDef, 'approaches' | 'position'> & {
  approaches: { x: number; y: number }[];
  position?: { x: number; y: number };
};

export interface SurfaceSlotDef {
  id: string;
  offset: [number, number];
  accepts: string[];
}

export interface FurnitureOrientationDef {
  sprite: string;
  footprint: { w: number; h: number };
  /** Коллайдер в px от левого верхнего угла занимаемой площади; null — проходимо. */
  collider: Box | null;
  slots?: InteractionSlotDef[];
  surfaces?: SurfaceSlotDef[];
}

export interface FurnitureDefinition {
  id: string;
  name: string;
  category: string;
  itemId: string;
  price: number;
  sources: string[];
  placement: { where: ('indoor' | 'outdoor')[] };
  function?: {
    type: 'bed' | 'seat' | 'table' | 'storage' | 'light' | 'door' | string;
    capacity?: number;
    defaultOn?: boolean;
    defaultOpen?: boolean;
    light?: { asset: string; radius: number; offset: [number, number]; color: string };
    /** 0.7.8 hearth: горит, когда стоит флаг мира (огонь — анимированный эффект поверх). */
    litFlag?: string;
    fire?: { asset: string; offset: [number, number]; fps?: number };
  };
  /** Встроенная (очаг, печь): одна ориентация, не переносится; появляется и в старых сохранениях. */
  fixed?: boolean;
  /** Не показывать, пока рисунок не готов: технические заглушки в обычной игре не выводим. */
  requiresArt?: boolean;
  orientations: Partial<Record<FacingDirection, FurnitureOrientationDef>>;
}

export interface DecorDefinition {
  id: string;
  itemId: string;
  sprite: string;
  size: string;
}

export interface StyleDefinition {
  id: string;
  name: string;
  asset: string;
  unlock: string | null;
}

export interface FurnitureCatalog {
  furniture: FurnitureDefinition[];
  decor: DecorDefinition[];
  floors: StyleDefinition[];
  wallpapers: StyleDefinition[];
}

// ---------- Состояние ----------

export interface PlacedFurniture {
  uid: string;
  furnitureId: string;
  mapId: string;
  tx: number;
  ty: number;
  orientation: FacingDirection;
  state: { on?: boolean; open?: boolean };
  /** surfaceId -> decorId */
  surfaces: Record<string, string>;
  storage?: (InventorySlot | null)[];
}

export interface BuildArea {
  id: string;
  mapId: string;
  /** Прямоугольник в тайлах. */
  x: number;
  y: number;
  w: number;
  h: number;
  where: 'indoor' | 'outdoor';
  /** Клетки выхода, к которым всегда должен оставаться проход. */
  exitCells: [number, number][];
  requires?: string;
}

export interface RoomStyle {
  floor: string;
  wallpaper: string;
}

export interface BuildingState {
  placed: PlacedFurniture[];
  rooms: Record<string, RoomStyle>;
  seededMaps: string[];
  nextUid: number;
}

/** Доступ к инвентарю игрока (атомарные проверки ёмкости). */
export interface ItemLedger {
  count(itemId: string): number;
  /** Поместятся ли все предметы разом. */
  canAddAll(items: [string, number][]): boolean;
  add(itemId: string, qty: number): void;
  remove(itemId: string, qty: number): boolean;
}

export interface BuildContext {
  /** Непроходимый тайл карты (стены, вода) без учёта мебели. */
  isSolidTile(mapId: string, tx: number, ty: number): boolean;
  /** Клетка, где стоит игрок (на этой карте), — её нельзя занимать и отрезать от выхода. */
  playerCell: [number, number] | null;
  ledger: ItemLedger;
  hasUnlock(id: string): boolean;
  /** 07.0 F: на предмете кто-то сидит или спит — двигать, поворачивать и убирать нельзя. */
  inUse?(uid: string): boolean;
}

export type BuildError =
  | 'unknown_furniture'
  | 'orientation'
  | 'outside_area'
  | 'no_permission'
  | 'blocked_tile'
  | 'overlap'
  | 'player_in_way'
  | 'blocks_exit'
  | 'no_item'
  | 'inventory_full'
  | 'not_found'
  | 'surface_busy'
  | 'surface_mismatch'
  | 'locked_style'
  | 'nothing_to_undo'
  | 'nothing_to_redo'
  | 'in_use'
  | 'fixed'
  | 'decor_no_room';

export type BuildResult = { ok: true } | { ok: false; error: BuildError };
const OK: BuildResult = { ok: true };
const fail = (error: BuildError): BuildResult => ({ ok: false, error });

interface Command {
  label: string;
  apply(ctx: BuildContext): BuildResult;
  revert(ctx: BuildContext): BuildResult;
}

const ORDER: FacingDirection[] = ['down', 'left', 'up', 'right'];

export class BuildingSystem {
  private readonly defs = new Map<string, FurnitureDefinition>();
  private readonly decor = new Map<string, DecorDefinition>();
  private readonly floors = new Map<string, StyleDefinition>();
  private readonly wallpapers = new Map<string, StyleDefinition>();
  private placed = new Map<string, PlacedFurniture>();
  private rooms = new Map<string, RoomStyle>();
  private seeded = new Set<string>();
  private areas: BuildArea[] = [];
  private nextUid = 1;
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  private readonly listeners = new Set<() => void>();
  readonly historyLimit = 100;

  constructor(catalog: FurnitureCatalog) {
    catalog.furniture.forEach((f) => this.defs.set(f.id, f));
    catalog.decor.forEach((d) => this.decor.set(d.id, d));
    catalog.floors.forEach((s) => this.floors.set(s.id, s));
    catalog.wallpapers.forEach((s) => this.wallpapers.set(s.id, s));
  }

  // ---------- Доступ ----------

  definition(id: string): FurnitureDefinition | undefined {
    return this.defs.get(id);
  }

  allFurniture(): FurnitureDefinition[] {
    return [...this.defs.values()];
  }

  allDecor(): DecorDefinition[] {
    return [...this.decor.values()];
  }

  definitionByItem(itemId: string): FurnitureDefinition | undefined {
    return [...this.defs.values()].find((d) => d.itemId === itemId);
  }

  decorByItem(itemId: string): DecorDefinition | undefined {
    return [...this.decor.values()].find((d) => d.itemId === itemId);
  }

  decorDef(id: string): DecorDefinition | undefined {
    return this.decor.get(id);
  }

  get floorStyles(): StyleDefinition[] {
    return [...this.floors.values()];
  }

  get wallpaperStyles(): StyleDefinition[] {
    return [...this.wallpapers.values()];
  }

  get(uid: string): PlacedFurniture | undefined {
    return this.placed.get(uid);
  }

  onMap(mapId: string): PlacedFurniture[] {
    return [...this.placed.values()].filter((p) => p.mapId === mapId);
  }

  roomStyle(mapId: string, roomId: string): RoomStyle | undefined {
    return this.rooms.get(`${mapId}/${roomId}`);
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setAreas(mapId: string, areas: BuildArea[]): void {
    this.areas = [...this.areas.filter((a) => a.mapId !== mapId), ...areas];
  }

  areasOn(mapId: string): BuildArea[] {
    return this.areas.filter((a) => a.mapId === mapId);
  }

  orientationDef(p: Pick<PlacedFurniture, 'furnitureId' | 'orientation'>): FurnitureOrientationDef {
    const def = this.defs.get(p.furnitureId);
    const o = def?.orientations[p.orientation];
    if (!o) throw new Error(`Нет ориентации ${p.orientation} у ${p.furnitureId}`);
    return o;
  }

  /**
   * 07.0 F: направление доступно, только если у него есть настоящий рисунок. Сцена
   * сообщает о заглушках; без этого считается, что рисунки на месте.
   */
  artAvailable: (spriteId: string) => boolean = () => true;

  allowedOrientations(furnitureId: string): FacingDirection[] {
    const def = this.defs.get(furnitureId);
    return def ? ORDER.filter((o) => def.orientations[o] && this.artAvailable(def.orientations[o]!.sprite)) : [];
  }

  /** Следующая допустимая ориентация (поворот). */
  nextOrientation(furnitureId: string, current: FacingDirection): FacingDirection {
    const list = this.allowedOrientations(furnitureId);
    if (list.length === 0) return current;
    const i = list.indexOf(current);
    return list[(i + 1) % list.length];
  }

  /** Коллайдер мебели в координатах мира. */
  worldCollider(p: PlacedFurniture, tileSize = 16): Box | null {
    if (p.state.open && this.defs.get(p.furnitureId)?.function?.type === 'door') return null;
    const c = this.orientationDef(p).collider;
    return c ? { x: p.tx * tileSize + c.x, y: p.ty * tileSize + c.y, w: c.w, h: c.h } : null;
  }

  /** Клетки, занятые мебелью. */
  cells(p: Pick<PlacedFurniture, 'furnitureId' | 'orientation' | 'tx' | 'ty'>): [number, number][] {
    const { w, h } = this.orientationDef(p).footprint;
    const out: [number, number][] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push([p.tx + x, p.ty + y]);
    return out;
  }

  /** Точки взаимодействия в координатах мира (пересчитываются при повороте и перемещении). */
  worldSlots(p: PlacedFurniture, tileSize = 16): WorldSlot[] {
    const ox = p.tx * tileSize;
    const oy = p.ty * tileSize;
    return (this.orientationDef(p).slots ?? []).map((s) => ({
      ...s,
      approaches: s.approaches.map(([x, y]) => ({ x: ox + x, y: oy + y })),
      position: s.position ? { x: ox + s.position[0], y: oy + s.position[1] } : undefined,
    }));
  }

  // ---------- Проверка размещения ----------

  validate(
    ctx: BuildContext,
    mapId: string,
    furnitureId: string,
    tx: number,
    ty: number,
    orientation: FacingDirection,
    ignoreUid?: string,
  ): BuildResult {
    const def = this.defs.get(furnitureId);
    if (!def) return fail('unknown_furniture');
    if (!def.orientations[orientation]) return fail('orientation');
    const candidate = { furnitureId, orientation, tx, ty };
    const cells = this.cells(candidate);
    const area = this.areasOn(mapId).find(
      (a) => def.placement.where.includes(a.where) && cells.every(([x, y]) => x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h),
    );
    if (!area) return fail('outside_area');
    if (area.requires && !ctx.hasUnlock(area.requires)) return fail('no_permission');
    if (cells.some(([x, y]) => ctx.isSolidTile(mapId, x, y))) return fail('blocked_tile');

    const occupied = new Set<string>();
    for (const p of this.onMap(mapId)) if (p.uid !== ignoreUid) for (const [x, y] of this.cells(p)) occupied.add(`${x},${y}`);
    if (cells.some(([x, y]) => occupied.has(`${x},${y}`))) return fail('overlap');
    const pc = ctx.playerCell;
    if (pc && cells.some(([x, y]) => x === pc[0] && y === pc[1])) return fail('player_in_way');

    // Проход к выходу: все свободные клетки участка должны оставаться связаны с выходом.
    const blocking = new Set<string>();
    const addBlocking = (p: Pick<PlacedFurniture, 'furnitureId' | 'orientation' | 'tx' | 'ty'> & { state?: PlacedFurniture['state'] }) => {
      const d = this.defs.get(p.furnitureId);
      if (d?.function?.type === 'door') return; // дверь можно открыть
      if (this.orientationDef(p).collider) for (const [x, y] of this.cells(p)) blocking.add(`${x},${y}`);
    };
    for (const p of this.onMap(mapId)) if (p.uid !== ignoreUid) addBlocking(p);
    addBlocking(candidate);
    if (!this.exitReachable(ctx, mapId, area, blocking)) return fail('blocks_exit');
    return OK;
  }

  private exitReachable(ctx: BuildContext, mapId: string, area: BuildArea, blocking: Set<string>): boolean {
    const free = (x: number, y: number) =>
      x >= area.x && y >= area.y && x < area.x + area.w && y < area.y + area.h && !ctx.isSolidTile(mapId, x, y) && !blocking.has(`${x},${y}`);
    const starts = area.exitCells.filter(([x, y]) => free(x, y));
    if (area.exitCells.length && !starts.length) return false;
    const seen = new Set<string>(starts.map(([x, y]) => `${x},${y}`));
    const queue = [...starts];
    while (queue.length) {
      const [x, y] = queue.shift()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        const k = `${nx},${ny}`;
        if (!seen.has(k) && free(nx, ny)) {
          seen.add(k);
          queue.push([nx, ny]);
        }
      }
    }
    // Ни одна свободная клетка не должна оказаться отрезанной от выхода.
    for (let y = area.y; y < area.y + area.h; y++)
      for (let x = area.x; x < area.x + area.w; x++) if (free(x, y) && !seen.has(`${x},${y}`)) return false;
    const pc = ctx.playerCell;
    if (pc && free(pc[0], pc[1]) && !seen.has(`${pc[0]},${pc[1]}`)) return false;
    return true;
  }

  // ---------- Команды ----------

  place(ctx: BuildContext, mapId: string, furnitureId: string, tx: number, ty: number, orientation: FacingDirection): BuildResult & { uid?: string } {
    const uid = `${mapId.replace('map.', '')}:furniture_${this.nextUid}`;
    const def = this.defs.get(furnitureId);
    const cmd: Command = {
      label: 'place',
      apply: (c) => {
        if (!def) return fail('unknown_furniture');
        if (c.ledger.count(def.itemId) < 1) return fail('no_item');
        const v = this.validate(c, mapId, furnitureId, tx, ty, orientation);
        if (!v.ok) return v;
        if (!c.ledger.remove(def.itemId, 1)) return fail('no_item');
        this.placed.set(uid, this.createPlaced(uid, furnitureId, mapId, tx, ty, orientation));
        return OK;
      },
      revert: (c) => this.removeInternal(c, uid),
    };
    const r = this.execute(ctx, cmd);
    if (r.ok) this.nextUid++;
    return { ...r, uid: r.ok ? uid : undefined };
  }

  move(ctx: BuildContext, uid: string, tx: number, ty: number, orientation?: FacingDirection): BuildResult {
    const p = this.placed.get(uid);
    if (!p) return fail('not_found');
    if (this.defs.get(p.furnitureId)?.fixed) return fail('fixed');
    if (ctx.inUse?.(uid)) return fail('in_use');
    if (orientation && orientation !== p.orientation) {
      const decor = Object.values(p.surfaces).filter(Boolean).length;
      const room = this.orientationDef({ ...p, orientation }).surfaces?.length ?? 0;
      if (decor > room) return fail('decor_no_room');
    }
    const from = { tx: p.tx, ty: p.ty, orientation: p.orientation };
    const to = { tx, ty, orientation: orientation ?? p.orientation };
    const moveTo = (c: BuildContext, target: typeof from): BuildResult => {
      const cur = this.placed.get(uid);
      if (!cur) return fail('not_found');
      const v = this.validate(c, cur.mapId, cur.furnitureId, target.tx, target.ty, target.orientation, uid);
      if (!v.ok) return v;
      // Декор на поверхностях переезжает вместе с мебелью; слоты, которых нет в новой ориентации, сохраняют предмет в ближайшем слоте.
      cur.surfaces = remapSurfaces(cur.surfaces, this.orientationDef(cur).surfaces ?? [], this.orientationDef({ ...cur, orientation: target.orientation }).surfaces ?? []);
      Object.assign(cur, target);
      return OK;
    };
    return this.execute(ctx, { label: 'move', apply: (c) => moveTo(c, to), revert: (c) => moveTo(c, from) });
  }

  rotate(ctx: BuildContext, uid: string): BuildResult {
    const p = this.placed.get(uid);
    if (!p) return fail('not_found');
    const next = this.nextOrientation(p.furnitureId, p.orientation);
    if (next === p.orientation) return fail('orientation');
    return this.move(ctx, uid, p.tx, p.ty, next);
  }

  remove(ctx: BuildContext, uid: string): BuildResult {
    const snapshot = this.placed.get(uid);
    if (!snapshot) return fail('not_found');
    if (this.defs.get(snapshot.furnitureId)?.fixed) return fail('fixed');
    if (ctx.inUse?.(uid)) return fail('in_use');
    const saved = structuredClone(snapshot);
    return this.execute(ctx, {
      label: 'remove',
      apply: (c) => this.removeInternal(c, uid),
      revert: (c) => {
        const def = this.defs.get(saved.furnitureId)!;
        const need = this.itemsOf(saved, def);
        if (need.some(([id, q]) => c.ledger.count(id) < q)) return fail('no_item');
        const v = this.validate(c, saved.mapId, saved.furnitureId, saved.tx, saved.ty, saved.orientation);
        if (!v.ok) return v;
        for (const [id, q] of need) c.ledger.remove(id, q);
        this.placed.set(uid, structuredClone(saved));
        return OK;
      },
    });
  }

  placeDecor(ctx: BuildContext, uid: string, surfaceId: string, decorId: string): BuildResult {
    const d = this.decor.get(decorId);
    if (!d) return fail('surface_mismatch');
    const set = (c: BuildContext, value: string | null): BuildResult => {
      const p = this.placed.get(uid);
      if (!p) return fail('not_found');
      const slot = this.orientationDef(p).surfaces?.find((s) => s.id === surfaceId);
      if (!slot || !slot.accepts.includes(d.size)) return fail('surface_mismatch');
      if (value) {
        if (p.surfaces[surfaceId]) return fail('surface_busy');
        if (!c.ledger.remove(d.itemId, 1)) return fail('no_item');
        p.surfaces[surfaceId] = value;
      } else {
        if (p.surfaces[surfaceId] !== decorId) return fail('not_found');
        if (!c.ledger.canAddAll([[d.itemId, 1]])) return fail('inventory_full');
        c.ledger.add(d.itemId, 1);
        delete p.surfaces[surfaceId];
      }
      return OK;
    };
    return this.execute(ctx, { label: 'decor', apply: (c) => set(c, decorId), revert: (c) => set(c, null) });
  }

  removeDecor(ctx: BuildContext, uid: string, surfaceId: string): BuildResult {
    const p = this.placed.get(uid);
    const decorId = p?.surfaces[surfaceId];
    if (!p || !decorId) return fail('not_found');
    const d = this.decor.get(decorId)!;
    const set = (c: BuildContext, put: boolean): BuildResult => {
      const cur = this.placed.get(uid);
      if (!cur) return fail('not_found');
      if (put) {
        if (cur.surfaces[surfaceId]) return fail('surface_busy');
        if (!c.ledger.remove(d.itemId, 1)) return fail('no_item');
        cur.surfaces[surfaceId] = decorId;
      } else {
        if (!c.ledger.canAddAll([[d.itemId, 1]])) return fail('inventory_full');
        c.ledger.add(d.itemId, 1);
        delete cur.surfaces[surfaceId];
      }
      return OK;
    };
    return this.execute(ctx, { label: 'decor_remove', apply: (c) => set(c, false), revert: (c) => set(c, true) });
  }

  setStyle(ctx: BuildContext, mapId: string, roomId: string, kind: 'floor' | 'wallpaper', styleId: string): BuildResult {
    const table = kind === 'floor' ? this.floors : this.wallpapers;
    const style = table.get(styleId);
    if (!style) return fail('not_found');
    if (style.unlock && !ctx.hasUnlock(style.unlock)) return fail('locked_style');
    const key = `${mapId}/${roomId}`;
    const current = this.rooms.get(key);
    if (!current) return fail('not_found');
    const before = current[kind];
    const apply = (value: string): BuildResult => {
      const room = this.rooms.get(key)!;
      room[kind] = value;
      return OK;
    };
    return this.execute(ctx, { label: kind, apply: () => apply(styleId), revert: () => apply(before) });
  }

  undo(ctx: BuildContext): BuildResult {
    const cmd = this.undoStack.pop();
    if (!cmd) return fail('nothing_to_undo');
    const r = cmd.revert(ctx);
    if (!r.ok) {
      this.undoStack.push(cmd);
      return r;
    }
    this.redoStack.push(cmd);
    this.emit();
    return OK;
  }

  redo(ctx: BuildContext): BuildResult {
    const cmd = this.redoStack.pop();
    if (!cmd) return fail('nothing_to_redo');
    const r = cmd.apply(ctx);
    if (!r.ok) {
      this.redoStack.push(cmd);
      return r;
    }
    this.undoStack.push(cmd);
    this.emit();
    return OK;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Завершение сеанса строительства: история сбрасывается. */
  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  // ---------- Состояние функциональной мебели (Live Mode) ----------

  setState(uid: string, patch: PlacedFurniture['state']): void {
    const p = this.placed.get(uid);
    if (!p) return;
    p.state = { ...p.state, ...patch };
    this.emit();
  }

  /** Хранилище сундука (создаётся при первом обращении). */
  storage(uid: string): (InventorySlot | null)[] | undefined {
    const p = this.placed.get(uid);
    const cap = p && this.defs.get(p.furnitureId)?.function?.capacity;
    if (!p || !cap) return undefined;
    if (!p.storage) p.storage = new Array(cap).fill(null);
    return p.storage;
  }

  // ---------- Начальная мебель карты и сохранение ----------

  /** Мебель из слоя Furniture карты добавляется один раз — дальше живёт в сохранении. */
  seedFromMap(
    mapId: string,
    objects: { id: string; furniture: string; orientation: FacingDirection; tx: number; ty: number }[],
    rooms: { id: string; floor: string; wallpaper: string }[],
  ): void {
    for (const r of rooms) {
      const key = `${mapId}/${r.id}`;
      if (!this.rooms.has(key)) this.rooms.set(key, { floor: r.floor, wallpaper: r.wallpaper });
    }
    if (this.seeded.has(mapId)) {
      // Встроенная мебель, добавленная в обновлении, появляется и в старом сохранении.
      for (const o of objects) {
        const def = this.defs.get(o.furniture);
        if (def?.fixed && !this.placed.has(o.id)) this.placed.set(o.id, this.createPlaced(o.id, o.furniture, mapId, o.tx, o.ty, o.orientation));
      }
      return;
    }
    for (const o of objects) {
      if (!this.defs.has(o.furniture)) throw new Error(`Неизвестная мебель ${o.furniture} на карте ${mapId}`);
      this.placed.set(o.id, this.createPlaced(o.id, o.furniture, mapId, o.tx, o.ty, o.orientation));
    }
    this.seeded.add(mapId);
  }

  serialize(): BuildingState {
    return {
      placed: [...this.placed.values()].map((p) => structuredClone(p)),
      rooms: Object.fromEntries([...this.rooms].map(([k, v]) => [k, { ...v }])),
      seededMaps: [...this.seeded],
      nextUid: this.nextUid,
    };
  }

  deserialize(state: BuildingState): void {
    this.placed = new Map(state.placed.map((p) => [p.uid, structuredClone(p)]));
    this.rooms = new Map(Object.entries(state.rooms ?? {}).map(([k, v]) => [k, { ...v }]));
    this.seeded = new Set(state.seededMaps ?? []);
    this.nextUid = state.nextUid ?? 1;
    this.clearHistory();
  }

  reset(): void {
    this.deserialize({ placed: [], rooms: {}, seededMaps: [], nextUid: 1 });
  }

  // ---------- Внутреннее ----------

  private execute(ctx: BuildContext, cmd: Command): BuildResult {
    const r = cmd.apply(ctx);
    if (!r.ok) return r;
    this.undoStack.push(cmd);
    if (this.undoStack.length > this.historyLimit) this.undoStack.shift();
    this.redoStack = [];
    this.emit();
    return OK;
  }

  private createPlaced(uid: string, furnitureId: string, mapId: string, tx: number, ty: number, orientation: FacingDirection): PlacedFurniture {
    const def = this.defs.get(furnitureId)!;
    const state: PlacedFurniture['state'] = {};
    if (def.function?.type === 'light') state.on = def.function.defaultOn ?? true;
    if (def.function?.type === 'door') state.open = def.function.defaultOpen ?? false;
    return { uid, furnitureId, mapId, tx, ty, orientation, state, surfaces: {} };
  }

  /** Все хранилища (сундуки) игрока — для доставки улучшенных инструментов на место старых. */
  allStorages(): (InventorySlot | null)[][] {
    return [...this.placed.values()].filter((p) => p.storage).map((p) => p.storage!);
  }

  /** Всё, что вернётся игроку при удалении: сам предмет, декор, содержимое хранилища. */
  private itemsOf(p: PlacedFurniture, def: FurnitureDefinition): [string, number][] {
    const out = new Map<string, number>([[def.itemId, 1]]);
    for (const decorId of Object.values(p.surfaces)) {
      const d = this.decor.get(decorId);
      if (d) out.set(d.itemId, (out.get(d.itemId) ?? 0) + 1);
    }
    for (const s of p.storage ?? []) if (s) out.set(s.itemId, (out.get(s.itemId) ?? 0) + s.quantity);
    return [...out];
  }

  private removeInternal(ctx: BuildContext, uid: string): BuildResult {
    const p = this.placed.get(uid);
    if (!p) return fail('not_found');
    const def = this.defs.get(p.furnitureId)!;
    const items = this.itemsOf(p, def);
    // Атомарно: либо всё помещается в инвентарь, либо ничего не меняется.
    if (!ctx.ledger.canAddAll(items)) return fail('inventory_full');
    for (const [id, q] of items) ctx.ledger.add(id, q);
    this.placed.delete(uid);
    return OK;
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }
}

function remapSurfaces(current: Record<string, string>, from: SurfaceSlotDef[], to: SurfaceSlotDef[]): Record<string, string> {
  const out: Record<string, string> = {};
  const items = from.map((s) => current[s.id]).filter(Boolean) as string[];
  // Порядок слотов сохраняется: первый предмет — в первый слот новой ориентации и т. д.
  to.forEach((slot, i) => {
    if (items[i]) out[slot.id] = items[i];
  });
  // Если слотов стало меньше (не бывает у текущих данных), лишние остаются под исходными id, чтобы не потеряться.
  items.slice(to.length).forEach((it, i) => (out[`overflow_${i}`] = it));
  return out;
}
