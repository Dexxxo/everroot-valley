/**
 * Динамическая социальная симуляция (этап 04.2).
 *
 * Строится поверх существующих систем и не дублирует их:
 *  - RelationshipSystem — четыре независимые шкалы (доверие, уважение, симпатия, обида)
 *    и статусы пар, в том числе между NPC без участия игрока;
 *  - MemorySystem — что каждый житель помнит и как к этому относится;
 *  - ReputationSystem — репутация игрока в сообществах.
 *
 * Здесь — воля персонажей и последствия:
 *  - decide(): житель сам решает (принять компромисс, остаться, помириться…) по характеру,
 *    ценностям, шкалам, памяти и настроению. Решение детерминировано (seed мира), поэтому
 *    перезагрузка не меняет исход. Игрок влияет поступками и красноречием, но не решает за NPC;
 *  - статусы меняют только события (главы историй и автономные события) — никогда
 *    автоматически по набранным очкам;
 *  - настроение, подарки, красноречие, главы, тайны, история совместных событий;
 *  - автономные события между жителями каждый день, независимо от игрока.
 *
 * Всё содержание — в social.json; новые жители и истории добавляются данными.
 */
import type { Condition, Effect, KnowledgeEventSpec, RelationshipStat } from '../data/types';
import type { ItemDefinition } from '../data/types';
import { evaluateCondition, applyEffects, interpolate, type ScriptContext, type ScriptExtension } from './CutsceneSystem';
import { hashRoll } from './FarmingSystem';
import type { MemorySystem } from './MemorySystem';
import { PLAYER_ID, STAGE_STATUSES, type RelationshipStatus, type RelationshipSystem } from './RelationshipSystem';
import type { ReputationSystem } from './ReputationSystem';
import type { SkillSystem } from './ProgressionSystem';

// ---------- Данные ----------

export type GiftTier = 'love' | 'like' | 'neutral' | 'dislike' | 'hate';

export interface PersonalityData {
  openness: number;
  conscientiousness: number;
  extraversion: number;
  agreeableness: number;
  neuroticism: number;
  traits: string[];
  values: Record<string, number>;
}

export interface ResidentData {
  id: string;
  name: string;
  age: number;
  profession: string;
  birthday: { season: string; day: number };
  /** id в cast.json (портреты и эмоции). */
  cast: string;
  personality: PersonalityData;
  /** Предпочтения подарков: id предметов или теги (tag:vegetable). */
  gifts: Partial<Record<GiftTier, string[]>>;
  /** Короткое публичное описание для дневника. */
  about: string;
  secrets?: { id: string; title: string; text: string }[];
  /** Житель виден в дневнике после флага (знакомство). */
  metFlag?: string;
  /** Реакции на поступки игрока и события: первая реплика разговора (этап 04.3). */
  reactions?: ReactionData[];
  /** Бытовые реплики по месту, занятию, погоде, времени, сезону и настроению (этап 06.1). */
  smallTalk?: LineData[];
  /** Реплика после успешного подарка по уровню (этап 06.1). Эффекты подарка не меняет. */
  giftFeedback?: Partial<Record<GiftTier, { id: string; text: string; emotion?: string }>>;
}

/**
 * Бытовая реплика. when — И по ключам, массив — ИЛИ: activity и node (фактические),
 * season, weather, period (morning/afternoon/evening/night), mood. Пустое when — запасная.
 * Реплика — только текст: не даёт очков, знаний, предметов и статусов.
 */
export interface LineData {
  id: string;
  topic: string;
  when: Record<string, string | string[]>;
  text: string;
  emotion?: string;
}

/** Где житель находится (по расписанию) — для встреч и свидетелей. */
export interface Presence {
  map: string;
  x: number;
  y: number;
  hidden: boolean;
  node: string;
}

/** Состоявшаяся встреча двух жителей за день. */
export interface Meeting {
  a: string;
  b: string;
  minute: number;
  map: string;
  x: number;
  y: number;
}

export interface LineContext {
  node?: string | null;
  activity?: string | null;
  minute: number;
}

export interface PickedLine {
  id: string;
  text: string;
  emotion: string;
  /** Уровень приоритета (4 — настроение, 5 — место и занятие, 6 — погода/время/сезон, 7 — запасная). */
  tier: number;
  reason: string;
}

/**
 * Реакция жителя: если условие выполнено (память о поступке, флаг сюжета, отношения,
 * репутация), разговор начинается с этой реплики. once — один раз; cooldown — не чаще,
 * чем раз в N дней. Выбирается реакция с наибольшим priority.
 */
export interface ReactionData {
  id: string;
  when: unknown;
  text: string;
  emotion?: string;
  priority?: number;
  once?: boolean;
  cooldown?: number;
}

export interface InitialRelation {
  a: string;
  b: string;
  stats?: Partial<Record<RelationshipStat, number>>;
  /** Обратное направление, если отличается. */
  back?: Partial<Record<RelationshipStat, number>>;
  statuses?: RelationshipStatus[];
  family?: string;
}

export interface DecisionKind {
  id: string;
  label: string;
  /** Вес шкал отношения к другому участнику (−100..100 → −1..1). */
  stats?: Partial<Record<RelationshipStat, number>>;
  /** Вес черт характера (0..1, центр 0,5). */
  personality?: Partial<Record<'openness' | 'conscientiousness' | 'extraversion' | 'agreeableness' | 'neuroticism', number>>;
  /** Вес ценностей жителя. */
  values?: Record<string, number>;
  /** Вес общего отношения по памяти (−1..1). */
  memory?: number;
  /** Сдвиг по настроению. */
  moods?: Record<string, number>;
  base?: number;
  /** Разброс решения (детерминированный). */
  noise?: number;
}

export interface TieData {
  a: string;
  b: string;
  /** Как часто они пересекаются (0..1 в день). */
  frequency: number;
}

export interface AutonomousEvent {
  id: string;
  pair: [string, string];
  when?: Condition;
  /** Шанс в день, когда условия выполнены. */
  chance: number;
  /** Решение обоих участников (kind) — событие происходит только по взаимному согласию. */
  mutual?: string;
  cooldownDays?: number;
  once?: boolean;
  effects: Effect[];
  /** Слух, который потом можно услышать от жителей. */
  gossip?: string;
  /**
   * Как пара пересекается (этап 06.1). meet (по умолчанию) — настоящая встреча по
   * расписанию (одна карта, рядом); household — живут вместе (общий дом тоже встреча);
   * letter — переписка; solo — событие одного жителя; offstage — оба вне города вместе.
   */
  channel?: 'meet' | 'household' | 'letter' | 'solo' | 'offstage';
  /** Встреча должна быть в этом месте (например, у лавки). */
  meetAt?: { map: string; x: number; y: number; radius: number };
  /** Слух можно пересказывать (по умолчанию) или он остаётся между участниками. */
  gossipScope?: 'shareable' | 'private';
}

export interface ChapterData {
  id: string;
  title: string;
  /** Описание в дневнике после просмотра; варианты — по условиям. */
  summary: { text: string; when?: Condition }[];
  /** Когда глава становится доступной (сезон, день, прошлые главы, флаги, отношения). */
  availableWhen: Condition;
  /** Где и когда сцена запускается сама: карта и окно времени. */
  trigger: { map: string; from?: string; to?: string; present?: { npc: string; nodes?: string[]; near?: number }[] };
  script: string;
}

export interface ArcData {
  id: string;
  title: string;
  residents: string[];
  chapters: ChapterData[];
}

