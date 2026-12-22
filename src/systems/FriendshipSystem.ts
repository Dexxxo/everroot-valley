/**
 * Этап 06.2: индивидуальное развитие отношений героя с жителями.
 *
 * Не второй счётчик отношений: шкалы и статусы остаются в RelationshipSystem, знания —
 * в MemorySystem, решения жителя — в SocialSystem.decide. Здесь:
 *  - адаптер значимых поступков (deed): базовая дельта × коэффициент характера жителя,
 *    один раз на (житель, событие) и только если житель о поступке знает (провенанс 06.1);
 *  - отметки значимых дней и категорий для готовности к дружбе (подарки, ежедневный
 *    разговор и примирение их не дают);
 *  - готовность к дружбе — допустимость одного добровольного предложения, не смена статуса;
 *  - конфликты с конкретной причиной, извинение (не решает конфликт само) и восстановление;
 *  - мягкое затухание умеренной обиды героя у жителя.
 */
import type { ScriptContext, ScriptExtension } from './CutsceneSystem';
import type { MemorySystem } from './MemorySystem';
import type { RelationshipStat } from '../data/types';
import { PLAYER_ID, type RelationshipSystem } from './RelationshipSystem';

export type DeedCategory = 'help' | 'reliability' | 'community' | 'creative' | 'consideration' | 'repair';
export type FriendGoal = 'friend' | 'close_friend';

export interface SignificantEventDef {
  id: string;
  category: DeedCategory;
  baseDelta: Partial<Record<RelationshipStat, number>>;
  /** Даёт отметку значимого дня и категории (для готовности к дружбе). */
  milestone: boolean;
  /** Открывает конфликт: умеренный или серьёзный. */
  conflict?: 'moderate' | 'serious';
  description?: string;
}

export interface FriendGate {
  minTrust: number;
  minRespect: number;
  minAffection: number;
  maxResentment: number;
  minDaysSinceMet: number;
  minMeaningfulDays: number;
  minDistinctPositiveCategories: number;
}

export interface FriendshipProfile {
  multipliers: Partial<Record<DeedCategory, number>>;
  friend: FriendGate;
  close: FriendGate;
  /** Что житель ценит — общая подсказка для дневника. */
  values: string;
  cues: { disagreement: string; repairCompleted: string; needsTime: string; apologyAccepted: string };
}

export interface FriendshipConfig {
  events: SignificantEventDef[];
  /** Повторное предложение дружбы после отказа — не раньше чем через столько дней. */
  offerRetryDays: number;
  repair: {
    minDaysAfterConflict: number;
    minDaysBetweenRequests: number;
    acceptedApologyDelta: Partial<Record<RelationshipStat, number>>;
    acceptedDecision: string;
    decay: { afterQuietDays: number; everyDays: number; amount: number };
  };
  profiles: Record<string, FriendshipProfile>;
  /**
   * Старые сохранения: значимые поступки, совершённые до 06.2, узнаются по памяти жителя
   * и засчитываются только отметкой (шкалы тогда уже изменили авторские эффекты).
   */
  legacy?: { owner: string; type: string; tag?: string; deed: string; event: string }[];
}

export type ConflictStage = 'open' | 'acknowledged' | 'resolving' | 'resolved';

export interface ConflictCase {
  id: string;
  npc: string;
  /** Вид поступка (promise_broken, disrespectful_choice, false_accusation_confirmed). */
  type: string;
  /** Событие, о котором житель знает (eventId памяти). */
  knownEventId: string;
  openedDay: number;
  participants: string[];
  severity: 'moderate' | 'serious';
  stage: ConflictStage;
  summary?: string;
  agreedRepairQuestId?: string;
  lastRequestDay?: number;
  /** Итог последней просьбы — тот же день после перезагрузки не перерешается. */
  lastRequestAccepted?: boolean;
  apologyAccepted?: boolean;
  resolvedDay?: number;
}

