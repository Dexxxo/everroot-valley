import { describe, expect, it } from 'vitest';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { NavigationSystem, PathFollower } from '../src/systems/NavigationSystem';
import { CharacterMotor } from '../src/world/CharacterMotor';
import { BuildingSystem, type BuildContext, type ItemLedger } from '../src/systems/BuildingSystem';
import { InventorySystem } from '../src/systems/InventorySystem';
import { ReservationSystem } from '../src/systems/ReservationSystem';
import { StatsSystem, StatusEffectSystem } from '../src/systems/CharacterStats';
import { SkillSystem, UnlockSystem, type UnlockFacts } from '../src/systems/ProgressionSystem';
import { MagicSystem, SpellRegistry } from '../src/systems/MagicSystem';
import { EnvironmentalReactionSystem } from '../src/systems/EnvironmentSystem';
import { evaluateQuest } from '../src/systems/QuestSystem';
import { readJson } from './helpers';

const STEP = 1 / 60;

// ---------- Навигация ----------

function corridorWorld() {
  // 20×12 тайлов, стена x=8 с проходом y=9..10.
  const c = new CollisionSystem(20, 12, 16);
  for (let y = 0; y < 12; y++) if (y < 9 || y > 10) c.setSolidTile(8, y, true);
  return c;
}

describe('NavigationSystem (A*)', () => {
  it('находит путь через проход и не срезает углы', () => {
    const c = corridorWorld();
    const motor = new CharacterMotor(c);
    const nav = new NavigationSystem(c, (x, y) => motor.colliderAt(x, y));
    const path = nav.findPath({ x: 40, y: 40 }, { x: 250, y: 40 })!;
    expect(path).not.toBeNull();
    expect(path[path.length - 1]).toEqual({ x: 250, y: 40 });
    // Каждый отрезок проходим целиком (проверка коллайдером).
    let prev = { x: 40, y: 40 };
    for (const p of path) {
      expect(nav.hasLineOfSight(prev, p)).toBe(true);
      prev = p;
    }
    // Персонаж реально проходит маршрут мотором.
    motor.teleport(40, 40);
    const f = new PathFollower(path);
    for (let i = 0; i < 60 * 20 && !f.done; i++) {
      const dir = f.intent({ x: motor.x, y: motor.y }, STEP, motor.speed);
      if (dir) motor.step(dir, STEP);
    }
    expect(f.done).toBe(true);
    expect(Math.hypot(motor.x - 250, motor.y - 40)).toBeLessThan(2);
  });
  it('возвращает null для недостижимой цели и обновляется после изменений', () => {
    const c = corridorWorld();
    const motor = new CharacterMotor(c);
    const nav = new NavigationSystem(c, (x, y) => motor.colliderAt(x, y));
    c.setSolidTile(8, 9, true);
    c.setSolidTile(8, 10, true);
    nav.invalidate();
    expect(nav.findPath({ x: 40, y: 40 }, { x: 250, y: 40 })).toBeNull();
  });
  it('ручное управление отменяет автоматический маршрут (через интерфейс следования)', () => {
    const f = new PathFollower([{ x: 100, y: 0 }]);
    expect(f.intent({ x: 0, y: 0 }, STEP, 64)).toEqual({ x: 1, y: 0 });
    // Отмену выполняет контроллер: при ручном вводе он выбрасывает PathFollower — проверяем, что застревание детектируется.
    for (let i = 0; i < 60; i++) f.intent({ x: 0, y: 0 }, STEP, 64);
    expect(f.stuck).toBe(true);
  });
});

// ---------- Строительство ----------

const catalog = readJson('data/furniture.json');
const items = readJson('data/items.json').items;
const lookup = (id: string) => items.find((i: any) => i.id === id);

function makeLedger(inv: InventorySystem): ItemLedger {
  return {
    count: (id) => inv.count(id),
    canAddAll: (list) => {
      const copy = new InventorySystem(lookup, inv.size);
      copy.deserialize(inv.serialize());
      return list.every(([id, q]) => copy.add(id, q) === 0);
    },
    add: (id, q) => void inv.add(id, q),
    remove: (id, q) => inv.remove(id, q),
  };
}

