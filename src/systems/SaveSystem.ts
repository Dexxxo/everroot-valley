import type { CalendarState } from '../core/CalendarSystem';
import type { GameClockState } from '../core/GameClock';
import type { WorldStateData } from '../core/WorldState';
import type { Direction, HeroVariantId } from '../data/types';
import type { InventoryState } from './InventorySystem';
import type { RelationshipState } from './RelationshipSystem';
import type { MemoryState } from './MemorySystem';
import type { ReputationState } from './ReputationSystem';

/**
 * Сохранение и загрузка. Хранилище — IndexedDB (запасной вариант — localStorage,
 * в тестах — память). Формат версионируется: при изменении структуры добавьте миграцию
 * в MIGRATIONS, и старые сохранения продолжат загружаться.
 */
export const SAVE_VERSION = 3;

export interface PlayerProfile {
  name: string;
  farmName: string;
  favoriteActivity: string;
  hero: HeroVariantId;
  outfit: string;
}

export interface SaveData {
  version: number;
  slot: string;
  savedAt: number;
  /** Суммарное реальное время в игре, мс. */
  playTimeMs: number;
  player: PlayerProfile & { mapId: string; x: number; y: number; facing: Direction; gold: number };
  clock: GameClockState;
  calendar: CalendarState;
  world: WorldStateData;
  inventory: InventoryState;
  relationships: RelationshipState;
  memory: MemoryState;
  reputation: ReputationState;
  /** Состояние систем-расширений (этап 02+): мебель, характеристики, навыки, магия… */
  ext?: Record<string, unknown>;
}

export interface SaveSummary {
  slot: string;
  savedAt: number;
  playerName: string;
  farmName: string;
  calendar: CalendarState;
  minute: number;
}

export interface StorageAdapter {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

// ---------- Адаптеры хранилища ----------

export class MemoryStorageAdapter implements StorageAdapter {
  private data = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> {
    const v = this.data.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, structuredClone(value));
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }
  async keys(): Promise<string[]> {
    return [...this.data.keys()];
  }
}

export class IndexedDBStorageAdapter implements StorageAdapter {
  private dbPromise: Promise<IDBDatabase> | null = null;
  constructor(
    private readonly dbName = 'everroot-valley',
    private readonly storeName = 'kv',
    private readonly factory: IDBFactory = globalThis.indexedDB,
  ) {}

  static isAvailable(factory: IDBFactory | undefined = globalThis.indexedDB): boolean {
    return typeof factory !== 'undefined' && factory !== null;
  }

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const req = this.factory.open(this.dbName, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(this.storeName);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return this.dbPromise;
  }

  private async tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(this.storeName, mode);
      const req = fn(transaction.objectStore(this.storeName));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async get<T>(key: string): Promise<T | undefined> {
    return (await this.tx('readonly', (s) => s.get(key))) as T | undefined;
  }
  async set<T>(key: string, value: T): Promise<void> {
    await this.tx('readwrite', (s) => s.put(value, key));
  }
  async delete(key: string): Promise<void> {
    await this.tx('readwrite', (s) => s.delete(key));
  }
  async keys(): Promise<string[]> {
    return (await this.tx('readonly', (s) => s.getAllKeys())).map(String);
  }
}

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly prefix = 'everroot:') {}
  async get<T>(key: string): Promise<T | undefined> {
    const raw = localStorage.getItem(this.prefix + key);
    return raw === null ? undefined : (JSON.parse(raw) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    localStorage.setItem(this.prefix + key, JSON.stringify(value));
  }
  async delete(key: string): Promise<void> {
    localStorage.removeItem(this.prefix + key);
  }
  async keys(): Promise<string[]> {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(this.prefix)) out.push(k.slice(this.prefix.length));
    }
    return out;
  }
}

/**
 * Хранилище с запасными вариантами: IndexedDB → localStorage → память.
 * В песочницах (встроенные просмотрщики, приватный режим) IndexedDB может быть недоступна —
 * игра не должна из-за этого падать; в памяти сохранения живут до закрытия вкладки.
 */
export class FallbackStorage implements StorageAdapter {
  private index = 0;
  constructor(private readonly chain: StorageAdapter[]) {}

  get degraded(): boolean {
    return this.index > 0;
  }

