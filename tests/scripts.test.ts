import { describe, expect, it } from 'vitest';
import { WorldState } from '../src/core/WorldState';
import {
  ScriptLibrary,
  ScriptRunner,
  interpolate,
  type ScriptContext,
  type ScriptPresenter,
} from '../src/systems/CutsceneSystem';
import { MemorySystem } from '../src/systems/MemorySystem';
import { RelationshipSystem } from '../src/systems/RelationshipSystem';
import { ReputationSystem } from '../src/systems/ReputationSystem';
import { readJson } from './helpers';

/** Презентер без графики: записывает вызовы и выбирает варианты по сценарию теста. */
function fakePresenter(pick: (texts: string[]) => number) {
  const log: string[] = [];
  const p: ScriptPresenter = {
    begin: () => {},
    end: () => {},
    background: (a) => void log.push(`bg:${a}`),
    illustration: (a) => void log.push(`cg:${a}`),
    show: (c, _s, e) => void log.push(`show:${c}:${e}`),
    hide: (c) => void log.push(`hide:${c}`),
    emotion: (c, e) => void log.push(`emo:${c}:${e}`),
    outfit: () => {},
    say: async (s, text) => void log.push(`${s ?? 'narrator'}: ${text}`),
    choice: async (_p, opts) => opts[pick(opts.map((o) => o.text))].index,
    music: () => {},
    sfx: () => {},
    wait: async () => {},
    fade: () => {},
  };
  return { p, log };
}

function ctx(vars: Record<string, unknown>): ScriptContext {
  return {
    world: new WorldState(),
    relationships: new RelationshipSystem(),
    memory: new MemorySystem(),
    reputation: new ReputationSystem(),
    vars,
    today: 1,
  };
}

const library = new ScriptLibrary();
library.add(readJson('data/cutscenes/intro.json').scripts);
library.add(readJson('data/dialogues/farm.json').scripts);

const playerVars = (activity: string, gender: 'm' | 'f') => ({
  player: { name: 'Алина', farmName: 'Тихий Ручей', favoriteActivity: activity, heroKey: gender === 'f' ? 'female' : 'male', gender },
});

describe('Движок сюжетных сцен', () => {
  it('подставляет переменные и грамматический род', () => {
    expect(interpolate('{player.name} {g:пришёл|пришла}', { player: { name: 'Алина', gender: 'f' } })).toBe('Алина пришла');
    expect(interpolate('{g:пришёл|пришла} {unknown}', { player: { gender: 'm' } })).toBe('пришёл {unknown}');
  });

  it('вступление: условный вариант для рыбака, последствия и ветка', async () => {
    const c = ctx(playerVars('fishing', 'f'));
    const { p, log } = fakePresenter((texts) => texts.findIndex((t) => t.includes('клёв')));
    const result = await new ScriptRunner(library).run('cutscene.intro', p, c);
    expect(c.world.getFlag('intro.motivation')).toBe('fishing');
    expect(c.world.getFlag('intro.completed')).toBe(true);
    expect(c.world.galleryEntries).toContain('cutscene.intro');
    expect(c.relationships.get('npc.village_head', 'player').stats.affection).toBe(3);
    expect(log.some((l) => l.includes('нашему рыбаку'))).toBe(true);
    expect(log).toContain('cg:cutscene.intro.cg.arrival.female');
    expect(log.some((l) => l.includes('«Тихий Ручей»'))).toBe(true);
    expect(Object.keys(result.choices)).toHaveLength(1);
  });

  it('вариант «рыбалка» скрыт для других занятий; память NPC записывается', async () => {
    const c = ctx(playerVars('cooking', 'm'));
    let offered: string[] = [];
    const { p, log } = fakePresenter((texts) => {
      offered = texts;
      return 0;
    });
    await new ScriptRunner(library).run('cutscene.intro', p, c);
    expect(offered.some((t) => t.includes('клёв'))).toBe(false);
    expect(offered[0]).toBe('Я давно мечтал о своей земле.');
    expect(log.some((l) => l.includes('нашему рыбаку'))).toBe(false);
    const mem = c.memory.recall('npc.village_head', 1);
    expect(mem[0].summary).toBe('Алина сказал, что давно мечтал о своей земле.');
  });

  it('диалог почтового ящика меняется после первого раза; сон вызывает действие', async () => {
    const c = ctx(playerVars('farming', 'm'));
    const runner = new ScriptRunner(library);
    const first = fakePresenter(() => 0);
    await runner.run('dialogue.mailbox.empty', first.p, c);
    const second = fakePresenter(() => 0);
    await runner.run('dialogue.mailbox.empty', second.p, c);
    expect(first.log.join()).toContain('паутина');
    expect(second.log.join()).toContain('Пока пусто');
    const actions: string[] = [];
    c.onAction = (a) => void actions.push(a);
    await runner.run('dialogue.bed.sleep', fakePresenter(() => 0).p, c);
    expect(actions).toEqual(['sleep']);
  });

  it('не допускает параллельного запуска и ловит неизвестные метки', async () => {
    const lib = new ScriptLibrary();
    expect(() => lib.add([{ id: 'x', mode: 'dialogue', steps: [{ op: 'goto', label: 'nowhere' }] }])).toThrow();
    const runner = new ScriptRunner(library);
    const slow: ScriptPresenter = { ...fakePresenter(() => 0).p, say: () => new Promise((r) => setTimeout(r, 20)) };
    const a = runner.run('dialogue.exit.sign', slow, ctx(playerVars('farming', 'm')));
    await expect(runner.run('dialogue.exit.sign', slow, ctx(playerVars('farming', 'm')))).rejects.toThrow(/выполняется/);
    await a;
  });
});
