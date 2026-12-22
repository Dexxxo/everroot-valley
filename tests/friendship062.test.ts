/**
 * Этап 06.2: индивидуальное развитие отношений, конфликт и восстановление доверия.
 * Приёмка по docs/NPC_RELATIONSHIPS_062.md, раздел 7, на настоящих системах игры.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ScriptRunner, applyEffects, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { PLAYER_ID } from '../src/systems/RelationshipSystem';
import { roundSym } from '../src/systems/FriendshipSystem';
import type { Effect } from '../src/data/types';
import { ROOT } from './helpers';

const T = 'npc.thomas';
const F = 'npc.faris';
const S = 'npc.selin';
const I = 'npc.irvin';
const O = 'npc.village_head';
const ALL = [T, F, S, I, O];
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
  const offered: string[][] = [];
  const noop = () => undefined;
  const p = {
    begin: noop, end: noop, background: noop, illustration: noop, hide: noop, outfit: noop, music: noop, show: noop, emotion: noop,
    async say(_w: string | null, text: string) {
      said.push(text);
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      offered.push(options.map((o) => o.text));
      const want = picks.shift();
      return (options.find((o) => want && o.text.startsWith(want)) ?? options[options.length - 1]).index;
    },
  };
  return Object.assign(p as unknown as ScriptPresenter, { said, offered });
}
async function play(s: GameSession, npc: string, script: string, picks: string[] = []) {
  s.extraVars = { npc: { id: npc, talkedToday: false } };
  const p = presenter(picks);
  await new ScriptRunner(content.scripts).run(script, p, s.scriptContext());
  s.extraVars = {};
  return p;
}
const TALK: Record<string, string> = { [T]: 'dialogue.thomas.talk', [F]: 'dialogue.faris.talk', [S]: 'dialogue.selin.talk', [I]: 'dialogue.irvin.talk', [O]: 'dialogue.village_head.talk' };

function newGame(): GameSession {
  const s = GameSession.newGame(content, profile);
  s.world.setFlag('intro.completed', true);
  for (const id of ALL) s.world.setFlag(`${id}.met`, true);
  s.systems.friendship.ensureMet();
  return s;
}
const reload = (s: GameSession) => GameSession.fromSave(content, JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 })));
const stats = (s: GameSession, npc: string) => ({ ...(s.relationships.peek(npc, PLAYER_ID)?.stats ?? { trust: 0, respect: 0, affection: 0, resentment: 0 }) });
const days = (s: GameSession, n: number) => {
  for (let i = 0; i < n; i++) s.calendar.advanceDay();
};
/** Поступок, о котором житель знает (участник сцены). */
function know(s: GameSession, npc: string, event: string, day = s.calendar.totalDays) {
  s.memory.record({ owner: npc, type: 'test_deed', summary: `Поступок ${event}`, subjects: [PLAYER_ID], importance: 0.6, valence: 0.5, tags: [], day, eventId: event, scope: 'private' });
}
function deed(s: GameSession, npc: string, type: string, event: string, opts: { legacy?: boolean; conflictId?: string } = {}) {
  know(s, npc, event);
  return s.systems.friendship.deed(npc, type, event, opts);
}

