/**
 * 0.7.2 «Две стороны леса»: предложение Ольдена после 8-го дня и открытой тропы, осмотры в любом
 * порядке, сдача один раз и 45 монет, встреча на площади не раньше следующего дня.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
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
async function play(s: GameSession, script: string, picks: string[] = [], vars: Record<string, unknown> = {}) {
  const said: string[] = [];
  const opts: string[][] = [];
  const noop = () => undefined;
  const p = {
    begin: noop, end: noop, background: noop, illustration: noop, hide: noop, outfit: noop, music: noop, show: noop, emotion: noop,
    async say(_w: string | null, text: string) {
      said.push(text);
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      opts.push(options.map((o) => o.text));
      const want = picks.shift();
      const found = options.find((o) => want && o.text.startsWith(want));
      if (want && !found) throw new Error(`нет варианта «${want}»: ${options.map((o) => o.text).join(' | ')}`);
      return (found ?? options[options.length - 1]).index;
    },
  } as unknown as ScriptPresenter;
  const ctx = s.scriptContext();
  Object.assign(ctx.vars, vars);
  await new ScriptRunner(content.scripts).run(script, p, ctx);
  return { said, opts };
}
const ready = () => {
  const s = GameSession.newGame(content, profile);
  for (const f of ['npc.village_head.met', 'olden.walk.done', 'npc.thomas.met', 'npc.faris.met', 'npc.selin.met']) s.world.setFlag(f, true);
  s.world.setFlag('quest.done.quest.first_field', true);
  return s;
};
const toDay = async (s: GameSession, d: number) => {
  while (s.calendar.totalDays < d) await s.systems.endDay('sleep');
};

describe('Две стороны леса', () => {
  it('до 8-го дня и до открытия тропы предложения нет', async () => {
    const s = ready();
    await toDay(s, 7);
    const r = await play(s, 'dialogue.village_head.talk');
    expect(r.opts.flat().some((t) => t.startsWith('Как дела с описью леса'))).toBe(false);
    await toDay(s, 8);
    expect(s.systems.settlement!.routeOpen('route.south_forest')).toBe(true);
    const r2 = await play(s, 'dialogue.village_head.talk');
    expect(r2.opts.flat().some((t) => t.startsWith('Как дела с описью леса'))).toBe(true);
  });

  it('отказ нейтрален → принять → восток, запад → сдать один раз, 45 монет', async () => {
    const s = ready();
    await toDay(s, 8);
    await play(s, 'dialogue.village_head.talk', ['Как дела с описью леса', 'Сейчас у меня другие дела']);
    expect(s.world.getFlag('story.w2.survey.accepted')).toBeFalsy();
    await play(s, 'dialogue.village_head.talk', ['Как дела с описью леса', 'Осмотрю лес']);
    s.systems.updateQuests();
    expect(s.systems.activeQuests).toContain('quest.story.w2.forest_survey');
    await play(s, 'dialogue.w2.survey_east', ['Осмотрю позже']);
    expect(s.world.getFlag('story.w2.survey.east')).toBeFalsy();
    await play(s, 'dialogue.w2.survey_east', ['Отметить']);
    await play(s, 'dialogue.w2.survey_west', ['Отметить']);
    const back = GameSession.fromSave(content, JSON.parse(JSON.stringify({ version: 1, savedAt: 0, ...s.toSave('t') })));
    const gold = back.gold;
    await play(back, 'dialogue.village_head.talk', ['Я осмотрел', 'Сначала отметить безопасные']);
    back.systems.updateQuests();
    expect(back.world.getFlag('story.w2.survey.proposal')).toBe('paths');
    expect(back.gold).toBe(gold + 45);
    back.systems.updateQuests();
    expect(back.gold).toBe(gold + 45);
    await expect(play(back, 'dialogue.village_head.talk', ['Я осмотрел'])).rejects.toThrow(/нет варианта/);
    expect(back.world.getFlag('story.w2.survey.done_day')).toBe(back.calendar.totalDays);
  });

  it('спор на площади — не раньше следующего дня, если Ольден и Фарис на площади; Томас и Селин — ручные беседы', async () => {
    const s = ready();
    await toDay(s, 8);
    for (const f of ['story.w2.survey.accepted', 'story.w2.survey.west', 'story.w2.survey.east']) s.world.setFlag(f, true);
    await play(s, 'dialogue.village_head.talk', ['Я осмотрел', 'Сохранить красивые']);
    const ev = s.systems.events;
    const both = () => true;
    expect(ev.pendingScene('map.settlement', 18 * 60 + 10, both, 'sunny')?.script).not.toBe('dialogue.w2.square_debate');
    await s.systems.endDay('sleep');
    expect(ev.pendingScene('map.settlement', 18 * 60 + 10, (r) => r.npc === 'npc.faris', 'sunny')?.script).not.toBe('dialogue.w2.square_debate');
    const sc = ev.pendingScene('map.settlement', 18 * 60 + 10, both, 'sunny');
    expect(sc?.script).toBe('dialogue.w2.square_debate');
    // Томас у прилавка
    const t = await play(s, 'dialogue.thomas.talk', ['Я побывал', 'Я пока просто'], { 'npc.atCounter': true });
    expect(s.world.getFlag('story.w2.thomas.plan')).toBe('explore');
    expect(t.said.join(' ')).toMatch(/ящик/);
    // Селин — только после знакомства в главе 1
    const r = await play(s, 'dialogue.selin.talk');
    expect(r.opts.flat().some((x) => x.startsWith('Я побывал'))).toBe(false);
    s.systems.social.markChapter('fs.ch1');
    await play(s, 'dialogue.selin.talk', ['Я побывал', 'Камни и контраст']);
    expect(s.world.getFlag('story.w2.selin.impression')).toBe('contrast');
  });
});
