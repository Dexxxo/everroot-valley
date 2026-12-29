import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { IndexedDBStorageAdapter, MemoryStorageAdapter, SaveSystem, migrate, type SaveData } from '../src/systems/SaveSystem';
import { InventorySystem } from '../src/systems/InventorySystem';
import { RelationshipSystem } from '../src/systems/RelationshipSystem';
import { MemorySystem } from '../src/systems/MemorySystem';
import { ReputationSystem } from '../src/systems/ReputationSystem';
import { forecastWeather } from '../src/systems/WeatherSystem';
import { readJson } from './helpers';

const items = readJson('data/items.json').items;
const lookup = (id: string) => items.find((i: any) => i.id === id);

export function sampleSave(slot = 'auto', savedAt = 1000): Omit<SaveData, 'version'> {
  return {
    slot,
    savedAt,
    playTimeMs: 0,
    player: { name: 'Алина', farmName: 'Ручей', favoriteActivity: 'fishing', hero: 'hero.female', outfit: 'default', mapId: 'map.farm', x: 100.5, y: 200.25, facing: 'left', gold: 500 },
    clock: { minute: 400 },
    calendar: { day: 3, season: 'spring', year: 1 },
    world: { flags: { 'intro.completed': true }, entities: {}, seenScripts: [], gallery: ['cutscene.intro'] },
    inventory: { size: 36, slots: [], selected: 0 },
    relationships: { relationships: [] },
    memory: { entries: [], nextId: 1 },
    reputation: { communities: {} },
  };
}

describe('SaveSystem', () => {
  it('сохраняет, загружает и выбирает самое свежее', async () => {
    const saves = new SaveSystem(new MemoryStorageAdapter());
    await saves.save(sampleSave('auto', 1000));
    await saves.save(sampleSave('manual', 2000));
    const latest = await saves.latest();
    expect(latest?.slot).toBe('manual');
    expect(latest?.player.x).toBe(100.5);
    expect((await saves.list()).map((s) => s.slot)).toEqual(['manual', 'auto']);
  });
  it('0.7.12: перед перезаписью автосохранения остаётся резервная копия; битое автосохранение не мешает «Продолжить»', async () => {
    const storage = new MemoryStorageAdapter();
    const saves = new SaveSystem(storage);
    await saves.save(sampleSave('auto', 1000));
    const second = sampleSave('auto', 2000);
    second.player.gold = 900;
    await saves.save(second);
    expect((await saves.load('auto.bak'))?.player.gold).toBe(500);
    await storage.set('save:auto', { broken: true });
    const latest = await saves.latest();
    expect(latest?.slot).toBe('auto.bak');
  });

  it('0.7.12: экспорт и импорт сохранения файлом', async () => {
    const saves = new SaveSystem(new MemoryStorageAdapter());
    await saves.save(sampleSave('auto', 1000));
    const text = (await saves.exportText('auto'))!;
    const other = new SaveSystem(new MemoryStorageAdapter());
    const data = await other.importText(text);
    expect(data.slot).toBe('import');
    expect(data.player.name).toBe('Алина');
    await expect(other.importText('не json')).rejects.toThrow(/не файл/);
  });

  it('работает поверх IndexedDB', async () => {
    const saves = new SaveSystem(new IndexedDBStorageAdapter('test-db'));
    await saves.save(sampleSave('auto'));
    expect((await saves.load('auto'))?.player.name).toBe('Алина');
    expect(await saves.hasAnySave()).toBe(true);
  });
  it('отклоняет повреждённые данные и сохранения из будущей версии', async () => {
    const saves = new SaveSystem(new MemoryStorageAdapter());
    const bad = sampleSave();
    (bad.player as any).name = '';
    await expect(saves.save(bad)).rejects.toThrow();
    expect(() => migrate({ ...sampleSave(), version: 999 })).toThrow(/новой версией/);
  });
  it('мигрирует старые версии по цепочке', () => {
    const migrations = { 1: (d: any) => ({ ...d, version: 2, extra: 'x' }) };
    const out = migrate({ ...sampleSave(), version: 1 }, 2, migrations) as any;
    expect(out.version).toBe(2);
    expect(out.extra).toBe('x');
  });
  it('настройки хранятся отдельно и дополняются значениями по умолчанию', async () => {
    const saves = new SaveSystem(new MemoryStorageAdapter());
    await saves.saveSettings({ musicVolume: 0.2 });
    expect(await saves.loadSettings({ musicVolume: 0.7, sfxVolume: 0.8 })).toEqual({ musicVolume: 0.2, sfxVolume: 0.8 });
  });
});

