import type { WaterConfig } from '../world/WaterLayer';
import type { MarketData } from '../systems/MarketSystem';
import type { CommunityData } from '../systems/CommunitySystem';
import { requestQuests, type RequestsData } from '../systems/RequestSystem';
import { PortraitRig, type PortraitRigData } from '../systems/PortraitRig';
import { GestureLibrary, type GestureLibraryData } from '../systems/SceneDirection';
import type { EventsConfig } from '../systems/EventSystem';
import type {
  CastMember,
  EntityDefinition,
  FavoriteActivity,
  HeroDefinition,
  HeroVariantId,
  ItemDefinition,
  LightingConfig,
  ScriptBundle,
} from '../data/types';
import type { MotorConfig } from '../world/CharacterMotor';
import type { FurnitureCatalog } from '../systems/BuildingSystem';
import type { StatusEffectDefinition } from '../systems/CharacterStats';
import type { SkillDefinition, UnlockDefinition } from '../systems/ProgressionSystem';
import type { MagicSchool, SpellDefinition } from '../systems/MagicSystem';
import type { QuestDataDefinition } from '../systems/QuestSystem';
import type { SurfaceCatalog } from '../systems/EnvironmentSystem';
import { ScriptLibrary } from '../systems/CutsceneSystem';
import type { CalendarState } from './CalendarSystem';

import type { FarmingConfig } from '../systems/FarmingSystem';
import type { EconomyConfig } from '../systems/EconomySystem';
import type { WeatherDefinition } from '../systems/WeatherSystem';
import type { NpcDefinitionData } from '../systems/NpcScheduler';
import type { SocialConfig } from '../systems/SocialSystem';

/**
 * База игрового контента. Всё загружается из public/data — код не содержит
 * ни персонажей, ни карт, ни текстов. Индекс файлов — public/data/content.json.
 */
export interface ContentIndex {
  version: number;
  scripts: string[];
  maps: Record<string, string>;
  newGame: {
    introScript: string;
    map: string;
    spawn: string;
    gold: number;
    calendar: CalendarState;
    inventory?: [string, number][];
    /** Вместимость сумки новой игры (старые сохранения сохраняют свою). */
    inventorySize?: number;
    quests?: string[];
    /** P0: ящик припасов у двери — стартовые инструменты и семена лежат в нём, а не в сумке. */
    supplyCrate?: { map: string; x: number; y: number; items: [string, number][] };
    /** 0.7.15: флаги мира новой игры (например, куча мебели в доме). */
    flags?: Record<string, boolean | number | string>;
  };
  scripts_daily: { exhausted: string };
  stage2: Record<'furniture' | 'effects' | 'skills' | 'spells' | 'unlocks' | 'quests', string>;
  stage3: Record<'farming' | 'economy' | 'weather' | 'npcs' | 'mail', string>;
  stage4: Record<'social', string>;
  stage5?: Record<'events', string>;
  stage7?: Partial<Record<'everwood' | 'hobbies' | 'lightGroups', string>>;
  /** 0.7.8: режиссура сцен. */
  stage8?: Partial<Record<'gestures', string>>;
  /** 0.7.9: модульные портреты. */
  stage9?: { portraits?: string[]; requests?: string; water?: string };
  stage10?: { market?: string; community?: string };
}

export interface LetterDefinition {
  id: string;
  from: string;
  title: string;
  text: string;
  availableWhen?: unknown;
  /** Флаг, который ставится при прочтении. */
  setsFlag?: string;
}

export interface MenuConfig {
  designWidth: number;
  designHeight: number;
  music?: string;
  layers: { asset: string; depth: number; drift?: number; wrap?: boolean; sway?: number; shimmer?: boolean }[];
  particles?: { asset: string; count: number; wind: [number, number]; fall: [number, number]; spin: number };
}