  private async run<T>(op: (s: StorageAdapter) => Promise<T>): Promise<T> {
    for (;;) {
      try {
        return await op(this.chain[this.index]);
      } catch (err) {
        if (this.index >= this.chain.length - 1) throw err;
        console.warn('[SaveSystem] хранилище недоступно, переключаюсь на запасное', err);
        this.index++;
      }
    }
  }

  get<T>(key: string) {
    return this.run((s) => s.get<T>(key));
  }
  set<T>(key: string, value: T) {
    return this.run((s) => s.set(key, value));
  }
  delete(key: string) {
    return this.run((s) => s.delete(key));
  }
  keys() {
    return this.run((s) => s.keys());
  }
}

export function createDefaultStorage(): StorageAdapter {
  const chain: StorageAdapter[] = [];
  try {
    if (IndexedDBStorageAdapter.isAvailable()) chain.push(new IndexedDBStorageAdapter());
  } catch {
    /* недоступно */
  }
  try {
    if (typeof localStorage !== 'undefined') chain.push(new LocalStorageAdapter());
  } catch {
    /* недоступно */
  }
  chain.push(new MemoryStorageAdapter());
  return new FallbackStorage(chain);
}

// ---------- Миграции ----------

type Migration = (data: any) => any;
/** MIGRATIONS[n] переводит сохранение версии n в версию n + 1. */
export const MIGRATIONS: Record<number, Migration> = {
  /**
   * 1 → 2 (этап 02): появились характеристики, эффекты, навыки, открытия, магия, мебель.
   * Старое сохранение получает значения по умолчанию; игрок остаётся там же, где был.
   * Если сохранение сделано внутри мира, флаг входа в дом не ставится — откроется естественно.
   */
  1: (d) => ({
    ...d,
    version: 2,
    ext: {
      ...(d.ext ?? {}),
      stats: d.ext?.stats ?? { values: { health: 100, energy: 100, mana: 100 } },
      effects: d.ext?.effects ?? { active: [] },
      skills: d.ext?.skills ?? { xp: {} },
      unlocks: d.ext?.unlocks ?? { unlocked: [] },
      magic: d.ext?.magic ?? { cooldowns: {} },
      building: d.ext?.building ?? { placed: [], rooms: {}, seededMaps: [], nextUid: 1 },
      quests: d.ext?.quests ?? { active: ['quest.settle_in'] },
    },
  }),
  /**
   * 2 → 3 (этап 03): качество предметов, грядки, ящик продажи, погода, NPC, почта.
   * Ячейки без качества получают «обычное». Стартовые семена, деньги и мебель
   * повторно НЕ выдаются: новые системы просто начинают с пустого состояния.
   * Задание «Первые грядки» добавляется к активным, чтобы старая игра тоже его получила.
   */
  2: (d) => ({
    ...d,
    version: 3,
    inventory: {
      ...d.inventory,
      slots: (d.inventory?.slots ?? []).map((s: any) => (s ? { ...s, quality: s.quality ?? 0 } : null)),
    },
    ext: {
      ...(d.ext ?? {}),
      quests: {
        ...(d.ext?.quests ?? {}),
        active: [...new Set([...(d.ext?.quests?.active ?? []), 'quest.first_field'])],
      },
      day: d.ext?.day ?? { lastEnded: Math.max(0, (d.calendar ? ((d.calendar.year - 1) * 4 * 28 + ['spring', 'summer', 'autumn', 'winter'].indexOf(d.calendar.season) * 28 + d.calendar.day) : 1) - 1) },
    },
  }),
};

export function migrate(data: any, targetVersion = SAVE_VERSION, migrations = MIGRATIONS): SaveData {
  let current = data;
  if (typeof current?.version !== 'number') throw new Error('Повреждённое сохранение: нет версии');
  if (current.version > targetVersion) {
    throw new Error(`Сохранение создано более новой версией игры (${current.version} > ${targetVersion})`);
  }
  while (current.version < targetVersion) {
    const step = migrations[current.version];
    if (!step) throw new Error(`Нет миграции сохранения с версии ${current.version}`);
    current = step(current);
  }
  return current as SaveData;
}

// ---------- Система ----------

const SAVE_PREFIX = 'save:';
export const AUTOSAVE_SLOT = 'auto';
/** Резервная копия прошлого автосохранения (0.7.12). */
export const BACKUP_SLOT = 'auto.bak';
/** Сохранение, загруженное из файла. */
export const IMPORT_SLOT = 'import';

