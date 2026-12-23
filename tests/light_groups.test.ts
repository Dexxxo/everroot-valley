import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { groupLevel, resolveLights, type LightGroupsConfig, type LightRule, type LightWorld } from '../src/systems/LightGroups';
import { ROOT } from './helpers';

const cfg = JSON.parse(readFileSync(resolve(ROOT, 'public/data/light_groups.json'), 'utf8')) as LightGroupsConfig;
const world = (o: Partial<LightWorld> & { nodes?: Record<string, string> } = {}): LightWorld => ({
  minute: 21 * 60,
  darkness: 0.8,
  npcNode: (id) => o.nodes?.[id],
  eventOpen: () => false,
  anyEvent: false,
  ...o,
});

describe('Группы света (свет по жизни города)', () => {
  it('днём ничего не горит', () => {
    expect(groupLevel({ kind: 'street' }, world({ darkness: 0 }))).toBe(0);
    expect(groupLevel({ kind: 'home', npcs: ['a'] }, world({ darkness: 0, nodes: { a: 'home' } }))).toBe(0);
  });

  it('окна дома — только когда житель дома и не спит', () => {
    const r: LightRule = { kind: 'home', npcs: ['npc.thomas'], until: '22:30' };
    expect(groupLevel(r, world({ nodes: { 'npc.thomas': 'home' } }))).toBe(1);
    expect(groupLevel(r, world({ nodes: { 'npc.thomas': 'plaza' } }))).toBe(0);
    expect(groupLevel(r, world({ minute: 23 * 60, nodes: { 'npc.thomas': 'home' } }))).toBe(0);
  });

  it('витрина гаснет после закрытия, но горит на выставке', () => {
    const r: LightRule = { kind: 'shop', open: '08:00', close: '19:30', event: 'ex' };
    expect(groupLevel(r, world({ minute: 19 * 60 }))).toBeGreaterThan(0);
    expect(groupLevel(r, world({ minute: 20 * 60 }))).toBe(0);
    expect(groupLevel(r, world({ minute: 20 * 60, eventOpen: (id) => id === 'ex' }))).toBe(1);
  });

  it('разные дома в 21:00 светятся по-разному; пустующие дома тёмные; фонари горят', () => {
    const anchors = (id: string) => ({ x: 100, y: 100, id });
    const lights = resolveLights(cfg, 'map.settlement', anchors, [{ id: 'l1', defId: 'entity.garden_lantern', x: 0, y: 0 }], world({ nodes: { 'npc.thomas': 'home', 'npc.faris': 'square', 'npc.selin': 'bench' } }));
    const on = (prefix: string) => lights.filter((l) => l.id.startsWith(prefix)).every((l) => l.level > 0);
    const off = (prefix: string) => lights.filter((l) => l.id.startsWith(prefix)).every((l) => l.level === 0);
    expect(on('lg:thomas.home')).toBe(true);
    expect(off('lg:arden.upper')).toBe(true);
    expect(off('lg:shop.vitrine')).toBe(true);
    expect(on('el:l1')).toBe(true);
    expect(cfg.groups.some((g) => /house_a|house_b/.test(g.anchor))).toBe(false);
  });
});
