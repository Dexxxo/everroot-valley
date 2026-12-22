import type { StatsSystem } from "./CharacterStats";

/**
 * Магия: реестр заклинаний (SpellRegistry), мана (через StatsSystem), открытие
 * заклинаний (через UnlockSystem) и универсальные обработчики эффектов.
 *
 * Заклинание — это данные (public/data/spells.json). Отдельных классов под каждое
 * заклинание нет: эффекты выполняют зарегистрированные обработчики (apply_status,
 * restore_stat, skill_xp, set_flag…). Новое заклинание = новая запись в данных.
 *
 * Порядок применения: проверка → анимация cast_magic → событие spell_release →
 * release(): списание маны, эффекты, перезарядка — ровно один раз. Если каст прерван
 * до spell_release, ничего не тратится.
 */
export interface SpellEffect {
  handler: string;
  [key: string]: unknown;
}

export interface SpellDefinition {
  id: string;
  name: string;
  description: string;
  school: string;
  requiredLevel: number;
  manaCost: number;
  /** Перезарядка в игровых минутах. */
  cooldown: number;
  target: "self" | "tile" | "area" | "object";
  range: number;
  conditions: Record<string, unknown>[];
  animation: string;
  sfx: string;
  vfx: string;
  effects: SpellEffect[];
  unlock: string;
  status?: "planned";
}

export interface MagicSchool {
  id: string;
  name: string;
  description: string;
  skill: string;
}

export interface SpellContext {
  casterId: string;
  spell: SpellDefinition;
  magicPower: number;
}

export type SpellEffectHandler = (
  effect: SpellEffect,
  ctx: SpellContext,
) => void;

export class SpellRegistry {
  private readonly spells = new Map<string, SpellDefinition>();
  private readonly handlers = new Map<string, SpellEffectHandler>();

  constructor(
    spells: SpellDefinition[],
    readonly schools: MagicSchool[],
  ) {
    spells.forEach((s) => this.spells.set(s.id, s));
  }

  get(id: string): SpellDefinition | undefined {
    return this.spells.get(id);
  }

  all(): SpellDefinition[] {
    return [...this.spells.values()];
  }

  registerHandler(name: string, handler: SpellEffectHandler): void {
    this.handlers.set(name, handler);
  }

  handler(name: string): SpellEffectHandler | undefined {
    return this.handlers.get(name);
  }

  /** Все обработчики заклинания зарегистрированы? */
  isImplemented(spell: SpellDefinition): boolean {
    return spell.effects.every((e) => this.handlers.has(e.handler));
  }
}

export type CastBlock =
  | "unknown"
  | "planned"
  | "locked"
  | "level"
  | "mana"
  | "cooldown"
  | "condition"
  | "not_implemented";

export interface MagicState {
  cooldowns: Record<string, number>;
}

export interface MagicDeps {
  stats: StatsSystem;
  hasUnlock(id: string): boolean;
  schoolLevel(skill: string): number;
  checkCondition(c: Record<string, unknown>): boolean;
  magicPower(): number;
}

export class MagicSystem {
  private cooldowns = new Map<string, number>();

  constructor(
    readonly registry: SpellRegistry,
    private readonly deps: MagicDeps,
  ) {}

  known(): SpellDefinition[] {
    return this.registry
      .all()
      .filter((s) => s.status !== "planned" && this.deps.hasUnlock(s.unlock));
  }

  cooldownLeft(id: string): number {
    return this.cooldowns.get(id) ?? 0;
  }

  canCast(id: string): { ok: true } | { ok: false; reason: CastBlock } {
    const s = this.registry.get(id);
    if (!s) return { ok: false, reason: "unknown" };
    if (s.status === "planned") return { ok: false, reason: "planned" };
    if (!this.deps.hasUnlock(s.unlock)) return { ok: false, reason: "locked" };
    if (!this.registry.isImplemented(s))
      return { ok: false, reason: "not_implemented" };
    const school = this.registry.schools.find((x) => x.id === s.school);
    if (school && this.deps.schoolLevel(school.skill) < s.requiredLevel)
      return { ok: false, reason: "level" };
    if (this.cooldownLeft(id) > 0) return { ok: false, reason: "cooldown" };
    if (this.deps.stats.get("mana") < s.manaCost)
      return { ok: false, reason: "mana" };
    if (!s.conditions.every((c) => this.deps.checkCondition(c)))
      return { ok: false, reason: "condition" };
    return { ok: true };
  }

  /** Момент spell_release: списать ману, применить эффекты, запустить перезарядку. */
  release(id: string, casterId = "player"): boolean {
    const check = this.canCast(id);
    if (!check.ok) return false;
    const s = this.registry.get(id)!;
    if (!this.deps.stats.spend("mana", s.manaCost)) return false;
    const ctx: SpellContext = {
      casterId,
      spell: s,
      magicPower: this.deps.magicPower(),
    };
    for (const e of s.effects) this.registry.handler(e.handler)!(e, ctx);
    if (s.cooldown > 0) this.cooldowns.set(id, s.cooldown);
    return true;
  }

  /** Продвинуть перезарядки на игровые минуты. */
  tick(gameMinutes: number): void {
    for (const [id, left] of this.cooldowns) {
      const next = left - gameMinutes;
      if (next <= 0) this.cooldowns.delete(id);
      else this.cooldowns.set(id, next);
    }
  }

  serialize(): MagicState {
    return { cooldowns: Object.fromEntries(this.cooldowns) };
  }

  deserialize(state: MagicState): void {
    this.cooldowns = new Map(Object.entries(state.cooldowns ?? {}));
  }

  reset(): void {
    this.cooldowns.clear();
  }
}
