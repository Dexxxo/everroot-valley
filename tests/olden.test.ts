/**
 * Этап 05.4: Ольден (npc.village_head) — полноценный житель на общих системах.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { PLAYER_ID } from '../src/systems/RelationshipSystem';
import { ROOT } from './helpers';

const O = 'npc.village_head';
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

function presenter(picks: string[] = []) {
  const said: string[] = [];
  const emotions: string[] = [];
  const offered: string[][] = [];
  const noop = () => undefined;
  const p = {
    begin: noop, end: noop, background: noop, illustration: noop, hide: noop, outfit: noop, music: noop,
    show(_c: string, _s: string, e: string) {
      emotions.push(`show:${e}`);
    },
    emotion(_c: string, e: string) {
      emotions.push(e);
    },
    async say(_w: string | null, text: string) {
      said.push(text);
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      offered.push(options.map((o) => o.text));
      const want = picks.shift();
      return (options.find((o) => want && o.text.startsWith(want)) ?? options[options.length - 1]).index;
    },
  };
  return Object.assign(p as unknown as ScriptPresenter, { said, emotions, offered });
}
async function talk(s: GameSession, picks: string[] = [], vars: Record<string, unknown> = {}) {
  const st = s.systems.npcs.state(O)!;
  const reaction = s.systems.social.pickReaction(O);
  s.extraVars = { npc: { talkedToday: false, node: st.node, activity: st.activity, reaction: reaction ? { text: reaction.text, emotion: reaction.emotion } : null, ...vars } };
  const p = presenter(picks);
  await new ScriptRunner(content.scripts).run('dialogue.village_head.talk', p, s.scriptContext());
  if (reaction) s.systems.social.markReaction(reaction.id);
  return p;
}
const isRain = (w: string) => ['rain', 'storm', 'snow'].includes(w);
function dayWhere(s: GameSession, ok: (w: string, wd: number) => boolean) {
  for (let i = 0; i < 80; i++) {
    if (ok(s.systems.weatherToday, s.calendar.weekday)) return;
    s.calendar.advanceDay();
  }
  throw new Error('нет дня');
}

describe('Ольден — один персонаж на всех системах', () => {
  it('тот же ID во вступлении, cast, ассетах, расписании и жителях; без дублей; шесть эмоций', () => {
    expect(content.npcs.filter((n) => n.id === O)).toHaveLength(1);
    expect(content.social.residents.filter((r) => r.id === O)).toHaveLength(1);
    expect(content.npcs.some((n) => /olden/i.test(n.id))).toBe(false);
    const cast = content.cast.find((c) => c.id === O)!;
    expect(Object.keys(cast.portraits.default).sort()).toEqual(['angry', 'happy', 'neutral', 'sad', 'surprised', 'thoughtful']);
    expect(JSON.stringify(content.scripts.get('cutscene.intro'))).toContain(O);
    expect(content.npcs.find((n) => n.id === O)!.sheets).toEqual(['npc.village_head.work_archive']);
  });

  it('распорядок: обход утром, записи, сад, приём, прогулка; в дождь — под крышей у Томаса; на ярмарке — у стойки', () => {
    const s = GameSession.newGame(content, profile);
    const sch = s.systems.npcs;
    dayWhere(s, (w) => !isRain(w));
    expect(sch.goalAt(O, 7 * 60 + 30)).toEqual({ node: 'morning', activity: 'walk' });
    expect(sch.goalAt(O, 10 * 60)).toEqual({ node: 'office', activity: 'archive' });
    expect(sch.goalAt(O, 13 * 60).node).toBe('garden');
    expect(sch.goalAt(O, 15 * 60).node).toBe('board');
    expect(sch.goalAt(O, 18 * 60).node).toBe('square');
    expect(sch.goalAt(O, 20 * 60).node).toBe('home');
    dayWhere(s, (w) => w === 'rain' || w === 'storm');
    expect(sch.goalAt(O, 10 * 60)).toEqual({ node: 'shop_corner', activity: 'archive' });
    expect(sch.goalAt(O, 7 * 60 + 30).node).toBe('home');
  });

  it('на ярмарке у стойки ярмарки, на следующий день — обычный распорядок с текущего часа', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('farm.harvested_any', true);
    while (!(s.calendar.season === 'spring' && s.calendar.day === 24)) await s.systems.endDay('sleep');
    expect(s.systems.npcs.goalAt(O, 10 * 60)).toEqual({ node: 'fest_post', activity: 'host' });
    await s.systems.endDay('sleep');
    expect(['office', 'shop_corner']).toContain(s.systems.npcs.goalAt(O, 10 * 60).node);
  });

  it('связи заводятся в новой игре и появляются в старом сохранении, не затирая существующих', () => {
    const s = GameSession.newGame(content, profile);
    expect(s.relationships.peek(O, 'npc.thomas')!.stats.respect).toBe(60);
    // Старое сохранение: связи уже заведены (seeded), Ольдена в них нет, Фарис—Селин изменены игрой.
    const data = JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 }));
    const soc = data.ext.social;
    delete soc.seededPairs;
    soc.seeded = true;
    data.relationships = data.relationships ?? data.ext.relationships;
    const back0 = GameSession.fromSave(content, data);
    back0.relationships.adjust('npc.faris', 'npc.selin', 'trust', -30);
    const d2 = JSON.parse(JSON.stringify({ ...back0.toSave('t'), version: 3, savedAt: 0 }));
    const s2 = d2.ext.social;
    delete s2.seededPairs;
    s2.seeded = true;
    // Удалим связи Ольдена, как будто их никогда не было.
    const strip = (o: unknown): unknown => JSON.parse(JSON.stringify(o).replace(/npc\.village_head/g, 'npc.__gone__'));
    d2.relationships = strip(d2.relationships);
    const back = GameSession.fromSave(content, d2);
    expect(back.relationships.peek(O, 'npc.thomas')!.stats.respect).toBe(60);
    expect(back.relationships.peek('npc.faris', 'npc.selin')!.stats.trust).toBe(back0.relationships.peek('npc.faris', 'npc.selin')!.stats.trust);
  });
});

describe('Диалоги по месту, времени, погоде и памяти', () => {
  it('первая встреча, затем реплика по занятию: работа над книгой', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('intro.completed', true);
    dayWhere(s, (w) => !isRain(w));
    s.systems.npcs.startDay(10 * 60);
    let p = await talk(s, ['До свидания.']);
    expect(p.said[0]).toContain('любой новый сад начинается с терпения');
    expect(s.relationships.stage(O, PLAYER_ID)).toBe('acquaintance');
    p = await talk(s, ['До свидания.'], { activity: 'archive' });
    expect(p.said[0]).toContain('Ещё строка');
    p = await talk(s, ['До свидания.'], { activity: 'walk', node: 'morning' });
    s.clock.deserialize({ ...s.clock.serialize(), minute: 7 * 60 + 20 });
    p = await talk(s, ['До свидания.'], { activity: 'walk', node: 'morning' });
    expect(p.said[0]).toContain('На рассвете город честнее');
  });

  it('дождь меняет реплику; портрет — по настроению', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('npc.village_head.met', true);
    dayWhere(s, (w) => w === 'rain');
    s.clock.deserialize({ ...s.clock.serialize(), minute: 13 * 60 });
    let p = await talk(s, ['До свидания.'], { activity: 'rest', node: 'shop_corner' });
    expect(p.said[0]).toContain('Хороший дождь');
    dayWhere(s, (w) => !isRain(w));
    s.systems.social.setMood(O, 'sad', 1);
    p = await talk(s, ['До свидания.'], { activity: 'rest', node: 'garden' });
    expect(p.emotions[0]).toBe('show:sad');
    expect(p.said[0]).toContain('неразговорчив');
  });

  it('обещание: задание «Улица после зимы» — осмотр, рассказ, память о сдержанном слове и постепенная перемена', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('npc.village_head.met', true);
    s.calendar.advanceDay();
    s.calendar.advanceDay();
    const trust0 = s.relationships.get(O, PLAYER_ID).stats.trust;
    await talk(s, ['Чем я могу помочь городу?', 'До свидания.']);
    expect(s.systems.social.remembers({ npc: O, type: 'player_promise' })).toBe(true);
    s.systems.updateQuests();
    expect(s.systems.quests.active).toContain('quest.olden.walk');
    // Сдать ещё нельзя: ничего не осмотрено.
    let p = await talk(s, ['До свидания.']);
    expect(p.offered[0].some((o) => o.startsWith('Я обош'))).toBe(false);
    for (const sc of ['dialogue.settlement.fountain', 'dialogue.settlement.sign', 'dialogue.settlement.bench'])
      await new ScriptRunner(content.scripts).run(sc, presenter(), s.scriptContext());
    p = await talk(s, ['Я обош', 'До свидания.']);
    expect(p.said.join(' ')).toContain('Вы сказали, что поможете, и помогли');
    expect(s.relationships.get(O, PLAYER_ID).stats.trust).toBeGreaterThanOrEqual(trust0 + 6);
    s.systems.updateQuests();
    expect(s.systems.quests.isCompleted('quest.olden.walk')).toBe(true);
    expect(s.reputation.get('evervud')).toBeGreaterThanOrEqual(3);
    // Назавтра он помнит — один раз.
    s.calendar.advanceDay();
    expect(s.systems.social.pickReaction(O)?.id).toBe('olden.r.promise_kept');
    p = await talk(s, ['До свидания.']);
    expect(p.said[0]).toContain('Вы тогда обещали и сделали');
    expect(s.systems.social.pickReaction(O)?.id).not.toBe('olden.r.promise_kept');
  });

  it('помнит помощь городу на ярмарке (суп и приз), но не приватные события', () => {
    const s = GameSession.newGame(content, profile);
    s.memory.remember({ owner: 'npc.thomas', type: 'player_help', summary: 'x', subjects: [PLAYER_ID], importance: 0.7, valence: 0.6, tags: ['festival'], day: s.calendar.totalDays });
    expect(s.systems.social.pickReaction(O)).toBeUndefined(); // чужая память ему не известна
    s.memory.remember({ owner: O, type: 'town_help', summary: 'x', subjects: [PLAYER_ID], importance: 0.6, valence: 0.6, tags: ['town', 'soup'], day: s.calendar.totalDays });
    expect(s.systems.social.pickReaction(O)?.id).toBe('olden.r.soup');
  });

  it('архивная тайна и следующие поручения подготовлены, но закрыты', () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('olden.walk.done', true);
    s.systems.updateQuests();
    expect(s.systems.quests.active).not.toContain('quest.olden.flowerbeds');
    expect(s.systems.quests.active).not.toContain('quest.olden.registry');
    expect(s.systems.social.state.secrets).not.toContain('olden.registry');
    expect(content.social.residents.find((r) => r.id === O)!.secrets![0].id).toBe('olden.registry');
  });

  it('подарки и ежедневный разговор — общие правила: чай любит, одно начисление в день', () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    expect(soc.giftTier(O, 'item.food_berry_tea')).toBe('love');
    expect(soc.giftTier(O, 'item.fertilizer_basic')).toBe('hate');
    soc.dailyTalk(O);
    soc.dailyTalk(O);
    expect(s.relationships.get(O, PLAYER_ID).stats.affection).toBe(1);
    soc.giveGift(O, 'item.food_berry_tea');
    expect(soc.canGift(O).ok).toBe(false);
  });
});
