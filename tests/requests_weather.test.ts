import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { RequestSystem, requestQuests, type RequestsData } from '../src/systems/RequestSystem';
import { QuestTracker } from '../src/systems/QuestSystem';
import { WeatherSystem, type WeatherDefinition } from '../src/systems/WeatherSystem';

const requests = JSON.parse(readFileSync('public/data/requests.json', 'utf8')) as RequestsData;
const weatherDefs = (JSON.parse(readFileSync('public/data/weather.json', 'utf8')) as { weather: WeatherDefinition[] }).weather;
const items = (JSON.parse(readFileSync('public/data/items.json', 'utf8')) as { items: { id: string; name: string }[] }).items;

function world() {
  const flags = new Map<string, unknown>([['npc.thomas.met', true], ['npc.faris.met', true]]);
  const inv = new Map<string, number>();
  const notes: string[] = [];
  const love: Record<string, number> = {};
  let day = 5;
  let season = 'spring';
  const quests = new QuestTracker(requestQuests(requests, (i) => i, (n) => n));
  const sys = new RequestSystem(requests, {
    today: () => day,
    season: () => season,
    flag: (k) => flags.get(k),
    setFlag: (k, v) => flags.set(k, v),
    seed: () => 42,
    itemCount: (id) => inv.get(id) ?? 0,
    takeItem: (id, q) => {
      if ((inv.get(id) ?? 0) < q) return false;
      inv.set(id, (inv.get(id) ?? 0) - q);
      return true;
    },
    itemName: (i) => i,
    npcName: (n) => n,
    forgetQuest: (id) => quests.forget(id),
    startQuest: (id) => quests.start(id, day),
    dropQuest: (id) => quests.drop(id),
    befriend: (n, p) => (love[n] = (love[n] ?? 0) + p),
    notify: (t) => notes.push(t),
  });
  return { sys, flags, inv, notes, love, quests, setDay: (d: number) => (day = d), setSeason: (s: string) => (season = s) };
}

describe('просьбы жителей (0.7.12)', () => {
  it('каждый шаблон ссылается на существующий предмет и знакомого жителя, тексты на месте', () => {
    const ids = new Set(items.map((i) => i.id));
    expect(requests.templates.length).toBeGreaterThanOrEqual(20);
    for (const t of requests.templates) {
      expect(ids.has(t.item), t.id).toBe(true);
      expect(t.qty).toBeGreaterThan(0);
      expect(t.post.length).toBeGreaterThan(40);
      expect(t.thanks.length).toBeGreaterThan(20);
    }
  });

  it('доска: одна просьба в день от знакомого жителя, сезон соблюдается', () => {
    const w = world();
    const t = w.sys.offerToday()!;
    expect(t).toBeTruthy();
    expect(['npc.thomas', 'npc.faris']).toContain(t.giver);
    if (t.seasons) expect(t.seasons).toContain('spring');
    expect(w.sys.offerToday()!.id).toBe(t.id);
  });

  it('взять, собрать, отдать: предметы списаны, дружба выросла, задание выполнено и снова доступно позже', () => {
    const w = world();
    const t = w.sys.offerToday()!;
    expect(w.sys.accept().ok).toBe(true);
    expect(w.sys.accept().reason).toBe('busy');
    expect(w.quests.active).toContain(`quest.request.${t.id}`);
    expect(w.sys.readyFor(t.giver)).toBeNull();
    w.inv.set(t.item, t.qty + 1);
    expect(w.sys.deliver(t.giver)?.id).toBe(t.id);
    expect(w.inv.get(t.item)).toBe(1);
    expect(w.love[t.giver]).toBe(t.friendship);
    expect(w.flags.get(`request.${t.id}.delivered`)).toBe(true);
    // Через неделю тот же шаблон снова может прийти.
    w.setDay(13);
    expect(w.sys.eligible(t)).toBe(true);
  });

  it('срок истёк: задание снято без штрафа, приходит записка', () => {
    const w = world();
    const t = w.sys.offerToday()!;
    w.sys.accept();
    w.setDay(5 + requests.board.days + 1);
    w.sys.morning();
    expect(w.sys.active()).toBeNull();
    expect(w.quests.active).not.toContain(`quest.request.${t.id}`);
    expect(w.notes.length).toBe(1);
  });

  it('старое сохранение без раздела просьб загружается пустым', () => {
    const w = world();
    w.sys.deserialize(undefined);
    expect(w.sys.state).toEqual({ offer: null, active: null, done: {}, total: 0 });
  });
});

describe('погода меняется днём (0.7.12)', () => {
  const ws = new WeatherSystem(weatherDefs);
  ws.seed = 777;

  it('зимой нет дождя, есть снег; весной нет снега', () => {
    for (let d = 3; d < 400; d++) {
      expect(ws.at(d, 'winter', 900)).not.toBe('rain');
      expect(ws.at(d, 'spring', 900)).not.toBe('snow');
    }
    const winter = Array.from({ length: 300 }, (_, i) => ws.forecast(i + 3, 'winter'));
    expect(winter).toContain('snow');
  });

  it('примерно треть дней меняется, всегда с 10:00 до 16:00, детерминированно', () => {
    let shifts = 0;
    for (let d = 3; d < 303; d++) {
      const day = ws.day(d, 'summer');
      if (day.later) {
        shifts++;
        expect(day.at).toBeGreaterThanOrEqual(600);
        expect(day.at).toBeLessThanOrEqual(960);
        expect(ws.at(d, 'summer', day.at! - 1)).toBe(day.morning);
        expect(ws.at(d, 'summer', day.at!)).toBe(day.later);
      }
      expect(ws.day(d, 'summer')).toEqual(day);
    }
    expect(shifts).toBeGreaterThan(60);
    expect(shifts).toBeLessThan(130);
  });

  it('первые два дня без смены погоды, день 1 ясный', () => {
    expect(ws.day(1, 'spring')).toEqual({ morning: 'sunny' });
    expect(ws.day(2, 'spring').later).toBeUndefined();
  });
});
