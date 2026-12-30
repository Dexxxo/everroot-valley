/**
 * 0.7.16: ядро боя Корней (docs/game_text/world/COMBAT.md). Чистая логика без PixiJS:
 * бойцы, удары, уворот, эффекты. Рисование и звук — снаружи, по событиям.
 *
 * Что делает бой приятным (и что здесь заложено):
 * - **Читаемость.** У каждого удара врага есть замах (`telegraph`) — время, за которое игрок
 *   видит угрозу и успевает уйти. Без замаха враг не бьёт никогда.
 * - **Честный уворот.** Перекат даёт неуязвимость с первого кадра, а не «со временем».
 *   Уворот отменяет хвост своего удара: ударил — сразу ушёл.
 * - **Буфер ввода.** Нажатие, сделанное чуть раньше конца анимации, не теряется.
 * - **Отклик попадания.** Каждое попадание — короткая остановка кадра (hitstop), отбрасывание
 *   и вспышка цели. Сильный удар — дольше.
 * - **Окно наказания.** После удара враг открыт (`recover`) — это время для ответа.
 */
import type { FacingDirection } from '../data/types';

// ---------------------------------------------------------------- Данные

export type Element = 'physical' | 'fire' | 'water' | 'root' | 'sound';
export type StatusId = 'poison' | 'slow' | 'burn' | 'stun' | 'rooted' | 'fear' | 'dark' | 'fed' | 'hearth';

export interface StatusDef {
  id: StatusId;
  duration: number;
  /** Урон в секунду (отрицательный — лечение). */
  dps?: number;
  /** Множитель скорости. */
  speed?: number;
  /** Нельзя двигаться. */
  immobile?: boolean;
  /** Нельзя атаковать. */
  noAttack?: boolean;
  /** Множитель исходящего урона. */
  damageOut?: number;
}

export const STATUSES: Record<StatusId, StatusDef> = {
  poison: { id: 'poison', duration: 6, dps: 2 },
  slow: { id: 'slow', duration: 3, speed: 0.6 },
  burn: { id: 'burn', duration: 4, dps: 3 },
  stun: { id: 'stun', duration: 1, immobile: true, noAttack: true },
  rooted: { id: 'rooted', duration: 2, immobile: true },
  fear: { id: 'fear', duration: 1.5, noAttack: true },
  dark: { id: 'dark', duration: 8 },
  fed: { id: 'fed', duration: 30, dps: -1 },
  hearth: { id: 'hearth', duration: 180, damageOut: 1.1 },
};

export interface HitSpec {
  /** Базовый урон. */
  damage: number;
  element?: Element;
  /** Сила отбрасывания, px/с. */
  knockback?: number;
  /** Остановка кадра при попадании, с. */
  hitstop?: number;
  status?: StatusId;
  /** Шанс крита 0..1 и множитель. */
  critChance?: number;
  critMult?: number;
  /** Пробивает щит спереди (молот, «звонкий хлопок»). */
  breaksGuard?: boolean;
}

export interface HitResult {
  hit: boolean;
  /** Почему не попал: неуязвим (уворот), уже мёртв, щит. */
  reason?: 'iframes' | 'dead' | 'guard';
  damage: number;
  crit: boolean;
  killed: boolean;
  hitstop: number;
}

// ---------------------------------------------------------------- Геометрия ударов

export interface Vec {
  x: number;
  y: number;
}

/** Зона удара. Дуга — клинок, линия — копьё и стрела, круг — молот и взрыв. */
export type HitShape =
  | { kind: 'arc'; x: number; y: number; dir: number; radius: number; half: number }
  | { kind: 'line'; x: number; y: number; dir: number; length: number; width: number }
  | { kind: 'circle'; x: number; y: number; radius: number };

export const FACING_ANGLE: Record<FacingDirection, number> = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

