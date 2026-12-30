import type { Box, FacingDirection } from '../data/types';
import type { CollisionSystem } from '../systems/CollisionSystem';

/**
 * CharacterMotor — перемещение персонажа (игрок и NPC используют один и тот же мотор).
 *
 * - Дробные координаты точки у ног; округление — только при отрисовке.
 * - 8 направлений движения, диагональ нормализована.
 * - Мгновенный отклик и мгновенная остановка: никакого разгона и скольжения.
 * - Скользит вдоль препятствий и огибает углы (CollisionSystem).
 * - Хранит предыдущую позицию для интерполяции между шагами симуляции.
 * - Скорость не зависит от FPS: шаг симуляции фиксированный (1/60 с).
 */
export interface MotorConfig {
  walkSpeed: number;
  altSpeedMultiplier: number;
  altMode: 'run' | 'walk';
  collider: { w: number; h: number };
  cornerAssist: number;
  autoMoveArriveRadius: number;
}

export const DEFAULT_MOTOR_CONFIG: MotorConfig = {
  walkSpeed: 64,
  altSpeedMultiplier: 1.5,
  altMode: 'run',
  collider: { w: 10, h: 6 },
  cornerAssist: 5,
  autoMoveArriveRadius: 1.5,
};

export interface MotorStepResult {
  /** Фактически пройденное расстояние (для синхронизации шагов анимации). */
  distance: number;
  /** Было ли движение заблокировано по любой оси. */
  blocked: boolean;
  moving: boolean;
}

export class CharacterMotor {
  x = 0;
  y = 0;
  prevX = 0;
  prevY = 0;
  facing: FacingDirection = 'down';
  /** Внешний множитель скорости (временные эффекты). */
  speedMultiplier = 1;
  /** Включён ли альтернативный режим скорости (Shift). */
  altMode = false;
  /**
   * 0.7.16: вынужденное движение — перекат и отбрасывание. Пока оно идёт, управление
   * не двигает персонажа; скорость затухает по `decay` (1 — ровно, меньше — тормозит).
   */
  forced: { vx: number; vy: number; t: number; decay: number } | null = null;

  constructor(
    public collisions: CollisionSystem | null,
    readonly config: MotorConfig = DEFAULT_MOTOR_CONFIG,
  ) {}

  get speed(): number {
    const alt = this.altMode ? this.config.altSpeedMultiplier : 1;
    return this.config.walkSpeed * alt * this.speedMultiplier;
  }

  /** Бежит ли персонаж (для выбора анимации). */
  get isRunning(): boolean {
    return this.altMode && this.config.altMode === 'run' && this.config.altSpeedMultiplier > 1;
  }

  /** Поставить персонажа без интерполяции (переход между картами, загрузка). */
  teleport(x: number, y: number, facing?: FacingDirection): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    if (facing) this.facing = facing;
  }

  colliderAt(x = this.x, y = this.y): Box {
    const { w, h } = this.config.collider;
    return { x: x - w / 2, y: y - h, w, h };
  }

  /**
   * Один шаг симуляции. dir — желаемое направление (длина ≤ 1), dt — секунды.
   */
  step(dir: { x: number; y: number }, dt: number): MotorStepResult {
    this.prevX = this.x;
    this.prevY = this.y;
    let { x: ix, y: iy } = dir;
    const len = Math.hypot(ix, iy);
    if (len < 0.01) return { distance: 0, blocked: false, moving: false };
    if (len > 1) {
      ix /= len;
      iy /= len;
    }
    this.facing = facingFromVector(ix, iy, this.facing);

    const dx = ix * this.speed * dt;
    const dy = iy * this.speed * dt;
    let nx = this.x + dx;
    let ny = this.y + dy;
    let blocked = false;
    if (this.collisions) {
      const box = this.colliderAt();
      this.collisions.cornerAssist = this.config.cornerAssist;
      const r = this.collisions.move(box, dx, dy);
      nx = r.x + box.w / 2;
      ny = r.y + box.h;
      blocked = r.blockedX || r.blockedY;
    }
    this.x = nx;
    this.y = ny;
    const distance = Math.hypot(this.x - this.prevX, this.y - this.prevY);
    return { distance, blocked, moving: distance > 0.001 };
  }

  /** Толкнуть: скорость px/с на `duration` секунд (перекат, отбрасывание). */
  impulse(vx: number, vy: number, duration: number, decay = 1): void {
    this.forced = { vx, vy, t: duration, decay };
  }

  /** Шаг вынужденного движения со столкновениями. Возвращает null, если толчка нет. */
  stepForced(dt: number): MotorStepResult | null {
    const f = this.forced;
    if (!f) return null;
    this.prevX = this.x;
    this.prevY = this.y;
    const step = Math.min(dt, f.t);
    const dx = f.vx * step;
    const dy = f.vy * step;
    let blocked = false;
    if (this.collisions) {
      const box = this.colliderAt();
      const r = this.collisions.move(box, dx, dy);
      this.x = r.x + box.w / 2;
      this.y = r.y + box.h;
      blocked = r.blockedX || r.blockedY;
    } else {
      this.x += dx;
      this.y += dy;
    }
    f.t -= dt;
    // Затухание считаем на 60 кадров в секунду, чтобы не зависеть от шага.
    const k = Math.pow(f.decay, dt * 60);
    f.vx *= k;
    f.vy *= k;
    if (f.t <= 0 || blocked) this.forced = null;
    const distance = Math.hypot(this.x - this.prevX, this.y - this.prevY);
    return { distance, blocked, moving: distance > 0.001 };
  }

  /** Шаг без движения (персонаж стоит): обновляет prev, чтобы интерполяция не «дёргала». */
  hold(): void {
    this.prevX = this.x;
    this.prevY = this.y;
  }

  /** Позиция для отрисовки между шагами симуляции (alpha 0..1). */
  interpolated(alpha: number): { x: number; y: number } {
    return { x: this.prevX + (this.x - this.prevX) * alpha, y: this.prevY + (this.y - this.prevY) * alpha };
  }
}

/**
 * Направление анимации по вектору движения. На диагонали сохраняем текущее направление,
 * если оно совпадает с одной из составляющих, — спрайт не мигает между сторонами.
 */
export function facingFromVector(x: number, y: number, current: FacingDirection): FacingDirection {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const horiz: FacingDirection = x < 0 ? 'left' : 'right';
  const vert: FacingDirection = y < 0 ? 'up' : 'down';
  if (ax > 0.01 && ay > 0.01 && Math.abs(ax - ay) < 0.25) {
    if (current === horiz || current === vert) return current;
    return horiz;
  }
  return ax >= ay ? horiz : vert;
}

export function directionVector(f: FacingDirection): { x: number; y: number } {
  switch (f) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}
