import { CalendarSystem } from './CalendarSystem';
import { GameClock } from './GameClock';
import { WorldState } from './WorldState';
import type { ContentDatabase } from './Content';
import type { Direction, HeroVariantId } from '../data/types';
import { InventorySystem } from '../systems/InventorySystem';
import { MemorySystem } from '../systems/MemorySystem';
import { RelationshipSystem } from '../systems/RelationshipSystem';
import { ReputationSystem } from '../systems/ReputationSystem';
import type { PlayerProfile, SaveData } from '../systems/SaveSystem';
import type { ScriptContext } from '../systems/CutsceneSystem';
import { SessionSystems } from './SessionSystems';

/**
 * Игровая сессия: всё состояние одной партии. Создаётся при новой игре или загрузке
 * и полностью сериализуется в SaveData. Системы этапа 02+ регистрируют здесь своё
 * состояние через saveHooks, не меняя формат остальных частей.
 */
export interface SaveHook {
  key: string;
  save(): unknown;
  load(data: unknown): void;
  /** Значение по умолчанию для старых сохранений, где ключа ещё нет. */
  reset(): void;
}

/** Флаг: ящик припасов новой игры ещё стоит у двери (старые сохранения его не получают). */
export const SUPPLY_PENDING = 'supply.crate.pending';
/** Объект ящика на карте. */
export const SUPPLY_CRATE_ID = 'farm:supply_crate';

/**
 * Забрать ящик припасов одной транзакцией: всё или ничего (если сумка полна, ничего не
 * меняется). Возвращает выданное или null.
 */
export function takeSupplyCrate(s: GameSession, items: [string, number][]): [string, number][] | null {
  if (!s.world.getFlag(SUPPLY_PENDING)) return null;
  const backup = s.inventory.serialize();
  // Припасы — первыми на панели (мотыга, лейка, семена под рукой), остальное сдвигается
  // за ними в прежнем порядке.
  const kept = s.inventory.slots.filter((x) => x !== null).map((x) => ({ ...x! }));
  s.inventory.slots = new Array(s.inventory.slots.length).fill(null);
  for (const [id, qty] of items) {
    if (s.inventory.add(id, qty) > 0) {
      s.inventory.deserialize(backup);
      return null;
    }
  }
  const free = s.inventory.slots.findIndex((x) => x === null);
  if (free < 0 || s.inventory.slots.length - free < kept.length) {
    s.inventory.deserialize(backup);
    return null;
  }
  kept.forEach((x, i) => (s.inventory.slots[free + i] = x));
  s.inventory.select(0);
  s.world.setFlag(SUPPLY_PENDING, false);
  s.world.setFlag('supply.crate.taken', true);
  s.world.updateEntity(SUPPLY_CRATE_ID, { removed: true });
  return items;
}

export class GameSession {
  profile: PlayerProfile;
  readonly clock: GameClock;
  readonly calendar = new CalendarSystem();
  readonly world = new WorldState();
  readonly inventory: InventorySystem;
  readonly relationships = new RelationshipSystem();
  readonly memory = new MemorySystem();
  readonly reputation = new ReputationSystem();
  mapId: string;
  position = { x: 0, y: 0 };
  facing: Direction = 'down';
  /** Точка появления, если позиция не задана (новая игра, переход между картами). */
  pendingSpawn: string | null = null;
  gold = 0;
  playTimeMs = 0;
  readonly hooks = new Map<string, SaveHook>();
  /** Системы этапа 02 (характеристики, магия, строительство…). */
  systems!: SessionSystems;

  constructor(
    readonly content: ContentDatabase,
    profile: PlayerProfile,
  ) {
    this.profile = profile;
    this.clock = new GameClock();
    this.inventory = new InventorySystem((id) => content.item(id));
    this.mapId = content.index.newGame.map;
  }

  static newGame(content: ContentDatabase, profile: PlayerProfile): GameSession {
    const s = new GameSession(content, profile);
    const ng = content.index.newGame;
    s.calendar.deserialize(ng.calendar);
    s.mapId = ng.map;
    s.pendingSpawn = ng.spawn;
    s.gold = ng.gold;
    const size = ng.inventorySize ?? 36;
    s.inventory.size = size;
    s.inventory.slots = new Array(size).fill(null);
    for (const [id, qty] of ng.inventory ?? []) {
      if (s.inventory.add(id, qty) > 0) throw new Error(`Стартовый набор не помещается в сумку: ${id}`);
    }
    if (ng.supplyCrate) s.world.setFlag(SUPPLY_PENDING, true);
    for (const [k, v] of Object.entries(ng.flags ?? {})) s.world.setFlag(k, v);
    s.systems = new SessionSystems(s, content);
    return s;
  }

