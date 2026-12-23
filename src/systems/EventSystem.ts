/**
 * Календарь городских событий (этап 05): праздники, ярмарки, выставки, дни рождения,
 * письма-приглашения и уникальные встречи. Всё описывается в public/data/events.json —
 * новый праздник = запись в данных, движок не меняется.
 *
 * Как событие проходит:
 *  1. За `invitation.daysBefore` дней система проверяет `availableWhen` (порог развития,
 *     например «собран первый урожай»). Если условие выполнено, событие назначено на этот
 *     год и ставится флаг `<id>.invited` (id уже начинается с festival.) — его ждёт письмо в mail.json.
 *     Не назначено — в этом году не проходит (в календаре — «Пока не для вас»).
 *  2. В день события: декор появляется на карте (`decorations`), жители живут по
 *     праздничному расписанию (`npcs`), сцены (`scenes`) запускаются по окну времени.
 *  3. Конкурс (`contest`): один экспонат на событие, оценка по цене и качеству,
 *     соперники с детерминированными очками, места и награды из данных.
 *  4. Конец дня: последствия `onEnd` (флаги, ассортимент, будущие ветки); награда, если
 *     игрок пропустил церемонию, выдаётся один раз и здесь.
 * Все отметки (назначено, сцены, экспонат, награды, итоги) лежат в сохранении — после
 * загрузки ничего не повторяется.
 */
import { DAYS_PER_SEASON, SEASONS } from '../core/CalendarSystem';
import type { NpcNode as NpcNodeDef, NpcScheduleEntry, NpcScheduler } from './NpcScheduler';
import { applyEffects, evaluateCondition, type ScriptContext, type ScriptExtension } from './CutsceneSystem';
import { hashRoll } from './FarmingSystem';

export type EventKind = 'festival' | 'fair' | 'exhibition';

export interface FestivalScene {
  id: string;
  /** Окно времени, когда сцена может начаться на карте map. */
  from: string;
  to: string;
  map: string;
  script: string;
  when?: unknown;
}

export interface ContestRival {
  name: string;
  /** Очки соперника: [мин, макс], конкретное значение детерминировано (seed мира, год). */
  score: [number, number];
}

export interface ContestData {
  name: string;
  /** Судья — показывается в дневнике и в сценах. */
  judge: string;
  /** Персонаж судьи (cast) для реплик у стола. */
  judgeCast?: string;
  /** Сценарий у стола конкурса, когда экспонат не предлагается (правила, «уже приняли», закрыто). */
  script: string;
  /** Окно приёма экспонатов. */
  opens: string;
  closes: string;
  /** Категории предметов, которые принимаются. */
  categories: string[];
  /** Очки = basePrice × множитель качества (по номеру качества) + бонус за предмет. */
  qualityMultiplier: number[];
  itemBonus?: Record<string, number>;
  rivals: ContestRival[];
  /** Награды по месту ("1", "2", "3") и за участие ("participation"); эффекты сценариев. */
  rewards: Record<string, unknown[]>;
}

/**
 * Праздничный декор (07.0 C3). Поверх сезонного кадра: коллизии и двери зданий не меняются.
 * - x/y — отдельный объект на зарезервированном месте; anchor + offset — привязка к зданию
 *   (id объекта карты), сдвигается вместе с ним.
 * - phase: 'day' (по умолчанию) — только в день события; 'prep' — с начала подготовки
 *   (prepDays) до конца дня события.
 * Объекты не сохраняются: id стабилен (`fest:<id>:<i>`), поэтому дублей быть не может.
 */
export interface FestivalDecoration {
  entity: string;
  x?: number;
  y?: number;
  anchor?: string;
  offset?: [number, number];
  phase?: 'day' | 'prep';
}

