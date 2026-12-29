import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession, takeSupplyCrate } from '../src/core/Session';
import { FarmingSystem, hashRoll, soilMask, type FarmingConfig, type TerrainProbe } from '../src/systems/FarmingSystem';
import { InventorySystem, moveSlot, splitSlot, transferSlot } from '../src/systems/InventorySystem';
import { PriceList, ShippingBin, ShopSystem, type EconomyConfig } from '../src/systems/EconomySystem';
import { NpcScheduler } from '../src/systems/NpcScheduler';
import { WeatherSystem } from '../src/systems/WeatherSystem';
import { migrate, SAVE_VERSION } from '../src/systems/SaveSystem';
import { farmActionCost } from '../src/world/FarmActions';
import { ROOT, readJson } from './helpers';

const farmingCfg = readJson<FarmingConfig>('data/farming.json');
const economyCfg = readJson<EconomyConfig>('data/economy.json');
const items = readJson<{ items: any[] }>('data/items.json').items;
const lookup = (id: string) => items.find((i) => i.id === id);
const M = 'map.farm';
const open: TerrainProbe = { tillable: () => true, blocked: () => false };

function plantedField() {
  const f = new FarmingSystem(farmingCfg);
  f.till(M, 1, 1, open);
  f.plant(M, 1, 1, 'item.seeds_turnip', 'spring', 1);
  return f;
}

/** Прожить n дней: полив (если water) и рост за день. */
function days(f: FarmingSystem, n: number, water = true) {
  for (let i = 0; i < n; i++) {
    if (water) for (const c of f.cellsOn(M)) f.water(M, c.x, c.y), f.refill();
    f.growDay();
    f.dryAll();
  }
}

// ---------- 03A: земля, мотыга, лейка ----------

describe('SoilSystem: обработка земли', () => {
  it('вскапывает допустимую клетку и хранит только изменённые клетки', () => {
    const f = new FarmingSystem(farmingCfg);
    expect(f.cellCount).toBe(0);
    expect(f.till(M, 3, 4, open).ok).toBe(true);
    expect(f.cell(M, 3, 4)?.tilled).toBe(true);
    expect(f.cellCount).toBe(1);
  });

  it('не вскапывает камень, воду, мебель, дорожки и чужие карты', () => {
    const f = new FarmingSystem(farmingCfg);
    const stone: TerrainProbe = { tillable: () => false, blocked: () => false };
    const furniture: TerrainProbe = { tillable: () => true, blocked: () => true };
    expect(f.till(M, 1, 1, stone)).toEqual({ ok: false, reason: 'not_tillable' });
    expect(f.till(M, 1, 1, furniture)).toEqual({ ok: false, reason: 'blocked' });
    expect(f.till('map.farmhouse', 1, 1, open)).toEqual({ ok: false, reason: 'not_farm' });
    expect(f.cellCount).toBe(0);
  });

  it('повторная обработка не проходит и не стоит энергии', () => {
    const f = new FarmingSystem(farmingCfg);
    f.till(M, 1, 1, open);
    const again = f.till(M, 1, 1, open);
    expect(again).toEqual({ ok: false, reason: 'already_tilled' });
    expect(farmActionCost(farmingCfg, 'hoe', again.ok)).toBe(0);
    expect(farmActionCost(farmingCfg, 'hoe', true)).toBe(2);
    expect(farmActionCost(farmingCfg, 'water', true)).toBe(1);
    expect(farmActionCost(farmingCfg, 'plant', true)).toBe(0);
  });

  it('автотайлы: маска соседей для одиночной клетки, полосы и сплошного участка', () => {
    const tilled = new Set(['1,1', '2,1', '3,1', '2,2']);
    const is = (x: number, y: number) => tilled.has(`${x},${y}`);
    expect(soilMask(is, 9, 9)).toBe(0);
    expect(soilMask(is, 1, 1)).toBe(2); // только восток
    expect(soilMask(is, 2, 1)).toBe(2 | 4 | 8); // восток, юг, запад
    expect(soilMask(is, 2, 2)).toBe(1);
  });
});

