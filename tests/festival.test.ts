/**
 * Этап 05: календарь городских событий и ярмарка весеннего урожая.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { PLAYER_ID } from '../src/systems/RelationshipSystem';
import { ROOT } from './helpers';

const FS = 'festival.spring_harvest';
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

function presenter(picks: string[] = []) {
  const said: string[] = [];
  const noop = () => undefined;
  const p = {
    begin: noop, end: noop, background: noop, illustration: noop, hide: noop, outfit: noop, music: noop, show: noop, emotion: noop,
    async say(_w: string | null, text: string) {
      said.push(text);
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      const want = picks.shift();
      return (options.find((o) => want && o.text.startsWith(want)) ?? options[options.length - 1]).index;
    },
  };
  return Object.assign(p as unknown as ScriptPresenter, { said });
}
async function play(s: GameSession, script: string, picks: string[] = []) {
  const p = presenter(picks);
  await new ScriptRunner(content.scripts).run(script, p, s.scriptContext());
  return p;
}

/** Прожить дни сном до нужного дня сезона. */
async function sleepUntil(s: GameSession, season: string, day: number) {
  while (!(s.calendar.season === season && s.calendar.day === day)) await s.systems.endDay('sleep');
}
const setMinute = (s: GameSession, m: number) => s.clock.deserialize({ ...s.clock.serialize(), minute: m });

describe('Календарь событий', () => {
  it('без собранного урожая ярмарку не назначают и письмо не приходит', async () => {
    const s = GameSession.newGame(content, profile);
    await sleepUntil(s, 'spring', 24);
    expect(s.systems.events.isToday(FS)).toBe(false);
    expect(s.systems.mail.delivered).not.toContain('letter.festival.spring_harvest');
    expect(s.systems.events.decorationsFor('map.settlement')).toHaveLength(0);
  });

  it('после первого урожая за 3 дня приходит приглашение; в календаре — «вы приглашены»; будущее не раскрыто', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('farm.harvested_any', true);
    await sleepUntil(s, 'spring', 20);
    expect(s.systems.mail.delivered).not.toContain('letter.festival.spring_harvest');
    expect(s.systems.events.calendarFor('spring').some((e) => e.kind === 'fair')).toBe(false);
    await s.systems.endDay('sleep'); // 21-й день
    expect(s.systems.mail.delivered).toContain('letter.festival.spring_harvest');
    const cal = s.systems.events.calendarFor('spring');
    expect(cal.find((e) => e.id === FS)).toMatchObject({ day: 24, status: 'scheduled' });
    expect(s.systems.events.calendarFor('summer').some((e) => e.id === 'festival.summer_lanterns')).toBe(false);
  });

  it('дни рождения знакомых жителей в календаре; незнакомых — нет; в день рождения житель весел', async () => {
    const s = GameSession.newGame(content, profile);
    expect(s.systems.events.calendarFor('spring').some((e) => e.kind === 'birthday' && e.id === 'npc.selin')).toBe(false);
    s.world.setFlag('npc.selin.met', true);
    expect(s.systems.events.calendarFor('spring').find((e) => e.id === 'npc.selin')).toMatchObject({ day: 22, kind: 'birthday' });
    await sleepUntil(s, 'spring', 22);
    expect(s.systems.social.mood('npc.selin')).toBe('joyful');
  });
});

