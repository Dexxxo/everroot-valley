/**
 * Резервации мест взаимодействия: одно место (кровать, сиденье дивана, сундук)
 * не могут одновременно занять два персонажа. Игрок и NPC пользуются одной системой.
 * Резервации — временное состояние, в сохранение не попадают.
 */
export class ReservationSystem {
  private readonly holders = new Map<string, string>();

  private key(objectId: string, slotId: string): string {
    return `${objectId}#${slotId}`;
  }

  reserve(objectId: string, slotId: string, actorId: string): boolean {
    const k = this.key(objectId, slotId);
    const current = this.holders.get(k);
    if (current && current !== actorId) return false;
    this.holders.set(k, actorId);
    return true;
  }

  release(objectId: string, slotId: string, actorId: string): void {
    const k = this.key(objectId, slotId);
    if (this.holders.get(k) === actorId) this.holders.delete(k);
  }

  releaseActor(actorId: string): void {
    for (const [k, v] of this.holders)
      if (v === actorId) this.holders.delete(k);
  }

  releaseObject(objectId: string): void {
    for (const k of [...this.holders.keys()])
      if (k.startsWith(`${objectId}#`)) this.holders.delete(k);
  }

  holder(objectId: string, slotId: string): string | undefined {
    return this.holders.get(this.key(objectId, slotId));
  }

  isFree(objectId: string, slotId: string, actorId?: string): boolean {
    const h = this.holder(objectId, slotId);
    return !h || h === actorId;
  }

  clear(): void {
    this.holders.clear();
  }
}