/** Комната 6×5 (x 1..6, y 1..5) со стенами вокруг и выходом внизу в (3,5). */
function room(invSize = 36) {
  const b = new BuildingSystem(catalog);
  b.setAreas('map.test', [{ id: 'build.main', mapId: 'map.test', x: 1, y: 1, w: 6, h: 5, where: 'indoor', exitCells: [[3, 5]] }]);
  b.seedFromMap('map.test', [], [{ id: 'room.main', floor: 'floor.wood_oak', wallpaper: 'wall.plaster_cream' }]);
  const inv = new InventorySystem(lookup, invSize);
  const unlocks = new Set<string>();
  const ctx: BuildContext = {
    isSolidTile: (_m, x, y) => x < 1 || y < 1 || x > 6 || y > 5,
    playerCell: null,
    ledger: makeLedger(inv),
    hasUnlock: (id) => unlocks.has(id),
  };
  return { b, inv, ctx, unlocks };
}

describe('BuildingSystem', () => {
  it('07.0 F: занятую мебель нельзя двигать, поворачивать и убирать; при отказе всё как было', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.chair_wood', 1);
    const r = b.place(ctx, 'map.test', 'furniture.chair_wood', 2, 2, 'down');
    const busy: BuildContext = { ...ctx, inUse: (uid) => uid === r.uid };
    expect(b.rotate(busy, r.uid!)).toMatchObject({ ok: false, error: 'in_use' });
    expect(b.move(busy, r.uid!, 4, 2)).toMatchObject({ ok: false, error: 'in_use' });
    expect(b.remove(busy, r.uid!)).toMatchObject({ ok: false, error: 'in_use' });
    expect(b.get(r.uid!)).toMatchObject({ tx: 2, ty: 2, orientation: 'down' });
    expect(b.rotate(ctx, r.uid!).ok).toBe(true);
  });

  it('07.0 F: направления без рисунка не предлагаются', () => {
    const { b } = room();
    expect(b.allowedOrientations('furniture.chair_wood')).toHaveLength(4);
    b.artAvailable = (sprite) => !sprite.endsWith('.up');
    expect(b.allowedOrientations('furniture.chair_wood')).not.toContain('up');
    expect(b.nextOrientation('furniture.chair_wood', 'down')).not.toBe('up');
  });


  it('размещение забирает предмет, перемещение и поворот бесплатны', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.chair_wood', 1);
    const r = b.place(ctx, 'map.test', 'furniture.chair_wood', 2, 2, 'down');
    expect(r.ok).toBe(true);
    expect(inv.count('item.furniture.chair_wood')).toBe(0);
    expect(b.move(ctx, r.uid!, 4, 2).ok).toBe(true);
    expect(b.rotate(ctx, r.uid!).ok).toBe(true);
    expect(b.get(r.uid!)!.orientation).toBe('left');
    expect(inv.count('item.furniture.chair_wood')).toBe(0);
  });
  it('без предмета разместить нельзя; пересечения и границы проверяются', () => {
    const { b, inv, ctx } = room();
    expect(b.place(ctx, 'map.test', 'furniture.chair_wood', 2, 2, 'down')).toMatchObject({ ok: false, error: 'no_item' });
    inv.add('item.furniture.chair_wood', 2);
    b.place(ctx, 'map.test', 'furniture.chair_wood', 2, 2, 'down');
    expect(b.place(ctx, 'map.test', 'furniture.chair_wood', 2, 2, 'down')).toMatchObject({ ok: false, error: 'overlap' });
    expect(b.place(ctx, 'map.test', 'furniture.chair_wood', 0, 2, 'down')).toMatchObject({ ok: false, error: 'outside_area' });
    expect(b.place(ctx, 'map.test', 'furniture.chair_wood', 3, 3, 'down-left' as any)).toMatchObject({ ok: false, error: 'orientation' });
    expect(inv.count('item.furniture.chair_wood')).toBe(1);
  });
  it('поворот пересчитывает занимаемые клетки, коллайдер и точки взаимодействия', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.bed_simple', 1);
    const r = b.place(ctx, 'map.test', 'furniture.bed_simple', 1, 1, 'down');
    expect(r.ok).toBe(true);
    const p = b.get(r.uid!)!;
    expect(b.cells(p)).toHaveLength(6);
    const before = { cells: b.cells(p).map(String), col: b.worldCollider(p), slot: b.worldSlots(p)[0] };
    expect(b.rotate(ctx, r.uid!).ok).toBe(true);
    const after = { cells: b.cells(p).map(String), col: b.worldCollider(p), slot: b.worldSlots(p)[0] };
    expect(after.cells).not.toEqual(before.cells);
    expect(after.col).not.toEqual(before.col);
    expect(after.slot.position).not.toEqual(before.slot.position);
    expect(after.slot.facing).toBe('left');
  });
  it('не даёт заблокировать единственный выход и отрезать часть комнаты', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.chest_wood', 9);
    // Ставим ряд сундуков поперёк комнаты на y=4 — последний должен быть запрещён.
    const results = [1, 2, 3, 4, 5, 6].map((x) => b.place(ctx, 'map.test', 'furniture.chest_wood', x, 4, 'down'));
    expect(results.slice(0, 5).every((r) => r.ok)).toBe(true);
    expect(results[5]).toMatchObject({ ok: false, error: 'blocks_exit' });
    // Прямо на клетку выхода — тоже нельзя.
    expect(b.place(ctx, 'map.test', 'furniture.chest_wood', 3, 5, 'down')).toMatchObject({ ok: false, error: 'blocks_exit' });
  });
  it('игрок не может замуровать себя и не может ставить мебель на свою клетку', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.chest_wood', 3);
    ctx.playerCell = [2, 2];
    expect(b.place(ctx, 'map.test', 'furniture.chest_wood', 2, 2, 'down')).toMatchObject({ ok: false, error: 'player_in_way' });
  });
  it('отмена и повтор; при отмене размещения предмет возвращается', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.table_small', 1);
    const r = b.place(ctx, 'map.test', 'furniture.table_small', 2, 2, 'down');
    b.move(ctx, r.uid!, 4, 2);
    expect(b.undo(ctx).ok).toBe(true);
    expect(b.get(r.uid!)!.tx).toBe(2);
    expect(b.undo(ctx).ok).toBe(true);
    expect(b.get(r.uid!)).toBeUndefined();
    expect(inv.count('item.furniture.table_small')).toBe(1);
    expect(b.redo(ctx).ok).toBe(true);
    expect(inv.count('item.furniture.table_small')).toBe(0);
    expect(b.redo(ctx).ok).toBe(true);
    expect(b.get(r.uid!)!.tx).toBe(4);
    expect(b.redo(ctx)).toMatchObject({ ok: false, error: 'nothing_to_redo' });
  });
  it('декор едет вместе с мебелью; удаление возвращает всё имущество атомарно', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.table_small', 1);
    inv.add('item.decor.flower_vase', 1);
    inv.add('item.decor.book_stack', 1);
    const r = b.place(ctx, 'map.test', 'furniture.table_small', 2, 2, 'down');
    expect(b.placeDecor(ctx, r.uid!, 'left', 'decor.flower_vase').ok).toBe(true);
    expect(b.placeDecor(ctx, r.uid!, 'left', 'decor.book_stack')).toMatchObject({ ok: false, error: 'surface_busy' });
    b.placeDecor(ctx, r.uid!, 'right', 'decor.book_stack');
    b.move(ctx, r.uid!, 4, 3, 'right');
    expect(Object.values(b.get(r.uid!)!.surfaces).sort()).toEqual(['decor.book_stack', 'decor.flower_vase']);
    expect(b.remove(ctx, r.uid!).ok).toBe(true);
    expect([inv.count('item.furniture.table_small'), inv.count('item.decor.flower_vase'), inv.count('item.decor.book_stack')]).toEqual([1, 1, 1]);
  });
  it('удаление сундука с вещами при полном инвентаре запрещено — ничего не теряется', () => {
    const { b, inv, ctx } = room(2);
    inv.add('item.furniture.chest_wood', 1);
    const r = b.place(ctx, 'map.test', 'furniture.chest_wood', 2, 2, 'down');
    b.storage(r.uid!)![0] = { itemId: 'item.stone', quantity: 10 };
    inv.add('item.wood', 999);
    inv.add('item.fiber', 999);
    expect(b.remove(ctx, r.uid!)).toMatchObject({ ok: false, error: 'inventory_full' });
    expect(b.get(r.uid!)!.storage![0]).toEqual({ itemId: 'item.stone', quantity: 10 });
  });
  it('нет дублирования через отмену удаления, сохранение и загрузку', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.lamp_floor', 1);
    const r = b.place(ctx, 'map.test', 'furniture.lamp_floor', 2, 2, 'down');
    b.remove(ctx, r.uid!);
    expect(inv.count('item.furniture.lamp_floor')).toBe(1);
    // Сохранение «после удаления» и загрузка — история отмены не сохраняется.
    const saved = b.serialize();
    const savedInv = inv.serialize();
    b.deserialize(saved);
    inv.deserialize(savedInv);
    expect(b.undo(ctx)).toMatchObject({ ok: false, error: 'nothing_to_undo' });
    expect(b.onMap('map.test')).toHaveLength(0);
    expect(inv.count('item.furniture.lamp_floor')).toBe(1);
    // Отмена удаления требует вернуть предмет из инвентаря.
    const r2 = b.place(ctx, 'map.test', 'furniture.lamp_floor', 2, 2, 'down');
    b.remove(ctx, r2.uid!);
    inv.remove('item.furniture.lamp_floor', 1); // предмет куда-то делся
    expect(b.undo(ctx)).toMatchObject({ ok: false, error: 'no_item' });
    expect(b.onMap('map.test')).toHaveLength(0);
  });
  it('полы и обои: смена, отмена и закрытые стили', () => {
    const { b, ctx, unlocks } = room();
    expect(b.setStyle(ctx, 'map.test', 'room.main', 'floor', 'floor.woven_rug').ok).toBe(true);
    expect(b.roomStyle('map.test', 'room.main')!.floor).toBe('floor.woven_rug');
    b.undo(ctx);
    expect(b.roomStyle('map.test', 'room.main')!.floor).toBe('floor.wood_oak');
    expect(b.setStyle(ctx, 'map.test', 'room.main', 'floor', 'floor.stone_slate')).toMatchObject({ ok: false, error: 'locked_style' });
    unlocks.add('unlock.floor.stone_slate');
    expect(b.setStyle(ctx, 'map.test', 'room.main', 'floor', 'floor.stone_slate').ok).toBe(true);
  });
  it('начальная мебель карты добавляется один раз', () => {
    const { b } = room();
    const obj = [{ id: 'test:bed', furniture: 'furniture.bed_simple', orientation: 'down' as const, tx: 1, ty: 1 }];
    b.seedFromMap('map.x', obj, []);
    b.seedFromMap('map.x', obj, []);
    expect(b.onMap('map.x')).toHaveLength(1);
  });
  it('открытая дверь не блокирует проход', () => {
    const { b, inv, ctx } = room();
    inv.add('item.furniture.door_wood', 1);
    const r = b.place(ctx, 'map.test', 'furniture.door_wood', 2, 2, 'down');
    const p = b.get(r.uid!)!;
    expect(b.worldCollider(p)).not.toBeNull();
    b.setState(r.uid!, { open: true });
    expect(b.worldCollider(p)).toBeNull();
  });
});

