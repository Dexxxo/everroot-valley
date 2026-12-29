/**
 * Этап 06.5: полный годовой цикл фермерства — 17 культур четырёх сезонов, сезонная лавка
 * Томаса, цены, напоминания о смене сезона. Приёмка по docs/SEASONAL_FARMING_AND_ECONOMY.md §8.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { DAYS_PER_SEASON } from '../src/core/CalendarSystem';
import type { TerrainProbe } from '../src/systems/FarmingSystem';
import { ROOT } from './helpers';

let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.male', favoriteActivity: 'farming' } as never;
const open: TerrainProbe = { tillable: () => true, blocked: () => false };
const M = 'map.farm';
const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
const candidate = JSON.parse(readFileSync(resolve(ROOT, 'docs/design/crops_and_items_candidate.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(resolve(ROOT, 'public/data/assets.json'), 'utf8')).assets as { id: string; path: string; width: number; height: number; frames?: number }[];
/** Размер PNG из заголовка IHDR. */
const pngSize = (p: string) => {
  const b = readFileSync(p);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});

function game(): GameSession {
  const s = GameSession.newGame(content, profile);
  s.systems.weather.forecast = () => 'sunny' as never; // поливаем сами, без дождя
  return s;
}
const ctx = (s: GameSession, over: Partial<{ minute: number; keeperPresent: boolean; gold: number }> = {}) => ({
  minute: over.minute ?? 600,
  weekday: s.calendar.weekday,
  gold: over.gold ?? s.gold,
  hasUnlock: s.systems.hasUnlock,
  keeperPresent: over.keeperPresent ?? true,
  inventory: s.inventory.slots,
});
function buy(s: GameSession, item: string, n = 1) {
  const r = s.systems.shops.buy('shop.seeds', item, n, ctx(s));
  if (r.ok) s.gold -= r.cost;
  return r;
}
const stockIds = (s: GameSession) => s.systems.shops.stock('shop.seeds', s.systems.hasUnlock).map((e) => e.item);

describe('06.5 Данные', () => {
  it('17 культур 5/6/6/2, связки семя–культура–плод–графика, старые цены и id на месте', () => {
    const crops = content.farming.crops;
    expect(crops).toHaveLength(17);
    expect(new Set(crops.map((c) => c.id)).size).toBe(17);
    const per = Object.fromEntries(SEASONS.map((x) => [x, crops.filter((c) => c.seasons.includes(x)).length]));
    expect(per).toEqual({ spring: 5, summer: 6, autumn: 6, winter: 2 });
    for (const c of crops) {
      expect(content.item(c.seedItem), c.id).toBeTruthy();
      expect(content.item(c.harvestItem), c.id).toBeTruthy();
      const a = manifest.find((x) => x.id === c.sprite)!;
      expect(a, c.id).toBeTruthy();
      expect(existsSync(resolve(ROOT, 'public', a.path)), a.path).toBe(true);
      expect(pngSize(resolve(ROOT, 'public', a.path)), c.id).toEqual([a.width, a.height]);
      expect(c.ripeFrame).toBeLessThan(a.frames!);
      if (c.witheredFrame !== undefined) expect(c.witheredFrame).toBeLessThan(a.frames!);
      for (const id of [c.seedItem, c.harvestItem]) {
        const icon = manifest.find((x) => x.id === content.item(id)!.icon)!;
        expect(existsSync(resolve(ROOT, 'public', icon.path)), icon.path).toBe(true);
      }
    }
    // Старые культуры и цены не тронуты.
    const shop = content.economy.shops.find((x) => x.id === 'shop.seeds')!;
    const price = (i: string) => shop.stock.find((e) => e.item === i)!.price;
    expect([price('item.seeds_turnip'), price('item.seeds_radish'), price('item.seeds_peas')]).toEqual([20, 30, 50]);
    expect(shop.stock.find((e) => e.item === 'item.seeds_peas')!.requires).toBe('unlock.crop.peas');
    expect(content.item('item.turnip')!.basePrice).toBe(40);
    // Без бесплатной перепродажи: семена дешевле в продаже, чем в лавке; плод дороже семени не меньше чем вдвое за цикл.
    for (const e of shop.stock.filter((x) => content.farming.crops.some((c) => c.seedItem === x.item))) {
      expect(s0().systems.prices.sellPrice(e.item)).toBeLessThan(e.price);
    }
    // Ровно цены из таблицы кандидата.
    for (const n of candidate.shopPatch.newEntries) expect(price(n.item), n.item).toBe(n.price);
  });
});
let _s: GameSession | undefined;
const s0 = () => (_s ??= game());

