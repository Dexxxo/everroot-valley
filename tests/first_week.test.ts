/**
 * 0.7.1 «Дома снова зажигают свет»: учебный минимум 3/3/3, цель HUD из заданий, сюжет недели
 * по условиям и присутствию жителей, одна авторская сцена в день, задание Ольдена без дублей.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession, takeSupplyCrate } from '../src/core/Session';
import { ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { currentGoal } from '../src/systems/CurrentGoal';
import { evaluateQuest } from '../src/systems/QuestSystem';
import { PLAYER_ID } from '../src/systems/RelationshipSystem';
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

async function play(s: GameSession, script: string, picks: string[] = []) {
  const said: string[] = [];
  const noop = () => undefined;
  const p = {
    begin: noop, end: noop, background: noop, illustration: noop, hide: noop, outfit: noop, music: noop, show: noop, emotion: noop,
    async say(_w: string | null, text: string) {
      said.push(text);
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      const want = picks.shift();
      const found = options.find((o) => want && o.text.startsWith(want));
      if (want && !found) throw new Error(`нет варианта «${want}»: ${options.map((o) => o.text).join(' | ')}`);
      return (found ?? options[options.length - 1]).index;
    },
  } as unknown as ScriptPresenter;
  await new ScriptRunner(content.scripts).run(script, p, s.scriptContext());
  return said;
}

const goal = (s: GameSession, extra: Partial<Parameters<typeof currentGoal>[0]> = {}) => {
  const sys = s.systems;
  const active = content.quests.filter((q) => sys.activeQuests.includes(q.id));
  return currentGoal({
    flag: (k) => s.world.getFlag(k),
    active,
    openObjective: (q) => evaluateQuest(q as never, (k) => s.world.getFlag(k), sys.check).objectives.find((x) => !x.done),
    firstDay: s.calendar.totalDays === 1,
    minute: s.clock.displayMinute,
    unwateredCrops: 0,
    ripeCrops: 0,
    ...extra,
  });
};

describe('Первый день', () => {
  it('учебный минимум — 3 грядки, 3 посева, 3 полива', () => {
    const q = content.quests.find((x) => x.id === 'quest.first_field')!;
    expect(q.objectives.map((o) => (o as { progress?: { target: number } }).progress?.target)).toEqual([3, 3, 3]);
  });

  it('подсказка идёт по порядку: ящик → дом → грядки → полив → отдых и сон', () => {
    const s = GameSession.newGame(content, profile);
    expect(goal(s)).toMatch(/ящик/);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    expect(goal(s)).toMatch(/дом/);
    s.world.setFlag('house.entered', true);
    expect(goal(s)).toBe('Вскопать грядки (0/3)');
    s.world.setFlag('farm.tilled', 3);
    s.world.setFlag('farm.planted', 3);
    expect(goal(s)).toBe('Полить посевы (0/3)');
    s.world.setFlag('farm.watered', 3);
    s.systems.updateQuests();
    expect(goal(s, { unwateredCrops: 0 })).toMatch(/свободное время/);
    expect(goal(s, { minute: 18 * 60 })).toMatch(/ляг спать/);
    expect(goal(s, { firstDay: false, unwateredCrops: 3 })).toMatch(/полей посевы \(3/);
    expect(goal(s, { firstDay: false, ripeCrops: 2 })).toMatch(/собери/);
  });

  it('обустройство дома — мягкая подсказка «по желанию», когда срочного нет', () => {
    const s = GameSession.newGame(content, profile);
    takeSupplyCrate(s, content.index.newGame.supplyCrate!.items);
    s.world.setFlag('house.entered', true);
    for (const [k, v] of [['farm.tilled', 3], ['farm.planted', 3], ['farm.watered', 3], ['farm.harvested', 1], ['farm.harvested_any', true], ['economy.sold_any', true]] as const) s.world.setFlag(k, v);
    s.systems.updateQuests();
    s.systems.updateQuests();
    expect(goal(s, { firstDay: false })).toMatch(/^по желанию: /);
  });

  it('старое сохранение с 6/5/5 — задание засчитано, ничего не потеряно', () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('farm.tilled', 6);
    s.world.setFlag('farm.planted', 5);
    s.world.setFlag('farm.watered', 5);
    s.systems.updateQuests();
    expect(s.world.getFlag('quest.done.quest.first_field')).toBe(true);
  });
});

describe('Неделя: встречи по условиям и присутствию', () => {
  const setup = () => {
    const s = GameSession.newGame(content, profile);
    for (const f of ['npc.thomas.met', 'npc.faris.met', 'npc.selin.met', 'olden.walk.done', 'npc.thomas.saw_harvest', 'economy.sold_any']) s.world.setFlag(f, true);
    s.systems.social.markChapter('fs.ch1');
    return s;
  };
  const at = (s: GameSession, day: number) => {
    while (s.calendar.totalDays < day) s.calendar.advanceDay();
  };

  it('первая выручка: только когда Томас за прилавком', () => {
    const s = setup();
    const ev = s.systems.events;
    expect(ev.pendingScene('map.shop', 10 * 60, () => false, 'sunny')).toBeUndefined();
    const sc = ev.pendingScene('map.shop', 10 * 60, (r) => r.npc === 'npc.thomas' && r.nodes!.includes('counter'), 'sunny');
    expect(sc?.script).toBe('dialogue.w1.first_sale');
  });

  it('скамейка Селин — не раньше 4-го дня, не в дождь; одна авторская сцена в день', () => {
    const s = setup();
    const ev = s.systems.events;
    const all = () => true;
    expect(ev.pendingScene('map.settlement', 13 * 60 + 10, all, 'sunny')?.script).not.toBe('dialogue.w1.selin_bench');
    at(s, 4);
    expect(ev.pendingScene('map.settlement', 13 * 60 + 10, all, 'rain')?.script).not.toBe('dialogue.w1.selin_bench');
    const sc = ev.pendingScene('map.settlement', 13 * 60 + 10, all, 'sunny');
    expect(sc?.script).toBe('dialogue.w1.selin_bench');
    ev.markScene(sc!.id);
    ev.markStoryDay();
    // вечер на площади ждёт следующего дня
    expect(ev.pendingScene('map.settlement', 18 * 60 + 10, all, 'sunny')).toBeUndefined();
    s.calendar.advanceDay();
    expect(ev.pendingScene('map.settlement', 18 * 60 + 10, all, 'sunny')?.script).toBe('dialogue.w1.plaza_evening');
  });

  it('вечер на площади — только если там и Томас, и Фарис', () => {
    const s = setup();
    at(s, 5);
    const ev = s.systems.events;
    expect(ev.pendingScene('map.settlement', 18 * 60 + 10, (r) => r.npc === 'npc.thomas', 'sunny')?.script).not.toBe('dialogue.w1.plaza_evening');
  });
});

describe('Две одинаковые метки', () => {
  it('отказ → принять позже → A и B в любом порядке → сдать один раз', async () => {
    const s = GameSession.newGame(content, profile);
    for (const f of ['npc.village_head.met', 'olden.walk.done']) s.world.setFlag(f, true);
    while (s.calendar.totalDays < 5) s.calendar.advanceDay();
    await play(s, 'dialogue.village_head.talk', ['У вас была ко мне', 'Сейчас другие дела']);
    expect(s.world.getFlag('story.w1.registry.accepted')).toBeFalsy();
    // на двери без задания — прежний текст
    await play(s, 'dialogue.w1.door_b');
    expect(s.world.getFlag('story.w1.registry.house_b')).toBeFalsy();
    await play(s, 'dialogue.village_head.talk', ['У вас была ко мне', 'Посмотрю']);
    s.systems.updateQuests();
    expect(s.systems.activeQuests).toContain('quest.story.w1.registry');
    const b = await play(s, 'dialogue.w1.door_b');
    expect(b.join(' ')).toMatch(/12/);
    // повторный осмотр — обычная дверь, без повторной метки
    const b2 = await play(s, 'dialogue.w1.door_b');
    expect(b2.join(' ')).not.toMatch(/тоже выбито 12/);
    await play(s, 'dialogue.w1.door_a');
    // перезагрузка между осмотрами и сдачей
    const back = GameSession.fromSave(content, JSON.parse(JSON.stringify({ version: 1, savedAt: 0, ...s.toSave('t') })));
    const trust0 = back.relationships.get('npc.village_head', PLAYER_ID).stats.trust;
    await play(back, 'dialogue.village_head.talk', ['Я осмотрел', 'Не будем делать выводов']);
    expect(back.world.getFlag('story.w1.registry.done')).toBe(true);
    expect(back.relationships.get('npc.village_head', PLAYER_ID).stats.trust).toBe(trust0 + 2);
    back.systems.updateQuests();
    expect(back.world.getFlag('quest.done.quest.story.w1.registry')).toBe(true);
    // сдать второй раз нельзя: пункта больше нет
    await expect(play(back, 'dialogue.village_head.talk', ['Я осмотрел'])).rejects.toThrow(/нет варианта/);
    expect(back.world.getFlag('olden.stage.registry_open')).toBeFalsy();
  });
});