export interface SocialConfig {
  version: number;
  statusLabels: Record<string, string>;
  moods: { id: string; label: string; emotion: string }[];
  defaultMood: string;
  gifts: {
    perDay: number;
    perWeek: number;
    birthdayMultiplier: number;
    tiers: Record<
      GiftTier,
      {
        stats: Partial<Record<RelationshipStat, number>>;
        mood?: string;
        line: string;
      }
    >;
  };
  eloquence: { skill: string; dailyTalkXp: number; maxPerDay: number };
  /** Первый разговор дня с жителем: маленький шаг к дружбе (этап 04.3). Раз в день — без гринда. */
  dailyTalk?: Partial<Record<RelationshipStat, number>>;
  residents: ResidentData[];
  relations: InitialRelation[];
  decisions: DecisionKind[];
  ties: TieData[];
  autonomous: AutonomousEvent[];
  arcs: ArcData[];
  /** Самостоятельная жизнь города: встречи жителей по расписаниям (этап 06.3). */
  townLife?: TownLifeConfig;
  /** Развитие отношений героя с жителями (этап 06.2). */
  friendship?: import('./FriendshipSystem').FriendshipConfig;
}

// ---------- Состояние ----------

export interface SocialLogEntry {
  day: number;
  npcs: string[];
  text: string;
  importance: number;
  /** Событие без героя: скрыто в дневнике, пока герой о нём не услышит (этап 06.1). */
  hidden?: boolean;
  eventId?: string;
}

/** Этап 06.3: шаблон встречи двух жителей по их настоящему расписанию. */
export interface TownTemplate {
  id: string;
  title: string;
  actors: { npc: string; nodes: string[]; activities: string[] }[];
  window: { start: string; end: string; durationMinutes: number };
  mode: 'nearby' | 'appointment';
  priority: number;
  chance: number;
  cooldownDays: number;
  scope: 'private' | 'shareable';
  effects: { from: string; to: string; delta: Partial<Record<RelationshipStat, number>> }[];
  lines: { speaker: string; emotion?: string; text: string }[];
  summary: string;
  weather?: string[];
  weekdays?: number[];
  festival?: string;
  maxDistance: number;
  requiresStatusAny?: string[];
  requiresNoUnresolvedSeriousConflict?: boolean;
  /** Другое представление уже действующего автономного события: его эффекты, id, история и пауза. */
  extendsExisting?: string;
  /** Выключен до реальной поддержки (партия в шашки). */
  enabled?: boolean;
}

export interface TownLifeConfig {
  policy: { ordinaryDailyCap: number; ordinaryPerNpcDailyCap: number; ordinaryPerPairDailyCap: number; minCooldownDays: number; maxDeltaPerDirectionPerEvent: number };
  /** Решение жителя «поговорить сейчас» (нейтральное, не сюжетное). */
  decision: string;
  /** Встреча видна герою, если он на той же карте не дальше этого (px). */
  witnessRadius: number;
  templates: TownTemplate[];
}

export type TownPlanStatus = 'planned' | 'active' | 'completed' | 'cancelled';

export interface TownPlan {
  /** Устойчивый id события: шаблон (или продолжаемое событие) + абсолютный день. */
  id: string;
  template: string;
  a: string;
  b: string;
  start: number;
  end: number;
  duration: number;
  status: TownPlanStatus;
  startedAt?: number;
  witnessed?: boolean;
  reason?: string;
}

/** Где житель по расписанию в заданную минуту (с вариантами, погодой и праздником дня). */
export interface ScheduledSpot {
  node: string;
  activity?: string;
  map: string;
  x: number;
  y: number;
  hidden: boolean;
}

/** Где житель фактически сейчас (симуляция расписания). */
export interface ActualSpot extends ScheduledSpot {
  moving: boolean;
}

export interface TownTickResult {
  started: TownPlan[];
  completed: TownPlan[];
  cancelled: TownPlan[];
}

export interface GossipEntry {
  day: number;
  text: string;
  eventId?: string;
  /** Кто из жителей знает слух. Нет поля — старое сохранение: известен всем. */
  knownBy?: string[];
  scope?: 'shareable' | 'private';
  /** Герой уже слышал. */
  heard?: boolean;
}

export interface SocialState {
  moods: Record<string, { mood: string; until: number }>;
  /** Подарки: npc → дни, в которые дарили. */
  gifts: Record<string, number[]>;
  /** Известные игроку предпочтения: npc → item → tier. */
  known: Record<string, Record<string, GiftTier>>;
  chapters: string[];
  secrets: string[];
  /** Ключи разового опыта красноречия. */
  eloquenceKeys: string[];
  /** Опыт красноречия за сегодня (сквозной день → сумма). */
  eloquenceToday: { day: number; xp: number; talked: string[] };
  log: SocialLogEntry[];
  gossip: GossipEntry[];
  /** Автономные события: id → последний день. */
  autonomous: Record<string, number>;
  /** Последний обработанный день. */
  lastTick: number;
  /** Решения жителей: flag → результат (для дневника и отладки). */
  decisions: Record<string, boolean>;
  seeded: boolean;
  /** Пары начальных связей, уже заведённые (этап 05.4). */
  seededPairs?: string[];
  /** Показанные реакции: id → день (этап 04.3). */
  reactions: Record<string, number>;
  /** Показанные бытовые реплики: последние 3 id, день, счётчик ротации (этап 06.1). */
  lines?: Record<string, { recent: string[]; lastDay: number; rot: number }>;
  /** Транзакция дня: выполненные шаги закрытого дня (повтор и сбой не дублируют эффекты). */
  dayTx?: { day: number; done: string[] };
  /** Встречи жителей текущего дня и последние дни шаблонов (этап 06.3). */
  town?: { day: number; plans: TownPlan[]; last: Record<string, number> };
  /** Статусы, поставленные событием без героя: скрыты в дневнике до слуха (этап 06.2). */
  hiddenStatuses?: { a: string; b: string; status: string; eventId: string }[];
}

const emptyState = (): SocialState => ({
  reactions: {},
  moods: {},
  gifts: {},
  known: {},
  chapters: [],
  secrets: [],
  eloquenceKeys: [],
  eloquenceToday: { day: 0, xp: 0, talked: [] },
  log: [],
  gossip: [],
  autonomous: {},
  lastTick: 0,
  decisions: {},
  seeded: false,
});

export interface SocialDeps {
  relationships: RelationshipSystem;
  memory: MemorySystem;
  reputation: ReputationSystem;
  skills: SkillSystem;
  item: (id: string) => ItemDefinition | undefined;
  /** Сквозной день, сезон, день сезона. */
  calendar: () => {
    totalDays: number;
    season: string;
    day: number;
    weekday?: number;
    weather?: string;
  };
  seed: () => number;
  flag: (k: string) => unknown;
  setFlag: (k: string, v: unknown) => void;
  /** Контекст сценариев (для автономных событий и проверки условий). */
  scriptContext: () => ScriptContext;
  /** Встречи жителей за закрытый день (по расписанию). Нет — физические события не случаются. */
  meetings?: () => Meeting[];
  /** Где житель сейчас (по расписанию). */
  present?: (npc: string) => Presence | undefined;
  /** Где герой сейчас. */
  playerAt?: () => { map: string; x: number; y: number };
  /** Этап 06.3: место жителя по расписанию в минуту текущего дня. */
  scheduled?: (npc: string, minute: number) => ScheduledSpot | undefined;
  /** Этап 06.3: фактическое место жителя сейчас. */
  actual?: (npc: string) => ActualSpot | undefined;
  /** Этап 06.3: праздники сегодня. */
  festivalsToday?: () => string[];
}

export interface RememberQuery {
  npc: string;
  type?: string | string[];
  tag?: string;
  /** О ком воспоминание: player (по умолчанию) или id жителя. */
  about?: string;
  valence?: 'positive' | 'negative';
  minSalience?: number;
  withinDays?: number;
}

export class SocialSystem implements ScriptExtension {
  state: SocialState = emptyState();
  private readonly residentsById = new Map<string, ResidentData>();
  private readonly decisionsById = new Map<string, DecisionKind>();

