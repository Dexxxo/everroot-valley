import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compassPoint, indexMap, nextHop, objectiveWhere, type CompassWorld, type MapIndexEntry, type TiledLike } from '../src/systems/QuestCompass';
import { currentGoalInfo } from '../src/systems/CurrentGoal';

const ROOT = resolve(__dirname, '..');
const json = (p: string) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
const content = json('public/data/content.json');
const entities = json('public/data/entities.json').entities as { id: string; name: string; interaction?: { transition?: { map: string } } }[];
const transitions: Record<string, string> = {};
for (const e of entities) if (e.interaction?.transition?.map) transitions[e.id] = e.interaction.transition.map;
const maps = new Map<string, MapIndexEntry>();
for (const [id, path] of Object.entries(content.maps as Record<string, string>)) {
  const m = indexMap(json(`public/data/${path}`) as TiledLike, transitions);
  expect(m.id).toBe(id);
  maps.set(id, m);
}
const world = (over: Partial<CompassWorld> = {}): CompassWorld => ({
  maps,
  playerMap: 'map.farm',
  player: { x: 260, y: 200 },
  minute: 10 * 60,
  npc: (id) => (id === 'npc.thomas' ? { name: 'Томас', map: 'map.shop', x: 112, y: 78, hidden: false, activity: 'за прилавком' } : undefined),
  liveEntities: () => maps.get('map.farm')!.objects.map((o) => ({ entity: o.entity, x: o.x, y: o.y })),
  sources: (item) => (item === 'item.wood' ? [{ entity: 'entity.twig', tool: 'топором' }, { entity: 'entity.tree_oak', tool: 'топором' }] : []),
  item: (id) => ({ name: id === 'item.wood' ? 'Древесина' : id }),
  entityName: (id) => entities.find((e) => e.id === id)?.name ?? id,
  farmCells: () => [],
  fieldSpot: { map: 'map.farm', x: 256, y: 248 },
  ...over,
});

describe('0.7.17: компас задания', () => {
  it('граф карт: выходы и двери связывают ферму, город, лавку, дом и лес', () => {
    expect(nextHop(maps, 'map.farm', 'map.shop')?.to).toBe('map.settlement');
    expect(nextHop(maps, 'map.settlement', 'map.shop')?.to).toBe('map.shop');
    expect(nextHop(maps, 'map.farmhouse', 'map.south_forest')?.to).toBe('map.farm');
    expect(nextHop(maps, 'map.shop', 'map.farmhouse')?.to).toBe('map.settlement');
  });

  it('житель на другой карте: стрелка к выходу, подпись — куда и через что', () => {
    const pt = compassPoint({ npc: 'npc.thomas' }, world())!;
    expect(pt.direct).toBe(false);
    expect(pt.label).toContain('Томас');
    expect(pt.label).toContain('через');
    expect(pt.note).toContain('за прилавком');
    // Выход фермы к городу — у восточного края.
    expect(pt.x).toBeGreaterThan(900);
  });

  it('житель дома: пояснение, когда выйдет', () => {
    const pt = compassPoint({ npc: 'npc.x' }, world({ npc: () => ({ name: 'Ольден', map: 'map.settlement', x: 816, y: 430, hidden: true, nextOut: 7 * 60 + 30 }) }))!;
    expect(pt.note).toBe('Ольден сейчас дома, выйдет около 7:30');
  });

  it('ресурс: ближайший источник здесь и как добыть', () => {
    const pt = compassPoint({ find: 'item.wood' }, world())!;
    expect(pt.direct).toBe(true);
    expect(pt.note).toMatch(/^Древесина: .*топором/);
  });

  it('ресурс без источников: только пояснение, без стрелки', () => {
    const pt = compassPoint({ find: 'item.turnip' }, world({ item: () => ({ name: 'Репа', crop: true }) }))!;
    expect(Number.isFinite(pt.x)).toBe(false);
    expect(pt.note).toContain('грядке');
  });

  it('предмет на карте: ящик продажи на ферме; фонтан из дома — через ферму', () => {
    expect(compassPoint({ entity: 'entity.shipping_bin', map: 'map.farm' }, world())!.direct).toBe(true);
    const f = compassPoint({ entity: 'entity.garden_fountain', map: 'map.settlement' }, world({ playerMap: 'map.farmhouse' }))!;
    expect(f.direct).toBe(false);
  });

  it('каждое «где» в заданиях указывает на то, что есть в мире', () => {
    const quests = json('public/data/quests.json').quests as Parameters<typeof objectiveWhere>[0][] & { id: string }[];
    const npcs = new Set((json('public/data/npcs.json').npcs as { id: string }[]).map((n) => n.id));
    for (const q of quests)
      for (const o of q.objectives) {
        const w = objectiveWhere(q, o.id);
        if (!w) continue;
        if ('npc' in w) expect(npcs.has(w.npc), `${q.id}/${o.id}`).toBe(true);
        if ('entity' in w) {
          const ids = Array.isArray(w.entity) ? w.entity : [w.entity];
          const m = maps.get(w.map ?? 'map.farm')!;
          expect(m.objects.some((x) => ids.includes(x.entity)) || m.edges.length > 0, `${q.id}/${o.id}`).toBe(true);
          expect(ids.every((id) => entities.some((e) => e.id === id)), `${q.id}/${o.id}`).toBe(true);
        }
        if ('zone' in w) expect([...maps.values()].some((m) => m.zones.some((z) => z.id === w.zone)), `${q.id}/${o.id}`).toBe(true);
        if ('map' in w && w.map) expect(maps.has(w.map), `${q.id}/${o.id}`).toBe(true);
      }
  });

  it('цель первого вечера ведёт к ключу под камнем', () => {
    const info = currentGoalInfo({ flag: (k) => k === 'prologue.eve', active: [], openObjective: () => undefined, firstDay: true, minute: 1200, unwateredCrops: 0, ripeCrops: 0 });
    expect(info?.where).toEqual({ zone: 'inspect.eve_key', map: 'map.farm', label: 'серый камень' });
  });
});
