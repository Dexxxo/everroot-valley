/**
 * Расписания NPC (этап 03). Каждый житель описан данными (npcs.json): точки маршрута
 * (узлы на картах), связи между ними (пешком или через дверь) и расписание «во столько-то —
 * быть в таком-то узле». Планировщик сам прокладывает путь по графу узлов.
 *
 * Пока NPC на той же карте, что и игрок, его ведёт сцена: настоящее движение через
 * CharacterMotor и A*, без телепортации на глазах. На других картах планировщик
 * продвигает его сам по прямой с той же скоростью. Двери — мгновенный переход
 * (NPC скрывается за дверью и появляется по ту сторону).
 *
 * Потребностей (голод, сон, гигиена) у NPC нет: поведение задают расписание, цели и события.
 */
import type { Direction } from '../data/types';
import { parseHHMM } from './EconomySystem';

export interface NpcNode {
  map: string;
  x: number;
  y: number;
  /** Узел внутри дома, куда игрок не заходит: NPC не виден. */
  hidden?: boolean;
  facing?: Direction;
}

export interface NpcScheduleEntry {
  at: string;
  node: string;
  activity?: string;
  /**
   * Условие записи (день недели, погода, сюжет): если не выполнено, запись пропускается
   * и продолжается предыдущее занятие. Язык условий — общий язык сценариев.
   */
  when?: unknown;
}

/** Как житель выглядит, когда занят делом в узле расписания. */
export interface NpcActivityDef {
  /** Клип (базового или дополнительного листа). */
  clip: string;
  /** Подпись для дневника и отладки: «работает за верстаком». */
  label?: string;
}

export interface NpcDefinitionData {
  id: string;
  name: string;
  age?: number;
  profession?: string;
  traits?: string[];
  sprite: string;
  /** Скорость ходьбы, px/с. */
  speed: number;
  startNode: string;
  nodes: Record<string, NpcNode>;
  links: [string, string, 'walk' | 'door'][];
  schedule: NpcScheduleEntry[];
  /**
   * Варианты расписания по обстоятельствам (сюжет, сезон): первый подходящий
   * заменяет обычное расписание. Условия — язык сценариев (флаги, сезон, статусы).
   */
  variants?: { when: unknown; schedule: NpcScheduleEntry[] }[];
  /** Сценарий разговора. */
  dialogue: string;
  /** Дополнительные листы анимаций (ID ассетов): их клипы добавляются к базовому листу. */
  sheets?: string[];
  /**
   * Модульная фигура: слои поверх базы (тело → лицо → одежда → причёска → аксессуары),
   * все в раскладке базы кадр в кадр. Без поля — житель нарисован одним листом.
   */
  layers?: string[];
  /**
   * Слои рабочих листов: для листа из sheets — по ассету на каждый слой из layers
   * (null — слой на время клипа скрыт). Так смена одежды не ломает рабочую анимацию.
   */
  layerSheets?: Record<string, (string | null)[]>;
  /** 0.7.8: слои под телом (задние волосы, плащ) и их варианты для рабочих листов. */
  under?: string[];
  underSheets?: Record<string, (string | null)[]>;
  /** Животное (MODULAR_ART_MASTER_PLAN.md §2): без диалога, бродит, ходит за хозяином. */
  animal?: AnimalBehaviour;
  /** Показывать, только когда графика готова (не выводить заглушку в обычной игре). */
  requiresArt?: boolean;
  /** Занятия расписания → поза/цикл на месте. Неописанные занятия — обычная стойка. */
  activities?: Record<string, NpcActivityDef>;
}

export interface AnimalBehaviour {
  /** Хозяин: если он на той же карте, животное держится позади него. */
  owner?: string;
  /** Зона брождения на карте (x, y, w, h), если хозяина рядом нет. */
  zone?: { map: string; x: number; y: number; w: number; h: number };
  /** «Влево» рисуется зеркалом строки «вбок» (симметричный окрас). */
  mirrorSide?: boolean;
}

export interface NpcState {
  id: string;
  node: string;
  goal: string;
  route: string[];
  map: string;
  x: number;
  y: number;
  hidden: boolean;
  facing: Direction;
  activity?: string;
}

export type NpcEvent = { type: 'door'; id: string; from: string; to: string } | { type: 'arrived'; id: string; node: string };

