/**
 * Этап 06.3: самостоятельная жизнь жителей — встречи по настоящим расписаниям.
 * Приёмка по docs/NPC_TOWN_LIFE_063.md, раздел 4 (runtime).
 */
import { beforeAll, afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import type { SocialSystem, TownPlan } from '../src/systems/SocialSystem';
import { ROOT } from './helpers';

const T = 'npc.thomas';
const F = 'npc.faris';
const S = 'npc.selin';
const I = 'npc.irvin';
const O = 'npc.village_head';
let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.male', favoriteActivity: 'farming' } as never;
let saved: { id: string; chance: number }[] = [];

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});
afterEach(() => {
  for (const x of saved) content.social.townLife!.templates.find((t) => t.id === x.id)!.chance = x.chance;
  saved = [];
});

/** Названные шаблоны всегда проходят бросок, остальные — никогда (без названных — все проходят). */
function always(...ids: string[]) {
  for (const t of content.social.townLife!.templates) {
    saved.push({ id: t.id, chance: t.chance });
    t.chance = !ids.length || ids.includes(t.id) ? 1 : 0;
  }
}
function game(weather = 'sunny'): GameSession {
  const s = GameSession.newGame(content, profile);
  s.systems.weather.forecast = () => weather as never;
  s.systems.social.decide = () => true;
  s.systems.social.state.town = undefined;
  return s;
}
const soc = (s: GameSession) => s.systems.social as SocialSystem;
const setMinute = (s: GameSession, m: number) => s.clock.deserialize({ ...s.clock.serialize(), minute: m });
/** Прожить часть дня: расписание идёт, каждые 10 минут — ход встреч. */
async function live(s: GameSession, from: number, to: number, each?: (m: number) => void) {
  for (let m = from; m <= to; m += 10) {
    setMinute(s, m);
    for (let i = 0; i < 25; i++) s.systems.npcs.update(0.5, m);
    each?.(m);
    await soc(s).townTick(m);
  }
}
const plans = (s: GameSession) => soc(s).state.town?.plans ?? [];
const plan = (s: GameSession, tpl: string) => plans(s).find((p) => p.template === tpl);
const stats = (s: GameSession, a: string, b: string) => ({ ...(s.relationships.peek(a, b)?.stats ?? { trust: 0, respect: 0, affection: 0, resentment: 0 }) });
const reload = (s: GameSession) => {
  const b = GameSession.fromSave(content, JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 })));
  b.systems.weather.forecast = s.systems.weather.forecast;
  b.systems.social.decide = () => true;
  return b;
};

describe('06.3 Данные', () => {
  it('12 шаблонов, 48 реплик; шашки выключены; лавка — представление действующего события; 9 прежних событий на месте', () => {
    const tl = content.social.townLife!;
    expect(tl.templates).toHaveLength(12);
    expect(tl.templates.reduce((n, t) => n + t.lines.length, 0)).toBe(48);
    expect(tl.templates.find((t) => t.id === 'town063.checkers')!.enabled).toBe(false);
    for (const id of ['town063.shop_records', 'town063.shop_spring']) expect(tl.templates.find((t) => t.id === id)!.extendsExisting).toBe('auto.thomas_olden.assortment');
    expect(content.social.autonomous.map((a) => a.id).sort()).toEqual(
      ['auto.fs.makeup', 'auto.fs.quarrel', 'auto.faris.lonely', 'auto.faris_thomas.sign', 'auto.selin_irvin.engaged', 'auto.selin_irvin.letters', 'auto.thomas_faris.close', 'auto.thomas_faris.friends', 'auto.thomas_olden.assortment'].sort(),
    );
    for (const t of tl.templates) for (const e of t.effects) for (const v of Object.values(e.delta)) expect(Math.abs(v!)).toBeLessThanOrEqual(1);
    // Новые тексты не утверждают несостоявшееся: о партии и новой вывеске — ни слова.
    const auto = JSON.stringify(content.social.autonomous.filter((a) => a.id.startsWith('auto.thomas_faris')));
    expect(auto).not.toMatch(/шашк|новую вывеску/);
  });
});

