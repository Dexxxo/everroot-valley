import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from './helpers';
import { AttackController, DodgeController, FACING_ANGLE, Fighter, Rng, scaleForFloor, shapeHits, type WeaponDef } from '../src/combat/CombatCore';
import { EnemyBrain, MIN_TELEGRAPH, type EnemyFamily } from '../src/combat/EnemyBrain';
import { CharacterMotor } from '../src/world/CharacterMotor';

const data = JSON.parse(readFileSync(resolve(ROOT, 'public/data/combat.json'), 'utf8')) as { weapons: WeaponDef[]; families: EnemyFamily[] };
const fam = (id: string) => data.families.find((f) => f.id === id)!;
const weapon = (id: string) => data.weapons.find((w) => w.id === id)!;
const DT = 1 / 60;

/** Прогнать врага, пока он не ударит; вернуть время от начала замаха до удара. */
function runUntilStrike(b: EnemyBrain, hero: { x: number; y: number }, max = 5): { telegraph: number; at: number } | null {
  let tele = -1;
  for (let t = 0; t < max; t += DT) {
    const o = b.tick(DT, { hero: { ...hero, alive: true }, heroLight: 0, rng: new Rng(1) });
    if (o.telegraph && tele < 0) tele = t;
    if (o.strike && tele >= 0) return { telegraph: o.telegraph?.duration ?? 0, at: t - tele };
  }
  return null;
}