describe('Лейка и полив', () => {
  it('поливает вскопанную землю, расходуя воду; повторный полив бесплатный и не проходит', () => {
    const f = new FarmingSystem(farmingCfg);
    f.till(M, 1, 1, open);
    expect(f.can.water).toBe(40);
    expect(f.water(M, 1, 1).ok).toBe(true);
    expect(f.can.water).toBe(39);
    expect(f.water(M, 1, 1)).toEqual({ ok: false, reason: 'already_watered' });
    expect(f.can.water).toBe(39);
  });

  it('пустая лейка не поливает, пополнение у воды', () => {
    const f = new FarmingSystem(farmingCfg);
    for (let x = 0; x < 41; x++) f.till(M, x, 0, open);
    for (let x = 0; x < 40; x++) expect(f.water(M, x, 0).ok).toBe(true);
    expect(f.water(M, 40, 0)).toEqual({ ok: false, reason: 'can_empty' });
    expect(f.refill()).toBe(40);
    expect(f.water(M, 40, 0).ok).toBe(true);
  });

  it('полив не удаляет растение, не вскопанное не поливается', () => {
    const f = plantedField();
    f.water(M, 1, 1);
    expect(f.cell(M, 1, 1)?.crop?.cropId).toBe('crop.turnip');
    expect(f.water(M, 5, 5)).toEqual({ ok: false, reason: 'not_tilled' });
  });
});

// ---------- 03B: семена, рост, сбор ----------

describe('Посадка', () => {
  it('сажает только в вскопанную свободную землю подходящего сезона', () => {
    const f = new FarmingSystem(farmingCfg);
    expect(f.plant(M, 1, 1, 'item.seeds_turnip', 'spring', 1)).toEqual({ ok: false, reason: 'not_tilled' });
    f.till(M, 1, 1, open);
    expect(f.plant(M, 1, 1, 'item.seeds_turnip', 'summer', 1)).toEqual({ ok: false, reason: 'wrong_season' });
    const r = f.plant(M, 1, 1, 'item.seeds_turnip', 'spring', 1);
    expect(r.ok && r.firstOfCrop).toBe(true);
    expect(f.plant(M, 1, 1, 'item.seeds_turnip', 'spring', 1)).toEqual({ ok: false, reason: 'occupied' });
    expect(f.plant(M, 1, 1, 'item.wood', 'spring', 1)).toEqual({ ok: false, reason: 'unknown_seed' });
  });

  it('политую землю можно засевать', () => {
    const f = new FarmingSystem(farmingCfg);
    f.till(M, 1, 1, open);
    f.water(M, 1, 1);
    expect(f.plant(M, 1, 1, 'item.seeds_turnip', 'spring', 1).ok).toBe(true);
    expect(f.cell(M, 1, 1)?.watered).toBe(true);
  });
});

describe('Рост', () => {
  it('росток появляется только утром после полива, стадии — по данным', () => {
    const f = plantedField();
    expect(f.visual(f.cell(M, 1, 1)!.crop!).stage).toBe('seed');
    f.water(M, 1, 1);
    expect(f.visual(f.cell(M, 1, 1)!.crop!).stage).toBe('seed');
    days(f, 1, false); // полито выше — день роста
    expect(f.visual(f.cell(M, 1, 1)!.crop!).stage).toBe('sprout');
  });

  it('пропущенный полив приостанавливает рост, но не губит растение', () => {
    const f = plantedField();
    days(f, 3, false);
    const inst = f.cell(M, 1, 1)!.crop!;
    expect(inst.daysGrown).toBe(0);
    expect(inst.withered).toBeFalsy();
    days(f, 4);
    expect(f.isRipe(inst)).toBe(true);
  });

  it('репа 4 дня, редис 5, горох 7 — из JSON', () => {
    const f = new FarmingSystem(farmingCfg);
    expect(f.growDays(f.crop('crop.turnip')!)).toBe(4);
    expect(f.growDays(f.crop('crop.radish')!)).toBe(5);
    expect(f.growDays(f.crop('crop.peas')!)).toBe(7);
  });

  it('созревшее растение не требует полива до сбора', () => {
    const f = plantedField();
    days(f, 4);
    days(f, 5, false);
    expect(f.isRipe(f.cell(M, 1, 1)!.crop!)).toBe(true);
  });
});

