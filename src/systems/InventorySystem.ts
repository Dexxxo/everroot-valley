import type { ItemDefinition } from "../data/types";

/**
 * Инвентарь и любые контейнеры предметов (сумка, сундук, ящик продажи).
 *
 * Стопка определяется парой «предмет + качество»: предметы разного качества не
 * объединяются. Качество хранится в ячейке, а не в отдельном определении предмета.
 * Все операции сохраняют количество: предметы не исчезают и не дублируются
 * (свойство проверяется тестами stage3).
 */
export type Quality = 0 | 1 | 2 | 3;
export const QUALITY_NORMAL: Quality = 0;

export interface InventorySlot {
  itemId: string;
  quantity: number;
  /** 0 обычное, 1 хорошее, 2 отличное, 3 исключительное. Нет поля — обычное (старые сохранения). */
  quality?: Quality;
}

export interface InventoryState {
  size: number;
  slots: (InventorySlot | null)[];
  selected: number;
}

export type ItemLookup = (id: string) => ItemDefinition | undefined;
export type Slots = (InventorySlot | null)[];

export const qualityOf = (s: InventorySlot | null | undefined): Quality =>
  (s?.quality ?? 0) as Quality;
export const sameStack = (
  a: InventorySlot,
  itemId: string,
  quality: Quality,
): boolean => a.itemId === itemId && qualityOf(a) === quality;

function maxStackOf(lookup: ItemLookup, id: string): number {
  const def = lookup(id);
  if (!def) throw new Error(`Неизвестный предмет: ${id}`);
  return def.maxStack;
}

function makeSlot(
  itemId: string,
  quantity: number,
  quality: Quality,
): InventorySlot {
  return quality ? { itemId, quantity, quality } : { itemId, quantity };
}

/** Сколько единиц поместится (без изменения контейнера). */
export function capacityFor(
  slots: Slots,
  lookup: ItemLookup,
  itemId: string,
  quality: Quality = 0,
): number {
  const max = maxStackOf(lookup, itemId);
  let room = 0;
  for (const s of slots)
    room += s ? (sameStack(s, itemId, quality) ? max - s.quantity : 0) : max;
  return room;
}