describe('ReservationSystem', () => {
  it('одно место — один персонаж; освобождение при отмене', () => {
    const r = new ReservationSystem();
    expect(r.reserve('sofa', 'seat_left', 'player')).toBe(true);
    expect(r.reserve('sofa', 'seat_left', 'npc.a')).toBe(false);
    expect(r.reserve('sofa', 'seat_right', 'npc.a')).toBe(true);
    r.releaseActor('player');
    expect(r.reserve('sofa', 'seat_left', 'npc.a')).toBe(true);
  });
});

// ---------- Характеристики, эффекты, навыки, магия ----------

const charCfg = readJson('data/config/character.json');
const effectDefs = readJson('data/status_effects.json').effects;

describe('Характеристики и эффекты', () => {
  it('расход и восстановление в пределах 0..max', () => {
    const s = new StatsSystem(charCfg.stats);
    expect(s.spend('energy', 30)).toBe(true);
    expect(s.get('energy')).toBe(70);
    expect(s.spend('energy', 80)).toBe(false);
    expect(s.get('energy')).toBe(70);
    s.restore('energy', 500);
    expect(s.get('energy')).toBe(100);
    expect(s.isHidden('mana', () => false)).toBe(true);
    expect(s.isHidden('mana', (id) => id === 'unlock.magic')).toBe(false);
  });
  it('правила суммирования и истечение', () => {
    const e = new StatusEffectSystem(effectDefs);
    e.apply('effect.swift_step', 'food');
    e.tick(100);
    e.apply('effect.swift_step', 'food'); // refresh
    expect(e.list[0].remaining).toBe(120);
    expect(e.value('speed', 1)).toBeCloseTo(1.2);
    e.apply('effect.protection', 'potion');
    e.apply('effect.protection', 'potion');
    e.apply('effect.protection', 'potion');
    e.apply('effect.protection', 'potion');
    expect(e.value('defense', 0)).toBe(6); // maxStacks 3
    expect(e.apply('effect.fine_harvest', 'a')).toBe(true);
    expect(e.apply('effect.fine_harvest', 'b')).toBe(false); // ignore
    e.tick(400);
    expect(e.list).toHaveLength(0);
    expect(e.value('speed', 1)).toBe(1);
  });
  it('регенерация из эффектов', () => {
    const e = new StatusEffectSystem(effectDefs);
    e.apply('effect.mana_flow', 'x');
    expect(e.tick(60).mana).toBeCloseTo(10);
  });
});

