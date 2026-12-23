/**
 * 07.0, этапы D–E: участки Эвервуда, поэтапное заселение и закрытые пути.
 *
 * Данные — public/data/everwood.json, состояние — служебная запись `__everwood` в WorldState
 * (переживает сохранение; старые сохранения получают стадии по умолчанию из данных).
 *
 * Заселение идёт только через полный «пакет прибытия» (arrival): житель уже есть в данных,
 * у дома есть вид для каждой стадии, есть интерьер и обратный переход. Без пакета участок
 * стоит как есть — никаких внезапных жителей. Стадии меняются только утром, по одной за
 * утро, с минимальными интервалами; одновременно не больше одной стройки.
 *
 * Пути (мост, дорога, тропа) открываются, только если готова карта назначения с обратным
 * переходом. Текущие стадии и состояния дублируются во флагах мира (`everwood.plot.<id>`,
 * `everwood.route.<id>`), чтобы диалоги осмотра выбирали текст по состоянию.
 */
import type { WorldState } from '../core/WorldState';

export const PLOT_STAGES = ['RESERVED', 'VACANT_HERITAGE', 'ANNOUNCED', 'SURVEYED', 'UNDER_CONSTRUCTION', 'READY', 'OCCUPIED'] as const;
export type PlotStage = (typeof PLOT_STAGES)[number];
export const ROUTE_STATES = ['CLOSED_SURVEY', 'CLOSED_REPAIR', 'READY_TO_OPEN', 'OPEN'] as const;
export type RouteState = (typeof ROUTE_STATES)[number];

export interface PlotDefinition {
  id: string;
  /** Объект карты (дом или граница участка), например settlement:house_a. */
  entity?: string;
  map: string;
  stage: PlotStage;
  household?: string[];
  note?: string;
}

export interface RouteDefinition {
  id: string;
  map: string;
  /** Видимая преграда на карте. */
  barrier: string;
  state: RouteState;
  /** Куда ведёт путь, когда откроется (карта должна существовать). */
  destination?: { map: string; spawn: string; returnSpawn: string };
  reason: string;
  /** Когда путь сам расчистят (утром): флаг и/или день. Без этого путь ждёт сюжета. */
  opensWhen?: { flag?: string; minDay?: number };
  /** Сообщение утром, когда путь открылся. */
  openedText?: string;
}

/** Пакет прибытия: всё, что нужно, чтобы житель мог переехать. Без него переезда нет. */
export interface ArrivalPackage {
  id: string;
  plot: string;
  npc: string;
  /** Утра на стадии (минимум) — ANNOUNCED, SURVEYED, UNDER_CONSTRUCTION, READY. */
  days: { ANNOUNCED: number; SURVEYED: number; UNDER_CONSTRUCTION: number; READY: number };
  /** Вид участка по стадии (ассеты должны существовать). */
  stageAssets: Partial<Record<PlotStage, string>>;
  interiorMap: string;
  /** С чего начать: сюжетная веха (флаг) или резервный путь — посещение города. */
  startWhen?: { flag?: string; minDay?: number };
}

export interface EverwoodConfig {
  version: number;
  plots: PlotDefinition[];
  routes: RouteDefinition[];
  arrivals: ArrivalPackage[];
}

interface PlotState {
  stage: PlotStage;
  since: number;
  arrival?: string;
}
interface EverwoodState {
  plots: Record<string, PlotState>;
  routes: Record<string, RouteState>;
}

const KEY = '__everwood';
const NEXT: Partial<Record<PlotStage, PlotStage>> = {
  ANNOUNCED: 'SURVEYED',
  SURVEYED: 'UNDER_CONSTRUCTION',
  UNDER_CONSTRUCTION: 'READY',
  READY: 'OCCUPIED',
};

export interface SettlementDeps {
  /** Готов ли пакет: житель, ассеты, интерьер (проверка по реестрам игры). */
  packageReady: (a: ArrivalPackage) => boolean;
  /** Есть ли карта и точка появления (для открытия пути). */
  mapReady: (map: string, spawn: string) => boolean;
  flag: (k: string) => unknown;
}

export class SettlementSystem {
  constructor(
    readonly config: EverwoodConfig,
    private readonly world: WorldState,
    private readonly deps: SettlementDeps,
  ) {
    this.syncFlags();
  }