export interface FestivalData {
  id: string;
  name: string;
  kind: EventKind;
  description: string;
  date: { season: string; day: number };
  hours: { start: string; end: string };
  map: string;
  /** Порог развития для назначения на год (язык условий сценариев). */
  availableWhen?: unknown;
  invitation?: { daysBefore: number; letter?: string };
  decorations?: FestivalDecoration[];
  /** Дней подготовки до праздника: столько дней заранее видны украшения с phase 'prep'. */
  prepDays?: number;
  /** Временные распорядки жителей: дополнительные узлы, связи и расписание на день события. */
  npcs?: Record<string, { when?: unknown; nodes?: Record<string, NpcNodeDef>; links?: [string, string, 'walk' | 'door'][]; schedule: NpcScheduleEntry[] }>;
  scenes?: FestivalScene[];
  contest?: ContestData;
  /** Последствия по окончании дня события (один раз за год). */
  onEnd?: unknown[];
}

export interface EncounterData {
  id: string;
  title: string;
  map: string;
  from: string;
  to: string;
  availableWhen: unknown;
  script: string;
  /**
   * 0.7.1: жители, без которых встреча не начинается. Житель должен реально стоять на этой
   * карте в одном из узлов (без телепорта), а при `near` — не дальше этого числа пикселей от
   * героя, чтобы тот видел сцену.
   */
  present?: { npc: string; nodes?: string[]; near?: number }[];
  /** В эту погоду встреча ждёт другого дня. */
  noWeather?: string[];
  /** Авторская сюжетная сцена: не больше одной такой (вместе с главами арок) за игровой день. */
  story?: boolean;
}

/** Проверка присутствия жителя для встречи (даёт сцена: расписание, карта, позиция героя). */
export type PresenceCheck = (req: { npc: string; nodes?: string[]; near?: number }) => boolean;

export interface EventsConfig {
  version: number;
  festivals: FestivalData[];
  encounters: EncounterData[];
}

export interface ContestEntry {
  item: string;
  quality: number;
  score: number;
  rank: number;
  rivals: { name: string; score: number }[];
}

export interface EventsState {
  scheduled: string[];
  done: string[];
  scenes: string[];
  contest: Record<string, ContestEntry>;
  rewarded: string[];
  encounters: string[];
  lastTick: number;
  /** День последней авторской сцены (глава арки или story-встреча): одна за день. */
  storyDay?: number;
}

export interface EventDeps {
  scheduler: NpcScheduler;
  calendar: () => { totalDays: number; season: string; day: number; year: number };
  minute: () => number;
  seed: () => number;
  flag: (k: string) => unknown;
  setFlag: (k: string, v: unknown) => void;
  item: (id: string) => { name: string; basePrice: number; category: string } | undefined;
  giveItem: (id: string, qty: number, quality: number) => boolean;
  addGold: (n: number) => void;
  setMood: (npc: string, mood: string, days: number) => void;
  birthdays: () => { npc: string; name: string; season: string; day: number; known: boolean }[];
  scriptContext: () => ScriptContext;
}

/** День в календаре: что показать в дневнике. */
export interface CalendarEntry {
  day: number;
  kind: EventKind | 'birthday';
  id: string;
  name: string;
  /** Назначено (приглашение получено), прошло, неизвестно. */
  status: 'scheduled' | 'done' | 'locked' | 'birthday';
}

const hhmm = (s: string): number => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};
const empty = (): EventsState => ({ scheduled: [], done: [], scenes: [], contest: {}, rewarded: [], encounters: [], lastTick: 0 });

export class EventSystem implements ScriptExtension {
  state: EventsState = empty();
  private readonly byId = new Map<string, FestivalData>();

  constructor(
    readonly config: EventsConfig,
    private readonly deps: EventDeps,
  ) {
    for (const f of config.festivals) this.byId.set(f.id, f);
    this.mergeNpcNodes();
  }

  /** Праздничные узлы и связи добавляются к описаниям жителей (один раз). */
  private mergeNpcNodes(): void {
    for (const f of this.config.festivals)
      for (const [npc, block] of Object.entries(f.npcs ?? {})) {
        const def = this.deps.scheduler.definition(npc);
        if (!def) continue;
        for (const [k, n] of Object.entries(block.nodes ?? {})) if (!def.nodes[k]) def.nodes[k] = n;
        for (const l of block.links ?? []) if (!def.links.some(([a, b]) => (a === l[0] && b === l[1]) || (a === l[1] && b === l[0]))) def.links.push(l);
      }
  }

