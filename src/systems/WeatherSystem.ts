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