export interface CharacterConfig {
  movement: MotorConfig;
  interaction: { reach: number; actionBufferSize: number; actionBufferMs: number };
  stats: Record<'health' | 'energy' | 'mana', { max: number; start: number; hiddenUntilUnlock?: string }>;
  camera: { smoothing: number; lookAhead: number; targetShortSide: number; targetLongSide?: number };
  loop: { fixedStep: number; maxStepsPerFrame: number };
}

export interface CreditsData {
  sections: { title: string; lines: string[] }[];
}

export class ContentDatabase {
  index!: ContentIndex;
  heroes: HeroDefinition[] = [];
  activities: FavoriteActivity[] = [];
  limits = { nameMaxLength: 16, farmNameMaxLength: 20 };
  entities: EntityDefinition[] = [];
  items: ItemDefinition[] = [];
  cast: CastMember[] = [];
  lighting!: LightingConfig;
  farming!: FarmingConfig;
  economy!: EconomyConfig;
  weather: WeatherDefinition[] = [];
  npcs: NpcDefinitionData[] = [];
  letters: LetterDefinition[] = [];
  social!: SocialConfig;
  /** 07.0: участки, пути и пакеты прибытия Эвервуда. */
  everwood?: import('../systems/SettlementSystem').EverwoodConfig;
  /** Библиотека жестов (gestures.json). */
  gestures = new GestureLibrary();
  /** Модульные портреты: id портрета → схема. */
  readonly portraitRigs = new Map<string, PortraitRig>();
  hobbies: import('../systems/HobbySystem').HobbyDefinition[] = [];
  lightGroups?: import('../systems/LightGroups').LightGroupsConfig;
  events: EventsConfig = { version: 1, festivals: [], encounters: [] };
  menu!: MenuConfig;
  credits!: CreditsData;
  character!: CharacterConfig;
  readonly scripts = new ScriptLibrary();
  furniture!: FurnitureCatalog;
  statusEffects: StatusEffectDefinition[] = [];
  skills!: { xpThresholds: number[]; skills: SkillDefinition[] };
  spells!: { schools: MagicSchool[]; spells: SpellDefinition[] };
  unlocks: UnlockDefinition[] = [];
  quests: QuestDataDefinition[] = [];
  /** 0.7.12: просьбы жителей на доске. */
  requests: RequestsData | null = null;
  /** 0.7.13: раскладка атласа новой воды (Q6). */
  water: WaterConfig | null = null;
  market: MarketData | null = null;
  community: CommunityData | null = null;
  surfaces!: SurfaceCatalog;

  constructor(readonly baseUrl: string) {}

