/**
 * 0.7.16: тестовая комната боя — только по ссылке `?arena` (решение автора 30.12:
 * «можем, только ссылку кинь»). Не часть игры: враги и герой нарисованы простыми
 * 0.7.18: пол, стены, камни и враги — графика ГПТ (D1, D2), герой — его лист ходьбы.
 * Удары и перекат героя пока без своих кадров (D3), замахи врагов — красные зоны. Этажи — настоящий
 * генератор Корней, бой — настоящая логика (src/combat), числа — public/data/combat.json.
 *
 * Управление: ходить — WASD/стрелки/стик; удар — Пробел, ЛКМ, X; перекат — Shift, ПКМ, B;
 * оружие — 1–4, Q/E, LB/RB; новая волна — R; выход — Esc.
 */
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { Game, Scene } from '../Game';
import { AttackController, DodgeController, Fighter, Rng, shapeHits, type HitShape, type WeaponDef } from '../combat/CombatCore';
import { EnemyBrain, type EnemyFamily } from '../combat/EnemyBrain';
import { generateFloor, ladderUnderRock, type FloorPlan } from '../combat/FloorGen';
import { CharacterMotor } from '../world/CharacterMotor';
import type { CollisionSystem } from '../systems/CollisionSystem';
import type { Box } from '../data/types';
import { h } from '../ui/dom';
import { TouchControls } from '../ui/TouchControls';
import { MainMenuScene } from './MainMenuScene';

const T = 16;

interface CombatData {
  dodge: ConstructorParameters<typeof DodgeController>[0];
  hero: { hp: number; hurtIframes: number };
  weapons: (WeaponDef & { name: string })[];
  families: (EnemyFamily & { stratum: number })[];
}

/** Столкновения по сетке этажа (тот же интерфейс, что у CollisionSystem). */
class GridCollision {
  cornerAssist = 4;
  constructor(private plan: FloorPlan, private blocked: () => Set<number>) {}
  private solid(px: number, py: number): boolean {
    const x = Math.floor(px / T);
    const y = Math.floor(py / T);
    if (x < 0 || y < 0 || x >= this.plan.w || y >= this.plan.h) return true;
    return !this.plan.cells[y * this.plan.w + x] || this.blocked().has(y * this.plan.w + x);
  }
  private hit(b: Box): boolean {
    return this.solid(b.x, b.y) || this.solid(b.x + b.w, b.y) || this.solid(b.x, b.y + b.h) || this.solid(b.x + b.w, b.y + b.h);
  }
  move(box: Box, dx: number, dy: number): { x: number; y: number; blockedX: boolean; blockedY: boolean } {
    let { x, y } = box;
    let blockedX = false;
    let blockedY = false;
    if (dx && !this.hit({ ...box, x: x + dx, y })) x += dx;
    else if (dx) blockedX = true;
    if (dy && !this.hit({ ...box, x, y: y + dy })) y += dy;
    else if (dy) blockedY = true;
    return { x, y, blockedX, blockedY };
  }
}

interface Mob {
  brain: EnemyBrain;
  motor: CharacterMotor;
  tele: number;
  teleShape: HitShape | null;
  strikeShow: number;
  strikeShape: HitShape | null;
  hitThisStrike: boolean;
}

interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  spec: Parameters<Fighter['takeHit']>[0];
}

export class ArenaScene implements Scene {
  readonly root = new Container();
  private world = new Container();
  private floorG = new Graphics();
  private floorL = new Container();
  private mobL = new Container();
  private mobSprites: Sprite[] = [];
  private heroSprite = new Sprite();
  private art = false;
  private animT = 0;
  private fx = new Graphics();
  private actors = new Graphics();
  private dom!: HTMLElement;
  private hudText!: HTMLElement;
  private data!: CombatData;
  private plan!: FloorPlan;
  private floorNo = 1;
  private rng = new Rng(2026);
  private hero = new Fighter({ hp: 100, radius: 6 });
  private motor!: CharacterMotor;
  private dodge!: DodgeController;
  private attack!: AttackController;
  private weaponIdx = 0;
  private mobs: Mob[] = [];
  private shots: Shot[] = [];
  private rocks = new Set<number>();
  private broken = 0;
  private ladder: { x: number; y: number } | null = null;
  private hitstop = 0;
  private shake = 0;
  private aim = 0;
  private texts: { t: Text; life: number; vy: number }[] = [];
  private scale = 3;
  private cam = { x: 0, y: 0 };
  private mouseDown = { l: false, r: false };
  private log: string[] = [];
  private touch: TouchControls | null = null;