describe('Сбор урожая', () => {
  it('одноразовый урожай освобождает клетку, но не сбрасывает вскопанность и удобрение', () => {
    const f = new FarmingSystem(farmingCfg);
    f.till(M, 1, 1, open);
    f.fertilize(M, 1, 1, 'fertilizer.basic');
    f.plant(M, 1, 1, 'item.seeds_turnip', 'spring', 1);
    expect(f.harvest(M, 1, 1)).toEqual({ ok: false, reason: 'not_ripe' });
    days(f, 4);
    const r = f.harvest(M, 1, 1);
    expect(r.ok && r.itemId).toBe('item.turnip');
    expect(r.ok && r.firstOfCrop).toBe(true);
    const c = f.cell(M, 1, 1)!;
    expect(c.crop).toBeUndefined();
    expect(c.tilled).toBe(true);
    expect(c.fertilizer).toBe('fertilizer.basic');
    expect(f.harvest(M, 1, 1)).toEqual({ ok: false, reason: 'no_crop' });
  });

  it('горох плодоносит повторно через 3 политых дня', () => {
    const f = new FarmingSystem(farmingCfg);
    f.till(M, 2, 2, open);
    f.plant(M, 2, 2, 'item.seeds_peas', 'spring', 1);
    days(f, 7);
    expect(f.harvest(M, 2, 2).ok).toBe(true);
    const inst = f.cell(M, 2, 2)!.crop!;
    expect(inst.harvests).toBe(1);
    expect(f.harvest(M, 2, 2)).toEqual({ ok: false, reason: 'not_ripe' });
    days(f, 2);
    expect(f.isRipe(inst)).toBe(false);
    days(f, 1);
    expect(f.harvest(M, 2, 2).ok).toBe(true);
  });

  it('при полной сумке урожай остаётся на грядке', () => {
    const f = plantedField();
    days(f, 4);
    const inv = new InventorySystem(lookup, 2);
    inv.add('item.tool.hoe');
    inv.add('item.tool.axe');
    const peek = f.peekHarvest(M, 1, 1);
    expect(peek.ok).toBe(true);
    if (peek.ok) expect(inv.canAdd(peek.itemId, peek.quantity)).toBe(false);
    // Контроллер не вызывает harvest, если не помещается — растение на месте.
    expect(f.isRipe(f.cell(M, 1, 1)!.crop!)).toBe(true);
  });

  it('смена сезона губит неподходящие культуры, подходящие растут дальше', () => {
    const f = new FarmingSystem(farmingCfg);
    f.till(M, 1, 1, open);
    f.till(M, 2, 1, open);
    f.plant(M, 1, 1, 'item.seeds_turnip', 'spring', 1);
    f.plant(M, 2, 1, 'item.seeds_peas', 'spring', 1);
    expect(f.applySeason('summer')).toBe(1);
    expect(f.cell(M, 1, 1)!.crop!.withered).toBe(true);
    expect(f.visual(f.cell(M, 1, 1)!.crop!).stage).toBe('withered');
    expect(f.cell(M, 2, 1)!.crop!.withered).toBeFalsy();
    expect(f.clearWithered(M, 1, 1)).toBe(true);
    expect(f.cell(M, 1, 1)!.tilled).toBe(true);
  });

  it('дождь поливает только грядки под открытым небом', () => {
    const f = new FarmingSystem({ ...farmingCfg, farmMaps: [M, 'map.greenhouse'] });
    f.till(M, 1, 1, open);
    f.till('map.greenhouse', 1, 1, open);
    expect(f.rainWater()).toBe(1);
    expect(f.cell(M, 1, 1)!.watered).toBe(true);
    expect(f.cell('map.greenhouse', 1, 1)!.watered).toBe(false);
  });
});