export interface FriendshipState {
  /** День знакомства жителя с героем (не сбрасывается разговорами). */
  metDay: Record<string, number>;
  /** События, уже учтённые у жителя (дельты или отметка): npc → eventId[]. */
  seen: Record<string, string[]>;
  /** Отметки «день|категория» значимых поступков: npc → ключи. */
  credits: Record<string, string[]>;
  /** Поступки, о которых житель ещё не знает: учтутся, когда узнает. */
  pending: { npc: string; type: string; event: string; legacy?: boolean; conflictId?: string }[];
  /** Предложения дружбы: `${npc}|${goal}` → день и итог. */
  offers: Record<string, { day: number; accepted: boolean }>;
  conflicts: ConflictCase[];
  /** Затухание обиды: последнее значение, день последнего роста, день последнего снижения. */
  calm: Record<string, { value: number; since: number; lastDecay: number; lastTick: number }>;
}

export interface FriendshipDeps {
  relationships: RelationshipSystem;
  memory: MemorySystem;
  today: () => number;
  /** Решение жителя (SocialSystem.decide). */
  decide: (npc: string, kind: string) => boolean;
  /** Жители и флаг знакомства. */
  residents: () => { id: string; metFlag?: string }[];
  flag: (key: string) => unknown;
  setFlag: (key: string, value: unknown) => void;
}

export type DeedResult = 'applied' | 'credited' | 'repeat' | 'pending' | 'unknown' | 'no-conflict';

const emptyState = (): FriendshipState => ({ metDay: {}, seen: {}, credits: {}, pending: [], offers: {}, conflicts: [], calm: {} });

/** Округление к ближайшему целому, симметрично относительно нуля. */
export const roundSym = (x: number): number => Math.sign(x) * Math.floor(Math.abs(x) + 0.5);

const STATS: RelationshipStat[] = ['trust', 'respect', 'affection', 'resentment'];

export class FriendshipSystem implements ScriptExtension {
  state: FriendshipState = emptyState();
  private readonly events = new Map<string, SignificantEventDef>();

  constructor(
    readonly config: FriendshipConfig,
    private readonly deps: FriendshipDeps,
  ) {
    for (const e of config.events) this.events.set(e.id, e);
  }

  private get today(): number {
    return this.deps.today();
  }

  profile(npc: string): FriendshipProfile | undefined {
    return this.config.profiles[npc];
  }

  /** Изменение шкал жителя к герою с коэффициентом его характера (новый путь значимых событий). */
  deltaFor(npc: string, type: string): Partial<Record<RelationshipStat, number>> {
    const def = this.events.get(type);
    if (!def) return {};
    const k = this.profile(npc)?.multipliers[def.category] ?? 1;
    const out: Partial<Record<RelationshipStat, number>> = {};
    for (const s of STATS) {
      const v = roundSym((def.baseDelta[s] ?? 0) * k);
      if (v) out[s] = v;
    }
    return out;
  }

  // ---------- Значимые поступки ----------

  /**
   * Поступок героя, о котором знает житель. legacy — авторская сцена уже изменила шкалы
   * своими эффектами: засчитывается только отметка (без повторной дельты).
   * Житель не знает о событии — поступок ждёт, пока житель узнает (06.1: участник,
   * свидетель, публичное событие или пересказ). Повтор eventId ничего не даёт.
   */
  deed(npc: string, type: string, event: string, opts: { legacy?: boolean; conflictId?: string } = {}): DeedResult {
    const def = this.events.get(type);
    if (!def) return 'unknown';
    if ((this.state.seen[npc] ?? []).includes(event)) return 'repeat';
    const known = this.deps.memory.byEvent(npc, event);
    if (!known || known.supersededBy) {
      if (!this.state.pending.some((p) => p.npc === npc && p.event === event)) this.state.pending.push({ npc, type, event, ...opts });
      return 'pending';
    }
    let conflict: ConflictCase | undefined;
    if (type === 'repair_completed') {
      conflict = opts.conflictId ? this.state.conflicts.find((c) => c.id === opts.conflictId) : this.openConflicts(npc)[0];
      if (!conflict || conflict.stage === 'resolved' || conflict.npc !== npc) return 'no-conflict';
    }
    (this.state.seen[npc] ??= []).push(event);
    this.state.pending = this.state.pending.filter((p) => !(p.npc === npc && p.event === event));
    if (!opts.legacy) for (const [s, v] of Object.entries(this.deltaFor(npc, type))) this.deps.relationships.adjust(npc, PLAYER_ID, s as RelationshipStat, v!, this.today);
    if (def.milestone) {
      const day = known.learnedDay ?? known.day;
      const key = `${day}|${def.category}`;
      const list = (this.state.credits[npc] ??= []);
      if (!list.includes(key)) list.push(key);
    }
    if (def.conflict) this.openConflict(npc, type, event, def.conflict, known.summary);
    if (conflict) {
      conflict.stage = 'resolved';
      conflict.resolvedDay = this.today;
    }
    return opts.legacy ? 'credited' : 'applied';
  }

