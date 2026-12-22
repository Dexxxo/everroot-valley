/**
 * Характеристики героя: здоровье, энергия, мана (по умолчанию максимум 100, настраивается
 * в config/character.json) и временные эффекты.
 *
 * Принципы Everroot Valley: никаких обязательных бытовых потребностей и постоянно убывающих
 * шкал. Здоровье само не уменьшается. Энергия тратится только на работу инструментами
 * и добычу; ходьба, общение, магазины и строительство её не тратят. Мана скрыта
 * до сюжетного открытия магии.
 */
export type StatId = "health" | "energy" | "mana";

export interface StatConfig {
  max: number;
  start: number;
  hiddenUntilUnlock?: string;
}

export interface StatsState {
  values: Record<StatId, number>;
}

export class StatsSystem {
  private values: Record<StatId, number>;
  private readonly listeners = new Set<(stat: StatId, value: number) => void>();

  constructor(private readonly config: Record<StatId, StatConfig>) {
    this.values = {
      health: config.health.start,
      energy: config.energy.start,
      mana: config.mana.start,
    };
  }

  max(stat: StatId): number {
    return this.config[stat].max;
  }

  get(stat: StatId): number {
    return this.values[stat];
  }

  isHidden(stat: StatId, hasUnlock: (id: string) => boolean): boolean {
    const u = this.config[stat].hiddenUntilUnlock;
    return !!u && !hasUnlock(u);
  }

  /** Потратить, если хватает. Возвращает false без изменений, если не хватает. */
  spend(stat: StatId, amount: number): boolean {
    if (amount <= 0) return true;
    if (this.values[stat] < amount) return false;
    this.set(stat, this.values[stat] - amount);
    return true;
  }

  restore(stat: StatId, amount: number): void {
    if (amount > 0) this.set(stat, this.values[stat] + amount);
  }

  fill(stat: StatId): void {
    this.set(stat, this.max(stat));
  }

  set(stat: StatId, value: number): void {
    const v = Math.max(
      0,
      Math.min(this.max(stat), Math.round(value * 100) / 100),
    );
    if (v === this.values[stat]) return;
    this.values[stat] = v;
    this.listeners.forEach((l) => l(stat, v));
  }

  onChange(fn: (stat: StatId, value: number) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  serialize(): StatsState {
    return { values: { ...this.values } };
  }

  deserialize(state: StatsState): void {
    for (const k of ["health", "energy", "mana"] as StatId[]) {
      if (typeof state.values?.[k] === "number")
        this.values[k] = Math.max(0, Math.min(this.max(k), state.values[k]));
    }
  }

  reset(): void {
    this.values = {
      health: this.config.health.start,
      energy: this.config.energy.start,
      mana: this.config.mana.start,
    };
  }
}

// ---------- Временные эффекты ----------

export type ModifierStat =
  | "speed"
  | "luck"
  | "toolEfficiency"
  | "energyCost"
  | "defense"
  | "healthRegen"
  | "manaRegen"
  | "magicPower"
  | "resourceQuality"
  | "lightRadius"
  | string;

export interface StatusEffectDefinition {
  id: string;
  name: string;
  description: string;
  /** [ассет, кадр] иконки. */
  icon: [string, number];
  /** Длительность в игровых минутах. */
  duration: number;
  /** refresh — обновить время; stack — накапливать до maxStacks; max — оставить большую длительность; ignore — не применять повторно. */
  stacking: "refresh" | "stack" | "max" | "ignore";
  maxStacks?: number;
  modifiers: { stat: ModifierStat; op: "add" | "mul"; value: number }[];
}

export interface ActiveEffect {
  id: string;
  source: string;
  remaining: number;
  stacks: number;
}

export interface StatusEffectsState {
  active: ActiveEffect[];
}

export class StatusEffectSystem {
  private readonly defs = new Map<string, StatusEffectDefinition>();
  private active: ActiveEffect[] = [];
  private readonly listeners = new Set<
    (event: "applied" | "expired", effect: ActiveEffect) => void
  >();

  constructor(defs: StatusEffectDefinition[]) {
    defs.forEach((d) => this.defs.set(d.id, d));
  }

  definition(id: string): StatusEffectDefinition | undefined {
    return this.defs.get(id);
  }

  get list(): ActiveEffect[] {
    return this.active.map((a) => ({ ...a }));
  }

  has(id: string): boolean {
    return this.active.some((a) => a.id === id);
  }

  apply(id: string, source: string, duration?: number): boolean {
    const def = this.defs.get(id);
    if (!def) throw new Error(`Неизвестный эффект: ${id}`);
    const dur = duration ?? def.duration;
    const existing = this.active.find((a) => a.id === id);
    if (existing) {
      switch (def.stacking) {
        case "ignore":
          return false;
        case "refresh":
          existing.remaining = dur;
          existing.source = source;
          break;
        case "max":
          existing.remaining = Math.max(existing.remaining, dur);
          break;
        case "stack":
          existing.stacks = Math.min(def.maxStacks ?? 99, existing.stacks + 1);
          existing.remaining = Math.max(existing.remaining, dur);
          break;
      }
      this.listeners.forEach((l) => l("applied", existing));
      return true;
    }
    const effect = { id, source, remaining: dur, stacks: 1 };
    this.active.push(effect);
    this.listeners.forEach((l) => l("applied", effect));
    return true;
  }

  remove(id: string): void {
    const e = this.active.find((a) => a.id === id);
    if (!e) return;
    this.active = this.active.filter((a) => a !== e);
    this.listeners.forEach((l) => l("expired", e));
  }

  /** Продвинуть на игровые минуты. Возвращает суммарную регенерацию за этот отрезок. */
  tick(gameMinutes: number): { health: number; mana: number } {
    const regen = {
      health: (this.value("healthRegen", 0) * gameMinutes) / 60,
      mana: (this.value("manaRegen", 0) * gameMinutes) / 60,
    };
    for (const a of [...this.active]) {
      a.remaining -= gameMinutes;
      if (a.remaining <= 0) this.remove(a.id);
    }
    return regen;
  }

  /** Итоговое значение показателя: сначала все сложения, затем умножения. */
  value(stat: ModifierStat, base: number): number {
    let add = 0;
    let mul = 1;
    for (const a of this.active) {
      const def = this.defs.get(a.id);
      for (const m of def?.modifiers ?? []) {
        if (m.stat !== stat) continue;
        if (m.op === "add") add += m.value * a.stacks;
        else mul *= Math.pow(m.value, a.stacks);
      }
    }
    return (base + add) * mul;
  }

  onChange(
    fn: (event: "applied" | "expired", effect: ActiveEffect) => void,
  ): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  serialize(): StatusEffectsState {
    return { active: this.list };
  }

  deserialize(state: StatusEffectsState): void {
    this.active = (state.active ?? [])
      .filter((a) => this.defs.has(a.id))
      .map((a) => ({ ...a }));
  }

  reset(): void {
    this.active = [];
  }
}
