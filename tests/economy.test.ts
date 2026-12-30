import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ROOT } from './helpers';

let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.female', favoriteActivity: 'farming' } as never;

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});

describe('0.7.15: живая экономика', () => {
  it('спрос недели: два урожая сезона дороже, один в переизбытке; неделя держится 7 дней и меняется', () => {
    const s = GameSession.newGame(content, profile);
    const m = s.systems.market!;
    const w = m.week();
    expect(w.up).toHaveLength(2);
    expect(w.down).toBeTruthy();
    expect(w.up).not.toContain(w.down);
    const spring = content.farming.crops.filter((c) => c.seasons.includes('spring')).map((c) => c.harvestItem);
    for (const id of [...w.up, w.down!]) expect(spring).toContain(id);
    const item = w.up[0];
    const base = content.item(item)!.basePrice;
    expect(s.systems.prices.sellPrice(item, 0, s.calendar.totalDays)).toBe(Math.round(base * 1.5));
    expect(s.systems.prices.sellPrice(w.down!, 0, s.calendar.totalDays)).toBe(Math.round(content.item(w.down!)!.basePrice * 0.75));
    for (let d = 0; d < 6; d++) s.calendar.advanceDay();
    expect(m.week().up).toEqual(w.up);
    // За 4 недели сезона спрос не стоит на месте.
    const ups = new Set<string>();
    for (let d = 0; d < 21; d++) {
      s.calendar.advanceDay();
      for (const id of m.week().up) ups.add(id);
    }
    expect(ups.size).toBeGreaterThan(2);
    expect(m.line()).toContain('Скупщики');
  });

  it('скидка дня у Томаса: одни семена сезона −25%, меняется по дням', () => {
    const s = GameSession.newGame(content, profile);
    const seen = new Set<string>();
    for (let d = 1; d <= 14; d++) {
      const deal = s.systems.seedDeal(d)!;
      expect(content.item(deal)?.category).toBe('seed');
      seen.add(deal);
    }
    expect(seen.size).toBeGreaterThan(1);
    const deal = s.systems.seedDeal()!;
    const row = s.systems.shops.stock('shop.seeds', () => true).find((e) => e.item === deal)!;
    const base = content.economy.shops.find((x) => x.id === 'shop.seeds')!.stock.find((e) => e.item === deal)!.price;
    expect(row.price).toBe(Math.max(1, Math.round(base * 0.75)));
  });

  it('ярмарка у починенного фонтана: в субботу урожай +10%', () => {
    const s = GameSession.newGame(content, profile);
    s.systems.prices.dynamic = ((orig) => (d: number) => orig(d).filter((x) => x.reason !== 'спрос недели' && x.reason !== 'переизбыток'))(s.systems.prices.dynamic);
    s.world.setFlag('town.fountain.fixed', true);
    const base = content.item('item.turnip')!.basePrice;
    expect(s.systems.prices.sellPrice('item.turnip', 0, 6)).toBe(Math.round(base * 1.1));
    expect(s.systems.prices.sellPrice('item.turnip', 0, 5)).toBe(base);
  });

  it('мельница: закрыта до ключа, зерно → мука к утру, вместимость 20, после крыльев 50', () => {
    const s = GameSession.newGame(content, profile);
    const m = s.systems.mill!;
    s.inventory.add('item.corn', 30);
    expect(m.grind('item.corn', 30)).toEqual({ ok: false, reason: 'closed' });
    s.world.setFlag('mill.open', true);
    expect(m.grind('item.corn', 30)).toEqual({ ok: true, qty: 20 });
    expect(m.grind('item.corn', 10)).toEqual({ ok: false, reason: 'full' });
    expect(m.ready()).toHaveLength(0);
    s.calendar.advanceDay();
    expect(m.collect()).toEqual([{ output: 'item.cornmeal', qty: 20 }]);
    expect(s.inventory.count('item.cornmeal')).toBe(20);
    expect(s.systems.prices.sellPrice('item.cornmeal')).toBeGreaterThan(s.systems.prices.sellPrice('item.corn') * 2);
    s.world.setFlag('community.mill.done', true);
    expect(m.capacity()).toBe(50);
  });

  it('Книга общины: по частям, качество, денежный взнос, награды, место оживает', () => {
    const s = GameSession.newGame(content, profile);
    const c = s.systems.community!;
    expect(c.donate('fountain.spring')).toBe(0);
    s.world.setFlag('community.book.open', true);
    s.inventory.add('item.turnip', 3);
    expect(c.donate('fountain.spring')).toBe(3);
    expect(c.progress('fountain.spring')).toEqual([3, 20]);
    for (const id of ['item.turnip', 'item.radish', 'item.parsnip', 'item.peas']) s.inventory.add(id, 5);
    expect(c.donate('fountain.spring')).toBe(17);
    expect(c.isDone('fountain.spring')).toBe(true);
    expect(s.inventory.count('item.turnip')).toBe(3);
    expect(s.inventory.count('item.seeds_strawberry')).toBeGreaterThanOrEqual(10);
    // Качество: обычные овощи в «Лучшее с грядки» не идут.
    s.inventory.add('item.carrot', 5, 0);
    expect(c.donate('shop.quality')).toBe(0);
    s.inventory.add('item.carrot', 5, 2);
    expect(c.donate('shop.quality')).toBe(5);
    expect(s.inventory.count('item.carrot', 0)).toBe(5);
    // Деньги.
    const gold = s.gold;
    s.inventory.add('item.wood', 50);
    s.inventory.add('item.stone', 50);
    s.inventory.add('item.fiber', 20);
    expect(c.donate('fountain.build')).toBe(120);
    expect(s.gold).toBe(gold + 250);
    s.gold = 900;
    expect(c.donate('fountain.coins')).toBe(1);
    expect(s.gold).toBe(100);
    expect(c.isDone('fountain')).toBe(true);
    expect(s.world.getFlag('town.fountain.fixed')).toBe(true);
    // Мельница в книге закрыта до тропы.
    s.inventory.add('item.wood', 120);
    expect(c.donate('mill.wings')).toBe(0);
    s.world.setFlag('trail.cleared', true);
    expect(c.donate('mill.wings')).toBe(120);
    // Сохранение и загрузка.
    const saved = c.serialize();
    c.reset();
    c.deserialize(saved);
    expect(c.progress('mill.wings')).toEqual([120, 160]);
  });

  it('письма: Книга общины на 4-й день, ключ от мельницы после тропы', () => {
    const s = GameSession.newGame(content, profile);
    while (s.calendar.totalDays < 4) s.calendar.advanceDay();
    const ids = s.systems.deliverMail().map((l) => l.id);
    expect(ids).toContain('letter.community_book');
    s.systems.readMail('letter.community_book');
    expect(s.world.getFlag('community.book.open')).toBe(true);
    s.world.setFlag('trail.cleared', true);
    expect(s.systems.deliverMail().map((l) => l.id)).toContain('letter.mill_key');
    s.systems.readMail('letter.mill_key');
    expect(s.systems.mill!.open).toBe(true);
  });
});
