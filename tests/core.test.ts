import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { DAY_END_MINUTE, DAY_START_MINUTE, GameClock, formatClock, parseClock } from '../src/core/GameClock';
import { CalendarSystem, DAYS_PER_SEASON } from '../src/core/CalendarSystem';
import { WorldState } from '../src/core/WorldState';
import { EntityManager } from '../src/core/EntityManager';
import { LightingModel } from '../src/systems/LightingSystem';
import { readJson } from './helpers';

describe('EventBus', () => {
  it('доставляет события, отписывается и переживает ошибки обработчиков', () => {
    const bus = new EventBus<{ a: number }>();
    const got: number[] = [];
    const off = bus.on('a', (v) => got.push(v));
    bus.on('a', () => {
      throw new Error('boom');
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    bus.emit('a', 1);
    off();
    bus.emit('a', 2);
    expect(got).toEqual([1]);
    spy.mockRestore();
  });
  it('once срабатывает один раз', () => {
    const bus = new EventBus<{ a: number }>();
    const fn = vi.fn();
    bus.once('a', fn);
    bus.emit('a', 1);
    bus.emit('a', 2);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('GameClock', () => {
  it('10 игровых минут = 7 реальных секунд', () => {
    const clock = new GameClock();
    clock.update(7000);
    expect(clock.displayMinute).toBe(DAY_START_MINUTE + 10);
    expect(formatClock(clock.displayMinute)).toBe('06:10');
  });

  it('тикает каждые 10 минут и не зависит от размера шага', () => {
    const ticksA: number[] = [];
    const a = new GameClock({ onTick: (m) => ticksA.push(m) });
    for (let i = 0; i < 60 * 21; i++) a.update(1000 / 60); // 21 с по 1/60
    const ticksB: number[] = [];
    const b = new GameClock({ onTick: (m) => ticksB.push(m) });
    b.update(21000);
    expect(ticksA).toEqual([370, 380, 390]);
    expect(ticksB).toEqual(ticksA);
  });

  it('останавливается при паузе и продолжает после снятия всех причин', () => {
    const clock = new GameClock();
    clock.pause('dialogue');
    clock.pause('menu');
    clock.update(70000);
    expect(clock.displayMinute).toBe(DAY_START_MINUTE);
    clock.resume('dialogue');
    clock.update(70000);
    expect(clock.displayMinute).toBe(DAY_START_MINUTE);
    clock.resume('menu');
    clock.update(7000);
    expect(clock.displayMinute).toBe(DAY_START_MINUTE + 10);
  });

  it('день заканчивается в 02:00 ровно один раз, через полночь', () => {
    const onDayEnd = vi.fn();
    const clock = new GameClock({ onDayEnd });
    clock.update(((DAY_END_MINUTE - DAY_START_MINUTE) * 700) + 50_000);
    clock.update(100_000);
    expect(onDayEnd).toHaveBeenCalledTimes(1);
    expect(formatClock(clock.displayMinute)).toBe('02:00');
    clock.startNewDay();
    expect(clock.displayMinute).toBe(DAY_START_MINUTE);
  });

  it('форматирует и разбирает время после полуночи', () => {
    expect(formatClock(24 * 60 + 30)).toBe('00:30');
    expect(parseClock('25:00')).toBe(1500);
    expect(() => parseClock('7')).toThrow();
  });
});

describe('CalendarSystem', () => {
  it('28 дней в сезоне, 4 сезона, новый год', () => {
    const c = new CalendarSystem();
    for (let i = 0; i < DAYS_PER_SEASON - 1; i++) c.advanceDay();
    expect(c.serialize()).toEqual({ day: 28, season: 'spring', year: 1 });
    expect(c.advanceDay()).toBe(true);
    expect(c.season).toBe('summer');
    for (let i = 0; i < DAYS_PER_SEASON * 3; i++) c.advanceDay();
    expect(c.serialize()).toEqual({ day: 1, season: 'spring', year: 2 });
    expect(c.totalDays).toBe(113);
  });
  it('дни недели и проверка при загрузке', () => {
    const c = new CalendarSystem();
    expect(c.weekday).toBe(0);
    c.deserialize({ day: 12, season: 'spring', year: 1 });
    expect(c.weekday).toBe(4); // пятница, как на референсе
    expect(() => c.deserialize({ day: 29, season: 'spring', year: 1 })).toThrow();
  });
});

describe('WorldState и EntityManager', () => {
  it('флаги, галерея и сериализация', () => {
    const changes: string[] = [];
    const w = new WorldState((k) => changes.push(k));
    w.setFlag('a', true);
    w.setFlag('a', true);
    w.incrementFlag('n', 2);
    w.unlockGallery('cutscene.intro');
    w.updateEntity('farm:rock_001', { removed: true });
    const copy = new WorldState();
    copy.deserialize(JSON.parse(JSON.stringify(w.serialize())));
    expect(copy.getFlag('n')).toBe(2);
    expect(copy.galleryEntries).toEqual(['cutscene.intro']);
    expect(copy.getEntityOverride('farm:rock_001')?.removed).toBe(true);
    expect(changes).toEqual(['a', 'n']);
  });
  it('уникальность id экземпляров', () => {
    const em = new EntityManager();
    em.registerDefinitions(readJson('data/entities.json').entities);
    em.spawn({ id: 'farm:x', defId: 'entity.mailbox', mapId: 'map.farm', x: 0, y: 0 });
    expect(() => em.spawn({ id: 'farm:x', defId: 'entity.mailbox', mapId: 'map.farm', x: 0, y: 0 })).toThrow();
    expect(() => em.spawn({ id: 'farm:y', defId: 'entity.nope', mapId: 'map.farm', x: 0, y: 0 })).toThrow();
  });
});

describe('Освещение', () => {
  const model = new LightingModel(readJson('data/lighting.json'));
  it('полдень — без затемнения, ночь — синяя и тёмная', () => {
    expect(model.colorAt(12 * 60)).toEqual({ r: 255, g: 255, b: 255 });
    const night = model.colorAt(23 * 60);
    expect(night.b).toBeGreaterThan(night.r);
    expect(night.r).toBeLessThan(120);
  });
  it('плавная смена и фазы суток', () => {
    const a = model.colorAt(18 * 60 + 30);
    const b = model.colorAt(18 * 60 + 31);
    expect(Math.abs(a.g - b.g)).toBeLessThan(3);
    expect(model.phaseAt(6 * 60 + 30)).toBe('dawn');
    expect(model.phaseAt(9 * 60)).toBe('morning');
    expect(model.phaseAt(14 * 60)).toBe('day');
    expect(model.phaseAt(19 * 60)).toBe('sunset');
    expect(model.phaseAt(25 * 60)).toBe('night');
  });
});