/** Добавить в контейнер. Сначала дополняет такие же стопки, затем пустые ячейки. Возвращает остаток. */
export function addTo(
  slots: Slots,
  lookup: ItemLookup,
  itemId: string,
  quantity: number,
  quality: Quality = 0,
): number {
  const max = maxStackOf(lookup, itemId);
  let left = quantity;
  for (const s of slots) {
    if (left <= 0) break;
    if (s && sameStack(s, itemId, quality) && s.quantity < max) {
      const put = Math.min(max - s.quantity, left);
      s.quantity += put;
      left -= put;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (slots[i] === null) {
      const put = Math.min(max, left);
      slots[i] = makeSlot(itemId, put, quality);
      left -= put;
    }
  }
  return left;
}

/** Количество предмета (любого качества, если quality не задано). */
export function countIn(
  slots: Slots,
  itemId: string,
  quality?: Quality,
): number {
  let n = 0;
  for (const s of slots)
    if (
      s &&
      s.itemId === itemId &&
      (quality === undefined || qualityOf(s) === quality)
    )
      n += s.quantity;
  return n;
}

/**
 * Убрать предметы. Без quality — сначала самое низкое качество (семена, материалы).
 * Возвращает false и ничего не меняет, если нужного количества нет.
 */
export function removeFrom(
  slots: Slots,
  itemId: string,
  quantity: number,
  quality?: Quality,
): boolean {
  if (countIn(slots, itemId, quality) < quantity) return false;
  let left = quantity;
  const order = slots
    .map((s, i) => ({ s, i }))
    .filter(
      ({ s }) =>
        s &&
        s.itemId === itemId &&
        (quality === undefined || qualityOf(s) === quality),
    )
    .sort((a, b) => qualityOf(a.s) - qualityOf(b.s) || b.i - a.i);
  for (const { s, i } of order) {
    if (left <= 0) break;
    const take = Math.min(s!.quantity, left);
    s!.quantity -= take;
    left -= take;
    if (s!.quantity === 0) slots[i] = null;
  }
  return true;
}

/**
 * Переместить стопку (перетаскивание). Между двумя контейнерами или внутри одного.
 * Та же стопка — объединение в пределах maxStack, иначе обмен местами.
 * amount — сколько взять из исходной ячейки (по умолчанию вся стопка).
 */
export function moveSlot(
  lookup: ItemLookup,
  from: Slots,
  fi: number,
  to: Slots,
  ti: number,
  amount?: number,
): boolean {
  const src = from[fi];
  if (!src || (from === to && fi === ti)) return false;
  const n = Math.min(src.quantity, amount ?? src.quantity);
  if (n <= 0) return false;
  const dst = to[ti];
  const q = qualityOf(src);
  if (!dst) {
    to[ti] = makeSlot(src.itemId, n, q);
    src.quantity -= n;
    if (src.quantity === 0) from[fi] = null;
    return true;
  }
  if (sameStack(dst, src.itemId, q)) {
    const max = maxStackOf(lookup, src.itemId);
    const put = Math.min(max - dst.quantity, n);
    if (put <= 0) return false;
    dst.quantity += put;
    src.quantity -= put;
    if (src.quantity === 0) from[fi] = null;
    return true;
  }
  // Разные предметы: обмен возможен только целыми стопками.
  if (n !== src.quantity) return false;
  to[ti] = src;
  from[fi] = dst;
  return true;
}

/** Разделить стопку пополам в первую пустую ячейку того же контейнера. */
export function splitSlot(slots: Slots, index: number): boolean {
  const s = slots[index];
  if (!s || s.quantity < 2) return false;
  const empty = slots.indexOf(null);
  if (empty < 0) return false;
  const half = Math.floor(s.quantity / 2);
  s.quantity -= half;
  slots[empty] = makeSlot(s.itemId, half, qualityOf(s));
  return true;
}

/** Быстрый перенос всей стопки в другой контейнер; что не поместилось — остаётся на месте. */
export function transferSlot(
  lookup: ItemLookup,
  from: Slots,
  index: number,
  to: Slots,
): number {
  const s = from[index];
  if (!s) return 0;
  const left = addTo(to, lookup, s.itemId, s.quantity, qualityOf(s));
  const moved = s.quantity - left;
  if (left === 0) from[index] = null;
  else s.quantity = left;
  return moved;
}

/** Нормализация после загрузки: ячейки без качества — обычное, пустые/нулевые — null. */
export function normalizeSlots(slots: Slots): Slots {
  return slots.map((s) =>
    s && s.quantity > 0 ? makeSlot(s.itemId, s.quantity, qualityOf(s)) : null,
  );
}

export class InventorySystem {
  slots: Slots;
  selected = 0;

  constructor(
    private readonly itemLookup: ItemLookup,
    public size = 36,
  ) {
    this.slots = new Array(size).fill(null);
  }

  get lookup(): ItemLookup {
    return this.itemLookup;
  }

  /** Добавить предметы. Возвращает количество, которое не поместилось. */
  add(itemId: string, quantity = 1, quality: Quality = 0): number {
    return addTo(this.slots, this.itemLookup, itemId, quantity, quality);
  }

  /** Поместится ли всё количество целиком. */
  canAdd(itemId: string, quantity = 1, quality: Quality = 0): boolean {
    return (
      capacityFor(this.slots, this.itemLookup, itemId, quality) >= quantity
    );
  }

  /** Убрать предметы. Возвращает true, если всё количество было в наличии и убрано. */
  remove(itemId: string, quantity = 1, quality?: Quality): boolean {
    return removeFrom(this.slots, itemId, quantity, quality);
  }

  /** Убрать из конкретной ячейки (использование выбранной стопки). */
  removeAt(index: number, quantity = 1): boolean {
    const s = this.slots[index];
    if (!s || s.quantity < quantity) return false;
    s.quantity -= quantity;
    if (s.quantity === 0) this.slots[index] = null;
    return true;
  }

  count(itemId: string, quality?: Quality): number {
    return countIn(this.slots, itemId, quality);
  }

  has(itemId: string, quantity = 1): boolean {
    return this.count(itemId) >= quantity;
  }

  move(from: number, to: number, amount?: number): boolean {
    return moveSlot(this.itemLookup, this.slots, from, this.slots, to, amount);
  }

  split(index: number): boolean {
    return splitSlot(this.slots, index);
  }

  /** Всего единиц всех предметов (для проверок сохранности имущества). */
  totalUnits(): number {
    return this.slots.reduce((n, s) => n + (s?.quantity ?? 0), 0);
  }

  select(index: number): void {
    this.selected = ((index % 12) + 12) % 12;
  }

  serialize(): InventoryState {
    return {
      size: this.size,
      slots: this.slots.map((s) => (s ? { ...s } : null)),
      selected: this.selected,
    };
  }

  deserialize(state: InventoryState): void {
    // Вместимость существующих сохранений никогда не уменьшается.
    this.size = Math.max(state.size, state.slots.length);
    this.slots = normalizeSlots(
      Array.from({ length: this.size }, (_, i) => state.slots[i] ?? null),
    );
    this.selected = state.selected ?? 0;
  }
}
