/**
 * Развитие: навыки (SkillSystem) и постепенное открытие контента (UnlockSystem).
 * Классов персонажа нет — игрок свободно комбинирует направления.
 */

// ---------- Навыки ----------

export interface SkillDefinition {
  id: string;
  name: string;
  hiddenUntil?: string;
}

export interface SkillsState {
  xp: Record<string, number>;
}

export class SkillSystem {
  private xp = new Map<string, number>();
  private readonly listeners = new Set<
    (skill: string, level: number) => void
  >();

  constructor(
    readonly skills: SkillDefinition[],
    private readonly thresholds: number[],
  ) {}

  has(id: string): boolean {
    return this.skills.some((s) => s.id === id);
  }

  getXp(id: string): number {
    return this.xp.get(id) ?? 0;
  }

  level(id: string): number {
    const xp = this.getXp(id);
    let lvl = 0;
    while (lvl < this.thresholds.length && xp >= this.thresholds[lvl]) lvl++;
    return lvl;
  }

  /** Доля прогресса до следующего уровня (0..1) — для полосок в дневнике. */
  progress(id: string): number {
    const lvl = this.level(id);
    if (lvl >= this.thresholds.length) return 1;
    const from = lvl === 0 ? 0 : this.thresholds[lvl - 1];
    return (this.getXp(id) - from) / (this.thresholds[lvl] - from);
  }

  addXp(id: string, amount: number): number {
    if (!this.has(id)) throw new Error(`Неизвестный навык: ${id}`);
    const before = this.level(id);
    this.xp.set(id, this.getXp(id) + Math.max(0, amount));
    const after = this.level(id);
    for (let l = before + 1; l <= after; l++)
      this.listeners.forEach((fn) => fn(id, l));
    return after;
  }

  onLevelUp(fn: (skill: string, level: number) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  serialize(): SkillsState {
    return { xp: Object.fromEntries(this.xp) };
  }

  deserialize(state: SkillsState): void {
    this.xp = new Map(
      Object.entries(state.xp ?? {}).filter(([k]) => this.has(k)),
    );
  }

  reset(): void {
    this.xp.clear();
  }
}

// ---------- Открытие контента ----------

export type UnlockCondition =
  | { all: UnlockCondition[] }
  | { any: UnlockCondition[] }
  | { not: UnlockCondition }
  | { flag: string; equals?: unknown; gte?: number }
  | { unlocked: string }
  | { minDay: number }
  | { season: string }
  | { skill: { id: string; level: number } }
  | { quest: string }
  | { area: string }
  | { relationship: { to: string; from?: string; stat: string; gte?: number } }
  | { reputation: { community: string; gte: number } }
  | { blueprint: string }
  | { item: { id: string; qty: number } };

export interface UnlockDefinition {
  id: string;
  name: string;
  notify?: string;
  conditions: UnlockCondition;
}

/** Источники фактов для условий открытия. */
export interface UnlockFacts {
  flag(key: string): unknown;
  totalDays: number;
  season: string;
  skillLevel(id: string): number;
  questCompleted(id: string): boolean;
  relationship(from: string, to: string, stat: string): number;
  reputation(community: string): number;
  itemCount(id: string): number;
}

export interface UnlocksState {
  unlocked: string[];
}

export class UnlockSystem {
  private unlocked = new Set<string>();
  private readonly listeners = new Set<(def: UnlockDefinition) => void>();

  constructor(readonly defs: UnlockDefinition[]) {}

  has(id: string): boolean {
    return this.unlocked.has(id);
  }

  /** Принудительно открыть (сюжет, отладка). */
  grant(id: string): void {
    if (this.unlocked.has(id)) return;
    this.unlocked.add(id);
    const def = this.defs.find((d) => d.id === id);
    if (def) this.listeners.forEach((fn) => fn(def));
  }

  /** Проверить все условия; возвращает впервые открытое. Повторяет, пока открываются цепочки. */
  evaluate(facts: UnlockFacts): UnlockDefinition[] {
    const opened: UnlockDefinition[] = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (const def of this.defs) {
        if (this.unlocked.has(def.id)) continue;
        if (this.check(def.conditions, facts)) {
          this.unlocked.add(def.id);
          opened.push(def);
          changed = true;
        }
      }
    }
    opened.forEach((d) => this.listeners.forEach((fn) => fn(d)));
    return opened;
  }

  check(c: UnlockCondition, f: UnlockFacts): boolean {
    if ("all" in c) return c.all.every((x) => this.check(x, f));
    if ("any" in c) return c.any.some((x) => this.check(x, f));
    if ("not" in c) return !this.check(c.not, f);
    if ("flag" in c) {
      const v = f.flag(c.flag);
      if (c.gte !== undefined) return typeof v === "number" && v >= c.gte;
      if (c.equals !== undefined) return v === c.equals;
      return Boolean(v);
    }
    if ("unlocked" in c) return this.unlocked.has(c.unlocked);
    if ("minDay" in c) return f.totalDays >= c.minDay;
    if ("season" in c) return f.season === c.season;
    if ("skill" in c) return f.skillLevel(c.skill.id) >= c.skill.level;
    if ("quest" in c) return f.questCompleted(c.quest);
    if ("area" in c)
      return Boolean(
        f.flag(`area.discovered.${c.area.replace(/^area\./, "")}`),
      );
    if ("relationship" in c) {
      const r = c.relationship;
      return (
        f.relationship(r.from ?? r.to, r.from ? r.to : "player", r.stat) >=
        (r.gte ?? 0)
      );
    }
    if ("reputation" in c)
      return f.reputation(c.reputation.community) >= c.reputation.gte;
    if ("blueprint" in c)
      return Boolean(
        f.flag(`blueprint.${c.blueprint.replace(/^blueprint\./, "")}`),
      );
    if ("item" in c) return f.itemCount(c.item.id) >= c.item.qty;
    return false;
  }

  onUnlock(fn: (def: UnlockDefinition) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  serialize(): UnlocksState {
    return { unlocked: [...this.unlocked] };
  }

  deserialize(state: UnlocksState): void {
    this.unlocked = new Set(state.unlocked ?? []);
  }

  reset(): void {
    this.unlocked.clear();
  }
}

// ---------- Профессии (этап 3+) ----------

/** Специализация, выбираемая на определённом уровне навыка. Эффекты — общий язык эффектов. */
export interface ProfessionDefinition {
  id: string;
  skill: string;
  level: number;
  name: string;
  description: string;
  modifiers: { stat: string; op: "add" | "mul"; value: number }[];
}
