/**
 * Этап 05.2: полировка земли — классификация тайлов, детерминированность вариаций,
 * отсутствие прозрачных тайлов в слое земли (чёрные квадраты), неизменность объектов карт.
 */
import { describe, expect, it } from 'vitest';
import { cellHash, groundKind, smoothNoise, toneTint } from '../src/world/GroundPolish';
import { readJson } from './helpers';

describe('Полировка земли', () => {
  it('классификация тайлов: трава, мягкие покрытия, вода, прозрачный декор', () => {
    expect(groundKind('grass_a')).toBe('grass');
    expect(groundKind('grass_overgrown')).toBe('grass');
    expect(groundKind('dirt')).toBe('soft');
    expect(groundKind('dirt_road')).toBe('soft');
    expect(groundKind('stone_path_b')).toBe('soft');
    expect(groundKind('water_deep')).toBe('water');
    expect(groundKind('flowers_pink')).toBe('overlay');
    expect(groundKind('pebbles')).toBe('overlay');
    expect(groundKind('fence_h')).toBe('other');
    expect(groundKind('tilled_soil')).toBe('other'); // грядки рисует FarmLayer — не трогаем
  });

  it('вариации детерминированы и плавны; тон не темнее 94 %', () => {
    expect(cellHash(5, 7)).toBe(cellHash(5, 7));
    expect(cellHash(5, 7)).not.toBe(cellHash(7, 5));
    const a = smoothNoise(10, 10);
    const b = smoothNoise(11, 10);
    expect(Math.abs(a - b)).toBeLessThan(0.35);
    for (let i = 0; i < 200; i++) {
      const t = toneTint(i * 3, i * 7);
      const g = (t >> 8) & 255;
      expect(g).toBeGreaterThanOrEqual(Math.floor(255 * 0.94));
      expect(t).toBeLessThanOrEqual(0xffffff);
    }
  });

  it('в слое земли уличных карт нет прозрачных декоративных тайлов (причина чёрных квадратов)', () => {
    const tileset = readJson('data/tilesets/farm_tileset.tsj');
    const names = new Map<number, string>(tileset.tiles.map((t: { id: number; type: string }) => [t.id, t.type]));
    for (const map of ['farm', 'settlement']) {
      const m = readJson(`data/maps/${map}.tmj`);
      const ground = m.layers.find((l: { name: string }) => l.name === 'Ground');
      const bad = (ground.data as number[]).filter((gid) => gid > 0 && groundKind(names.get(gid - 1) ?? '') === 'overlay');
      expect(bad, map).toHaveLength(0);
    }
  });

  it('у травы есть вариации: на ферме все 8 вариантов травы E1 пятнами (0.7.30)', () => {
    const tileset = readJson('data/tilesets/town_tileset.tsj');
    const ids = Object.fromEntries(tileset.tiles.map((t: { id: number; type: string }) => [t.type, t.id + 1]));
    const m = readJson('data/maps/farm.tmj');
    const ground = m.layers.find((l: { name: string }) => l.name === 'Ground').data as number[];
    const grass = Array.from({ length: 8 }, (_, i) => ids[`e1_grass_${i}`]);
    for (const g of grass) expect(ground.filter((x) => x === g).length).toBeGreaterThan(10);
    // Пятна, а не белый шум: светлые/средние/тёмные группы совпадают с соседом чаще случайного.
    const tone = (g: number) => { const i = grass.indexOf(g); return i < 0 ? -1 : i < 4 ? 0 : i < 6 ? 1 : 2; };
    let same = 0;
    let total = 0;
    for (let i = 1; i < ground.length; i++) {
      const a = tone(ground[i]), b = tone(ground[i - 1]);
      if (a < 0 || b < 0) continue;
      total++;
      if (a === b) same++;
    }
    expect(same / total).toBeGreaterThan(0.6);
  });

});