/** Попадает ли зона по кругу цели (центр и радиус тела). */
export function shapeHits(shape: HitShape, tx: number, ty: number, tr: number): boolean {
  const dx = tx - shape.x;
  const dy = ty - shape.y;
  const dist = Math.hypot(dx, dy);
  switch (shape.kind) {
    case 'circle':
      return dist <= shape.radius + tr;
    case 'arc': {
      if (dist > shape.radius + tr) return false;
      if (dist <= tr) return true;
      // Учитываем радиус тела: край цели может зайти в дугу.
      const slack = Math.asin(Math.min(1, tr / dist));
      return angleDiff(Math.atan2(dy, dx), shape.dir) <= shape.half + slack;
    }
    case 'line': {
      const ux = Math.cos(shape.dir);
      const uy = Math.sin(shape.dir);
      const along = dx * ux + dy * uy;
      const across = Math.abs(-dx * uy + dy * ux);
      return along >= -tr && along <= shape.length + tr && across <= shape.width / 2 + tr;
    }
  }
}

// ---------------------------------------------------------------- Боец

/** Детерминированный генератор (бой повторяем в тестах и одинаков после загрузки этажа). */
export class Rng {
  constructor(private s: number) {
    if (!this.s) this.s = 0x9e3779b9;
  }
  next(): number {
    let x = this.s | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.s = x >>> 0;
    return this.s / 4294967296;
  }
}

export interface FighterOpts {
  hp: number;
  /** Радиус тела, px. */
  radius?: number;
  resist?: Partial<Record<Element, number>>;
  /** Щит спереди: дуга (радианы), урон через щит. */
  guard?: { half: number; mult: number } | null;
  /** Насколько легко отбросить (0 — не двигается, 1 — обычный). */
  weight?: number;
}

export class Fighter {
  hp: number;
  maxHp: number;
  radius: number;
  resist: Partial<Record<Element, number>>;
  guard: { half: number; mult: number } | null;
  weight: number;
  x = 0;
  y = 0;
  facing = 0;
  /** Неуязвимость, с (перекат, после ранения). */
  iframes = 0;
  /** Вспышка после попадания, с (для рисования). */
  flash = 0;
  /** Отбрасывание, которое надо отдать мотору. */
  pendingKnock: Vec | null = null;
  readonly statuses = new Map<StatusId, number>();

  constructor(opts: FighterOpts) {
    this.hp = this.maxHp = opts.hp;
    this.radius = opts.radius ?? 6;
    this.resist = opts.resist ?? {};
    this.guard = opts.guard ?? null;
    this.weight = opts.weight ?? 1;
  }

  get dead(): boolean {
    return this.hp <= 0;
  }

  has(id: StatusId): boolean {
    return (this.statuses.get(id) ?? 0) > 0;
  }

  /** Множитель скорости от эффектов. */
  get speedMult(): number {
    let m = 1;
    for (const [id, t] of this.statuses) if (t > 0) m *= STATUSES[id].speed ?? 1;
    return m;
  }

  get immobile(): boolean {
    return [...this.statuses].some(([id, t]) => t > 0 && STATUSES[id].immobile);
  }

  get canAttack(): boolean {
    return ![...this.statuses].some(([id, t]) => t > 0 && STATUSES[id].noAttack);
  }

  get damageOut(): number {
    let m = 1;
    for (const [id, t] of this.statuses) if (t > 0) m *= STATUSES[id].damageOut ?? 1;
    return m;
  }

  addStatus(id: StatusId, duration = STATUSES[id].duration): void {
    this.statuses.set(id, Math.max(this.statuses.get(id) ?? 0, duration));
  }

  /** Время: эффекты, неуязвимость, вспышка. Возвращает урон от эффектов за шаг. */
  tick(dt: number): number {
    this.iframes = Math.max(0, this.iframes - dt);
    this.flash = Math.max(0, this.flash - dt);
    let dmg = 0;
    for (const [id, t] of this.statuses) {
      const left = t - dt;
      const d = STATUSES[id].dps ?? 0;
      if (d && !this.dead) dmg += d * Math.min(dt, t);
      if (left <= 0) this.statuses.delete(id);
      else this.statuses.set(id, left);
    }
    if (dmg !== 0 && !this.dead) this.hp = Math.min(this.maxHp, Math.max(0, this.hp - dmg));
    return dmg;
  }

