/**
 * Экономика (этап 03): цены с учётом качества, ящик продажи с отчётом и
 * универсальный ShopSystem — любой продавец описывается данными (economy.json),
 * без отдельного класса на каждого.
 */
import type { ItemDefinition } from '../data/types';
import { addTo, countIn, normalizeSlots, qualityOf, transferSlot, type ItemLookup, type Quality, type Slots } from './InventorySystem';

export interface PriceModifier {
  itemId?: string;
  tag?: string;
  /** 0.7.15: вся категория (crop — весь урожай). */
  category?: string;
  multiplier: number;
  reason: string;
  untilDay?: number;
}

export interface QualityLevel {
  id: Quality;
  name: string;
  priceMultiplier: number;
}

export interface ShopStockEntry {
  item: string;
  price: number;
  /** Открытие (UnlockSystem), без которого товар не виден. */
  requires?: string;
  /** Флаг мира (последствия сюжета), без которого товар не виден. */
  requiresFlag?: string;
  /** Сезоны продажи (этап 06.5). Нет поля — круглый год. */
  seasons?: string[];
}

export interface ShopDefinition {
  id: string;
  name: string;
  /** Продавец (NPC). Магазин работает, только когда он на рабочем месте. */
  keeper?: string;
  keeperNode?: string;
  hours: { open: string; close: string };
  /** Дни недели 0..6, когда закрыто. */
  closedWeekdays?: number[];
  stock: ShopStockEntry[];
}

export interface EconomyConfig {
  qualities: QualityLevel[];
  /** Категории, которые нельзя продать (инструменты, сюжетные предметы). */
  unsellableCategories: string[];
  shippingSlots: number;
  shops: ShopDefinition[];
  /** Улучшения инструментов (этап 06.8): заказ в лавке, доставка утром. */
  toolUpgrades?: import('./ToolUpgradeSystem').ToolUpgradeDefinition[];
  /** Письмо о доставке улучшения: {tool} — название нового инструмента. */
  toolDeliveryLetter?: { from: string; title: string; text: string };
}

export interface ShippingLine {
  itemId: string;
  quality: Quality;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface ShippingRecord {
  day: number;
  items: ShippingLine[];
  total: number;
}

export interface EconomyState {
  bin: Slots;
  /** Дни, за которые прибыль уже начислена (защита от повторного начисления). */
  settledDays: number[];
  history: ShippingRecord[];
  earnedTotal: number;
}

export class PriceList {
  constructor(
    private readonly config: EconomyConfig,
    private readonly lookup: ItemLookup,
    public modifiers: PriceModifier[] = [],
  ) {}

  /** 0.7.15: модификаторы, которые считаются на лету (спрос недели, субботняя ярмарка). */
  dynamic: (day: number) => PriceModifier[] = () => [];

  /** Все модификаторы, которые действуют на предмет в этот день. */
  activeFor(itemId: string, day = 0): PriceModifier[] {
    const item = this.lookup(itemId);
    if (!item) return [];
    return [...this.modifiers, ...this.dynamic(day)].filter(
      (mod) => !(mod.untilDay !== undefined && day > mod.untilDay) && (mod.itemId === itemId || (mod.tag && item.tags?.includes(mod.tag)) || (mod.category && item.category === mod.category)),
    );
  }

  qualityName(q: Quality): string {
    return this.config.qualities.find((x) => x.id === q)?.name ?? 'Обычное';
  }

  isSellable(item: ItemDefinition | undefined): boolean {
    if (!item) return false;
    if (item.sellable === false || item.tags?.includes('quest')) return false;
    if (this.config.unsellableCategories.includes(item.category)) return false;
    return item.basePrice > 0;
  }

  /** Цена продажи одной единицы с учётом качества и временных модификаторов. */
  sellPrice(itemId: string, quality: Quality = 0, day = 0): number {
    const item = this.lookup(itemId);
    if (!this.isSellable(item)) return 0;
    const qm = this.config.qualities.find((x) => x.id === quality)?.priceMultiplier ?? 1;
    let m = qm;
    for (const mod of this.activeFor(itemId, day)) m *= mod.multiplier;
    return Math.max(1, Math.round(item!.basePrice * m));
  }
}

/**
 * Ящик продажи: предметы лежат в нём до конца дня, их можно забрать обратно.
 * settle(day) рассчитывает прибыль и очищает ящик ровно один раз за день.
 */
export class ShippingBin {
  slots: Slots;
  private settled = new Set<number>();
  history: ShippingRecord[] = [];
  earnedTotal = 0;

  constructor(
    private readonly lookup: ItemLookup,
    private readonly prices: PriceList,
    readonly size: number,
  ) {
    this.slots = new Array(size).fill(null);
  }

  /** Положить стопку из контейнера игрока. Непродаваемое не принимается. */
  put(from: Slots, index: number): number {
    const s = from[index];
    if (!s || !this.prices.isSellable(this.lookup(s.itemId))) return 0;
    return transferSlot(this.lookup, from, index, this.slots);
  }

  /** Забрать стопку обратно до конца дня. */
  take(index: number, to: Slots): number {
    return transferSlot(this.lookup, this.slots, index, to);
  }

  lines(day = 0): ShippingLine[] {
    const map = new Map<string, ShippingLine>();
    for (const s of this.slots) {
      if (!s) continue;
      const q = qualityOf(s);
      const k = `${s.itemId}#${q}`;
      const unitPrice = this.prices.sellPrice(s.itemId, q, day);
      const line = map.get(k) ?? { itemId: s.itemId, quality: q, quantity: 0, unitPrice, total: 0 };
      line.quantity += s.quantity;
      line.total = line.quantity * unitPrice;
      map.set(k, line);
    }
    return [...map.values()];
  }

