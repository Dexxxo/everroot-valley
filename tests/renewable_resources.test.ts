import { describe, expect, it } from 'vitest';
import { WorldState } from '../src/core/WorldState';
import { WorldObjectLifecycle, warmGrowthDays, type WorldObjectsConfig } from '../src/systems/WorldObjectLifecycle';
import farming from '../public/data/farming.json';

const config = farming.worldObjects as WorldObjectsConfig;
const M = 'map.farm';
const OAK = 'entity.tree_oak';
const PINE = 'entity.tree_pine';
const SEED = 'item.sapling_oak';
function setup(world = new WorldState()) {
  return new WorldObjectLifecycle(config, world, { rewards: () => [{ item: 'item.fiber', qty: 1 }], seed: () => 42 });
}
describe('Возобновляемая ферма', () => {
  it('саженец расходуется только на доступном месте фермы; повтор и теснота исключены', () => {
    const f = setup(); let stock = 2;
    const plant = (x: number, map = M, day = 1, free = true) => f.plantTree(SEED, map, x, 100, day, () => free, () => stock > 0 ? (--stock, true) : false);
    expect(plant(20, 'map.settlement')).toBeNull();
    expect(plant(20, M, 85)).toBeNull();
    expect(plant(20, M, 1, false)).toBeNull();
    expect(stock).toBe(2);
    expect(plant(100)?.entity).toBe(OAK);
    expect(plant(110)).toBeNull();
    expect(stock).toBe(1);
    const second = plant(140);
    expect(second?.id).not.toBe(f.plantedTrees(M)[0].id);
    expect(plant(180)).toBeNull();
  });
  it('три стадии роста, зимняя пауза и восстановление из сейва', () => {
    const w = new WorldState(); const f = setup(w);
    const p = f.plantTree(SEED, M, 100, 100, 82, () => true, () => true)!;
    expect(f.growthStage(p.id, 82)).toBe('seedling');
    expect(warmGrowthDays(82, 113, 12)).toBe(3);
    expect(f.growthStage(p.id, 113)).toBe('seedling');
    expect(f.growthStage(p.id, 114)).toBe('sapling');
    const copy = new WorldState(); copy.deserialize(JSON.parse(JSON.stringify(w.serialize())));
    const saved = setup(copy);
    expect(saved.plantedTrees(M)).toEqual([p]);
    expect(saved.growthStage(p.id, 122)).toBe('mature');
    expect(saved.hitTree(p.id, OAK, p.x, p.y, () => 'right', 'spring', 113).kind).toBe('none');
    expect(saved.hitTree(p.id, OAK, p.x, p.y, () => 'right', 'spring', 122).kind).toBe('damaged');
  });
  it('молодой саженец возвращается один раз, место можно использовать повторно', () => {
    const f = setup();
    const t = f.plantTree(SEED, M, 100, 100, 1, () => true, () => true)!;
    expect(f.removeYoung(t.id, 2)?.item).toBe(SEED);
    expect(f.removeYoung(t.id, 2)).toBeNull();
    expect(f.pickups(M)).toHaveLength(1);
    const next = f.plantTree(SEED, M, 100, 100, 2, () => true, () => true)!;
    expect(next.id).not.toBe(t.id);
  });
  it('выращенная сосна даёт дрова и один новый саженец', () => {
    const f = setup();
    const t = f.plantTree('item.sapling_pine', M, 100, 100, 1, () => true, () => true)!;
    expect(f.growthStage(t.id, 10)).toBe('sapling');
    expect(f.growthStage(t.id, 11)).toBe('mature');
    for (let i = 0; i < 4; i++) f.hitTree(t.id, PINE, t.x, t.y, () => 'right', 'spring', 11);
    for (let i = 0; i < 2; i++) f.hitPart(t.id, PINE, 'log', t.x, t.y, M);
    expect(f.pickups(M).map(p => [p.item, p.qty])).toEqual([['item.wood', 8], ['item.sapling_pine', 1]]);
    expect(f.hitPart(t.id, PINE, 'log', t.x, t.y, M).kind).toBe('none');
    expect(f.pickups(M)).toHaveLength(2);
  });
  it('сорняк восстанавливается только после 7 тёплых дней, без старой добычи и на свободном месте', () => {
    const f = setup();
    f.hitResource('weed', 'entity.weeds', 50, 50, M, 2, 82);
    expect(f.canRegrowWeed('weed', 117)).toBe(false); // fibre still lies on the ground
    f.collect('weed#item.fiber', () => 0);
    expect(f.canRegrowWeed('weed', 116)).toBe(false);
    expect(f.canRegrowWeed('weed', 117)).toBe(true);
    expect(f.regrowWeed('weed', 117, () => false)).toBe(false);
    expect(f.regrowWeed('weed', 117, () => true)).toBe(true);
    expect(f.regrowWeed('weed', 117, () => true)).toBe(false);
    expect(f.hitResource('weed', 'entity.weeds', 50, 50, M, 0, 117).kind).toBe('broken');
    expect(f.pickups(M)).toHaveLength(1);
  });
  it('старые сейвы получают отсрочку восстановления', () => {
    const w = new WorldState(); w.updateEntity('oldweed', { removed: true });
    const f = setup(w);
    f.scheduleOldWeed('oldweed', 2);
    f.scheduleOldWeed('oldweed', 5);
    expect(f.canRegrowWeed('oldweed', 8)).toBe(false);
    expect(f.canRegrowWeed('oldweed', 9)).toBe(true);
  });
});
