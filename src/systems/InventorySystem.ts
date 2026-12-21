import type { ItemDefinition } from '../data/types';

/**
 * Инвентарь: фиксированное число слотов, стопки по maxStack из определения предмета.
 * На первом этапе инвентарь пуст, но модель готова и покрыта тестами;
 * панель быстрого доступа в интерфейсе показывает первые 12 слотов.
 */
export interface InventorySlot {
  itemId: string;
  quantity: number;
}

export interface InventoryState {
  size: number;
  slots: (InventorySlot | null)[];
  selected: number;
}

export class InventorySystem {
  slots: (InventorySlot | null)[];
  selected = 0;

  constructor(
    private readonly itemLookup: (id: string) => ItemDefinition | undefined,
    public size = 36,
  ) {
    this.slots = new Array(size).fill(null);
  }

  /** Добавить предметы. Возвращает количество, которое не поместилось. */
  add(itemId: string, quantity = 1): number {
    const def = this.requireItem(itemId);
    let left = quantity;
    for (const slot of this.slots) {
      if (left <= 0) break;
      if (slot && slot.itemId === itemId && slot.quantity < def.maxStack) {
        const put = Math.min(def.maxStack - slot.quantity, left);
        slot.quantity += put;
        left -= put;
      }
    }
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      if (this.slots[i] === null) {
        const put = Math.min(def.maxStack, left);
        this.slots[i] = { itemId, quantity: put };
        left -= put;
      }
    }
    return left;
  }

  /** Убрать предметы. Возвращает true, если всё количество было в наличии и убрано. */
  remove(itemId: string, quantity = 1): boolean {
    if (this.count(itemId) < quantity) return false;
    let left = quantity;
    for (let i = this.slots.length - 1; i >= 0 && left > 0; i--) {
      const slot = this.slots[i];
      if (slot && slot.itemId === itemId) {
        const take = Math.min(slot.quantity, left);
        slot.quantity -= take;
        left -= take;
        if (slot.quantity === 0) this.slots[i] = null;
      }
    }
    return true;
  }

  count(itemId: string): number {
    return this.slots.reduce((sum, s) => sum + (s && s.itemId === itemId ? s.quantity : 0), 0);
  }

  has(itemId: string, quantity = 1): boolean {
    return this.count(itemId) >= quantity;
  }

  select(index: number): void {
    this.selected = ((index % 12) + 12) % 12;
  }

  serialize(): InventoryState {
    return { size: this.size, slots: this.slots.map((s) => (s ? { ...s } : null)), selected: this.selected };
  }

  deserialize(state: InventoryState): void {
    this.size = state.size;
    this.slots = Array.from({ length: state.size }, (_, i) => state.slots[i] ?? null);
    this.selected = state.selected ?? 0;
  }

  private requireItem(id: string): ItemDefinition {
    const def = this.itemLookup(id);
    if (!def) throw new Error(`Неизвестный предмет: ${id}`);
    return def;
  }
}
