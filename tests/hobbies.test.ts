/**
 * 07.0 G: увлечения — состояние в WorldState, переходы по таблице, отказ, механика не готова,
 * первый срез: Томас и огородные опыты.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { ScriptRunner, type ChoiceView, type ScriptPresenter } from '../src/systems/CutsceneSystem';
import { HobbySystem } from '../src/systems/HobbySystem';
import { PLAYER_ID } from '../src/systems/RelationshipSystem';
import { ROOT } from './helpers';

let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.female', favoriteActivity: 'farming' } as never;
const H = 'hobby.plants';
const SCRIPT = 'dialogue.hobby.plants.crates';

beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});

async function play(s: GameSession, picks: string[] = []) {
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
  } as unknown as ScriptPresenter;
  await new ScriptRunner(content.scripts).run(SCRIPT, p, s.scriptContext());
  return said;
}

describe('HobbySystem', () => {
  const mk = (ready = true) => {
    const flags = new Map<string, unknown>();
    return new HobbySystem([{ id: 'h', name: 'Т', mentor: 'npc.x', mechanicReady: ready, journal: { DISCOVERED: 'узнали' }, trial: { harvest: { crop: 'crop.turnip' } } }], {
      flag: (k) => flags.get(k),
      setFlag: (k, v) => flags.set(k, v),
    });
  };

  it('только переходы по таблице, без прыжков', () => {
    const h = mk();
    expect(h.state('h')).toBe('UNKNOWN');
    expect(h.advance('h', 'AVAILABLE')).toBe(false);
    expect(h.advance('h', 'INVITED')).toBe(false);
    expect(h.advance('h', 'DISCOVERED')).toBe(true);
    expect(h.advance('h', 'INVITED')).toBe(true);
    expect(h.advance('h', 'DISCOVERED')).toBe(true); // отказ возвращает назад
    expect(h.state('h')).toBe('DISCOVERED');
    expect(h.known()).toEqual([expect.objectContaining({ state: 'DISCOVERED', text: 'узнали' })]);
  });

  it('проба засчитывается нужным урожаем; без готовой механики приглашения нет', () => {
    const h = mk();
    h.advance('h', 'DISCOVERED');
    h.advance('h', 'INVITED');
    expect(h.onHarvest('crop.parsnip')).toEqual([]);
    expect(h.onHarvest('crop.turnip')).toEqual(['h']);
    expect(h.state('h')).toBe('TRIED');
    const lore = mk(false);
    lore.advance('h', 'DISCOVERED');
    expect(lore.advance('h', 'INVITED')).toBe(false);
  });
});

describe('Томас: огородные опыты', () => {
  it('ящики → согласие → урожай → рассказ → увлечение открыто, отношения растут', async () => {
    const s = GameSession.newGame(content, profile);
    const hob = s.systems.hobbies;
    // незнакомец: только описание, состояние не меняется
    await play(s);
    expect(hob.state(H)).toBe('UNKNOWN');
    s.world.setFlag('npc.thomas.met', true);
    // отказ: узнали, но не приглашены
    await play(s, ['Пока не до того']);
    expect(hob.state(H)).toBe('DISCOVERED');
    await play(s, ['Договорились']);
    expect(hob.state(H)).toBe('INVITED');
    hob.onHarvest('crop.turnip');
    expect(hob.state(H)).toBe('TRIED');
    const before = s.relationships.get('npc.thomas', PLAYER_ID).stats.respect;
    await play(s);
    expect(hob.state(H)).toBe('AVAILABLE');
    expect(s.relationships.get('npc.thomas', PLAYER_ID).stats.respect).toBeGreaterThan(before);
    expect(hob.known()[0].text).toMatch(/своим человеком/);
    // сохранение переживает
    const back = GameSession.fromSave(content, JSON.parse(JSON.stringify({ version: 1, savedAt: 0, ...s.toSave('t') })));
    expect(back.systems.hobbies.state(H)).toBe('AVAILABLE');
  });
});