  get(id: string): FestivalData | undefined {
    return this.byId.get(id);
  }

  private key(id: string, year = this.deps.calendar().year): string {
    return `${id}@${year}`;
  }

  /** Номер дня (totalDays) события в году year. */
  dayOf(f: FestivalData, year: number): number {
    return (year - 1) * DAYS_PER_SEASON * SEASONS.length + SEASONS.indexOf(f.date.season as never) * DAYS_PER_SEASON + f.date.day;
  }

  isScheduled(id: string): boolean {
    return this.state.scheduled.includes(this.key(id));
  }

  /** Событие сегодня (назначено и сегодня его день). */
  isToday(id: string): boolean {
    const f = this.byId.get(id);
    const c = this.deps.calendar();
    return !!f && f.date.season === c.season && f.date.day === c.day && this.isScheduled(id);
  }

  /** Событие идёт прямо сейчас. */
  isOpen(id: string, minute = this.deps.minute()): boolean {
    const f = this.byId.get(id);
    return !!f && this.isToday(id) && minute >= hhmm(f.hours.start) && minute < hhmm(f.hours.end);
  }

  /** Праздник сегодня (первый подходящий). */
  today(): FestivalData | undefined {
    return this.config.festivals.find((f) => this.isToday(f.id));
  }

  // ---------- День ----------

  /**
   * Новый день (вызывается после смены календаря в endDay): назначить события, итоги
   * вчерашнего праздника, дни рождения. Повторный вызов в тот же день ничего не делает.
   */
  async dailyTick(): Promise<string[]> {
    const c = this.deps.calendar();
    if (this.state.lastTick >= c.totalDays) return [];
    const yesterday = this.state.lastTick || c.totalDays - 1;
    this.state.lastTick = c.totalDays;
    const notes: string[] = [];
    for (const f of this.config.festivals) {
      // Итоги: событие было назначено и его день уже прошёл.
      for (const year of [c.year - 1, c.year]) {
        const key = this.key(f.id, year);
        const day = this.dayOf(f, year);
        if (this.state.scheduled.includes(key) && !this.state.done.includes(key) && day <= c.totalDays - 1 && day >= yesterday - 1) notes.push(...(await this.finish(f, year)));
      }
      this.trySchedule(f, c.totalDays, c.year);
    }
    for (const b of this.deps.birthdays()) if (b.season === c.season && b.day === c.day) this.deps.setMood(b.npc, 'joyful', 1);
    return notes;
  }

  /** Назначить событие этого года, если подошёл срок приглашения и выполнен порог. */
  private trySchedule(f: FestivalData, today: number, year: number): void {
    const key = this.key(f.id, year);
    if (this.state.scheduled.includes(key)) return;
    const day = this.dayOf(f, year);
    const before = f.invitation?.daysBefore ?? 0;
    if (today < day - before || today > day) return;
    // В сам день событие можно назначить, только если приглашений не бывает.
    if (today === day && before > 0) return;
    if (f.availableWhen !== undefined && !evaluateCondition(f.availableWhen as never, this.deps.scriptContext())) return;
    this.state.scheduled.push(key);
    this.deps.setFlag(`${f.id}.invited`, true);
  }

  /** Конец дня события: награда за конкурс (если не вручена на церемонии) и последствия. */
  private async finish(f: FestivalData, year: number): Promise<string[]> {
    const key = this.key(f.id, year);
    this.state.done.push(key);
    const notes: string[] = [];
    if (this.state.contest[key] && !this.state.rewarded.includes(key)) {
      await this.grantRewards(f.id, year);
      notes.push(`${f.contest?.judge ?? 'Судья'} передал вашу награду за «${f.contest?.name}».`);
    }
    const n = Number(this.deps.flag(`${f.id}.count`) ?? 0) + 1;
    this.deps.setFlag(`${f.id}.count`, n);
    this.deps.setFlag(`${f.id}.done`, true);
    if (f.onEnd?.length) await applyEffects(f.onEnd as never, this.deps.scriptContext());
    return notes;
  }