  constructor(
    readonly config: SocialConfig,
    private readonly deps: SocialDeps,
  ) {
    for (const r of config.residents) this.residentsById.set(r.id, r);
    for (const d of config.decisions) this.decisionsById.set(d.id, d);
  }

  resident(id: string): ResidentData | undefined {
    return this.residentsById.get(id);
  }

  get residents(): ResidentData[] {
    return this.config.residents;
  }

  private get today(): number {
    return this.deps.calendar().totalDays;
  }

  /** Начальные связи жителей (семьи, давние дружбы) — один раз за игру. */
  /**
   * Начальные связи из social.json. Каждая пара — один раз (seededPairs): новые жители
   * (например, Ольден в 05.4) получают свои связи и в старом сохранении, а уже
   * существующие связи старого сохранения не перезаписываются.
   */
  seedRelations(): void {
    const rel = this.deps.relationships;
    const done = new Set(this.state.seededPairs ?? []);
    const legacy = this.state.seeded && !this.state.seededPairs;
    for (const r of this.config.relations) {
      const key = `${r.a}|${r.b}`;
      if (done.has(key)) continue;
      done.add(key);
      if (legacy && (rel.peek(r.a, r.b) || rel.peek(r.b, r.a))) continue;
      const set = (from: string, to: string, stats?: InitialRelation['stats']) => {
        const x = rel.get(from, to);
        for (const [k, v] of Object.entries(stats ?? {})) x.stats[k as RelationshipStat] = v!;
      };
      set(r.a, r.b, r.stats);
      set(r.b, r.a, r.back ?? r.stats);
      for (const st of r.statuses ?? []) rel.setStatus(r.a, r.b, st);
      if (r.family) {
        rel.get(r.a, r.b).family = r.family as never;
        rel.get(r.b, r.a).family = r.family as never;
      }
    }
    this.state.seeded = true;
    this.state.seededPairs = [...done];
  }

  // ---------- Настроение ----------

  mood(npc: string): string {
    const m = this.state.moods[npc];
    return m && m.until >= this.today ? m.mood : this.config.defaultMood;
  }

  setMood(npc: string, mood: string, days = 1): void {
    this.state.moods[npc] = { mood, until: this.today + Math.max(0, days - 1) };
  }

  moodLabel(npc: string): string {
    return this.config.moods.find((m) => m.id === this.mood(npc))?.label ?? '';
  }

  /** Эмоция портрета по настроению. */
  moodEmotion(npc: string): string {
    return this.config.moods.find((m) => m.id === this.mood(npc))?.emotion ?? 'neutral';
  }

  // ---------- Воля ----------

  /**
   * Решение жителя npc по отношению к about. Детерминировано: seed мира + день + вид.
   * bonus — влияние игрока (убедительность, поступки); оно сдвигает, но не отменяет волю.
   */
  score(npc: string, about: string, kindId: string, bonus = 0): number {
    const kind = this.decisionsById.get(kindId);
    const res = this.residentsById.get(npc);
    if (!kind || !res) throw new Error(`Решение ${kindId} для ${npc}: нет данных`);
    const rel = this.deps.relationships.peek(npc, about);
    let s = kind.base ?? 0;
    for (const [k, w] of Object.entries(kind.stats ?? {})) s += ((rel?.stats[k as RelationshipStat] ?? 0) / 100) * w!;
    for (const [k, w] of Object.entries(kind.personality ?? {})) s += ((res.personality[k as keyof PersonalityData] as number) - 0.5) * w!;
    for (const [k, w] of Object.entries(kind.values ?? {})) s += (res.personality.values[k] ?? 0) * w;
    if (kind.memory) s += this.deps.memory.sentiment(npc, about, this.today) * kind.memory;
    s += kind.moods?.[this.mood(npc)] ?? 0;
    const noise = kind.noise ?? 0.15;
    s += (hashRoll(this.deps.seed(), `${kindId}|${npc}|${about}|${this.today}`) - 0.5) * 2 * noise;
    return s + bonus;
  }

  decide(npc: string, about: string, kindId: string, bonus = 0): boolean {
    return this.score(npc, about, kindId, bonus) > 0;
  }

  // ---------- Статусы ----------

  statusLabel(status: string): string {
    return this.config.statusLabels[status] ?? status;
  }

  /** Статусы a к b, известные герою: без тех, что поставлены неуслышанным событием (этап 06.2). */
  knownStatusesOf(a: string, b: string): string[] {
    const hidden = (this.state.hiddenStatuses ?? []).filter((h) => (h.a === a && h.b === b) || (h.a === b && h.b === a)).map((h) => h.status);
    if (!hidden.length) return this.statusesOf(a, b);
    // Неуслышанная ступень показывается предыдущей; неуслышанная метка не показывается.
    const prev: Record<string, string> = { friend: 'acquaintance', close_friend: 'friend', couple: 'acquaintance', engaged: 'couple', married: 'engaged' };
    return this.statusesOf(a, b)
      .map((s) => (hidden.includes(s) ? (prev[s] ?? '') : s))
      .filter((s, i, arr) => s && arr.indexOf(s) === i);
  }

  /** Отношение a к b: ступень + метки. */
  statusesOf(a: string, b: string): string[] {
    const rel = this.deps.relationships;
    const tags = (rel.peek(a, b)?.statuses ?? []).filter((s) => !STAGE_STATUSES.includes(s));
    return [rel.stage(a, b), ...tags];
  }

  // ---------- Подарки ----------

  giftTier(npc: string, itemId: string): GiftTier {
    const res = this.residentsById.get(npc);
    const item = this.deps.item(itemId);
    if (!res || !item) return 'neutral';
    const matches = (list?: string[]) => !!list?.some((x) => x === itemId || (x.startsWith('tag:') && item.tags?.includes(x.slice(4))) || (x.startsWith('category:') && item.category === x.slice(9)));
    for (const t of ['love', 'hate', 'like', 'dislike'] as GiftTier[]) if (matches(res.gifts[t])) return t;
    return 'neutral';
  }

  isBirthday(npc: string): boolean {
    const r = this.residentsById.get(npc);
    const c = this.deps.calendar();
    return !!r && r.birthday.season === c.season && r.birthday.day === c.day;
  }

  canGift(npc: string): { ok: true } | { ok: false; reason: 'today' | 'week' } {
    const days = this.state.gifts[npc] ?? [];
    const t = this.today;
    if (days.includes(t)) return { ok: false, reason: 'today' };
    const weekStart = t - ((t - 1) % 7);
    if (!this.isBirthday(npc) && days.filter((d) => d >= weekStart).length >= this.config.gifts.perWeek) return { ok: false, reason: 'week' };
    return { ok: true };
  }