describe('Ярмарка весеннего урожая', () => {
  async function fairDay() {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('farm.harvested_any', true);
    s.world.setFlag('npc.thomas.met', true);
    await sleepUntil(s, 'spring', 24);
    setMinute(s, 10 * 60);
    return s;
  }

  it('подготовка (07.0 C3): за 2 дня висят флажки и баннеры, ларьков ещё нет; украшение лавки привязано к зданию', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('farm.harvested_any', true);
    s.world.setFlag('npc.thomas.met', true);
    await sleepUntil(s, 'spring', 22);
    const ev = s.systems.events;
    expect(ev.isToday(FS)).toBe(false);
    expect(ev.preparing('map.settlement')?.id).toBe(FS);
    const shop = { x: 384, y: 296 };
    const deco = ev.decorationsFor('map.settlement', (id) => (id === 'settlement:shop' ? shop : undefined));
    const ents = deco.map((d) => d.entity);
    expect(ents).toEqual(expect.arrayContaining(['entity.festival_bunting', 'entity.festival_banner']));
    expect(ents).not.toContain('entity.festival_contest_table');
    expect(deco.find((d) => d.x === shop.x + 8 && d.y === shop.y + 30)).toBeTruthy();
    // без якоря привязанный объект не появляется, а id стабильны (нет дублей)
    const noAnchor = ev.decorationsFor('map.settlement');
    expect(noAnchor.length).toBe(deco.length - 1);
    expect(new Set(deco.map((d) => d.id)).size).toBe(deco.length);
  });

  it('площадь украшена, жители живут по праздничному расписанию', async () => {
    const s = await fairDay();
    const ev = s.systems.events;
    expect(ev.isToday(FS)).toBe(true);
    const deco = ev.decorationsFor('map.settlement').map((d) => d.entity);
    expect(deco).toEqual(expect.arrayContaining(['entity.festival_contest_table', 'entity.festival_stall_jewelry', 'entity.festival_art_display', 'entity.festival_bunting']));
    expect(ev.decorationsFor('map.farm')).toHaveLength(0);
    const sch = s.systems.npcs;
    expect(sch.goalAt('npc.thomas', 600)).toEqual({ node: 'fest_judge', activity: 'judge' });
    expect(sch.goalAt('npc.faris', 600).node).toBe('fest_stall');
    expect(sch.goalAt('npc.selin', 600).node).toBe('fest_art');
    expect(sch.goalAt('npc.irvin', 600).node).toBe('valemont'); // без сюжетных условий не приезжает
    s.world.setFlag('arc.fs.compromise', true);
    expect(sch.goalAt('npc.irvin', 11 * 60)).toEqual({ node: 'fest_review', activity: 'review' });
    // На следующий день — обычная жизнь.
    await s.systems.endDay('sleep');
    expect(sch.goalAt('npc.thomas', 600).node).toBe('counter');
  });

  it('конкурс: один экспонат, только урожай, только в окне; место зависит от качества', async () => {
    const s = await fairDay();
    const ev = s.systems.events;
    expect(ev.submit(FS, 'item.wood', 0)).toEqual({ error: 'unsuitable' });
    setMinute(s, 8 * 60);
    expect(ev.submit(FS, 'item.turnip', 3)).toEqual({ error: 'closed' });
    setMinute(s, 10 * 60);
    expect(ev.scoreFor(FS, 'item.turnip', 0)).toBeLessThan(ev.scoreFor(FS, 'item.turnip', 3)!);
    const r = ev.submit(FS, 'item.turnip', 3);
    expect('rank' in r && r.rank).toBe(1); // исключительная репа (128) сильнее любого соперника (до 100)
    expect(ev.submit(FS, 'item.turnip', 3)).toEqual({ error: 'already' });
  });

  it('церемония: награда за первое место выдаётся один раз и меняет уважение, доверие, репутацию, ассортимент', async () => {
    const s = await fairDay();
    const ev = s.systems.events;
    ev.submit(FS, 'item.turnip', 3);
    const gold = s.gold;
    const rep = s.reputation.get('evervud');
    setMinute(s, 16 * 60 + 5);
    const scene = ev.pendingScene('map.settlement', 16 * 60 + 5)!;
    expect(scene.script).toBe('dialogue.festival.spring.ceremony');
    ev.markScene(scene.id);
    const p = await play(s, scene.script);
    expect(p.said.join(' ')).toContain('Первое место… Тест');
    expect(s.gold).toBe(gold + 300);
    expect(s.inventory.count('item.festival_ribbon_gold')).toBe(1);
    expect(s.reputation.get('evervud')).toBeGreaterThan(rep + 14);
    expect(s.relationships.peek('npc.thomas', PLAYER_ID)!.stats.respect).toBeGreaterThanOrEqual(12);
    expect(s.world.getFlag('festival.spring_harvest.winner')).toBe(true);
    expect(s.systems.shops.stock('shop.seeds', () => true).some((x) => x.item === 'item.fertilizer_quality')).toBe(true);
    // Повтор невозможен: сцена отмечена, награда выдана.
    expect(ev.pendingScene('map.settlement', 16 * 60 + 10)).toBeUndefined();
    expect(await ev.grantRewards(FS)).toBe(false);
    await s.systems.endDay('sleep');
    expect(s.gold).toBe(gold + 300);
    expect(s.inventory.count('item.festival_ribbon_gold')).toBe(1);
  });

  it('пропустил церемонию — награда приходит один раз в конце дня; без экспоната не помещается в магазин хорошее удобрение', async () => {
    const s = await fairDay();
    const ev = s.systems.events;
    const r = ev.submit(FS, 'item.turnip', 0);
    expect('rank' in r && r.rank).toBe(4);
    const report = await s.systems.endDay('sleep');
    expect(report!.events.join(' ')).toContain('Томас передал');
    expect(s.inventory.count('item.fertilizer_basic')).toBeGreaterThanOrEqual(5); // награда за участие
    expect(s.world.getFlag('festival.spring_harvest.done')).toBe(true);
    expect(s.world.getFlag('festival.spring_harvest.top3')).toBeUndefined();
    expect(s.systems.shops.stock('shop.seeds', () => true).some((x) => x.item === 'item.fertilizer_quality')).toBe(false);
    expect(s.systems.social.pickReaction('npc.thomas')?.id).toBe('thomas.r.fest_entry');
  });

  it('после загрузки сохранения в день ярмарки ничего не повторяется', async () => {
    const s = await fairDay();
    const ev = s.systems.events;
    ev.submit(FS, 'item.turnip', 2);
    setMinute(s, 9 * 60 + 30);
    const opening = ev.pendingScene('map.settlement', 9 * 60 + 30)!;
    ev.markScene(opening.id);
    await play(s, opening.script);
    await ev.grantRewards(FS);
    const data = { ...s.toSave('t'), version: 3, savedAt: 0 } as never;
    const back = GameSession.fromSave(content, data);
    const ev2 = back.systems.events;
    expect(ev2.isToday(FS)).toBe(true);
    expect(ev2.pendingScene('map.settlement', 9 * 60 + 30)).toBeUndefined();
    expect(ev2.submit(FS, 'item.turnip', 3)).toEqual({ error: 'already' });
    expect(await ev2.grantRewards(FS)).toBe(false);
    expect(ev2.contestEntry(FS)!.quality).toBe(2);
  });

  it('уникальные диалоги и поручение Томаса: суп из репы', async () => {
    const s = await fairDay();
    let p = await play(s, 'dialogue.thomas.talk', ['Вам нужна помощь?', 'До встречи.']);
    expect(p.said.join(' ')).toContain('Где ваш экспонат');
    expect(s.world.getFlag('festival.spring_harvest.soup_asked')).toBe(true);
    s.systems.updateQuests();
    expect(s.systems.quests.active).toContain('quest.festival.soup');
    s.inventory.add('item.turnip', 5);
    p = await play(s, 'dialogue.thomas.talk', ['Вот пять репок для супа.', 'До встречи.']);
    expect(s.world.getFlag('festival.spring_harvest.soup_done')).toBe(true);
    s.systems.updateQuests();
    expect(s.systems.quests.isCompleted('quest.festival.soup')).toBe(true);
    s.world.setFlag('npc.selin.met', true);
    s.extraVars = { npc: { talkedToday: false } };
    p = await play(s, 'dialogue.selin.talk', ['До']);
    expect(p.said.join(' ')).toContain('Видели мои картины');
  });

  it('покупка картины Селин: память, отношения и реакция Ирвина в будущем', async () => {
    const s = await fairDay();
    s.gold = 500;
    await play(s, 'dialogue.festival.art_stand', ['Купить']);
    expect(s.gold).toBe(300);
    expect(s.inventory.count('item.painting_spring_meadow')).toBe(1);
    expect(s.systems.social.remembers({ npc: 'npc.selin', type: 'player_bought_painting' })).toBe(true);
    // Этап 06.1: Ирвин узнаёт о покупке не из глобального флага, а от Селин (или увидев сам).
    const sawIt = s.memory.knows('npc.irvin', 'festival.spring_harvest.painting');
    if (!sawIt) {
      expect(s.systems.social.pickReaction('npc.irvin')?.id).not.toBe('irvin.r.painting');
      s.systems.social.shareOnMeeting('npc.selin', 'npc.irvin');
    }
    expect(s.memory.byEvent('npc.irvin', 'festival.spring_harvest.painting')?.sourceKind).toBe(sawIt ? 'witness' : 'told');
    expect(s.systems.social.pickReaction('npc.irvin')?.id).toBe('irvin.r.painting');
    await play(s, 'dialogue.festival.art_stand', ['Купить']);
    expect(s.gold).toBe(300); // второй раз не продаётся
  });
});

