import type { Box } from "../data/types";
import type { CollisionSystem } from "./CollisionSystem";

/**
 * Навигация для автоматического подхода (игрок и будущие NPC).
 * A* по сетке 8×8 px с учётом размера коллайдера персонажа; 8 направлений,
 * диагональ запрещена, если любая из соседних ортогональных клеток занята —
 * персонаж не «срезает» непроходимые углы. Путь сглаживается проверкой прямой видимости.
 */
export interface Point {
  x: number;
  y: number;
}

export class NavigationSystem {
  readonly cols: number;
  readonly rows: number;
  private cache: Int8Array;
  /** Растёт при каждом изменении препятствий (мебель, срубленное дерево). */
  version = 0;

  constructor(
    private readonly collisions: CollisionSystem,
    private readonly colliderAt: (x: number, y: number) => Box,
    readonly cell = 8,
    /** Запас от препятствий при прокладке пути, px: персонаж не «чиркает» углы. */
    readonly margin = 1,
  ) {
    this.cols = Math.ceil(collisions.pixelWidth / cell);
    this.rows = Math.ceil(collisions.pixelHeight / cell);
    this.cache = new Int8Array(this.cols * this.rows).fill(-1);
  }

  /** Сбросить кеш проходимости после изменения препятствий. */
  invalidate(): void {
    this.cache.fill(-1);
    this.version++;
  }

  cellCenter(cx: number, cy: number): Point {
    return { x: (cx + 0.5) * this.cell, y: (cy + 0.5) * this.cell };
  }

  cellOf(p: Point): [number, number] {
    return [Math.floor(p.x / this.cell), Math.floor(p.y / this.cell)];
  }

  walkable(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return false;
    const i = cy * this.cols + cx;
    if (this.cache[i] === -1) {
      const c = this.cellCenter(cx, cy);
      this.cache[i] = this.collisions.isBlocked(this.inflated(c.x, c.y))
        ? 1
        : 0;
    }
    return this.cache[i] === 0;
  }

  /** Можно ли стоять в точке (точная проверка коллайдера). */
  canStand(p: Point): boolean {
    return !this.collisions.isBlocked(this.colliderAt(p.x, p.y));
  }

  private inflated(x: number, y: number): Box {
    const b = this.colliderAt(x, y);
    return {
      x: b.x - this.margin,
      y: b.y - this.margin,
      w: b.w + this.margin * 2,
      h: b.h + this.margin * 2,
    };
  }

  /**
   * Пройти по прямой от a до b, не задевая препятствий (коллайдер с запасом).
   * Конечная точка проверяется без запаса — к объектам можно подойти вплотную.
   */
  hasLineOfSight(a: Point, b: Point): boolean {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / 2));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const blocked =
        i === steps || i === 1
          ? !this.canStand({ x, y })
          : this.collisions.isBlocked(this.inflated(x, y));
      if (blocked) return false;
    }
    return true;
  }

  /** Ближайшая проходимая клетка к точке (для щелчка по препятствию). */
  nearestWalkable(p: Point, maxRadius = 3): [number, number] | null {
    const [cx, cy] = this.cellOf(p);
    if (this.walkable(cx, cy)) return [cx, cy];
    for (let r = 1; r <= maxRadius; r++) {
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (
            Math.max(Math.abs(dx), Math.abs(dy)) !== r ||
            !this.walkable(cx + dx, cy + dy)
          )
            continue;
          const c = this.cellCenter(cx + dx, cy + dy);
          const d = Math.hypot(c.x - p.x, c.y - p.y);
          if (d < bestD) {
            bestD = d;
            best = [cx + dx, cy + dy];
          }
        }
      if (best) return best;
    }
    return null;
  }

  /**
   * Найти путь. Возвращает список точек (без стартовой) или null, если цель недостижима.
   * Последняя точка — точная цель, если в ней можно стоять.
   */
  findPath(from: Point, to: Point, maxNodes = 12000): Point[] | null {
    if (this.hasLineOfSight(from, to)) return [to];
    let start = this.cellOf(from);
    if (!this.walkable(start[0], start[1])) {
      const near = this.nearestWalkable(from, 2);
      if (!near) return null;
      start = near;
    }
    const goal = this.nearestWalkable(to, 3);
    if (!goal) return null;
    const { cols } = this;
    const key = (x: number, y: number) => y * cols + x;
    const gScore = new Map<number, number>([[key(start[0], start[1]), 0]]);
    const came = new Map<number, number>();
    const open = new MinHeap();
    const h = (x: number, y: number) => {
      const dx = Math.abs(x - goal[0]);
      const dy = Math.abs(y - goal[1]);
      return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    };
    open.push(key(start[0], start[1]), h(start[0], start[1]));
    const closed = new Set<number>();
    const goalKey = key(goal[0], goal[1]);
    let expanded = 0;
    while (open.size) {
      const cur = open.pop()!;
      if (cur === goalKey) {
        const cells: [number, number][] = [];
        let k: number | undefined = cur;
        while (k !== undefined) {
          cells.push([k % cols, Math.floor(k / cols)]);
          k = came.get(k);
        }
        cells.reverse();
        const pts = cells.slice(1).map(([x, y]) => this.cellCenter(x, y));
        if (this.canStand(to)) pts.push(to);
        return this.smooth(from, pts);
      }
      if (closed.has(cur)) continue;
      closed.add(cur);
      if (++expanded > maxNodes) return null;
      const cx = cur % cols;
      const cy = Math.floor(cur / cols);
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.walkable(nx, ny)) continue;
        // Запрет срезания углов: для диагонали обе ортогональные соседки должны быть свободны.
        if (
          dx !== 0 &&
          dy !== 0 &&
          (!this.walkable(cx + dx, cy) || !this.walkable(cx, cy + dy))
        )
          continue;
        const nk = key(nx, ny);
        if (closed.has(nk)) continue;
        const g = gScore.get(cur)! + (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1);
        if (g < (gScore.get(nk) ?? Infinity)) {
          gScore.set(nk, g);
          came.set(nk, cur);
          open.push(nk, g + h(nx, ny));
        }
      }
    }
    return null;
  }

  /** Убрать лишние промежуточные точки, если между ними есть прямая видимость. */
  smooth(from: Point, pts: Point[]): Point[] {
    if (pts.length <= 1) return pts;
    const out: Point[] = [];
    let anchor = from;
    let i = 0;
    while (i < pts.length) {
      let j = pts.length - 1;
      while (j > i && !this.hasLineOfSight(anchor, pts[j])) j--;
      out.push(pts[j]);
      anchor = pts[j];
      i = j + 1;
    }
    return out;
  }
}

