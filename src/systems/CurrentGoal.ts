/**
 * 0.7.1: одна текущая цель для строки «Сейчас: …» (HUD).
 *
 * Строится из тех же заданий и флагов, что и дневник, — подсказка не может разойтись с
 * настоящей целью. Порядок первого дня: ящик припасов → дом → грядки (3/3/3) → свободное время
 * и сон; дальше — уход за посевами, урожай, продажа, знакомство с городом, дела жителей.
 */

export const GOAL_ORDER = [
  'quest.first_field',
  'quest.first_harvest',
  'quest.first_sale',
  'quest.visit_shop',
  'quest.olden.walk',
  'quest.thomas_shelf',
  'quest.story.w1.registry',
  'quest.story.w2.forest_survey',
  'quest.settle_in',
];

type QuestLike = { id: string; title: string };

export interface GoalWorld<Q extends QuestLike = QuestLike> {
  flag(key: string): unknown;
  /** Активные задания в любом порядке. */
  active: Q[];
  /** Первая невыполненная цель задания (текст и счётчик). */
  openObjective(q: Q): { text: string; count?: [number, number] } | undefined;
  /** Первый игровой день новой игры. */
  firstDay: boolean;
  minute: number;
  /** На ферме есть посевы, не политые сегодня (до первого урожая). */
  unwateredCrops: number;
  /** На ферме есть созревший урожай. */
  ripeCrops: number;
  /** В ящике продажи уже что-то лежит (выручка придёт утром). */
  shippingPending?: number;
}

export function currentGoal<Q extends QuestLike>(w: GoalWorld<Q>): string | null {
  // 0.7.7: первый вечер после пролога.
  if (w.flag('prologue.eve')) {
    if (!w.flag('prologue.key_found')) return 'найди ключ под серым камнем у крыльца';
    if (!w.flag('prologue.eve.house_seen')) return 'открой дом';
    if (w.flag('sandra.basket_arrived') && !w.flag('sandra.basket_given')) return 'на крыльце корзина — забери её';
    return 'осмотрись в доме и ложись спать';
  }
  if (w.flag('sandra.basket_arrived') && !w.flag('sandra.basket_given')) return 'на крыльце корзина Сандры — забери её';
  if (w.flag('supply.crate.pending')) return 'открой ящик с припасами у двери дома';
  if (!w.flag('house.entered')) return 'загляни в свой дом';
  const byId = new Map(w.active.map((q) => [q.id, q]));
  const field = byId.get('quest.first_field');
  if (field) {
    const o = w.openObjective(field);
    if (o) return fmt(o);
  }
  // Первые посевы есть, до урожая — уход и отдых, без «пустой» цели.
  if (byId.has('quest.first_harvest') && !w.flag('farm.harvested_any')) {
    if (w.ripeCrops > 0) return 'урожай созрел — собери его';
    if (w.unwateredCrops > 0) return `полей посевы (${w.unwateredCrops} без воды)`;
    if (w.firstDay) return w.minute >= 17 * 60 ? 'день прожит — ляг спать, за ночь посевы подрастут' : 'посевы политы — свободное время до вечера, потом спать';
  }
  const sorted = [...w.active].sort((a, b) => rank(a.id) - rank(b.id));
  for (const q of sorted) {
    if (q.id === 'quest.first_harvest' && !w.flag('farm.harvested_any') && w.unwateredCrops === 0 && w.ripeCrops === 0) continue;
    // Урожай уже в ящике продажи — не просить «продать» ещё раз, выручка придёт утром.
    if (q.id === 'quest.first_sale' && (w.shippingPending ?? 0) > 0) continue;
    // 0.7.15: мебель сначала нужно разобрать из кучи у стены, потом расставлять.
    if (q.id === 'quest.settle_in' && w.flag('house.pile.pending') && !w.flag('house.pile.taken')) return 'по желанию: разбери мебель у стены в доме';
    const o = w.openObjective(q);
    // Обустройство дома — не срочное дело: подсказка мягкая.
    if (o) return q.id === 'quest.settle_in' ? `по желанию: ${fmt(o).toLowerCase()}` : fmt(o);
  }
  if (byId.has('quest.first_harvest') && !w.flag('farm.harvested_any')) return 'посевы политы — загляни в Эвервуд или займись фермой';
  return sorted[0] ? sorted[0].title : 'свободный день: ферма, лес или город — как захочется';
}

const rank = (id: string) => {
  const i = GOAL_ORDER.indexOf(id);
  return i < 0 ? 99 : i;
};
const fmt = (o: { text: string; count?: [number, number] }) => `${o.text}${o.count ? ` (${o.count[0]}/${o.count[1]})` : ''}`;
