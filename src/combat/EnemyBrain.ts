/**
 * 0.7.16: поведение обитателей Корней (DUNGEON.md §5). Не случайное: у каждой роли свой
 * цикл, и каждый удар врага начинается с замаха, который игрок видит и успевает прочитать.
 *
 * Цикл: дремлет → заметил → подходит → замах (виден) → удар → открыт (окно для ответа) → снова.
 * Роли меняют цикл: щитоносец поворачивается медленно (зайди сбоку), взрывун раздувается
 * и взрывается, рой держится стаей и боится света, засадник ждёт, пока герой не подойдёт.
 */
import { Fighter, Rng, type HitShape, type HitSpec, type StatusId, type Vec } from './CombatCore';

export type EnemyRole = 'walker' | 'shooter' | 'ambusher' | 'swarm' | 'shield' | 'caller' | 'bomber';
export type BrainState = 'sleep' | 'notice' | 'approach' | 'windup' | 'strike' | 'recover' | 'retreat' | 'hidden' | 'dead';

export interface EnemyFamily {
  id: string;
  name: string;
  role: EnemyRole;
  hp: number;
  damage: number;
  /** Скорость ходьбы, px/с. */
  speed: number;
  /** Видит героя с этого расстояния, px. */
  sight: number;
  /** Начинает удар с этого расстояния, px. */
  reach: number;
  /** Замах (виден игроку), с. Никогда не меньше 0,3. */
  telegraph: number;
  /** Сколько длится удар, с. */
  strike: number;
  /** Открыт после удара, с. */
  recover: number;
  radius?: number;
  weight?: number;
  status?: StatusId;
  /** Щитоносец: полуугол щита и множитель урона через щит; скорость поворота, рад/с. */
  guard?: { half: number; mult: number; turn: number };
  /** Взрывун: радиус взрыва. Стрелок: скорость снаряда. */
  blast?: number;
  projectileSpeed?: number;
  /** Рой: боится света в этом радиусе. */
  fearsLight?: number;
  drops?: [string, number, number][];
}

export interface BrainWorld {
  /** Где герой (центр тела) и жив ли он. */
  hero: { x: number; y: number; alive: boolean };
  /** Есть ли у героя свет (фонарь) — рой его боится. */
  heroLight: number;
  rng: Rng;
}

export interface BrainOutput {
  /** Куда идти (длина ≤ 1) — мотор сам упирается в стены. */
  move: Vec;
  speed: number;
  /** Начался замах: показать знак угрозы на `telegraph` секунд. */
  telegraph?: { duration: number; shape: HitShape };
  /** Удар в этом шаге: проверить попадание по герою. */
  strike?: { shape: HitShape; spec: HitSpec };
  /** Выстрел: снаряд из точки в направлении. */
  projectile?: { x: number; y: number; dir: number; speed: number; spec: HitSpec };
  /** Взрыв: враг погибает сам. */
  exploded?: boolean;
}

export const MIN_TELEGRAPH = 0.3;

export class EnemyBrain {
  state: BrainState;
  private t = 0;
  private aim = 0;
  readonly fighter: Fighter;

  constructor(
    readonly family: EnemyFamily,
    hp: number,
    readonly damage: number,
  ) {
    this.fighter = new Fighter({
      hp,
      radius: family.radius ?? 7,
      weight: family.weight ?? 1,
      guard: family.guard ? { half: family.guard.half, mult: family.guard.mult } : null,
    });
    this.state = family.role === 'ambusher' ? 'hidden' : 'sleep';
  }

  private get telegraph(): number {
    return Math.max(MIN_TELEGRAPH, this.family.telegraph);
  }

  private spec(): HitSpec {
    return { damage: this.damage, knockback: 120, hitstop: 0.06, status: this.family.status };
  }

  private shape(): HitShape {
    const f = this.fighter;
    const fam = this.family;
    if (fam.role === 'bomber') return { kind: 'circle', x: f.x, y: f.y, radius: fam.blast ?? 24 };
    return { kind: 'arc', x: f.x, y: f.y, dir: this.aim, radius: fam.reach + 4, half: 0.9 };
  }