describe('06.2 Профили и шкалы', () => {
  it('пять профилей без дублей, Ольден из 05.4 на месте; четыре шкалы и направленность', () => {
    const fr = content.social.friendship!;
    expect(Object.keys(fr.profiles).sort()).toEqual([...ALL].sort());
    expect(content.social.residents.map((r) => r.id).sort()).toEqual([...ALL].sort());
    expect(content.social.residents.find((r) => r.id === O)!.reactions!.length).toBe(10);
    expect(content.quests.some((q) => q.id === 'quest.olden.walk')).toBe(true);
    const s = newGame();
    const fromPlayer = { ...(s.relationships.peek(PLAYER_ID, T)?.stats ?? {}) };
    deed(s, T, 'help_completed', 'ev.1');
    expect(s.relationships.peek(PLAYER_ID, T)?.stats ?? {}).toEqual(fromPlayer); // герой → Томас не меняется
    // Пределы существующей RelationshipSystem.
    for (let i = 0; i < 40; i++) deed(s, T, 'promise_kept', `ev.p${i}`);
    const st = stats(s, T);
    expect(st.trust).toBeLessThanOrEqual(100);
    expect(st.resentment).toBe(0);
  });

  it('один и тот же поступок по-разному меняет шкалы у разных жителей (roundSym, коэффициенты)', () => {
    const s = newGame();
    const fr = s.systems.friendship;
    expect(roundSym(-1.2)).toBe(-1);
    expect(roundSym(2.5)).toBe(3);
    expect(roundSym(-2.5)).toBe(-3);
    expect(fr.deltaFor(S, 'creative_exchange')).toEqual({ trust: 3, respect: 4, affection: 4 }); // ×1.35
    expect(fr.deltaFor(T, 'creative_exchange')).toEqual({ trust: 2, respect: 2, affection: 2 }); // ×0.8
    expect(fr.deltaFor(T, 'promise_kept')).toEqual({ trust: 7, respect: 4, affection: 3, resentment: -3 }); // ×1.3
    expect(fr.deltaFor(O, 'public_contribution')).toEqual({ trust: 3, respect: 5, affection: 3 }); // ×1.35
    expect(fr.deltaFor(F, 'disrespectful_choice')).toEqual({ trust: -4, respect: -7, affection: -3, resentment: 7 }); // ×1.3, симметрично
    const before = { s: stats(s, S), t: stats(s, T) };
    deed(s, S, 'creative_exchange', 'ev.c');
    deed(s, T, 'creative_exchange', 'ev.c');
    expect(stats(s, S).respect - before.s.respect).toBe(4);
    expect(stats(s, T).respect - before.t.respect).toBe(2);
  });
});