describe('06.3 Планировщик', () => {
  it('по погоде и расписанию; не больше 2 обычных в день, 1 на жителя и пару; план детерминирован', () => {
    always();
    const s = game('sunny');
    const p = soc(s).planTown();
    expect(p.length).toBeGreaterThan(0);
    expect(p.length).toBeLessThanOrEqual(2);
    const npcs = p.flatMap((x) => [x.a, x.b]);
    expect(new Set(npcs).size).toBe(npcs.length);
    expect(p.some((x) => x.template.startsWith('town063.shop_'))).toBe(false); // лавка — только в непогоду
    expect(p.some((x) => x.a === I || x.b === I)).toBe(false); // Ирвин в Валемонте
    expect(JSON.stringify(soc(s).planTown())).toBe(JSON.stringify(p)); // не перебрасывается
    const r = game('rain');
    const pr = soc(r).planTown();
    expect(pr.some((x) => x.template.startsWith('town063.shop_'))).toBe(true);
    expect(pr.some((x) => x.template === 'town063.square_sign')).toBe(false); // в дождь Ольден не на площади
  });

  it('праздник подавляет обычные встречи и разрешает свою; Ирвин — только в настоящий визит', () => {
    always();
    const s = game('sunny');
    s.systems.events.isToday = (id: string) => id === 'festival.summer_lanterns';
    const p = soc(s).planTown();
    expect(p.every((x) => content.social.townLife!.templates.find((t) => t.id === x.template)!.festival === 'festival.summer_lanterns')).toBe(true);
    expect(p.map((x) => x.template)).toContain('town063.lantern_palette');
    // Визит Ирвина: в нужный день недели он у мольберта Селин.
    let found = false;
    for (let d = 0; d < 14 && !found; d++) {
      const v = game('sunny');
      for (let k = 0; k < d; k++) v.calendar.advanceDay();
      v.world.setFlag('arc.fs.selin_irvin', true);
      found = soc(v).planTown().some((x) => x.template === 'town063.easel_review');
    }
    const n = game('sunny');
    expect(soc(n).planTown().some((x) => x.template === 'town063.easel_review')).toBe(false);
    expect(found).toBe(true);
  });

  it('пауза шаблона и старая история продолжаемого события учитываются', () => {
    always('town063.shop_records', 'town063.shop_spring');
    const s = game('rain');
    soc(s).state.autonomous['auto.thomas_olden.assortment'] = s.calendar.totalDays - 3;
    expect(soc(s).planTown().some((x) => x.template.startsWith('town063.shop_'))).toBe(false);
  });
});

