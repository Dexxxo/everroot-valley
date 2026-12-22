import type { RelationshipStat } from "../data/types";

/**
 * Отношения — направленный граф: у каждой пары (от кого → к кому) свои показатели.
 * Это позволяет NPC относиться друг к другу независимо от игрока: Анна может доверять
 * Борису, а Борис — обижаться на Анну. Игрок — участник графа с id "player".
 *
 * Шкалы: trust / respect / affection от −100 до 100; resentment (обида) от 0 до 100.
 * Статусы (знакомые, друзья, пара, супруги, бывшие, семья, соперники) хранятся отдельно
 * от чисел: решения о смене статуса будет принимать социальная симуляция NPC (этап 4+).
 */
export const PLAYER_ID = "player";

export type RelationshipStatus =
  | "stranger"
  | "acquaintance"
  | "friend"
  | "close_friend"
  /** Влюблённые: взаимная симпатия признана, но парой ещё не стали. */
  | "in_love"
  /** Пара. ('dating' — синоним из сохранений этапа 02.) */
  | "couple"
  | "dating"
  | "engaged"
  | "married"
  | "separated"
  | "ex"
  | "rival"
  /** Враждующие. */
  | "enemy"
  | "family";

/**
 * Ступени близости: у пары персонажей одновременно действует одна ступень.
 * Соперничество, вражда и семья — отдельные метки, совместимые со ступенью.
 */
export const STAGE_STATUSES: RelationshipStatus[] = [
  "stranger",
  "acquaintance",
  "friend",
  "close_friend",
  "in_love",
  "couple",
  "dating",
  "engaged",
  "married",
  "separated",
  "ex",
];
export const TAG_STATUSES: RelationshipStatus[] = ["rival", "enemy", "family"];

export type FamilyRole =
  | "parent"
  | "child"
  | "sibling"
  | "spouse"
  | "grandparent"
  | "grandchild"
  | "cousin"
  | "other";

export interface RelationshipStats {
  trust: number;
  respect: number;
  affection: number;
  resentment: number;
}

export interface Relationship {
  from: string;
  to: string;
  stats: RelationshipStats;
  statuses: RelationshipStatus[];
  family?: FamilyRole;
  /** Сквозной день последнего взаимодействия (для затухания и памяти). */
  lastInteractionDay?: number;
}

export interface RelationshipState {
  relationships: Relationship[];
}

const RANGES: Record<RelationshipStat, [number, number]> = {
  trust: [-100, 100],
  respect: [-100, 100],
  affection: [-100, 100],
  resentment: [0, 100],
};

export function relationshipKey(from: string, to: string): string {
  return `${from}->${to}`;
}

export class RelationshipSystem {
  private readonly map = new Map<string, Relationship>();

  constructor(
    private readonly onChange?: (
      rel: Relationship,
      stat: RelationshipStat,
      delta: number,
    ) => void,
  ) {}

  get(from: string, to: string): Relationship {
    if (from === to)
      throw new Error("Отношение к самому себе не поддерживается");
    const key = relationshipKey(from, to);
    let rel = this.map.get(key);
    if (!rel) {
      rel = {
        from,
        to,
        stats: { trust: 0, respect: 0, affection: 0, resentment: 0 },
        statuses: ["stranger"],
      };
      this.map.set(key, rel);
    }
    return rel;
  }

  peek(from: string, to: string): Relationship | undefined {
    return this.map.get(relationshipKey(from, to));
  }

  adjust(
    from: string,
    to: string,
    stat: RelationshipStat,
    delta: number,
    day?: number,
  ): number {
    const rel = this.get(from, to);
    const [min, max] = RANGES[stat];
    rel.stats[stat] = Math.max(min, Math.min(max, rel.stats[stat] + delta));
    if (day !== undefined) rel.lastInteractionDay = day;
    this.onChange?.(rel, stat, delta);
    return rel.stats[stat];
  }

  /**
   * Установить статус. Ступень близости заменяет прежнюю ступень (друзья → пара),
   * метки (соперники, враги, семья) добавляются. Числа шкал статус не меняют и
   * сами статус не меняют: статусы переключают только события (SocialSystem).
   */
  setStatus(
    from: string,
    to: string,
    status: RelationshipStatus,
    mutual = true,
  ): void {
    const isStage = STAGE_STATUSES.includes(status);
    const apply = (a: string, b: string) => {
      const rel = this.get(a, b);
      rel.statuses = [
        ...rel.statuses.filter(
          (s) =>
            s !== status &&
            s !== "stranger" &&
            !(isStage && STAGE_STATUSES.includes(s)),
        ),
        status,
      ];
    };
    apply(from, to);
    if (mutual) apply(to, from);
  }

  clearStatus(
    from: string,
    to: string,
    status: RelationshipStatus,
    mutual = true,
  ): void {
    const apply = (a: string, b: string) => {
      const rel = this.peek(a, b);
      if (rel) rel.statuses = rel.statuses.filter((s) => s !== status);
    };
    apply(from, to);
    if (mutual) apply(to, from);
  }

  /** Текущая ступень близости (без меток). */
  stage(from: string, to: string): RelationshipStatus {
    const st = this.peek(from, to)?.statuses ?? [];
    const found = [...st].reverse().find((s) => STAGE_STATUSES.includes(s));
    return found === "dating" ? "couple" : (found ?? "stranger");
  }

  has(from: string, to: string, status: RelationshipStatus): boolean {
    const st = this.peek(from, to)?.statuses ?? [];
    if (status === "couple")
      return st.includes("couple") || st.includes("dating");
    if (status === "stranger") return this.stage(from, to) === "stranger";
    return st.includes(status);
  }

  /** Все отношения персонажа к другим. */
  outgoing(id: string): Relationship[] {
    return [...this.map.values()].filter((r) => r.from === id);
  }

  serialize(): RelationshipState {
    return {
      relationships: [...this.map.values()].map((r) => structuredClone(r)),
    };
  }

  deserialize(state: RelationshipState): void {
    this.map.clear();
    for (const r of state.relationships ?? [])
      this.map.set(relationshipKey(r.from, r.to), structuredClone(r));
  }
}