  private state(): EverwoodState {
    const saved = this.world.getEntityOverride(KEY)?.data as Partial<EverwoodState> | undefined;
    const plots: Record<string, PlotState> = {};
    for (const p of this.config.plots) plots[p.id] = saved?.plots?.[p.id] ?? { stage: p.stage, since: 0 };
    const routes: Record<string, RouteState> = {};
    for (const r of this.config.routes) routes[r.id] = saved?.routes?.[r.id] ?? r.state;
    return { plots, routes };
  }

  private save(s: EverwoodState): void {
    this.world.updateEntity(KEY, { data: { plots: s.plots, routes: s.routes } });
    this.syncFlags(s);
  }

  private syncFlags(s = this.state()): void {
    for (const [id, p] of Object.entries(s.plots)) this.world.setFlag(`everwood.plot.${id}`, p.stage);
    for (const [id, r] of Object.entries(s.routes)) {
      this.world.setFlag(`everwood.route.${id}`, r);
      this.world.setFlag(`everwood.route.${id}.open`, r === 'OPEN');
    }
  }

  plotStage(id: string): PlotStage | undefined {
    return this.state().plots[id]?.stage;
  }

  routeState(id: string): RouteState | undefined {
    return this.state().routes[id];
  }

  /** Путь, который перекрывает этот объект карты. */
  routeForBarrier(objectId: string): RouteDefinition | undefined {
    return this.config.routes.find((r) => r.barrier === objectId);
  }

  /** Сообщения о путях, открывшихся этим утром (по списку изменений morning()). */
  openedNotes(changes: string[]): string[] {
    return this.config.routes.filter((r) => r.openedText && changes.includes(`${r.id}:OPEN`)).map((r) => r.openedText!);
  }

  /** Проходим ли путь (иначе преграда стоит). */
  routeOpen(id: string): boolean {
    return this.routeState(id) === 'OPEN';
  }

  /**
   * Утро нового дня: не больше одного шага заселения за утро. Сначала двигается уже идущая
   * стройка; новое объявление — только если ни один участок не в работе и пакет готов.
   * Пути: READY_TO_OPEN → OPEN, если карта назначения на месте. Возвращает изменения.
   */
  morning(today: number): string[] {
    const s = this.state();
    const changes: string[] = [];
    const active = Object.entries(s.plots).find(([, p]) => p.arrival && p.stage !== 'OCCUPIED');
    if (active) {
      const [id, p] = active;
      const a = this.config.arrivals.find((x) => x.id === p.arrival);
      const next = NEXT[p.stage];
      const need = a && p.stage in a.days ? a.days[p.stage as keyof ArrivalPackage['days']] : 1;
      if (a && next && today - p.since >= need && this.deps.packageReady(a)) {
        s.plots[id] = { stage: next, since: today, arrival: a.id };
        changes.push(`${id}:${next}`);
      }
    } else {
      for (const a of this.config.arrivals) {
        const p = s.plots[a.plot];
        if (!p || p.arrival || (p.stage !== 'RESERVED' && p.stage !== 'VACANT_HERITAGE')) continue;
        if (!this.deps.packageReady(a)) continue;
        if (a.startWhen?.flag && !this.deps.flag(a.startWhen.flag)) continue;
        if (a.startWhen?.minDay && today < a.startWhen.minDay) continue;
        s.plots[a.plot] = { stage: 'ANNOUNCED', since: today, arrival: a.id };
        changes.push(`${a.plot}:ANNOUNCED`);
        break; // одно новое знакомство за раз
      }
    }
    for (const r of this.config.routes) {
      const closed = s.routes[r.id] === 'CLOSED_SURVEY' || s.routes[r.id] === 'CLOSED_REPAIR';
      const w = r.opensWhen;
      if (closed && w && (!w.flag || this.deps.flag(w.flag)) && (!w.minDay || today >= w.minDay)) {
        s.routes[r.id] = 'READY_TO_OPEN';
        changes.push(`${r.id}:READY_TO_OPEN`);
      }
      if (s.routes[r.id] === 'READY_TO_OPEN' && r.destination && this.deps.mapReady(r.destination.map, r.destination.spawn)) {
        s.routes[r.id] = 'OPEN';
        changes.push(`${r.id}:OPEN`);
      }
    }
    if (changes.length) this.save(s);
    else this.syncFlags(s);
    return changes;
  }
}
