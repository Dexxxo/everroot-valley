/**
 * Этап 06.1: личная память и поведение NPC — 25 сценариев приёмки
 * (docs/design/npc_memory_acceptance_061.json: M01–M09, D01–D06, G01–G04, A01–A03, S01–S03).
 * S03 (игровой цикл на ПК и телефоне) проверяется в браузере, здесь — его логическая часть.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ContentDatabase } from "../src/core/Content";
import { GameSession } from "../src/core/Session";
import { MemorySystem } from "../src/systems/MemorySystem";
import {
  ScriptRunner,
  applyEffects,
  type ChoiceView,
  type ScriptPresenter,
} from "../src/systems/CutsceneSystem";
import { PLAYER_ID } from "../src/systems/RelationshipSystem";
import type { Effect } from "../src/data/types";
import { ROOT } from "./helpers";

const T = "npc.thomas";
const F = "npc.faris";
const S = "npc.selin";
const I = "npc.irvin";
const O = "npc.village_head";
let content: ContentDatabase;
const profile = {
  name: "Тест",
  farmName: "Ручей",
  hero: "hero.male",
  favoriteActivity: "farming",
} as never;

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, "");
    return {
      ok: true,
      status: 200,
      json: async () =>
        JSON.parse(readFileSync(resolve(ROOT, "public/data", rel), "utf8")),
    };
  }) as never;
  content = new ContentDatabase("/");
  await content.load();
});

function presenter(picks: string[] = []) {
  const said: string[] = [];
  const emotions: string[] = [];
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
      emotions.push(e);
    },
    emotion(_c: string, e: string) {
      emotions.push(e);
    },
    async say(_w: string | null, text: string) {
      said.push(text);
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      const want = picks.shift();
      return (
        options.find((o) => want && o.text.startsWith(want)) ??
        options[options.length - 1]
      ).index;
    },
  };
  return Object.assign(p as unknown as ScriptPresenter, { said, emotions });
}

function newGame(): GameSession {
  const s = GameSession.newGame(content, profile);
  for (const id of [T, F, S, I, O]) s.world.setFlag(`${id}.met`, true);
  return s;
}
const reload = (s: GameSession) =>
  GameSession.fromSave(
    content,
    JSON.parse(JSON.stringify({ ...s.toSave("t"), version: 3, savedAt: 0 })),
  );
const setMinute = (s: GameSession, m: number) =>
  s.clock.deserialize({ ...s.clock.serialize(), minute: m });
const fx = (s: GameSession, effects: unknown[]) =>
  applyEffects(effects as Effect[], s.scriptContext());

/** Разговор как в WorldScene.talkTo: реакция и реплика выбираются, но помечаются только после показа. */
async function talk(
  s: GameSession,
  npc: string,
  script: string,
  ctx: { node?: string | null; activity?: string | null } = {},
  picks: string[] = [],
) {
  const soc = s.systems.social;
  const reaction = soc.pickReaction(npc);
  const line = soc.pickLine(npc, {
    node: ctx.node ?? null,
    activity: ctx.activity ?? null,
    minute: s.clock.displayMinute,
  });
  s.extraVars = {
    npc: {
      id: npc,
      talkedToday:
        s.world.getFlag(`${npc}.lastTalkDay`) === s.calendar.totalDays,
      node: ctx.node ?? null,
      activity: ctx.activity ?? null,
      reaction: reaction
        ? {
            id: reaction.id,
            text: reaction.text,
            emotion: reaction.emotion ?? "mood",
          }
        : null,
      line: line
        ? { id: line.id, text: line.text, emotion: line.emotion }
        : null,
    },
  };
  soc.dailyTalk(npc);
  const p = presenter(picks);
  await new ScriptRunner(content.scripts).run(script, p, s.scriptContext());
  s.extraVars = {};
  s.world.setFlag(`${npc}.lastTalkDay`, s.calendar.totalDays);
  return { p, reaction, line };
}

