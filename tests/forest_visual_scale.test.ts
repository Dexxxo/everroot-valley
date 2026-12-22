import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, readJson } from './helpers';

const assets = readJson('data/assets.json').assets;
describe('Нативный масштаб леса', () => {
  it.each([
    ['veg.tree_oak', 96, 96, 4, 384, 96],
    ['veg.tree_blossom', 88, 96, 4, 352, 96],
    ['veg.tree_pine', 72, 96, 4, 288, 96],
    ['veg.tree_lifecycle', 64, 64, 16, 256, 256],
  ] as const)('%s: согласованный размер PNG и кадра', (id, fw, fh, frames, w, h) => {
    const a = assets.find((entry: any) => entry.id === id);
    expect(a).toBeDefined();
    expect([a.frameWidth, a.frameHeight, a.frames, a.width, a.height]).toEqual([fw, fh, frames, w, h]);
    expect(a.anchor).toEqual([0.5, 1]);
    expect(a.filter).toBe('nearest');
    const file = readFileSync(resolve(ROOT, 'public', a.path));
    expect(file.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([w, h]);
  });
});
