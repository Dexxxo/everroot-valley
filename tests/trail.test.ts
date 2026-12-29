import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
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


describe('0.7.14: «Тропа к мельнице» с Ольденом', () => {
  it('Ольден приходит на день 16 (или 10 при дружбе), задание идёт: 30 древесины, три утра, тропа расчищена', async () => {
    const s = GameSession.newGame(content, profile);
    // Гостя пути отметим, чтобы не мешал встрече.
    for (const g of ['thomas', 'selin', 'faris', 'olden']) s.world.setFlag(`guest.${g}.came`, true);
    const at = () => s.systems.events.pendingScene('map.farm', 9 * 60, () => false, 'sunny');
    while (s.calendar.totalDays < 10) s.calendar.advanceDay();
    expect(at()?.id ?? '').not.toContain('trail_olden');
    s.relationships.adjust('npc.village_head', 'player', 'affection', 25, s.calendar.totalDays);
    const scene = at()!;
    expect(scene.id).toBe('enc:enc.trail_olden');
    const runner = new ScriptRunner(content.scripts);
    const actions: string[] = [];
    const ctx = () =>
      s.scriptContext(async (a, args) => {
        actions.push(a);
        if (a === 'takeItem') s.inventory.remove((args as { item: string }).item, (args as { qty: number }).qty);
        if (a === 'work') {
          s.systems.stats.spend('energy', (args as { energy: number }).energy);
          s.clock.setMinute(s.clock.exactMinute + (args as { minutes: number }).minutes);
        }
      });
    await runner.run(scene.script, presenter(), ctx());
    expect(s.world.getFlag('trail.started')).toBe(true);
    s.systems.updateQuests();
    expect(s.systems.activeQuests).toContain('quest.trail');
    // Без древесины — только табличка.
    let p = presenter();
    await runner.run('dialogue.route.north', p, ctx());
    expect(p.said.join(' ')).toContain('Нужно 30');
    s.inventory.add('item.wood', 30);
    await runner.run('dialogue.route.north', presenter(), ctx());
    expect(s.world.getFlag('trail.wood_given')).toBe(true);
    expect(s.inventory.count('item.wood')).toBe(0);
    for (let day = 1; day <= 3; day++) {
      s.calendar.advanceDay();
      s.clock.startNewDay();
      s.systems.stats.fill('energy');
      s.clock.setMinute(9 * 60);
      await runner.run('dialogue.route.north', presenter(), ctx());
      expect(s.world.getFlag('trail.days')).toBe(day);
      // Второй раз за день — «на сегодня всё».
      p = presenter();
      await runner.run('dialogue.route.north', p, ctx());
      if (day < 3) expect(p.said.join(' ')).toContain('На сегодня');
    }
    expect(s.world.getFlag('trail.cleared')).toBe(true);
    expect(actions.filter((a) => a === 'work')).toHaveLength(3);
    s.systems.updateQuests();
    expect(s.systems.activeQuests).not.toContain('quest.trail');
  });

  it('после двух часов дня Ольдена у тропы нет', async () => {
    const s = GameSession.newGame(content, profile);
    s.world.setFlag('trail.started', true);
    s.world.setFlag('trail.wood_given', true);
    s.clock.setMinute(15 * 60);
    const p = presenter();
    await new ScriptRunner(content.scripts).run('dialogue.route.north', p, s.scriptContext());
    expect(p.said.join(' ')).toContain('по утрам');
    expect(s.world.getFlag('trail.days')).toBeFalsy();
  });
});