  tick(dt: number, w: BrainWorld): BrainOutput {
    const f = this.fighter;
    const fam = this.family;
    const out: BrainOutput = { move: { x: 0, y: 0 }, speed: fam.speed * f.speedMult };
    if (f.dead) {
      this.state = 'dead';
      return out;
    }
    const dx = w.hero.x - f.x;
    const dy = w.hero.y - f.y;
    const dist = Math.hypot(dx, dy);
    const toHero = Math.atan2(dy, dx);
    // Щитоносец поворачивается медленно — его можно обойти.
    if (fam.guard) {
      let d = toHero - f.facing;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const turn = fam.guard.turn * dt;
      f.facing += Math.max(-turn, Math.min(turn, d));
    } else f.facing = toHero;
    if (f.immobile) return out;
    this.t -= dt;

    switch (this.state) {
      case 'hidden':
        // Засадник ждёт, пока герой не подойдёт вплотную.
        if (w.hero.alive && dist <= fam.reach * 1.6) this.begin('windup', this.telegraph, toHero, out);
        return out;
      case 'sleep':
        if (w.hero.alive && dist <= fam.sight) {
          this.state = 'notice';
          this.t = 0.35;
        }
        return out;
      case 'notice':
        if (this.t <= 0) this.state = 'approach';
        return out;
      case 'approach': {
        if (!w.hero.alive || dist > fam.sight * 1.8) {
          this.state = 'sleep';
          return out;
        }
        // Рой боится света: держится на краю круга фонаря и нападает со спины.
        if (fam.fearsLight && w.heroLight > 0 && dist < fam.fearsLight) {
          out.move = { x: -dx / dist, y: -dy / dist };
          return out;
        }
        const want = fam.role === 'shooter' ? fam.reach * 0.8 : fam.reach;
        if (dist <= want && f.canAttack) {
          this.begin('windup', this.telegraph, toHero, out);
          return out;
        }
        if (fam.role === 'shooter' && dist < fam.reach * 0.45) out.move = { x: -dx / dist, y: -dy / dist };
        else if (dist > 0.01) {
          // Рой обходит сбоку, остальные идут прямо.
          const side = fam.role === 'swarm' ? (w.rng.next() - 0.5) * 0.8 : 0;
          const a = toHero + side;
          out.move = { x: Math.cos(a), y: Math.sin(a) };
        }
        return out;
      }
      case 'windup':
        if (this.t <= 0) {
          this.state = 'strike';
          this.t = fam.strike;
          if (fam.role === 'bomber') {
            out.strike = { shape: this.shape(), spec: { ...this.spec(), knockback: 200 } };
            out.exploded = true;
            f.hp = 0;
            this.state = 'dead';
            return out;
          }
          if (fam.role === 'shooter') {
            out.projectile = { x: f.x, y: f.y, dir: this.aim, speed: fam.projectileSpeed ?? 120, spec: this.spec() };
          } else {
            out.strike = { shape: this.shape(), spec: this.spec() };
            // Бросок вперёд на ударе: ходок и засадник прыгают на героя.
            if (fam.role === 'walker' || fam.role === 'ambusher') {
              out.move = { x: Math.cos(this.aim), y: Math.sin(this.aim) };
              out.speed = fam.speed * 2.2;
            }
          }
        }
        return out;
      case 'strike':
        if (fam.role !== 'shooter') out.strike = { shape: this.shape(), spec: this.spec() };
        if (fam.role === 'walker' || fam.role === 'ambusher') {
          out.move = { x: Math.cos(this.aim), y: Math.sin(this.aim) };
          out.speed = fam.speed * 2.2;
        }
        if (this.t <= 0) {
          this.state = 'recover';
          this.t = fam.recover;
        }
        return out;
      case 'recover':
        // Открыт: стоит и не бьёт. Ходок потом отскакивает назад (корнеед кусает и отходит).
        if (this.t <= 0) {
          if (fam.role === 'walker') {
            this.state = 'retreat';
            this.t = 0.35;
          } else this.state = 'approach';
        }
        return out;
      case 'retreat':
        out.move = dist > 0.01 ? { x: -dx / dist, y: -dy / dist } : out.move;
        if (this.t <= 0) this.state = 'approach';
        return out;
      default:
        return out;
    }
  }

  private begin(state: 'windup', t: number, aim: number, out: BrainOutput): void {
    this.state = state;
    this.t = t;
    this.aim = aim;
    out.telegraph = { duration: t, shape: this.shape() };
  }
}