  preview(day = 0): number {
    return this.lines(day).reduce((n, l) => n + l.total, 0);
  }

  isSettled(day: number): boolean {
    return this.settled.has(day);
  }

  /** Итог дня. Повторный вызов за тот же день возвращает null и ничего не начисляет. */
  settle(day: number): ShippingRecord | null {
    if (this.settled.has(day)) return null;
    const items = this.lines(day);
    const record: ShippingRecord = { day, items, total: items.reduce((n, l) => n + l.total, 0) };
    this.settled.add(day);
    this.slots = new Array(this.size).fill(null);
    if (items.length) {
      this.history.push(record);
      if (this.history.length > 28) this.history.shift();
      this.earnedTotal += record.total;
    }
    return record;
  }

  serialize(): EconomyState {
    // Хранить достаточно последних дней: ключ — сквозной номер дня.
    const recent = [...this.settled].sort((a, b) => a - b).slice(-60);
    return { bin: this.slots.map((s) => (s ? { ...s } : null)), settledDays: recent, history: this.history.map((h) => ({ ...h, items: h.items.map((i) => ({ ...i })) })), earnedTotal: this.earnedTotal };
  }

  deserialize(s: EconomyState): void {
    this.slots = normalizeSlots(Array.from({ length: Math.max(this.size, s.bin?.length ?? 0) }, (_, i) => s.bin?.[i] ?? null));
    this.settled = new Set(s.settledDays ?? []);
    this.history = s.history ?? [];
    this.earnedTotal = s.earnedTotal ?? 0;
  }

  reset(): void {
    this.slots = new Array(this.size).fill(null);
    this.settled.clear();
    this.history = [];
    this.earnedTotal = 0;
  }
}

// ---------- Магазины ----------

export interface ShopContext {
  minute: number;
  weekday: number;
  gold: number;
  hasUnlock(id: string): boolean;
  /** Продавец на месте (по расписанию NPC). */
  keeperPresent: boolean;
  inventory: Slots;
}

export type ShopFail = 'closed' | 'keeper_away' | 'not_in_stock' | 'gold' | 'space' | 'quantity';

export const parseHHMM = (s: string): number => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

export class ShopSystem {
  private readonly shops = new Map<string, ShopDefinition>();
  /** 0.7.13: скидки от улучшений пути (Ремесло «Свой угол», Земля «Глаз на семена»). */
  priceMultiplier: (shopId: string, itemId: string) => number = () => 1;

  constructor(
    defs: ShopDefinition[],
    private readonly lookup: ItemLookup,
  ) {
    for (const d of defs) this.shops.set(d.id, d);
  }

  get(id: string): ShopDefinition | undefined {
    return this.shops.get(id);
  }

  all(): ShopDefinition[] {
    return [...this.shops.values()];
  }

  isOpenAt(id: string, minute: number, weekday: number): boolean {
    const d = this.shops.get(id);
    if (!d) return false;
    if (d.closedWeekdays?.includes(weekday)) return false;
    return minute >= parseHHMM(d.hours.open) && minute < parseHHMM(d.hours.close);
  }

  /** Проверка флагов мира для товаров с requiresFlag (задаёт сессия). */
  hasFlag: (f: string) => boolean = () => false;

  /** Сезон по календарю сессии (задаёт сессия; не дата браузера). */
  season: () => string = () => 'spring';

  /**
   * Товары, видимые сейчас (с учётом открытий, последствий сюжета и сезона). Тот же фильтр
   * проверяет и совершает покупку — скрытый товар не купить и через вызов напрямую.
   */
  stock(id: string, hasUnlock: (u: string) => boolean): ShopStockEntry[] {
    const season = this.season();
    return (this.shops.get(id)?.stock ?? [])
      .filter((s) => (!s.requires || hasUnlock(s.requires)) && (!s.requiresFlag || this.hasFlag(s.requiresFlag)) && (!s.seasons || s.seasons.includes(season)))
      .filter((s, i, all) => all.findIndex((x) => x.item === s.item) === i)
      .map((s) => {
        const m = this.priceMultiplier(id, s.item);
        return m === 1 ? s : { ...s, price: Math.max(1, Math.round(s.price * m)) };
      });
  }

  /** Проверка покупки без изменений. */
  check(id: string, itemId: string, qty: number, ctx: ShopContext): { ok: true; cost: number } | { ok: false; reason: ShopFail } {
    if (!Number.isInteger(qty) || qty <= 0) return { ok: false, reason: 'quantity' };
    if (!this.isOpenAt(id, ctx.minute, ctx.weekday)) return { ok: false, reason: 'closed' };
    if (!ctx.keeperPresent) return { ok: false, reason: 'keeper_away' };
    const entry = this.stock(id, ctx.hasUnlock).find((s) => s.item === itemId);
    if (!entry) return { ok: false, reason: 'not_in_stock' };
    const cost = entry.price * qty;
    if (cost > ctx.gold) return { ok: false, reason: 'gold' };
    const probe = ctx.inventory.map((s) => (s ? { ...s } : null));
    if (addTo(probe, this.lookup, itemId, qty) > 0) return { ok: false, reason: 'space' };
    return { ok: true, cost };
  }

  /** Купить: всё или ничего. Возвращает списанную сумму. */
  buy(id: string, itemId: string, qty: number, ctx: ShopContext): { ok: true; cost: number } | { ok: false; reason: ShopFail } {
    const r = this.check(id, itemId, qty, ctx);
    if (!r.ok) return r;
    const before = countIn(ctx.inventory, itemId);
    addTo(ctx.inventory, this.lookup, itemId, qty);
    if (countIn(ctx.inventory, itemId) !== before + qty) throw new Error('Нарушена сохранность покупки');
    return r;
  }
}
