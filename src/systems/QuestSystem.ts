/** Задания: модель данных (этап 3). Условия и награды используют тот же язык условий и эффектов, что и сценарии. */
import type { Condition, Effect } from '../data/types';

export interface QuestObjective {
  id: string;
  description: string;
  /** Условие выполнения (флаг, предмет в инвентаре, отношение). */
  condition: Condition;
}

export interface QuestDefinition {
  id: string;
  title: string;
  description: string;
  giver?: string;
  objectives: QuestObjective[];
  rewards: Effect[];
  /** Условие появления задания. */
  availableWhen?: Condition;
  timeLimitDays?: number;
}

export interface QuestProgress {
  questId: string;
  status: 'active' | 'completed' | 'failed';
  completedObjectives: string[];
  startedDay: number;
}

// ---------- Трекер заданий для интерфейса (этап 02) ----------

export interface QuestObjectiveView {
  id: string;
  text: string;
  done: boolean;
  /** Для счётных целей: текущее и требуемое значение. */
  count?: [number, number];
}

export interface QuestRewards {
  gold?: number;
  items?: [string, number][];
  xp?: { skill: string; amount: number }[];
  flags?: string[];
}

export interface QuestObjectiveData {
  id: string;
  text: string;
  condition?: { flag: string };
  progress?: { flag: string; target: number };
  /** Любое условие языка открытий (предмет в сумке, навык, день…). */
  check?: unknown;
  /** 0.7.17: где выполнить цель — для компаса (src/systems/QuestCompass.ts). */
  where?: import('./QuestCompass').GoalWhere;
}

export interface QuestDataDefinition {
  id: string;
  title: string;
  description: string;
  giver?: string;
  objectives: QuestObjectiveData[];
  /** Условие появления (UnlockCondition). Без условия задание выдаётся явно (newGame.quests, next, сценарий). */
  availableWhen?: unknown;
  rewards?: QuestRewards;
  /** Задания, которые открываются после выполнения. */
  next?: string[];
  /**
   * 0.7.12: отдать предметы жителю в разговоре. Предмет — ID или `tag:<метка>` (любой с меткой).
   * После сдачи ставится флаг `flag`, затем идёт сценарий `script` (благодарность, выбор).
   */
  deliver?: { npc: string; items: [string, number][]; flag: string; script?: string; label?: string };
}

/** Состояние заданий вычисляется из флагов мира — отдельного сохранения не требует. */
export function evaluateQuest(
  def: QuestDataDefinition,
  flag: (k: string) => unknown,
  check: (c: unknown) => boolean = () => false,
): { done: boolean; objectives: QuestObjectiveView[] } {
  const objectives = def.objectives.map((o) => {
    if (o.progress) {
      const v = Number(flag(o.progress.flag) ?? 0);
      return { id: o.id, text: o.text, done: v >= o.progress.target, count: [Math.min(v, o.progress.target), o.progress.target] as [number, number] };
    }
    if (o.check) return { id: o.id, text: o.text, done: check(o.check) };
    return { id: o.id, text: o.text, done: Boolean(o.condition && flag(o.condition.flag)) };
  });
  return { done: objectives.every((o) => o.done), objectives };
}

export interface QuestTrackerState {
  active: string[];
  completed?: string[];
  /** Задания, награда за которые уже выдана (ровно один раз). */
  rewarded?: string[];
  startedDay?: Record<string, number>;
}

export interface QuestEnv {
  flag(k: string): unknown;
  check(c: unknown): boolean;
  today: number;
  /** Выдать награду. false — не получилось (нет места), попробуем позже. */
  reward(def: QuestDataDefinition): boolean;
}

/**
 * Задания: активные, выполненные, прогресс, однократная награда, цепочки,
 * появление по календарю и событиям мира. Тексты и условия — в quests.json.
 */
export class QuestTracker {
  active: string[] = [];
  completed = new Set<string>();
  rewarded = new Set<string>();
  startedDay: Record<string, number> = {};
  private readonly defs = new Map<string, QuestDataDefinition>();

  constructor(defs: QuestDataDefinition[]) {
    for (const d of defs) this.defs.set(d.id, d);
  }

  definition(id: string): QuestDataDefinition | undefined {
    return this.defs.get(id);
  }

  isCompleted(id: string): boolean {
    return this.completed.has(id);
  }

  start(id: string, today: number): boolean {
    if (!this.defs.has(id) || this.active.includes(id) || this.completed.has(id)) return false;
    this.active.push(id);
    this.startedDay[id] = today;
    return true;
  }

  /** Проверить прогресс. Возвращает выполненные и новые задания для уведомлений. */
  update(env: QuestEnv): { completed: QuestDataDefinition[]; started: QuestDataDefinition[] } {
    const out = { completed: [] as QuestDataDefinition[], started: [] as QuestDataDefinition[] };
    for (const d of this.defs.values()) {
      if (!d.availableWhen || this.active.includes(d.id) || this.completed.has(d.id)) continue;
      if (env.check(d.availableWhen) && this.start(d.id, env.today)) out.started.push(d);
    }
    for (const id of [...this.active]) {
      const d = this.defs.get(id);
      if (!d) continue;
      if (!evaluateQuest(d, env.flag, env.check).done) continue;
      if (!this.rewarded.has(id)) {
        if (!env.reward(d)) continue; // нет места — задание ждёт, награда не теряется
        this.rewarded.add(id);
      }
      this.active = this.active.filter((x) => x !== id);
      this.completed.add(id);
      out.completed.push(d);
      for (const n of d.next ?? []) if (this.start(n, env.today)) out.started.push(this.defs.get(n)!);
    }
    return out;
  }

  /** Забыть задание целиком (повторяемые просьбы): снова можно начать. */
  forget(id: string): void {
    this.active = this.active.filter((x) => x !== id);
    this.completed.delete(id);
    this.rewarded.delete(id);
    delete this.startedDay[id];
  }

  /** Снять активное задание без награды (истёк срок). */
  drop(id: string): void {
    this.active = this.active.filter((x) => x !== id);
    delete this.startedDay[id];
  }

  serialize(): QuestTrackerState {
    return { active: [...this.active], completed: [...this.completed], rewarded: [...this.rewarded], startedDay: { ...this.startedDay } };
  }

  deserialize(s: QuestTrackerState): void {
    this.active = [...(s.active ?? [])];
    this.completed = new Set(s.completed ?? []);
    this.rewarded = new Set(s.rewarded ?? []);
    this.startedDay = { ...(s.startedDay ?? {}) };
  }

  reset(initial: string[]): void {
    this.active = [...initial];
    this.completed.clear();
    this.rewarded.clear();
    this.startedDay = Object.fromEntries(initial.map((id) => [id, 1]));
  }
}