export class NpcScheduler {
  private readonly defs = new Map<string, NpcDefinitionData>();
  private states = new Map<string, NpcState>();
  /** NPC, которых сейчас ведёт сцена (они на карте игрока). */
  private readonly driven = new Set<string>();
  /** Проверка условий вариантов расписания (задаёт сессия). */
  conditionCheck: (c: unknown) => boolean = () => false;
  /** Временный распорядок на день (праздник): если вернул записи, они важнее вариантов. */
  scheduleOverride: (id: string) => NpcScheduleEntry[] | undefined = () => undefined;

  constructor(defs: NpcDefinitionData[]) {
    for (const d of defs) {
      if (!d.nodes[d.startNode]) throw new Error(`NPC ${d.id}: нет стартового узла ${d.startNode}`);
      for (const [a, b] of d.links) if (!d.nodes[a] || !d.nodes[b]) throw new Error(`NPC ${d.id}: связь с неизвестным узлом ${a}–${b}`);
      for (const e of [d.schedule, ...(d.variants ?? []).map((v) => v.schedule)].flat()) if (!d.nodes[e.node]) throw new Error(`NPC ${d.id}: в расписании неизвестный узел ${e.node}`);
      this.defs.set(d.id, d);
    }
    this.reset();
  }

  definition(id: string): NpcDefinitionData | undefined {
    return this.defs.get(id);
  }

  all(): NpcDefinitionData[] {
    return [...this.defs.values()];
  }

  state(id: string): NpcState | undefined {
    return this.states.get(id);
  }

  /** Узел, где NPC должен быть в эту минуту (последняя запись расписания не позже minute). */
  goalAt(id: string, minute: number): { node: string; activity?: string } {
    const d = this.defs.get(id)!;
    const schedule = this.scheduleOverride(id) ?? d.variants?.find((v) => this.conditionCheck(v.when))?.schedule ?? d.schedule;
    let best: NpcScheduleEntry | undefined;
    for (const e of schedule) {
      if (e.when !== undefined && !this.conditionCheck(e.when)) continue;
      const t = parseHHMM(e.at);
      if (t <= minute && (!best || t >= parseHHMM(best.at))) best = e;
    }
    return best ? { node: best.node, activity: best.activity } : { node: d.startNode };
  }