  /** Учесть ожидающие поступки у жителей, которые о них уже узнали. */
  settlePending(): number {
    let n = 0;
    for (const p of [...this.state.pending]) {
      if (!this.deps.memory.knows(p.npc, p.event)) continue;
      const r = this.deed(p.npc, p.type, p.event, { legacy: p.legacy, conflictId: p.conflictId });
      if (r === 'applied' || r === 'credited') n++;
      else this.state.pending = this.state.pending.filter((x) => x !== p);
    }
    return n;
  }

  /** Отметки значимых поступков: разные дни и разные категории. */
  milestones(npc: string): { days: number; categories: number } {
    const keys = (this.state.credits[npc] ?? []).map((k) => k.split('|'));
    return { days: new Set(keys.map((k) => k[0])).size, categories: new Set(keys.map((k) => k[1])).size };
  }

  // ---------- Знакомство и готовность ----------

  /** Отметить день знакомства у жителей, с которыми герой уже знаком (не перезаписывает). */
  ensureMet(): void {
    for (const r of this.deps.residents()) {
      if (this.state.metDay[r.id] !== undefined) continue;
      const flag = r.metFlag ?? `${r.id}.met`;
      if (!this.deps.flag(flag) && !this.deps.flag(`${r.id}.met`)) continue;
      // Старое сохранение: самое раннее воспоминание жителя о герое, иначе — сегодня.
      const first = this.deps.memory
        .of(r.id)
        .filter((e) => e.subjects.includes(PLAYER_ID))
        .reduce<number | undefined>((d, e) => (d === undefined || e.day < d ? e.day : d), undefined);
      this.state.metDay[r.id] = first ?? this.today;
    }
  }

  private stageOk(npc: string, goal: FriendGoal): boolean {
    const rel = this.deps.relationships;
    const friend = rel.has(npc, PLAYER_ID, 'friend');
    const close = rel.has(npc, PLAYER_ID, 'close_friend');
    if (goal === 'friend') return !friend && !close && ['stranger', 'acquaintance'].includes(rel.stage(npc, PLAYER_ID));
    return friend && !close;
  }

  /**
   * Можно ли сейчас предложить дружбу. Ничего не меняет. missing — для тестов и отладки,
   * в интерфейс не выводится (никаких скрытых шкал готовности для героя).
   */
  readiness(npc: string, goal: FriendGoal): { ready: boolean; missing: string[] } {
    this.ensureMet();
    const p = this.profile(npc);
    if (!p) return { ready: false, missing: ['profile'] };
    const g = goal === 'friend' ? p.friend : p.close;
    const st = this.deps.relationships.peek(npc, PLAYER_ID)?.stats ?? { trust: 0, respect: 0, affection: 0, resentment: 0 };
    const missing: string[] = [];
    if (!this.stageOk(npc, goal)) missing.push('status');
    if (this.openConflicts(npc).some((c) => c.severity === 'serious')) missing.push('serious_conflict');
    if (st.trust < g.minTrust) missing.push('trust');
    if (st.respect < g.minRespect) missing.push('respect');
    if (st.affection < g.minAffection) missing.push('affection');
    if (st.resentment > g.maxResentment) missing.push('resentment');
    const met = this.state.metDay[npc];
    if (met === undefined || this.today - met < g.minDaysSinceMet) missing.push('days_since_met');
    const m = this.milestones(npc);
    if (m.days < g.minMeaningfulDays) missing.push('meaningful_days');
    if (m.categories < g.minDistinctPositiveCategories) missing.push('categories');
    const last = this.state.offers[`${npc}|${goal}`];
    if (last && !last.accepted && last.day !== this.today && this.today - last.day < this.config.offerRetryDays) missing.push('cooldown');
    return { ready: missing.length === 0, missing };
  }