// ---------- 03C: инвентарь и качество ----------

describe('Инвентарь и качество', () => {
  it('предметы разного качества не объединяются', () => {
    const inv = new InventorySystem(lookup, 5);
    inv.add('item.turnip', 3, 0);
    inv.add('item.turnip', 2, 1);
    inv.add('item.turnip', 1, 0);
    expect(inv.slots.filter(Boolean)).toHaveLength(2);
    expect(inv.count('item.turnip')).toBe(6);
    expect(inv.count('item.turnip', 1)).toBe(2);
  });

  it('перетаскивание, разделение, объединение и перенос сохраняют количество', () => {
    const inv = new InventorySystem(lookup, 6);
    const chest = new Array(4).fill(null);
    inv.add('item.turnip', 9);
    inv.add('item.wood', 20);
    inv.add('item.turnip', 4, 2);
    const total = () => inv.totalUnits() + chest.reduce((n, s) => n + (s?.quantity ?? 0), 0);
    const before = total();
    expect(splitSlot(inv.slots, 0)).toBe(true);
    expect(inv.move(3, 0)).toBe(true); // объединение половинок
    expect(inv.move(0, 1)).toBe(true); // обмен разных предметов
    expect(moveSlot(lookup, inv.slots, 2, inv.slots, 1, 1)).toBe(false); // часть стопки на стопку другого качества — нельзя
    expect(transferSlot(lookup, inv.slots, 1, chest)).toBe(9);
    expect(total()).toBe(before);
    expect(inv.count('item.turnip', 2)).toBe(4);
  });

  it('старые ячейки без качества читаются как обычное, вместимость не уменьшается', () => {
    const inv = new InventorySystem(lookup, 12);
    inv.deserialize({ size: 36, slots: [{ itemId: 'item.wood', quantity: 5 }], selected: 0 });
    expect(inv.slots).toHaveLength(36);
    expect(inv.count('item.wood', 0)).toBe(5);
  });

  it('качество: на первом уровне в основном обычное, детерминированно', () => {
    const f = new FarmingSystem(farmingCfg);
    let good = 0;
    for (let i = 0; i < 1000; i++) if (f.rollQuality(0, undefined, hashRoll(42, `c${i}`)) > 0) good++;
    expect(good).toBeLessThan(60);
    expect(f.rollQuality(0, undefined, hashRoll(42, 'x'))).toBe(f.rollQuality(0, undefined, hashRoll(42, 'x')));
    expect(f.rollQuality(8, 'fertilizer.basic', 0.0001)).toBe(3);
  });
});

// ---------- 03D: продажа, цены, магазин ----------

