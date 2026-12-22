import { describe, expect, it } from 'vitest';
import { WorldState } from '../src/core/WorldState';
import { activeParts, cleared, collectResourceDrop, hitResource, initialResource, restoreResource, rockFrame, resourceTool, treePartFrame, type ResourceState, type ResourcePart } from '../src/systems/ResourceLifecycle';

const opt = { origin: { x: 50, y: 70 }, log: { x: 82, y: 70, vertical: false }, bonusRoll: 0.01 };
const hit = (state: ResourceState, part: ResourcePart = 'root') => hitResource(state, part, resourceTool(state.kind), opt)!;
describe('Resource lifecycle', () => {
  it('oak falls on hit 5, then independent log and stump; rewards and cleared count only once', () => {
    let s = initialResource('oak');
    for (let i = 0; i < 4; i++) { const r = hit(s); expect(r.felled).toBe(false); s = r.state; }
    const falling = hit(s); expect(falling.felled).toBe(true);
    s = falling.state;
    expect(activeParts(s)).toEqual(['log', 'stump']);
    expect(s.drops).toEqual([]);
    expect(hitResource(s, 'root', resourceTool(s.kind), opt)).toBeNull();
    s = hit(hit(s, 'log').state, 'log').state;
    expect(s.drops[0].quantity).toBe(10);
    expect(cleared(s)).toBe(false);
    s = hit(hit(s, 'stump').state, 'stump').state;
    const last = hit(s, 'stump');
    expect(last.newlyCleared).toBe(true);
    expect(last.state.drops.map(d => d.quantity)).toEqual([10, 3]);
    expect(hitResource(last.state, 'stump', resourceTool(s.kind), opt)).toBeNull();
  });
  it('rock cracks, uses deterministic quartz, rejects inappropriate tools', () => {
    let s = initialResource('rockLarge');
    expect(hitResource(s, 'root', 'item.tool.axe', opt)).toBeNull();
    expect(rockFrame(s)).toBe(4);
    for (let i = 0; i < 3; i++) s = hit(s).state;
    expect(rockFrame(s)).toBe(6);
    s = hit(s).state;
    expect(s.drops.map(d => [d.item, d.quantity])).toEqual([['item.stone', 8], ['item.quartz', 2]]);
    expect(rockFrame(s)).toBe(7);
  });
  it('save and reload preserve felled tree and partially collected rewards', () => {
    let s = initialResource('pine');
    for (let i = 0; i < 4; i++) s = hit(s).state;
    expect(treePartFrame(s, 'log', true)).toBe(14);
    s = hit(hit(s, 'log').state, 'log').state;
    const world = new WorldState();
    const d = s.drops[0];
    expect(collectResourceDrop(s, d.id, (_, q) => q)).toBe(s);
    s = collectResourceDrop(s, d.id, () => 3);
    world.updateEntity('farm:tree', { data: { resource: s } });
    const copy = new WorldState();
    copy.deserialize(JSON.parse(JSON.stringify(world.serialize())));
    const loaded = restoreResource('pine', copy.getEntityOverride('farm:tree')?.data?.resource);
    expect(loaded).toEqual(s);
    expect(loaded.drops[0].quantity).toBe(3);
    expect(collectResourceDrop(loaded, d.id, () => 0).drops).toEqual([]);
    expect(activeParts(loaded)).toEqual(['stump']);
  });
  it('weeds, twigs and starter stumps yield their original rewards', () => {
    for (const [kind, n] of [['weed', 1], ['twig', 2], ['stump', 6]] as const) {
      const r = hit(initialResource(kind));
      expect(r.newlyCleared).toBe(true);
      expect(r.state.drops[0].quantity).toBe(n);
    }
  });
});