  constructor(private readonly game: Game) {}

  async enter(): Promise<void> {
    const res = await fetch(`${this.game.base}data/combat.json`);
    this.data = (await res.json()) as CombatData;
    this.dodge = new DodgeController(this.data.dodge);
    this.attack = new AttackController(this.data.weapons[0]);
    const ids = ['dungeon.roots_I.tiles', 'dungeon.roots_I.mobs', 'hero.male.base'];
    await this.game.assets.load(ids);
    this.art = ids.every((id) => this.game.assets.isFinal(id));
    this.heroSprite.anchor.set(0.5, 44 / 48);
    this.world.addChild(this.floorG, this.floorL, this.fx, this.mobL, this.heroSprite, this.actors);
    this.root.addChild(this.world);
    this.dom = h(
      'div',
      { class: 'arena-hud' },
      h('b', { text: 'Тестовая комната боя (только для автора)' }),
      (this.hudText = h('div', { class: 'arena-stats' })),
      h('div', {
        class: 'arena-help',
        text: 'Ходить: WASD или стик · Удар: Пробел, ЛКМ или X · Перекат: Shift, ПКМ или B · Оружие: 1–4, Q/E, LB/RB · Новая волна: R · Выход: Esc. Погреба и враги — графика ГПТ; кадров удара и переката у героя пока нет.',
      }),
    );
    this.game.ui.appendChild(this.dom);
    // Телефон: джойстик слева, справа — удар, перекат, смена оружия, выход.
    this.touch = new TouchControls(this.game.input, [
      { action: 'menu', label: 'Выход' },
      { action: 'hotbarNext', label: 'Оружие' },
      { action: 'inventory', label: 'Перекат' },
      { action: 'use', label: 'Удар', big: true },
    ]);
    this.game.ui.appendChild(this.touch.el);
    const canvas = this.game.app.canvas as HTMLCanvasElement;
    canvas.addEventListener('mousedown', this.onMouse);
    canvas.addEventListener('mouseup', this.onMouse);
    canvas.addEventListener('contextmenu', this.noMenu);
    canvas.addEventListener('mousemove', this.onMove);
    window.addEventListener('keydown', this.onKey);
    this.newFloor(1);
    (window as unknown as { arena: ArenaScene }).arena = this;
  }

  exit(): void {
    this.dom.remove();
    this.touch?.destroy();
    const canvas = this.game.app.canvas as HTMLCanvasElement;
    canvas.removeEventListener('mousedown', this.onMouse);
    canvas.removeEventListener('mouseup', this.onMouse);
    canvas.removeEventListener('contextmenu', this.noMenu);
    canvas.removeEventListener('mousemove', this.onMove);
    window.removeEventListener('keydown', this.onKey);
    this.root.destroy({ children: true });
  }

  resize(w: number, hgt: number): void {
    this.scale = Math.max(2, Math.round(Math.min(w, hgt) / 260));
    this.world.scale.set(this.scale);
  }

