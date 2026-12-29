import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession, SUPPLY_CRATE_ID, SUPPLY_PENDING, takeSupplyCrate } from '../src/core/Session';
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

describe('Ящик припасов (07.0 B1)', () => {
  it('новая игра: инструменты и семена в ящике, не в сумке', () => {
    const s = GameSession.newGame(content, profile);
    expect(s.world.getFlag(SUPPLY_PENDING)).toBe(true);
    expect(s.inventory.count('item.tool.hoe')).toBe(0);
    expect(s.inventory.count('item.seeds_turnip')).toBe(0);
    // 0.7.15: стол, стулья, сундук и лампа стоят кучей у стены в доме, а не в сумке.
    expect(s.inventory.count('item.furniture.chair_wood')).toBe(0);
    expect(s.world.getFlag('house.pile.pending')).toBe(true);
  });

  it('открыть: всё сразу, один раз, ящик убран', () => {
    const s = GameSession.newGame(content, profile);
    const items = content.index.newGame.supplyCrate!.items;
    expect(takeSupplyCrate(s, items)).toEqual(items);
    for (const t of ['hoe', 'watering_can', 'axe', 'pickaxe', 'scythe']) expect(s.inventory.count(`item.tool.${t}`)).toBe(1);
    expect(s.inventory.count('item.seeds_turnip')).toBe(10);
    // мотыга, лейка, семена — первые ячейки панели
    expect(s.inventory.slots.slice(0, 3).map((x) => x?.itemId)).toEqual(['item.tool.hoe', 'item.tool.watering_can', 'item.seeds_turnip']);
    expect(s.world.getEntityOverride(SUPPLY_CRATE_ID)?.removed).toBe(true);
    expect(takeSupplyCrate(s, items)).toBeNull();
    expect(s.inventory.count('item.seeds_turnip')).toBe(10);
  });

  it('сумка полна — ничего не меняется', () => {
    const s = GameSession.newGame(content, profile);
    const items = content.index.newGame.supplyCrate!.items;
    for (let i = 0; i < s.inventory.slots.length; i++) if (!s.inventory.slots[i]) s.inventory.slots[i] = { itemId: 'item.stone', quantity: 1, quality: 0 } as never;
    const stones = s.inventory.count('item.stone');
    expect(takeSupplyCrate(s, items)).toBeNull();
    expect(s.inventory.count('item.stone')).toBe(stones);
    expect(s.inventory.count('item.tool.axe')).toBe(0);
    expect(s.world.getFlag(SUPPLY_PENDING)).toBe(true);
  });

  it('старое сохранение ящика не получает', () => {
    const s = GameSession.newGame(content, profile);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    // как сохранение до 07.0: флага нет вовсе
    const raw = JSON.parse(JSON.stringify({ version: 1, savedAt: 0, ...s.toSave('t') }));
    if (raw.world?.flags) delete raw.world.flags[SUPPLY_PENDING];
    const back = GameSession.fromSave(content, raw);
    expect(back.world.getFlag(SUPPLY_PENDING)).toBeFalsy();
    expect(takeSupplyCrate(back, content.index.newGame.supplyCrate!.items)).toBeNull();
  });
});
