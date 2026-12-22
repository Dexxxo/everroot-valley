import type { Box } from "../data/types";

/**
 * Коллизии: сетка непроходимых тайлов + статические прямоугольники (деревья, дом, камни)
 * в пространственном хеше. Движение разрешается раздельно по осям, поэтому персонаж
 * скользит вдоль препятствий. Есть «подталкивание» у углов, как в Stardew Valley:
 * если игрок упёрся в край препятствия на несколько пикселей, его мягко сдвигает в обход.
 */
const CELL = 64;

export function boxesOverlap(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
  );
}

export class CollisionSystem {
  private readonly solid: Uint8Array;
  private readonly statics = new Map<string, Box>();
  private readonly hash = new Map<number, Set<string>>();
  /** Насколько пикселей можно «обогнуть» угол. */
  cornerAssist = 5;

  constructor(
    readonly widthTiles: number,
    readonly heightTiles: number,
    readonly tileSize: number,
  ) {
    this.solid = new Uint8Array(widthTiles * heightTiles);
  }

  get pixelWidth(): number {
    return this.widthTiles * this.tileSize;
  }

  get pixelHeight(): number {
    return this.heightTiles * this.tileSize;
  }

  setSolidTile(tx: number, ty: number, solid: boolean): void {
    if (tx < 0 || ty < 0 || tx >= this.widthTiles || ty >= this.heightTiles)
      return;
    this.solid[ty * this.widthTiles + tx] = solid ? 1 : 0;
  }