  private noMenu = (e: Event) => e.preventDefault();
  private mouseWorld: { x: number; y: number } | null = null;
  private onMove = (e: MouseEvent) => {
    const r = (e.target as HTMLElement).getBoundingClientRect();
    const k = (this.game.app.renderer.width / r.width) / this.scale;
    this.mouseWorld = { x: (e.clientX - r.left) * k - this.world.x / this.scale, y: (e.clientY - r.top) * k - this.world.y / this.scale };
  };
  private onMouse = (e: MouseEvent) => {
    const down = e.type === 'mousedown';
    if (e.button === 0) {
      if (down) this.attack.press();
      this.mouseDown.l = down;
    }
    if (e.button === 2 && down) this.tryDodge();
  };
  private onKey = (e: KeyboardEvent) => {
    if (e.code === 'KeyR') this.newFloor(this.floorNo, true);
    const n = Number(e.key);
    // 1–4: по одному оружию каждого рода ближнего и дальнего боя; Q/E — все восемь по кругу.
    if (n >= 1 && n <= 4) this.setWeapon([0, 3, 4, 5][n - 1]);
    if (e.code === 'KeyQ') this.setWeapon(this.weaponIdx - 1);
    if (e.code === 'KeyE') this.setWeapon(this.weaponIdx + 1);
  };

  private setWeapon(i: number): void {
    const list = this.data.weapons;
    this.weaponIdx = (i + list.length) % list.length;
    this.attack = new AttackController(list[this.weaponIdx]);
  }

  private newFloor(no: number, respawnOnly = false): void {
    this.floorNo = no;
    const fams = this.data.families.filter((f) => f.stratum === 1);
    this.plan = generateFloor(7, no, {
      families: fams.map((f) => [f.id, f.id === 'mob.rootgrub' ? 4 : f.id === 'mob.dustmouse' ? 3 : f.id === 'mob.claywarden' ? 2 : 1]),
      ores: [['ore', 0.2]],
    });
    if (!respawnOnly || !this.motor) {
      const col = new GridCollision(this.plan, () => this.rocks) as unknown as CollisionSystem;
      this.motor = new CharacterMotor(col, { walkSpeed: 72, altSpeedMultiplier: 1, altMode: 'walk', collider: { w: 8, h: 6 }, cornerAssist: 4, autoMoveArriveRadius: 1 });
    }
    this.motor.teleport(this.plan.entry.x * T + 8, this.plan.entry.y * T + 12);
    this.hero.hp = this.hero.maxHp;
    this.rocks = new Set(this.plan.rocks.map((r) => r.y * this.plan.w + r.x));
    this.broken = 0;
    this.ladder = this.plan.ladder;
    this.mobs = this.plan.enemies.map((e) => {
      const fam = fams.find((f) => f.id === e.family)!;
      const brain = new EnemyBrain(fam, fam.hp, fam.damage);
      const col = new GridCollision(this.plan, () => this.rocks) as unknown as CollisionSystem;
      const motor = new CharacterMotor(col, { walkSpeed: fam.speed, altSpeedMultiplier: 1, altMode: 'walk', collider: { w: 8, h: 6 }, cornerAssist: 3, autoMoveArriveRadius: 1 });
      motor.teleport(e.x * T + 8, e.y * T + 12);
      return { brain, motor, tele: 0, teleShape: null, strikeShow: 0, strikeShape: null, hitThisStrike: false };
    });
    this.shots = [];
    this.mobL.removeChildren();
    this.mobSprites = this.mobs.map(() => {
      const sp = new Sprite();
      sp.anchor.set(0.5, 0.875);
      this.mobL.addChild(sp);
      return sp;
    });
    this.drawFloor();
    this.say(`Этаж ${no}: ${{ crawl: 'лаз', cave: 'пещера', hall: 'зал', special: `особый (${this.plan.special})`, memory: 'камень-памятка', guardian: 'этаж стража' }[this.plan.kind]}, ${this.plan.w}×${this.plan.h}`);
  }

  private say(s: string): void {
    this.log.unshift(s);
    this.log = this.log.slice(0, 4);
  }

  private tile(col: number, row: number): Texture {
    return this.game.assets.frameAt('dungeon.roots_I.tiles', col, row);
  }

