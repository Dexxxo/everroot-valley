/**
 * Этап 04.3: полноценные жители (Фарис и Селин) — дополнительные листы анимаций, занятия
 * по расписанию, прерывание работы разговором, эмоции портретов, память и реакции,
 * постепенная дружба и конфликты, сохранения.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Container, Texture } from 'pixi.js';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { mergeLayouts } from '../src/systems/AnimationSystem';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { resolveEmotion, ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { NavigationSystem } from '../src/systems/NavigationSystem';
import { PLAYER_ID } from '../src/systems/RelationshipSystem';
import { NpcController, npcLayout, SETTLE_SECONDS } from '../src/world/NpcController';
import type { FrameLayout } from '../src/data/types';
import { readJson, ROOT } from './helpers';

const F = 'npc.faris';
const S = 'npc.selin';
const STEP = 1 / 60;
let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.female', favoriteActivity: 'farming' } as never;
const manifest = readJson('data/assets.json');

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});

/** Заглушка менеджера ассетов: раскладки из манифеста, пустые текстуры. */
const assets = {
  layoutFor(id: string): FrameLayout | undefined {
    const a = manifest.assets.find((x: { id: string }) => x.id === id);
    return manifest.layouts.find((l: FrameLayout) => l.id === a?.layout);
  },
  frameAt: () => Texture.EMPTY,
} as never;

function presenter(picks: string[] = []) {
  const said: { who: string | null; text: string }[] = [];
  const emotions: string[] = [];
  const offered: string[][] = [];
  const noop = () => undefined;
  const p = {
    begin: noop,
    end: noop,
    background: noop,
    illustration: noop,
    hide: noop,
    outfit: noop,
    music: noop,
    show(_c: string, _s: string, e: string) {
      emotions.push(`show:${e}`);
    },
    emotion(_c: string, e: string) {
      emotions.push(e);
    },
    async say(who: string | null, text: string) {
      said.push({ who, text });
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      offered.push(options.map((o) => o.text));
      const want = picks.shift();
      return (options.find((o) => want && o.text.startsWith(want)) ?? options[options.length - 1]).index;
    },
  };
  return Object.assign(p as unknown as ScriptPresenter, { said, emotions, offered });
}

async function play(s: GameSession, script: string, picks: string[] = []) {
  const p = presenter(picks);
  await new ScriptRunner(content.scripts).run(script, p, s.scriptContext());
  return p;
}

/** День с нужной погодой и днём недели. */
function dayWhere(s: GameSession, ok: (weather: string, weekday: number) => boolean): void {
  for (let i = 0; i < 60; i++) {
    if (ok(s.systems.weatherToday, s.calendar.weekday)) return;
    s.calendar.advanceDay();
  }
  throw new Error('нет подходящего дня');
}
const isRain = (w: string) => ['rain', 'storm', 'snow'].includes(w);

describe('Дополнительные листы анимаций', () => {
  it('рабочий цикл подключается из своего листа, базовые клипы не перекрываются', () => {
    const def = content.npcs.find((n: { id: string }) => n.id === F)!;
    const layout = npcLayout(assets, def as never)!;
    expect(layout.animations.walk.sheet).toBeUndefined();
    expect(layout.animations.work.sheet).toBe('npc.faris.work_jewelry');
    expect(layout.animations.work.frames).toHaveLength(6);
    expect(layout.animations.work.loop).toBe(true);
    const merged = mergeLayouts(layout, [{ asset: 'x', layout: { ...layout, animations: { walk: { rows: { all: 0 }, frames: [0], loop: true } } } }]);
    expect(merged.animations.walk.sheet).toBeUndefined();
  });

  it('у обоих жителей есть шесть эмоций портрета и рабочий лист', () => {
    for (const npc of ['faris', 'selin']) {
      for (const e of ['neutral', 'happy', 'sad', 'angry', 'surprised', 'thoughtful']) expect(manifest.assets.some((a: { id: string }) => a.id === `npc.${npc}.portrait.default.${e}`)).toBe(true);
    }
    expect(manifest.assets.find((a: { id: string }) => a.id === 'npc.selin.work_painting')?.layout).toBe('humanoid_work_32x48');
  });
});