describe('06.2 Без двойных начислений', () => {
  it('повтор события, перезагрузка, одновременный поступок, разговоры и подарки', async () => {
    let s = newGame();
    const fr = () => s.systems.friendship;
    expect(deed(s, F, 'help_completed', 'ev.h')).toBe('applied');
    const after = stats(s, F);
    expect(fr().deed(F, 'help_completed', 'ev.h')).toBe('repeat');
    s = reload(s);
    expect(fr().deed(F, 'help_completed', 'ev.h')).toBe('repeat');
    expect(stats(s, F)).toEqual(after);
    // Два разных поступка одной категории в один день — одна отметка.
    deed(s, F, 'help_completed', 'ev.h2');
    expect(fr().milestones(F)).toEqual({ days: 1, categories: 1 });
    // Ежедневный разговор и подарки отметок не дают.
    const soc = s.systems.social;
    for (let i = 0; i < 10; i++) soc.dailyTalk(F);
    soc.giveGift(F, 'item.turnip');
    expect(fr().milestones(F)).toEqual({ days: 1, categories: 1 });
    // Эффект сценария с тем же событием дважды — одно начисление.
    const t0 = stats(s, T);
    know(s, T, 'ev.script');
    const eff = [{ deed: { npc: T, type: 'help_completed', event: 'ev.script' } }] as unknown as Effect[];
    await applyEffects(eff, s.scriptContext());
    await applyEffects(eff, s.scriptContext());
    expect(stats(s, T).trust - t0.trust).toBe(4);
  });

  it('житель не знает о поступке — ничего; узнал при встрече — один раз (суп → Ольден)', async () => {
    const s = newGame();
    const o0 = stats(s, O);
    // Сцена супа: Томас участник, Ольдену — вклад в ярмарку, когда он об этом узнает.
    await applyEffects(
      [
        { memory: { owner: T, type: 'player_help', summary: 'Суп', importance: 0.7, valence: 0.8, tags: ['help', 'soup'], event: 'festival.spring_harvest.soup', scope: 'shareable' } },
        { deed: { npc: T, type: 'help_completed', event: 'festival.spring_harvest.soup', legacy: true } },
        { deed: { npc: O, type: 'public_contribution', event: 'festival.spring_harvest.soup' } },
      ] as unknown as Effect[],
      s.scriptContext(),
    );
    expect(stats(s, O)).toEqual(o0);
    expect(s.systems.friendship.state.pending.some((p) => p.npc === O)).toBe(true);
    expect(s.systems.friendship.milestones(T)).toEqual({ days: 1, categories: 1 }); // legacy: только отметка
    s.systems.social.shareOnMeeting(T, O);
    s.systems.friendship.dailyTick();
    s.systems.friendship.dailyTick();
    expect(stats(s, O).respect - o0.respect).toBe(5);
    expect(s.systems.friendship.state.pending).toHaveLength(0);
  });

  it('авторские эффекты Ольдена за обещание не удваиваются: засчитана только отметка', async () => {
    const s = newGame();
    const script = content.scripts.get('dialogue.village_head.talk');
    const opt = JSON.stringify(script).includes('"deed"') ? (script.steps as { op: string; options?: { goto?: string; effects?: Effect[] }[] }[]).flatMap((x) => x.options ?? []).find((o) => o.goto === 'o_walk_done') : undefined;
    expect(opt?.effects?.some((e) => 'deed' in e)).toBe(true);
    const o0 = stats(s, O);
    await applyEffects(opt!.effects!.filter((e) => !('action' in e)), s.scriptContext());
    const d = stats(s, O);
    expect(d.trust - o0.trust).toBe(6); // только авторские +6
    expect(d.respect - o0.respect).toBe(4);
    expect(s.systems.friendship.milestones(O)).toEqual({ days: 1, categories: 1 });
    await applyEffects(opt!.effects!.filter((e) => !('action' in e) && !('relationship' in e)), s.scriptContext());
    expect(s.systems.friendship.milestones(O)).toEqual({ days: 1, categories: 1 });
  });
});