describe('Навыки и открытие контента', () => {
  const skillsData = readJson('data/skills.json');
  it('уровни по порогам и событие повышения', () => {
    const s = new SkillSystem(skillsData.skills, skillsData.xpThresholds);
    const ups: number[] = [];
    s.onLevelUp((_k, l) => ups.push(l));
    s.addXp('farming', 400);
    expect(s.level('farming')).toBe(2);
    expect(ups).toEqual([1, 2]);
    expect(skillsData.skills).toHaveLength(14) // +красноречие (этап 04.2);
  });
  it('условия открытия: день, навык, флаг, цепочки', () => {
    const u = new UnlockSystem(readJson('data/unlocks.json').unlocks);
    const flags: Record<string, unknown> = {};
    const facts: UnlockFacts = {
      flag: (k) => flags[k],
      totalDays: 1,
      season: 'spring',
      skillLevel: () => 0,
      questCompleted: () => false,
      relationship: () => 0,
      reputation: () => 0,
      itemCount: () => 0,
    };
    expect(u.evaluate(facts)).toHaveLength(0);
    flags['house.entered'] = true;
    flags['story.magic_awakened'] = true;
    const opened = u.evaluate({ ...facts, totalDays: 3 }).map((d) => d.id);
    expect(opened).toEqual(expect.arrayContaining(['unlock.build_mode', 'unlock.magic', 'unlock.spell.glow', 'unlock.floor.stone_slate']));
    expect(u.has('unlock.wall.floral')).toBe(false);
    expect(u.evaluate({ ...facts, totalDays: 3 })).toHaveLength(0); // не открывается дважды
  });
});

