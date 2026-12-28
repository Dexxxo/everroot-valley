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

function ctx(vars: Record<string, unknown>): ScriptContext & { given: Record<string, number> } {
  const given: Record<string, number> = {};
  return {
    world: new WorldState(),
    relationships: new RelationshipSystem(),
    memory: new MemorySystem(),
    reputation: new ReputationSystem(),
    vars,
    today: 1,
    given,
    // Как EventSystem: выдача предметов из сцены.
    extension: {
      condition: () => undefined,
      effect: async (e) => {
        const g = e.giveItem as { item: string; qty?: number } | undefined;
        if (!g) return false;
        given[g.item] = (given[g.item] ?? 0) + (g.qty ?? 1);
        return true;
      },
    },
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

  it('пролог: рыбак, путь «заново», фото и часы, книга, фонарь; дальше — вечер на ферме', async () => {
    const c = ctx(playerVars('fishing', 'f'));
    const { p, log } = fakePresenter((texts) => {
      const i = texts.findIndex((t) => t.startsWith('Мне нужно было начать всё заново'));
      return i >= 0 ? i : 0;
    });
    const result = await new ScriptRunner(library).run('cutscene.intro', p, c);
    expect(library.get('cutscene.intro')!.draft).toBeFalsy();
    expect(c.world.getFlag('path.main')).toBe('forest');
    expect(c.world.getFlag('intro.motivation')).toBe('fresh_start');
    expect(c.world.getFlag('farm.registered')).toBe(true);
    expect(c.world.getFlag('intro.completed')).toBe(true);
    expect(c.world.getFlag('prologue.eve')).toBe(true);
    expect(c.world.getFlag('sandra.saw_arrival')).toBe(true);
    expect(c.world.galleryEntries).toContain('cutscene.intro');
    expect(log).toContain('cg:cutscene.intro.cg.arrival.female');
    expect(log.some((l) => l.includes('Обидится'))).toBe(true);
    expect(log.some((l) => l.includes('Повторять шутку — портить шутку'))).toBe(true);
    expect(log.some((l) => l.includes('«Тихий Ручей». Звучит'))).toBe(true);
    // Голос героини: формы женского рода.
    expect(log.some((l) => l.includes('Проснулась?'))).toBe(true);
    expect(c.given).toEqual({ 'item.olden_lantern': 1 });
    // Все три вопроса вознице и все вещи в сумке — петли выбора заканчиваются.
    expect(['intro.asked.olden', 'intro.asked.valley', 'intro.asked.elma', 'item.photo.seen', 'item.watch.seen', 'item.letter.seen'].every((f) => c.world.getFlag(f))).toBe(true);
    // Старосте задают ровно два вопроса из пяти.
    expect(['elma', 'ink', 'empty', 'people', 'tomorrow'].filter((k) => c.world.getFlag(`intro.q.${k}`))).toHaveLength(2);
    expect(c.relationships.get('npc.village_head', 'player').stats.trust).toBeGreaterThan(0);
    expect(Object.keys(result.choices).length).toBeGreaterThan(10);
    // Голос Ольдена: без восклицаний.
    expect(log.filter((l) => l.startsWith('npc.village_head:')).some((l) => l.includes('!'))).toBe(false);
  });

  it('первый вечер: ключ, корзина Сандры (с припиской повару), ночь у очага и утро по пути', async () => {
    const c = ctx(playerVars('cooking', 'm'));
    c.world.setFlag('prologue.eve', true);
    c.world.setFlag('path.main', 'craft');
    const runner = new ScriptRunner(library);
    const run = async (id: string) => {
      const f = fakePresenter(() => 0);
      await runner.run(id, f.p, c);
      return f.log;
    };
    await run('dialogue.eve.key');
    expect(c.world.getFlag('prologue.key_found')).toBe(true);
    await run('dialogue.eve.knock');
    expect(c.world.getFlag('sandra.basket_arrived')).toBe(true);
    const basket = await run('dialogue.eve.basket');
    expect(basket.some((l) => l.includes('Слышала, ты готовишь'))).toBe(true);
    expect(c.given).toMatchObject({ 'item.food_sandra_pie': 1, 'item.food_goat_milk': 1, 'item.food_goat_cheese': 1, 'item.decor.candle': 3 });
    const night = await run('cutscene.first_night');
    expect(c.world.getFlag('hearth.lit_by_itself')).toBe(true);
    expect(night.some((l) => l.includes('камень с прожилкой'))).toBe(true);
    expect(night.some((l) => l.includes('Корзина. Она так и стоит'))).toBe(false);
  });

  it('пролог: шутка о рыбаке только у рыбака; путь «земля» записан в память Ольдена', async () => {
    const c = ctx(playerVars('cooking', 'm'));
    let paths: string[] = [];
    const { p, log } = fakePresenter((texts) => {
      if (texts.some((t) => t.startsWith('Я давно мечтал о своей земле'))) paths = texts;
      return 0;
    });
    await new ScriptRunner(library).run('cutscene.intro', p, c);
    expect(paths).toHaveLength(4);
    expect(c.world.getFlag('path.main')).toBe('earth');
    expect(c.world.getFlag('intro.motivation')).toBe('dream');
    expect(log.some((l) => l.includes('Обидится'))).toBe(false);
    expect(log.some((l) => l.includes('Я шучу, когда уважаю'))).toBe(true);
    const mem = c.memory.recall('npc.village_head', 1);
    expect(mem[0].summary).toBe('Алина приехал ради своей земли. Сказал — вскопает сам.');
  });

  it('пролог: Ольден замечает «Эльму» в названии и пустое название', async () => {
    for (const [flag, phrase] of [['farm.name_elma', 'Записал.'], ['farm.name_default', 'Без названия. Западный участок']] as const) {
      const c = ctx(playerVars('farming', 'f'));
      c.world.setFlag(flag, true);
      const { p, log } = fakePresenter(() => 0);
      await new ScriptRunner(library).run('cutscene.intro', p, c);
      expect(log.some((l) => l.startsWith('npc.village_head:') && l.includes(phrase))).toBe(true);
    }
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