describe('06.2 Готовность к дружбе', () => {
  it('только разговоры или только подарки — не готовы и через 112 дней; день знакомства не сбрасывается', () => {
    for (const mode of ['talk', 'gift'] as const) {
      const s = newGame();
      const met = s.systems.friendship.state.metDay[T];
      for (let d = 0; d < 112; d++) {
        if (mode === 'talk') s.systems.social.dailyTalk(T);
        else s.systems.social.giveGift(T, 'item.food_berry_tea');
        s.calendar.advanceDay();
      }
      const r = s.systems.friendship.readiness(T, 'friend');
      expect(r.ready, mode).toBe(false);
      expect(r.missing).toEqual(expect.arrayContaining(['meaningful_days', 'categories']));
      expect(s.systems.friendship.state.metDay[T]).toBe(met);
    }
  });

  it('смешанные действия: готовность за недели, не за вечер; ни цифра, ни бонус не заставляют согласиться', async () => {
    const s = newGame();
    const fr = s.systems.friendship;
    let ready = -1;
    for (let d = 1; d <= 60 && ready < 0; d++) {
      if (d % 2 === 0) s.systems.social.dailyTalk(T);
      if (d % 7 === 0) s.systems.social.giveGift(T, 'item.turnip');
      if (d % 4 === 0) deed(s, T, d % 8 === 0 ? 'promise_kept' : 'help_completed', `ev.t${d}`);
      if (fr.readiness(T, 'friend').ready) ready = d;
      s.calendar.advanceDay();
    }
    expect(ready).toBeGreaterThanOrEqual(9);
    expect(ready).toBeLessThan(60);
    expect(s.relationships.stage(T, PLAYER_ID)).not.toBe('friend'); // готовность не меняет статус
    // Предложение: решение жителя; итог дня сохраняется и не перерешается после загрузки.
    const first = fr.offer(T, 'friend');
    expect(fr.offer(T, 'friend')).toBe(first);
    expect(reload(s).systems.friendship.offer(T, 'friend')).toBe(first);
  });

  it('отказ жителя — без санкций и с паузой 7 дней; согласие — статус только через сцену', async () => {
    const s = newGame();
    const fr = s.systems.friendship;
    s.relationships.adjust(F, PLAYER_ID, 'trust', 30);
    s.relationships.adjust(F, PLAYER_ID, 'respect', 30);
    s.relationships.adjust(F, PLAYER_ID, 'affection', 30);
    deed(s, F, 'help_completed', 'a');
    days(s, 1);
    deed(s, F, 'creative_exchange', 'b');
    days(s, 12);
    expect(fr.readiness(F, 'friend').ready).toBe(true);
    // Принудительный отказ (характер/настроение): никаких штрафов, повтор — через неделю.
    const decide = s.systems.social.decide.bind(s.systems.social);
    s.systems.social.decide = () => false;
    const st0 = stats(s, F);
    let p = await play(s, F, TALK[F], ['Кажется, мы с вами подружились']);
    expect(p.offered[0]).toContain('Кажется, мы с вами подружились?');
    expect(s.relationships.stage(F, PLAYER_ID)).not.toBe('friend');
    expect(stats(s, F)).toEqual(st0);
    days(s, 1);
    expect(fr.readiness(F, 'friend').missing).toContain('cooldown');
    p = await play(s, F, TALK[F], ['До']);
    expect(p.offered[0]).not.toContain('Кажется, мы с вами подружились?');
    days(s, 6);
    s.systems.social.decide = decide;
    s.systems.social.decide = () => true;
    p = await play(s, F, TALK[F], ['Кажется, мы с вами подружились']);
    expect(s.relationships.stage(F, PLAYER_ID)).toBe('friend');
    s.systems.social.decide = decide;
  });

  it('существующих друзей не разжаловать; романтических и семейных переходов нет', async () => {
    let s = newGame();
    s.relationships.setStatus(S, PLAYER_ID, 'friend');
    s.relationships.adjust(S, PLAYER_ID, 'affection', -60);
    s.relationships.adjust(S, PLAYER_ID, 'resentment', 50);
    for (let i = 0; i < 5; i++) await s.systems.endDay('sleep');
    s = reload(s);
    expect(s.relationships.has(S, PLAYER_ID, 'friend')).toBe(true);
    s.relationships.adjust(O, PLAYER_ID, 'affection', 100);
    s.relationships.adjust(O, PLAYER_ID, 'trust', 100);
    for (let i = 0; i < 5; i++) await s.systems.endDay('sleep');
    expect(['couple', 'engaged', 'married', 'friend', 'close_friend']).not.toContain(s.relationships.stage(O, PLAYER_ID));
  });

  it('у каждого из пяти жителей своя дружба по общей схеме (опция видна только при готовности)', async () => {
    for (const npc of ALL) {
      const s = newGame();
      let p = await play(s, npc, TALK[npc], ['До']);
      expect(p.offered.flat()).not.toContain('Кажется, мы с вами подружились?');
      for (const k of ['trust', 'respect', 'affection'] as const) s.relationships.adjust(npc, PLAYER_ID, k, 50);
      deed(s, npc, 'help_completed', `${npc}.a`);
      days(s, 1);
      deed(s, npc, 'public_contribution', `${npc}.b`);
      days(s, 14);
      s.systems.social.decide = () => true;
      p = await play(s, npc, TALK[npc], ['Кажется, мы с вами подружились']);
      expect(s.relationships.stage(npc, PLAYER_ID), npc).toBe('friend');
    }
  });
});