describe('Расписание: работа, отдых, общественные места', () => {
  it('Селин пишет на площади в ясный день и в студии в дождь; по средам и пятницам заходит в лавку', () => {
    const s = GameSession.newGame(content, profile);
    const sch = s.systems.npcs;
    dayWhere(s, (w, wd) => !isRain(w) && wd === 2);
    expect(sch.goalAt(S, 10 * 60)).toEqual({ node: 'easel', activity: 'paint' });
    expect(sch.goalAt(S, 13 * 60 + 10).node).toBe('bench');
    expect(sch.goalAt(S, 15 * 60 + 45)).toEqual({ node: 'seedshop_shelf', activity: 'browse' });
    expect(sch.goalAt(F, 13 * 60 + 10).node).toBe('bench'); // обед вместе
    dayWhere(s, (w) => isRain(w));
    expect(sch.goalAt(S, 10 * 60).node).toBe('studio_easel');
    expect(sch.goalAt(F, 13 * 60 + 10).node).toBe('workshop');
  });

  it('сюжет меняет распорядок: Селин перестала писать — стоит у пустого холста', () => {
    const s = GameSession.newGame(content, profile);
    dayWhere(s, (w, wd) => !isRain(w) && wd < 5);
    s.world.setFlag('arc.fs.selin_stays', true);
    const g = s.systems.npcs.goalAt(S, 15 * 60);
    expect(g.node).toBe('studio_easel');
    expect(s.systems.npcs.definition(S)!.activities![g.activity!]).toBeUndefined();
  });
});

describe('Поведение на месте: ходьба → работа → разговор → снова работа', () => {
  function world() {
    const s = GameSession.newGame(content, profile);
    dayWhere(s, (w, wd) => !isRain(w) && wd < 5);
    const sch = s.systems.npcs;
    const col = new CollisionSystem(16, 11, 16);
    const layer = new Container();
    const ctl = new NpcController(assets, sch, layer, content.character.movement);
    const nav = new NavigationSystem(col, () => ({ x: 0, y: 0, w: 8, h: 4 }) as never);
    let minute = 8 * 60;
    sch.startDay(minute);
    const run = (seconds: number) => {
      for (let i = 0; i < seconds / STEP; i++) {
        sch.update(STEP, minute);
        ctl.sync('map.arden_house', col);
        ctl.fixedUpdate(STEP, nav, 'map.arden_house', col);
      }
    };
    return { s, sch, ctl, run, setMinute: (m: number) => (minute = m) };
  }

  it('Фарис приходит к верстаку, берётся за работу из рабочего листа; разговор прерывает её, потом он возвращается', () => {
    const { sch, ctl, run } = world();
    run(8);
    const faris = ctl.actor(F)!;
    expect(sch.state(F)!.node).toBe('workshop');
    expect(ctl.mode(F)).toBe('work');
    expect(faris.anim.current).toBe('work');
    expect(faris.anim.sheet).toBe('npc.faris.work_jewelry');
    expect(faris.facing).toBe('left');
    // Цикл идёт: кадры меняются.
    const f0 = faris.anim.frame.column;
    run(0.5);
    expect(faris.anim.frame.column).not.toBe(f0);

    ctl.setTalking(F, true, { x: 100, y: 140 });
    run(0.3);
    expect(ctl.mode(F)).toBe('talk');
    expect(faris.anim.current).toBe('idle');
    expect(faris.anim.sheet).toBeUndefined();
    expect(faris.facing).toBe('down');
    run(2);
    expect(ctl.mode(F)).toBe('talk'); // пока разговор идёт, к работе не возвращается

    ctl.setTalking(F, false);
    run(SETTLE_SECONDS / 2);
    expect(ctl.mode(F)).toBe('settle');
    expect(faris.facing).toBe('left'); // сначала повернулся к верстаку
    run(SETTLE_SECONDS);
    expect(ctl.mode(F)).toBe('work');
    expect(faris.anim.current).toBe('work');
  });

  it('по расписанию бросает работу и идёт к двери, а за дверью исчезает с карты', () => {
    const { sch, ctl, run, setMinute } = world();
    run(8);
    expect(ctl.mode(F)).toBe('work');
    setMinute(13 * 60 + 1);
    run(0.2);
    expect(ctl.mode(F)).toBe('walk');
    expect(ctl.actor(F)!.anim.current).toBe('walk');
    run(10);
    expect(ctl.actor(F)).toBeUndefined();
    expect(sch.state(F)!.map).toBe('map.settlement');
  });

  it('жест при подарке не ломает возврат к работе', async () => {
    const { ctl, run } = world();
    run(8);
    ctl.setTalking(F, true, { x: 100, y: 140 });
    const g = ctl.gesture(F);
    run(1);
    expect(await g).toBe(true);
    ctl.setTalking(F, false);
    run(SETTLE_SECONDS * 2);
    expect(ctl.mode(F)).toBe('work');
  });
});