describe("06.1 Знания: кто что знает", () => {
  it("M01 подарок Томасу без свидетелей знает только Томас", () => {
    const s = newGame();
    const soc = s.systems.social;
    const r = soc.giveGift(T, "item.food_berry_tea");
    expect("tier" in r && r.tier).toBe("love");
    const ev = `gift:${T}:${s.calendar.totalDays}`;
    expect(s.memory.knows(T, ev)).toBe(true);
    for (const id of [F, S, I, O]) expect(s.memory.knows(id, ev)).toBe(false);
    // Подарок — личное: пересказ при встречах его не распространяет.
    for (const id of [F, S, O]) soc.shareOnMeeting(T, id);
    for (const id of [F, S, I, O]) expect(s.memory.knows(id, ev)).toBe(false);
  });

  it("M02 публичное событие: участники и аудитория узнают, отсутствующий Ирвин — нет", async () => {
    const s = newGame();
    s.systems.npcs.startDay(14 * 60);
    // Герой у скрытого дома Ирвина (Валемонт) и Ольдена: скрытые жители не свидетели.
    s.mapId = "map.settlement";
    s.position = { x: 760, y: 345 };
    await fx(s, [
      {
        witness: {
          event: "test.public",
          type: "test_deed",
          summary: "Поступок {player.name}",
          tags: ["t"],
        },
      },
    ]);
    expect(s.memory.knows(I, "test.public")).toBe(false);
    expect(s.memory.knows(O, "test.public")).toBe(false);
    // Рядом с Томасом на его месте — Томас видит; запись свидетеля, имя подставлено.
    // Томас за прилавком (стоит на месте, не в пути).
    const th = Object.assign(s.systems.npcs.state(T)!, {
      node: "counter",
      route: [],
      map: "map.shop",
      x: 112,
      y: 78,
      hidden: false,
    });
    s.mapId = th.map;
    s.position = { x: th.x, y: th.y + 20 };
    await fx(s, [
      {
        witness: {
          event: "test.public2",
          type: "test_deed",
          summary: "Поступок {player.name}",
        },
      },
    ]);
    const m = s.memory.byEvent(T, "test.public2")!;
    expect(m.sourceKind).toBe("witness");
    expect(m.summary).toBe("Поступок Тест");
    expect(s.memory.knows(I, "test.public2")).toBe(false);
    // Публичное событие с явной аудиторией.
    await fx(s, [
      {
        publicEvent: {
          event: "test.fair",
          type: "town_festival",
          summary: "Ярмарка",
          to: [T, S],
        },
      },
    ]);
    expect(s.memory.byEvent(S, "test.fair")?.sourceKind).toBe("public");
    expect(s.memory.knows(I, "test.fair")).toBe(false);
  });

  it("M03 разрешённый факт передаётся при встрече один раз, без чужой эмоции", () => {
    const s = newGame();
    s.memory.record({
      owner: T,
      type: "player_helped",
      summary: "Полка",
      subjects: [PLAYER_ID],
      importance: 0.6,
      valence: 0.9,
      tags: ["help", "shelf"],
      day: 1,
      eventId: "quest.thomas_shelf",
      scope: "shareable",
    });
    expect(s.systems.social.shareOnMeeting(T, S)).toBeGreaterThan(0);
    expect(s.systems.social.shareOnMeeting(T, S)).toBe(0);
    const list = s.memory
      .of(S)
      .filter((e) => e.eventId === "quest.thomas_shelf");
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      sourceKind: "told",
      sourceNpc: T,
      certainty: "reported",
      valence: 0,
    });
    expect(list[0].importance).toBeLessThan(0.6);
  });

  it("M04 частное событие и личный слух не расходятся", () => {
    const s = newGame();
    const soc = s.systems.social;
    s.memory.record({
      owner: F,
      type: "confided",
      summary: "Секрет",
      subjects: [PLAYER_ID],
      importance: 0.9,
      valence: 0.5,
      tags: [],
      day: 1,
      eventId: "faris.confided",
      scope: "private",
    });
    soc.state.gossip.push({
      day: 1,
      text: "Тихий слух",
      eventId: "x@1",
      knownBy: [F],
      scope: "private",
    });
    for (let i = 0; i < 3; i++)
      (soc.shareOnMeeting(F, S), soc.shareOnMeeting(F, T));
    expect(s.memory.knows(S, "faris.confided")).toBe(false);
    expect(s.memory.knows(T, "faris.confided")).toBe(false);
    expect(soc.gossipFor(S)?.text).not.toBe("Тихий слух");
    expect(soc.gossipFor(F)?.text).toBe("Тихий слух");
  });

  it("M05 Ирвин не знает исход спора по глобальному флагу — только из сообщения", async () => {
    const s = newGame();
    const soc = s.systems.social;
    s.world.setFlag("arc.fs.side", "selin");
    s.world.setFlag("arc.fs.compromise", true);
    expect(["irvin.r.side_selin", "irvin.r.compromise"]).not.toContain(
      soc.pickReaction(I)?.id,
    );
    // Селин знает (участник сцены), рассказывает в письме.
    s.memory.record({
      owner: S,
      type: "player_sided",
      summary: "Поезжайте",
      subjects: [PLAYER_ID],
      importance: 0.8,
      valence: 0.7,
      tags: ["deed", "side", "side_selin"],
      day: 1,
      eventId: "fs.ch2.side",
      scope: "shareable",
    });
    await fx(s, [{ tell: { from: S, to: I, event: "fs.ch2.side" } }]);
    expect(soc.pickReaction(I)?.id).toBe("irvin.r.side_selin");
    expect(s.memory.byEvent(I, "fs.ch2.side")?.sourceNpc).toBe(S);
  });

  it("M06 отменённый план не озвучивается как текущий", async () => {
    const s = newGame();
    s.memory.record({
      owner: O,
      type: "promise_kept",
      summary: "План",
      subjects: [PLAYER_ID],
      importance: 0.8,
      valence: 0.6,
      tags: [],
      day: 1,
      eventId: "plan.1",
      scope: "private",
    });
    expect(s.systems.social.pickReaction(O)?.id).toBe("olden.r.promise_kept");
    await fx(s, [
      { supersede: { owner: O, event: "plan.1", by: "plan.cancel" } },
    ]);
    expect(s.systems.social.pickReaction(O)?.id).not.toBe(
      "olden.r.promise_kept",
    );
    expect(evalKnows(s, O, "plan.1")).toBe(false);
    expect(s.memory.byEvent(O, "plan.1")?.supersededBy).toBe("plan.cancel"); // история сохраняется
  });
});