describe('06.2 Конфликт и восстановление', () => {
  it('конкретная причина, два дела сразу, извинение не решает, исправление — только своего дела', async () => {
    let s = newGame();
    let fr = s.systems.friendship;
    deed(s, T, 'promise_broken', 'promise.1');
    days(s, 1);
    deed(s, T, 'disrespectful_choice', 'rude.1');
    expect(fr.openConflicts(T).map((c) => c.knownEventId)).toEqual(['promise.1', 'rude.1']);
    expect(fr.openConflicts(T)[0]).toMatchObject({ stage: 'open', severity: 'moderate', participants: [T, PLAYER_ID] });
    // Раньше двух дней разговор не предлагается.
    let p = await play(s, T, TALK[T], ['До']);
    expect(p.said.join(' ')).toContain('Дайте закончить работу'); // напряжение заметно в приветствии
    expect(p.offered.flat()).not.toContain('Я хотел поговорить о том, что тогда случилось.');
    days(s, 1);
    // Житель не принял: штрафов нет, повтор — через 7 дней.
    s.systems.social.decide = () => false;
    const st0 = stats(s, T);
    p = await play(s, T, TALK[T], ['Я хотел поговорить']);
    expect(p.said).toContain('Давайте оставим разговор на потом.');
    expect(stats(s, T)).toEqual(st0);
    days(s, 3);
    expect(fr.canRequest(T)).toBeUndefined();
    days(s, 4);
    // Принял: +1 доверия, −2 обиды один раз; дело остаётся открытым.
    s.systems.social.decide = () => true;
    const st1 = stats(s, T);
    p = await play(s, T, TALK[T], ['Я хотел поговорить']);
    const st2 = stats(s, T);
    expect(st2.trust - st1.trust).toBe(1);
    expect(st1.resentment - st2.resentment).toBe(Math.min(2, st1.resentment));
    expect(fr.openConflicts(T)).toHaveLength(2);
    expect(fr.openConflicts(T)[0].stage).toBe('acknowledged');
    // Подарок дело не закрывает.
    s.systems.social.giveGift(T, 'item.food_berry_tea');
    expect(fr.openConflicts(T)).toHaveLength(2);
    // Исправление закрывает только своё дело и один раз.
    s = reload(s);
    fr = s.systems.friendship;
    const id = fr.openConflicts(T)[1].id;
    const before = stats(s, T);
    expect(deed(s, T, 'repair_completed', 'repair.rude', { conflictId: id })).toBe('applied');
    expect(fr.openConflicts(T).map((c) => c.knownEventId)).toEqual(['promise.1']);
    expect(stats(s, T).trust - before.trust).toBe(3);
    expect(deed(s, T, 'repair_completed', 'repair.rude2', { conflictId: id })).toBe('no-conflict');
    expect(fr.milestones(T).categories).toBe(0); // восстановление не даёт отметок дружбы
  });

  it('серьёзный конфликт блокирует готовность и затухание; умеренная обида затухает мягко', () => {
    const s = newGame();
    const fr = s.systems.friendship;
    deed(s, O, 'false_accusation_confirmed', 'acc.1');
    const r0 = stats(s, O).resentment;
    for (let i = 0; i < 10; i++) {
      s.calendar.advanceDay();
      fr.dailyTick();
    }
    expect(stats(s, O).resentment).toBe(r0);
    expect(fr.readiness(O, 'friend').missing).toContain('serious_conflict');
    // Умеренная обида у Селин: −1 после 3 спокойных дней, затем раз в 3 дня; доверие не растёт.
    s.relationships.adjust(S, PLAYER_ID, 'resentment', 5);
    fr.dailyTick();
    const t0 = stats(s, S);
    const seq: number[] = [];
    for (let i = 0; i < 9; i++) {
      s.calendar.advanceDay();
      fr.dailyTick();
      fr.dailyTick(); // повтор в тот же день — ничего
      seq.push(stats(s, S).resentment);
    }
    expect(seq).toEqual([5, 5, 4, 4, 4, 3, 3, 3, 2]);
    expect(stats(s, S).trust).toBe(t0.trust);
    expect(stats(s, S).respect).toBe(t0.respect);
  });
});