describe('Постепенное развитие', () => {
  it('летний вечер фонарей открывается только после весенней ярмарки, встреча зависит от отношений', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('farm.harvested_any', true);
    await sleepUntil(s, 'summer', 20);
    expect(s.systems.events.isToday('festival.summer_lanterns')).toBe(true); // ярмарка прошла (без экспоната) — открылось лето
    const s2 = GameSession.newGame(content, profile);
    await sleepUntil(s2, 'summer', 20);
    expect(s2.systems.events.isToday('festival.summer_lanterns')).toBe(false);

    s.relationships.setStatus('npc.faris', PLAYER_ID, 'friend');
    const p = await play(s, 'dialogue.festival.summer.lanterns');
    expect(p.said.join(' ')).toContain('Клеил их всю неделю');
    expect(s.world.getFlag('festival.summer_lanterns.with')).toBe('npc.faris');
    expect(s.systems.social.pickReaction('npc.faris')?.id).toBe('faris.r.lanterns');
  });

  it('уникальная встреча: Селин показывает альбом только тому, кому доверяет', async () => {
    const s = GameSession.newGame(content, profile);
    const ev = s.systems.events;
    expect(ev.pendingScene('map.settlement', 7 * 60)).toBeUndefined();
    s.world.setFlag('festival.spring_harvest.done', true);
    s.relationships.setStatus('npc.selin', PLAYER_ID, 'friend');
    const enc = ev.pendingScene('map.settlement', 7 * 60)!;
    expect(enc.id).toBe('enc:enc.selin_dawn_sketch');
    s.relationships.adjust('npc.selin', PLAYER_ID, 'trust', 45);
    ev.markScene(enc.id);
    await play(s, enc.script, ['Можно посмотреть?']);
    expect(s.systems.social.state.secrets).toContain('selin.sketches');
    expect(ev.pendingScene('map.settlement', 7 * 60)).toBeUndefined();
  });

  it('новый праздник добавляется только данными: формат проверяется валидатором и не требует кода', () => {
    const f = content.events.festivals.find((x) => x.id === FS)!;
    expect(Object.keys(f)).toEqual(expect.arrayContaining(['date', 'hours', 'availableWhen', 'invitation', 'decorations', 'npcs', 'scenes', 'contest', 'onEnd']));
    expect(content.events.festivals.map((x) => x.kind)).toEqual(expect.arrayContaining(['fair', 'exhibition', 'festival']));
  });
});
