import { describe, expect, it } from 'vitest';
import { floorKind, gateOpen, generateFloor, isGuardianFloor, isMemoryFloor, ladderUnderRock, stratumOf, type FloorPlan } from '../src/combat/FloorGen';

const RULES = { families: [['mob.rootgrub', 4], ['mob.dustmouse', 3], ['mob.claywarden', 2], ['mob.mouldling', 1]] as [string, number][], ores: [['item.copper_ore', 0.18], ['item.clay', 0.12]] as [string, number][] };

function reachable(p: FloorPlan): Set<number> {
  const seen = new Set<number>([p.entry.y * p.w + p.entry.x]);
  const st = [...seen];
  while (st.length) {
    const i = st.pop()!;
    const x = i % p.w;
    const y = (i / p.w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const j = (y + dy) * p.w + x + dx;
      if (p.cells[j] && !seen.has(j)) {
        seen.add(j);
        st.push(j);
      }
    }
  }
  return seen;
}

describe('0.7.16: этажи Корней', () => {
  it('ярусы по 111, стражи на 111/222/…/666, памятки каждые 11', () => {
    expect(stratumOf(1)).toBe(1);
    expect(stratumOf(111)).toBe(1);
    expect(stratumOf(112)).toBe(2);
    expect(stratumOf(666)).toBe(6);
    expect(isGuardianFloor(666)).toBe(true);
    expect(isGuardianFloor(660)).toBe(false);
    expect(isMemoryFloor(11)).toBe(true);
    expect(isMemoryFloor(111)).toBe(false);
    expect(isMemoryFloor(121)).toBe(true);
  });

  it('этажи разного размера: есть лазы, пещеры, залы и особые', () => {
    const kinds = new Map<string, number>();
    const sizes: number[] = [];
    for (let f = 1; f <= 300; f++) {
      const k = floorKind(42, f);
      kinds.set(k.kind, (kinds.get(k.kind) ?? 0) + 1);
      sizes.push(k.w * k.h);
    }
    for (const k of ['crawl', 'cave', 'hall', 'special', 'memory', 'guardian']) expect(kinds.get(k) ?? 0).toBeGreaterThan(0);
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThan(8);
  });

  it('один и тот же этаж всегда одинаков; соседние — разные', () => {
    const a = generateFloor(7, 25, RULES);
    const b = generateFloor(7, 25, RULES);
    expect([...a.cells]).toEqual([...b.cells]);
    expect(a.rocks).toEqual(b.rocks);
    const c = generateFloor(7, 26, RULES);
    expect(c.w * c.h === a.w * a.h && [...c.cells].join() === [...a.cells].join()).toBe(false);
  });

  it('всё проходимо: каждый камень, враг, сундук и лестница достижимы от входа', () => {
    for (let f = 1; f <= 120; f++) {
      const p = generateFloor(99, f, RULES);
      const ok = reachable(p);
      const total = p.cells.reduce((n, v) => n + v, 0);
      expect(ok.size).toBe(total);
      for (const o of [...p.rocks, ...p.enemies, ...p.chests, ...(p.ladder ? [p.ladder] : []), ...(p.memoryStone ? [p.memoryStone] : [])]) expect(ok.has(o.y * p.w + o.x)).toBe(true);
      // Без камней выход виден сразу.
      if (p.kind !== 'guardian' && p.rocks.length === 0) expect(p.ladder).not.toBeNull();
    }
  });

  it('памятка: камень и лестница сразу; страж: лестницы нет до победы', () => {
    const m = generateFloor(1, 22, RULES);
    expect(m.kind).toBe('memory');
    expect(m.memoryStone).not.toBeNull();
    expect(m.ladder).not.toBeNull();
    const g = generateFloor(1, 222, RULES);
    expect(g.kind).toBe('guardian');
    expect(g.ladder).toBeNull();
  });

  it('лестница под камнем: последний камень — всегда она', () => {
    expect(ladderUnderRock(10, 10, 0.99)).toBe(true);
    expect(ladderUnderRock(1, 30, 0.5)).toBe(false);
    // В среднем лестница находится, не разбив все камни.
    let sum = 0;
    for (let s = 0; s < 200; s++) {
      let broken = 0;
      let x = s * 9301 + 49297;
      do {
        broken++;
        x = (x * 9301 + 49297) % 233280;
      } while (!ladderUnderRock(broken, 30, x / 233280));
      sum += broken;
    }
    expect(sum / 200).toBeLessThan(25);
  });

  it('двери к стражу: открыты, только когда все четыре чаши полны', () => {
    expect(gateOpen([{ need: 10, given: 10 }, { need: 1, given: 1 }, { need: 15, given: 15 }, { need: 1, given: 1 }])).toBe(true);
    expect(gateOpen([{ need: 10, given: 9 }, { need: 1, given: 1 }, { need: 15, given: 15 }, { need: 1, given: 1 }])).toBe(false);
  });
});
