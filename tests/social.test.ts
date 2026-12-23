import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { applyEffects, evaluateCondition, ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { RelationshipSystem, PLAYER_ID } from '../src/systems/RelationshipSystem';
import { migrate, SAVE_VERSION } from '../src/systems/SaveSystem';
import { ROOT } from './helpers';

const F = 'npc.faris';
const S = 'npc.selin';
const I = 'npc.irvin';
const T = 'npc.thomas';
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

/** Ведущий сценария для тестов: выбирает варианты по началу текста. */
function presenter(picks: string[]): ScriptPresenter & { said: string[]; offered: string[][] } {
  const said: string[] = [];
  const offered: string[][] = [];
  const noop = () => undefined;
  return {
    said,
    offered,
    begin: noop,
    end: noop,
    background: noop,
    illustration: noop,
    show: noop,
    hide: noop,
    emotion: noop,
    outfit: noop,
    music: noop,
    async say(_who: string | null, text: string) {
      said.push(text);
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      offered.push(options.map((o) => o.text));
      const want = picks.shift();
      const found = options.find((o) => want && o.text.startsWith(want)) ?? options[options.length - 1];
      return found.index;
    },
  } as never;
}

async function play(s: GameSession, script: string, picks: string[] = []) {
  const runner = new ScriptRunner(content.scripts);
  const p = presenter(picks);
  await runner.run(script, p, s.scriptContext());
  return p;
}

function at(s: GameSession, day: number) {
  while (s.calendar.totalDays < day) s.calendar.advanceDay();
}

describe('Статусы отношений', () => {
  it('ступень близости одна, метки совместимы; «dating» из старых сохранений = пара', () => {
    const r = new RelationshipSystem();
    r.setStatus('a', 'b', 'friend');
    r.setStatus('a', 'b', 'rival');
    r.setStatus('a', 'b', 'couple');
    expect(r.stage('a', 'b')).toBe('couple');
    expect(r.has('b', 'a', 'rival')).toBe(true);
    expect(r.has('a', 'b', 'friend')).toBe(false);
    r.setStatus('c', 'd', 'dating');
    expect(r.stage('c', 'd')).toBe('couple');
    expect(r.has('c', 'd', 'couple')).toBe(true);
  });

  it('очки симпатии сами по себе статус не меняют', async () => {
    const s = GameSession.newGame(content, profile);
    const rel = s.relationships;
    rel.adjust(T, S, 'affection', 100);
    rel.adjust(S, T, 'affection', 100);
    rel.adjust(T, S, 'trust', 100);
    for (let i = 0; i < 10; i++) await s.systems.endDay('sleep');
    expect(rel.stage(T, S)).toBe('acquaintance');
    rel.adjust(PLAYER_ID === 'player' ? T : T, PLAYER_ID, 'affection', 100);
    expect(rel.stage(T, PLAYER_ID)).toBe('stranger');
  });

  it('начальные связи: Фарис и Селин — супруги и семья', () => {
    const s = GameSession.newGame(content, profile);
    expect(s.relationships.stage(F, S)).toBe('married');
    expect(s.relationships.has(S, F, 'family')).toBe(true);
    expect(s.relationships.peek(F, S)?.stats.affection).toBe(60);
    expect(s.relationships.peek(S, F)?.stats.resentment).toBe(20);
  });
});

describe('Воля жителей', () => {
  it('решение детерминировано, зависит от отношений и влияния игрока, но не отменяется им полностью', () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    const a = soc.score(S, F, 'stay_together');
    expect(soc.score(S, F, 'stay_together')).toBe(a);
    s.relationships.adjust(S, F, 'resentment', 80);
    s.relationships.adjust(S, F, 'affection', -60);
    const angry = soc.score(S, F, 'stay_together');
    expect(angry).toBeLessThan(a);
    expect(soc.score(S, F, 'stay_together', 0.25)).toBeCloseTo(angry + 0.25);
    expect(soc.decide(S, F, 'stay_together', 0.25)).toBe(false); // обида и остывшие чувства сильнее уговоров
  });

  it('настроение влияет на решение и на реплики', () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    const base = soc.score(F, S, 'stay_together');
    soc.setMood(F, 'angry', 2);
    expect(soc.score(F, S, 'stay_together')).toBeLessThan(base);
    expect(soc.mood(F)).toBe('angry');
    s.calendar.advanceDay();
    s.calendar.advanceDay();
    expect(soc.mood(F)).toBe(soc.config.defaultMood);
  });
});

