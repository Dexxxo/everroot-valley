/**
 * FarmActionController (этап 03): единая последовательность фермерских действий —
 * мотыга, лейка, семена, удобрение, сбор урожая.
 *
 *  1. выбранный предмет → 2. целевая клетка → 3. расстояние → 4. доступность →
 *  5. автоподход при необходимости → 6. поворот → 7. анимация →
 *  8. результат на кадре события (tool_impact / water_release / item_attach) →
 *  9. эффекты и звук → 10. управление возвращается.
 *
 * Клетка и предмет фиксируются в начале действия: движение указателя во время
 * анимации ничего не меняет. Каждое действие получает уникальный id — эффект
 * применяется не более одного раза.
 */
import type { ItemDefinition } from '../data/types';
import type { Character } from './Character';
import type { FarmingConfig, TerrainProbe } from '../systems/FarmingSystem';
import { hashRoll } from '../systems/FarmingSystem';
import type { GameSession } from '../core/Session';
import type { Quality } from '../systems/InventorySystem';

export type FarmKind = 'hoe' | 'water' | 'plant' | 'fertilize' | 'harvest';

/** Энергия за действие: только за успешное (повторная обработка бесплатна). */
export function farmActionCost(cfg: FarmingConfig, kind: FarmKind, success: boolean): number {
  if (!success) return 0;
  if (kind === 'hoe') return cfg.tools.hoe.energy;
  if (kind === 'water') return cfg.tools.wateringCan.energy;
  return 0;
}

export interface Cell {
  x: number;
  y: number;
}

/** Что сцена даёт контроллеру. */
export interface FarmHost {
  readonly session: GameSession;
  readonly player: Character;
  mapId(): string;
  terrain: TerrainProbe;
  isWater(x: number, y: number): boolean;
  /** Подойти к точке; onArrive — когда дошли. false — пути нет. */
  walkTo(p: { x: number; y: number }, onArrive: () => void): boolean;
  canStand(p: { x: number; y: number }): boolean;
  toast(text: string): void;
  sfx(id: string): void;
  fx(asset: string, x: number, y: number, opts?: { life?: number }): void;
  /** Клетка изменилась — перерисовать грядки и растения. */
  soilChanged(cell: Cell): void;
  /** Иконка полученного предмета над персонажем. */
  popItem(itemId: string, quality: Quality): void;
  /** Лёгкое колебание растения. */
  wobble(cell: Cell): void;
  refreshHud(): void;
}

const TILE = 16;

export class FarmActionController {
  private nextId = 1;
  private readonly applied = new Set<number>();
  /** Действие в процессе (защита от двойного запуска). */
  busy = false;

  constructor(private readonly host: FarmHost) {}

  private get sys() {
    return this.host.session.systems;
  }

  private get cfg(): FarmingConfig {
    return this.sys.farming.config;
  }

  static kindOf(item: ItemDefinition | undefined): FarmKind | null {
    const u = item?.use;
    if (!u) return null;
    if (u.farm === 'hoe') return 'hoe';
    if (u.farm === 'water') return 'water';
    if (u.type === 'seed') return 'plant';
    if (u.type === 'fertilizer') return 'fertilize';
    return null;
  }

  /** Анимация из данных; отсутствующий клип (plant, harvest) заменяется совместимым. */
  clipFor(name: string): string {
    const anim = this.host.player.anim;
    if (anim.has(name)) return name;
    const fallback = this.cfg.animationFallbacks?.[name];
    return fallback && anim.has(fallback) ? fallback : 'interact';
  }

  playerCell(): Cell {
    const m = this.host.player.motor;
    return { x: Math.floor(m.x / TILE), y: Math.floor((m.y - 3) / TILE) };
  }

  /** Клетка перед персонажем. */
  frontCell(): Cell {
    const m = this.host.player.motor;
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[m.facing];
    return { x: Math.floor((m.x + d[0] * 12) / TILE), y: Math.floor((m.y - 3 + d[1] * 12) / TILE) };
  }