  async json<T>(path: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}data/${path}`);
    if (!res.ok) throw new Error(`Не удалось загрузить data/${path}: ${res.status}`);
    return (await res.json()) as T;
  }

  async load(): Promise<void> {
    const [index, heroes, entities, items, cast, lighting, menu, credits, character] = await Promise.all([
      this.json<ContentIndex>('content.json'),
      this.json<{ heroes: HeroDefinition[]; favoriteActivities: FavoriteActivity[]; limits: ContentDatabase['limits'] }>('heroes.json'),
      this.json<{ entities: EntityDefinition[] }>('entities.json'),
      this.json<{ items: ItemDefinition[] }>('items.json'),
      this.json<{ cast: CastMember[] }>('cast.json'),
      this.json<LightingConfig>('lighting.json'),
      this.json<MenuConfig>('menu.json'),
      this.json<CreditsData>('credits.json'),
      this.json<CharacterConfig>('config/character.json'),
    ]);
    this.index = index;
    this.heroes = heroes.heroes;
    this.activities = heroes.favoriteActivities;
    this.limits = heroes.limits;
    this.entities = entities.entities;
    this.items = items.items;
    this.cast = cast.cast;
    this.lighting = lighting;
    this.menu = menu;
    this.credits = credits;
    this.character = character;
    const st = index.stage2;
    const [furniture, effects, skills, spells, unlocks, quests, surfaces] = await Promise.all([
      this.json<FurnitureCatalog>(st.furniture),
      this.json<{ effects: StatusEffectDefinition[] }>(st.effects),
      this.json<ContentDatabase['skills']>(st.skills),
      this.json<ContentDatabase['spells']>(st.spells),
      this.json<{ unlocks: UnlockDefinition[] }>(st.unlocks),
      this.json<{ quests: QuestDataDefinition[] }>(st.quests),
      this.json<SurfaceCatalog>('surfaces.json'),
    ]);
    this.furniture = furniture;
    this.statusEffects = effects.effects;
    this.skills = skills;
    this.spells = spells;
    this.unlocks = unlocks.unlocks;
    this.quests = quests.quests;
    this.surfaces = surfaces;
    const s3 = index.stage3;
    const [farming, economy, weather, npcs, mail] = await Promise.all([
      this.json<FarmingConfig>(s3.farming),
      this.json<EconomyConfig>(s3.economy),
      this.json<{ weather: WeatherDefinition[] }>(s3.weather),
      this.json<{ npcs: NpcDefinitionData[] }>(s3.npcs),
      this.json<{ letters: LetterDefinition[] }>(s3.mail),
    ]);
    this.farming = farming;
    this.economy = economy;
    this.weather = weather.weather;
    this.npcs = npcs.npcs;
    this.letters = mail.letters;
    this.social = await this.json<SocialConfig>(index.stage4.social);
    if (index.stage5?.events) this.events = await this.json<EventsConfig>(index.stage5.events);
    if (index.stage7?.everwood) this.everwood = await this.json<import('../systems/SettlementSystem').EverwoodConfig>(index.stage7.everwood);
    if (index.stage7?.lightGroups) this.lightGroups = await this.json<import('../systems/LightGroups').LightGroupsConfig>(index.stage7.lightGroups);
    if (index.stage7?.hobbies) this.hobbies = (await this.json<{ hobbies: import('../systems/HobbySystem').HobbyDefinition[] }>(index.stage7.hobbies)).hobbies;
    if (index.stage8?.gestures) this.gestures = new GestureLibrary(await this.json<GestureLibraryData>(index.stage8.gestures));
    for (const path of index.stage9?.portraits ?? []) {
      const rig = new PortraitRig(await this.json<PortraitRigData>(path));
      this.portraitRigs.set(rig.data.id, rig);
    }
    if (index.stage9?.water) this.water = await this.json<WaterConfig>(index.stage9.water);
    // 0.7.15: спрос недели, мельница, Книга общины.
    if (index.stage10?.market) this.market = await this.json<MarketData>(index.stage10.market);
    if (index.stage10?.community) this.community = await this.json<CommunityData>(index.stage10.community);
    if (index.stage9?.requests) {
      // 0.7.12: просьбы жителей — повторяемые задания из шаблонов (RequestSystem).
      this.requests = await this.json<RequestsData>(index.stage9.requests);
      const npcName = (id: string) => this.social?.residents.find((r) => r.id === id)?.name ?? this.npcs.find((n) => n.id === id)?.name ?? id;
      this.quests = [...this.quests, ...requestQuests(this.requests, (id) => this.item(id)?.name ?? id, npcName)];
    }
    const bundles = await Promise.all(index.scripts.map((p) => this.json<ScriptBundle>(p)));
    for (const b of bundles) this.scripts.add(b.scripts);
  }

  hero(id: HeroVariantId): HeroDefinition {
    const h = this.heroes.find((x) => x.id === id);
    if (!h) throw new Error(`Неизвестный образ героя: ${id}`);
    return h;
  }

  item(id: string): ItemDefinition | undefined {
    return this.items.find((i) => i.id === id);
  }

  /** Модульный портрет жителя, если есть. */
  portraitRig(character: string): PortraitRig | undefined {
    const id = this.castMember(character)?.modular;
    return id ? this.portraitRigs.get(id) : undefined;
  }

  castMember(id: string): CastMember | undefined {
    return this.cast.find((c) => c.id === id);
  }

  mapPath(id: string): string {
    const p = this.index.maps[id];
    if (!p) throw new Error(`Карта не зарегистрирована в content.json: ${id}`);
    return `data/${p}`;
  }
}
