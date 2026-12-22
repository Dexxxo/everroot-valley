import { parseClock } from "../core/GameClock";
import type { LightingConfig, LightingPhase } from "../data/types";

/**
 * Освещение по времени суток. Ключевые кадры цвета (множитель для всей сцены) задаются
 * в public/data/lighting.json и плавно интерполируются. Фаза (рассвет, утро, день,
 * закат, ночь) нужна интерфейсу, музыке и будущим событиям.
 *
 * Будущие источники света (окна, фонари, костры) — отдельный слой с аддитивным
 * смешиванием; ассеты перечислены в категории «Освещение» манифеста.
 */
export interface RGB {
  r: number;
  g: number;
  b: number;
}

interface ParsedKeyframe {
  minute: number;
  color: RGB;
}

export function hexToRgb(hex: string): RGB {
  const v = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(v)) throw new Error(`Неверный цвет: ${hex}`);
  return {
    r: parseInt(v.slice(0, 2), 16),
    g: parseInt(v.slice(2, 4), 16),
    b: parseInt(v.slice(4, 6), 16),
  };
}

export function rgbToNumber({ r, g, b }: RGB): number {
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

export class LightingModel {
  private readonly keyframes: ParsedKeyframe[];
  private readonly phases: {
    id: LightingPhase;
    from: number;
    to: number;
    label: string;
  }[];

  constructor(config: LightingConfig) {
    if (config.keyframes.length < 2)
      throw new Error("Нужно минимум два ключевых кадра освещения");
    this.keyframes = config.keyframes
      .map((k) => ({ minute: parseClock(k.time), color: hexToRgb(k.color) }))
      .sort((a, b) => a.minute - b.minute);
    this.phases = config.phases.map((p) => ({
      id: p.id,
      label: p.label,
      from: parseClock(p.from),
      to: parseClock(p.to),
    }));
  }

  /** Цвет освещения в данную (дробную) минуту. */
  colorAt(minute: number): RGB {
    const ks = this.keyframes;
    if (minute <= ks[0].minute) return { ...ks[0].color };
    const last = ks[ks.length - 1];
    if (minute >= last.minute) return { ...last.color };
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i];
      const b = ks[i + 1];
      if (minute >= a.minute && minute <= b.minute) {
        const t = smoothstep((minute - a.minute) / (b.minute - a.minute));
        return {
          r: a.color.r + (b.color.r - a.color.r) * t,
          g: a.color.g + (b.color.g - a.color.g) * t,
          b: a.color.b + (b.color.b - a.color.b) * t,
        };
      }
    }
    return { ...last.color };
  }

  phaseAt(minute: number): LightingPhase {
    for (const p of this.phases) {
      if (minute >= p.from && minute < p.to) return p.id;
    }
    return "night";
  }

  phaseLabel(phase: LightingPhase): string {
    return this.phases.find((p) => p.id === phase)?.label ?? phase;
  }
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}
