/** Погода: модель и детерминированный прогноз (этап 2). */

export type WeatherKind = 'sunny' | 'cloudy' | 'rain' | 'storm' | 'windy' | 'snow' | 'blossom';

export interface WeatherDefinition {
  id: WeatherKind;
  label: string;
  /** Вероятность по сезонам. */
  chance: Record<string, number>;
  /** Ассеты эффектов (категория «Погода»). */
  effects: string[];
  /** Множитель освещения поверх суточного цикла. */
  lightTint?: string;
  /** Кадр иконки ui.icon.weather. */
  icon?: number;
  /** Поливает грядки под открытым небом. */
  watersCrops?: boolean;
}

/** Детерминированный прогноз: одинаковый день + seed дают одинаковую погоду (для сохранений и тестов). */
export function forecastWeather(totalDay: number, season: string, seed: number, defs: WeatherDefinition[]): WeatherKind {
  if (defs.length === 0) return 'sunny';
  let h = (seed ^ (totalDay * 2654435761)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
  const roll = (h % 10000) / 10000;
  let acc = 0;
  const total = defs.reduce((s, d) => s + (d.chance[season] ?? 0), 0) || 1;
  for (const d of defs) {
    acc += (d.chance[season] ?? 0) / total;
    if (roll < acc) return d.id;
  }
  return defs[defs.length - 1].id;
}

/**
 * Погода по дням (этап 03): прогноз детерминирован по seed мира и номеру дня,
 * поэтому перезагрузка не меняет погоду. На первом этапе — ясно, облачно, дождь.
 */
export interface WeatherState {
  seed: number;
}

/** Погода дня: утренняя и, если день меняется, вторая половина с минуты `at`. */
export interface WeatherDay {
  morning: WeatherKind;
  later?: WeatherKind;
  /** Минута суток, с которой погода меняется (10:00–16:00). */
  at?: number;
}

/** Во что может перейти погода днём. Зимой дождя нет — вместо него снег. */
const SHIFTS: Partial<Record<WeatherKind, WeatherKind[]>> = {
  sunny: ['cloudy'],
  cloudy: ['rain', 'sunny'],
  rain: ['cloudy', 'storm'],
  storm: ['rain'],
  windy: ['cloudy', 'sunny'],
  blossom: ['sunny', 'cloudy'],
  snow: ['cloudy'],
};

function mix(seed: number, day: number, salt: number): number {
  let h = (seed ^ Math.imul(day + salt * 7919, 2654435761)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class WeatherSystem {
  seed = 1;
  /** Доля дней, когда погода меняется днём. */
  shiftChance = 0.3;

  constructor(readonly defs: WeatherDefinition[]) {}

  /** Утренняя погода (прогноз на день). */
  forecast(totalDay: number, season: string): WeatherKind {
    // Первый день игры всегда ясный — посадить и полить первые семена.
    if (totalDay <= 1) return 'sunny';
    return forecastWeather(totalDay, season, this.seed, this.defs);
  }

  /** Весь день: утро и возможная смена днём. Детерминировано по seed и дню. */
  day(totalDay: number, season: string): WeatherDay {
    const morning = this.forecast(totalDay, season);
    if (totalDay <= 2) return { morning };
    if (mix(this.seed, totalDay, 1) >= this.shiftChance) return { morning };
    const allowed = (SHIFTS[morning] ?? []).filter((k) => this.allowedIn(k, season));
    if (!allowed.length) return { morning };
    const later = allowed[Math.floor(mix(this.seed, totalDay, 2) * allowed.length)];
    const at = 600 + Math.floor(mix(this.seed, totalDay, 3) * 13) * 30;
    return { morning, later, at };
  }

  /** Погода в эту минуту дня. */
  at(totalDay: number, season: string, minute: number): WeatherKind {
    const d = this.day(totalDay, season);
    return d.later && d.at !== undefined && minute >= d.at ? d.later : d.morning;
  }

  /** Может ли такая погода быть в этом сезоне (по шансам из weather.json). */
  allowedIn(kind: WeatherKind, season: string): boolean {
    const d = this.definition(kind);
    return !!d && (d.chance[season] ?? 0) > 0;
  }

  definition(kind: WeatherKind): WeatherDefinition | undefined {
    return this.defs.find((d) => d.id === kind);
  }

  isRain(kind: WeatherKind): boolean {
    return kind === 'rain' || kind === 'storm';
  }

  serialize(): WeatherState {
    return { seed: this.seed };
  }

  deserialize(s: WeatherState): void {
    this.seed = s.seed >>> 0 || 1;
  }

  reset(seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0): void {
    this.seed = seed || 1;
  }
}