describe('Подарки и красноречие', () => {
  it('предпочтения из данных, лимиты в день и в неделю, известные вкусы', () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    at(s, 2);
    expect(soc.giftTier(F, 'item.quartz')).toBe('love');
    expect(soc.giftTier(S, 'item.turnip')).toBe('like'); // по тегу vegetable
    expect(soc.giftTier(S, 'item.stone')).toBe('dislike');
    const before = s.relationships.get(F, PLAYER_ID).stats.affection;
    const r = soc.giveGift(F, 'item.quartz');
    expect('tier' in r && r.tier).toBe('love');
    expect(s.relationships.get(F, PLAYER_ID).stats.affection).toBe(before + 8);
    expect(soc.giveGift(F, 'item.stone')).toEqual({ error: 'today' });
    s.calendar.advanceDay();
    expect('tier' in soc.giveGift(F, 'item.stone')).toBe(true);
    s.calendar.advanceDay();
    expect(soc.giveGift(F, 'item.stone')).toEqual({ error: 'week' });
    expect(soc.state.known[F]).toEqual({ 'item.quartz': 'love', 'item.stone': 'like' });
    expect(s.memory.recall(F, s.calendar.totalDays, { type: 'gift' })).toHaveLength(1);
  });

  it('день рождения: подарок сильнее и вне недельного лимита', () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    at(s, 22); // 22 весны — день рождения Селин
    expect(soc.isBirthday(S)).toBe(true);
    soc.state.gifts[S] = [21, 20];
    const r = soc.giveGift(S, 'item.decor.flower_vase');
    expect('birthday' in r && r.birthday).toBe(true);
    expect(s.relationships.get(S, PLAYER_ID).stats.affection).toBe(8 * content.social.gifts.birthdayMultiplier);
  });

  it('красноречие: опыт за уникальные действия один раз, разговор — раз в день, дневной предел', () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    expect(soc.eloquenceXp('fs.test', 15)).toBe(15);
    expect(soc.eloquenceXp('fs.test', 15)).toBe(0);
    expect(soc.dailyTalk(F)).toBe(4);
    expect(soc.dailyTalk(F)).toBe(0);
    let total = 0;
    for (let i = 0; i < 20; i++) total += soc.eloquenceXp(`k${i}`, 10);
    expect(total).toBe(content.social.eloquence.maxPerDay - 19); // предел дня
    s.calendar.advanceDay();
    expect(soc.dailyTalk(F)).toBe(4);
    expect(soc.eloquenceLevel()).toBe(0);
  });
});

describe('Сценарии: условия и эффекты социальной симуляции', () => {
  it('status, skill, mood, chapter, secret, decide, log — через расширение сценариев', async () => {
    const s = GameSession.newGame(content, profile);
    const ctx = s.scriptContext();
    await applyEffects(
      [
        { status: { a: F, b: I, set: 'rival' } },
        { mood: { npc: S, mood: 'joyful', days: 2 } },
        { chapter: 'fs.ch1' },
        { secret: 'faris.letter' },
        { decide: { npc: S, about: F, kind: 'stay_together', flag: 'test.decided' } },
        { log: { npc: [F], text: 'Тест' } },
      ],
      ctx,
    );
    expect(evaluateCondition({ status: { a: I, b: F, is: 'rival' } }, ctx)).toBe(true);
    expect(evaluateCondition({ mood: { npc: S, is: 'joyful' } }, ctx)).toBe(true);
    expect(evaluateCondition({ chapter: 'fs.ch1' }, ctx)).toBe(true);
    expect(evaluateCondition({ secret: 'faris.letter' }, ctx)).toBe(true);
    expect(evaluateCondition({ skill: { id: 'eloquence', level: 3 } }, ctx)).toBe(false);
    expect(typeof s.world.getFlag('test.decided')).toBe('boolean');
    expect(s.systems.social.logFor(F).at(-1)?.text).toBe('Тест');
  });
});