describe('0.7.16: бой — уворот, удары, враги', () => {
  it('зоны ударов: дуга, линия, круг', () => {
    const arc = { kind: 'arc' as const, x: 0, y: 0, dir: 0, radius: 20, half: 0.8 };
    expect(shapeHits(arc, 15, 0, 4)).toBe(true);
    expect(shapeHits(arc, -15, 0, 4)).toBe(false);
    expect(shapeHits(arc, 0, 15, 2)).toBe(false);
    const line = { kind: 'line' as const, x: 0, y: 0, dir: Math.PI / 2, length: 30, width: 8 };
    expect(shapeHits(line, 0, 28, 3)).toBe(true);
    expect(shapeHits(line, 12, 20, 3)).toBe(false);
    expect(shapeHits({ kind: 'circle', x: 0, y: 0, radius: 10 }, 12, 0, 3)).toBe(true);
  });

  it('у каждого врага есть замах не короче 0,3 с — удар всегда можно прочитать', () => {
    for (const f of data.families) expect(Math.max(MIN_TELEGRAPH, f.telegraph)).toBeGreaterThanOrEqual(0.3);
    const b = new EnemyBrain(fam('mob.rootgrub'), 18, 6);
    b.fighter.x = 0;
    const r = runUntilStrike(b, { x: 12, y: 0 })!;
    expect(r).not.toBeNull();
    expect(r.at).toBeGreaterThanOrEqual(0.3);
  });

  it('перекат: неуязвимость с первого кадра, удар врага в это время не проходит; после — кулдаун', () => {
    const hero = new Fighter({ hp: 100 });
    const d = new DodgeController();
    const v = d.start(hero, { x: 1, y: 0 });
    expect(v).not.toBeNull();
    expect(hero.iframes).toBeGreaterThan(0.2);
    const r = hero.takeHit({ damage: 10 }, 5, 0, new Rng(1));
    expect(r.hit).toBe(false);
    expect(r.reason).toBe('iframes');
    expect(hero.hp).toBe(100);
    expect(d.start(hero, { x: 1, y: 0 })).toBeNull();
    for (let t = 0; t < 0.8; t += DT) {
      d.tick(DT);
      hero.tick(DT);
    }
    expect(d.ready()).toBe(true);
    expect(hero.takeHit({ damage: 10 }, 5, 0, new Rng(1)).hit).toBe(true);
  });

  it('мотор: перекат и отбрасывание проходят нужное расстояние', () => {
    const m = new CharacterMotor(null);
    m.teleport(0, 0);
    const d = new DodgeController();
    const v = d.start(new Fighter({ hp: 10 }), { x: 0, y: 1 })!;
    m.impulse(v.x, v.y, d.cfg.duration);
    for (let i = 0; i < 40 && m.forced; i++) m.stepForced(DT);
    expect(m.y).toBeGreaterThan(36);
    expect(m.y).toBeLessThan(44);
    expect(m.forced).toBeNull();
  });

  it('клинок: серия из трёх ударов, третий сильнее; нажатие заранее не теряется', () => {
    const hero = new Fighter({ hp: 100 });
    const a = new AttackController(weapon('weapon.copper_sword'));
    const damages: number[] = [];
    a.press();
    for (let t = 0; t < 2 && damages.length < 3; t += DT) {
      const ev = a.tick(DT, hero, FACING_ANGLE.right);
      if (ev.strike && a.firstHit('враг')) {
        damages.push(Math.round(ev.strike.spec.damage));
        a.press();
      }
    }
    expect(damages).toEqual([14, 15, 21]);
  });

  it('пауза между ударами сбрасывает серию', () => {
    const hero = new Fighter({ hp: 100 });
    const a = new AttackController(weapon('weapon.copper_sword'));
    a.press();
    for (let t = 0; t < 0.4; t += DT) a.tick(DT, hero, 0);
    for (let t = 0; t < 1; t += DT) a.tick(DT, hero, 0);
    a.press();
    let idx = -1;
    for (let t = 0; t < 0.3 && idx < 0; t += DT) {
      const ev = a.tick(DT, hero, 0);
      if (ev.strike) idx = ev.strike.comboIndex;
    }
    expect(idx).toBe(0);
  });

  it('глиняный сторож: спереди щит держит урон, сбоку — полный; молот пробивает щит', () => {
    const b = new EnemyBrain(fam('mob.claywarden'), 40, 10);
    b.fighter.facing = 0;
    const rng = new Rng(3);
    const front = b.fighter.takeHit({ damage: 20, critChance: 0 }, 10, 0, rng);
    expect(front.reason).toBe('guard');
    expect(front.damage).toBe(4);
    b.fighter.iframes = 0;
    const side = b.fighter.takeHit({ damage: 20, critChance: 0 }, 0, 10, rng);
    expect(side.damage).toBe(20);
    const smash = b.fighter.takeHit({ damage: 10, critChance: 0, breaksGuard: true }, 10, 0, rng);
    expect(smash.damage).toBe(10);
  });

  it('щитоносец поворачивается медленно: если обежать, он не успевает', () => {
    const b = new EnemyBrain(fam('mob.claywarden'), 40, 10);
    b.state = 'approach';
    b.fighter.facing = 0;
    b.tick(0.1, { hero: { x: -30, y: 0, alive: true }, heroLight: 0, rng: new Rng(1) });
    expect(Math.abs(b.fighter.facing)).toBeLessThan(0.3);
  });

  it('плесенник раздувается почти секунду и взрывается облаком спор с отравлением', () => {
    const b = new EnemyBrain(fam('mob.mouldling'), 12, 12);
    let tele = 0;
    let exploded = false;
    for (let t = 0; t < 4 && !exploded; t += DT) {
      const o = b.tick(DT, { hero: { x: 10, y: 0, alive: true }, heroLight: 0, rng: new Rng(1) });
      if (o.telegraph) tele = o.telegraph.duration;
      if (o.exploded) {
        exploded = true;
        expect(o.strike?.spec.status).toBe('poison');
      }
    }
    expect(tele).toBeGreaterThanOrEqual(0.9);
    expect(exploded).toBe(true);
    expect(b.fighter.dead).toBe(true);
  });

  it('пыльники боятся фонаря: держатся на краю света', () => {
    const b = new EnemyBrain(fam('mob.dustmouse'), 8, 3);
    b.state = 'approach';
    const o = b.tick(DT, { hero: { x: 20, y: 0, alive: true }, heroLight: 1, rng: new Rng(1) });
    expect(o.move.x).toBeLessThan(0);
    expect(o.strike).toBeUndefined();
  });

  it('после удара враг открыт: окно для ответа', () => {
    const b = new EnemyBrain(fam('mob.rootgrub'), 18, 6);
    runUntilStrike(b, { x: 12, y: 0 });
    let openFor = 0;
    for (let t = 0; t < 2; t += DT) {
      b.tick(DT, { hero: { x: 12, y: 0, alive: true }, heroLight: 0, rng: new Rng(1) });
      if (b.state === 'recover') openFor += DT;
    }
    expect(openFor).toBeGreaterThan(0.45);
  });

  it('эффекты: отравление наносит урон со временем, сытость лечит', () => {
    const f = new Fighter({ hp: 50 });
    f.addStatus('poison');
    for (let t = 0; t < 6.5; t += DT) f.tick(DT);
    expect(f.hp).toBeCloseTo(38, 5);
    f.addStatus('fed');
    for (let t = 0; t < 5; t += DT) f.tick(DT);
    expect(f.hp).toBeGreaterThan(41);
  });

  it('этажи: враги крепчают плавно', () => {
    expect(scaleForFloor({ hp: 100, damage: 10 }, 0)).toEqual({ hp: 100, damage: 10 });
    expect(scaleForFloor({ hp: 100, damage: 10 }, 50)).toEqual({ hp: 200, damage: 18 });
  });
});