  // ---------- Карта и жители ----------

  /** Декор праздника для карты (весь день события). */
  decorationsFor(mapId: string, anchors?: (id: string) => { x: number; y: number } | undefined): { id: string; entity: string; x: number; y: number }[] {
    const c = this.deps.calendar();
    const out: { id: string; entity: string; x: number; y: number }[] = [];
    for (const f of this.config.festivals) {
      if (f.map !== mapId || !this.isScheduled(f.id)) continue;
      const left = this.dayOf(f, c.year) - c.totalDays;
      const today = left === 0;
      const prep = left > 0 && left <= (f.prepDays ?? 0);
      if (!today && !prep) continue;
      (f.decorations ?? []).forEach((d, i) => {
        const phase = d.phase ?? 'day';
        if (phase === 'day' && !today) return;
        let x = d.x, y = d.y;
        if (d.anchor) {
          const a = anchors?.(d.anchor);
          if (!a) return;
          x = a.x + (d.offset?.[0] ?? 0);
          y = a.y + (d.offset?.[1] ?? 0);
        }
        if (x === undefined || y === undefined) return;
        out.push({ id: `fest:${f.id}:${i}`, entity: d.entity, x, y });
      });
    }
    return out;
  }

  /** Идёт подготовка к празднику (украшения уже висят, сам день ещё не наступил). */
  preparing(mapId: string): FestivalData | undefined {
    const c = this.deps.calendar();
    return this.config.festivals.find((f) => {
      if (f.map !== mapId || !this.isScheduled(f.id)) return false;
      const left = this.dayOf(f, c.year) - c.totalDays;
      return left > 0 && left <= (f.prepDays ?? 0);
    });
  }

  /** Праздничный распорядок жителя на сегодня (или undefined — обычный). */
  scheduleFor(npc: string): NpcScheduleEntry[] | undefined {
    const f = this.today();
    const block = f?.npcs?.[npc];
    if (!block) return undefined;
    if (block.when !== undefined && !evaluateCondition(block.when as never, this.deps.scriptContext())) return undefined;
    return block.schedule;
  }

  /** Сцена праздника или уникальная встреча, которая ждёт игрока здесь и сейчас. */
  /** Сегодня авторская сцена уже была. */
  storySeenToday(): boolean {
    return this.state.storyDay === this.deps.calendar().totalDays;
  }

  /** Отметить, что сегодня уже была авторская сцена (глава арки или story-встреча). */
  markStoryDay(): void {
    this.state.storyDay = this.deps.calendar().totalDays;
  }

  pendingScene(mapId: string, minute: number, present?: PresenceCheck, weather?: string): { id: string; title: string; script: string; story?: boolean } | undefined {
    const f = this.today();
    if (f)
      for (const s of f.scenes ?? []) {
        const key = `${this.key(f.id)}:${s.id}`;
        if (this.state.scenes.includes(key) || s.map !== mapId) continue;
        if (minute < hhmm(s.from) || minute >= hhmm(s.to)) continue;
        if (s.when !== undefined && !evaluateCondition(s.when as never, this.deps.scriptContext())) continue;
        return { id: key, title: f.name, script: s.script };
      }
    for (const e of this.config.encounters) {
      if (this.state.encounters.includes(e.id) || e.map !== mapId) continue;
      if (minute < hhmm(e.from) || minute >= hhmm(e.to)) continue;
      if (e.story && this.storySeenToday()) continue;
      if (e.noWeather && weather && e.noWeather.includes(weather)) continue;
      if (!evaluateCondition(e.availableWhen as never, this.deps.scriptContext())) continue;
      if (e.present?.length && !(present && e.present.every((p) => present(p)))) continue;
      return { id: `enc:${e.id}`, title: e.title, script: e.script, story: e.story };
    }
    return undefined;
  }

