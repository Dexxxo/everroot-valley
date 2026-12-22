/**
 * Игровое время.
 * - 10 игровых минут = 7 реальных секунд (1 игровая минута = 700 мс).
 * - День начинается в 06:00 и заканчивается в 02:00 следующих суток (минута 1560 от полуночи дня).
 * - Время останавливается, пока активна хотя бы одна причина паузы (диалог, кат-сцена, меню...).
 *
 * Время хранится как дробное число минут от полуночи текущего игрового дня, поэтому освещение
 * меняется плавно, а интерфейс показывает время шагами по 10 минут, как в Stardew Valley.
 */
export const REAL_MS_PER_GAME_MINUTE = 700;
export const DAY_START_MINUTE = 6 * 60; // 06:00
export const DAY_END_MINUTE = 26 * 60; // 02:00 следующих суток
export const TICK_MINUTES = 10;

export type PauseReason =
  "dialogue" | "cutscene" | "menu" | "transition" | "system" | string;

export interface GameClockState {
  minute: number;
}

export interface GameClockListener {
  /** Каждые 10 игровых минут. */
  onTick?(minute: number): void;
  /** Наступило 02:00 — игрок обессилел. */
  onDayEnd?(): void;
}

export class GameClock {
  private minute = DAY_START_MINUTE;
  /** Прошедшее время дня в целых микросекундах — без накопления ошибок округления float. */
  private elapsedUs = 0;
  private readonly pauseReasons = new Set<PauseReason>();
  private dayEnded = false;
  /** Множитель скорости для отладки (не сохраняется). */
  speed = 1;

  constructor(public listener: GameClockListener = {}) {}

  /** Продвинуть время на dtMs реальных миллисекунд. */
  update(dtMs: number): void {
    if (this.isPaused || this.dayEnded || dtMs <= 0) return;
    const prevTick = Math.floor(this.minute / TICK_MINUTES);
    this.elapsedUs += Math.round(dtMs * this.speed * 1000);
    this.minute = Math.min(
      DAY_END_MINUTE,
      DAY_START_MINUTE + this.elapsedUs / (REAL_MS_PER_GAME_MINUTE * 1000),
    );
    const tick = Math.floor(this.minute / TICK_MINUTES);
    for (let t = prevTick + 1; t <= tick; t++)
      this.listener.onTick?.(t * TICK_MINUTES);
    if (this.minute >= DAY_END_MINUTE) {
      this.dayEnded = true;
      this.listener.onDayEnd?.();
    }
  }

  pause(reason: PauseReason): void {
    this.pauseReasons.add(reason);
  }

  resume(reason: PauseReason): void {
    this.pauseReasons.delete(reason);
  }

  get isPaused(): boolean {
    return this.pauseReasons.size > 0;
  }

  get activePauseReasons(): PauseReason[] {
    return [...this.pauseReasons];
  }

  /** Точное (дробное) время в минутах от полуночи. */
  get exactMinute(): number {
    return this.minute;
  }

  /** Время для интерфейса: округлено вниз до 10 минут. */
  get displayMinute(): number {
    return Math.floor(this.minute / TICK_MINUTES) * TICK_MINUTES;
  }

  get isDayOver(): boolean {
    return this.dayEnded;
  }

  /** Начать новый день в 06:00. Календарь продвигает вызывающая сторона. */
  startNewDay(): void {
    this.minute = DAY_START_MINUTE;
    this.elapsedUs = 0;
    this.dayEnded = false;
  }

  setMinute(minute: number): void {
    this.minute = Math.max(DAY_START_MINUTE, Math.min(DAY_END_MINUTE, minute));
    this.elapsedUs = Math.round(
      (this.minute - DAY_START_MINUTE) * REAL_MS_PER_GAME_MINUTE * 1000,
    );
    this.dayEnded = this.minute >= DAY_END_MINUTE;
  }

  serialize(): GameClockState {
    return { minute: this.displayMinute };
  }

  deserialize(state: GameClockState): void {
    this.setMinute(state.minute);
  }
}

/** 06:00, 13:40, 00:30 (для времени после полуночи), 02:00. */
export function formatClock(minute: number): string {
  const m = Math.floor(minute) % (24 * 60);
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** "18:30" -> 1110, "25:00" -> 1500. */
export function parseClock(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) throw new Error(`Неверный формат времени: "${value}"`);
  return Number(match[1]) * 60 + Number(match[2]);
}