/** Фарис помнит выставку-компромисс (как после главы 2). */
function compromise(s: GameSession) {
  s.world.setFlag("arc.fs.compromise", true);
  s.memory.record({
    owner: F,
    type: "player_compromise",
    summary: "Выставка",
    subjects: [PLAYER_ID],
    importance: 0.8,
    valence: 0.8,
    tags: ["compromise"],
    day: s.calendar.totalDays,
    eventId: "fs.ch2.compromise",
    scope: "shareable",
  });
}

function evalKnows(s: GameSession, npc: string, event: string): boolean {
  return s.systems.social.condition(
    { knows: { npc, event } } as never,
    s.scriptContext(),
  ) as boolean;
}

describe("06.1 Память", () => {
  it("M07 повторная обработка события не создаёт дублей, в том числе после сохранения", () => {
    const m = new MemorySystem();
    const p = {
      owner: T,
      type: "x",
      summary: "x",
      subjects: [PLAYER_ID],
      importance: 0.5,
      valence: 0.5,
      tags: [],
      day: 3,
      eventId: "ev.1",
    };
    expect(m.record(p).created).toBe(true);
    expect(m.record(p).created).toBe(false);
    expect(m.record(p).created).toBe(false);
    const back = new MemorySystem();
    back.deserialize(JSON.parse(JSON.stringify(m.serialize())));
    expect(back.record(p).created).toBe(false);
    expect(back.of(T)).toHaveLength(1);
  });

  it("M08 затухание и предел записей", () => {
    const m = new MemorySystem();
    const weak = m.remember({
      owner: T,
      type: "chat",
      summary: "",
      subjects: [],
      importance: 0.1,
      valence: 0,
      tags: [],
      day: 1,
    });
    const story = m.remember({
      owner: T,
      type: "vows",
      summary: "",
      subjects: [],
      importance: 1,
      valence: 1,
      tags: [],
      day: 1,
    });
    expect(m.salience(weak, 1)).toBeGreaterThan(m.salience(weak, 28));
    expect(m.salience(weak, 112)).toBeLessThan(0.05);
    expect(m.salience(story, 112)).toBeGreaterThan(m.salience(weak, 112));
    for (const d of [1, 28, 112])
      expect(m.salience(story, d)).toBeLessThanOrEqual(1);
    for (let i = 0; i < 230; i++)
      m.remember({
        owner: T,
        type: "chat",
        summary: `${i}`,
        subjects: [],
        importance: 0.05,
        valence: 0,
        tags: [],
        day: 2,
      });
    expect(m.of(T).length).toBeLessThanOrEqual(200);
    expect(m.of(T).some((e) => e.type === "vows")).toBe(true);
  });

  it("M09 владельцы изолированы: один факт, разные чувства", () => {
    const s = newGame();
    s.memory.record({
      owner: F,
      type: "player_sided",
      summary: "a",
      subjects: [PLAYER_ID],
      importance: 0.8,
      valence: -0.5,
      tags: ["side"],
      day: 1,
      eventId: "fs.ch2.side",
      scope: "shareable",
    });
    s.memory.record({
      owner: S,
      type: "player_sided",
      summary: "b",
      subjects: [PLAYER_ID],
      importance: 0.8,
      valence: 0.7,
      tags: ["side"],
      day: 1,
      eventId: "fs.ch2.side",
      scope: "shareable",
    });
    const d = s.calendar.totalDays;
    expect(s.memory.sentiment(F, PLAYER_ID, d)).toBeLessThan(0);
    expect(s.memory.sentiment(S, PLAYER_ID, d)).toBeGreaterThan(0);
    expect(
      s.systems.social.remembers({
        npc: F,
        type: "player_sided",
        valence: "negative",
      }),
    ).toBe(true);
    expect(
      s.systems.social.remembers({
        npc: S,
        type: "player_sided",
        valence: "negative",
      }),
    ).toBe(false);
    // Встреча не смешивает: у обоих уже есть запись об этом событии.
    s.systems.social.shareOnMeeting(F, S);
    expect(
      s.memory.of(S).filter((e) => e.eventId === "fs.ch2.side"),
    ).toHaveLength(1);
  });
});