describe('История Фариса и Селин', () => {
  it('главы открываются постепенно: не раньше срока и по порядку', () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    expect(soc.pendingChapter('map.settlement', 600)).toBeNull();
    at(s, 3);
    // 0.7.1: глава ждёт, пока Селин действительно у мольберта
    expect(soc.pendingChapter('map.settlement', 600, () => false)).toBeNull();
    expect(soc.pendingChapter('map.settlement', 600, () => true)?.chapter.id).toBe('fs.ch1');
    expect(soc.pendingChapter('map.settlement', 1100)).toBeNull(); // вне окна времени
    expect(soc.pendingChapter('map.farm', 600)).toBeNull();
    soc.markChapter('fs.ch1');
    expect(soc.pendingChapter('map.settlement', 700)).toBeNull(); // глава 2 — позже
    at(s, 13);
    expect(soc.pendingChapter('map.settlement', 700)?.chapter.id).toBe('fs.ch2');
  });

  it('ветка компромисса: выставка, новый товар, поручение, письмо, репутация, отношения', async () => {
    const s = GameSession.newGame(content, profile);
    const sys = s.systems;
    sys.skills.addXp('eloquence', 800); // 3-й уровень
    at(s, 3);
    await play(s, 'dialogue.fs.ch1', ['[Красноречие 2]']);
    expect(s.world.getFlag('npc.faris.met')).toBe(true);
    expect(s.relationships.stage(F, PLAYER_ID)).toBe('acquaintance');
    at(s, 13);
    // Хорошие отношения в семье — оба склонны к компромиссу.
    s.relationships.adjust(F, S, 'resentment', -15);
    s.relationships.adjust(S, F, 'resentment', -20);
    const p = await play(s, 'dialogue.fs.ch2', ['[Красноречие 3]']);
    expect(p.offered[0].some((t) => t.startsWith('[Красноречие 3]'))).toBe(true);
    expect(s.world.getFlag('arc.fs.compromise')).toBe(true);
    expect(s.reputation.get('evervud')).toBe(3);
    expect(sys.social.mood(S)).toBe('joyful');
    expect(s.memory.recall(F, s.calendar.totalDays, { type: 'player_compromise' })).toHaveLength(1);
    // Поручение и приглашение — последствия решения.
    sys.updateQuests();
    expect(sys.quests.active).toContain('quest.fs.frames');
    at(s, 30);
    expect(sys.deliverMail().map((l) => l.id)).toContain('letter.fs.exhibition');
    // Лавка Фариса: кулон появляется только после выставки.
    const stock = () => sys.shops.stock('shop.jeweler', sys.hasUnlock).map((x) => x.item);
    expect(stock()).not.toContain('item.pendant_quartz');
    at(s, 33);
    expect(sys.social.pendingChapter('map.settlement', 700)?.chapter.id).toBe('fs.ch3a');
    await play(s, 'dialogue.fs.ch3a', ['Ирвин, вы здесь гость']);
    expect(stock()).toContain('item.pendant_quartz');
    expect(s.relationships.has(F, I, 'rival')).toBe(true);
    expect(sys.social.chapterSummary(content.social.arcs[0].chapters[2])).toContain('соперника');
  });

  it('ветка отъезда: Селин уезжает на лето, расписания и мастерская меняются', async () => {
    const s = GameSession.newGame(content, profile);
    const sys = s.systems;
    at(s, 13);
    sys.social.markChapter('fs.ch1');
    s.relationships.adjust(S, F, 'resentment', 40);
    await play(s, 'dialogue.fs.ch2', ['Селин, такой шанс']);
    expect(s.world.getFlag('arc.fs.selin_goes')).toBe(true);
    expect(s.world.getFlag('arc.fs.selin_away')).toBe(true);
    expect(s.relationships.peek(F, PLAYER_ID)!.stats.resentment).toBe(4);
    at(s, 30); // лето
    expect(sys.npcs.goalAt(S, 600).node).toBe('away');
    expect(sys.npcs.goalAt(F, 900).node).toBe('home'); // мастерская закрыта после обеда
    at(s, 57); // осень: вернулась (в дождь пишет в студии, этап 04.3)
    expect(sys.npcs.goalAt(S, 600).node).toBe(['rain', 'storm', 'snow'].includes(sys.weatherToday) ? 'studio_easel' : 'easel');
  });

  it('решение осенью принимают сами персонажи; итог меняет статусы и эпилог', async () => {
    const s = GameSession.newGame(content, profile);
    const sys = s.systems;
    for (const id of ['fs.ch1', 'fs.ch2', 'fs.ch3c']) sys.social.markChapter(id);
    at(s, 63);
    // Глубокая обида — вместе не останутся.
    s.relationships.adjust(S, F, 'resentment', 80);
    s.relationships.adjust(F, S, 'resentment', 80);
    s.relationships.adjust(S, F, 'affection', -60);
    s.relationships.adjust(S, I, 'affection', 70);
    s.relationships.adjust(S, I, 'trust', 50);
    expect(sys.social.pendingChapter('map.settlement', 1000)?.chapter.id).toBe('fs.ch4');
    await play(s, 'dialogue.fs.ch4', ['Решайте сами']);
    expect(s.world.getFlag('arc.fs.outcome')).toBe('apart');
    expect(s.relationships.stage(F, S)).toBe('separated');
    expect(s.world.getFlag('arc.fs.selin_irvin')).toBe(true);
    expect(s.relationships.stage(S, I)).toBe('in_love');
    expect(s.relationships.has(F, I, 'enemy')).toBe(true);
    at(s, 87);
    expect(sys.social.pendingChapter('map.settlement', 600)?.chapter.id).toBe('fs.ch5b');
    await play(s, 'dialogue.fs.ch5b', ['Будьте счастливы']);
    expect(s.relationships.stage(S, I)).toBe('couple');
    expect(s.relationships.stage(F, S)).toBe('ex');
    expect(sys.npcs.goalAt(S, 600).node).toBe('away');
  });

  it('примирение: оба решают остаться — супруги, соперничество снято', async () => {
    const s = GameSession.newGame(content, profile);
    const sys = s.systems;
    for (const id of ['fs.ch1', 'fs.ch2', 'fs.ch3a']) sys.social.markChapter(id);
    s.relationships.setStatus(F, I, 'rival');
    at(s, 63);
    s.relationships.adjust(F, S, 'trust', 40);
    s.relationships.adjust(S, F, 'trust', 40);
    await play(s, 'dialogue.fs.ch4', ['Решайте сами']);
    expect(s.world.getFlag('arc.fs.outcome')).toBe('together');
    expect(s.relationships.stage(F, S)).toBe('married');
    expect(s.relationships.has(F, I, 'rival')).toBe(false);
    sys.updateQuests();
    expect(sys.quests.active).toContain('quest.fs.quartz');
  });
});