describe('MagicSystem', () => {
  const spells = readJson('data/spells.json');
  function setup() {
    const stats = new StatsSystem(charCfg.stats);
    const effects = new StatusEffectSystem(effectDefs);
    const unlocked = new Set<string>();
    const reg = new SpellRegistry(spells.spells, spells.schools);
    reg.registerHandler('apply_status', (e) => void effects.apply(String(e.status), 'spell'));
    reg.registerHandler('skill_xp', () => {});
    const magic = new MagicSystem(reg, {
      stats,
      hasUnlock: (id) => unlocked.has(id),
      schoolLevel: () => 0,
      checkCondition: () => true,
      magicPower: () => 1,
    });
    return { stats, effects, unlocked, magic };
  }
  it('закрыто до открытия, затем ровно одно применение, перезарядка и расход маны', () => {
    const { stats, effects, unlocked, magic } = setup();
    expect(magic.canCast('spell.household.glow')).toEqual({ ok: false, reason: 'locked' });
    unlocked.add('unlock.spell.glow');
    expect(magic.release('spell.household.glow')).toBe(true);
    expect(stats.get('mana')).toBe(85);
    expect(effects.has('effect.glow')).toBe(true);
    expect(magic.release('spell.household.glow')).toBe(false); // перезарядка
    expect(stats.get('mana')).toBe(85);
    magic.tick(30);
    stats.set('mana', 10);
    expect(magic.canCast('spell.household.glow')).toEqual({ ok: false, reason: 'mana' });
  });
  it('запланированные заклинания и заклинания без обработчиков не применяются', () => {
    const { unlocked, magic } = setup();
    unlocked.add('unlock.spell.verdant_breath');
    expect(magic.canCast('spell.nature.verdant_breath')).toEqual({ ok: false, reason: 'planned' });
  });
});