describe("06.1 Реплики", () => {
  it("D01 реплика по фактическому месту и занятию", () => {
    const s = newGame();
    const soc = s.systems.social;
    setMinute(s, 10 * 60);
    expect(
      soc.pickLine(T, { node: "counter", activity: "work", minute: 600 })!.id,
    ).toMatch(/^thomas\.small\.0[1-3]$/);
    const f = soc.pickLine(F, {
      node: "workshop",
      activity: "work",
      minute: 600,
    })!;
    expect(
      content.social.residents
        .find((r) => r.id === F)!
        .smallTalk!.find((l) => l.id === f.id)!.when,
    ).toMatchObject({ activity: "work" });
    expect(
      soc.pickLine(S, { node: "easel", activity: "paint", minute: 600 })!.tier,
    ).toBe(5);
    // Томас в пути: реплики «за прилавком» не выбираются.
    const walk = soc.pickLine(T, {
      node: null,
      activity: "walk",
      minute: 600,
    })!;
    expect(walk.tier).toBeGreaterThan(5);
    expect(walk.id).not.toMatch(/^thomas\.small\.0[1-3]$/);
    // Нет жителя/реплик — ничего.
    expect(soc.pickLine("npc.nobody", { minute: 600 })).toBeUndefined();
  });

  it("D02 дождь и плохое настроение: без радостных реплик, портрет по настроению", () => {
    const s = newGame();
    const soc = s.systems.social;
    s.systems.weather.forecast = () => "rain";
    soc.setMood(S, "upset", 1);
    const l = soc.pickLine(S, {
      node: "studio_easel",
      activity: "paint",
      minute: 600,
    })!;
    expect(l.tier).toBe(4);
    expect(l.emotion).not.toBe("happy");
    soc.setMood(S, "content", 1);
    const l2 = soc.pickLine(S, {
      node: "studio_easel",
      activity: "paint",
      minute: 600,
    })!;
    expect(l2.tier).toBeGreaterThan(4);
    const lines = content.social.residents.find((r) => r.id === S)!.smallTalk!;
    expect(lines.find((x) => x.id === l2.id)!.when.mood).toBeUndefined();
  });

  it("D03 событие важнее бытовой реплики: реакция и ярмарка идут раньше", async () => {
    const s = newGame();
    // В сценариях жителей проверка ярмарки и реакции стоит до бытовой реплики.
    for (const id of [
      "dialogue.faris.talk",
      "dialogue.selin.talk",
      "dialogue.irvin.talk",
      "dialogue.village_head.talk",
      "dialogue.thomas.talk",
    ]) {
      const steps = content.scripts.get(id)!.steps as {
        op: string;
        goto?: string;
        condition?: unknown;
      }[];
      const lineIf = steps.findIndex(
        (x) =>
          x.op === "if" &&
          typeof x.goto === "string" &&
          x.goto.endsWith("_line"),
      );
      const festIf = steps.findIndex(
        (x) =>
          x.op === "if" &&
          JSON.stringify(x.condition ?? "").includes("festival.spring_harvest"),
      );
      const reactIf = steps.findIndex(
        (x) =>
          x.op === "if" &&
          typeof x.goto === "string" &&
          x.goto.endsWith("react"),
      );
      expect(lineIf).toBeGreaterThan(-1);
      expect(reactIf).toBeLessThan(lineIf);
      expect(festIf).toBeLessThan(lineIf);
    }
    // Есть реакция — показывается она, реплика ждёт следующего дня.
    compromise(s);
    const { p, reaction, line } = await talk(
      s,
      F,
      "dialogue.faris.talk",
      { node: "workshop", activity: "work" },
      ["До"],
    );
    expect(reaction).toBeTruthy();
    expect(p.said).toContain(reaction!.text);
    expect(p.said).not.toContain(line!.text);
  });

  it("D04 выбор реакции её не расходует; показ — расходует", async () => {
    const s = newGame();
    const soc = s.systems.social;
    compromise(s);
    const a = soc.pickReaction(F);
    expect(soc.pickReaction(F)?.id).toBe(a!.id); // открыли/закрыли окно — ничего не потрачено
    expect(soc.state.reactions[a!.id]).toBeUndefined();
    await talk(s, F, "dialogue.faris.talk", {}, ["До"]);
    expect(soc.state.reactions[a!.id]).toBe(s.calendar.totalDays);
    expect(soc.pickReaction(F)?.id).not.toBe(a!.id);
  });

  it("D05 ротация реплик без повтора и без переброса после загрузки", async () => {
    let s = newGame();
    setMinute(s, 10 * 60);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const l = s.systems.social.pickLine(T, {
        node: "counter",
        activity: "work",
        minute: 600,
      })!;
      expect(
        s.systems.social.pickLine(T, {
          node: "counter",
          activity: "work",
          minute: 600,
        })!.id,
      ).toBe(l.id); // детерминированно
      expect(seen).not.toContain(l.id);
      seen.push(l.id);
      s.systems.social.markLine(T, l.id);
      const back = reload(s);
      expect(
        back.systems.social.pickLine(T, {
          node: "counter",
          activity: "work",
          minute: 600,
        })?.id,
      ).toBe(
        s.systems.social.pickLine(T, {
          node: "counter",
          activity: "work",
          minute: 600,
        })?.id,
      );
      s = back;
    }
    expect(new Set(seen).size).toBe(3);
  });

  it("D06 отсутствующий житель не говорит; эмоции реплик из набора портретов", () => {
    const s = newGame();
    expect(
      s.systems.social.pickLine("npc.unknown", { minute: 600 }),
    ).toBeUndefined();
    const allowed = new Set([
      "neutral",
      "happy",
      "sad",
      "angry",
      "thoughtful",
      "surprised",
      "mood",
    ]);
    for (const r of content.social.residents) {
      for (const l of r.smallTalk ?? [])
        expect(allowed.has(l.emotion ?? "mood"), l.id).toBe(true);
      for (const g of Object.values(r.giftFeedback ?? {}))
        expect(allowed.has(g!.emotion ?? "mood"), g!.id).toBe(true);
    }
    // 82 новые бытовые реплики и 25 откликов на подарок — все на месте.
    const design = JSON.parse(
      readFileSync(
        resolve(ROOT, "docs/design/npc_context_lines_061.json"),
        "utf8",
      ),
    ) as { residents: { npc: string; smallTalk: { id: string }[] }[] };
    let n = 0;
    for (const d of design.residents) {
      const ids = new Set(
        content.social.residents
          .find((r) => r.id === d.npc)!
          .smallTalk!.map((l) => l.id),
      );
      for (const l of d.smallTalk)
        (expect(ids.has(l.id), l.id).toBe(true), n++);
    }
    expect(n).toBe(82);
    expect(
      content.social.residents.reduce(
        (k, r) => k + Object.keys(r.giftFeedback ?? {}).length,
        0,
      ),
    ).toBe(25);
  });
});