  /**
   * Герой предлагает дружбу; житель решает сам (характер, настроение, память, устойчивый
   * разброс). Итог дня сохраняется — перезагрузка его не перерешает. Отказ — без санкций,
   * повтор не раньше чем через offerRetryDays.
   */
  offer(npc: string, goal: FriendGoal): boolean {
    const key = `${npc}|${goal}`;
    const prev = this.state.offers[key];
    if (prev && prev.day === this.today) return prev.accepted;
    if (!this.readiness(npc, goal).ready) return false;
    const accepted = this.deps.decide(npc, goal === 'friend' ? 'befriend' : 'close_friendship');
    this.state.offers[key] = { day: this.today, accepted };
    return accepted;
  }

  // ---------- Конфликты ----------

  openConflicts(npc: string): ConflictCase[] {
    return this.state.conflicts.filter((c) => c.npc === npc && c.stage !== 'resolved');
  }

  private openConflict(npc: string, type: string, event: string, severity: 'moderate' | 'serious', summary?: string): ConflictCase {
    const id = `conflict:${npc}:${event}`;
    const old = this.state.conflicts.find((c) => c.id === id);
    if (old) return old;
    const c: ConflictCase = { id, npc, type, knownEventId: event, openedDay: this.today, participants: [npc, PLAYER_ID], severity, stage: 'open', summary };
    this.state.conflicts.push(c);
    return c;
  }

  /** Можно ли сейчас поднять разговор о конфликте (не раньше 2 дней, повтор — через 7). */
  canRequest(npc: string): ConflictCase | undefined {
    const r = this.config.repair;
    const open = this.openConflicts(npc);
    // Пауза между просьбами — у жителя в целом, а не у каждого дела: без череды извинений.
    const last = Math.max(-Infinity, ...open.map((c) => c.lastRequestDay ?? -Infinity));
    const today = open.find((c) => c.lastRequestDay === this.today && !c.apologyAccepted);
    if (today) return today;
    if (last !== -Infinity && this.today - last < r.minDaysBetweenRequests) return undefined;
    return open.find((c) => !c.apologyAccepted && this.today - c.openedDay >= r.minDaysAfterConflict);
  }

  /**
   * Извинение за конкретный конфликт. Житель может не принять (без новых штрафов).
   * Принятое — однократно +1 доверия и −2 обиды; конфликт остаётся до исправления.
   */
  apologize(npc: string): { accepted: boolean; conflict?: ConflictCase } {
    const c = this.canRequest(npc);
    if (!c) return { accepted: false };
    if (c.lastRequestDay === this.today && c.lastRequestAccepted !== undefined) return { accepted: c.lastRequestAccepted, conflict: c };
    const accepted = this.deps.decide(npc, this.config.repair.acceptedDecision);
    c.lastRequestDay = this.today;
    c.lastRequestAccepted = accepted;
    if (accepted) {
      c.apologyAccepted = true;
      c.stage = c.agreedRepairQuestId ? 'resolving' : 'acknowledged';
      for (const [s, v] of Object.entries(this.config.repair.acceptedApologyDelta)) if (v) this.deps.relationships.adjust(npc, PLAYER_ID, s as RelationshipStat, v, this.today);
    }
    return { accepted, conflict: c };
  }

  /** Авторская сцена закрыла конкретный конфликт (без дельт). */
  resolve(id: string): boolean {
    const c = this.state.conflicts.find((x) => x.id === id);
    if (!c || c.stage === 'resolved') return false;
    c.stage = 'resolved';
    c.resolvedDay = this.today;
    return true;
  }

  // ---------- День ----------

