/**
 * Общественная репутация игрока в сообществах (поселение, гильдии, семьи).
 * Значение от −100 до 100; пороги и названия рангов задаются данными на следующих этапах.
 */
export interface ReputationState {
  communities: Record<string, number>;
}

export class ReputationSystem {
  private values = new Map<string, number>();

  get(community: string): number {
    return this.values.get(community) ?? 0;
  }

  adjust(community: string, delta: number): number {
    const next = Math.max(-100, Math.min(100, this.get(community) + delta));
    this.values.set(community, next);
    return next;
  }

  serialize(): ReputationState {
    return { communities: Object.fromEntries(this.values) };
  }

  deserialize(state: ReputationState): void {
    this.values = new Map(Object.entries(state.communities ?? {}));
  }
}
