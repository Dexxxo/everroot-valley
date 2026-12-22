/**
 * CharacterStateMachine — что персонаж делает сейчас и что ему разрешено.
 * Общая для игрока и NPC. Каждое состояние описывает допустимые действия,
 * может ли ручное движение прервать его и в какие состояния из него можно перейти.
 */
export type CharacterState =
  | 'idle'
  | 'moving'
  | 'autoMoving'
  | 'interacting'
  | 'usingTool'
  | 'casting'
  | 'sitting'
  | 'working'
  | 'sleeping'
  | 'dialogue'
  | 'cutscene'
  | 'transition'
  | 'building';

export interface StateRules {
  /** Можно ли управлять движением. */
  canMove: boolean;
  /** Можно ли начинать действия (инструмент, взаимодействие, магия). */
  canAct: boolean;
  /** Прерывается ли ручным движением (с отменой действия). */
  cancelOnMove: boolean;
  /** Блокирует ли состояние игровое время (диалоги, сцены, строительство). */
  pausesTime: boolean;
}

export const STATE_RULES: Record<CharacterState, StateRules> = {
  idle: { canMove: true, canAct: true, cancelOnMove: false, pausesTime: false },
  moving: { canMove: true, canAct: true, cancelOnMove: false, pausesTime: false },
  autoMoving: { canMove: true, canAct: true, cancelOnMove: true, pausesTime: false },
  interacting: { canMove: false, canAct: false, cancelOnMove: false, pausesTime: false },
  usingTool: { canMove: false, canAct: false, cancelOnMove: false, pausesTime: false },
  casting: { canMove: false, canAct: false, cancelOnMove: false, pausesTime: false },
  sitting: { canMove: true, canAct: true, cancelOnMove: true, pausesTime: false },
  working: { canMove: true, canAct: true, cancelOnMove: true, pausesTime: false },
  sleeping: { canMove: false, canAct: false, cancelOnMove: false, pausesTime: false },
  dialogue: { canMove: false, canAct: false, cancelOnMove: false, pausesTime: true },
  cutscene: { canMove: false, canAct: false, cancelOnMove: false, pausesTime: true },
  transition: { canMove: false, canAct: false, cancelOnMove: false, pausesTime: false },
  building: { canMove: false, canAct: false, cancelOnMove: false, pausesTime: true },
};

/** Запрещённые переходы. Всё, что не запрещено, разрешено. */
const FORBIDDEN: Partial<Record<CharacterState, CharacterState[]>> = {
  sleeping: ['moving', 'autoMoving', 'usingTool', 'casting', 'interacting', 'sitting'],
  usingTool: ['casting', 'interacting', 'sitting', 'sleeping', 'building'],
  casting: ['usingTool', 'interacting', 'sitting', 'sleeping', 'building'],
  interacting: ['usingTool', 'casting'],
  transition: ['usingTool', 'casting', 'interacting', 'sitting', 'building'],
};

export interface StateChange {
  from: CharacterState;
  to: CharacterState;
}

export class CharacterStateMachine {
  private current: CharacterState = 'idle';
  private onExitHandlers = new Map<CharacterState, () => void>();
  private readonly listeners = new Set<(c: StateChange) => void>();

  get state(): CharacterState {
    return this.current;
  }

  get rules(): StateRules {
    return STATE_RULES[this.current];
  }

  canEnter(next: CharacterState): boolean {
    if (next === this.current) return true;
    return !(FORBIDDEN[this.current] ?? []).includes(next);
  }

  /**
   * Перейти в состояние. onExit вызывается при выходе из нового состояния любым путём
   * (завершение, отмена, принудительный переход) — например, для освобождения резервации.
   */
  enter(next: CharacterState, onExit?: () => void): boolean {
    if (!this.canEnter(next)) return false;
    if (next === this.current) {
      if (onExit) this.onExitHandlers.set(next, onExit);
      return true;
    }
    const prev = this.current;
    this.runExit(prev);
    this.current = next;
    if (onExit) this.onExitHandlers.set(next, onExit);
    this.listeners.forEach((l) => l({ from: prev, to: next }));
    return true;
  }

  /** Принудительный переход (сюжетная сцена, загрузка) — обходит запреты, но корректно выходит из текущего. */
  force(next: CharacterState): void {
    const prev = this.current;
    this.runExit(prev);
    this.current = next;
    this.listeners.forEach((l) => l({ from: prev, to: next }));
  }

  /** Вернуться в ожидание (действие завершено или отменено). */
  finish(): void {
    if (this.current !== 'idle') this.force('idle');
  }

  onChange(fn: (c: StateChange) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private runExit(state: CharacterState): void {
    const fn = this.onExitHandlers.get(state);
    this.onExitHandlers.delete(state);
    fn?.();
  }
}

/**
 * Буфер ввода: короткая очередь действий, нажатых во время текущего действия.
 * Размер и время жизни ограничены — команды не накапливаются бесконечно.
 */
export class ActionBuffer<T> {
  private queue: { action: T; at: number }[] = [];

  constructor(
    private readonly size = 2,
    private readonly ttlMs = 350,
  ) {}

  push(action: T, now: number): void {
    this.queue.push({ action, at: now });
    while (this.queue.length > this.size) this.queue.shift();
  }

  /** Взять самое раннее неустаревшее действие. */
  take(now: number): T | undefined {
    this.queue = this.queue.filter((q) => now - q.at <= this.ttlMs);
    return this.queue.shift()?.action;
  }

  clear(): void {
    this.queue = [];
  }

  get length(): number {
    return this.queue.length;
  }
}
