import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { evaluateQuest } from '../src/systems/QuestSystem';
import { ROOT } from './helpers';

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

function presenter() {
  const said: string[] = [];
  const noop = () => undefined;
  const p = {
    begin: noop, end: noop, background: noop, illustration: noop, hide: noop, outfit: noop, music: noop, show: noop, emotion: noop,
    async say(_w: string | null, text: string) {
      said.push(text);
    },
    async choice(_p: string | undefined, options: ChoiceView[]) {
      return options[0].index;
    },
  };
  return Object.assign(p as unknown as ScriptPresenter, { said });
}

const PATHS = [
  ['earth', 'thomas', 'quest.path.earth'],
  ['forest', 'selin', 'quest.path.forest'],
  ['craft', 'faris', 'quest.path.craft'],
  ['people', 'olden', 'quest.path.people'],
] as const;

describe('гость пути на второй день (0.7.12)', () => {
  for (const [path, guest, quest] of PATHS) {
    it(`${path}: на день 1 гостя нет, на день 2 приходит ${guest}, задание открывается, сцена идёт до конца`, async () => {
      const s = GameSession.newGame(content, profile);
      s.world.setFlag('path.main', path);
      const at = (m: number) => s.systems.events.pendingScene('map.farm', m, () => false, 'sunny');
      expect(at(9 * 60)?.id ?? '').not.toContain(`guest_${guest}`);
      s.calendar.advanceDay();
      const scene = at(9 * 60)!;
      expect(scene.id).toBe(`enc:enc.guest_${guest}`);
      const p = presenter();
      await new ScriptRunner(content.scripts).run(scene.script, p, s.scriptContext());
      expect(p.said.length).toBeGreaterThanOrEqual(6);
      expect(p.said.join(' ')).not.toMatch(/\{g:|\{player/);
      expect(s.world.getFlag(`guest.${guest}.came`)).toBe(true);
      s.systems.updateQuests();
      expect(s.systems.activeQuests).toContain(quest);
      // Чужой гость не приходит.
      for (const [, other] of PATHS) if (other !== guest) expect(at(9 * 60)?.id ?? '').not.toContain(`guest_${other}`);
    });
  }

  it('круг гостей: после Томаса (Земля) Селин не раньше чем через 7 дней и только после порога, или через 14 в любом случае', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('path.main', 'earth');
    s.calendar.advanceDay();
    const at = () => s.systems.events.pendingScene('map.farm', 9 * 60, () => false, 'sunny')?.id ?? '';
    const scene = s.systems.events.pendingScene('map.farm', 9 * 60, () => false, 'sunny')!;
    s.systems.events.markScene(scene.id);
    await new ScriptRunner(content.scripts).run(scene.script, presenter(), s.scriptContext());
    expect(s.world.getFlag('guest.thomas.day')).toBe(2);
    for (let d = 0; d < 7; d++) s.calendar.advanceDay();
    expect(at()).not.toContain('guest_selin');
    s.world.setFlag('path.earth.tier1', true);
    expect(at()).toContain('guest_selin');
    s.world.setFlag('path.earth.tier1', false);
    for (let d = 0; d < 7; d++) s.calendar.advanceDay();
    expect(at()).toContain('guest_selin');
    expect(at()).not.toContain('guest_faris');
  });

  it('Томас оставляет ящик: три сорта семян в сумке', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('path.main', 'earth');
    s.calendar.advanceDay();
    await new ScriptRunner(content.scripts).run('dialogue.guest.thomas', presenter(), s.scriptContext());
    expect(s.inventory.count('item.seeds_turnip')).toBeGreaterThanOrEqual(5);
    expect(s.inventory.count('item.seeds_radish')).toBeGreaterThanOrEqual(5);
  });

  it('Фарис: сдать можно только после пяти камней; после сдачи открыт ярус I', async () => {
    const s = GameSession.newGame(content, profile);
    const q = content.quests.find((x) => x.id === 'quest.path.craft')!;
    s.world.setFlag('guest.faris.came', true);
    s.systems.updateQuests();
    s.inventory.add('item.quartz', 1);
    const open = () => evaluateQuest(q, (k) => s.world.getFlag(k), s.systems.check).objectives.filter((o) => !o.done).map((o) => o.id);
    expect(open()).toEqual(['rocks', 'bring']);
    s.world.setFlag('stats.rocks_broken', 5);
    expect(open()).toEqual(['bring']);
    s.world.setFlag('path.craft.delivered', true);
    await new ScriptRunner(content.scripts).run('dialogue.guest.faris.done', presenter(), s.scriptContext());
    s.systems.updateQuests();
    expect(s.systems.quests.isCompleted('quest.path.craft')).toBe(true);
    expect(s.world.getFlag('path.craft.tier1')).toBe(true);
  });

  it('Селин: три цвета запоминаются', async () => {
    const s = GameSession.newGame(content, profile);
    const p = presenter();
    await new ScriptRunner(content.scripts).run('dialogue.guest.selin.done', p, s.scriptContext());
    expect(s.world.getFlag('selin.color.1')).toBeTruthy();
    expect(s.world.getFlag('selin.color.3')).toBeTruthy();
    expect(s.world.getFlag('path.forest.tier1')).toBe(true);
    expect(p.said.join(' ')).toContain('Принесла');
  });
});
