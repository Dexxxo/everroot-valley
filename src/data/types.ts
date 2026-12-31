/**
 * Схемы игровых данных. Весь контент (карты, персонажи, сцены, предметы) живёт в public/data/*.json
 * и описывается этими типами. Код читает данные, но не содержит контент.
 *
 * Соглашение об идентификаторах: `категория.имя` для определений (entity.tree_oak, npc.elder,
 * cutscene.intro) и `карта:имя` для экземпляров на карте (farm:tree_007). Идентификаторы постоянны:
 * их нельзя менять после выхода сохранений, иначе сохранения потеряют связь с объектами.
 */

// ---------- Ассеты ----------

export type AssetCategory =
  | 'menu'
  | 'ui'
  | 'heroes'
  | 'npc'
  | 'portraits'
  | 'emotions'
  | 'cutscenes'
  | 'tiles'
  | 'buildings'
  | 'vegetation'
  | 'tools'
  | 'items'
  | 'lighting'
  | 'weather';

export type AssetPriority = 'P0' | 'P1' | 'P2' | 'P3';

export interface AssetPlaceholderHint {
  /** Базовый цвет технической заглушки. */
  color?: string;
  /** Для прозрачных слоёв: вертикальная полоса [y0, y1] в долях высоты, где рисовать заглушку. */
  band?: [number, number];
  /** Тип рисунка заглушки. */
  kind?: 'box' | 'humanoid' | 'band' | 'gradient' | 'icons' | 'tileset';
}

export interface AssetEntry {
  id: string;
  category: AssetCategory;
  /** Путь относительно public/ (например assets/tiles/farm_tileset.png). */
  path: string;
  width: number;
  height: number;
  format: 'png' | 'webp' | 'jpg';
  transparent: boolean;
  frames: number;
  frameWidth: number;
  frameHeight: number;
  /** Точка привязки в долях кадра: [0.5, 1] — низ по центру. */
  anchor: [number, number];
  /** nearest — пиксель-арт, linear — рисованные иллюстрации. */
  filter: 'nearest' | 'linear';
  purpose: string;
  priority: AssetPriority;
  /** Этап, на котором ассет нужен впервые. */
  stage: number;
  /** Имя раскладки кадров (см. layouts в assets.json). */
  layout?: string;
  placeholder?: AssetPlaceholderHint;
  /** 07.0: 4 кадра по горизонтали — весна, лето, осень, зима; кадр выбирается по календарю. */
  seasonal?: boolean;
  /** 0.7.24: смещение тени здания от его якоря (ГПТ Q52), px. */
  shadowOffset?: [number, number];
}

export type FacingDirection = 'down' | 'left' | 'right' | 'up';

/** Событие анимации: срабатывает ровно один раз, когда клип доходит до кадра. */
export interface AnimationEventDef {
  /** Индекс в массиве frames клипа. */
  frame: number;
  name: string;
}

export interface AnimationClip {
  /** Строка листа для каждого направления или одна строка для всех (all). */
  rows: Partial<Record<FacingDirection, number>> & { all?: number };
  /** Столбцы листа по порядку. */
  frames: number[];
  /** Кадров в секунду (для клипов, не привязанных к расстоянию). */
  fps?: number;
  /** Для ходьбы и бега: пикселей пути на полный цикл — фаза шага синхронизирована с расстоянием. */
  distancePerCycle?: number;
  loop: boolean;
  events?: AnimationEventDef[];
  /** Можно ли прервать клип ручным движением. */
  interruptible?: boolean;
  /**
   * Клип из дополнительного листа (этап 04.3): ID ассета, чьи кадры показываются вместо
   * базового листа (например, рабочий цикл ювелира). Заполняется при слиянии раскладок.
   */
  sheet?: string;
}

export interface FrameLayout {
  id: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  /** Точка привязки (у ног) в пикселях кадра. */
  pivot: [number, number];
  animations: Record<string, AnimationClip>;
  /** Анимации, которые будут добавлены вместе с ассетами и механиками. */
  planned?: string[];
  description: string;
}

export interface AssetManifest {
  version: number;
  layouts: FrameLayout[];
  assets: AssetEntry[];
}

