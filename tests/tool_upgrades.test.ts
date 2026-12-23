/**
 * Этап 06.8: улучшения инструментов — заказ всё-или-ничего, доставка утром на место
 * старого инструмента, сохранения, сила удара и объём лейки.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession, takeSupplyCrate } from '../src/core/Session';
import { ROOT } from './helpers';

let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.male', favoriteActivity: 'farming' } as never;

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});

const game = () => {
  const s = GameSession.newGame(content, profile);
  takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
  takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
  return s;
};
const reload = (s: GameSession) => GameSession.fromSave(content, JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 })));
const ctx = (s: GameSession, over: Partial<{ shopOpen: boolean; keeperPresent: boolean }> = {}) => ({
  gold: s.gold,
  containers: s.systems.containers(),
  bag: s.inventory.slots,
  shopOpen: true,
  keeperPresent: true,
  ...over,
});
const order = (s: GameSession, id: string) => {
  const r = s.systems.toolUpgrades.order(id, ctx(s), s.calendar.totalDays);
  if (r.ok) s.gold -= r.cost;
  return r;
};

describe('Улучшения инструментов', () => {
  it('без материалов или монет — отказ без списаний', () => {
    const s = game();
    const before = JSON.stringify(s.inventory.slots);
    expect(order(s, 'upgrade.watering_can')).toEqual({ ok: false, reason: 'materials' });
    s.inventory.add('item.wood', 20);
    s.inventory.add('item.stone', 15);
    s.gold = 100;
    expect(order(s, 'upgrade.watering_can')).toEqual({ ok: false, reason: 'gold' });
    expect(s.gold).toBe(100);
    expect(s.inventory.count('item.wood')).toBe(20);
    expect(s.systems.toolUpgrades.check('upgrade.watering_can', ctx(s, { shopOpen: false }))).toEqual({ ok: false, reason: 'closed' });
    expect(s.systems.toolUpgrades.check('upgrade.watering_can', ctx(s, { keeperPresent: false }))).toEqual({ ok: false, reason: 'keeper_away' });
    void before;
  });

  it('заказ: монеты и материалы списаны ровно; старая лейка остаётся до утра; дубль заказа нельзя', () => {
    const s = game();
    s.inventory.add('item.wood', 25);
    s.inventory.add('item.stone', 15);
    const gold = s.gold;
    expect(order(s, 'upgrade.watering_can')).toEqual({ ok: true, cost: 350 });
    expect(s.gold).toBe(gold - 350);
    expect([s.inventory.count('item.wood'), s.inventory.count('item.stone')]).toEqual([5, 0]);
    expect(s.inventory.count('item.tool.watering_can')).toBe(1);
    expect(order(s, 'upgrade.watering_can')).toEqual({ ok: false, reason: 'pending' });
  });

  it('утром новый инструмент на месте старого (та же ячейка), письмо одно, сохранение переживает', async () => {
    let s = game();
    s.inventory.add('item.wood', 20);
    s.inventory.add('item.stone', 15);
    const slot = s.inventory.slots.findIndex((x) => x?.itemId === 'item.tool.watering_can');
    order(s, 'upgrade.watering_can');
    s = reload(s); // заказ переживает сохранение
    expect(s.systems.toolUpgrades.orders()).toHaveLength(1);
    const r = await s.systems.endDay('sleep');
    expect(s.inventory.slots[slot]?.itemId).toBe('item.tool.watering_can_2');
    expect(s.inventory.count('item.tool.watering_can')).toBe(0);
    expect(r!.letters.map((l) => l.title)).toContain('Готово: Большая лейка');
    expect(s.systems.farming.can.capacity).toBe(70);
    s = reload(s);
    expect(s.systems.farming.can.capacity).toBe(70);
    expect(s.systems.toolUpgrades.orders()).toHaveLength(0);
    const r2 = await s.systems.endDay('sleep');
    expect(r2!.letters.filter((l) => l.title.startsWith('Готово'))).toHaveLength(0);
    expect(s.systems.toolUpgrades.check('upgrade.watering_can', ctx(s))).toEqual({ ok: false, reason: 'done' });
  });

  it('инструмент в сундуке: улучшение приходит туда же', async () => {
    const s = game();
    s.inventory.add('item.stone', 20);
    s.inventory.add('item.quartz', 1);
    const i = s.inventory.slots.findIndex((x) => x?.itemId === 'item.tool.axe');
    const chest: ({ itemId: string; quantity: number } | null)[] = [null, null, null];
    chest[1] = s.inventory.slots[i];
    s.inventory.slots[i] = null;
    const orig = s.systems.containers.bind(s.systems);
    s.systems.containers = () => [...orig(), chest];
    s.gold = 1000;
    expect(order(s, 'upgrade.axe').ok).toBe(true);
    await s.systems.endDay('sleep');
    expect(chest[1]?.itemId).toBe('item.tool.axe_2');
    expect(s.inventory.count('item.tool.axe_2')).toBe(0);
  });

  it('острый топор: дуб с 3 ударов, ствол с 1; закалённая кирка: малый камень с 1 удара; награды не удваиваются', () => {
    const s = game();
    const L = s.systems.lifecycle!;
    const axe = content.item('item.tool.axe_2')!.use!.power!;
    expect(L.hitTree('t1', 'entity.tree_oak', 200, 200, () => 'right', 'spring', 1, axe).kind).toBe('damaged');
    expect(L.hitTree('t1', 'entity.tree_oak', 200, 200, () => 'right', 'spring', 1, axe).kind).toBe('damaged');
    expect(L.hitTree('t1', 'entity.tree_oak', 200, 200, () => 'right', 'spring', 1, axe).kind).toBe('felled');
    expect(L.hitPart('t1', 'entity.tree_oak', 'log', 200, 200, 'map.farm', axe).kind).toBe('cleared');
    const r = L.hitResource('r1', 'entity.rock_small', 0, 0, 'map.farm', 0, 1, content.item('item.tool.pickaxe_2')!.use!.power!);
    expect(r.kind).toBe('broken');
    const stone = L.pickups('map.farm').filter((p) => p.item === 'item.stone');
    expect(stone.map((p) => p.qty)).toEqual([2]);
  });

  it('без заказа старые сохранения и инструменты не меняются', async () => {
    const s = game();
    await s.systems.endDay('sleep');
    for (const t of ['hoe', 'watering_can', 'axe', 'pickaxe', 'scythe']) expect(s.inventory.count(`item.tool.${t}`)).toBe(1);
    expect(s.systems.farming.can.capacity).toBe(40);
  });
});