  /** Отметить сцену показанной ДО запуска (повторно не начнётся даже после загрузки). */
  markScene(id: string): void {
    if (id.startsWith('enc:')) {
      const e = id.slice(4);
      if (!this.state.encounters.includes(e)) this.state.encounters.push(e);
    } else if (!this.state.scenes.includes(id)) this.state.scenes.push(id);
  }

  // ---------- Конкурс ----------

  contestOpen(id: string, minute = this.deps.minute()): boolean {
    const f = this.byId.get(id);
    return !!f?.contest && this.isToday(id) && minute >= hhmm(f.contest.opens) && minute < hhmm(f.contest.closes);
  }

  contestEntry(id: string, year?: number): ContestEntry | undefined {
    return this.state.contest[this.key(id, year)];
  }

  /** Подходит ли предмет для конкурса и сколько очков он даст. */
  scoreFor(id: string, itemId: string, quality: number): number | null {
    const c = this.byId.get(id)?.contest;
    const item = this.deps.item(itemId);
    if (!c || !item || !c.categories.includes(item.category)) return null;
    const mult = c.qualityMultiplier[Math.max(0, Math.min(quality, c.qualityMultiplier.length - 1))];
    return Math.round(item.basePrice * mult + (c.itemBonus?.[itemId] ?? 0));
  }

  rivalScores(id: string, year = this.deps.calendar().year): { name: string; score: number }[] {
    const c = this.byId.get(id)?.contest;
    if (!c) return [];
    return c.rivals.map((r) => ({ name: r.name, score: Math.round(r.score[0] + (r.score[1] - r.score[0]) * hashRoll(this.deps.seed(), `${id}|${year}|${r.name}`)) }));
  }

  /**
   * Выставить экспонат: один раз за событие, только в окне приёма. Место считается сразу
   * (очки соперников детерминированы), награда — на церемонии или в конце дня.
   * Предмет из сумки забирает вызывающий (сцена), если вернулся результат.
   */
  submit(id: string, itemId: string, quality: number): ContestEntry | { error: string } {
    const key = this.key(id);
    if (!this.contestOpen(id)) return { error: 'closed' };
    if (this.state.contest[key]) return { error: 'already' };
    const score = this.scoreFor(id, itemId, quality);
    if (score === null) return { error: 'unsuitable' };
    const rivals = this.rivalScores(id);
    const rank = 1 + rivals.filter((r) => r.score >= score).length;
    const entry: ContestEntry = { item: itemId, quality, score, rank, rivals };
    this.state.contest[key] = entry;
    this.deps.setFlag(`${id}.entered`, true);
    return entry;
  }

  /** Выдать награду за место (один раз за событие года). */
  async grantRewards(id: string, year = this.deps.calendar().year): Promise<boolean> {
    const key = this.key(id, year);
    const entry = this.state.contest[key];
    const c = this.byId.get(id)?.contest;
    if (!entry || !c || this.state.rewarded.includes(key)) return false;
    this.state.rewarded.push(key);
    const effects = [...(c.rewards[String(entry.rank)] ?? []), ...(c.rewards.participation ?? [])];
    this.deps.setFlag(`${id}.rank`, entry.rank);
    if (entry.rank <= 3) this.deps.setFlag(`${id}.top3`, true);
    if (entry.rank === 1) this.deps.setFlag(`${id}.winner`, true);
    await applyEffects(effects as never, this.deps.scriptContext());
    return true;
  }

  /** Переменные для сценариев: {festival.winner}, {festival.rank}, {festival.item}. */
  vars(playerName: string): Record<string, unknown> {
    const f = this.today();
    if (!f) return { today: null };
    const out: Record<string, unknown> = { today: f.id, name: f.name };
    if (f.contest) {
      const e = this.contestEntry(f.id);
      const rivals = e?.rivals ?? this.rivalScores(f.id);
      const top = [...rivals].sort((a, b) => b.score - a.score)[0];
      out.entered = !!e;
      out.rank = e?.rank ?? 0;
      out.item = e ? (this.deps.item(e.item)?.name ?? e.item) : '';
      out.winner = e?.rank === 1 ? playerName : (top?.name ?? '');
      out.runnerUp = e && e.rank === 1 ? (top?.name ?? '') : '';
    }
    return out;
  }