describe('Эмоции портретов', () => {
  it('emotion "mood" — по настроению, "{…}" — из переменных, неизвестное — neutral', () => {
    const s = GameSession.newGame(content, profile);
    const ctx = s.scriptContext();
    s.systems.social.setMood(F, 'angry', 1);
    expect(resolveEmotion('mood', F, s.scriptContext())).toBe('angry');
    s.systems.social.setMood(F, 'joyful', 1);
    expect(resolveEmotion('mood', F, s.scriptContext())).toBe('happy');
    expect(resolveEmotion('{npc.nothing}', F, ctx)).toBe('neutral');
    expect(resolveEmotion('surprised', F, ctx)).toBe('surprised');
  });

  it('разговор открывается портретом по настроению', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('npc.faris.met', true);
    s.systems.social.setMood(F, 'sad', 1);
    const p = await play(s, 'dialogue.faris.talk', ['До']);
    expect(p.emotions[0]).toBe('show:sad');
  });
});

describe('Память и реакции на поступки игрока', () => {
  it('житель вспоминает поступок в начале разговора — один раз, с нужной эмоцией', async () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    s.world.setFlag('npc.faris.met', true);
    expect(soc.pickReaction(F)).toBeUndefined();
    s.memory.remember({ owner: F, type: 'player_compromise', summary: 'x', subjects: [PLAYER_ID], importance: 0.8, valence: 0.8, day: s.calendar.totalDays });
    const r = soc.pickReaction(F)!;
    expect(r.id).toBe('faris.r.compromise');
    s.extraVars = { npc: { talkedToday: false, reaction: { text: r.text, emotion: r.emotion } } };
    const p = await play(s, 'dialogue.faris.talk', ['До']);
    expect(p.said[0].text).toContain('Выставка на площади');
    expect(p.emotions).toContain('happy');
    soc.markReaction(r.id);
    expect(soc.pickReaction(F)?.id).not.toBe('faris.r.compromise');
  });

  it('ссора в главе 2 запоминается: Фарис помнит, что игрок советовал Селин уехать', async () => {
    const s = GameSession.newGame(content, profile);
    const p = await play(s, 'dialogue.fs.ch2', ['Селин, такой шанс']);
    expect(p.said.length).toBeGreaterThan(0);
    expect(s.systems.social.remembers({ npc: F, type: 'player_sided', valence: 'negative' })).toBe(true);
    expect(s.systems.social.remembers({ npc: S, type: 'player_sided', valence: 'positive' })).toBe(true);
    expect(s.systems.social.pickReaction(F)?.id).toBe('faris.r.sided_selin');
    expect(s.systems.social.pickReaction(S)?.id).toBe('selin.r.sided_selin');
  });

  it('неприятный подарок: обида растёт, реплика повторяется не чаще раза в 10 дней, а со временем забывается', () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    soc.giveGift(F, 'item.fertilizer_basic');
    expect(s.relationships.peek(F, PLAYER_ID)!.stats.resentment).toBeGreaterThan(0);
    const r = soc.pickReaction(F)!;
    expect(r.id).toBe('faris.r.gift_hate');
    soc.markReaction(r.id);
    s.calendar.advanceDay();
    expect(soc.pickReaction(F)?.id).not.toBe('faris.r.gift_hate');
    for (let i = 0; i < 12; i++) s.calendar.advanceDay();
    expect(soc.remembers({ npc: F, type: 'gift', tag: 'hate', withinDays: 5 })).toBe(false);
  });
});