describe('Жизнь без игрока', () => {
  it('размолвка случается сама, если накопилась обида; статус не меняется; слух доступен', async () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    s.relationships.adjust(F, S, 'resentment', 40);
    let fired = false;
    for (let i = 0; i < 30 && !fired; i++) {
      const r = await s.systems.endDay('sleep');
      fired = r!.social.includes('auto.fs.quarrel');
    }
    expect(fired).toBe(true);
    expect(s.relationships.stage(F, S)).toBe('married');
    expect(soc.latestGossip()).toBeTruthy();
    expect(s.scriptContext().vars.social).toEqual({ gossip: soc.latestGossip() });
  });

  it('Томас и Фарис могут подружиться сами — только по взаимному решению, один раз', async () => {
    const s = GameSession.newGame(content, profile);
    s.relationships.adjust(T, F, 'affection', 40);
    s.relationships.adjust(F, T, 'affection', 40);
    s.relationships.adjust(T, F, 'trust', 40);
    s.relationships.adjust(F, T, 'trust', 40);
    for (let i = 0; i < 40 && !s.relationships.has(T, F, 'friend'); i++) await s.systems.endDay('sleep');
    expect(s.relationships.stage(T, F)).toBe('friend');
    // Этап 06.1: событие без героя скрыто в дневнике, пока герой о нём не услышит.
    const soc = s.systems.social;
    expect(soc.logFor(T).some((l) => l.text.includes('друзьями'))).toBe(false);
    expect(soc.logFor(T, true).some((l) => l.text.includes('друзьями'))).toBe(true);
    soc.hearGossip(soc.state.gossip.find((g) => g.eventId?.startsWith('auto.thomas_faris.friends'))!);
    expect(soc.logFor(T).some((l) => l.text.includes('друзьями'))).toBe(true);
  });

  it('ежедневный тик не повторяется за один день', async () => {
    const s = GameSession.newGame(content, profile);
    s.calendar.advanceDay();
    const soc = s.systems.social;
    await soc.dailyTick();
    const snap = JSON.stringify(s.relationships.serialize());
    expect(await soc.dailyTick()).toEqual([]);
    expect(JSON.stringify(s.relationships.serialize())).toBe(snap);
  });
});