describe('InventorySystem', () => {
  it('стопки, переполнение и удаление', () => {
    const inv = new InventorySystem(lookup, 3);
    expect(inv.add('item.tool.hoe')).toBe(0);
    expect(inv.add('item.tool.axe')).toBe(0);
    expect(inv.add('item.wood', 1500)).toBe(501);
    expect(inv.count('item.wood')).toBe(999);
    expect(inv.remove('item.wood', 1000)).toBe(false);
    expect(inv.remove('item.wood', 999)).toBe(true);
    expect(inv.slots[2]).toBeNull();
    expect(() => inv.add('item.nope')).toThrow();
  });
  it('сериализация', () => {
    const inv = new InventorySystem(lookup);
    inv.add('item.stone', 5);
    inv.select(13);
    const copy = new InventorySystem(lookup);
    copy.deserialize(inv.serialize());
    expect(copy.count('item.stone')).toBe(5);
    expect(copy.selected).toBe(1);
  });
});

describe('Социальная модель', () => {
  it('направленные отношения с ограничениями шкал', () => {
    const r = new RelationshipSystem();
    r.adjust('npc.a', 'npc.b', 'trust', 150);
    r.adjust('npc.a', 'npc.b', 'resentment', -10);
    expect(r.get('npc.a', 'npc.b').stats.trust).toBe(100);
    expect(r.get('npc.a', 'npc.b').stats.resentment).toBe(0);
    expect(r.get('npc.b', 'npc.a').stats.trust).toBe(0); // независимость направлений
    r.setStatus('npc.a', 'npc.b', 'dating');
    expect(r.get('npc.b', 'npc.a').statuses).toEqual(['dating']);
    r.clearStatus('npc.a', 'npc.b', 'dating');
    const copy = new RelationshipSystem();
    copy.deserialize(JSON.parse(JSON.stringify(r.serialize())));
    expect(copy.get('npc.a', 'npc.b').stats.trust).toBe(100);
  });
  it('память: значимость затухает, важное помнится, ёмкость ограничена', () => {
    const m = new MemorySystem();
    m.capacityPerOwner = 3;
    m.remember({ owner: 'npc.a', type: 'gift', summary: 'мелочь', subjects: ['player'], importance: 0.2, valence: 0.5, day: 1 });
    m.remember({ owner: 'npc.a', type: 'wedding', summary: 'свадьба', subjects: ['player'], importance: 0.95, valence: 1, day: 1 });
    expect(m.recall('npc.a', 100)[0].type).toBe('wedding');
    m.remember({ owner: 'npc.a', type: 'insult', summary: 'обида', subjects: ['player'], importance: 0.6, valence: -1, day: 100 });
    m.remember({ owner: 'npc.a', type: 'help', summary: 'помощь', subjects: ['player'], importance: 0.5, valence: 0.8, day: 100 });
    expect(m.recall('npc.a', 100)).toHaveLength(3);
    expect(m.recall('npc.a', 100).some((e) => e.type === 'gift')).toBe(false);
    expect(m.sentiment('npc.a', 'player', 100)).toBeGreaterThan(-1);
  });
  it('репутация ограничена ±100', () => {
    const r = new ReputationSystem();
    r.adjust('evervud', 250);
    expect(r.get('evervud')).toBe(100);
  });
  it('прогноз погоды детерминирован', () => {
    const defs = [
      { id: 'sunny' as const, label: '', chance: { spring: 0.7 }, effects: [] },
      { id: 'rain' as const, label: '', chance: { spring: 0.3 }, effects: [] },
    ];
    const a = Array.from({ length: 20 }, (_, d) => forecastWeather(d, 'spring', 42, defs));
    const b = Array.from({ length: 20 }, (_, d) => forecastWeather(d, 'spring', 42, defs));
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(2);
  });
});

import { FallbackStorage } from '../src/systems/SaveSystem';
describe('FallbackStorage', () => {
  it('переключается на запасное хранилище, если основное падает', async () => {
    const broken = { get: async () => { throw new Error('нет IDB'); }, set: async () => { throw new Error('нет IDB'); }, delete: async () => {}, keys: async () => { throw new Error('нет'); } };
    const st = new FallbackStorage([broken as any, new MemoryStorageAdapter()]);
    await st.set('a', 1);
    expect(await st.get('a')).toBe(1);
    expect(st.degraded).toBe(true);
  });
});
