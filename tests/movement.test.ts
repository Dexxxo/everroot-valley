import { describe, expect, it } from 'vitest';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { CameraController, computeIntegerScale } from '../src/systems/CameraController';
import { CharacterMotor, DEFAULT_MOTOR_CONFIG, facingFromVector } from '../src/world/CharacterMotor';
import { AnimationController } from '../src/systems/AnimationSystem';
import { ActionBuffer, CharacterStateMachine } from '../src/world/CharacterStateMachine';
import { readJson } from './helpers';

const STEP = 1 / 60;
const layout = readJson('data/assets.json').layouts.find((l: any) => l.id === 'humanoid_32x48');

/** Имитирует игровой цикл Game: фиксированный шаг 1/60 при произвольной частоте кадров. */
function simulate(motor: CharacterMotor, dir: { x: number; y: number }, seconds: number, fps: number) {
  let acc = 0;
  const frame = 1 / fps;
  for (let t = 0; t < seconds - 1e-9; t += frame) {
    acc += frame;
    let steps = 0;
    while (acc >= STEP - 1e-12 && steps < 5) {
      motor.step(dir, STEP);
      acc -= STEP;
      steps++;
    }
  }
}

describe('CharacterMotor', () => {
  it('64 px/с независимо от FPS (30, 60, 144)', () => {
    for (const fps of [30, 60, 144]) {
      const m = new CharacterMotor(null);
      simulate(m, { x: 1, y: 0 }, 2, fps);
      expect(m.x).toBeCloseTo(128, 0);
    }
  });
  it('диагональ нормализована', () => {
    const m = new CharacterMotor(null);
    for (let i = 0; i < 60; i++) m.step({ x: 1, y: 1 }, STEP);
    expect(Math.hypot(m.x, m.y)).toBeCloseTo(64, 3);
  });
  it('мгновенная остановка без скольжения', () => {
    const m = new CharacterMotor(null);
    m.step({ x: 1, y: 0 }, STEP);
    const x = m.x;
    const r = m.step({ x: 0, y: 0 }, STEP);
    expect(m.x).toBe(x);
    expect(r.moving).toBe(false);
  });
  it('альтернативный режим и временные эффекты скорости', () => {
    const m = new CharacterMotor(null);
    m.altMode = true;
    m.speedMultiplier = 1.2;
    for (let i = 0; i < 60; i++) m.step({ x: 1, y: 0 }, STEP);
    expect(m.x).toBeCloseTo(64 * 1.5 * 1.2, 3);
  });
  it('интерполяция и телепорт без «размазывания»', () => {
    const m = new CharacterMotor(null);
    m.step({ x: 1, y: 0 }, STEP);
    expect(m.interpolated(0.5).x).toBeCloseTo(64 * STEP * 0.5, 5);
    m.teleport(100, 100);
    expect(m.interpolated(0.3)).toEqual({ x: 100, y: 100 });
  });
  it('направление на диагонали не мигает', () => {
    expect(facingFromVector(0.7, 0.7, 'down')).toBe('down');
    expect(facingFromVector(0.7, 0.7, 'right')).toBe('right');
    expect(facingFromVector(0.7, 0.7, 'up')).toBe('right');
    expect(facingFromVector(-1, 0.2, 'down')).toBe('left');
  });
});

describe('Коллизии', () => {
  function world() {
    const c = new CollisionSystem(20, 20, 16);
    for (let y = 0; y < 20; y++) c.setSolidTile(10, y, true); // стена x 160..176
    c.addStatic('tree', { x: 40, y: 100, w: 12, h: 8 });
    return c;
  }
  it('не проходит сквозь стену и не застревает, скользит вдоль', () => {
    const c = world();
    const m = new CharacterMotor(c);
    m.teleport(150, 60);
    for (let i = 0; i < 120; i++) m.step({ x: 1, y: 1 }, STEP);
    const box = m.colliderAt();
    expect(box.x + box.w).toBeLessThanOrEqual(160);
    expect(m.y).toBeGreaterThan(100); // скольжение вниз вдоль стены
  });
  it('огибает угол препятствия', () => {
    const c = world();
    const m = new CharacterMotor(c, { ...DEFAULT_MOTOR_CONFIG, cornerAssist: 5 });
    // Идём вверх, задевая правый край «дерева» на 3 пикселя.
    m.teleport(55, 130);
    for (let i = 0; i < 90; i++) m.step({ x: 0, y: -1 }, STEP);
    expect(m.y).toBeLessThan(100);
  });
  it('граница карты непроходима, статические объекты удаляются', () => {
    const c = world();
    expect(c.isBlocked({ x: -1, y: 5, w: 4, h: 4 })).toBe(true);
    expect(c.isBlocked({ x: 42, y: 102, w: 4, h: 4 })).toBe(true);
    c.removeStatic('tree');
    expect(c.isBlocked({ x: 42, y: 102, w: 4, h: 4 })).toBe(false);
  });
  it('большой шаг не туннелирует сквозь тонкую стену', () => {
    const c = new CollisionSystem(10, 10, 16);
    c.addStatic('thin', { x: 50, y: 0, w: 1, h: 160 });
    const r = c.move({ x: 30, y: 20, w: 10, h: 6 }, 40, 0);
    expect(r.x + 10).toBeLessThanOrEqual(50);
  });
});