// ---------- Герои ----------

export type HeroVariantId = 'hero.male' | 'hero.female';

export const EMOTIONS = [
  'neutral',
  'happy',
  'sad',
  'surprised',
  'angry',
  'thoughtful',
  'embarrassed',
] as const;
export type Emotion = (typeof EMOTIONS)[number];

export interface OutfitDefinition {
  id: string;
  name: string;
  /** Слои спрайта поверх базы (одежда, причёска, аксессуары). Все слои используют одну раскладку кадров. */
  spriteLayers: string[];
  /** emotion -> asset id полноразмерного портрета в этом наряде. */
  portraits: Partial<Record<Emotion, string>>;
}

export interface HeroDefinition {
  id: HeroVariantId;
  label: string;
  description: string;
  /** Базовый спрайт 16×32 (раскладка humanoid_16x32). */
  baseSprite: string;
  defaultOutfit: string;
  outfits: OutfitDefinition[];
  /** Пузырь эмоции над спрайтом. */
  emoteSheet: string;
}

export interface FavoriteActivity {
  id: string;
  label: string;
  description: string;
  /** Мысль героя под полем выбора (может содержать {g:м|ж}). */
  thought?: string;
}

// ---------- Карта и сущности ----------

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface InteractionDefinition {
  /** Сценарий (диалог или сцена), запускаемый при взаимодействии. */
  script?: string;
  /** Переход на другую карту (дверь дома). */
  transition?: { map: string; spawn: string };
  /** Подсказка в интерфейсе. */
  prompt: string;
  /** Дальность взаимодействия в пикселях от точки привязки. */
  range?: number;
  /** Смещение точки взаимодействия от точки привязки. */
  offset?: [number, number];
  /** Действие сцены: open_shipping, open_shop, read_mail. */
  action?: string;
  /** Аргументы действия (id магазина и т. п.). */
  args?: Record<string, string>;
  /** Часы работы двери/магазина ЧЧ:ММ–ЧЧ:ММ; вне часов — сценарий closedScript. */
  hours?: { open: string; close: string; closedScript: string };
}

export interface EntityDefinition {
  id: string;
  name: string;
  sprite: string;
  /** Коллайдер относительно точки привязки (низ по центру), в пикселях. */
  collider?: Box;
  interaction?: InteractionDefinition;
  /** Слой отрисовки: objects — с сортировкой по Y, ground — под персонажем. */
  layer?: 'objects' | 'ground';
  tags?: string[];
}

export interface EntityCatalog {
  version: number;
  entities: EntityDefinition[];
}

export interface MapZone {
  id: string;
  /** spawn — точка появления; exit — переход; trigger — сценарий; room — комната (полы/обои); buildable — участок строительства; inspect — точка осмотра (prompt, script, condition, doneFlag). */
  type: 'spawn' | 'exit' | 'trigger' | 'room' | 'buildable' | 'inspect';
  box: Box;
  /** Для exit: целевая карта; для trigger: сценарий. */
  target?: string;
  script?: string;
  facing?: Direction;
  /** Для exit: точка появления на целевой карте. */
  spawn?: string;
  /** Для exit: флаг-условие доступности. */
  condition?: string;
  props?: Record<string, unknown>;
}

export type Direction = FacingDirection;

// ---------- Сценарии (визуальная новелла + диалоги) ----------

export type Condition =
  | { flag: string; equals?: unknown; exists?: boolean; gte?: number }
  | { var: string; equals?: unknown; in?: unknown[]; gte?: number; lt?: number }
  | { relationship: { from?: string; to: string; stat: RelationshipStat; gte?: number; lte?: number } }
  | SocialCondition
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

export type Effect =
  | { set: string; value: unknown }
  | { relationship: { from?: string; to: string; stat: RelationshipStat; delta: number } }
  | {
      memory: {
        owner: string;
        type: string;
        summary: string;
        importance?: number;
        valence?: number;
        tags?: string[];
        subjects?: string[];
        /** Этап 06.1: устойчивый id события ("{day}" подставляется днём) — без дублей у владельца. */
        event?: string;
        scope?: 'private' | 'shareable' | 'public';
        source?: 'participant' | 'witness' | 'told' | 'public';
      };
    }
  | { reputation: { community: string; delta: number } }
  | { action: string; args?: Record<string, unknown> }
  | SocialEffect;