describe('06.3 Ход встречи', () => {
  it('житель в пути не начинает; на месте — встреча, затем итог один раз; повтор и перезагрузка не удваивают', async () => {
    always('town063.square_sign', 'town063.square_planters');
    let s = game('sunny');
    soc(s).planTown();
    const p = plan(s, 'town063.square_sign') ?? plan(s, 'town063.square_planters');
    expect(p).toBeTruthy();
    s.systems.npcs.startDay(1060);
    const before = { of: stats(s, O, F), fo: stats(s, F, O) };
    // В 18:00 Ольден и Фарис ещё идут на площадь — встреча не стартует раньше прибытия.
    await live(s, 1080, 1080);
    expect(plan(s, p!.template)!.status).not.toBe('completed');
    await live(s, 1090, 1150);
    expect(plan(s, p!.template)!.status).toBe('completed');
    const after = { of: stats(s, O, F), fo: stats(s, F, O) };
    const sum = (x: Record<string, number>, y: Record<string, number>) => Object.keys(x).reduce((n, k) => n + Math.abs(x[k] - y[k]), 0);
    expect(sum(after.of, before.of)).toBe(1);
    expect(sum(after.fo, before.fo)).toBe(1);
    expect(s.memory.knows(O, p!.id)).toBe(true);
    expect(s.memory.knows(F, p!.id)).toBe(true);
    expect(s.memory.knows(T, p!.id)).toBe(false);
    await live(s, 1160, 1200);
    s = reload(s);
    await live(s, 1100, 1200);
    expect(stats(s, O, F)).toEqual(after.of);
    expect(soc(s).state.town!.plans.find((x) => x.id === p!.id)!.status).toBe('completed');
  });

  it('разговор героя прерывает встречу без последствий; занятый житель встречу не начинает', async () => {
    always('town063.square_sign', 'town063.square_planters');
    const s = game('sunny');
    soc(s).planTown();
    s.systems.npcs.startDay(1060);
    soc(s).busy.add(F);
    const of0 = stats(s, O, F);
    await live(s, 1080, 1130);
    const p = plans(s).find((x) => x.a === F || x.b === F)!;
    expect(p.status).not.toBe('completed');
    soc(s).busy.delete(F);
    await live(s, 1140, 1150);
    // Окно до 18:45 прошло — встреча отменена, ни сдвига, ни памяти, ни слуха.
    expect(p.status).toBe('cancelled');
    expect(stats(s, O, F)).toEqual(of0);
    expect(s.memory.knows(F, p.id)).toBe(false);
    expect(soc(s).state.gossip.some((g) => g.eventId === p.id)).toBe(false);
    // Прерывание идущей встречи.
    const r = game('sunny');
    soc(r).planTown();
    r.systems.npcs.startDay(1060);
    await live(r, 1080, 1100, (m) => {
      if (m === 1100) {
        const act = plans(r).find((x) => x.status === 'active');
        if (act) soc(r).townInterrupt(act.a);
      }
    });
    await live(r, 1110, 1150);
    for (const x of plans(r).filter((x) => x.reason === 'interrupted')) expect(r.memory.knows(x.a, x.id)).toBe(false);
  });

  it('закрытая лавка, другая карта, скрытый житель — встреча не начинается', async () => {
    always('town063.shop_records', 'town063.shop_spring');
    const s = game('rain');
    soc(s).planTown();
    const p = plans(s).find((x) => x.template.startsWith('town063.shop_'))!;
    expect(p).toBeTruthy();
    s.systems.npcs.startDay(500);
    // Томас дома (лавка закрыта): фактическое место не совпадает с расписанием.
    const orig = (soc(s) as unknown as { deps: { actual: (n: string) => unknown } }).deps.actual;
    (soc(s) as unknown as { deps: { actual: (n: string) => unknown } }).deps.actual = (n: string) => (n === T ? { node: 'home', map: 'map.settlement', x: 544, y: 236, hidden: true, moving: false } : orig(n));
    await live(s, p.start, p.end + 10);
    expect(p.status).toBe('cancelled');
    expect(p.reason).toBe('missed');
  });

  it('конец дня: идущая встреча с истёкшим временем завершается, будущие — отменяются без новостей', async () => {
    always();
    const s = game('sunny');
    const ps = soc(s).planTown();
    expect(ps.length).toBeGreaterThan(0);
    setMinute(s, 600); // герой лёг спать в 10:00
    const g0 = soc(s).state.gossip.length;
    await s.systems.endDay('sleep');
    for (const p of ps) {
      expect(p.status).toBe('cancelled');
      expect(p.reason).toBe('day_ended');
    }
    expect(soc(s).state.gossip.filter((g) => ps.some((p) => p.id === g.eventId))).toHaveLength(0);
    expect(soc(s).state.gossip.length).toBeGreaterThanOrEqual(g0);
  });

  it('без героя на карте встреча проходит так же; запись в дневнике скрыта, пока не услышит', async () => {
    always('town063.seedshop_colors');
    // Дни, когда Селин по расписанию заходит в семенную лавку (weekday 2 и 4).
    let s = game('sunny');
    while (![2, 4].includes(s.calendar.weekday)) s.calendar.advanceDay();
    s.systems.social.state.town = undefined;
    s = reload(s);
    soc(s).state.town = undefined;
    soc(s).planTown();
    const p = plan(s, 'town063.seedshop_colors');
    expect(p).toBeTruthy();
    s.mapId = 'map.farm';
    s.systems.npcs.startDay(900);
    await live(s, 920, 990);
    expect(p!.status).toBe('completed');
    expect(p!.witnessed).toBe(false);
    expect(soc(s).logFor(S).some((l) => l.text.includes('цвет'))).toBe(false);
    const g = soc(s).state.gossip.find((x) => x.eventId === p!.id)!;
    expect(g.knownBy).toEqual([S, T]);
    soc(s).hearGossip(g);
    expect(soc(s).logFor(S).some((l) => l.text.includes('цвет'))).toBe(true);
  });
});