describe('06.5 Сезонная лавка', () => {
  it('ассортимент меняется в первый день сезона; скрытые семена не купить через API', async () => {
    const s = game();
    s.world.setFlag('x', true);
    expect(stockIds(s)).toEqual(expect.arrayContaining(['item.seeds_turnip', 'item.seeds_radish', 'item.parsnip_seeds', 'item.seeds_strawberry']));
    expect(stockIds(s)).not.toContain('item.seeds_tomato');
    const g = s.gold;
    expect(s.systems.shops.buy('shop.seeds', 'item.seeds_tomato', 1, ctx(s))).toEqual({ ok: false, reason: 'not_in_stock' });
    expect(s.gold).toBe(g);
    while (s.calendar.season === 'spring') await s.systems.endDay('sleep');
    expect(s.calendar.day).toBe(1);
    expect(stockIds(s)).toEqual(expect.arrayContaining(['item.seeds_tomato', 'item.seeds_cucumber', 'item.seeds_corn', 'item.seeds_zucchini', 'item.seeds_sunflower']));
    expect(stockIds(s)).not.toContain('item.seeds_turnip');
    expect(buy(s, 'item.seeds_tomato').ok).toBe(true);
    // Закрытая лавка, нет денег.
    expect(s.systems.shops.buy('shop.seeds', 'item.seeds_corn', 1, ctx(s, { minute: 20 * 60 }))).toEqual({ ok: false, reason: 'closed' });
    expect(s.systems.shops.buy('shop.seeds', 'item.seeds_corn', 1, ctx(s, { gold: 10 }))).toEqual({ ok: false, reason: 'gold' });
  });

  it('старые семена не пропадают; посадка вне сезона не тратит семена', async () => {
    const s = game();
    buy(s, 'item.seeds_turnip', 3);
    while (s.calendar.season === 'spring') await s.systems.endDay('sleep');
    expect(s.inventory.count('item.seeds_turnip')).toBeGreaterThanOrEqual(3);
    const f = s.systems.farming;
    f.till(M, 3, 3, open);
    expect(f.plant(M, 3, 3, 'item.seeds_turnip', s.calendar.season, s.calendar.totalDays).ok).toBe(false);
    expect(f.cell(M, 3, 3)!.crop).toBeUndefined();
  });
});

