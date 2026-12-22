/** Календарь: 28 дней в сезоне, 4 сезона в году, неделя из 7 дней. */
export const DAYS_PER_SEASON = 28;
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export const DAYS_PER_WEEK = 7;

export interface CalendarState {
  day: number; // 1..28
  season: Season;
  year: number; // 1..
}

export class CalendarSystem {
  day = 1;
  seasonIndex = 0;
  year = 1;

  get season(): Season {
    return SEASONS[this.seasonIndex];
  }

  /** 0 = понедельник ... 6 = воскресенье. День 1 весны первого года — понедельник. */
  get weekday(): number {
    return (this.day - 1) % DAYS_PER_WEEK;
  }

  /** Сквозной номер дня с начала игры, начиная с 1. Удобен для памяти NPC и расписаний. */
  get totalDays(): number {
    return (
      (this.year - 1) * DAYS_PER_SEASON * SEASONS.length +
      this.seasonIndex * DAYS_PER_SEASON +
      this.day
    );
  }

  /** Продвинуть на один день. Возвращает true, если сменился сезон. */
  advanceDay(): boolean {
    this.day += 1;
    if (this.day > DAYS_PER_SEASON) {
      this.day = 1;
      this.seasonIndex += 1;
      if (this.seasonIndex >= SEASONS.length) {
        this.seasonIndex = 0;
        this.year += 1;
      }
      return true;
    }
    return false;
  }

  serialize(): CalendarState {
    return { day: this.day, season: this.season, year: this.year };
  }

  deserialize(state: CalendarState): void {
    const idx = SEASONS.indexOf(state.season);
    if (idx < 0) throw new Error(`Неизвестный сезон: ${state.season}`);
    if (state.day < 1 || state.day > DAYS_PER_SEASON)
      throw new Error(`Неверный день: ${state.day}`);
    this.day = state.day;
    this.seasonIndex = idx;
    this.year = Math.max(1, state.year);
  }
}