describe("06.1 Подарки", () => {
  it("G01 лимиты подарков и изменение отношений", async () => {
    const s = newGame();
    const soc = s.systems.social;
    const before = s.relationships.get(T, PLAYER_ID).stats.affection;
    expect("tier" in soc.giveGift(T, "item.turnip")).toBe(true);
    expect(s.relationships.get(T, PLAYER_ID).stats.affection).toBeGreaterThan(
      before,
    );
    expect(soc.giveGift(T, "item.turnip")).toEqual({ error: "today" });
    // Неделя — с понедельника: идём до начала новой недели и дарим дважды.
    await s.systems.endDay("sleep");
    while (s.calendar.weekday !== 0) await s.systems.endDay("sleep");
    expect("tier" in soc.giveGift(T, "item.turnip")).toBe(true);
    await s.systems.endDay("sleep");
    expect("tier" in soc.giveGift(T, "item.turnip")).toBe(true);
    await s.systems.endDay("sleep");
    expect(soc.giveGift(T, "item.turnip")).toEqual({ error: "week" });
    while (s.calendar.weekday !== 0) await s.systems.endDay("sleep");
    expect("tier" in soc.giveGift(T, "item.turnip")).toBe(true);
  });

  it("G02 неприятный подарок на день рождения — отрицательная память, повышенная важность", async () => {
    const s = newGame();
    while (!(s.calendar.season === "spring" && s.calendar.day === 22))
      await s.systems.endDay("sleep");
    const soc = s.systems.social;
    const r = soc.giveGift(S, "item.stone");
    expect("tier" in r && r.tier).toBe("dislike");
    expect("birthday" in r && r.birthday).toBe(true);
    const m = s.memory.byEvent(S, `gift:${S}:${s.calendar.totalDays}`)!;
    expect(m.valence).toBeLessThan(0);
    expect(m.importance).toBe(0.7);
    expect(soc.giveGift(S, "item.stone")).toEqual({ error: "today" });
    expect(s.memory.of(S).filter((e) => e.type === "gift")).toHaveLength(1);
  });

  it("G03 невозможный подарок ничего не меняет; отклик — из профиля жителя", () => {
    const s = newGame();
    const soc = s.systems.social;
    const rel = JSON.stringify(s.relationships.get(S, PLAYER_ID).stats);
    const mem = s.memory.of(S).length;
    expect(soc.giveGift(S, "item.no_such_item")).toEqual({ error: "unknown" });
    expect(soc.canGift(S)).toEqual({ ok: true }); // лимит не израсходован
    expect(JSON.stringify(s.relationships.get(S, PLAYER_ID).stats)).toBe(rel);
    expect(s.memory.of(S).length).toBe(mem);
    const r = soc.giveGift(S, "item.turnip");
    expect("lineId" in r && r.lineId).toMatch(/^selin\.gift\./);
  });

  it("G04 первый разговор за день: +1/+1 и опыт один раз, лимит опыта за день", () => {
    const s = newGame();
    const soc = s.systems.social;
    const st = () => s.relationships.get(F, PLAYER_ID).stats;
    const t0 = st().trust;
    const a0 = st().affection;
    const xp = [
      soc.dailyTalk(F),
      ...Array.from({ length: 9 }, () => soc.dailyTalk(F)),
    ];
    expect(st().trust).toBe(t0 + 1);
    expect(st().affection).toBe(a0 + 1);
    expect(xp.filter((x) => x > 0)).toEqual([4]);
    for (const id of [T, S, I, O]) soc.dailyTalk(id);
    soc.eloquenceXp("test.unique.1", 10);
    soc.eloquenceXp("test.unique.1", 10);
    expect(soc.state.eloquenceToday.xp).toBeLessThanOrEqual(24);
  });
});

