import { describe, expect, it } from 'vitest';
import { WorldState } from '../src/core/WorldState';
import { ScriptLibrary, ScriptRunner, type ScriptContext, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { MemorySystem } from '../src/systems/MemorySystem';
import { RelationshipSystem } from '../src/systems/RelationshipSystem';
import { ReputationSystem } from '../src/systems/ReputationSystem';
import { ArtGaps, GestureLibrary, type GestureLibraryData } from '../src/systems/SceneDirection';
import { readJson } from './helpers';

const gestures = new GestureLibrary(readJson('data/gestures.json') as GestureLibraryData);
const library = new ScriptLibrary();
library.add(readJson('data/dialogues/scene_pilot.json').scripts);

/** Презентер-хронометр: пишет каждое событие каналов по порядку; жест длится 1 «тик». */
function timeline(pickBy: (texts: string[]) => number) {
  const log: string[] = [];
  let busy = 0;
  const p: ScriptPresenter = {
    begin: () => {},
    end: () => void log.push('end'),
    background: () => {},
    illustration: () => {},
    show: (c, _s, e) => void log.push(`show:${c}:${e}`),
    hide: (c) => void log.push(`hide:${c}`),
    emotion: (c, e) => void log.push(`emo:${c}:${e}`),
    outfit: () => {},
    say: async (s, text) => void log.push(`say:${s}:${text.slice(0, 18)}`),
    choice: async (_p, opts) => opts[pickBy(opts.map((o) => o.text))].index,
    music: () => {},
    sfx: (a) => void log.push(`sfx:${a}`),
    wait: async () => {},
    fade: () => {},
    act: async (c, o) => {
      busy++;
      log.push(`act:${c}:${o.gesture}:start`);
      await Promise.resolve();
      log.push(`act:${c}:${o.gesture}:done`);
      busy--;
    },
    look: (c, at) => void log.push(`look:${c}:${at}`),
    pose: (c, pose) => void log.push(`pose:${c}:${pose}`),
    prop: (id, st) => void log.push(`prop:${id}:${st}`),
  };
  return { p, log, busy: () => busy };
}

function ctx(path = 'earth'): ScriptContext {
  const world = new WorldState();
  world.setFlag('path.main', path);
  return {
    world,
    relationships: new RelationshipSystem(),
    memory: new MemorySystem(),
    reputation: new ReputationSystem(),
    vars: { player: { name: 'Дима', gender: 'm' } },
    today: 1,
  };
}

describe('Библиотека жестов', () => {
  it('метки текста и фирменный жест приводятся к id жителя', () => {
    expect(gestures.normalize('npc.sandra', 'sig')).toBe('sandra.sun');
    expect(gestures.normalize('npc.renar', 'big')).toBe('talk_big');
    expect(gestures.has('npc.sandra', 'sandra.towel_point')).toBe(true);
    expect(gestures.has('npc.thomas', 'sandra.towel_point')).toBe(false);
  });

  it('нет клипа — запасной по цепочке; нет ничего — null (стойка, пробел в реестре)', () => {
    const only = (clips: string[]) => (c: string) => clips.includes(c);
    expect(gestures.resolve('npc.sandra', 'sandra.towel_point', only(['towel_point']))?.id).toBe('sandra.towel_point');
    const sub = gestures.resolve('npc.sandra', 'sandra.towel_point', only(['talk_still']))!;
    expect(sub.id).toBe('talk_still');
    expect(sub.substituted).toBe(true);
    expect(gestures.resolve('npc.sandra', 'sandra.towel_point', only([]))).toBeNull();
    // У Томаса «сортирует» — это его рабочий лист work: есть в игре уже сейчас.
    expect(gestures.resolve('npc.thomas', 'thomas.sort', only(['work']))?.def.clip).toBe('work');
  });

  it('живой разговор: спокойные почти не двигаются, громкие машут; один и тот же текст — один жест', () => {
    const lines = Array.from({ length: 60 }, (_, i) => `Реплика номер ${i}!`);
    const count = (who: string, g: string) => lines.filter((l) => gestures.autoTalk(who, l) === g).length;
    expect(count('npc.thomas', 'talk_big') + count('npc.thomas', 'talk_small')).toBe(0);
    expect(count('npc.faris', 'talk_big')).toBeGreaterThan(30);
    expect(gestures.autoTalk('npc.sandra', 'Солнце!')).toBe(gestures.autoTalk('npc.sandra', 'Солнце!'));
  });

  it('реестр пробелов копит повторы, а не дублирует записи', () => {
    const g = new ArtGaps();
    g.note({ kind: 'portrait', character: 'npc.sandra', wanted: 'default.tease', shown: 'только имя', where: 'x' });
    g.note({ kind: 'portrait', character: 'npc.sandra', wanted: 'default.tease', shown: 'только имя', where: 'x' });
    expect(g.list()).toHaveLength(1);
    expect(g.list()[0].count).toBe(2);
  });
});

describe('Пилот режиссуры: Сандра в кофейне', () => {
  for (const [first, second] of [[0, 0], [1, 1], [2, 2], [3, 3]]) {
    it(`ветки ${first + 1}/${second + 1}: каналы синхронны, чашка не исчезает раньше времени`, async () => {
      let n = 0;
      const t = timeline(() => (n++ === 0 ? first : second));
      const c = ctx();
      await new ScriptRunner(library).run('dialogue.pilot.sandra_cafe', t.p, c);
      const log = t.log;
      const at = (s: string) => log.findIndex((l) => l.startsWith(s));
      // Чашка появляется до того, как Сандра начинает лить; пена — только когда налила.
      expect(at('prop:prop.cafe.cup:empty')).toBeLessThan(at('act:npc.sandra:sandra.pour:start'));
      expect(at('act:npc.sandra:sandra.pour:done')).toBeLessThan(at('prop:prop.cafe.cup:foam'));
      // Предмет не убирается сценой: его уберёт сцена мира в конце (stage.end).
      expect(log.some((l) => l === 'prop:prop.cafe.cup:null')).toBe(false);
      // Жест без wait не держит реплику: жест стартует раньше своей фразы.
      expect(at('act:npc.sandra:sandra.towel_point:start')).toBeLessThan(at('say:npc.sandra:Я кричала'));
      // Мягкий ответ сажает её (поза портрета seated) и возвращает в основную позу до следующей темы.
      if (first === 2) expect(at('pose:npc.sandra:seated')).toBeLessThan(at('pose:npc.sandra:default'));
      // Шутка: смех тела и радость обоих портретов — одновременно, до её реплики.
      if (first === 1) expect(Math.max(at('act:npc.sandra:sandra.laugh_head_back:start'), at('emo:npc.sandra:happy'), at('emo:player:happy'))).toBeLessThan(at('say:npc.sandra:Внутренне'));
      expect(c.world.getFlag('npc.sandra.met')).toBe(true);
      expect(t.busy()).toBe(0);
    });
  }

  it('все жесты пилота описаны у Сандры или в общей библиотеке', () => {
    const steps = library.get('dialogue.pilot.sandra_cafe').steps.flatMap((s) => (s.op === 'parallel' ? s.steps : [s]));
    for (const s of steps) if (s.op === 'act') expect(gestures.has(s.character, s.gesture), s.gesture).toBe(true);
  });

  it('путь «Люди» добавляет её строку об Ольдене', async () => {
    const t = timeline(() => 0);
    await new ScriptRunner(library).run('dialogue.pilot.sandra_cafe', t.p, ctx('people'));
    expect(t.log.some((l) => l.startsWith('say:npc.sandra:Ольден сказал'))).toBe(true);
  });
});
