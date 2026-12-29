/**
 * Улучшения инструментов (этап 06.8): заказ у лавочника и доставка утром.
 *
 * Заказ — всё или ничего: монеты и материалы списываются одной проверенной операцией.
 * Старый инструмент остаётся в руках до доставки, поэтому тупиков нет. Утром улучшенный
 * инструмент встаёт на место старого — в ту же ячейку сумки или сундука. Если старого нигде
 * нет, новый кладётся в сумку; если и там нет места, заказ ждёт следующего утра.
 * Состояние — служебная запись `__tool_orders` в WorldState (переживает сохранение).
 */
import type { WorldState } from '../core/WorldState';
import type { InventorySlot } from './InventorySystem';

export interface ToolUpgradeDefinition {
  id: string;
  /** Предмет-инструмент, который улучшается. */
  from: string;
  /** Улучшенный предмет. */
  to: string;
  /** Лавка, где принимают заказ. */
  shop: string;
  price: number;
  materials: [string, number][];
  /** Через сколько утр доставка. */
  days: number;
  /** Описание пользы для витрины. */
  note: string;
}

export interface ToolOrder {
  upgrade: string;
  orderedDay: number;
}

export type ToolUpgradeFail = 'unknown' | 'closed' | 'keeper_away' | 'no_tool' | 'pending' | 'done' | 'gold' | 'materials';

export interface UpgradeContext {
  gold: number;
  /** Всё, что у игрока есть: сумка и сундуки. */
  containers: (InventorySlot | null)[][];
  /** Сумка (из неё списываются материалы). */
  bag: (InventorySlot | null)[];
  shopOpen: boolean;
  keeperPresent: boolean;
}

const ORDERS_KEY = '__tool_orders';

const countIn = (slots: (InventorySlot | null)[], id: string) => slots.reduce((n, s) => n + (s?.itemId === id ? s.quantity : 0), 0);

export class ToolUpgradeSystem {
  private readonly defs: ToolUpgradeDefinition[];
  /** 0.7.13: скидка от улучшения пути (Ремесло I «Своя мерка»). */
  priceMultiplier = (): number => 1;

  /** Цена заказа с учётом скидок. */
  price(d: ToolUpgradeDefinition): number {
    const m = this.priceMultiplier();
    return m === 1 ? d.price : Math.max(1, Math.round(d.price * m));
  }

  constructor(
    defs: ToolUpgradeDefinition[] | undefined,
    private readonly world: WorldState,
  ) {
    this.defs = defs ?? [];
  }

  all(shop?: string): ToolUpgradeDefinition[] {
    return this.defs.filter((d) => !shop || d.shop === shop);
  }

  get(id: string): ToolUpgradeDefinition | undefined {
    return this.defs.find((d) => d.id === id);
  }

  orders(): ToolOrder[] {
    return ((this.world.getEntityOverride(ORDERS_KEY)?.data?.list as ToolOrder[] | undefined) ?? []).map((o) => ({ ...o }));
  }

  private setOrders(list: ToolOrder[]): void {
    this.world.updateEntity(ORDERS_KEY, { data: { list } });
  }

  pending(id: string): ToolOrder | undefined {
    return this.orders().find((o) => o.upgrade === id);
  }

  /** Есть ли у игрока предмет где-либо. */
  private owns(itemId: string, containers: (InventorySlot | null)[][]): boolean {
    return containers.some((c) => countIn(c, itemId) > 0);
  }

  /** Проверка заказа без изменений. */
  check(id: string, ctx: UpgradeContext): { ok: true } | { ok: false; reason: ToolUpgradeFail } {
    const d = this.get(id);
    if (!d) return { ok: false, reason: 'unknown' };
    if (this.pending(id)) return { ok: false, reason: 'pending' };
    if (this.owns(d.to, ctx.containers)) return { ok: false, reason: 'done' };
    if (!this.owns(d.from, ctx.containers)) return { ok: false, reason: 'no_tool' };
    if (!ctx.shopOpen) return { ok: false, reason: 'closed' };
    if (!ctx.keeperPresent) return { ok: false, reason: 'keeper_away' };
    if (ctx.gold < this.price(d)) return { ok: false, reason: 'gold' };
    if (d.materials.some(([item, qty]) => countIn(ctx.bag, item) < qty)) return { ok: false, reason: 'materials' };
    return { ok: true };
  }

  /**
   * Заказать: всё или ничего. Материалы снимаются из сумки, затем проверяется итог; при
   * расхождении сумка восстанавливается. Возвращает списанные монеты — их снимает вызывающий.
   */
  order(id: string, ctx: UpgradeContext, today: number): { ok: true; cost: number } | { ok: false; reason: ToolUpgradeFail } {
    const r = this.check(id, ctx);
    if (!r.ok) return r;
    const d = this.get(id)!;
    const backup = ctx.bag.map((s) => (s ? { ...s } : null));
    for (const [item, qty] of d.materials) {
      let left = qty;
      for (let i = 0; i < ctx.bag.length && left > 0; i++) {
        const s = ctx.bag[i];
        if (!s || s.itemId !== item) continue;
        const take = Math.min(left, s.quantity);
        s.quantity -= take;
        left -= take;
        if (s.quantity <= 0) ctx.bag[i] = null;
      }
    }
    const ok = d.materials.every(([item, qty]) => countIn(backup, item) - countIn(ctx.bag, item) === qty);
    if (!ok) {
      for (let i = 0; i < backup.length; i++) ctx.bag[i] = backup[i];
      throw new Error('Нарушена сохранность заказа');
    }
    this.setOrders([...this.orders(), { upgrade: id, orderedDay: today }]);
    return { ok: true, cost: this.price(d) };
  }

  /**
   * Утренняя доставка: готовые заказы ставят новый инструмент на место старого.
   * Возвращает доставленные улучшения.
   */
  deliver(today: number, containers: (InventorySlot | null)[][], bag: (InventorySlot | null)[]): ToolUpgradeDefinition[] {
    const out: ToolUpgradeDefinition[] = [];
    const left: ToolOrder[] = [];
    for (const o of this.orders()) {
      const d = this.get(o.upgrade);
      if (!d) continue; // улучшение убрано из данных — заказ снимается
      if (today - o.orderedDay < d.days) {
        left.push(o);
        continue;
      }
      let placed = false;
      for (const c of containers) {
        const i = c.findIndex((s) => s?.itemId === d.from);
        if (i < 0) continue;
        c[i] = { ...c[i]!, itemId: d.to, quantity: 1 };
        placed = true;
        break;
      }
      if (!placed) {
        const already = containers.some((c) => countIn(c, d.to) > 0);
        if (!already) {
          const free = bag.findIndex((s) => !s);
          if (free < 0) {
            left.push(o); // нет места — доставят завтра
            continue;
          }
          bag[free] = { itemId: d.to, quantity: 1 };
        }
      }
      out.push(d);
    }
    this.setOrders(left);
    return out;
  }
}
