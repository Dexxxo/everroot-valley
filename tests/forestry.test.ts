/**
 * Лесозаготовка: жизненный цикл дерева (docs/SEASONAL_WORLD_AND_TREE_LIFECYCLE.md, приёмка 1–7).
 * Доменная часть: прочность, падение, пень и ствол, дрова на земле, сохранения, полная сумка.
 * Анимации, звук, коллизии в сцене и управление проверяются в браузере.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import type { FallDir } from '../src/systems/ForestrySystem';
import { ROOT } from './helpers';

let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.male', favoriteActivity: 'farming' } as never;
const OAK = 'entity.tree_oak';
const PINE = 'entity.tree_pine';
const M = 'map.farm';

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});

const game = () => GameSession.newGame(content, profile);
const reload = (s: GameSession) => GameSession.fromSave(content, JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 })));
const dir = (d: FallDir) => () => d;

describe('Лесозаготовка: дерево', () => {
  it('дуб: 4 удара не валят, состояние сохраняется после каждого; 5-й — пень и ствол, один раз', () => {
    let s = game();
    const id = 'farm:tree_test';
    for (let i = 1; i <= 4; i++) {
      const r = s.systems.forestry!.hitTree(id, OAK, 200, 200, dir('right'), 'spring');
      expect(r).toEqual({ kind: 'damaged', part: 'tree', hp: 5 - i, max: 5 });
      s = reload(s);
      expect(s.systems.forestry!.state(id, OAK).hp).toBe(5 - i);
      expect(s.world.getEntityOverride(id)?.removed).toBeFalsy();
    }
    const r = s.systems.forestry!.hitTree(id, OAK, 200, 200, dir('right'), 'spring');
    expect(r).toEqual({ kind: 'felled', dir: 'right' });
    const st = s.systems.forestry!.state(id, OAK);
    expect(st).toMatchObject({ felled: true, dir: 'right', stump: { hp: 3 }, log: { hp: 2 } });
    expect(st.log!.x).toBeGreaterThan(200);
    // Повторные удары по поваленному дереву ничего не делают; наград ещё нет.
    expect(s.systems.forestry!.hitTree(id, OAK, 200, 200, dir('left'), 'spring')).toEqual({ kind: 'none' });
    expect(s.systems.forestry!.pickups()).toHaveLength(0);
    expect(s.inventory.count('item.wood')).toBe(0);
  });

  it('сосна — 4 удара; цветущее дерево и город защищены', () => {
    const f = game().systems.forestry!;
    for (let i = 0; i < 3; i++) expect(f.hitTree('p', PINE, 0, 0, dir('down'), 'summer').kind).toBe('damaged');
    expect(f.hitTree('p', PINE, 0, 0, dir('down'), 'summer').kind).toBe('felled');
    expect(f.isChoppable('entity.tree_blossom', M)).toBe(false);
    expect(f.isChoppable('entity.tree_apple', M)).toBe(false);
    expect(f.isChoppable(OAK, 'map.settlement')).toBe(false);
    expect(f.hitTree('b', 'entity.tree_blossom', 0, 0, dir('down'), 'spring')).toEqual({ kind: 'none' });
  });

  it('ствол: 2 удара → 10 дров на земле (один раз); пень отдельно: 3 удара → 3; после — дерево убрано', () => {
    let s = game();
    const f = () => s.systems.forestry!;
    const id = 'farm:oak_1';
    for (let i = 0; i < 5; i++) f().hitTree(id, OAK, 300, 300, dir('down'), 'autumn');
    expect(f().hitPart(id, OAK, 'log', 300, 300, M).kind).toBe('damaged');
    s = reload(s);
    const r = f().hitPart(id, OAK, 'log', 300, 300, M);
    expect(r.kind).toBe('cleared');
    expect(f().pickups(M)).toEqual([expect.objectContaining({ item: 'item.wood', qty: 10, id: `${id}#log-wood` })]);
    expect(f().hitPart(id, OAK, 'log', 300, 300, M)).toEqual({ kind: 'none' }); // повтор
    expect(f().pickups(M)).toHaveLength(1);
    expect(s.world.getEntityOverride(id)?.removed).toBeFalsy(); // пень ещё стоит
    for (let i = 0; i < 2; i++) expect(f().hitPart(id, OAK, 'stump', 300, 300, M).kind).toBe('damaged');
    const last = f().hitPart(id, OAK, 'stump', 300, 300, M);
    expect(last).toMatchObject({ kind: 'cleared', part: 'stump', treeGone: true });
    expect(f().pickups(M).map((p) => p.qty).sort()).toEqual([10, 3]);
    expect(s.world.getEntityOverride(id)?.removed).toBe(true);
    s = reload(s);
    expect(f().pickups(M)).toHaveLength(2);
    expect(f().hitPart(id, OAK, 'stump', 300, 300, M)).toEqual({ kind: 'none' });
  });

  it('сосна даёт 8 + 2; дуб 10 + 3 — по виду, всегда одинаково', () => {
    const s = game();
    const f = s.systems.forestry!;
    for (let i = 0; i < 4; i++) f.hitTree('pp', PINE, 0, 0, dir('left'), 'spring');
    f.hitPart('pp', PINE, 'log', 0, 0, M);
    f.hitPart('pp', PINE, 'log', 0, 0, M);
    for (let i = 0; i < 3; i++) f.hitPart('pp', PINE, 'stump', 0, 0, M);
    expect(f.pickups(M).map((p) => p.qty).sort((a, b) => a - b)).toEqual([2, 8]);
  });

  it('подбор: в сумку сколько влезло, остаток на земле; повторный подбор не удваивает', () => {
    const s = game();
    const f = s.systems.forestry!;
    for (let i = 0; i < 5; i++) f.hitTree('o', OAK, 0, 0, dir('right'), 'spring');
    f.hitPart('o', OAK, 'log', 0, 0, M);
    f.hitPart('o', OAK, 'log', 0, 0, M);
    const p = f.pickups(M)[0];
    // Сумка заполнена до отказа: осталось место только под 4 дерева.
    let room = 4;
    const add = (_item: string, qty: number) => {
      const put = Math.min(room, qty);
      room -= put;
      return qty - put;
    };
    expect(f.collect(p.id, add)).toEqual({ taken: 4, left: 6 });
    expect(f.pickups(M)[0].qty).toBe(6);
    expect(f.collect(p.id, add)).toEqual({ taken: 0, left: 6 });
    room = 100;
    expect(f.collect(p.id, add)).toEqual({ taken: 6, left: 0 });
    expect(f.pickups(M)).toHaveLength(0);
    expect(f.collect(p.id, add)).toEqual({ taken: 0, left: 0 });
    // Настоящая сумка игры.
    const t = game();
    const g = t.systems.forestry!;
    for (let i = 0; i < 5; i++) g.hitTree('o', OAK, 0, 0, dir('right'), 'spring');
    g.hitPart('o', OAK, 'log', 0, 0, M);
    g.hitPart('o', OAK, 'log', 0, 0, M);
    const w0 = t.inventory.count('item.wood');
    g.collect(g.pickups(M)[0].id, (item, qty) => t.inventory.add(item, qty));
    expect(t.inventory.count('item.wood') - w0).toBe(10);
  });

  it('направление и место ствола; падение «на месте», если вокруг тесно', () => {
    const f = game().systems.forestry!;
    const r = f.logPlacement(100, 100, 'right');
    const l = f.logPlacement(100, 100, 'left');
    const d = f.logPlacement(100, 100, 'down');
    const u = f.logPlacement(100, 100, 'up');
    expect(r.box.x).toBeGreaterThan(100);
    expect(l.box.x + l.box.w).toBeLessThan(100);
    expect(d.box.y).toBeGreaterThan(100);
    expect(u.box.y + u.box.h).toBeLessThan(100);
    const c = f.logPlacement(100, 100, 'collapse');
    expect(Math.abs(c.x - 100)).toBeLessThan(4);
  });

  it('старый сейв без состояния деревьев: дерево целое, прочность по умолчанию', () => {
    const s = game();
    const data = JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 }));
    const b = GameSession.fromSave(content, data);
    expect(b.systems.forestry!.state('farm:any_tree', OAK)).toEqual({ hp: 5 });
    expect(b.systems.forestry!.pickups()).toEqual([]);
  });

  it('данные: виды, кадры атласа, ассеты сезонов зарегистрированы', () => {
    const cfg = content.farming.forestry!;
    expect(cfg.species[OAK].hp).toBe(5);
    expect(cfg.species[PINE].hp).toBe(4);
    const assets = JSON.parse(readFileSync(resolve(ROOT, 'public/data/assets.json'), 'utf8')).assets as { id: string; frames: number }[];
    expect(assets.find((a) => a.id === cfg.atlas)!.frames).toBe(16);
    for (const s of ['spring', 'summer', 'autumn', 'winter']) expect(assets.find((a) => a.id === `tiles.farm.${s}`)!.frames).toBe(128);
    for (const id of ['veg.seasonal.oak_broad', 'veg.seasonal.orchard_apple', 'veg.seasonal.spruce_full', 'veg.seasonal.berry_shrub']) expect(assets.find((a) => a.id === id)!.frames).toBe(4);
    // Декоративные варианты не рубятся.
    for (const id of ['entity.tree_oak_broad', 'entity.tree_apple', 'entity.tree_spruce', 'entity.berry_shrub']) expect(content.entities.find((e) => e.id === id)!.tags).not.toContain('choppable');
  });
});