/**
 * Этап 04.2: условия социальной симуляции. Обрабатываются ScriptContext.extension
 * (SocialSystem), поэтому новые виды условий не требуют правки движка сценариев.
 */
export type SocialCondition =
  | { status: { a: string; b: string; is?: string; not?: string } }
  | { skill: { id: string; level: number } }
  | { mood: { npc: string; is: string | string[] } }
  | { chapter: string }
  | { secret: string }
  | { season: string | string[] }
  // Этап 06.1: житель знает событие (есть его запись памяти, не устаревшая).
  | { knows: { npc: string; event: string } };

/** Этап 04.2: эффекты социальной симуляции (SocialSystem). */
export type SocialEffect =
  | { status: { a: string; b: string; set?: string; clear?: string[] } }
  | { mood: { npc: string; mood: string; days?: number } }
  | { decide: { npc: string; about: string; kind: string; flag: string; bonus?: number } }
  | { chapter: string }
  | { secret: string }
  | { eloquenceXp: { key: string; amount: number } }
  | { log: { npc: string[]; text: string; importance?: number } }
  // Этап 06.1: показ реплик и знания жителей.
  | { reactionShown: true }
  | { lineShown: true }
  | { gossipHeard: true }
  | { supersede: { owner: string; event: string; by: string } }
  | { tell: { from: string; to: string; event?: string; type?: string; source?: 'told' | 'public' } }
  | { witness: KnowledgeEventSpec }
  | { publicEvent: KnowledgeEventSpec };

/** Знание о поступке героя у свидетелей (кто рядом по расписанию) или у явной аудитории. */
export interface KnowledgeEventSpec {
  event: string;
  type: string;
  summary: string;
  importance?: number;
  valence?: number;
  tags?: string[];
  radius?: number;
  to?: string[];
  exclude?: string[];
  scope?: 'shareable' | 'public';
  /** О ком знание (по умолчанию — о герое). */
  subjects?: string[];
}

export type SlotPosition = 'left' | 'center' | 'right' | 'farLeft' | 'farRight';
export type Transition = 'cut' | 'fade' | 'dissolve' | 'slide';

export interface ChoiceOption {
  text: string;
  condition?: Condition;
  effects?: Effect[];
  goto?: string;
}

export type ScriptStep =
  | { op: 'background'; asset: string; transition?: Transition; duration?: number }
  | { op: 'illustration'; asset: string; transition?: Transition; duration?: number }
  | { op: 'hideIllustration'; transition?: Transition; duration?: number }
  | { op: 'show'; character: string; slot: SlotPosition; emotion?: Emotion; outfit?: string; transition?: Transition }
  | { op: 'hide'; character: string; transition?: Transition }
  | { op: 'emotion'; character: string; emotion: Emotion }
  | { op: 'outfit'; character: string; outfit: string }
  | { op: 'say'; character: string; text: string; emotion?: Emotion }
  | { op: 'narrate'; text: string }
  | { op: 'choice'; prompt?: string; options: ChoiceOption[] }
  | { op: 'label'; name: string }
  | { op: 'goto'; label: string }
  | { op: 'if'; condition: Condition; goto: string; else?: string }
  | { op: 'effects'; effects: Effect[] }
  | { op: 'music'; asset: string | null; fade?: number }
  | { op: 'sfx'; asset: string }
  | { op: 'wait'; ms: number }
  | { op: 'fade'; to: 'black' | 'clear' | 'white'; duration?: number }
  | { op: 'unlockGallery'; entry?: string }
  | { op: 'end' }
  // 0.7.8 — режиссура (docs/art/SCENE_DIRECTION.md)
  /** Жест или действие тела в мире. wait — дождаться конца клипа; delay — запуск через N мс. */
  | { op: 'act'; character: string; gesture: string; facing?: FacingDirection; target?: string; item?: string; loop?: boolean; then?: string; wait?: boolean; delay?: number }
  /** Взгляд и поворот: к участнику сцены (at) или в сторону (facing). */
  | { op: 'look'; character: string; at?: string; facing?: FacingDirection }
  /** Поза портрета: набор портретов (как outfit в cast.json). */
  | { op: 'pose'; character: string; pose: string }
  /** Предмет сцены: state — кадр/состояние, null — убрать. Без явного null предмет остаётся до конца сцены. */
  | { op: 'prop'; id: string; state: string | null }
  /** Шаги одновременно; переходы, выборы и метки внутри запрещены. */
  | { op: 'parallel'; steps: ScriptStep[] };