  private drawFloor(): void {
    const g = this.floorG.clear();
    const p = this.plan;
    if (!this.art) {
      for (let y = 0; y < p.h; y++)
        for (let x = 0; x < p.w; x++) g.rect(x * T, y * T, T, T).fill(p.cells[y * p.w + x] ? ((x + y) % 2 ? 0x8a6a4a : 0x83633f) : 0x3a2a1e);
      for (const i of this.rocks) g.roundRect((i % p.w) * T + 2, Math.floor(i / p.w) * T + 3, 12, 11, 4).fill(0x9a9088);
      if (this.ladder) g.rect(this.ladder.x * T + 3, this.ladder.y * T + 2, 10, 12).fill(0x2a1a10).stroke({ color: 0xf2c14e, width: 1 });
      return;
    }
    // ГПТ D1: пол — спокойные варианты чаще, заметные пятнами; стены — по маске соседей-пола.
    for (const c of this.floorL.removeChildren()) c.destroy();
    g.rect(-T * 4, -T * 4, (p.w + 8) * T, (p.h + 8) * T).fill(0x2b1c16);
    const dark = p.special === 'dark';
    const fr = dark ? 5 : 0;
    const wr = dark ? 6 : 1;
    const floor = (x: number, y: number) => x >= 0 && y >= 0 && x < p.w && y < p.h && !!p.cells[y * p.w + x];
    const hash = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663) ^ (this.floorNo * 83492791)) >>> 0;
    const put = (tex: Texture, x: number, y: number, alpha = 1) => {
      const sp = new Sprite(tex);
      sp.position.set(x * T, y * T);
      sp.alpha = alpha;
      this.floorL.addChild(sp);
      return sp;
    };
    for (let y = -1; y <= p.h; y++)
      for (let x = -1; x <= p.w; x++) {
        if (floor(x, y)) {
          const hv = hash(x, y) % 100;
          const v = hv < 70 ? 5 + (hv % 3) : hv < 82 ? 0 : hv < 90 ? 1 : hv < 95 ? 2 : hv < 98 ? 3 : 4;
          put(this.tile(v, fr), x, y);
          continue;
        }
        const mask = (floor(x, y - 1) ? 1 : 0) | (floor(x + 1, y) ? 2 : 0) | (floor(x, y + 1) ? 4 : 0) | (floor(x - 1, y) ? 8 : 0);
        if (mask) {
          put(this.tile(mask, wr), x, y);
          // Корни свисают со стен, обращённых к полу снизу (не на каждой клетке).
          if (mask & 4 && hash(x, y) % 5 === 0) put(this.tile(8 + (hash(y, x) % 8), 2), x, y);
          continue;
        }
        // Внутренние углы: пол только по диагонали.
        const diag = floor(x - 1, y - 1) ? 0 : floor(x + 1, y - 1) ? 1 : floor(x - 1, y + 1) ? 2 : floor(x + 1, y + 1) ? 3 : -1;
        if (diag >= 0) put(this.tile(diag, 2), x, y);
      }
    for (const i of this.rocks) {
      const x = i % p.w;
      const y = Math.floor(i / p.w);
      const ore = p.rocks.find((r) => r.x === x && r.y === y)?.ore;
      put(this.tile(ore ? 4 + (hash(x, y) % 2) : hash(x, y) % 3, 4), x, y);
    }
    if (this.ladder) put(this.tile(0, 3), this.ladder.x, this.ladder.y);
    if (p.memoryStone) put(this.tile(4, 3), p.memoryStone.x, p.memoryStone.y);
    for (const c of p.chests) put(this.tile(5, 3), c.x, c.y);
    // Лестница наверх — у входа.
    put(this.tile(1, 3), p.entry.x, p.entry.y - 1);
  }

  private tryDodge(): void {
    if (!this.attack.cancellable && this.attack.busy) return;
    const mv = this.game.input.moveVector();
    const dir = Math.hypot(mv.x, mv.y) > 0.1 ? mv : { x: Math.cos(this.aim), y: Math.sin(this.aim) };
    const v = this.dodge.start(this.hero, dir);
    if (v) {
      this.attack.cancel();
      this.motor.impulse(v.x, v.y, this.dodge.cfg.duration, 0.97);
    }
  }

  fixedUpdate(dt: number): void {
    const input = this.game.input;
    if (input.consume('use')) this.attack.press();
    if (input.consume('inventory') || input.consume('walk')) this.tryDodge();
    if (input.consume('hotbarNext')) this.setWeapon(this.weaponIdx + 1);
    if (input.consume('hotbarPrev')) this.setWeapon(this.weaponIdx - 1);
    if (input.consume('menu')) {
      void this.game.setScene(new MainMenuScene(this.game));
      return;
    }
    if (this.mouseDown.l) this.attack.press();
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }
    this.shake = Math.max(0, this.shake - dt);
    const hero = this.hero;
    // Прицел: мышь, иначе направление движения.
    const mv = input.moveVector();
    if (this.mouseWorld && input.lastDevice === 'keyboard') this.aim = Math.atan2(this.mouseWorld.y - (this.motor.y - 6), this.mouseWorld.x - this.motor.x);
    else if (Math.hypot(mv.x, mv.y) > 0.2) this.aim = Math.atan2(mv.y, mv.x);
    hero.facing = this.aim;
    // Движение героя.
    this.dodge.tick(dt);
    hero.tick(dt);
    if (hero.pendingKnock) {
      this.motor.impulse(hero.pendingKnock.x, hero.pendingKnock.y, 0.12, 0.85);
      hero.pendingKnock = null;
    }
    if (!this.motor.stepForced(dt)) {
      if (!hero.dead && !hero.immobile && !this.attack.busy) {
        this.motor.speedMultiplier = hero.speedMult;
        this.motor.step(mv, dt);
      } else this.motor.hold();
    }
    hero.x = this.motor.x;
    hero.y = this.motor.y - 4;
    // Удар героя.
    const ev = this.attack.tick(dt, hero, this.aim);
    if (ev.lunge && !this.motor.forced) this.motor.impulse(Math.cos(this.aim) * ev.lunge * 12, Math.sin(this.aim) * ev.lunge * 12, 0.08);
    if (ev.strike) {
      this.swing = { shape: ev.strike.shape, t: 0.1 };
      for (const m of this.mobs) {
        const f = m.brain.fighter;
        if (f.dead || !shapeHits(ev.strike.shape, f.x, f.y, f.radius) || !this.attack.firstHit(m)) continue;
        const r = f.takeHit(ev.strike.spec, hero.x, hero.y, this.rng);
        if (r.hit) {
          this.hitstop = Math.max(this.hitstop, r.hitstop);
          this.shake = r.crit || r.killed ? 0.15 : 0.06;
          this.popText(f.x, f.y - 12, `${r.damage}${r.crit ? '!' : ''}`, r.reason === 'guard' ? 0xaab4c0 : r.crit ? 0xf2c14e : 0xfff6e1);
          if (r.killed) this.say(`${m.brain.family.name} повержен`);
        }
      }
      // Камни: всё, что попало в зону удара (лестница — под одним из них, как в Stardew).
      let changed = false;
      for (const ri of [...this.rocks]) {
        const rx = (ri % this.plan.w) * T + 8;
        const ry = Math.floor(ri / this.plan.w) * T + 8;
        if (!shapeHits(ev.strike.shape, rx, ry, 6) || !this.attack.firstHit(`rock${ri}`)) continue;
        this.rocks.delete(ri);
        this.broken++;
        changed = true;
        if (!this.ladder && ladderUnderRock(this.broken, this.plan.rocks.length, this.rng.next())) {
          this.ladder = { x: ri % this.plan.w, y: Math.floor(ri / this.plan.w) };
          this.say('Под камнем — лестница вниз!');
        }
      }
      if (changed) this.drawFloor();
    }
    this.swing.t -= dt;
    // Враги.
    const heroPos = { x: hero.x, y: hero.y, alive: !hero.dead };
    let alive = 0;
    for (const m of this.mobs) {
      const f = m.brain.fighter;
      f.x = m.motor.x;
      f.y = m.motor.y - 4;
      f.tick(dt);
      if (f.dead) continue;
      alive++;
      if (f.pendingKnock) {
        m.motor.impulse(f.pendingKnock.x, f.pendingKnock.y, 0.14, 0.85);
        f.pendingKnock = null;
      }
      const o = m.brain.tick(dt, { hero: heroPos, heroLight: 1, rng: this.rng });
      if (o.telegraph) {
        m.tele = o.telegraph.duration;
        m.teleShape = o.telegraph.shape;
        m.hitThisStrike = false;
      }
      m.tele = Math.max(0, m.tele - dt);
      if (!m.motor.stepForced(dt)) {
        m.motor.speedMultiplier = o.speed / m.brain.family.speed;
        m.motor.step(o.move, dt);
      }
      if (o.strike) {
        m.strikeShow = 0.12;
        m.strikeShape = o.strike.shape;
        if (!m.hitThisStrike && shapeHits(o.strike.shape, hero.x, hero.y, hero.radius)) {
          const r = hero.takeHit(o.strike.spec, f.x, f.y, this.rng);
          if (r.hit) {
            m.hitThisStrike = true;
            hero.iframes = this.data.hero.hurtIframes;
            this.hitstop = Math.max(this.hitstop, 0.06);
            this.shake = 0.12;
            this.popText(hero.x, hero.y - 14, `−${r.damage}`, 0xe0603a);
          } else if (r.reason === 'iframes' && this.dodge.rolling) this.popText(hero.x, hero.y - 14, 'уворот', 0x9fd3ff);
        }
      }
      if (o.projectile) this.shots.push({ x: o.projectile.x, y: o.projectile.y, vx: Math.cos(o.projectile.dir) * o.projectile.speed, vy: Math.sin(o.projectile.dir) * o.projectile.speed, life: 2, spec: o.projectile.spec });
      m.strikeShow = Math.max(0, m.strikeShow - dt);
    }
    for (const s of this.shots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (Math.hypot(s.x - hero.x, s.y - hero.y) < hero.radius + 2 && hero.takeHit(s.spec, s.x, s.y, this.rng).hit) s.life = 0;
    }
    this.shots = this.shots.filter((s) => s.life > 0);
    // Всех победил — лестница поднимается из пола.
    if (alive === 0 && this.mobs.length && !this.ladder) {
      this.ladder = { x: Math.floor(hero.x / T), y: Math.floor((hero.y + 4) / T) + 1 };
      this.say('Все повержены: из пола поднялась лестница');
      this.drawFloor();
    }
    // Спуститься.
    if (this.ladder && Math.floor(hero.x / T) === this.ladder.x && Math.floor((hero.y + 4) / T) === this.ladder.y) this.newFloor(this.floorNo + 1);
    if (hero.dead) {
      this.say('Силы кончились. Утром — снова у кузни (здесь: R)');
    }
  }

  private swing: { shape: HitShape | null; t: number } = { shape: null, t: 0 };
  private lastHero = { x: 0, y: 0 };

  private popText(x: number, y: number, text: string, color: number): void {
    const t = new Text({ text, style: { fontFamily: 'Alegreya Sans', fontSize: 24, fill: color, stroke: { color: 0x2a1a10, width: 4 }, fontWeight: '700' } });
    t.anchor.set(0.5);
    t.scale.set(1 / 3);
    t.position.set(x, y);
    this.world.addChild(t);
    this.texts.push({ t, life: 0.7, vy: -22 });
  }

  private shape(g: Graphics, s: HitShape, color: number, alpha: number): void {
    if (s.kind === 'circle') g.circle(s.x, s.y, s.radius).fill({ color, alpha });
    else if (s.kind === 'arc') g.moveTo(s.x, s.y).arc(s.x, s.y, s.radius, s.dir - s.half, s.dir + s.half).lineTo(s.x, s.y).fill({ color, alpha });
    else {
      const ux = Math.cos(s.dir);
      const uy = Math.sin(s.dir);
      const px = -uy * (s.width / 2);
      const py = ux * (s.width / 2);
      g.poly([s.x + px, s.y + py, s.x + ux * s.length + px, s.y + uy * s.length + py, s.x + ux * s.length - px, s.y + uy * s.length - py, s.x - px, s.y - py]).fill({ color, alpha });
    }
  }

  render(alpha: number, frameDt: number): void {
    const hp = this.motor.interpolated(alpha);
    const vw = this.game.app.renderer.width / this.scale;
    const vh = this.game.app.renderer.height / this.scale;
    this.cam.x += (hp.x - this.cam.x) * 0.2;
    this.cam.y += (hp.y - this.cam.y) * 0.2;
    const sh = this.shake > 0 ? (Math.random() - 0.5) * 3 : 0;
    this.world.position.set(Math.round((vw / 2 - this.cam.x + sh) * this.scale), Math.round((vh / 2 - this.cam.y + sh) * this.scale));
    const fx = this.fx.clear();
    const a = this.actors.clear();
    // Замахи врагов: красная зона наполняется — успей уйти.
    for (const m of this.mobs) {
      if (m.brain.fighter.dead) continue;
      if (m.tele > 0 && m.teleShape) {
        const total = Math.max(0.3, m.brain.family.telegraph);
        this.shape(fx, { ...m.teleShape, x: m.brain.fighter.x, y: m.brain.fighter.y } as HitShape, 0xe0603a, 0.15 + 0.35 * (1 - m.tele / total));
      }
      if (m.strikeShow > 0 && m.strikeShape) this.shape(fx, m.strikeShape, 0xff3a1a, 0.55);
    }
    if (this.swing.t > 0 && this.swing.shape) this.shape(fx, this.swing.shape, 0xfff6e1, 0.45);
    for (const s of this.shots) fx.circle(s.x, s.y, 2.5).fill(0x8fd36a);
    // Враги: цвет по семье, вспышка при попадании, щит — дугой.
    const COLORS: Record<string, number> = { 'mob.rootgrub': 0xf1e4d0, 'mob.dustmouse': 0x8f8f96, 'mob.claywarden': 0xb0703e, 'mob.mouldling': 0x7fae5a };
    this.animT += frameDt;
    const FAM = ['mob.rootgrub', 'mob.dustmouse', 'mob.claywarden', 'mob.mouldling'];
    for (const [i, m] of this.mobs.entries()) {
      const sp = this.mobSprites[i];
      const f = m.brain.fighter;
      const row = FAM.indexOf(m.brain.family.id) * 2;
      if (!this.art || !sp || row < 0) {
        if (sp) sp.visible = false;
        continue;
      }
      const p = m.motor.interpolated(alpha);
      sp.position.set(p.x, p.y);
      sp.zIndex = p.y;
      const st = m.brain.state;
      let col: number;
      let r = row;
      if (f.dead) {
        const k = (m as Mob & { deadT?: number }).deadT = ((m as Mob & { deadT?: number }).deadT ?? 0) + frameDt;
        if (k > 0.5) {
          sp.visible = false;
          continue;
        }
        r = row + 1;
        col = 2 + Math.min(3, Math.floor(k / 0.12));
      } else if (f.flash > 0) {
        r = row + 1;
        col = Math.floor(this.animT * 10) % 2;
      } else if (st === 'windup' || st === 'strike') col = 4 + Math.min(3, Math.floor((1 - m.tele / Math.max(0.3, m.brain.family.telegraph)) * 3) + (st === 'strike' ? 1 : 0));
      else col = st === 'sleep' ? 0 : Math.floor(this.animT * 8) % 4;
      sp.visible = true;
      sp.texture = this.game.assets.frameAt('dungeon.roots_I.mobs', col, r);
      sp.scale.x = Math.cos(f.facing) < 0 ? -1 : 1;
      sp.tint = f.flash > 0 ? 0xffd0c0 : 0xffffff;
      if (!f.dead) a.rect(p.x - 8, p.y - 30, 16 * (f.hp / f.maxHp), 2).fill(0xe0603a);
    }
    for (const m of this.mobs) {
      const f = m.brain.fighter;
      if (f.dead || this.art) continue;
      const p = m.motor.interpolated(alpha);
      a.ellipse(p.x, p.y, f.radius, f.radius * 0.45).fill({ color: 0x000000, alpha: 0.25 });
      const swell = m.brain.family.role === 'bomber' && m.tele > 0 ? 1 + 0.5 * (1 - m.tele / 0.9) : 1;
      a.circle(p.x, p.y - 4, f.radius * swell).fill(f.flash > 0 ? 0xffffff : (COLORS[m.brain.family.id] ?? 0xcccccc));
      if (f.guard) a.moveTo(p.x - 4 + Math.cos(f.facing - f.guard.half) * (f.radius + 2) + 4, p.y - 4 + Math.sin(f.facing - f.guard.half) * (f.radius + 2)).arc(p.x, p.y - 4, f.radius + 2, f.facing - f.guard.half, f.facing + f.guard.half).stroke({ color: 0x5a3a20, width: 2 });
      a.rect(p.x - 8, p.y - 16 - f.radius, 16 * (f.hp / f.maxHp), 2).fill(0xe0603a);
    }
    // Герой.
    const hr = this.hero;
    const rolling = this.dodge.rolling;
    a.ellipse(hp.x, hp.y, 6, 2.6).fill({ color: 0x000000, alpha: 0.3 });
    if (this.art) {
      // Лист героя: ходьба/покой по направлению прицела. Кадров удара и переката ждём от ГПТ (D3).
      const c = Math.cos(this.aim);
      const sn = Math.sin(this.aim);
      const dir = Math.abs(c) > Math.abs(sn) ? (c > 0 ? 2 : 1) : sn > 0 ? 0 : 3;
      const moving = Math.hypot(this.motor.x - this.lastHero.x, this.motor.y - this.lastHero.y) > 0.05;
      this.lastHero = { x: this.motor.x, y: this.motor.y };
      const row = (moving ? 4 : 0) + dir;
      const col = moving ? Math.floor(this.animT * 10) % 6 : Math.floor(this.animT * 4) % 4;
      this.heroSprite.texture = this.game.assets.frameAt('hero.male.base', col, row);
      this.heroSprite.position.set(hp.x, hp.y);
      this.heroSprite.alpha = hr.iframes > 0 ? 0.6 : 1;
      this.heroSprite.tint = hr.flash > 0 ? 0xffc0b0 : 0xffffff;
      this.heroSprite.scale.set(rolling ? 1.12 : 1, rolling ? 0.8 : 1);
    } else {
      a.circle(hp.x, hp.y - 6, rolling ? 4.5 : 6).fill({ color: hr.flash > 0 ? 0xffffff : 0x4f7a32, alpha: hr.iframes > 0 ? 0.55 : 1 });
      a.moveTo(hp.x, hp.y - 6).lineTo(hp.x + Math.cos(this.aim) * 10, hp.y - 6 + Math.sin(this.aim) * 10).stroke({ color: 0xfff6e1, width: 1.5 });
    }
    for (const t of this.texts) {
      t.life -= frameDt;
      t.t.y += t.vy * frameDt;
      t.t.alpha = Math.max(0, t.life / 0.7);
    }
    for (const t of this.texts.filter((x) => x.life <= 0)) t.t.destroy();
    this.texts = this.texts.filter((x) => x.life > 0);
    const w = this.data.weapons[this.weaponIdx];
    const left = this.mobs.filter((m) => !m.brain.fighter.dead).length;
    this.hudText.replaceChildren(
      h('div', { text: `Здоровье: ${Math.ceil(hr.hp)} / ${hr.maxHp}${hr.statuses.size ? ` · ${[...hr.statuses.keys()].join(', ')}` : ''}` }),
      h('div', { text: `Оружие: ${w.name} (${w.kind}) · урон ${w.damage}` }),
      h('div', { text: `Этаж ${this.floorNo} · врагов: ${left} · камней: ${this.rocks.size}${this.ladder ? ' · лестница открыта' : ''}` }),
      h('div', { text: `Перекат: ${this.dodge.ready() ? 'готов' : '…'}` }),
      ...this.log.map((l) => h('small', { text: l })),
    );
  }
}