export class SaveSystem {
  constructor(private readonly storage: StorageAdapter) {}

  async save(data: Omit<SaveData, 'version' | 'savedAt'> & { savedAt?: number }): Promise<SaveData> {
    const full: SaveData = { ...data, version: SAVE_VERSION, savedAt: data.savedAt ?? Date.now() };
    validateSave(full);
    // 0.7.12: перед перезаписью автосохранения прошлое кладём в резервный слот.
    // Если новое окажется повреждённым, «Продолжить» возьмёт резервную копию (list пропускает битые).
    if (full.slot === AUTOSAVE_SLOT) {
      try {
        const prev = await this.storage.get<SaveData>(SAVE_PREFIX + AUTOSAVE_SLOT);
        if (prev && typeof prev === 'object') await this.storage.set(SAVE_PREFIX + BACKUP_SLOT, { ...prev, slot: BACKUP_SLOT });
      } catch (err) {
        console.warn('[SaveSystem] резервная копия не записана', err);
      }
    }
    await this.storage.set(SAVE_PREFIX + full.slot, full);
    return full;
  }

  /** Сохранение как текст JSON — чтобы тестер мог скачать и прислать файл. */
  async exportText(slot: string): Promise<string | undefined> {
    const data = await this.load(slot);
    return data ? JSON.stringify(data) : undefined;
  }

  /** Загрузить сохранение из текста (файл от тестера или с другого устройства). */
  async importText(text: string): Promise<SaveData> {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error('Это не файл сохранения');
    }
    const data = migrate(raw);
    validateSave(data);
    const full: SaveData = { ...data, slot: IMPORT_SLOT, savedAt: Date.now() };
    await this.storage.set(SAVE_PREFIX + IMPORT_SLOT, full);
    return full;
  }

  async load(slot: string): Promise<SaveData | undefined> {
    const raw = await this.storage.get<unknown>(SAVE_PREFIX + slot);
    if (raw === undefined) return undefined;
    const data = migrate(raw);
    validateSave(data);
    return data;
  }

  async delete(slot: string): Promise<void> {
    await this.storage.delete(SAVE_PREFIX + slot);
  }

  async list(): Promise<SaveSummary[]> {
    const keys = (await this.storage.keys()).filter((k) => k.startsWith(SAVE_PREFIX));
    const out: SaveSummary[] = [];
    for (const key of keys) {
      try {
        const data = await this.load(key.slice(SAVE_PREFIX.length));
        if (data) out.push(summarize(data));
      } catch (err) {
        console.warn(`[SaveSystem] пропущено повреждённое сохранение ${key}`, err);
      }
    }
    return out.sort((a, b) => b.savedAt - a.savedAt);
  }

  /** Самое свежее сохранение — для кнопки «Продолжить». */
  async latest(): Promise<SaveData | undefined> {
    const [first] = await this.list();
    return first ? this.load(first.slot) : undefined;
  }

  async hasAnySave(): Promise<boolean> {
    return (await this.list()).length > 0;
  }

  // Настройки хранятся отдельно от сохранений.
  async loadSettings<T>(defaults: T): Promise<T> {
    const stored = await this.storage.get<Partial<T>>('settings');
    return { ...defaults, ...(stored ?? {}) };
  }

  async saveSettings<T>(settings: T): Promise<void> {
    await this.storage.set('settings', settings);
  }
}

function summarize(d: SaveData): SaveSummary {
  return {
    slot: d.slot,
    savedAt: d.savedAt,
    playerName: d.player.name,
    farmName: d.player.farmName,
    calendar: d.calendar,
    minute: d.clock.minute,
  };
}

export function validateSave(d: SaveData): void {
  const problems: string[] = [];
  if (!d.slot) problems.push('slot');
  if (!d.player?.name) problems.push('player.name');
  if (!d.player?.hero) problems.push('player.hero');
  if (!Number.isFinite(d.player?.x) || !Number.isFinite(d.player?.y)) problems.push('player.position');
  if (!d.calendar?.season) problems.push('calendar');
  if (!Number.isFinite(d.clock?.minute)) problems.push('clock');
  if (!d.world) problems.push('world');
  if (problems.length) throw new Error(`Некорректное сохранение: ${problems.join(', ')}`);
}