export interface ScriptDefinition {
  id: string;
  /** cutscene — полноэкранная сцена со своим фоном; dialogue — окно диалога поверх мира. */
  mode: 'cutscene' | 'dialogue';
  title?: string;
  /** Для галереи. */
  gallery?: { thumbnail: string; title: string };
  /** Пометка, что текст — черновик программиста до финального сценария. */
  draft?: boolean;
  steps: ScriptStep[];
}

export interface ScriptBundle {
  version: number;
  scripts: ScriptDefinition[];
}

// ---------- Персонажи сцен (NPC и герой) ----------

export interface CastMember {
  id: string;
  name: string;
  /** outfit -> emotion -> asset id */
  portraits: Record<string, Partial<Record<Emotion, string>>>;
  defaultOutfit: string;
  nameColor?: string;
  /**
   * Подача реплики: thought — мысль героя (курсив, без таблички имени),
   * letter / note — бумага (письмо, записка), voice — голос за кадром без портрета.
   */
  style?: 'thought' | 'letter' | 'note' | 'voice';
  /** 0.7.9: модульный портрет (id из public/data/portraits/*.json). Тогда portraits — только запас. */
  modular?: string;
}

// ---------- Социальная модель ----------

export type RelationshipStat = 'trust' | 'respect' | 'affection' | 'resentment';

// ---------- Предметы ----------

export interface ItemUse {
  type: 'tool' | 'consume' | 'seed' | 'fertilizer';
  /** Клип анимации персонажа. */
  clip: string;
  /** Расход энергии за использование (обычное движение энергию не тратит). */
  energy?: number;
  /** Теги объектов, на которые действует инструмент. */
  targets?: string[];
  skill?: string;
  xp?: number;
  /** Слой инструмента поверх персонажа (та же раскладка кадров). */
  overlay?: string;
  /** entity id -> [предмет, количество] при уборке объекта. */
  yield?: Record<string, [string, number]>;
  /** Дополнительная находка с шансом: entity id → [предмет, количество, шанс 0..1]. */
  bonusYield?: Record<string, [string, number, number]>;
  restore?: Partial<Record<'health' | 'energy' | 'mana', number>>;
  effect?: string;
  /** Фермерский инструмент: обработка земли или полив (FarmActionController). */
  farm?: 'hoe' | 'water';
  /** Удобрение (use.type = fertilizer). */
  fertilizer?: string;
  /** Улучшение (06.8): клеток за взмах — ряд по направлению взгляда (мотыга, лейка). */
  area?: number;
  /** Улучшение (06.8): объём лейки. */
  capacity?: number;
  /** Улучшение (06.8): прочности снимает один удар (топор, кирка). */
  power?: number;
}

export interface ItemDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: 'tool' | 'seed' | 'crop' | 'resource' | 'food' | 'gift' | 'quest' | 'misc' | 'furniture' | 'decor';
  /** Уровень инструмента (06.8): 2 — улучшенный. */
  tier?: number;
  maxStack: number;
  basePrice: number;
  tags?: string[];
  use?: ItemUse;
  furniture?: string;
  decor?: string;
  /** false — нельзя продать (сюжетные, памятные предметы). */
  sellable?: boolean;
}

// ---------- Освещение ----------

export interface LightingKeyframe {
  /** Время в формате ЧЧ:ММ; значения после полуночи пишутся как 24:00–26:00. */
  time: string;
  color: string;
}

export interface LightingConfig {
  keyframes: LightingKeyframe[];
  phases: { id: LightingPhase; from: string; to: string; label: string }[];
}

export type LightingPhase = 'dawn' | 'morning' | 'day' | 'sunset' | 'night';