  /** Путь по графу узлов (BFS), без начального узла. */
  route(id: string, from: string, to: string): string[] {
    const d = this.defs.get(id)!;
    if (from === to) return [];
    const prev = new Map<string, string>([[from, from]]);
    const queue = [from];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const [a, b] of d.links) {
        const next = a === cur ? b : b === cur ? a : null;
        if (!next || prev.has(next)) continue;
        prev.set(next, cur);
        if (next === to) {
          const path = [to];
          let p = cur;
          while (p !== from) {
            path.unshift(p);
            p = prev.get(p)!;
          }
          return path;
        }
        queue.push(next);
      }
    }
    return [];
  }

  linkKind(id: string, a: string, b: string): 'walk' | 'door' {
    const d = this.defs.get(id)!;
    return d.links.find(([x, y]) => (x === a && y === b) || (x === b && y === a))?.[2] ?? 'walk';
  }

  /** Следующий узел маршрута и способ туда попасть. */
  nextStep(id: string): { node: string; target: NpcNode; kind: 'walk' | 'door' } | null {
    const s = this.states.get(id);
    if (!s || !s.route.length) return null;
    const d = this.defs.get(id)!;
    const node = s.route[0];
    return { node, target: d.nodes[node], kind: this.linkKind(id, s.node, node) };
  }

  /** Сцена берёт NPC под своё управление (он на карте игрока) или отпускает. */
  setDriven(id: string, on: boolean): void {
    if (on) this.driven.add(id);
    else this.driven.delete(id);
  }

  isDriven(id: string): boolean {
    return this.driven.has(id);
  }

  /** Сцена сообщает фактическое положение ведомого NPC. */
  setPosition(id: string, x: number, y: number, facing?: Direction): void {
    const s = this.states.get(id);
    if (!s) return;
    s.x = x;
    s.y = y;
    if (facing) s.facing = facing;
  }

  /** Сцена довела NPC до следующего узла. */
  arrive(id: string): NpcEvent[] {
    const s = this.states.get(id);
    const step = this.nextStep(id);
    if (!s || !step) return [];
    return this.reach(s, step.node);
  }

  private reach(s: NpcState, node: string): NpcEvent[] {
    const d = this.defs.get(s.id)!;
    const n = d.nodes[node];
    s.node = node;
    s.route.shift();
    s.map = n.map;
    s.x = n.x;
    s.y = n.y;
    s.hidden = !!n.hidden;
    if (n.facing && !s.route.length) s.facing = n.facing;
    return s.route.length ? [] : [{ type: 'arrived', id: s.id, node }];
  }

  /** Обновление за dt реальных секунд игрового времени (часы идут). */
  update(dt: number, minute: number): NpcEvent[] {
    const events: NpcEvent[] = [];
    for (const s of this.states.values()) {
      const d = this.defs.get(s.id)!;
      const goal = this.goalAt(s.id, minute);
      s.activity = goal.activity;
      if (goal.node !== s.goal) {
        s.goal = goal.node;
        s.route = this.route(s.id, s.node, goal.node);
      }
      // Двери проходятся сразу; ходьба — сценой (если ведёт) или по прямой.
      let guard = 8;
      while (s.route.length && guard-- > 0) {
        const step = this.nextStep(s.id)!;
        if (step.kind === 'door') {
          const from = s.node;
          events.push({ type: 'door', id: s.id, from, to: step.node }, ...this.reach(s, step.node));
          continue;
        }
        if (this.driven.has(s.id)) break;
        const dx = step.target.x - s.x;
        const dy = step.target.y - s.y;
        const dist = Math.hypot(dx, dy);
        const travel = d.speed * dt;
        if (dist <= travel) {
          events.push(...this.reach(s, step.node));
          continue;
        }
        s.x += (dx / dist) * travel;
        s.y += (dy / dist) * travel;
        s.facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
        break;
      }
    }
    return events;
  }

  /** Описание занятия, которым житель занят сейчас (если он на месте и оно описано). */
  activityDef(id: string): NpcActivityDef | undefined {
    const s = this.states.get(id);
    if (!s || s.route.length || !s.activity) return undefined;
    if (s.node !== s.goal) return undefined;
    return this.defs.get(id)?.activities?.[s.activity];
  }

  /** Продавец на рабочем месте и никуда не идёт. */
  isAt(id: string, node: string): boolean {
    const s = this.states.get(id);
    return !!s && s.node === node && s.route.length === 0;
  }

  /** Новый день: жители проснулись дома (игрок в это время спит). */
  startDay(minute: number): void {
    for (const d of this.defs.values()) {
      const s = this.initial(d);
      const goal = this.goalAt(d.id, minute);
      s.goal = goal.node;
      s.route = this.route(d.id, s.node, goal.node);
      this.states.set(d.id, s);
    }
  }

  private initial(d: NpcDefinitionData): NpcState {
    const n = d.nodes[d.startNode];
    return { id: d.id, node: d.startNode, goal: d.startNode, route: [], map: n.map, x: n.x, y: n.y, hidden: !!n.hidden, facing: n.facing ?? 'down' };
  }

  serialize(): NpcState[] {
    return [...this.states.values()].map((s) => ({ ...s, route: [...s.route] }));
  }

  deserialize(list: NpcState[]): void {
    this.reset();
    for (const s of list ?? []) {
      const def = this.defs.get(s.id);
      if (!def || !def.nodes[s.node]) continue;
      const st: NpcState = { ...s, route: [...(s.route ?? [])] };
      // 07.0: карта города перестроена. Житель, сохранённый в старой точке (дальше 48 px от любой
      // своей точки на этой карте), встаёт в свою текущую точку; время, цели и отношения не трогаем.
      const near = Object.values(def.nodes).some((n) => n.map === st.map && Math.hypot(n.x - st.x, n.y - st.y) <= 48);
      if (!near) {
        const n = def.nodes[st.node];
        st.map = n.map;
        st.x = n.x;
        st.y = n.y;
        st.hidden = !!n.hidden;
        st.route = [];
      }
      this.states.set(s.id, st);
    }
  }

  reset(): void {
    this.states = new Map([...this.defs.values()].map((d) => [d.id, this.initial(d)]));
  }
}
