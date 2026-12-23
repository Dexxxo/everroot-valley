/** 07.0, этап A (P0): фактическая поверхность под ногами. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EnvironmentalReactionSystem, resolveSurface } from '../src/systems/EnvironmentSystem';
import { ROOT } from './helpers';

const catalog = JSON.parse(readFileSync(resolve(ROOT, 'public/data/surfaces.json'), 'utf8'));

describe('Фактическая поверхность', () => {
  it('грядка важнее травы: сухая — земля, политая — влажная почва', () => {
    expect(resolveSurface({ base: 'tall_grass', soil: { watered: false } })).toBe('dirt');
    expect(resolveSurface({ base: 'grass', soil: { watered: true } })).toBe('wet_soil');
  });
  it('стерня не шуршит, снег только там, где он виден, дорожка остаётся дорожкой', () => {
    expect(resolveSurface({ base: 'tall_grass', cut: true })).toBe('grass');
    expect(resolveSurface({ base: 'grass', snowVisible: true })).toBe('snow');
    expect(resolveSurface({ base: 'stone', snowVisible: true })).toBe('stone');
    expect(resolveSurface({ base: 'grass', soil: { watered: false }, snowVisible: true })).toBe('dirt');
    expect(resolveSurface({ base: 'tall_grass' })).toBe('tall_grass');
  });
  it('на грядках никогда нет травинок', () => {
    const env = new EnvironmentalReactionSystem(catalog, () => 0);
    for (const s of ['dirt', 'wet_soil', 'grass', 'stone', 'snow']) expect(env.footstep(s, 0, 0, 0).particle).not.toBe('fx.grass_rustle');
    expect(env.footstep('tall_grass', 0, 0, 0).particle).toBe('fx.grass_rustle');
  });
});