describe('06.2 Знания и дневник', () => {
  it('житель не получает очков за приватную сцену, о которой не знает', () => {
    const s = newGame();
    const i0 = stats(s, I);
    know(s, S, 'fs.private');
    expect(s.systems.friendship.deed(I, 'creative_exchange', 'fs.private')).toBe('pending');
    s.systems.social.shareOnMeeting(S, I); // приватное не пересказывается
    s.systems.friendship.dailyTick();
    expect(stats(s, I)).toEqual(i0);
  });

  it('неуслышанная смена статуса между жителями не видна в дневнике', async () => {
    const s = newGame();
    const soc = s.systems.social as unknown as { activeEvent: string | null; effect: (e: Record<string, unknown>, c: unknown) => boolean; knownStatusesOf: (a: string, b: string) => string[]; hearGossip: (g: unknown) => void; state: { gossip: unknown[] } };
    soc.activeEvent = 'auto.x@1';
    soc.effect({ status: { a: T, b: F, set: 'friend' } }, s.scriptContext());
    soc.activeEvent = null;
    expect(s.relationships.has(T, F, 'friend')).toBe(true);
    expect(soc.knownStatusesOf(T, F)).not.toContain('friend');
    soc.hearGossip({ day: 1, text: 'x', eventId: 'auto.x@1' });
    expect(soc.knownStatusesOf(T, F)).toContain('friend');
  });
});

describe('06.2 Сохранения и совместимость', () => {
  it('старый сейв без полей 06.2: знакомство из памяти, прежние поступки засчитаны отметкой, друзья на месте', () => {
    const s = newGame();
    s.memory.remember({ owner: O, type: 'met_player', summary: 'Знакомство', subjects: [PLAYER_ID], importance: 0.5, valence: 0.3, tags: [], day: 1 });
    s.memory.remember({ owner: O, type: 'promise_kept', summary: 'Сдержал слово', subjects: [PLAYER_ID], importance: 0.8, valence: 0.8, tags: ['promise'], day: 3 });
    s.memory.remember({ owner: F, type: 'player_help', summary: 'Рамы', subjects: [PLAYER_ID], importance: 0.6, valence: 0.7, tags: ['deed', 'frames'], day: 4 });
    s.relationships.setStatus(S, PLAYER_ID, 'friend');
    s.world.setFlag('farm.harvested_any', true);
    const data = JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 }));
    delete data.ext.friendship;
    for (const e of data.memory.entries) delete e.eventId;
    const b = GameSession.fromSave(content, data);
    const fr = b.systems.friendship;
    expect(fr.state.metDay[O]).toBe(1);
    expect(fr.milestones(O)).toEqual({ days: 1, categories: 1 });
    expect(fr.milestones(F)).toEqual({ days: 1, categories: 1 });
    expect(stats(b, O)).toEqual(stats(s, O)); // шкалы не тронуты
    expect(b.relationships.has(S, PLAYER_ID, 'friend')).toBe(true);
    expect(b.world.getFlag('farm.harvested_any')).toBe(true);
    // Повторная загрузка ничего не добавляет.
    const c = reload(b);
    expect(c.systems.friendship.milestones(O)).toEqual({ days: 1, categories: 1 });
  });

  it('сейв 06.2 сохраняет дела, предложения, отметки и день знакомства', () => {
    const s = newGame();
    deed(s, F, 'promise_broken', 'p.1');
    deed(s, F, 'help_completed', 'h.1');
    s.systems.social.decide = () => false;
    days(s, 20);
    const st = s.systems.friendship.state;
    const b = reload(s);
    expect(b.systems.friendship.state.conflicts).toEqual(st.conflicts);
    expect(b.systems.friendship.state.credits).toEqual(st.credits);
    expect(b.systems.friendship.state.metDay).toEqual(st.metDay);
  });
});