describe('06.3 Без двойных эффектов и приватность', () => {
  it('лавка: эффекты действующего события один раз; отдельное событие и привычная связь в тот день не срабатывают', async () => {
    always('town063.shop_records', 'town063.shop_spring');
    const s = game('rain');
    soc(s).planTown();
    const p = plans(s).find((x) => x.template.startsWith('town063.shop_'))!;
    s.systems.npcs.startDay(500);
    const r0 = stats(s, O, T).respect;
    await live(s, p.start - 20, p.end + 20);
    expect(p.status).toBe('completed');
    expect(p.id).toBe(`auto.thomas_olden.assortment@${s.calendar.totalDays}`);
    expect(stats(s, O, T).respect - r0).toBe(1);
    expect(soc(s).state.autonomous['auto.thomas_olden.assortment']).toBe(s.calendar.totalDays);
    const fired = (await s.systems.endDay('sleep'))!.social;
    expect(fired).not.toContain('auto.thomas_olden.assortment');
    expect(s.memory.of(O).filter((m) => m.eventId === p.id)).toHaveLength(1);
  });

  it('личный разговор Арденов: ни слуха, ни пересказа', async () => {
    always('town063.arden_lunch', 'town063.arden_space');
    let s = game('sunny');
    while (s.calendar.weekday === 5) s.calendar.advanceDay();
    s = reload(s);
    soc(s).state.town = undefined;
    soc(s).planTown();
    const p = plans(s).find((x) => x.template.startsWith('town063.arden_'))!;
    expect(p).toBeTruthy();
    s.systems.npcs.startDay(720);
    await live(s, 760, 850);
    expect(p.status).toBe('completed');
    expect(soc(s).state.gossip.some((g) => g.eventId === p.id)).toBe(false);
    expect(s.memory.byEvent(F, p.id)!.scope).toBe('private');
    soc(s).shareOnMeeting(F, T);
    expect(s.memory.knows(T, p.id)).toBe(false);
  });

  it('серьёзная размолвка Арденов — их обеденные встречи не планируются; ссора и примирение не в один день', async () => {
    always('town063.arden_lunch', 'town063.arden_space');
    const s = game('sunny');
    s.relationships.adjust(S, F, 'resentment', 40);
    expect(soc(s).planTown().some((x) => x.template.startsWith('town063.arden_'))).toBe(false);
    // Сюжетные статусы встречи не меняют; ссора и примирение — разные дни.
    s.relationships.setStatus(F, S, 'married');
    s.relationships.adjust(F, S, 'resentment', 40);
    const days: Record<string, number[]> = { quarrel: [], makeup: [] };
    for (let d = 0; d < 30; d++) {
      const r = (await s.systems.endDay('sleep'))!.social;
      if (r.includes('auto.fs.quarrel')) days.quarrel.push(d);
      if (r.includes('auto.fs.makeup')) days.makeup.push(d);
    }
    expect(days.quarrel.filter((d) => days.makeup.includes(d))).toEqual([]);
    expect(s.relationships.stage(F, S)).toBe('married');
  });

  it('40 дней жизни города: только допустимые итоги, не больше 2 обычных встреч в день, без ошибок', async () => {
    const s = game('sunny');
    s.systems.weather.forecast = (d: number) => (['sunny', 'rain', 'cloudy', 'storm'][d % 4]) as never;
    let completed = 0;
    for (let d = 0; d < 40; d++) {
      await live(s, 600, 1260);
      const ps: TownPlan[] = plans(s);
      expect(ps.filter((p) => !content.social.townLife!.templates.find((t) => t.id === p.template)!.festival).length).toBeLessThanOrEqual(2);
      for (const p of ps) expect(['completed', 'cancelled']).toContain(p.status);
      completed += ps.filter((p) => p.status === 'completed').length;
      await s.systems.endDay('sleep');
    }
    expect(completed).toBeGreaterThan(5);
    const b = reload(s);
    expect(b.systems.social.state.town?.day).toBe(s.calendar.totalDays);
  }, 120000);
});