  static fromSave(content: ContentDatabase, data: SaveData): GameSession {
    const { mapId, x, y, facing, gold, ...profile } = data.player;
    const s = new GameSession(content, profile);
    s.mapId = mapId;
    s.position = { x, y };
    s.facing = facing;
    s.gold = gold;
    s.playTimeMs = data.playTimeMs;
    s.clock.deserialize(data.clock);
    s.calendar.deserialize(data.calendar);
    s.world.deserialize(data.world);
    s.inventory.deserialize(data.inventory);
    s.relationships.deserialize(data.relationships);
    s.memory.deserialize(data.memory);
    s.reputation.deserialize(data.reputation);
    s.pendingHookData = data.ext ?? {};
    s.systems = new SessionSystems(s, content);
    return s;
  }

  /** Данные расширений из сохранения, ожидающие регистрации своих систем. */
  private pendingHookData: Record<string, unknown> = {};

  registerHook(hook: SaveHook): void {
    this.hooks.set(hook.key, hook);
    if (hook.key in this.pendingHookData) hook.load(this.pendingHookData[hook.key]);
    else hook.reset();
  }

  toSave(slot: string): Omit<SaveData, 'version' | 'savedAt'> {
    const ext: Record<string, unknown> = { ...this.pendingHookData };
    for (const [key, hook] of this.hooks) ext[key] = hook.save();
    return {
      slot,
      playTimeMs: Math.round(this.playTimeMs),
      player: { ...this.profile, mapId: this.mapId, x: this.position.x, y: this.position.y, facing: this.facing, gold: this.gold },
      clock: this.clock.serialize(),
      calendar: this.calendar.serialize(),
      world: this.world.serialize(),
      inventory: this.inventory.serialize(),
      relationships: this.relationships.serialize(),
      memory: this.memory.serialize(),
      reputation: this.reputation.serialize(),
      ext,
    };
  }

  /** Дополнительные переменные сценариев от сцены (npc.atCounter, npc.talkedToday…). */
  extraVars: Record<string, unknown> = {};

  /** inv.item.wood → количество (для условий диалогов). */
  private inventoryVars(): Record<string, unknown> {
    const out: Record<string, any> = {};
    for (const sl of this.inventory.slots) {
      if (!sl) continue;
      const parts = sl.itemId.split('.');
      let o = out;
      for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] ??= {};
      o[parts[parts.length - 1]] = (o[parts[parts.length - 1]] ?? 0) + sl.quantity;
    }
    return out;
  }

  /** Переменные для сценариев: {player.name}, {player.farmName}, условия по сезону и т. п. */
  scriptVars(): Record<string, unknown> {
    const heroKey = heroKeyOf(this.profile.hero);
    return {
      player: {
        name: this.profile.name,
        farmName: this.profile.farmName,
        favoriteActivity: this.profile.favoriteActivity,
        hero: this.profile.hero,
        heroKey,
        gender: heroKey === 'female' ? 'f' : 'm',
        gold: this.gold,
        // 0.7.14: работа в сценах (расчистка тропы) проверяет силы.
        energy: this.systems?.stats.get('energy') ?? 0,
      },
      calendar: { ...this.calendar.serialize(), weekday: this.calendar.weekday, totalDays: this.calendar.totalDays },
      time: { minute: this.clock.displayMinute },
      season: this.calendar.season,
      inv: this.inventoryVars(),
      festival: this.systems?.events.vars(this.profile.name) ?? {},
      // Слух — только известный собеседнику (этап 06.1); без собеседника — последний общий.
      social: { gossip: this.gossipText() },
      ...this.extraVars,
    };
  }

  private gossipText(): string {
    const social = this.systems?.social;
    const npc = (this.extraVars.npc as { id?: string } | undefined)?.id;
    const g = npc ? social?.gossipFor(npc)?.text : social?.latestGossip();
    return g ?? 'Ничего особенного не слышно.';
  }

  scriptContext(onAction?: ScriptContext['onAction']): ScriptContext {
    return {
      world: this.world,
      relationships: this.relationships,
      memory: this.memory,
      reputation: this.reputation,
      vars: this.scriptVars(),
      today: this.calendar.totalDays,
      onAction,
      extension: this.systems?.extension,
    };
  }
}

export function heroKeyOf(id: HeroVariantId): 'male' | 'female' {
  return id === 'hero.female' ? 'female' : 'male';
}
