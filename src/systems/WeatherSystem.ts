/** Погода: модель и детерминированный прогноз (этап 2). */

export type WeatherKind =
  "sunny" | "cloudy" | "rain" | "storm" | "windy" | "snow" | "blossom";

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
export function forecastWeather(
  totalDay: number,
  season: string,
  seed: number,
  defs: WeatherDefinition[],
): WeatherKind {
  if (defs.length === 0) return "sunny";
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

export class WeatherSystem {
  seed = 1;

  constructor(readonly defs: WeatherDefinition[]) {}

  forecast(totalDay: number, season: string): WeatherKind {
    // Первый день игры всегда ясный — посадить и полить первые семена.
    if (totalDay <= 1) return "sunny";
    return forecastWeather(totalDay, season, this.seed, this.defs);
  }

  definition(kind: WeatherKind): WeatherDefinition | undefined {
    return this.defs.find((d) => d.id === kind);
  }

  isRain(kind: WeatherKind): boolean {
    return kind === "rain" || kind === "storm";
  }

  serialize(): WeatherState {
    return { seed: this.seed };
  }

  deserialize(s: WeatherState): void {
    this.seed = s.seed >>> 0 || 1;
  }

  reset(
    seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0,
  ): void {
    this.seed = seed || 1;
  }
}