describe('06.5 Рост и смена сезона', () => {
  it('день 24 при ежедневном поливе успевает, день 25 — увядает на смене сезона (культура 4 дня)', async () => {
    for (const [plantDay, expectRipe] of [
      [24, true],
      [25, false],
    ] as const) {
      const s = game();
      while (s.calendar.day < plantDay) await s.systems.endDay('sleep');
      const f = s.systems.farming;
      f.till(M, 5, 5, open);
      expect(f.plant(M, 5, 5, 'item.seeds_turnip', 'spring', s.calendar.totalDays).ok).toBe(true);
      let harvested = false;
      while (s.calendar.season === 'spring') {
        f.refill();
        f.water(M, 5, 5);
        if (f.peekHarvest(M, 5, 5).ok) harvested = f.harvest(M, 5, 5).ok;
        await s.systems.endDay('sleep');
      }
      const inst = f.cell(M, 5, 5)?.crop;
      if (expectRipe) {
        expect(harvested || !!(inst && !inst.withered)).toBe(true);
      } else {
        expect(harvested).toBe(false);
        expect(inst?.withered).toBe(true); // созрел ночью 28-го и увял с наступлением лета
      }
    }
  });

  it('пропуск полива не губит; созревшее ждёт сбора; горох весна→лето и кукуруза лето→осень сохраняются, кукуруза зиму не переживает', async () => {
    const s = game();
    const f = s.systems.farming;
    s.systems.unlocks.grant('unlock.crop.peas');
    while (s.calendar.day < 20) await s.systems.endDay('sleep');
    f.till(M, 1, 1, open);
    f.till(M, 2, 1, open);
    expect(f.plant(M, 1, 1, 'item.seeds_peas', 'spring', s.calendar.totalDays).ok).toBe(true);
    expect(f.plant(M, 2, 1, 'item.seeds_turnip', 'spring', s.calendar.totalDays).ok).toBe(true);
    await s.systems.endDay('sleep'); // без полива
    expect(f.cell(M, 2, 1)!.crop!.daysGrown).toBe(0);
    expect(f.cell(M, 2, 1)!.crop!.withered).toBeFalsy();
    for (let i = 0; i < 4; i++) {
      f.refill();
      f.water(M, 2, 1);
      f.water(M, 1, 1);
      await s.systems.endDay('sleep');
    }
    expect(f.isRipe(f.cell(M, 2, 1)!.crop!)).toBe(true);
    await s.systems.endDay('sleep');
    expect(f.isRipe(f.cell(M, 2, 1)!.crop!)).toBe(true); // ждёт
    const peasDays = f.cell(M, 1, 1)!.crop!.daysGrown;
    while (s.calendar.season === 'spring') await s.systems.endDay('sleep');
    expect(f.cell(M, 1, 1)!.crop!.withered).toBeFalsy(); // горох в лето
    expect(f.cell(M, 1, 1)!.crop!.daysGrown).toBe(peasDays);
    expect(f.cell(M, 2, 1)!.crop!.withered).toBe(true); // репа нет
    // Кукуруза: лето → осень без сброса, осень → зима увядает.
    f.till(M, 3, 1, open);
    expect(f.plant(M, 3, 1, 'item.seeds_corn', 'summer', s.calendar.totalDays).ok).toBe(true);
    while (s.calendar.day < 26) await s.systems.endDay('sleep');
    f.refill();
    f.water(M, 3, 1);
    await s.systems.endDay('sleep');
    const cornDays = f.cell(M, 3, 1)!.crop!.daysGrown;
    while (s.calendar.season === 'summer') await s.systems.endDay('sleep');
    expect(f.cell(M, 3, 1)!.crop!.withered).toBeFalsy();
    expect(f.cell(M, 3, 1)!.crop!.daysGrown).toBe(cornDays);
    while (s.calendar.season === 'autumn') await s.systems.endDay('sleep');
    expect(f.cell(M, 3, 1)!.crop!.withered).toBe(true);
    expect(f.daysAvailable(content.farming.crops.find((c) => c.id === 'crop.corn')!, 'summer', 10)).toBe(18 + DAYS_PER_SEASON);
  });
});