  /** Подарить предмет. Возвращает реакцию; изменения шкал, память, настроение, известные вкусы. */
  giveGift(
    npc: string,
    itemId: string,
  ):
    | {
        tier: GiftTier;
        line: string;
        emotion?: string;
        lineId?: string;
        birthday: boolean;
      }
    | { error: 'today' | 'week' | 'unknown' } {
    const res = this.residentsById.get(npc);
    if (!res || !this.deps.item(itemId)) return { error: 'unknown' };
    const can = this.canGift(npc);
    if (!can.ok) return { error: can.reason };
    const tier = this.giftTier(npc, itemId);
    const cfg = this.config.gifts.tiers[tier];
    const birthday = this.isBirthday(npc);
    const mult = birthday ? this.config.gifts.birthdayMultiplier : 1;
    for (const [k, v] of Object.entries(cfg.stats)) this.deps.relationships.adjust(npc, PLAYER_ID, k as RelationshipStat, v! * mult, this.today);
    if (cfg.mood) this.setMood(npc, cfg.mood, 1);
    (this.state.gifts[npc] ??= []).push(this.today);
    this.state.gifts[npc] = this.state.gifts[npc].filter((d) => d > this.today - 14);
    const knewDislike = this.state.known[npc]?.[itemId] === 'dislike';
    (this.state.known[npc] ??= {})[itemId] = tier;
    const item = this.deps.item(itemId)!;
    // Память — только о значимом подарке (этап 06.1): знак по уровню, день рождения — важнее.
    const valence: Record<GiftTier, number> = {
      love: 0.7,
      like: 0.3,
      neutral: 0,
      dislike: -0.3,
      hate: -0.6,
    };
    const significant = tier === 'love' || tier === 'hate' || birthday || (tier === 'dislike' && knewDislike);
    if (significant) {
      const label = {
        love: 'Очень понравился',
        like: 'Понравился',
        neutral: 'Подарок',
        dislike: 'Не понравился',
        hate: 'Неприятный',
      }[tier];
      this.deps.memory.record({
        owner: npc,
        type: 'gift',
        summary: `${birthday ? 'На день рождения: ' : ''}${label.toLowerCase()} подарок — ${item.name}`,
        subjects: [PLAYER_ID],
        importance: birthday ? 0.7 : 0.4,
        valence: valence[tier],
        tags: ['gift', tier],
        day: this.today,
        eventId: `gift:${npc}:${this.today}`,
        sourceKind: 'participant',
        scope: 'private',
      });
      this.addLog([npc], birthday ? `Подарок на день рождения: ${item.name}` : `${label} подарок: ${item.name}`, 1);
    }
    if (tier === 'love') this.eloquenceXp(`gift.love.${npc}.${itemId}`, 3);
    const fb = res.giftFeedback?.[tier];
    return {
      tier,
      line: fb?.text ?? cfg.line,
      emotion: fb?.emotion,
      lineId: fb?.id,
      birthday,
    };
  }

  // ---------- Красноречие ----------

  /** Разовый опыт красноречия по уникальному ключу; дневной предел против гринда. */
  eloquenceXp(key: string, amount: number): number {
    if (this.state.eloquenceKeys.includes(key)) return 0;
    this.state.eloquenceKeys.push(key);
    return this.grantEloquence(amount);
  }

  /** Опыт за первый разговор с жителем за день (не за повторные разговоры). */
  dailyTalk(npc: string): number {
    const st = this.state.eloquenceToday;
    if (st.day !== this.today) this.state.eloquenceToday = { day: this.today, xp: 0, talked: [] };
    if (this.state.eloquenceToday.talked.includes(npc)) return 0;
    this.state.eloquenceToday.talked.push(npc);
    for (const [k, v] of Object.entries(this.config.dailyTalk ?? {})) this.deps.relationships.adjust(npc, PLAYER_ID, k as RelationshipStat, v!, this.today);
    return this.grantEloquence(this.config.eloquence.dailyTalkXp);
  }

  private grantEloquence(amount: number): number {
    const st = this.state.eloquenceToday.day === this.today ? this.state.eloquenceToday : (this.state.eloquenceToday = { day: this.today, xp: 0, talked: [] });
    const room = Math.max(0, this.config.eloquence.maxPerDay - st.xp);
    const give = Math.min(room, amount);
    if (give <= 0) return 0;
    st.xp += give;
    this.deps.skills.addXp(this.config.eloquence.skill, give);
    return give;
  }

  eloquenceLevel(): number {
    return this.deps.skills.level(this.config.eloquence.skill);
  }

  // ---------- История, главы, тайны, слухи ----------

  /** Текущее автономное событие: его записи в дневнике скрыты, пока герой не услышит. */
  private activeEvent: string | null = null;

  addLog(npcs: string[], text: string, importance = 1): void {
    const entry: SocialLogEntry = { day: this.today, npcs, text, importance };
    if (this.activeEvent) {
      entry.hidden = true;
      entry.eventId = this.activeEvent;
    }
    this.state.log.push(entry);
    if (this.state.log.length > 300) this.state.log.splice(0, this.state.log.length - 300);
  }

  /** Записи дневника о жителе — только известное герою (скрытые события не показываются). */
  logFor(npc: string, includeHidden = false): SocialLogEntry[] {
    return this.state.log.filter((l) => l.npcs.includes(npc) && (includeHidden || !l.hidden));
  }

  chapterSeen(id: string): boolean {
    return this.state.chapters.includes(id);
  }

  markChapter(id: string): void {
    if (!this.state.chapters.includes(id)) this.state.chapters.push(id);
  }

  revealSecret(id: string): void {
    if (!this.state.secrets.includes(id)) this.state.secrets.push(id);
  }

  latestGossip(): string | null {
    return this.state.gossip[this.state.gossip.length - 1]?.text ?? null;
  }

  /** Последний слух, который знает этот житель (не всем доступная лента). */
  gossipFor(npc: string): GossipEntry | undefined {
    for (let i = this.state.gossip.length - 1; i >= 0; i--) {
      const g = this.state.gossip[i];
      if (!g.knownBy || g.knownBy.includes(npc)) return g;
    }
    return undefined;
  }

  /** Герой услышал слух: открываются скрытые записи дневника об этом событии. */
  hearGossip(g: GossipEntry): void {
    g.heard = true;
    if (g.eventId) this.state.hiddenStatuses = (this.state.hiddenStatuses ?? []).filter((h) => h.eventId !== g.eventId);
    if (g.eventId) for (const l of this.state.log) if (l.eventId === g.eventId) l.hidden = false;
  }

  /** Глава, которую пора показать на этой карте в это время. */
  pendingChapter(mapId: string, minute: number, present?: (req: { npc: string; nodes?: string[]; near?: number }) => boolean): { arc: ArcData; chapter: ChapterData } | null {
    const ctx = this.deps.scriptContext();
    for (const arc of this.config.arcs)
      for (const ch of arc.chapters) {
        if (this.chapterSeen(ch.id) || ch.trigger.map !== mapId) continue;
        if (ch.trigger.from && minute < hhmm(ch.trigger.from)) continue;
        if (ch.trigger.to && minute >= hhmm(ch.trigger.to)) continue;
        if (!evaluateCondition(ch.availableWhen, ctx)) continue;
        // 0.7.1: глава с участием жителя ждёт, пока он действительно здесь.
        if (ch.trigger.present?.length && !(present && ch.trigger.present.every((p) => present(p)))) continue;
        return { arc, chapter: ch };
      }
    return null;
  }

  /** Описание главы для дневника — вариант, соответствующий исходу. */
  chapterSummary(ch: ChapterData): string {
    const ctx = this.deps.scriptContext();
    return ch.summary.find((s) => !s.when || evaluateCondition(s.when, ctx))?.text ?? '';
  }

  // ---------- День ----------

  /**
   * Ежедневная жизнь жителей без игрока: встречи по связям (шкалы немного дрейфуют
   * по совместимости характеров и настроению), затухание обиды, автономные события.
   * Вызывается из завершения дня; повторный вызов за тот же день ничего не делает.
   */
  private ticking: Promise<string[]> | null = null;

  /**
   * Жизнь города за закрытый день (этап 06.1). Транзакция по шагам: выполненный шаг
   * (связь, событие, отдельный эффект) записывается и при повторе или после сбоя не
   * повторяется; день считается закрытым только после всех шагов. Встречи берутся из
   * расписания (deps.meetings): отсутствующий житель (Ирвин в Валемонте) лично не встречается.
   */
  dailyTick(): Promise<string[]> {
    this.ticking ??= this.runTick().finally(() => (this.ticking = null));
    return this.ticking;
  }

  private met(a: string, b: string, at?: AutonomousEvent['meetAt']): Meeting | undefined {
    return (this.deps.meetings?.() ?? []).find((m) => ((m.a === a && m.b === b) || (m.a === b && m.b === a)) && (!at || (m.map === at.map && Math.hypot(m.x - at.x, m.y - at.y) <= at.radius)));
  }

