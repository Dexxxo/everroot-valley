import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { waterCell, type WaterConfig, type WaterGrid } from '../src/world/WaterLayer';

const cfg = JSON.parse(readFileSync('public/data/water.json', 'utf8')) as WaterConfig;

/** Карта из строк: ~ вода, . трава, s песок. */
function grid(rows: string[]): WaterGrid {
  return {
    width: rows[0].length,
    height: rows.length,
    tileSize: 16,
    isWater: (x, y) => rows[y]?.[x] === '~',
    isSand: (x, y) => rows[y]?.[x] === 's',
  };
}

describe('новая вода (Q6): автотайлы', () => {
  const g = grid([
    '..........',
    '.~~~~~~~~.',
    '.~~~~~~~~.',
    '.~~~~~~~~.',
    '.~~~~~~~~.',
    '.~~~~~~~~.',
    'ssssssssss',
  ]);
  it('у берега — мелководье с маской суши (трава сверху и слева = N|W)', () => {
    const c = waterCell(cfg, g, 1, 1)!;
    expect(c.glint).toBe('shallow');
    expect(c.base).toBe(cfg.shoreGrass * cfg.columns + (1 | 8));
  });
  it('у песчаного берега — песчаный ряд', () => {
    const c = waterCell(cfg, g, 4, 5)!;
    expect(c.base).toBe(cfg.shoreSand * cfg.columns + 4);
  });
  it('середина — глубина; рядом с мелководьем — край глубины', () => {
    const mid = waterCell(cfg, g, 4, 3)!;
    expect(mid.glint).toBe('deep');
    const edge = waterCell(cfg, g, 2, 2)!;
    expect(Math.floor(edge.base / cfg.columns)).toBe(cfg.deepEdge);
    expect(edge.base % cfg.columns).toBe(1 | 8);
  });
  it('внутренний угол: суша только по диагонали', () => {
    const g2 = grid(['.~~', '~~~', '~~~']);
    const c = waterCell(cfg, g2, 1, 1)!;
    expect(c.corners).toEqual([cfg.inner[0] * cfg.columns + cfg.inner[1].grass[0]]);
  });
  it('на суше ничего', () => {
    expect(waterCell(cfg, g, 0, 0)).toBeNull();
  });
});
