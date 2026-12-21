/** Экономика: цены, модификаторы, ящик продажи (этап 2). */

export interface PriceModifier {
  itemId?: string;
  tag?: string;
  multiplier: number;
  reason: string;
  untilDay?: number;
}

export interface ShippingRecord {
  day: number;
  items: { itemId: string; quantity: number; unitPrice: number }[];
}