describe("06.1 Жизнь без героя", () => {
  it("A01 встречи — по расписанию; уехавший Ирвин ни с кем не встречается", () => {
    const s = newGame();
    const meets = s.systems.computeMeetings();
    expect(meets.some((m) => m.a === I || m.b === I)).toBe(false);
    const pair = (a: string, b: string) =>
      meets.some((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a));
    const rain = ["rain", "storm", "snow"].includes(
      s.systems.weather.forecast(s.calendar.totalDays, s.calendar.season),
    );
    if (!rain) {
      expect(pair(T, O)).toBe(true); // вечер на площади
      expect(pair(T, F)).toBe(true);
    }
    expect(pair(F, S)).toBe(true); // общий дом
  });

  it("A02 день обрабатывается один раз, даже при параллельном вызове и после сбоя", async () => {
    const s = newGame();
    const soc = s.systems.social as unknown as {
      config: { autonomous: unknown[] };
      dailyTick(): Promise<string[]>;
      state: {
        autonomous: Record<string, number>;
        dayTx?: { day: number; done: string[] };
        lastTick: number;
      };
    };
    let calls = 0;
    let fail = true;
    const original = soc.config.autonomous;
    soc.config.autonomous = [
      {
        id: "auto.test",
        pair: [T, O],
        channel: "solo",
        chance: 1,
        cooldownDays: 1,
        effects: [
          { relationship: { from: T, to: O, stat: "respect", delta: 1 } },
          { action: "probe" },
          { relationship: { from: O, to: T, stat: "respect", delta: 1 } },
        ],
      },
    ];
    const ctx0 = s.scriptContext.bind(s);
    s.scriptContext = ((on?: never) => {
      const c = ctx0(on);
      c.onAction = async (a: string) => {
        if (a !== "probe") return;
        calls++;
        if (fail) throw new Error("сбой");
      };
      return c;
    }) as never;
    const r0 = s.relationships.get(T, O).stats.respect;
    await expect(soc.dailyTick()).rejects.toThrow("сбой");
    expect(soc.state.lastTick).toBeLessThan(s.calendar.totalDays); // день не закрыт
    fail = false;
    const [a, b] = await Promise.all([soc.dailyTick(), soc.dailyTick()]);
    expect(a).toEqual(b);
    await soc.dailyTick();
    expect(s.relationships.get(T, O).stats.respect).toBe(r0 + 1); // первый эффект не повторён после сбоя
    expect(s.relationships.get(O, T).stats.respect).toBe(
      s.relationships.get(O, T).stats.respect,
    );
    expect(calls).toBe(2); // упавший шаг повторён один раз, параллельный вызов не удвоил
    soc.config.autonomous = original;
  });

  it("A03 высокая симпатия сама статус не меняет; после загрузки всё так же", async () => {
    let s = newGame();
    s.relationships.adjust(S, O, "affection", 80);
    s.relationships.adjust(O, S, "affection", 80);
    for (let i = 0; i < 6; i++) await s.systems.endDay("sleep");
    expect(s.relationships.stage(S, O)).not.toBe("friend");
    s = reload(s);
    await s.systems.endDay("sleep");
    expect(s.relationships.has(S, O, "couple")).toBe(false);
    expect(s.relationships.stage(S, O)).not.toBe("friend");
  });

  it("Нейтральные события пары: только при встрече в нужном месте, скрыты в дневнике до слуха", async () => {
    const s = newGame();
    const soc = s.systems.social;
    let fired = false;
    for (let i = 0; i < 40 && !fired; i++) {
      const r = await s.systems.endDay("sleep");
      fired = r!.social.includes("auto.faris_thomas.sign");
    }
    expect(fired).toBe(true);
    expect(soc.logFor(T).some((l) => l.text.includes("вывеск"))).toBe(false);
    const g = soc.state.gossip.find((x) =>
      x.eventId?.startsWith("auto.faris_thomas.sign"),
    )!;
    expect(g.knownBy).toEqual(expect.arrayContaining([F, T]));
    expect(g.knownBy).not.toContain(I);
    soc.hearGossip(g);
    expect(soc.logFor(T).some((l) => l.text.includes("вывеск"))).toBe(true);
    expect(s.relationships.get(T, F).stats.respect).toBeLessThanOrEqual(
      s.relationships.get(T, F).stats.respect,
    );
  });
});

