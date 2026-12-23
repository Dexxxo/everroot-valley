/**
 * Живой свет города (docs/EVERWOOD_LIGHT_AND_TIME.md, первый срез): у каждого здания свои
 * группы света, которые включаются по состоянию игры — кто дома, открыта ли лавка, идёт ли
 * праздник, — а не одним общим фильтром. Окна разных домов зажигаются и гаснут в разное
 * время; пустующие дома тёмные; уличные фонари — по сумеркам.
 *
 * Свет — только мягкие пятна поверх мира (окно → тёплое пятно на мостовой и слабый ореол у
 * стекла). Рисунок домов не меняется: настоящие «погашенные» окна появятся вместе с unlit-
 * вариантами фасадов от ChatGPT (см. docs/ASSET_TZ_LIGHTING.md).
 *
 * Здесь чистая логика: что горит при данном состоянии. Рисует WorldScene через LightLayer.
 */

export type LightRule =
  /** Уличный фонарь: в сумерках и ночью. */
  | { kind: 'street' }
  /** Жилые окна: житель дома (скрытый узел home) и ещё не спит. */
  | { kind: 'home'; npcs: string[]; nodes?: string[]; until?: string }
  /** Витрина: в часы работы, когда стемнело; после закрытия гаснет (кроме события). */
  | { kind: 'shop'; open: string; close: string; event?: string }
  /** Работа: житель в рабочем узле (мастерская, архив) — горит, пока он там. */
  | { kind: 'work'; npc: string; nodes: string[] };

export interface LightSourceDef {
  /** Смещение от якоря здания. */
  x: number;
  y: number;
  radius: number;
  asset?: string;
  color?: string;
  /** Сила 0..1 относительно обычного окна. */
  level?: number;
}

export interface LightGroupDef {
  id: string;
  map: string;
  /** Объект карты, к которому привязан свет (сдвигается вместе со зданием). */
  anchor: string;
  rule: LightRule;
  sources: LightSourceDef[];
}

export interface LightGroupsConfig {
  groups: LightGroupDef[];
  /** Свет у объектов по типу (уличные фонари и т. п.). */
  entityLights?: Record<string, { rule?: LightRule; sources: LightSourceDef[] }>;
  /**
   * Фасады с честным светом (docs/THOMAS_LIGHTING_ART.md): вместо нарисованного горящим атласа —
   * погашенная база `unlit`, поверх неё патчи стёкол, которые включает группа света.
   */
  facades?: Record<string, { unlit: string; patches: { group: string; asset: string }[] }>;
}

export interface LightWorld {
  minute: number;
  /** 0 — день, 1 — глубокая ночь (как в LightLayer). */
  darkness: number;
  npcNode(npc: string): string | undefined;
  /** Идёт ли сейчас событие с этим id на этой карте. */
  eventOpen(id: string): boolean;
  /** Идёт ли любое событие на этой карте (праздничный свет). */
  anyEvent: boolean;
}

const hhmm = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

/** Сила группы 0..1 (0 — не горит). */
export function groupLevel(rule: LightRule, w: LightWorld): number {
  const dusk = w.darkness > 0.04;
  switch (rule.kind) {
    case 'street':
      return dusk ? 1 : 0;
    case 'home': {
      if (!dusk) return 0;
      const until = hhmm(rule.until ?? '22:30');
      // после полуночи (минуты > 24*60) — все спят
      if (w.minute >= until) return 0;
      const nodes = rule.nodes ?? ['home'];
      return rule.npcs.some((n) => nodes.includes(w.npcNode(n) ?? '')) ? 1 : 0;
    }
    case 'shop': {
      if (rule.event && w.eventOpen(rule.event)) return dusk ? 1 : 0.35;
      const open = w.minute >= hhmm(rule.open) && w.minute < hhmm(rule.close);
      if (!open) return 0;
      // открытая лавка: днём не светится, в сумерках и пасмурно — слабо
      return dusk ? 0.8 : 0;
    }
    case 'work':
      return dusk && rule.nodes.includes(w.npcNode(rule.npc) ?? '') ? 0.9 : 0;
  }
}

export interface ResolvedLight {
  id: string;
  x: number;
  y: number;
  radius: number;
  asset: string;
  color: number;
  level: number;
}

/** Все источники карты с их текущей силой. */
export function resolveLights(
  cfg: LightGroupsConfig,
  mapId: string,
  anchors: (id: string) => { x: number; y: number } | undefined,
  entities: { id: string; defId: string; x: number; y: number }[],
  w: LightWorld,
): ResolvedLight[] {
  const out: ResolvedLight[] = [];
  const push = (id: string, ax: number, ay: number, s: LightSourceDef, level: number) =>
    out.push({
      id,
      x: ax + s.x,
      y: ay + s.y,
      radius: s.radius,
      asset: s.asset ?? 'light.window_glow',
      color: parseInt((s.color ?? '#ffc978').slice(1), 16),
      level: level * (s.level ?? 1),
    });
  for (const g of cfg.groups) {
    if (g.map !== mapId) continue;
    const a = anchors(g.anchor);
    if (!a) continue;
    const level = groupLevel(g.rule, w);
    g.sources.forEach((s, i) => push(`lg:${g.id}:${i}`, a.x, a.y, s, level));
  }
  for (const e of entities) {
    const def = cfg.entityLights?.[e.defId];
    if (!def) continue;
    const rule = def.rule ?? { kind: 'street' };
    // в праздник фонари горят чуть ярче
    const level = groupLevel(rule, w) * (w.anyEvent ? 1.15 : 1);
    def.sources.forEach((s, i) => push(`el:${e.id}:${i}`, e.x, e.y, s, level));
  }
  return out;
}