  /**
   * Конец дня: отметки знакомства, ожидающие поступки и мягкое затухание обиды к герою
   * (−1 после трёх спокойных дней, затем раз в три дня; не при нерешённом серьёзном
   * конфликте; доверия и уважения не добавляет). Повторный вызов в тот же день — ничего.
   */
  dailyTick(): void {
    this.ensureMet();
    this.settlePending();
    const d = this.config.repair.decay;
    const t = this.today;
    for (const r of this.deps.residents()) {
      const rel = this.deps.relationships.peek(r.id, PLAYER_ID);
      if (!rel) continue;
      const v = rel.stats.resentment;
      const c = (this.state.calm[r.id] ??= { value: v, since: t, lastDecay: t, lastTick: 0 });
      if (c.lastTick === t) continue;
      c.lastTick = t;
      if (v > c.value) c.since = t;
      c.value = v;
      if (v <= 0 || this.openConflicts(r.id).some((x) => x.severity === 'serious')) continue;
      if (t - c.since >= d.afterQuietDays && t - c.lastDecay >= d.everyDays) {
        this.deps.relationships.adjust(r.id, PLAYER_ID, 'resentment', -d.amount, t);
        c.lastDecay = t;
        c.value = this.deps.relationships.peek(r.id, PLAYER_ID)!.stats.resentment;
      }
    }
  }

  // ---------- Сценарии ----------

  condition(c: Record<string, unknown>, _ctx: ScriptContext): boolean | undefined {
    if ('friendReady' in c) {
      const x = c.friendReady as { npc: string; goal: FriendGoal };
      return this.readiness(x.npc, x.goal).ready;
    }
    if ('conflictOpen' in c) {
      const x = c.conflictOpen as { npc: string; canRequest?: boolean; apologized?: boolean };
      if (x.canRequest) return !!this.canRequest(x.npc);
      const list = this.openConflicts(x.npc);
      return x.apologized === undefined ? list.length > 0 : list.some((k) => !!k.apologyAccepted === x.apologized);
    }
    return undefined;
  }

  effect(e: Record<string, unknown>, ctx: ScriptContext): boolean {
    if ('deed' in e) {
      const x = e.deed as { npc: string | string[]; type: string; event: string; legacy?: boolean; conflict?: string };
      const event = x.event.replace('{day}', String(this.today));
      for (const npc of [x.npc].flat()) this.deed(npc, x.type, event, { legacy: x.legacy, conflictId: x.conflict });
      return true;
    }
    if ('friendOffer' in e) {
      const x = e.friendOffer as { npc: string; goal: FriendGoal; flag: string };
      this.deps.setFlag(x.flag, this.offer(x.npc, x.goal));
      return true;
    }
    if ('apologize' in e) {
      const x = e.apologize as { npc: string; flag: string };
      this.deps.setFlag(x.flag, this.apologize(x.npc).accepted);
      return true;
    }
    if ('conflictResolve' in e) {
      this.resolve(String((e.conflictResolve as { id: string }).id));
      return true;
    }
    void ctx;
    return false;
  }

  serialize(): FriendshipState {
    return structuredClone(this.state);
  }

  deserialize(s: Partial<FriendshipState>): void {
    this.state = { ...emptyState(), ...structuredClone(s) };
    this.ensureMet();
  }

  reset(): void {
    this.state = emptyState();
    // Старое сохранение без поля friendship: знакомства и прежние поступки — из памяти и флагов.
    this.ensureMet();
    this.migrateLegacy();
  }

  /** Засчитать отметки за поступки из старого сохранения (без дельт). Повтор ничего не меняет. */
  migrateLegacy(): number {
    let n = 0;
    for (const rule of this.config.legacy ?? []) {
      const def = this.events.get(rule.deed);
      if (!def || (this.state.seen[rule.owner] ?? []).includes(rule.event)) continue;
      const m = this.deps.memory.of(rule.owner).find((e) => e.type === rule.type && (!rule.tag || e.tags.includes(rule.tag)) && (!e.eventId || e.eventId === rule.event));
      if (!m) continue;
      if (!m.eventId && !this.deps.memory.byEvent(rule.owner, rule.event)) m.eventId = rule.event;
      (this.state.seen[rule.owner] ??= []).push(rule.event);
      if (def.milestone) {
        const key = `${m.learnedDay ?? m.day}|${def.category}`;
        const list = (this.state.credits[rule.owner] ??= []);
        if (!list.includes(key)) list.push(key);
      }
      n++;
    }
    return n;
  }
}