  /** Принять удар от источника в (sx, sy). */
  takeHit(spec: HitSpec, sx: number, sy: number, rng: Rng, outMult = 1): HitResult {
    if (this.dead) return { hit: false, reason: 'dead', damage: 0, crit: false, killed: false, hitstop: 0 };
    if (this.iframes > 0) return { hit: false, reason: 'iframes', damage: 0, crit: false, killed: false, hitstop: 0 };
    const from = Math.atan2(sy - this.y, sx - this.x);
    let mult = outMult * (1 - (this.resist[spec.element ?? 'physical'] ?? 0));
    let guarded = false;
    if (this.guard && !spec.breaksGuard && angleDiff(from, this.facing) <= this.guard.half) {
      mult *= this.guard.mult;
      guarded = true;
    }
    const crit = !guarded && rng.next() < (spec.critChance ?? 0);
    if (crit) mult *= spec.critMult ?? 1.75;
    const damage = Math.max(guarded ? 0 : 1, Math.round(spec.damage * mult));
    this.hp = Math.max(0, this.hp - damage);
    this.flash = 0.12;
    if (spec.knockback && this.weight > 0) {
      const k = (spec.knockback * this.weight) / (guarded ? 3 : 1);
      this.pendingKnock = { x: -Math.cos(from) * k, y: -Math.sin(from) * k };
    }
    if (spec.status && !guarded) this.addStatus(spec.status);
    const killed = this.dead;
    const hitstop = (spec.hitstop ?? 0.05) * (crit ? 1.6 : 1) * (killed ? 1.5 : 1);
    return { hit: true, reason: guarded ? 'guard' : undefined, damage, crit, killed, hitstop };
  }
}

// ---------------------------------------------------------------- Уворот

export interface DodgeConfig {
  /** Длительность переката, с. */
  duration: number;
  /** Дальность, px. */
  distance: number;
  /** Неуязвимость с первого кадра, с (меньше длительности: конец переката уязвим). */
  iframes: number;
  /** Пауза до следующего переката, с. */
  cooldown: number;
  /** Цена в силах. */
  energy: number;
}

export const DEFAULT_DODGE: DodgeConfig = { duration: 0.32, distance: 40, iframes: 0.24, cooldown: 0.45, energy: 2 };

export class DodgeController {
  /** Идёт перекат: оставшееся время. */
  active = 0;
  cooldown = 0;
  dir: Vec = { x: 0, y: 1 };

  constructor(readonly cfg: DodgeConfig = DEFAULT_DODGE) {}

  get rolling(): boolean {
    return this.active > 0;
  }

  /** Можно ли сейчас кувыркнуться. */
  ready(): boolean {
    return this.active <= 0 && this.cooldown <= 0;
  }

  /**
   * Начать перекат в направлении (если стоит — туда, куда смотрит). Возвращает скорость
   * для мотора (px/с) или null, если рано. Неуязвимость бойцу выставляет сам.
   */
  start(fighter: Fighter, dir: Vec): Vec | null {
    if (!this.ready() || fighter.immobile) return null;
    const len = Math.hypot(dir.x, dir.y) || 1;
    this.dir = { x: dir.x / len, y: dir.y / len };
    this.active = this.cfg.duration;
    this.cooldown = this.cfg.duration + this.cfg.cooldown;
    fighter.iframes = Math.max(fighter.iframes, this.cfg.iframes);
    const speed = this.cfg.distance / this.cfg.duration;
    return { x: this.dir.x * speed, y: this.dir.y * speed };
  }