  private async runTick(): Promise<string[]> {
    const t = this.today;
    if (this.state.lastTick >= t) return [];
    if (this.state.dayTx?.day !== t) this.state.dayTx = { day: t, done: [] };
    const tx = this.state.dayTx;
    const step = (key: string) => tx.done.includes(key);
    const done = (key: string) => tx.done.push(key);
    const rel = this.deps.relationships;
    const seed = this.deps.seed();
    // 1. Привычные связи — только если пара действительно встретилась.
    if (!step('ties')) {
      for (const tie of this.config.ties) {
        if (hashRoll(seed, `tie|${tie.a}|${tie.b}|${t}`) > tie.frequency) continue;
        const ra = this.residentsById.get(tie.a);
        const rb = this.residentsById.get(tie.b);
        if (!ra || !rb || !this.met(tie.a, tie.b)) continue;
        // Встреча 06.3 этой пары уже дала свой небольшой сдвиг — без второго дрейфа.
        if (this.townMetPair(tie.a, tie.b, t - 1)) continue;
        const compat = compatibility(ra.personality, rb.personality);
        for (const [from, to] of [
          [tie.a, tie.b],
          [tie.b, tie.a],
        ]) {
          const mood = this.mood(from);
          const moodShift = mood === 'joyful' ? 1 : mood === 'angry' || mood === 'upset' ? -1 : 0;
          rel.adjust(from, to, 'affection', Math.round((compat - 0.5) * 2 + moodShift * 0.5), t);
          const r = rel.get(from, to);
          if (r.stats.resentment > 0 && moodShift >= 0) rel.adjust(from, to, 'resentment', -1, t);
        }
      }
      done('ties');
    }
    // 2. Автономные события.
    const fired: string[] = [];
    const ctx = this.deps.scriptContext();
    const presented = new Set((this.config.townLife?.templates ?? []).map((x) => x.extendsExisting).filter(Boolean));
    const pairKey = (p: [string, string]) => [...p].sort().join('|');
    for (const ev of this.config.autonomous) {
      const key = `auto:${ev.id}`;
      if (step(key)) continue;
      if (!tx.done.includes(`${key}:begin`)) {
        // Событие, которое показывается живой встречей 06.3, проходит только там.
        if (presented.has(ev.id)) continue;
        // У одной пары за день не больше одного события (ссора и примирение не совпадут).
        if (this.config.autonomous.some((x) => x !== ev && tx.done.includes(`auto:${x.id}:begin`) && pairKey(x.pair) === pairKey(ev.pair))) continue;
        const last = this.state.autonomous[ev.id];
        if (last !== undefined && (ev.once || t - last < (ev.cooldownDays ?? 1))) continue;
        if (ev.when && !evaluateCondition(ev.when, ctx)) continue;
        if (hashRoll(seed, `auto|${ev.id}|${t}`) > ev.chance) continue;
        const [a, b] = ev.pair;
        const channel = ev.channel ?? 'meet';
        if ((channel === 'meet' || channel === 'household') && !this.met(a, b, ev.meetAt)) continue;
        if (ev.mutual && !(this.decide(a, b, ev.mutual) && this.decide(b, a, ev.mutual))) continue;
        this.state.autonomous[ev.id] = t;
        done(`${key}:begin`);
      }
      this.activeEvent = `${ev.id}@${t}`;
      try {
        for (const [i, e] of ev.effects.entries()) {
          if (step(`${key}:${i}`)) continue;
          await applyEffects([e], ctx);
          done(`${key}:${i}`);
        }
      } finally {
        this.activeEvent = null;
      }
      // Слух: авторский текст или запись дневника — иначе скрытую запись герой не узнал бы никогда.
      const eventId = `${ev.id}@${t}`;
      const gossip = ev.gossip ?? [...this.state.log].reverse().find((l) => l.eventId === eventId)?.text;
      if (gossip && !this.state.gossip.some((g) => g.eventId === eventId)) {
        this.state.gossip.push({
          day: t,
          text: gossip,
          eventId,
          knownBy: ev.channel === 'solo' ? [ev.pair[0]] : [...ev.pair],
          scope: ev.gossipScope ?? 'shareable',
        });
        if (this.state.gossip.length > 30) this.state.gossip.shift();
      }
      done(key);
      fired.push(ev.id);
    }
    // 3. Пересказ при встречах: только то, что можно рассказывать, и только встретившимся.
    if (!step('share')) {
      for (const m of this.deps.meetings?.() ?? []) this.shareOnMeeting(m.a, m.b, t);
      done('share');
    }
    this.state.lastTick = t;
    return fired;
  }

