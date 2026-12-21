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

export interface QuestDataDefinition {
  id: string;
  title: string;
  description: string;
  objectives: { id: string; text: string; condition?: { flag: string }; progress?: { flag: string; target: number } }[];
}

/** Состояние заданий вычисляется из флагов мира — отдельного сохранения не требует. */
export function evaluateQuest(def: QuestDataDefinition, flag: (k: string) => unknown): { done: boolean; objectives: QuestObjectiveView[] } {
  const objectives = def.objectives.map((o) => {
    if (o.progress) {
      const v = Number(flag(o.progress.flag) ?? 0);
      return { id: o.id, text: o.text, done: v >= o.progress.target, count: [Math.min(v, o.progress.target), o.progress.target] as [number, number] };
    }
    return { id: o.id, text: o.text, done: Boolean(o.condition && flag(o.condition.flag)) };
  });
  return { done: objectives.every((o) => o.done), objectives };
}