  tick(dt: number): void {
    this.active = Math.max(0, this.active - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
  }
}

// ---------------------------------------------------------------- Удары оружием

export type WeaponKind = 'blade' | 'pole' | 'hammer' | 'bow' | 'sling' | 'staff';

export interface WeaponDef {
  id: string;
  kind: WeaponKind;
  damage: number;
  /** Скорость: множитель к таймингу вида оружия (больше — быстрее). */
  speed?: number;
  knockback?: number;
  critChance?: number;
  status?: StatusId;
  element?: Element;
  /** Бонус к магии (посохи). */
  magic?: number;
}

/** Тайминги вида оружия: замах, активные кадры, хвост; сколько ударов в серии. */
export interface WeaponKindTiming {
  windup: number;
  active: number;
  recover: number;
  /** Окно, в которое следующее нажатие продолжает серию. */
  comboWindow: number;
  combo: number;
  /** Множители урона ударов серии. */
  comboMult: number[];
  shape: 'arc' | 'line' | 'circle';
  reach: number;
  /** Ширина дуги (полуугол, рад) или линии (px). */
  spread: number;
  knockback: number;
  hitstop: number;
  breaksGuard?: boolean;
  /** Шаг вперёд на ударе, px — удар «ведёт» героя. */
  lunge: number;
}

export const WEAPON_TIMING: Record<WeaponKind, WeaponKindTiming> = {
  blade: { windup: 0.07, active: 0.08, recover: 0.16, comboWindow: 0.28, combo: 3, comboMult: [1, 1.1, 1.5], shape: 'arc', reach: 22, spread: 1.2, knockback: 90, hitstop: 0.05, lunge: 3 },
  pole: { windup: 0.12, active: 0.1, recover: 0.2, comboWindow: 0.3, combo: 2, comboMult: [1, 1.3], shape: 'line', reach: 34, spread: 10, knockback: 160, hitstop: 0.06, lunge: 5 },
  hammer: { windup: 0.32, active: 0.1, recover: 0.34, comboWindow: 0.2, combo: 1, comboMult: [1], shape: 'circle', reach: 20, spread: 0, knockback: 220, hitstop: 0.12, breaksGuard: true, lunge: 0 },
  bow: { windup: 0.25, active: 0.02, recover: 0.18, comboWindow: 0, combo: 1, comboMult: [1], shape: 'line', reach: 160, spread: 6, knockback: 60, hitstop: 0.03, lunge: 0 },
  sling: { windup: 0.2, active: 0.02, recover: 0.2, comboWindow: 0, combo: 1, comboMult: [1], shape: 'circle', reach: 10, spread: 0, knockback: 70, hitstop: 0.03, breaksGuard: true, lunge: 0 },
  staff: { windup: 0.14, active: 0.08, recover: 0.2, comboWindow: 0.25, combo: 2, comboMult: [1, 1.2], shape: 'arc', reach: 18, spread: 0.9, knockback: 50, hitstop: 0.04, lunge: 2 },
};

export type AttackPhase = 'idle' | 'windup' | 'active' | 'recover';

export interface AttackEvent {
  /** Удар стал активным: проверить попадания по этой зоне. */
  strike?: { shape: HitShape; spec: HitSpec; comboIndex: number };
  /** Шаг вперёд вместе с ударом. */
  lunge?: number;
}

/**
 * Удар оружием по фазам. Серия: если нажать в окне после удара — следующий удар серии.
 * Нажатие во время замаха или активных кадров запоминается (буфер) и срабатывает сразу,
 * как только станет можно.
 */
export class AttackController {
  phase: AttackPhase = 'idle';
  private t = 0;
  comboIndex = 0;
  private comboTimer = 0;
  private buffered = 0;
  private hitIds = new Set<unknown>();

  constructor(public weapon: WeaponDef) {}

  get timing(): WeaponKindTiming {
    return WEAPON_TIMING[this.weapon.kind];
  }

  private scale(): number {
    return 1 / (this.weapon.speed ?? 1);
  }

  /** Занят ли герой ударом (нельзя ходить). Хвост удара можно прервать уворотом. */
  get busy(): boolean {
    return this.phase === 'windup' || this.phase === 'active';
  }