describe('Постепенная дружба, конфликты и репутация', () => {
  it('дружба растёт понемногу, статус меняется только событием с решением жителя', async () => {
    const s = GameSession.newGame(content, profile);
    const soc = s.systems.social;
    s.world.setFlag('npc.selin.met', true);
    const rel = () => s.relationships.peek(S, PLAYER_ID)?.stats ?? ({ affection: 0, trust: 0 } as never);
    // Ежедневный разговор: +1 раз в день, повторный разговор в тот же день ничего не даёт.
    soc.dailyTalk(S);
    soc.dailyTalk(S);
    expect(rel().affection).toBe(1);
    let days = 0;
    while (rel().affection < 35 || rel().trust < 25) {
      s.calendar.advanceDay();
      days++;
      soc.dailyTalk(S);
      if (s.calendar.weekday === 0) soc.giveGift(S, 'item.food_berry_tea');
      expect(s.relationships.stage(S, PLAYER_ID)).not.toBe('friend');
    }
    expect(days).toBeGreaterThan(10); // не за один вечер
    // Этап 06.2: одних разговоров и подарков мало — нужны значимые поступки, о которых Селин знает.
    let p = await play(s, 'dialogue.selin.talk', ['До']);
    expect(p.offered[0]).not.toContain('Кажется, мы с вами подружились?');
    expect(s.systems.friendship.readiness(S, 'friend').missing).toEqual(expect.arrayContaining(['meaningful_days', 'categories']));
    deedFor(s, S, 'creative_exchange', 'test.selin.sketch');
    s.calendar.advanceDay();
    deedFor(s, S, 'respectful_resolution', 'test.selin.talk');
    s.relationships.adjust(S, PLAYER_ID, 'respect', 12); // уважение из авторских сцен истории Арденов
    for (let i = 0; i < 30 && !s.systems.friendship.readiness(S, 'friend').ready; i++) s.calendar.advanceDay();
    p = await play(s, 'dialogue.selin.talk', ['Кажется, мы с вами подружились']);
    for (let i = 0; i < 6 && s.relationships.stage(S, PLAYER_ID) !== 'friend'; i++) {
      // Отказ Селин уважается: следующая попытка — не раньше чем через 7 дней.
      for (let k = 0; k < 7; k++) s.calendar.advanceDay();
      p = await play(s, 'dialogue.selin.talk', ['Кажется, мы с вами подружились']);
    }
    expect(p.offered[0]).toContain('Кажется, мы с вами подружились?');
    expect(s.relationships.stage(S, PLAYER_ID)).toBe('friend');
    expect(soc.remembers({ npc: S, type: 'friendship' })).toBe(true);
    expect(soc.pickReaction(S)?.id).toBe('selin.r.friends');
  });

  it('без доверия дружбу не предложить; обида даёт холодный тон', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('npc.faris.met', true);
    s.relationships.adjust(F, PLAYER_ID, 'affection', 50);
    const p = await play(s, 'dialogue.faris.talk', ['До']);
    expect(p.offered[0]).not.toContain('Кажется, мы с вами подружились?');
    s.relationships.adjust(F, PLAYER_ID, 'resentment', 40);
    expect(s.systems.social.pickReaction(F)?.id).toBe('faris.r.cold');
  });

  it('репутация в Эвервуде замечается жителями', () => {
    const s = GameSession.newGame(content, profile);
    s.reputation.adjust('evervud', 35);
    expect(s.systems.social.pickReaction(S)?.id).toBe('selin.r.reputation');
  });

  it('память, реакции и отношения переживают сохранение и загрузку', () => {
    const s = GameSession.newGame(content, profile);
    s.memory.remember({ owner: S, type: 'player_support', summary: 'x', subjects: [PLAYER_ID], importance: 0.8, valence: 0.8, day: s.calendar.totalDays });
    s.systems.social.markReaction('selin.r.compromise');
    s.relationships.adjust(S, PLAYER_ID, 'trust', 12);
    const data = { ...s.toSave('t'), version: 3, savedAt: 0 } as never;
    const back = GameSession.fromSave(content, data);
    expect(back.systems.social.pickReaction(S)?.id).toBe('selin.r.support');
    expect(back.systems.social.state.reactions['selin.r.compromise']).toBeDefined();
    expect(back.relationships.peek(S, PLAYER_ID)!.stats.trust).toBe(12);
  });
});