  /** В пределах досягаемости: соседняя клетка или своя. */
  inReach(c: Cell): boolean {
    const p = this.playerCell();
    return Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y)) <= 1;
  }

  private faceCell(c: Cell): void {
    const m = this.host.player.motor;
    const dx = c.x * TILE + 8 - m.x;
    const dy = c.y * TILE + 8 - (m.y - 3);
    if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
    this.host.player.face(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
  }

  /** Точка, откуда удобно работать с клеткой (соседние клетки, ближайшая проходимая). */
  private standPointFor(c: Cell): { x: number; y: number } | null {
    const m = this.host.player.motor;
    const cand = [
      { x: c.x * TILE + 8, y: (c.y + 1) * TILE + 10 },
      { x: c.x * TILE + 8, y: (c.y - 1) * TILE + 12 },
      { x: (c.x - 1) * TILE + 8, y: c.y * TILE + 12 },
      { x: (c.x + 1) * TILE + 8, y: c.y * TILE + 12 },
    ].filter((p) => this.host.canStand(p));
    cand.sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y));
    return cand[0] ?? null;
  }

  /**
   * Использовать фермерский предмет. target — клетка под указателем (мышь/касание);
   * без него — клетка перед персонажем.
   */
  async use(item: ItemDefinition, slotIndex: number, target?: Cell): Promise<void> {
    if (this.busy) return;
    const kind = FarmActionController.kindOf(item);
    if (!kind) return;
    const cell = target ?? this.frontCell();
    if (target && !this.inReach(cell)) {
      const stand = this.standPointFor(cell);
      if (!stand || !this.host.walkTo(stand, () => void this.perform(kind, item, slotIndex, cell))) this.host.toast('Туда не подойти');
      return;
    }
    await this.perform(kind, item, slotIndex, cell);
  }

  private validEnergy(cost: number): boolean {
    if (this.sys.stats.get('energy') >= cost) return true;
    this.host.toast('Нет сил. Нужно отдохнуть или перекусить.');
    return false;
  }

  private async perform(kind: FarmKind, item: ItemDefinition, slotIndex: number, cell: Cell): Promise<void> {
    if (this.busy) return;
    const h = this.host;
    const sys = this.sys;
    const mapId = h.mapId();
    const farming = sys.farming;
    const season = h.session.calendar.season;
    // Предварительные проверки — понятная подсказка без анимации, если делать нечего.
    if (kind === 'water') {
      const refill = h.isWater(cell.x, cell.y);
      if (!refill) {
        const chk = farming.canWater(mapId, cell.x, cell.y);
        if (!chk.ok && chk.reason === 'can_empty') return h.toast('Лейка пуста — наберите воды в пруду');
      }
      if (!refill && !this.validEnergy(this.cfg.tools.wateringCan.energy)) return;
    }
    if (kind === 'hoe' && !this.validEnergy(this.cfg.tools.hoe.energy)) return;
    if (kind === 'plant') {
      const chk = farming.canPlant(mapId, cell.x, cell.y, item.id, season);
      if (!chk.ok) return h.toast(this.reasonText(chk.reason));
    }
    if (kind === 'fertilize') {
      const c = farming.cell(mapId, cell.x, cell.y);
      if (!c?.tilled) return h.toast('Удобрение вносят во вскопанную землю');
    }

    const id = this.nextId++;
    const use = item.use!;
    const view = h.player.view;
    this.busy = true;
    this.faceCell(cell);
    if (use.overlay && view) view.setOverlay(use.overlay);
    const eventName = kind === 'hoe' ? 'tool_impact' : kind === 'water' ? 'water_release' : 'item_attach';
    try {
      await h.player.playAction({
        clip: this.clipFor(use.clip),
        state: kind === 'hoe' || kind === 'water' ? 'usingTool' : 'interacting',
        onEvent: (ev) => {
          if (ev !== eventName || this.applied.has(id)) return;
          this.applied.add(id);
          this.apply(kind, item, slotIndex, mapId, cell);
        },
      });
    } finally {
      if (use.overlay && view) view.setOverlay(null);
      this.busy = false;
      if (this.applied.size > 64) this.applied.clear();
    }
  }

  private apply(kind: FarmKind, item: ItemDefinition, slotIndex: number, mapId: string, cell: Cell): void {
    const h = this.host;
    const sys = this.sys;
    const farming = sys.farming;
    const world = h.session.world;
    const px = cell.x * TILE + 8;
    const py = cell.y * TILE + 12;
    const spend = (n: number) => n > 0 && sys.stats.spend('energy', Math.max(0, Math.round(n * sys.effects.value('energyCost', 1) * sys.toolEnergy(kind === 'hoe' ? 'hoe' : 'water'))));
    switch (kind) {
      case 'hoe': {
        if (farming.clearWithered(mapId, cell.x, cell.y)) {
          spend(this.cfg.tools.hoe.energy);
          h.fx('fx.soil', px, py);
          h.sfx('sfx.hoe');
          break;
        }
        const r = farming.till(mapId, cell.x, cell.y, h.terrain);
        spend(farmActionCost(this.cfg, 'hoe', r.ok));
        if (r.ok) {
          sys.bump('farm.tilled');
          h.fx('fx.soil', px, py);
          h.sfx('sfx.hoe');
        } else {
          h.fx('fx.tool.impact', px, py, { life: 0.3 });
          h.sfx('sfx.tool_cut');
          if (r.reason === 'not_farm') h.toast('Здесь не ферма — копать нельзя');
        }
        break;
      }
      case 'water': {
        if (h.isWater(cell.x, cell.y)) {
          const added = farming.refill();
          h.fx('fx.splash', px, py, { life: 0.5 });
          h.sfx('sfx.water_pour');
          h.toast(added > 0 ? 'Лейка полна' : 'Лейка уже полна');
          break;
        }
        const r = farming.water(mapId, cell.x, cell.y);
        h.fx('fx.water.pour', px, py - 2, { life: 0.5 });
        h.sfx('sfx.water_pour');
        spend(farmActionCost(this.cfg, 'water', r.ok));
        if (r.ok) {
          sys.bump('farm.watered');
          h.wobble(cell);
        }
        break;
      }
      case 'plant': {
        // Семя тратится только при успешной посадке: снимаем, сажаем, при отказе возвращаем.
        const inv = h.session.inventory;
        const fromSlot = inv.slots[slotIndex]?.itemId === item.id;
        if (!(fromSlot ? inv.removeAt(slotIndex, 1) : inv.remove(item.id, 1))) break;
        const r = farming.plant(mapId, cell.x, cell.y, item.id, h.session.calendar.season, h.session.calendar.totalDays);
        if (!r.ok) {
          inv.add(item.id, 1);
          break;
        }
        sys.bump('farm.planted');
        world.setFlag(`farm.planted.${r.crop.id}`, true);
        if (r.firstOfCrop) sys.skills.addXp('farming', this.cfg.xp.firstPlantOfCrop);
        h.sfx('sfx.plant');
        h.wobble(cell);
        break;
      }
      case 'fertilize': {
        const fid = item.use?.fertilizer;
        if (!fid) break;
        const r = farming.fertilize(mapId, cell.x, cell.y, fid);
        if (!r.ok) {
          h.toast('Здесь уже есть удобрение или растёт растение');
          break;
        }
        h.session.inventory.remove(item.id, 1);
        h.sfx('sfx.plant');
        break;
      }
      default:
        break;
    }
    h.soilChanged(cell);
    // Улучшенная мотыга и лейка (06.8): тот же взмах обрабатывает ряд клеток по направлению
    // взгляда. Энергия — за каждую клетку, где действие удалось; неудачные клетки пропускаются молча.
    const area = Math.max(1, Math.floor(item.use?.area ?? 1));
    if (area > 1 && (kind === 'hoe' || (kind === 'water' && !h.isWater(cell.x, cell.y)))) {
      const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[h.player.motor.facing];
      for (let i = 1; i < area; i++) {
        const c = { x: cell.x + d[0] * i, y: cell.y + d[1] * i };
        const cost = farmActionCost(this.cfg, kind, true);
        if (sys.stats.get('energy') < cost) break;
        if (kind === 'hoe') {
          if (!farming.till(mapId, c.x, c.y, h.terrain).ok) continue;
          sys.bump('farm.tilled');
          h.fx('fx.soil', c.x * TILE + 8, c.y * TILE + 12);
        } else {
          if (farming.can.water <= 0) break;
          if (!farming.water(mapId, c.x, c.y).ok) continue;
          sys.bump('farm.watered');
          h.wobble(c);
        }
        spend(cost);
        h.soilChanged(c);
      }
    }
    sys.updateQuests();
    h.refreshHud();
  }

  /** Сбор урожая: вызывается взаимодействием с созревшим растением. */
  async harvest(cell: Cell): Promise<void> {
    if (this.busy) return;
    const h = this.host;
    const sys = this.sys;
    const mapId = h.mapId();
    const peek = sys.farming.peekHarvest(mapId, cell.x, cell.y);
    if (!peek.ok) return;
    const inst = sys.farming.cell(mapId, cell.x, cell.y)!.crop!;
    const roll = hashRoll(sys.weather.seed, `${mapId}|${cell.x},${cell.y}|${h.session.calendar.totalDays}|${inst.harvests}`);
    const quality = sys.farming.rollQuality(sys.skills.level('farming'), sys.farming.cell(mapId, cell.x, cell.y)?.fertilizer, roll);
    if (!h.session.inventory.canAdd(peek.itemId, peek.quantity, quality)) return h.toast('Сумка полна — урожай подождёт на грядке');
    const id = this.nextId++;
    this.busy = true;
    this.faceCell(cell);
    try {
      await h.player.playAction({
        clip: this.clipFor('harvest'),
        onEvent: (ev) => {
          if (ev !== 'item_attach' || this.applied.has(id)) return;
          this.applied.add(id);
          const r = sys.farming.harvest(mapId, cell.x, cell.y);
          if (!r.ok) return;
          h.session.inventory.add(r.itemId, r.quantity, quality);
          sys.skills.addXp('farming', r.crop.harvestXp + (r.firstOfCrop ? 10 : 0));
          sys.bump('farm.harvested', r.quantity);
          h.session.world.setFlag('farm.harvested_any', true);
          h.session.world.setFlag(`farm.harvested.${r.crop.id}`, true);
          // 07.0 G: приглашённое увлечение «вырастить и рассказать» засчитывается сбором.
          for (const id of sys.hobbies.onHarvest(r.crop.id)) h.toast(`${sys.hobbies.definition(id)?.name}: урожай собран — расскажите наставнику`);
          h.popItem(r.itemId, quality);
          h.sfx('sfx.harvest');
          h.soilChanged(cell);
          sys.updateQuests();
          h.refreshHud();
        },
      });
    } finally {
      this.busy = false;
    }
  }

  reasonText(reason: string): string {
    return (
      {
        not_tilled: 'Сначала вскопайте землю мотыгой',
        occupied: 'Здесь уже что-то растёт',
        wrong_season: 'Эта культура не растёт в этот сезон',
        unknown_seed: 'Это не семена',
      } as Record<string, string>
    )[reason] ?? 'Здесь нельзя';
  }
}