describe('Камера', () => {
  it('держится в границах и центрирует маленькие карты', () => {
    const cam = new CameraController(960, 704);
    cam.setViewSize(480, 270);
    cam.centerOn(10, 10);
    expect([cam.x, cam.y]).toEqual([0, 0]);
    cam.centerOn(5000, 5000);
    expect([cam.x, cam.y]).toEqual([480, 434]);
    const small = new CameraController(200, 100);
    small.setViewSize(480, 270);
    small.centerOn(0, 0);
    expect(small.x).toBe(-140);
  });
  it('целочисленный масштаб', () => {
    expect(computeIntegerScale(1920, 1080)).toBe(4);
    expect(computeIntegerScale(1170, 2532)).toBe(4);
    expect(computeIntegerScale(640, 360)).toBe(1);
    expect(computeIntegerScale(1920, 1080, 270, 3)).toBe(3);
    // 0.7.14: телефон в портрете — по длинной стороне, ~12×26 тайлов, а не вся карта.
    expect(computeIntegerScale(1170, 2532, 288, 0, 448)).toBe(6);
    expect(computeIntegerScale(1920, 1080, 288, 0, 448)).toBe(4);
  });
});

describe('AnimationController', () => {
  it('ходьба синхронизирована с расстоянием и стоит у стены', () => {
    const a = new AnimationController(layout);
    a.play('walk', 'down');
    const before = a.frame.column;
    a.advanceDistance(0);
    expect(a.frame.column).toBe(before);
    a.advanceDistance(36 / 6 + 0.01);
    expect(a.frame.column).toBe(1);
    a.update(10); // время не двигает шаги
    expect(a.frame.column).toBe(1);
  });
  it('не перезапускается повторным play и сохраняет фазу при смене направления', () => {
    const a = new AnimationController(layout);
    a.play('walk', 'down');
    a.advanceDistance(13);
    const col = a.frame.column;
    a.play('walk', 'left');
    expect(a.frame.column).toBe(col);
    expect(a.frame.row).toBe(layout.animations.walk.rows.left);
    a.play('run', 'left', { keepPhase: true });
    expect(a.frame.column).toBe(col);
  });
  it('события шагов и действий срабатывают ровно один раз', () => {
    const a = new AnimationController(layout);
    const events: string[] = [];
    a.onEvent((e) => events.push(e));
    a.play('walk', 'down');
    a.advanceDistance(36 * 2); // два полных цикла одним большим шагом
    expect(events.filter((e) => e === 'footstep_left')).toHaveLength(2);
    expect(events.filter((e) => e === 'footstep_right')).toHaveLength(2);
    events.length = 0;
    a.play('water', 'down');
    for (let i = 0; i < 120; i++) a.update(STEP);
    expect(events).toEqual(['water_release', 'action_complete']);
    expect(a.finished).toBe(true);
  });
});

describe('Машина состояний и буфер ввода', () => {
  it('запрещает несовместимые действия и вызывает выход один раз', () => {
    const sm = new CharacterStateMachine();
    let released = 0;
    expect(sm.enter('sitting', () => released++)).toBe(true);
    expect(sm.enter('moving')).toBe(true);
    expect(released).toBe(1);
    sm.enter('usingTool');
    expect(sm.enter('casting')).toBe(false);
    sm.finish();
    expect(sm.state).toBe('idle');
    sm.enter('sleeping');
    expect(sm.enter('moving')).toBe(false);
  });
  it('буфер ограничен по размеру и времени', () => {
    const b = new ActionBuffer<string>(2, 300);
    b.push('a', 0);
    b.push('b', 10);
    b.push('c', 20);
    expect(b.length).toBe(2);
    expect(b.take(100)).toBe('b');
    expect(b.take(1000)).toBeUndefined();
  });
});

describe('Раскладка животных quadruped_32x24', () => {
  const quad = (readJson('data/assets.json') as { layouts: { id: string }[] }).layouts.find((l) => l.id === 'quadruped_32x24') as never;
  it('вправо — строка «вбок», влево — та же строка зеркалом; вниз и вверх — свои строки', () => {
    const a = new AnimationController(quad);
    a.play('walk', 'right');
    expect(a.frame).toMatchObject({ row: 4, mirror: false });
    a.setDirection('left');
    expect(a.frame).toMatchObject({ row: 4, mirror: true });
    a.setDirection('up');
    expect(a.frame).toMatchObject({ row: 5, mirror: false });
    a.play('sleep', 'left');
    expect(a.frame).toMatchObject({ row: 13, mirror: true });
  });

  it('у людей зеркала нет: влево — своя строка', () => {
    const a = new AnimationController(layout);
    a.play('walk', 'left');
    expect(a.frame.mirror).toBeFalsy();
  });
});