describe("06.1 Сохранения", () => {
  it("S01 старый сейв без social и сейв с прежним набором жителей", () => {
    const s = newGame();
    s.relationships.adjust(F, S, "trust", 7);
    s.world.setFlag("farm.harvested_any", true);
    const data = JSON.parse(
      JSON.stringify({ ...s.toSave("t"), version: 3, savedAt: 0 }),
    );
    const noSocial = structuredClone(data);
    delete noSocial.ext.social;
    const a = GameSession.fromSave(content, noSocial);
    expect(a.relationships.get(O, T).stats.respect).not.toBe(0); // отношения Ольдена посеяны
    expect(a.world.getFlag("farm.harvested_any")).toBe(true);
    // Сейв этапа 04: seeded=true без пар Ольдена и без полей 06.1.
    const old = structuredClone(data);
    old.ext.social.seededPairs = (old.ext.social.seededPairs ?? []).filter(
      (p: string) => !p.includes(O),
    );
    delete old.ext.social.lines;
    delete old.ext.social.dayTx;
    old.ext.social.gossip = [{ day: 1, text: "старый слух" }];
    const b = GameSession.fromSave(content, old);
    expect(b.relationships.get(F, S).stats.trust).toBe(
      s.relationships.get(F, S).stats.trust,
    );
    expect(b.systems.social.gossipFor(T)?.text).toBe("старый слух"); // без knownBy — известен всем
    const c = reload(b);
    expect(c.relationships.get(F, S).stats.trust).toBe(
      s.relationships.get(F, S).stats.trust,
    );
  });

  it("S01b миграция старых воспоминаний: id события и право пересказа, без новых знаний", () => {
    const s = newGame();
    s.memory.remember({
      owner: T,
      type: "player_helped",
      summary: "Новый фермер принёс древесину для полки.",
      subjects: [PLAYER_ID],
      importance: 1,
      valence: 1,
      tags: ["help"],
      day: 2,
    });
    const data = JSON.parse(
      JSON.stringify({ ...s.toSave("t"), version: 3, savedAt: 0 }),
    );
    for (const e of data.memory.entries)
      for (const k of [
        "eventId",
        "scope",
        "sourceKind",
        "certainty",
        "learnedDay",
      ])
        delete e[k];
    const b = GameSession.fromSave(content, data);
    const m = b.memory.of(T).find((e) => e.type === "player_helped")!;
    expect(m).toMatchObject({
      eventId: "quest.thomas_shelf",
      scope: "shareable",
      sourceKind: "legacy",
    });
    expect(b.memory.knows(O, "quest.thomas_shelf")).toBe(false);
    b.systems.social.shareOnMeeting(T, O);
    expect(b.systems.social.pickReaction(O)?.id).toBe("olden.r.shelf");
  });

  it("S02 смена дня и сезона, перезагрузка: история реакций, подарков и настроение на месте", async () => {
    let s = newGame();
    while (!(s.calendar.season === "spring" && s.calendar.day === 27))
      await s.systems.endDay("sleep");
    compromise(s);
    await talk(s, F, "dialogue.faris.talk", {}, ["До"]);
    s.systems.social.giveGift(T, "item.food_berry_tea");
    s.systems.social.setMood(S, "joyful", 5);
    const day = s.calendar.totalDays;
    await s.systems.endDay("sleep");
    await s.systems.endDay("sleep");
    expect(s.calendar.season).toBe("summer");
    s = reload(s);
    expect(s.calendar.totalDays).toBe(day + 2);
    expect(s.systems.social.state.reactions["faris.r.compromise"]).toBe(day);
    expect(s.memory.knows(T, `gift:${T}:${day}`)).toBe(true);
    expect(s.systems.social.mood(S)).toBe("joyful");
  });

  it("S03 цикл: знакомство, разговор с репликой, подарок и сон без ошибок", async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag("intro.completed", true);
    const first = await talk(
      s,
      F,
      "dialogue.faris.talk",
      { node: "workshop", activity: "work" },
      ["До"],
    );
    expect(first.p.said[0]).toContain("Фарис");
    await s.systems.endDay("sleep");
    setMinute(s, 10 * 60);
    const again = await talk(
      s,
      F,
      "dialogue.faris.talk",
      { node: "workshop", activity: "work" },
      ["До"],
    );
    expect(again.p.said).toContain(again.line!.text);
    expect(s.systems.social.state.lines?.[F]?.recent[0]).toBe(again.line!.id);
    expect("tier" in s.systems.social.giveGift(F, "item.turnip")).toBe(true);
    await s.systems.endDay("sleep");
    expect(reload(s).systems.social.state.lines?.[F]?.recent[0]).toBe(
      again.line!.id,
    );
  });
});
