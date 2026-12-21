import type { RelationshipStat } from '../data/types';

/**
 * Отношения — направленный граф: у каждой пары (от кого → к кому) свои показатели.
 * Это позволяет NPC относиться друг к другу независимо от игрока: Анна может доверять
 * Борису, а Борис — обижаться на Анну. Игрок — участник графа с id "player".
 *
 * Шкалы: trust / respect / affection от −100 до 100; resentment (обида) от 0 до 100.
 * Статусы (знакомые, друзья, пара, супруги, бывшие, семья, соперники) хранятся отдельно
 * от чисел: решения о смене статуса будет принимать социальная симуляция NPC (этап 4+).
 */
export const PLAYER_ID = 'player';

export type RelationshipStatus =
  | 'stranger'
  | 'acquaintance'
  | 'friend'
  | 'close_friend'
  | 'dating'
  | 'engaged'
  | 'married'
  | 'separated'
  | 'ex'
  | 'rival'
  | 'family';

export type FamilyRole = 'parent' | 'child' | 'sibling' | 'spouse' | 'grandparent' | 'grandchild' | 'cousin' | 'other';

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

  constructor(private readonly onChange?: (rel: Relationship, stat: RelationshipStat, delta: number) => void) {}

  get(from: string, to: string): Relationship {
    if (from === to) throw new Error('Отношение к самому себе не поддерживается');
    const key = relationshipKey(from, to);
    let rel = this.map.get(key);
    if (!rel) {
      rel = { from, to, stats: { trust: 0, respect: 0, affection: 0, resentment: 0 }, statuses: ['stranger'] };
      this.map.set(key, rel);
    }
    return rel;
  }

  peek(from: string, to: string): Relationship | undefined {
    return this.map.get(relationshipKey(from, to));
  }

  adjust(from: string, to: string, stat: RelationshipStat, delta: number, day?: number): number {
    const rel = this.get(from, to);
    const [min, max] = RANGES[stat];
    rel.stats[stat] = Math.max(min, Math.min(max, rel.stats[stat] + delta));
    if (day !== undefined) rel.lastInteractionDay = day;
    this.onChange?.(rel, stat, delta);
    return rel.stats[stat];
  }

  setStatus(from: string, to: string, status: RelationshipStatus, mutual = true): void {
    const apply = (a: string, b: string) => {
      const rel = this.get(a, b);
      rel.statuses = [...rel.statuses.filter((s) => s !== 'stranger' && s !== status), status];
    };
    apply(from, to);
    if (mutual) apply(to, from);
  }

  clearStatus(from: string, to: string, status: RelationshipStatus, mutual = true): void {
    const apply = (a: string, b: string) => {
      const rel = this.peek(a, b);
      if (rel) rel.statuses = rel.statuses.filter((s) => s !== status);
    };
    apply(from, to);
    if (mutual) apply(to, from);
  }

  /** Все отношения персонажа к другим. */
  outgoing(id: string): Relationship[] {
    return [...this.map.values()].filter((r) => r.from === id);
  }

  serialize(): RelationshipState {
    return { relationships: [...this.map.values()].map((r) => structuredClone(r)) };
  }

  deserialize(state: RelationshipState): void {
    this.map.clear();
    for (const r of state.relationships ?? []) this.map.set(relationshipKey(r.from, r.to), structuredClone(r));
  }
}