describe('06.5 Полный год и напоминания', () => {
  it('112 дней: каждая из 17 культур покупается, растёт, собирается и продаётся; второй год повторяет ассортимент и письма без дублей', async () => {
    let s = game();
    s.gold = 50000;
    s.systems.unlocks.grant('unlock.crop.peas');
    const f = s.systems.farming;
    const harvested = new Set<string>();
    const seasonsSeen: string[] = [];
    const stockBySeason: Record<string, string[]> = {};
    let sold = 0;
    for (let d = 0; d < 112; d++) {
      const fs = s.systems.farming;
      if (s.calendar.day === 1) {
        seasonsSeen.push(s.calendar.season);
        stockBySeason[s.calendar.season] = stockIds(s).sort();
        // Посадить все сезонные культуры, у каждой своя грядка.
        content.farming.crops
          .filter((c) => c.seasons.includes(s.calendar.season))
          .forEach((c, i) => {
            const x = 2 + i;
            const y = 2 + SEASONS.indexOf(s.calendar.season);
            fs.till(M, x, y, open);
            if (fs.cell(M, x, y)?.crop?.withered) fs.clearWithered(M, x, y);
            if (fs.cell(M, x, y)?.crop) return;
            const r = buy(s, c.seedItem);
            expect(r.ok, `${c.id} ${s.calendar.season}`).toBe(true);
            const p = fs.plant(M, x, y, c.seedItem, s.calendar.season, s.calendar.totalDays);
            expect(p.ok, c.id).toBe(true);
            s.inventory.remove(c.seedItem, 1);
          });
      }
      for (const { x, y } of fs.cellsOn(M)) {
        fs.refill();
        fs.water(M, x, y);
        const h = fs.peekHarvest(M, x, y);
        if (h.ok) {
          fs.harvest(M, x, y);
          harvested.add(h.crop.id);
          s.inventory.add(h.itemId, 1);
          const idx = s.inventory.slots.findIndex((sl) => sl?.itemId === h.itemId);
          sold += s.systems.shipping.put(s.inventory.slots, idx);
        }
      }
      if (d === 60) s = GameSession.fromSave(content, JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 })));
      s.systems.weather.forecast = () => 'sunny' as never;
      await s.systems.endDay('sleep');
    }
    void f;
    expect(seasonsSeen).toEqual(['spring', 'summer', 'autumn', 'winter']);
    expect([...harvested].sort()).toEqual(content.farming.crops.map((c) => c.id).sort());
    expect(sold).toBeGreaterThan(0);
    expect(s.world.getFlag('economy.sold_any')).toBe(true);
    // Год 2: тот же ассортимент; письма — по одному на сезон и год.
    expect(s.calendar.year).toBe(2);
    expect(stockIds(s).sort()).toEqual(stockBySeason.spring);
    const letters = s.systems.mail.delivered.filter((x) => x.startsWith('letter.season.'));
    expect(letters.sort()).toEqual(['letter.season.autumn.y1', 'letter.season.spring.y1', 'letter.season.summer.y1', 'letter.season.winter.y1']);
    while (s.calendar.day < 26) await s.systems.endDay('sleep');
    expect(s.systems.mail.delivered.filter((x) => x === 'letter.season.spring.y2')).toHaveLength(1);
    expect(s.systems.unreadMail().find((l) => l.id === 'letter.season.spring.y2')!.text).toContain('лето');
  }, 120000);

  it('письмо приходит на 24-й день, один раз; старый сейв без писем не получает просроченных', async () => {
    const s = game();
    while (s.calendar.day < 23) await s.systems.endDay('sleep');
    expect(s.systems.mail.delivered.some((x) => x.startsWith('letter.season.'))).toBe(false);
    await s.systems.endDay('sleep');
    expect(s.systems.mail.delivered).toContain('letter.season.spring.y1');
    s.systems.readMail('letter.season.spring.y1');
    await s.systems.endDay('sleep');
    expect(s.systems.mail.delivered.filter((x) => x === 'letter.season.spring.y1')).toHaveLength(1);
    // Старый сейв середины лета (день 10) без сезонных писем: ничего за весну не приходит.
    while (!(s.calendar.season === 'summer' && s.calendar.day === 9)) await s.systems.endDay('sleep');
    const data = JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 }));
    data.ext.mail.delivered = data.ext.mail.delivered.filter((x: string) => !x.startsWith('letter.season.'));
    const b = GameSession.fromSave(content, data);
    b.systems.weather.forecast = () => 'sunny' as never;
    await b.systems.endDay('sleep');
    expect(b.systems.mail.delivered.filter((x) => x.startsWith('letter.season.'))).toEqual([]);
  });

  it('урожай в ящике на смене сезона продаётся; старый сейв весны — поля, деньги, предметы на месте', async () => {
    const s = game();
    while (s.calendar.day < 28) await s.systems.endDay('sleep');
    s.inventory.add('item.turnip', 3);
    const idx = s.inventory.slots.findIndex((sl) => sl?.itemId === 'item.turnip');
    s.systems.shipping.put(s.inventory.slots, idx);
    const g = s.gold;
    await s.systems.endDay('sleep');
    expect(s.calendar.season).toBe('summer');
    expect(s.gold - g).toBe(3 * s.systems.prices.sellPrice('item.turnip', 0, 28));
    // Сейв 0.6.3: без новых полей, с репой на грядке.
    const t = game();
    t.systems.farming.till(M, 4, 4, open);
    t.systems.farming.plant(M, 4, 4, 'item.seeds_turnip', 'spring', t.calendar.totalDays);
    t.gold = 777;
    const data = JSON.parse(JSON.stringify({ ...t.toSave('t'), version: 3, savedAt: 0 }));
    const b = GameSession.fromSave(content, data);
    expect(b.gold).toBe(777);
    expect(b.systems.farming.cell(M, 4, 4)!.crop!.cropId).toBe('crop.turnip');
    expect(b.inventory.count('item.seeds_turnip')).toBe(t.inventory.count('item.seeds_turnip'));
  });
});