describe('Цены, ящик продажи, магазин', () => {
  const prices = new PriceList(economyCfg, lookup);

  it('цены учитывают качество; инструменты не продаются', () => {
    expect(prices.sellPrice('item.turnip', 0)).toBe(40);
    expect(prices.sellPrice('item.turnip', 1)).toBe(50);
    expect(prices.sellPrice('item.radish', 0)).toBe(65);
    expect(prices.sellPrice('item.tool.hoe')).toBe(0);
  });

  it('ящик продажи: можно забрать обратно, прибыль начисляется ровно один раз', () => {
    const bin = new ShippingBin(lookup, prices, 36);
    const inv = new InventorySystem(lookup, 6);
    inv.add('item.turnip', 5);
    inv.add('item.tool.hoe');
    expect(bin.put(inv.slots, 1)).toBe(0); // мотыгу не принимает
    expect(bin.put(inv.slots, 0)).toBe(5);
    expect(bin.preview()).toBe(200);
    expect(bin.take(0, inv.slots)).toBe(5);
    expect(bin.preview()).toBe(0);
    bin.put(inv.slots, 0);
    const r = bin.settle(3);
    expect(r?.total).toBe(200);
    expect(bin.settle(3)).toBeNull();
    expect(bin.preview()).toBe(0);
    expect(bin.earnedTotal).toBe(200);
  });

  it('магазин: часы работы, продавец, открытия, деньги и место', () => {
    const shops = new ShopSystem(economyCfg.shops, lookup);
    const inv = new InventorySystem(lookup, 3);
    const ctx = (over: object = {}) => ({ minute: 600, weekday: 0, gold: 500, hasUnlock: () => false, keeperPresent: true, inventory: inv.slots, ...over });
    expect(shops.check('shop.seeds', 'item.seeds_turnip', 5, ctx({ minute: 500 }))).toEqual({ ok: false, reason: 'closed' });
    expect(shops.check('shop.seeds', 'item.seeds_turnip', 5, ctx({ minute: 1080 }))).toEqual({ ok: false, reason: 'closed' });
    expect(shops.check('shop.seeds', 'item.seeds_turnip', 5, ctx({ keeperPresent: false }))).toEqual({ ok: false, reason: 'keeper_away' });
    expect(shops.check('shop.seeds', 'item.seeds_peas', 1, ctx())).toEqual({ ok: false, reason: 'not_in_stock' });
    expect(shops.check('shop.seeds', 'item.seeds_peas', 1, ctx({ hasUnlock: () => true })).ok).toBe(true);
    expect(shops.check('shop.seeds', 'item.seeds_radish', 20, ctx())).toEqual({ ok: false, reason: 'gold' });
    const r = shops.buy('shop.seeds', 'item.seeds_turnip', 5, ctx());
    expect(r).toEqual({ ok: true, cost: 100 });
    expect(inv.count('item.seeds_turnip')).toBe(5);
    inv.add('item.wood', 1);
    inv.add('item.stone', 1);
    expect(shops.check('shop.seeds', 'item.seeds_radish', 1, ctx())).toEqual({ ok: false, reason: 'space' });
  });
});

// ---------- 03E: расписание NPC ----------

describe('Расписание Томаса', () => {
  const npcs = readJson<{ npcs: any[] }>('data/npcs.json').npcs;

  it('утром идёт в лавку, вечером домой, двери проходит, на глазах не телепортируется', () => {
    const s = new NpcScheduler(npcs);
    s.startDay(360);
    expect(s.state('npc.thomas')!.hidden).toBe(true);
    s.update(0.1, 500);
    expect(s.state('npc.thomas')!.node).toBe('home');
    const ev = s.update(0.1, 510); // 08:30
    expect(ev.some((e) => e.type === 'door')).toBe(true);
    expect(s.state('npc.thomas')!.hidden).toBe(false);
    const start = { ...s.state('npc.thomas')! };
    s.update(0.5, 511);
    const moved = s.state('npc.thomas')!;
    expect(Math.hypot(moved.x - start.x, moved.y - start.y)).toBeLessThanOrEqual(40 * 0.5 + 0.01);
    for (let i = 0; i < 400 && !s.isAt('npc.thomas', 'counter'); i++) s.update(0.1, 520);
    expect(s.isAt('npc.thomas', 'counter')).toBe(true);
    expect(s.state('npc.thomas')!.map).toBe('map.shop');
    // Этап 06.1: после лавки — час на площади (18:00–19:00), затем домой.
    for (let i = 0; i < 600 && s.state('npc.thomas')!.node !== 'home'; i++) s.update(0.1, 1150);
    expect(s.state('npc.thomas')!.node).toBe('home');
  });

  it('ведомый сценой NPC не двигается планировщиком, пока сцена не сообщит о прибытии', () => {
    const s = new NpcScheduler(npcs);
    s.startDay(510);
    s.update(0.1, 510);
    s.setDriven('npc.thomas', true);
    const before = { ...s.state('npc.thomas')! };
    s.update(1, 512);
    expect(s.state('npc.thomas')!.x).toBe(before.x);
    s.arrive('npc.thomas');
    expect(s.state('npc.thomas')!.node).toBe('shop_door_out');
  });
});

