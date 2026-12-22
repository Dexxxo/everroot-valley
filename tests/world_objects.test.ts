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
import type { FallDir } from '../src/systems/WorldObjectLifecycle';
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
      const r = s.systems.lifecycle!.hitTree(id, OAK, 200, 200, dir('right'), 'spring');
      expect(r).toEqual({ kind: 'damaged', part: 'tree', hp: 5 - i, max: 5 });
      s = reload(s);
      expect(s.systems.lifecycle!.state(id, OAK).hp).toBe(5 - i);
      expect(s.world.getEntityOverride(id)?.removed).toBeFalsy();
    }
    const r = s.systems.lifecycle!.hitTree(id, OAK, 200, 200, dir('right'), 'spring');
    expect(r).toEqual({ kind: 'felled', dir: 'right' });
    const st = s.systems.lifecycle!.state(id, OAK);
    expect(st).toMatchObject({ felled: true, dir: 'right', stump: { hp: 3 }, log: { hp: 2 } });
    expect(st.log!.x).toBeGreaterThan(200);
    // Повторные удары по поваленному дереву ничего не делают; наград ещё нет.
    expect(s.systems.lifecycle!.hitTree(id, OAK, 200, 200, dir('left'), 'spring')).toEqual({ kind: 'none' });
    expect(s.systems.lifecycle!.pickups()).toHaveLength(0);
    expect(s.inventory.count('item.wood')).toBe(0);
  });

  it('сосна — 4 удара; цветущее дерево и город защищены', () => {
    const f = game().systems.lifecycle!;
    for (let i = 0; i < 3; i++) expect(f.hitTree('p', PINE, 0, 0, dir('down'), 'summer').kind).toBe('damaged');
    expect(f.hitTree('p', PINE, 0, 0, dir('down'), 'summer').kind).toBe('felled');
    expect(f.isChoppable('entity.tree_blossom', M)).toBe(false);
    expect(f.isChoppable('entity.tree_apple', M)).toBe(false);
    expect(f.isChoppable(OAK, 'map.settlement')).toBe(false);
    expect(f.hitTree('b', 'entity.tree_blossom', 0, 0, dir('down'), 'spring')).toEqual({ kind: 'none' });
  });

  it('ствол: 2 удара → 10 дров на земле (один раз); пень отдельно: 3 удара → 3; после — дерево убрано', () => {
    let s = game();
    const f = () => s.systems.lifecycle!;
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
    const f = s.systems.lifecycle!;
    for (let i = 0; i < 4; i++) f.hitTree('pp', PINE, 0, 0, dir('left'), 'spring');
    f.hitPart('pp', PINE, 'log', 0, 0, M);
    f.hitPart('pp', PINE, 'log', 0, 0, M);
    for (let i = 0; i < 3; i++) f.hitPart('pp', PINE, 'stump', 0, 0, M);
    expect(f.pickups(M).map((p) => p.qty).sort((a, b) => a - b)).toEqual([2, 8]);
  });

  it('подбор: в сумку сколько влезло, остаток на земле; повторный подбор не удваивает', () => {
    const s = game();
    const f = s.systems.lifecycle!;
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
    const g = t.systems.lifecycle!;
    for (let i = 0; i < 5; i++) g.hitTree('o', OAK, 0, 0, dir('right'), 'spring');
    g.hitPart('o', OAK, 'log', 0, 0, M);
    g.hitPart('o', OAK, 'log', 0, 0, M);
    const w0 = t.inventory.count('item.wood');
    g.collect(g.pickups(M)[0].id, (item, qty) => t.inventory.add(item, qty));
    expect(t.inventory.count('item.wood') - w0).toBe(10);
  });

  it('направление и место ствола; падение «на месте», если вокруг тесно', () => {
    const f = game().systems.lifecycle!;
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
    expect(b.systems.lifecycle!.state('farm:any_tree', OAK)).toEqual({ hp: 5 });
    expect(b.systems.lifecycle!.pickups()).toEqual([]);
  });

  it('данные: виды, кадры атласа, ассеты сезонов зарегистрированы', () => {
    const cfg = content.farming.worldObjects!;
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

describe('Добыча: камни и сорняки (тот же модуль)', () => {
  const SMALL = 'entity.rock_small';
  const LARGE = 'entity.rock_large';
  const WEEDS = 'entity.weeds';

  it('малый камень: 1-й удар — трещина, камень на месте; 2-й — разбит, камень ×2 на земле', () => {
    let s = game();
    const L = () => s.systems.lifecycle!;
    expect(L().hitResource('farm:rock_1', SMALL, 100, 100, M, 0, 1)).toEqual({ kind: 'damaged', part: 'tree', hp: 1, max: 2 });
    expect(s.world.getEntityOverride('farm:rock_1')?.removed).toBeFalsy();
    s = reload(s);
    expect(L().hits('farm:rock_1')).toBe(1);
    const r = L().hitResource('farm:rock_1', SMALL, 100, 100, M, 0, 1);
    expect(r.kind).toBe('broken');
    expect(s.world.getEntityOverride('farm:rock_1')?.removed).toBe(true);
    expect(L().pickups(M).find((p) => p.item === 'item.stone')!.qty).toBe(2);
    // Повтор, перезагрузка — ничего нового.
    expect(L().hitResource('farm:rock_1', SMALL, 100, 100, M, 0, 1)).toEqual({ kind: 'none' });
    s = reload(s);
    expect(L().pickups(M).filter((p) => p.item === 'item.stone')).toHaveLength(1);
  });

  it('валун: 3 удара не разбивают, 4-й — камень ×8; кварц по прежнему шансу и не перебрасывается', () => {
    const s = game();
    const L = s.systems.lifecycle!;
    for (let i = 0; i < 3; i++) expect(L.hitResource('farm:boulder', LARGE, 0, 0, M, 0, 1).kind).toBe('damaged');
    const r = L.hitResource('farm:boulder', LARGE, 0, 0, M, 0, 1);
    expect(r.kind).toBe('broken');
    const items = L.pickups(M).map((p) => [p.item, p.qty]);
    expect(items).toContainEqual(['item.stone', 8]);
    // Шанс кварца — по зерну мира и id объекта, как в прежнем коде.
    const quartz = items.some(([i]) => i === 'item.quartz');
    const stats = { small: 0, large: 0 };
    for (let i = 0; i < 400; i++) {
      const t = game();
      t.systems.weather.seed = 1000 + i;
      for (let k = 0; k < 2; k++) t.systems.lifecycle!.hitResource(`r${i}`, SMALL, 0, 0, M, 0, 1);
      for (let k = 0; k < 4; k++) t.systems.lifecycle!.hitResource(`b${i}`, LARGE, 0, 0, M, 0, 1);
      const ps = t.systems.lifecycle!.pickups(M);
      if (ps.some((p) => p.id === `r${i}#item.quartz`)) stats.small++;
      if (ps.some((p) => p.id === `b${i}#item.quartz`)) stats.large++;
      if (i < 3) expect(ps.find((p) => p.id === `b${i}#item.quartz`)?.qty ?? 2).toBe(2);
    }
    expect(stats.small / 400).toBeGreaterThan(0.17);
    expect(stats.small / 400).toBeLessThan(0.33);
    expect(stats.large / 400).toBeGreaterThan(0.5);
    expect(stats.large / 400).toBeLessThan(0.7);
    void quartz;
  });

  it('частичный подбор: камень влез, кварц остался на земле', () => {
    const s = game();
    const L = s.systems.lifecycle!;
    let found = false;
    for (let i = 0; i < 40 && !found; i++) {
      for (let k = 0; k < 4; k++) L.hitResource(`bb${i}`, LARGE, 0, 0, M, 0, 1);
      found = L.pickups(M).some((p) => p.id === `bb${i}#item.quartz`);
      if (found) {
        // В сумке есть место для камня, но не для кварца.
        const add = (item: string, qty: number) => (item === 'item.stone' ? 0 : qty);
        expect(L.collect(`bb${i}#item.stone`, add)).toEqual({ taken: 8, left: 0 });
        expect(L.collect(`bb${i}#item.quartz`, add)).toEqual({ taken: 0, left: 2 });
        expect(L.pickups(M).find((p) => p.id === `bb${i}#item.quartz`)!.qty).toBe(2);
      }
    }
    expect(found).toBe(true);
  });

  it('сорняк: один срез — волокно ×1 и стерня по сезону до конца дня; повтор ничего не даёт', () => {
    const s = game();
    const L = s.systems.lifecycle!;
    for (const [si, frame] of [
      [0, 12],
      [1, 13],
      [2, 14],
      [3, 15],
    ]) {
      const r = L.hitResource(`w${si}`, WEEDS, 10, 10, M, si, 5);
      expect(r).toMatchObject({ kind: 'broken', stubble: { frame } });
    }
    expect(L.pickups(M).filter((p) => p.item === 'item.fiber').map((p) => p.qty)).toEqual([1, 1, 1, 1]);
    expect(L.hitResource('w0', WEEDS, 10, 10, M, 0, 5)).toEqual({ kind: 'none' });
    expect(L.stubble(M, 5)).toHaveLength(4);
    expect(L.stubble(M, 6)).toHaveLength(0); // на следующий день стерни нет
    L.hitResource('w9', WEEDS, 10, 10, M, 0, 6);
    expect(L.stubble(M)).toHaveLength(1); // вчерашняя стерня убрана из сохранения
  });

  it('прежние награды берутся из данных инструментов; другие карты — прежняя расчистка', () => {
    const s = game();
    const L = s.systems.lifecycle!;
    expect(L.isResource(SMALL, M)).toBe(true);
    expect(L.isResource(SMALL, 'map.settlement')).toBe(false);
    expect(L.isResource('entity.twig', M)).toBe(false); // ветки и пни — прежний обработчик
    expect(L.isResource('entity.stump', M)).toBe(false);
  });
});

describe('Сейвы промежуточной сборки 06.6 (data.resource)', () => {
  it('удары, поваленное дерево и добыча на земле переводятся в общий формат один раз', () => {
    const s = game();
    const L = s.systems.lifecycle!;
    s.world.updateEntity('farm:rock_a', { data: { resource: { version: 1, kind: 'rockSmall', hp: 1, logHp: 0, stumpHp: 0, drops: [] } } });
    s.world.updateEntity('farm:rock_b', { data: { resource: { version: 1, kind: 'rockSmall', hp: 0, logHp: 0, stumpHp: 0, drops: [{ id: 'root:item.stone', item: 'item.stone', quantity: 2, x: 5, y: 6 }] } } });
    s.world.updateEntity('farm:oak_a', { data: { resource: { version: 1, kind: 'oak', hp: 0, logHp: 0, stumpHp: 3, log: { x: 0, y: 0, vertical: false }, drops: [{ id: 'log:item.wood', item: 'item.wood', quantity: 10, x: 30, y: 0 }] } } });
    expect(L.adoptLegacy('farm:rock_a', 'entity.rock_small', 0, 0, M)).toBe(false);
    expect(L.hits('farm:rock_a')).toBe(1);
    expect(L.adoptLegacy('farm:rock_b', 'entity.rock_small', 0, 0, M)).toBe(true);
    expect(L.adoptLegacy('farm:oak_a', 'entity.tree_oak', 100, 100, M)).toBe(false);
    const oak = L.state('farm:oak_a', 'entity.tree_oak');
    expect(oak).toMatchObject({ felled: true, log: { cleared: true }, stump: { hp: 3 } });
    expect(L.pickups(M).map((p) => [p.item, p.qty])).toEqual([
      ['item.stone', 2],
      ['item.wood', 10],
    ]);
    // Повторный перевод ничего не добавляет.
    L.adoptLegacy('farm:rock_b', 'entity.rock_small', 0, 0, M);
    L.adoptLegacy('farm:oak_a', 'entity.tree_oak', 100, 100, M);
    expect(L.pickups(M)).toHaveLength(2);
  });
});