describe('Окружение и задания', () => {
  it('поверхность определяет звук шага и частицы; звуки не чаще интервала', () => {
    const env = new EnvironmentalReactionSystem(readJson('data/surfaces.json'), () => 0);
    expect(env.footstep('dirt', 0, 0, 0)).toMatchObject({ sound: 'sfx.footstep_dirt', particle: 'fx.dust' });
    expect(env.footstep('dirt', 0, 0, 50).sound).toBeUndefined();
    expect(env.footstep('unknown', 0, 0, 1000).sound).toBe('sfx.footstep_grass');
    expect(env.footstep('wood', 0, 0, 2000).particle).toBeUndefined();
  });
  it('стартовое задание считается из флагов мира', () => {
    const q = readJson('data/quests.json').quests[0];
    const flags: Record<string, unknown> = { 'house.entered': true, 'debris.cleared': 2 };
    const v = evaluateQuest(q, (k) => flags[k]);
    expect(v.objectives[0].done).toBe(true);
    expect(v.objectives.find((o) => o.id === 'clear')!.count).toEqual([2, 3]);
    expect(v.done).toBe(false);
  });
});

// ---------- Совместимость с этапом 01 ----------

import { MemoryStorageAdapter, SaveSystem, SAVE_VERSION } from '../src/systems/SaveSystem';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { ROOT } from './helpers';

describe('Совместимость сохранений и документации', () => {
  it('сохранение этапа 01 (версия 1) загружается и получает значения этапа 02', async () => {
    const storage = new MemoryStorageAdapter();
    const v1 = {
      version: 1,
      slot: 'auto',
      savedAt: 1,
      playTimeMs: 5000,
      player: { name: 'Эрик', farmName: 'Склон', favoriteActivity: 'farming', hero: 'hero.male', outfit: 'default', mapId: 'map.farm', x: 264, y: 190, facing: 'down', gold: 500 },
      clock: { minute: 420 },
      calendar: { day: 2, season: 'spring', year: 1 },
      world: { flags: { 'intro.completed': true }, entities: { 'farm:weeds_001': { removed: true } }, seenScripts: ['cutscene.intro'], gallery: ['cutscene.intro'] },
      inventory: { size: 36, slots: [], selected: 0 },
      relationships: { relationships: [] },
      memory: { entries: [], nextId: 1 },
      reputation: { communities: {} },
    };
    await storage.set('save:auto', v1);
    const loaded = (await new SaveSystem(storage).load('auto'))!;
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(2);
    expect(loaded.version).toBe(SAVE_VERSION); // цепочка миграций 1 → 2 → 3
    expect(loaded.player.x).toBe(264);
    expect(loaded.world.entities['farm:weeds_001'].removed).toBe(true);
    expect((loaded.ext as any).stats.values.energy).toBe(100);
    expect((loaded.ext as any).building.placed).toEqual([]);
    expect((loaded.ext as any).quests.active).toEqual(['quest.settle_in', 'quest.first_field']);
  });

  it('docs/ASSET_MANIFEST.md соответствует assets.json', () => {
    const before = readFileSync(resolve(ROOT, 'docs/ASSET_MANIFEST.md'), 'utf8');
    execFileSync('node', [resolve(ROOT, 'tools/build-asset-manifest.mjs')]);
    const after = readFileSync(resolve(ROOT, 'docs/ASSET_MANIFEST.md'), 'utf8');
    expect(after).toBe(before);
  });
});