/** Значимый поступок, о котором житель знает (этап 06.2). */
function deedFor(s: GameSession, npc: string, type: string, event: string) {
  s.memory.record({ owner: npc, type: 'test_deed', summary: event, subjects: [PLAYER_ID], importance: 0.6, valence: 0.6, tags: [], day: s.calendar.totalDays, eventId: event, scope: 'private' });
  return s.systems.friendship.deed(npc, type, event);
}

describe('Все статусы достижимы событиями (этап 04.2, дополнение)', () => {
  it('близкие друзья с героем — отдельное событие после дружбы, при высоком доверии', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('npc.faris.met', true);
    const rel = s.relationships;
    rel.setStatus(F, PLAYER_ID, 'friend');
    rel.adjust(F, PLAYER_ID, 'affection', 50);
    rel.adjust(F, PLAYER_ID, 'trust', 40);
    let p = await play(s, 'dialogue.faris.talk', ['До']);
    expect(p.offered[0]).not.toContain('Вы для меня теперь очень близкий друг.');
    rel.adjust(F, PLAYER_ID, 'affection', 40);
    rel.adjust(F, PLAYER_ID, 'trust', 40);
    rel.adjust(F, PLAYER_ID, 'respect', 50);
    // Этап 06.2: близкая дружба — после четырёх значимых дней в трёх категориях и 34 дней знакомства.
    for (const [i, t] of (['help_completed', 'creative_exchange', 'respectful_resolution', 'help_completed'] as const).entries()) {
      deedFor(s, F, t, `test.faris.${i}`);
      s.calendar.advanceDay();
    }
    for (let i = 0; i < 40 && !s.systems.friendship.readiness(F, 'close_friend').ready; i++) s.calendar.advanceDay();
    p = await play(s, 'dialogue.faris.talk', ['Вы для меня теперь очень близкий друг']);
    for (let i = 0; i < 6 && rel.stage(F, PLAYER_ID) !== 'close_friend'; i++) {
      for (let k = 0; k < 7; k++) s.calendar.advanceDay();
      p = await play(s, 'dialogue.faris.talk', ['Вы для меня теперь очень близкий друг']);
    }
    expect(p.offered[0]).toContain('Вы для меня теперь очень близкий друг.');
    expect(rel.stage(F, PLAYER_ID)).toBe('close_friend');
    expect(s.systems.social.pickReaction(F)?.id).toBe('faris.r.close');
  });

  it('помолвка Селин и Ирвина — автономное событие после эпилога, с взаимным решением, слухом и реакцией Фариса', async () => {
    const s = GameSession.newGame(content, profile);
    const sys = s.systems;
    const rel = s.relationships;
    sys.social.markChapter('fs.ch5b');
    rel.setStatus(S, 'npc.irvin', 'couple');
    for (const [a, b] of [[S, 'npc.irvin'], ['npc.irvin', S]]) {
      rel.adjust(a, b, 'affection', 90);
      rel.adjust(a, b, 'trust', 80);
    }
    while (s.calendar.totalDays < 100) s.calendar.advanceDay();
    for (let i = 0; i < 60 && rel.stage(S, 'npc.irvin') !== 'engaged'; i++) await sys.endDay('sleep');
    expect(rel.stage(S, 'npc.irvin')).toBe('engaged');
    expect(sys.social.state.gossip.some((g) => g.text.includes('помолвлены'))).toBe(true);
    expect(sys.social.pickReaction(F)?.id).toBe('faris.r.selin_engaged');
  });

  it('Ирвин — приезжий: появляется только по сюжету и рассматривает эскизы из своего листа', () => {
    const s = GameSession.newGame(content, profile);
    const sch = s.systems.npcs;
    expect(sch.goalAt('npc.irvin', 11 * 60).node).toBe('valemont');
    s.world.setFlag('arc.fs.compromise', true);
    s.systems.social.markChapter('fs.ch3a');
    while (s.calendar.season !== 'summer' || s.calendar.weekday !== 4) s.calendar.advanceDay();
    expect(sch.goalAt('npc.irvin', 11 * 60)).toEqual({ node: 'gallery', activity: 'review' });
    const layout = npcLayout(assets, sch.definition('npc.irvin') as never)!;
    expect(layout.animations.work.sheet).toBe('npc.irvin.work_review');
  });
});