// ---------- 03F/03G: погода, день, сохранения ----------

describe('Погода', () => {
  it('детерминирована по seed и дню; первый день ясный', () => {
    const defs = readJson<{ weather: any[] }>('data/weather.json').weather;
    const a = new WeatherSystem(defs);
    const b = new WeatherSystem(defs);
    a.deserialize({ seed: 777 });
    b.deserialize(a.serialize());
    expect(a.forecast(1, 'spring')).toBe('sunny');
    for (let d = 2; d < 30; d++) expect(a.forecast(d, 'spring')).toBe(b.forecast(d, 'spring'));
    const kinds = new Set(Array.from({ length: 60 }, (_, d) => a.forecast(d + 2, 'spring')));
    expect([...kinds].every((k) => ['sunny', 'cloudy', 'rain', 'storm', 'blossom'].includes(k))).toBe(true);
  });
});

describe('Сессия: завершение дня, задания, сохранения', () => {
  let content: ContentDatabase;
  beforeAll(async () => {
    globalThis.fetch = (async (url: string) => {
      const rel = String(url).replace(/^.*?data\//, '');
      return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
    }) as never;
    content = new ContentDatabase('/');
    await content.load();
  });

  const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.male', favoriteActivity: 'farming' } as never;

  it('новая игра: 500 монет, 5 инструментов, 10 семян репы, мана скрыта, магии нет', () => {
    const s = GameSession.newGame(content, profile);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    expect(s.gold).toBe(500);
    expect(['hoe', 'watering_can', 'axe', 'pickaxe', 'scythe'].every((t) => s.inventory.count(`item.tool.${t}`) === 1)).toBe(true);
    expect(s.inventory.count('item.seeds_turnip')).toBe(10);
    expect(s.systems.unlocks.has('unlock.magic')).toBe(false);
    expect(s.systems.quests.active).toContain('quest.first_field');
  });

  it('завершение дня: продажа, рост, календарь, погода; повторный вызов ничего не дублирует', async () => {
    const s = GameSession.newGame(content, profile);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    const sys = s.systems;
    sys.farming.till(M, 30, 25, open);
    sys.farming.plant(M, 30, 25, 'item.seeds_turnip', 'spring', 1);
    sys.farming.water(M, 30, 25);
    s.inventory.add('item.radish', 2);
    const idx = s.inventory.slots.findIndex((x) => x?.itemId === 'item.radish');
    sys.shipping.put(s.inventory.slots, idx);
    // Спрос недели (0.7.15) может поднять цену редиса — проверяем базовую цену без него.
    sys.prices.dynamic = () => [];
    const r = (await sys.endDay('sleep'))!;
    expect(r.sales?.total).toBe(130);
    expect(s.gold).toBe(630);
    expect(s.calendar.totalDays).toBe(2);
    expect(sys.farming.cell(M, 30, 25)!.crop!.daysGrown).toBe(1);
    expect(await sys.endDay('sleep')).not.toBeNull(); // это уже конец дня 2
    expect(s.calendar.totalDays).toBe(3);
    // Повторная обработка того же дня (например, 02:00 сразу после сна) — нет.
    sys.day.lastEnded = s.calendar.totalDays;
    const gold = s.gold;
    expect(await sys.endDay('exhausted')).toBeNull();
    expect(s.gold).toBe(gold);
    expect(s.calendar.totalDays).toBe(3);
  });

  it('записка Ольдена приходит, если герой не вышел к нему утром; задание посетить лавку — по календарю', async () => {
    const s = GameSession.newGame(content, profile);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    expect(s.systems.deliverMail().map((l) => l.id)).not.toContain('letter.settlement_welcome');
    s.world.setFlag('olden.d1.note', true);
    expect(s.systems.deliverMail().map((l) => l.id)).toContain('letter.settlement_welcome');
    await s.systems.endDay('sleep');
    expect(s.systems.unreadMail().map((l) => l.id)).toContain('letter.settlement_welcome');
    expect(s.systems.quests.active).toContain('quest.visit_shop');
  });

  it('задание выдаёт награду один раз и открывает следующее', () => {
    const s = GameSession.newGame(content, profile);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    const sys = s.systems;
    sys.bump('farm.tilled', 6);
    sys.bump('farm.planted', 5);
    sys.bump('farm.watered', 5);
    sys.updateQuests();
    expect(sys.quests.isCompleted('quest.first_field')).toBe(true);
    expect(sys.quests.active).toContain('quest.first_harvest');
    const xp = sys.skills.getXp('farming');
    sys.updateQuests();
    expect(sys.skills.getXp('farming')).toBe(xp);
  });

  it('сохранение и загрузка: грядки, лейка, ящик, качество, задания, погода, NPC', () => {
    const s = GameSession.newGame(content, profile);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    const sys = s.systems;
    sys.farming.till(M, 30, 25, open);
    sys.farming.plant(M, 30, 25, 'item.seeds_turnip', 'spring', 1);
    sys.farming.water(M, 30, 25);
    s.inventory.add('item.turnip', 3, 2);
    s.inventory.add('item.radish', 1);
    sys.shipping.put(s.inventory.slots, s.inventory.slots.findIndex((x) => x?.itemId === 'item.radish'));
    sys.weather.deserialize({ seed: 99 });
    sys.npcs.startDay(600);
    const data = { ...s.toSave('auto'), version: SAVE_VERSION, savedAt: 1 };
    const json = JSON.parse(JSON.stringify(data));
    const t = GameSession.fromSave(content, migrate(json));
    expect(t.systems.farming.cell(M, 30, 25)).toEqual(sys.farming.cell(M, 30, 25));
    expect(t.systems.farming.can.water).toBe(39);
    expect(t.inventory.count('item.turnip', 2)).toBe(3);
    expect(t.systems.shipping.preview()).toBe(65);
    expect(t.systems.weather.seed).toBe(99);
    expect(t.systems.npcs.state('npc.thomas')).toEqual(sys.npcs.state('npc.thomas'));
    expect(t.systems.quests.active).toEqual(sys.quests.active);
  });

  it('миграция 2 → 3: качество «обычное», стартовые предметы не выдаются повторно', () => {
    const s = GameSession.newGame(content, profile);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    const v2 = JSON.parse(JSON.stringify({ ...s.toSave('auto'), version: 2, savedAt: 1 }));
    v2.inventory.slots = [{ itemId: 'item.wood', quantity: 7 }, null, null];
    v2.inventory.size = 36;
    v2.gold = 77;
    v2.player.gold = 77;
    delete v2.ext.farming;
    delete v2.ext.economy;
    v2.ext.quests = { active: ['quest.settle_in'] };
    const m = migrate(v2);
    expect(m.version).toBe(3);
    const t = GameSession.fromSave(content, m);
    expect(t.inventory.count('item.wood', 0)).toBe(7);
    expect(t.inventory.count('item.seeds_turnip')).toBe(0);
    expect(t.gold).toBe(77);
    expect(t.inventory.size).toBe(36);
    expect(t.systems.quests.active).toContain('quest.first_field');
    expect(t.systems.farming.cellCount).toBe(0);
  });
});