  isSolidTile(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.widthTiles || ty >= this.heightTiles)
      return true;
    return this.solid[ty * this.widthTiles + tx] === 1;
  }

  addStatic(id: string, box: Box): void {
    this.removeStatic(id);
    this.statics.set(id, box);
    for (const key of this.cellsFor(box)) {
      let set = this.hash.get(key);
      if (!set) this.hash.set(key, (set = new Set()));
      set.add(id);
    }
  }

  removeStatic(id: string): void {
    const box = this.statics.get(id);
    if (!box) return;
    for (const key of this.cellsFor(box)) this.hash.get(key)?.delete(id);
    this.statics.delete(id);
  }

  get staticCount(): number {
    return this.statics.size;
  }

  /** Пересекает ли прямоугольник что-либо непроходимое (включая границы карты). */
  isBlocked(box: Box): boolean {
    if (
      box.x < 0 ||
      box.y < 0 ||
      box.x + box.w > this.pixelWidth ||
      box.y + box.h > this.pixelHeight
    )
      return true;
    const t = this.tileSize;
    const x0 = Math.floor(box.x / t);
    const y0 = Math.floor(box.y / t);
    const x1 = Math.floor((box.x + box.w - 0.001) / t);
    const y1 = Math.floor((box.y + box.h - 0.001) / t);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (this.isSolidTile(tx, ty)) return true;
      }
    }
    for (const key of this.cellsFor(box)) {
      const ids = this.hash.get(key);
      if (!ids) continue;
      for (const id of ids) {
        const other = this.statics.get(id);
        if (other && boxesOverlap(box, other)) return true;
      }
    }
    return false;
  }

  /**
   * Свободен ли отрезок (для проверки «взаимодействие не через стену»).
   * Статические объекты из ignore не учитываются (например, сам целевой объект).
   */
  segmentClear(
    a: { x: number; y: number },
    b: { x: number; y: number },
    ignore: Set<string> = new Set(),
  ): boolean {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / 2));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const box = {
        x: a.x + (b.x - a.x) * t - 0.5,
        y: a.y + (b.y - a.y) * t - 0.5,
        w: 1,
        h: 1,
      };
      if (this.isBlockedIgnoring(box, ignore)) return false;
    }
    return true;
  }

  isBlockedIgnoring(box: Box, ignore: Set<string>): boolean {
    if (
      box.x < 0 ||
      box.y < 0 ||
      box.x + box.w > this.pixelWidth ||
      box.y + box.h > this.pixelHeight
    )
      return true;
    const t = this.tileSize;
    for (
      let ty = Math.floor(box.y / t);
      ty <= Math.floor((box.y + box.h - 0.001) / t);
      ty++
    )
      for (
        let tx = Math.floor(box.x / t);
        tx <= Math.floor((box.x + box.w - 0.001) / t);
        tx++
      )
        if (this.isSolidTile(tx, ty)) return true;
    for (const key of this.cellsFor(box)) {
      for (const id of this.hash.get(key) ?? []) {
        if (ignore.has(id)) continue;
        const other = this.statics.get(id);
        if (other && boxesOverlap(box, other)) return true;
      }
    }
    return false;
  }

  /**
   * Переместить прямоугольник на (dx, dy) с учётом препятствий.
   * Возвращает новую позицию левого верхнего угла.
   */
  move(
    box: Box,
    dx: number,
    dy: number,
  ): { x: number; y: number; blockedX: boolean; blockedY: boolean } {
    let { x, y } = box;
    let blockedX = false;
    let blockedY = false;

    if (dx !== 0) {
      const r = this.sweepAxis({ ...box, x, y }, dx, "x");
      x = r.value;
      blockedX = r.blocked;
      if (blockedX && dy === 0) {
        const nudge = this.cornerNudge({ ...box, x, y }, Math.sign(dx), "x");
        if (nudge !== 0) y += nudge;
      }
    }
    if (dy !== 0) {
      const r = this.sweepAxis({ ...box, x, y }, dy, "y");
      y = r.value;
      blockedY = r.blocked;
      if (blockedY && dx === 0) {
        const nudge = this.cornerNudge({ ...box, x, y }, Math.sign(dy), "y");
        if (nudge !== 0) x += nudge;
      }
    }
    return { x, y, blockedX, blockedY };
  }

  /** Движение по одной оси шагами не больше 1 пикселя — без «туннелирования» сквозь тонкие стены. */
  private sweepAxis(
    box: Box,
    delta: number,
    axis: "x" | "y",
  ): { value: number; blocked: boolean } {
    const start = box[axis];
    const steps = Math.ceil(Math.abs(delta));
    const step = delta / steps;
    let value = start;
    const probe = { ...box };
    for (let i = 0; i < steps; i++) {
      probe[axis] = value + step;
      if (this.isBlocked(probe)) {
        // Подходим вплотную с точностью до 1/8 пикселя.
        let lo = 0;
        let hi = step;
        for (let k = 0; k < 4; k++) {
          const mid = (lo + hi) / 2;
          probe[axis] = value + mid;
          if (this.isBlocked(probe)) hi = mid;
          else lo = mid;
        }
        return { value: value + lo, blocked: true };
      }
      value += step;
    }
    return { value, blocked: false };
  }

  /** Если впереди препятствие, но в паре пикселей сбоку свободно — подсказать смещение (±1). */
  private cornerNudge(box: Box, dir: number, axis: "x" | "y"): number {
    const side = axis === "x" ? "y" : "x";
    for (let offset = 1; offset <= this.cornerAssist; offset++) {
      for (const sign of [-1, 1]) {
        const probe = { ...box };
        probe[side] += offset * sign;
        if (this.isBlocked(probe)) continue;
        probe[axis] += dir;
        if (this.isBlocked(probe)) continue;
        const firstStep = { ...box };
        firstStep[side] += sign;
        if (!this.isBlocked(firstStep)) return sign;
      }
    }
    return 0;
  }

  private cellsFor(box: Box): number[] {
    const keys: number[] = [];
    const x0 = Math.floor(box.x / CELL);
    const y0 = Math.floor(box.y / CELL);
    const x1 = Math.floor((box.x + box.w) / CELL);
    const y1 = Math.floor((box.y + box.h) / CELL);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) keys.push(cy * 4096 + cx);
    return keys;
  }
}