const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

class MinHeap {
  private keys: number[] = [];
  private prios: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(k: number, p: number): void {
    this.keys.push(k);
    this.prios.push(p);
    let i = this.keys.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.prios[parent] <= this.prios[i]) break;
      this.swap(i, parent);
      i = parent;
    }
  }
  pop(): number | undefined {
    if (!this.keys.length) return undefined;
    const top = this.keys[0];
    const lastK = this.keys.pop()!;
    const lastP = this.prios.pop()!;
    if (this.keys.length) {
      this.keys[0] = lastK;
      this.prios[0] = lastP;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.keys.length && this.prios[l] < this.prios[m]) m = l;
        if (r < this.keys.length && this.prios[r] < this.prios[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    [this.keys[a], this.keys[b]] = [this.keys[b], this.keys[a]];
    [this.prios[a], this.prios[b]] = [this.prios[b], this.prios[a]];
  }
}

/**
 * Следование по пути: выдаёт направление движения для CharacterMotor.
 * Ручное управление отменяет следование (это решает вызывающая сторона).
 */
export class PathFollower {
  private index = 0;
  private bestDist = Infinity;
  private stuckTime = 0;
  stuck = false;

  constructor(
    readonly points: Point[],
    /** Радиус прибытия в конечную точку; промежуточные точки проходятся точно (0.25 px). */
    private readonly arriveRadius = 1.5,
  ) {}

  get done(): boolean {
    return this.index >= this.points.length;
  }

  get target(): Point | undefined {
    return this.points[this.index];
  }

  get destination(): Point | undefined {
    return this.points[this.points.length - 1];
  }

  /** Направление на текущую точку; null — путь пройден. dt нужен для определения застревания. */
  intent(pos: Point, dt: number, speed: number): Point | null {
    while (this.index < this.points.length) {
      const t = this.points[this.index];
      const d = Math.hypot(t.x - pos.x, t.y - pos.y);
      const last = this.index === this.points.length - 1;
      if (d <= (last ? this.arriveRadius : 0.25)) {
        this.index++;
        this.bestDist = Infinity;
        this.stuckTime = 0;
        continue;
      }
      if (d < this.bestDist - 0.05) {
        this.bestDist = d;
        this.stuckTime = 0;
      } else {
        this.stuckTime += dt;
        if (this.stuckTime > 0.6) this.stuck = true;
      }
      // Последний шаг укорачиваем, чтобы не проскочить точку.
      const scale = Math.min(1, d / Math.max(0.001, speed * dt));
      return { x: ((t.x - pos.x) / d) * scale, y: ((t.y - pos.y) / d) * scale };
    }
    return null;
  }
}