  // ---------- Календарь для дневника ----------

  /** Записи календаря на сезон: праздники, выставки, дни рождения знакомых жителей. */
  calendarFor(season: string, year = this.deps.calendar().year): CalendarEntry[] {
    const out: CalendarEntry[] = [];
    for (const f of this.config.festivals) {
      if (f.date.season !== season) continue;
      const key = this.key(f.id, year);
      // Будущие события, о которых игрок не знает, не раскрываются.
      const known = this.state.scheduled.includes(key) || !!this.deps.flag(`${f.id}.done`) || !!this.deps.flag(`${f.id}.invited`);
      if (!known) continue;
      out.push({ day: f.date.day, kind: f.kind, id: f.id, name: f.name, status: this.state.done.includes(key) ? 'done' : this.state.scheduled.includes(key) ? 'scheduled' : 'locked' });
    }
    for (const b of this.deps.birthdays()) if (b.known && b.season === season) out.push({ day: b.day, kind: 'birthday', id: b.npc, name: `День рождения: ${b.name}`, status: 'birthday' });
    return out.sort((a, b) => a.day - b.day);
  }

  // ---------- Расширение сценариев ----------

  condition(c: Record<string, unknown>): boolean | undefined {
    if ('festival' in c) {
      const v = c.festival as string | { id: string; open?: boolean };
      return typeof v === 'string' ? this.isToday(v) : v.open ? this.isOpen(v.id) : this.isToday(v.id);
    }
    if ('contest' in c) {
      const q = c.contest as { festival: string; entered?: boolean; rank?: number; rankLte?: number; open?: boolean; rewarded?: boolean };
      const e = this.contestEntry(q.festival);
      if (q.open !== undefined && this.contestOpen(q.festival) !== q.open) return false;
      if (q.entered !== undefined && !!e !== q.entered) return false;
      if (q.rewarded !== undefined && this.state.rewarded.includes(this.key(q.festival)) !== q.rewarded) return false;
      if (q.rank !== undefined && e?.rank !== q.rank) return false;
      if (q.rankLte !== undefined && !(e && e.rank <= q.rankLte)) return false;
      return true;
    }
    return undefined;
  }

  effect(e: Record<string, unknown>): boolean | Promise<boolean> {
    if ('festivalAwards' in e) return this.grantRewards(String(e.festivalAwards)).then(() => true);
    if ('gold' in e) {
      this.deps.addGold(Number(e.gold));
      return true;
    }
    if ('giveItem' in e) {
      const g = e.giveItem as { item: string; qty?: number; quality?: number };
      this.deps.giveItem(g.item, g.qty ?? 1, g.quality ?? 0);
      return true;
    }
    return false;
  }

  // ---------- Сохранение ----------

  serialize(): EventsState {
    return JSON.parse(JSON.stringify(this.state));
  }

  deserialize(s: Partial<EventsState> | undefined): void {
    this.state = { ...empty(), ...(s ?? {}) };
  }

  reset(): void {
    this.state = empty();
  }
}

/** Несколько расширений сценариев: первое, что знает условие или эффект, его и выполняет. */
export function composeExtensions(...list: ScriptExtension[]): ScriptExtension {
  return {
    condition(c, ctx) {
      for (const x of list) {
        const r = x.condition(c, ctx);
        if (r !== undefined) return r;
      }
      return undefined;
    },
    async effect(e, ctx) {
      for (const x of list) if (await x.effect(e, ctx)) return true;
      return false;
    },
    moodEmotion(character) {
      for (const x of list) if (x.moodEmotion) return x.moodEmotion(character);
      return 'neutral';
    },
  };
}