  get cancellable(): boolean {
    return this.phase === 'recover' || this.phase === 'idle';
  }

  /** Нажата кнопка удара. */
  press(): void {
    this.buffered = 0.2;
  }

  /** Прервать удар (уворот). */
  cancel(): void {
    this.phase = 'idle';
    this.t = 0;
  }

  /** Попадал ли уже этот удар по цели (один удар — одно попадание на цель). */
  firstHit(target: unknown): boolean {
    if (this.hitIds.has(target)) return false;
    this.hitIds.add(target);
    return true;
  }

  tick(dt: number, fighter: Fighter, aimDir: number): AttackEvent {
    const tm = this.timing;
    const k = this.scale();
    const ev: AttackEvent = {};
    this.buffered = Math.max(0, this.buffered - dt);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.phase === 'idle' || this.phase === 'recover') {
      if (this.phase === 'recover') {
        this.t -= dt;
        if (this.t <= 0) {
          this.phase = 'idle';
          this.comboTimer = tm.comboWindow * k;
        }
      }
      if (this.buffered > 0 && fighter.canAttack && !fighter.immobile) {
        const chained = this.comboTimer > 0 || this.phase === 'recover';
        this.comboIndex = chained ? (this.comboIndex + 1) % tm.combo : 0;
        this.phase = 'windup';
        this.t = tm.windup * k;
        this.buffered = 0;
        this.hitIds.clear();
      } else if (this.phase === 'idle' && this.comboTimer <= 0) this.comboIndex = 0;
      return ev;
    }
    this.t -= dt;
    if (this.phase === 'windup' && this.t <= 0) {
      this.phase = 'active';
      this.t = tm.active * k;
      ev.lunge = tm.lunge;
      ev.strike = { shape: this.shapeFor(fighter, aimDir), spec: this.spec(fighter), comboIndex: this.comboIndex };
    } else if (this.phase === 'active') {
      if (this.t <= 0) {
        this.phase = 'recover';
        this.t = tm.recover * k;
      } else ev.strike = { shape: this.shapeFor(fighter, aimDir), spec: this.spec(fighter), comboIndex: this.comboIndex };
    }
    return ev;
  }

  private shapeFor(f: Fighter, dir: number): HitShape {
    const tm = this.timing;
    const ox = f.x + Math.cos(dir) * (tm.shape === 'circle' ? tm.reach * 0.6 : 0);
    const oy = f.y + Math.sin(dir) * (tm.shape === 'circle' ? tm.reach * 0.6 : 0);
    if (tm.shape === 'arc') return { kind: 'arc', x: f.x, y: f.y, dir, radius: tm.reach, half: tm.spread };
    if (tm.shape === 'line') return { kind: 'line', x: f.x, y: f.y, dir, length: tm.reach, width: tm.spread };
    return { kind: 'circle', x: ox, y: oy, radius: tm.reach };
  }

  private spec(f: Fighter): HitSpec {
    const tm = this.timing;
    const w = this.weapon;
    return {
      damage: w.damage * (tm.comboMult[this.comboIndex] ?? 1) * f.damageOut,
      element: w.element,
      knockback: (w.knockback ?? 1) * tm.knockback * (this.comboIndex === tm.combo - 1 ? 1.4 : 1),
      hitstop: tm.hitstop * (this.comboIndex === tm.combo - 1 ? 1.5 : 1),
      critChance: w.critChance ?? 0.05,
      status: w.status,
      breaksGuard: tm.breaksGuard,
    };
  }
}

/** Числа врага на этаже (COMBAT.md §5): +2% здоровья и +1,5% урона за этаж. */
export function scaleForFloor(base: { hp: number; damage: number }, floor: number): { hp: number; damage: number } {
  return { hp: Math.round(base.hp * (1 + 0.02 * floor)), damage: Math.round(base.damage * (1 + 0.015 * floor)) };
}