describe('Сохранения', () => {
  it('последствия решений переживают перезапуск', async () => {
    const s = GameSession.newGame(content, profile);
    const sys = s.systems;
    at(s, 13);
    sys.social.markChapter('fs.ch1');
    await play(s, 'dialogue.fs.ch2', ['Фарис прав']);
    sys.social.giveGift(F, 'item.quartz');
    sys.social.setMood(S, 'sad', 5);
    const data = JSON.parse(JSON.stringify({ ...s.toSave('auto'), version: SAVE_VERSION, savedAt: 1 }));
    const t = GameSession.fromSave(content, migrate(data));
    expect(t.systems.social.serialize()).toEqual(sys.social.serialize());
    expect(t.relationships.serialize()).toEqual(s.relationships.serialize());
    expect(t.memory.serialize()).toEqual(s.memory.serialize());
    expect(t.world.getFlag('arc.fs.side')).toBe('faris');
    expect(t.systems.social.mood(S)).toBe('sad');
  });

  it('старое сохранение без социальной системы: связи жителей появляются, ферма не тронута', () => {
    const s = GameSession.newGame(content, profile);
    s.systems.farming.till('map.farm', 30, 25, { tillable: () => true, blocked: () => false });
    const v3 = JSON.parse(JSON.stringify({ ...s.toSave('auto'), version: 3, savedAt: 1 }));
    delete v3.ext.social;
    v3.relationships = { relationships: [{ from: T, to: 'player', stats: { trust: 9, respect: 0, affection: 0, resentment: 0 }, statuses: ['dating'] }] };
    const t = GameSession.fromSave(content, migrate(v3));
    expect(t.relationships.stage(F, S)).toBe('married');
    expect(t.relationships.peek(T, 'player')!.stats.trust).toBe(9);
    expect(t.relationships.stage(T, 'player')).toBe('couple');
    expect(t.systems.farming.cell('map.farm', 30, 25)?.tilled).toBe(true);
  });
});
