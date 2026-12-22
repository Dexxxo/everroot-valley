/**
 * SurfaceSystem и EnvironmentalReactionSystem.
 *
 * Поверхность под ногами определяется свойством surface тайлов (тайлсеты Tiled).
 * Реакции окружения описаны данными (public/data/surfaces.json): звук шага, частица,
 * вероятность. Эффекты намеренно редкие и ненавязчивые.
 */
export interface SurfaceDefinition {
  id: string;
  footstep?: string;
  particle?: string;
  particleChance?: number;
}

export interface SurfaceCatalog {
  default: string;
  surfaces: SurfaceDefinition[];
  ambient: {
    leafFall: { asset: string; perMinute: number; seasons: string[] };
    waterSparkle: { asset: string; perMinute: number };
  };
}

export interface ReactionRequest {
  sound?: string;
  particle?: string;
  x: number;
  y: number;
}

export class EnvironmentalReactionSystem {
  private readonly byId = new Map<string, SurfaceDefinition>();
  private lastSoundAt = -Infinity;
  /** Минимальный интервал между звуками шагов, мс (страховка от «пулемёта»). */
  minSoundIntervalMs = 140;

  constructor(
    readonly catalog: SurfaceCatalog,
    private readonly random: () => number = Math.random,
  ) {
    catalog.surfaces.forEach((s) => this.byId.set(s.id, s));
  }

  surface(id: string | undefined): SurfaceDefinition {
    return (
      this.byId.get(id ?? this.catalog.default) ??
      this.byId.get(this.catalog.default)!
    );
  }

  /** Реакция на событие шага (footstep_left / footstep_right). */
  footstep(
    surfaceId: string | undefined,
    x: number,
    y: number,
    nowMs: number,
  ): ReactionRequest {
    const s = this.surface(surfaceId);
    const req: ReactionRequest = { x, y };
    if (s.footstep && nowMs - this.lastSoundAt >= this.minSoundIntervalMs) {
      req.sound = s.footstep;
      this.lastSoundAt = nowMs;
    }
    if (s.particle && this.random() < (s.particleChance ?? 0))
      req.particle = s.particle;
    return req;
  }
}