  /**
   * Встреча двух жителей: каждый может пересказать другому до двух свежих shareable
   * воспоминаний и узнанные слухи. Эмоция не копируется; повтор ничего не добавляет.
   */
  shareOnMeeting(a: string, b: string, day = this.today): number {
    let n = 0;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const fresh = this.deps.memory
        .of(from)
        .filter((e) => e.eventId && e.scope === 'shareable' && !e.supersededBy && !this.deps.memory.knows(to, e.eventId))
        .sort((x, y) => (y.learnedDay ?? y.day) - (x.learnedDay ?? x.day) || y.importance - x.importance)
        .slice(0, 2);
      for (const e of fresh) if (this.deps.memory.relay(e, to, day)?.created) n++;
      for (const g of this.state.gossip) if (g.knownBy && g.scope !== 'private' && g.knownBy.includes(from) && !g.knownBy.includes(to)) g.knownBy.push(to);
    }
    return n;
  }

  // ---------- Жизнь города: встречи жителей по расписаниям (этап 06.3) ----------

  /** Жители, занятые разговором с героем: встреча с ними не начинается и прерывается. */
  readonly busy = new Set<string>();

  private townState(): NonNullable<SocialState['town']> {
    return (this.state.town ??= { day: 0, plans: [], last: {} });
  }

  /** Пара действительно провела встречу 06.3 в этот день. */
  townMetPair(a: string, b: string, day: number): boolean {
    const st = this.state.town;
    return !!st && st.day === day && st.plans.some((p) => p.status === 'completed' && ((p.a === a && p.b === b) || (p.a === b && p.b === a)));
  }

  /** Серьёзная размолвка пары: обида ≥ 30 в любую сторону или раздельная жизнь. */
  private pairStrained(a: string, b: string): boolean {
    const rel = this.deps.relationships;
    return (rel.peek(a, b)?.stats.resentment ?? 0) >= 30 || (rel.peek(b, a)?.stats.resentment ?? 0) >= 30 || rel.has(a, b, 'separated' as RelationshipStatus) || rel.has(a, b, 'ex' as RelationshipStatus);
  }

  private lastOf(t: TownTemplate): number | undefined {
    const st = this.townState();
    const own = st.last[t.id];
    const ext = t.extendsExisting ? this.state.autonomous[t.extendsExisting] : undefined;
    return [own, ext].filter((x): x is number => x !== undefined).sort((x, y) => y - x)[0];
  }

  private spotFits(spot: ScheduledSpot | undefined, actor: TownTemplate['actors'][number]): spot is ScheduledSpot {
    return !!spot && !spot.hidden && actor.nodes.includes(spot.node) && (!actor.activities.length || actor.activities.includes(spot.activity ?? ''));
  }

  /**
   * План встреч на сегодня: по шаблонам и настоящему расписанию (варианты, погода, праздник).
   * Окно должно вмещать встречу целиком, оба на своих местах, на одной карте и рядом; оба
   * согласны (нейтральное решение), бросок по шаблону и дню. Обычных — не больше 2 в день,
   * 1 на жителя и пару; пауза шаблона. Праздник подавляет обычные встречи. Ничего не начисляет.
   */
  planTown(): TownPlan[] {
    const cfg = this.config.townLife;
    const st = this.townState();
    const day = this.today;
    if (st.day === day) return st.plans;
    st.day = day;
    st.plans = [];
    if (!cfg || !this.deps.scheduled) return st.plans;
    const cal = this.deps.calendar();
    const fests = this.deps.festivalsToday?.() ?? [];
    const seed = this.deps.seed();
    const cands: TownPlan[] = [];
    const prio = new Map<string, number>();
    for (const t of cfg.templates) {
      if (t.enabled === false || t.mode !== 'nearby' || t.actors.length !== 2) continue;
      if (t.festival ? !fests.includes(t.festival) : fests.length > 0) continue;
      if (t.weather && !t.weather.includes(cal.weather ?? "")) continue;
      if (t.weekdays && !t.weekdays.includes(cal.weekday ?? -1)) continue;
      const [A, B] = t.actors;
      if (!this.residentsById.has(A.npc) || !this.residentsById.has(B.npc)) continue;
      if (t.requiresStatusAny && !t.requiresStatusAny.some((s) => this.deps.relationships.has(A.npc, B.npc, s as RelationshipStatus))) continue;
      if (t.requiresNoUnresolvedSeriousConflict && this.pairStrained(A.npc, B.npc)) continue;
      const last = this.lastOf(t);
      const cd = Math.max(t.cooldownDays, cfg.policy.minCooldownDays);
      if (last !== undefined && day - last < cd) continue;
      if (hashRoll(seed, `town|${t.id}|${day}`) > t.chance) continue;
      const from = hhmm(t.window.start);
      const to = hhmm(t.window.end);
      const dur = t.window.durationMinutes;
      let slot = -1;
      for (let m = from; m + dur <= to && slot < 0; m += 2) {
        const ok = [m, m + dur].every((x) => {
          const a = this.deps.scheduled!(A.npc, x);
          const b = this.deps.scheduled!(B.npc, x);
          return this.spotFits(a, A) && this.spotFits(b, B) && a.map === b.map && Math.hypot(a.x - b.x, a.y - b.y) <= t.maxDistance;
        });
        if (ok) slot = m;
      }
      if (slot < 0) continue;
      if (!(this.decide(A.npc, B.npc, cfg.decision) && this.decide(B.npc, A.npc, cfg.decision))) continue;
      const id = `${t.extendsExisting ?? t.id}@${day}`;
      cands.push({ id, template: t.id, a: A.npc, b: B.npc, start: slot, end: to, duration: dur, status: 'planned' });
      prio.set(t.id, t.priority);
    }
    cands.sort((x, y) => (prio.get(y.template)! - prio.get(x.template)!) || x.template.localeCompare(y.template));
    const perNpc = new Map<string, number>();
    const pairs = new Set<string>();
    const ids = new Set<string>();
    let ordinary = 0;
    for (const c of cands) {
      const t = cfg.templates.find((x) => x.id === c.template)!;
      const pk = [c.a, c.b].sort().join('|');
      if (ids.has(c.id) || pairs.has(pk)) continue;
      if ((perNpc.get(c.a) ?? 0) >= cfg.policy.ordinaryPerNpcDailyCap || (perNpc.get(c.b) ?? 0) >= cfg.policy.ordinaryPerNpcDailyCap) continue;
      if (!t.festival && ordinary >= cfg.policy.ordinaryDailyCap) continue;
      if (!t.festival) ordinary++;
      ids.add(c.id);
      pairs.add(pk);
      perNpc.set(c.a, (perNpc.get(c.a) ?? 0) + 1);
      perNpc.set(c.b, (perNpc.get(c.b) ?? 0) + 1);
      st.plans.push(c);
    }
    return st.plans;
  }

  /** Оба участника фактически на местах, не в пути, не заняты разговором с героем. */
  private townReady(p: TownPlan, t: TownTemplate): boolean {
    const [A, B] = t.actors;
    const a = this.deps.actual?.(p.a);
    const b = this.deps.actual?.(p.b);
    if (!a || !b || a.moving || b.moving || this.busy.has(p.a) || this.busy.has(p.b)) return false;
    return this.spotFits(a, A) && this.spotFits(b, B) && a.map === b.map && Math.hypot(a.x - b.x, a.y - b.y) <= t.maxDistance;
  }

  /**
   * Ход часов (каждые 10 игровых минут): начать запланированные встречи, если оба на месте;
   * завершить по прошествии времени; отменить, если окно прошло, кто-то ушёл или герой
   * заговорил с участником. Итог подтверждается только при завершении.
   */
  async townTick(minute: number): Promise<TownTickResult> {
    const res: TownTickResult = { started: [], completed: [], cancelled: [] };
    const cfg = this.config.townLife;
    if (!cfg) return res;
    const plans = this.planTown();
    for (const p of plans) {
      const t = cfg.templates.find((x) => x.id === p.template);
      if (!t) continue;
      if (p.status === 'planned' && minute >= p.start) {
        if (minute > p.end) this.cancelTown(p, 'missed', res);
        else if (this.townReady(p, t)) {
          p.status = 'active';
          p.startedAt = minute;
          const at = this.deps.playerAt?.();
          const sa = this.deps.actual?.(p.a);
          p.witnessed = !!at && !!sa && at.map === sa.map && Math.hypot(at.x - sa.x, at.y - sa.y) <= cfg.witnessRadius;
          res.started.push(p);
        }
      }
      if (p.status === 'active' && p.startedAt !== minute) {
        // Время встречи вышло — итог (расписание держало обоих на месте всё окно);
        // раньше срока кто-то ушёл — встреча не состоялась.
        if (minute >= p.startedAt! + p.duration) {
          await this.completeTown(p, t);
          res.completed.push(p);
        } else if (!this.townReady(p, t)) this.cancelTown(p, 'interrupted', res);
      }
    }
    return res;
  }

  private cancelTown(p: TownPlan, reason: string, res?: TownTickResult): void {
    p.status = 'cancelled';
    p.reason = reason;
    res?.cancelled.push(p);
  }

  /** Герой заговорил с жителем: его встреча прерывается без последствий. */
  townInterrupt(npc: string): TownPlan[] {
    const out: TownPlan[] = [];
    for (const p of this.state.town?.plans ?? []) if (p.status === 'active' && (p.a === npc || p.b === npc)) this.cancelTown(p, 'interrupted'), out.push(p);
    return out;
  }

  /**
   * Конец дня (до смены календаря): идущая встреча, которой хватило времени, завершается;
   * остальные отменяются — время не перематывается, несостоявшееся не становится новостью.
   */
  async townFinish(minute: number): Promise<void> {
    const cfg = this.config.townLife;
    const st = this.state.town;
    if (!cfg || !st || st.day !== this.today) return;
    for (const p of st.plans) {
      if (p.status === 'active' && minute >= p.startedAt! + p.duration) await this.completeTown(p, cfg.templates.find((x) => x.id === p.template)!);
      else if (p.status === 'planned' || p.status === 'active') this.cancelTown(p, 'day_ended');
    }
  }

  /**
   * Итог встречи — ровно один раз на id события: маленький сдвиг (не больше 1 в каждую
   * сторону) или эффекты продолжаемого авторского события, память участников, запись
   * дневника (скрыта, если герой не видел), слух — только если разговор не личный.
   */
  private async completeTown(p: TownPlan, t: TownTemplate): Promise<void> {
    const st = this.townState();
    if (p.status === 'completed') return;
    p.status = 'completed';
    st.last[t.id] = this.today;
    const ext = t.extendsExisting ? this.config.autonomous.find((x) => x.id === t.extendsExisting) : undefined;
    this.activeEvent = p.witnessed ? null : p.id;
    try {
      if (ext) {
        // Тот же id, история, пауза и эффекты действующего события — без второго начисления.
        if (this.state.autonomous[ext.id] !== this.today) {
          this.state.autonomous[ext.id] = this.today;
          await applyEffects(ext.effects, this.deps.scriptContext());
        }
      } else {
        const cap = this.config.townLife!.policy.maxDeltaPerDirectionPerEvent;
        for (const e of t.effects)
          for (const [s, v] of Object.entries(e.delta)) this.deps.relationships.adjust(e.from, e.to, s as RelationshipStat, Math.max(-cap, Math.min(cap, v ?? 0)), this.today);
        this.addLog([p.a, p.b], t.summary, 1);
      }
    } finally {
      this.activeEvent = null;
    }
    for (const [owner, other] of [
      [p.a, p.b],
      [p.b, p.a],
    ])
      this.deps.memory.record({
        owner,
        type: 'town_talk',
        summary: t.summary,
        subjects: [other],
        importance: 0.2,
        valence: 0.2,
        tags: ['town', t.id],
        day: this.today,
        eventId: p.id,
        sourceKind: 'participant',
        scope: t.scope === 'private' ? 'private' : 'shareable',
      });
    if (t.scope !== 'private' && !this.state.gossip.some((g) => g.eventId === p.id)) {
      this.state.gossip.push({ day: this.today, text: ext?.gossip ?? t.summary, eventId: p.id, knownBy: [p.a, p.b], scope: 'shareable', heard: !!p.witnessed });
      if (this.state.gossip.length > 30) this.state.gossip.shift();
    }
  }

  /** Реплики встречи для показа (сцена решает, видит ли их герой). */
  townLines(templateId: string): TownTemplate['lines'] {
    return this.config.townLife?.templates.find((x) => x.id === templateId)?.lines ?? [];
  }

  // ---------- Память и реакции (этап 04.3) ----------

  /** Помнит ли житель такой поступок (с учётом затухания значимости). */
  remembers(q: RememberQuery): boolean {
    const subject = q.about === undefined || q.about === 'player' ? PLAYER_ID : q.about;
    const types = q.type === undefined ? [undefined] : Array.isArray(q.type) ? q.type : [q.type];
    const min = q.minSalience ?? 0.05;
    for (const type of types) {
      const list = this.deps.memory.recall(q.npc, this.today, {
        subject,
        type,
        tag: q.tag,
      });
      if (
        list.some(
          (e) =>
            !e.supersededBy &&
            this.deps.memory.salience(e, this.today) >= min &&
            (q.valence === undefined || (q.valence === 'positive' ? e.valence > 0 : e.valence < 0)) &&
            (q.withinDays === undefined || this.today - e.day <= q.withinDays),
        )
      )
        return true;
    }
    return false;
  }

  /** Реакция, с которой житель начнёт разговор сегодня (не помечает показанной). */
  pickReaction(npc: string): ReactionData | undefined {
    const res = this.residentsById.get(npc);
    if (!res?.reactions?.length) return undefined;
    const ctx = this.deps.scriptContext();
    const ok = res.reactions.filter((r) => {
      const last = this.state.reactions[r.id];
      if (last !== undefined) {
        if (r.once !== false) return false;
        if (this.today - last < (r.cooldown ?? 1)) return false;
      }
      try {
        return evaluateCondition(r.when as never, ctx);
      } catch {
        return false;
      }
    });
    ok.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    return ok[0];
  }

  markReaction(id: string): void {
    this.state.reactions[id] = this.today;
  }

  /**
   * Бытовая реплика по фактическому контексту (чистая функция — ничего не помечает).
   * Приоритет: негативное настроение → место и занятие → погода, время суток, сезон,
   * радость → запасная. При плохом настроении радостные реплики не выбираются.
   * Варианты одного уровня — детерминированно (seed, житель, день, ротация), последние
   * три показанных не повторяются, если есть альтернатива.
   */
  pickLine(npc: string, ctx: LineContext): PickedLine | undefined {
    const res = this.residentsById.get(npc);
    if (!res?.smallTalk?.length) return undefined;
    const c = this.deps.calendar();
    const mood = this.mood(npc);
    const m = ctx.minute;
    const period = m < 360 ? 'night' : m < 720 ? 'morning' : m < 1020 ? 'afternoon' : 'evening';
    const facts: Record<string, string | undefined> = {
      activity: ctx.activity ?? undefined,
      node: ctx.node ?? undefined,
      season: c.season,
      weather: c.weather,
      period,
      mood,
    };
    const negative = ['sad', 'upset', 'angry'].includes(mood);
    const tierOf = (l: LineData): number => {
      const keys = Object.keys(l.when);
      if (keys.includes('mood') && negative) return 4;
      if (keys.includes('activity') || keys.includes('node')) return 5;
      if (keys.length) return 6;
      return 7;
    };
    const ok = res.smallTalk.filter(
      (l) => Object.entries(l.when).every(([k, v]) => facts[k] !== undefined && (Array.isArray(v) ? v.includes(facts[k]!) : v === facts[k])) && !(negative && l.emotion === 'happy'),
    );
    if (!ok.length) return undefined;
    const best = Math.min(...ok.map(tierOf));
    let pool = ok.filter((l) => tierOf(l) === best);
    const st = this.state.lines?.[npc];
    const fresh = pool.filter((l) => !st?.recent.includes(l.id));
    if (fresh.length) pool = fresh;
    const roll = hashRoll(this.deps.seed(), `line|${npc}|${this.today}|${best}|${st?.rot ?? 0}`);
    const l = pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))];
    const reason = ['', '', '', '', 'настроение', 'место/занятие', 'погода/время/сезон', 'запасная'][best];
    return {
      id: l.id,
      text: l.text,
      emotion: l.emotion ?? 'mood',
      tier: best,
      reason,
    };
  }

  /** Реплика действительно показана: запомнить (последние три), сдвинуть ротацию. */
  markLine(npc: string, id: string): void {
    const lines = (this.state.lines ??= {});
    const st = (lines[npc] ??= { recent: [], lastDay: 0, rot: 0 });
    st.recent = [id, ...st.recent.filter((x) => x !== id)].slice(0, 3);
    st.lastDay = this.today;
    st.rot++;
  }

  // ---------- Расширение сценариев ----------

  condition(c: Record<string, unknown>, ctx: ScriptContext): boolean | undefined {
    if ('status' in c) {
      const s = c.status as { a: string; b: string; is?: string; not?: string };
      const a = s.a === 'player' ? PLAYER_ID : s.a;
      const b = s.b === 'player' ? PLAYER_ID : s.b;
      if (s.is && !this.deps.relationships.has(a, b, s.is as RelationshipStatus)) return false;
      if (s.not && this.deps.relationships.has(a, b, s.not as RelationshipStatus)) return false;
      return true;
    }
    if ('skill' in c) {
      const s = c.skill as { id: string; level: number };
      return this.deps.skills.level(s.id) >= s.level;
    }
    if ('mood' in c) {
      const m = c.mood as { npc: string; is: string | string[] };
      const cur = this.mood(m.npc);
      return Array.isArray(m.is) ? m.is.includes(cur) : cur === m.is;
    }
    if ('chapter' in c) return this.chapterSeen(c.chapter as string);
    if ('secret' in c) return this.state.secrets.includes(c.secret as string);
    if ('season' in c) {
      const want = c.season as string | string[];
      const cur = this.deps.calendar().season;
      return Array.isArray(want) ? want.includes(cur) : want === cur;
    }
    if ('weekday' in c) {
      const want = c.weekday as number | number[];
      const cur = this.deps.calendar().weekday ?? 0;
      return Array.isArray(want) ? want.includes(cur) : want === cur;
    }
    if ('weather' in c) {
      const want = c.weather as string | string[];
      const cur = this.deps.calendar().weather ?? 'sunny';
      return Array.isArray(want) ? want.includes(cur) : want === cur;
    }
    if ('remembers' in c) return this.remembers(c.remembers as RememberQuery);
    if ('knows' in c) {
      const k = c.knows as { npc: string; event: string };
      const m = this.deps.memory.byEvent(k.npc, k.event);
      return !!m && !m.supersededBy;
    }
    if ('reputation' in c) {
      const r = c.reputation as {
        community: string;
        gte?: number;
        lt?: number;
      };
      const v = this.deps.reputation.get(r.community);
      return (r.gte === undefined || v >= r.gte) && (r.lt === undefined || v < r.lt);
    }
    if ('minDay' in c) return this.today >= (c.minDay as number);
    if ('seasonDay' in c) return this.deps.calendar().day >= (c.seasonDay as number);
    void ctx;
    return undefined;
  }

  effect(e: Record<string, unknown>, ctx: ScriptContext): boolean {
    const rel = this.deps.relationships;
    const pid = (x: string) => (x === 'player' ? PLAYER_ID : x);
    if ('status' in e) {
      const s = e.status as {
        a: string;
        b: string;
        set?: RelationshipStatus;
        clear?: RelationshipStatus[];
      };
      for (const st of s.clear ?? []) rel.clearStatus(pid(s.a), pid(s.b), st);
      if (s.set) rel.setStatus(pid(s.a), pid(s.b), s.set);
      // Смена статуса без героя (автономное событие) не видна в дневнике, пока он не услышит.
      if (s.set && this.activeEvent) (this.state.hiddenStatuses ??= []).push({ a: pid(s.a), b: pid(s.b), status: s.set, eventId: this.activeEvent });
      return true;
    }
    if ('mood' in e) {
      const m = e.mood as { npc: string; mood: string; days?: number };
      this.setMood(m.npc, m.mood, m.days ?? 1);
      return true;
    }
    if ('decide' in e) {
      const d = e.decide as {
        npc: string;
        about: string;
        kind: string;
        flag: string;
        bonus?: number;
      };
      const yes = this.decide(d.npc, pid(d.about), d.kind, d.bonus ?? 0);
      this.state.decisions[d.flag] = yes;
      this.deps.setFlag(d.flag, yes);
      return true;
    }
    if ('chapter' in e) {
      this.markChapter(e.chapter as string);
      return true;
    }
    if ('secret' in e) {
      this.revealSecret(e.secret as string);
      return true;
    }
    if ('eloquenceXp' in e) {
      const x = e.eloquenceXp as { key: string; amount: number };
      this.eloquenceXp(x.key, x.amount);
      return true;
    }
    if ('log' in e) {
      const l = e.log as { npc: string[]; text: string; importance?: number };
      this.addLog(l.npc, l.text, l.importance ?? 1);
      return true;
    }
    // ---- Этап 06.1: показ реплик, слухи, знания ----
    const npcVar = (ctx.vars.npc ?? {}) as {
      id?: string;
      reaction?: { id?: string };
      line?: { id?: string };
    };
    if ('reactionShown' in e) {
      if (npcVar.reaction?.id) this.markReaction(npcVar.reaction.id);
      return true;
    }
    if ('lineShown' in e) {
      if (npcVar.id && npcVar.line?.id) this.markLine(npcVar.id, npcVar.line.id);
      return true;
    }
    if ('gossipHeard' in e) {
      const g = npcVar.id ? this.gossipFor(npcVar.id) : undefined;
      if (g) this.hearGossip(g);
      return true;
    }
    if ('supersede' in e) {
      const x = e.supersede as { owner: string; event: string; by: string };
      this.deps.memory.supersede(x.owner, x.event, x.by);
      return true;
    }
    if ('tell' in e) {
      // Явная передача знания сценарием (письмо, разговор в сцене).
      const x = e.tell as {
        from: string;
        to: string;
        event?: string;
        type?: string;
        source?: 'told' | 'public';
      };
      const list = this.deps.memory.of(x.from).filter((m) => (x.event ? m.eventId === x.event : m.type === x.type) && m.eventId);
      for (const m of list) this.deps.memory.relay(m, x.to, this.today, x.source ?? 'told');
      return true;
    }
    if ('witness' in e || 'publicEvent' in e) {
      // Свидетели — жители, которые по расписанию сейчас рядом с героем; публичное событие —
      // явно названная аудитория (участники, хранитель записей).
      const w = (e.witness ?? e.publicEvent) as KnowledgeEventSpec;
      const eventId = w.event.replace('{day}', String(this.today));
      let who: string[];
      if ('witness' in e) {
        const at = this.deps.playerAt?.();
        who = this.residents
          .map((r) => r.id)
          .filter((id) => {
            const p = this.deps.present?.(id);
            return !!at && !!p && !p.hidden && p.map === at.map && Math.hypot(p.x - at.x, p.y - at.y) <= (w.radius ?? 200);
          });
      } else who = w.to ?? [];
      for (const owner of who) {
        if (w.exclude?.includes(owner)) continue;
        this.deps.memory.record({
          owner,
          type: w.type,
          summary: interpolate(w.summary, ctx.vars),
          subjects: w.subjects ?? [PLAYER_ID],
          importance: w.importance ?? 0.5,
          valence: w.valence ?? 0,
          tags: w.tags ?? [],
          day: this.today,
          eventId,
          sourceKind: 'witness' in e ? 'witness' : 'public',
          scope: w.scope ?? 'shareable',
        });
      }
      return true;
    }
    return false;
  }

  // ---------- Сохранение ----------

  serialize(): SocialState {
    return structuredClone(this.state);
  }

  deserialize(s: Partial<SocialState>): void {
    this.state = { ...emptyState(), ...structuredClone(s) };
  }

  /**
   * Миграция старых сохранений (этап 06.1): воспоминаниям сюжетных поступков, записанным
   * до появления происхождения знаний, выдаётся устойчивый id события и право пересказа —
   * как у новых записей. Новых знаний никому не добавляет. Повторный вызов ничего не меняет.
   */
  migrateKnowledge(): number {
    const table: {
      owner?: string;
      type: string;
      tag?: string;
      event: string;
      scope: 'shareable' | 'private';
      addTag?: (e: { summary: string }) => string | undefined;
    }[] = [
      {
        owner: 'npc.thomas',
        type: 'player_helped',
        event: 'quest.thomas_shelf',
        scope: 'shareable',
        addTag: () => 'shelf',
      },
      {
        owner: 'npc.thomas',
        type: 'player_help',
        event: 'festival.spring_harvest.soup',
        scope: 'shareable',
        addTag: () => 'soup',
      },
      {
        type: 'player_sided',
        event: 'fs.ch2.side',
        scope: 'shareable',
        addTag: (e) => (/Поезжайте|уехать/.test(e.summary) ? 'side_selin' : 'side_faris'),
      },
      { type: 'player_neutral', event: 'fs.ch2.side', scope: 'private' },
      {
        type: 'player_compromise',
        event: 'fs.ch2.compromise',
        scope: 'shareable',
        addTag: () => 'compromise',
      },
      {
        owner: 'npc.selin',
        type: 'player_bought_painting',
        event: 'festival.spring_harvest.painting',
        scope: 'shareable',
      },
    ];
    let n = 0;
    for (const r of this.residents)
      for (const e of this.deps.memory.of(r.id)) {
        if (e.eventId) continue;
        const rule = table.find((t) => t.type === e.type && (!t.owner || t.owner === r.id));
        if (!rule || this.deps.memory.byEvent(r.id, rule.event)) continue;
        e.eventId = rule.event;
        e.scope = rule.scope;
        const tag = rule.addTag?.(e);
        if (tag && !e.tags.includes(tag)) e.tags.push(tag);
        n++;
      }
    return n;
  }

  reset(): void {
    this.state = emptyState();
  }
}

function hhmm(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

/** Совместимость характеров 0..1 (чем ближе черты, тем легче общаться). */
export function compatibility(a: PersonalityData, b: PersonalityData): number {
  const keys = ['openness', 'conscientiousness', 'extraversion', 'agreeableness'] as const;
  const diff = keys.reduce((s, k) => s + Math.abs(a[k] - b[k]), 0) / keys.length;
  const calm = 1 - (a.neuroticism + b.neuroticism) / 4;
  return Math.max(0, Math.min(1, (1 - diff) * 0.7 + calm * 0.3));
}
