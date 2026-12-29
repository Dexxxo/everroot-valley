/**
 * Просьбы жителей на доске объявлений (0.7.12), как «Help Wanted» в Stardew Valley.
 *
 * Каждое утро на доске появляется одна просьба от знакомого жителя: принести N штук
 * предмета (урожай, ресурсы, находки) за деньги и дружбу. Взять можно одну просьбу за раз,
 * на неё даётся несколько дней. Отдают просьбу самому жителю — в разговоре.
 * Просьба — обычное задание в дневнике (`quest.request.<id>`), поэтому видна в строке «Сейчас».
 * Повторяется: после сдачи или срока задание «забывается» и может прийти снова.
 */
import type { QuestDataDefinition } from './QuestSystem';

export interface RequestTemplate {
  id: string;
  giver: string;
  item: string;
  qty: number;
  gold: number;
  /** Очки симпатии жителя за сдачу. */
  friendship: number;
  /** Короткое название: «Репа для супа». */
  title: string;
  /** Текст объявления голосом жителя. */
  post: string;
  /** Что житель говорит, когда получает. */
  thanks: string;
  seasons?: string[];
  minDay?: number;
  /** Флаг, без которого просьба не приходит (кроме знакомства с жителем). */
  needFlag?: string;
}

export interface RequestsData {
  version: number;
  board: { entity: string; firstDay: number; days: number };
  templates: RequestTemplate[];
}

export interface RequestState {
  /** Что висит на доске сегодня. */
  offer: { day: number; id: string } | null;
  /** Взятая просьба. */
  active: { id: string; day: number } | null;
  /** История: id → день последней сдачи. */
  done: Record<string, number>;
  /** Сколько всего сдано (для достижений и тестов). */
  total: number;
}

export interface RequestDeps {
  today: () => number;
  season: () => string;
  flag: (k: string) => unknown;
  setFlag: (k: string, v: unknown) => void;
  seed: () => number;
  itemCount: (id: string) => number;
  takeItem: (id: string, qty: number) => boolean;
  itemName: (id: string) => string;
  npcName: (id: string) => string;
  /** Убрать задание из выполненных, чтобы просьба могла прийти снова. */
  forgetQuest: (id: string) => void;
  startQuest: (id: string) => void;
  dropQuest: (id: string) => void;
  befriend: (npc: string, points: number) => void;
  notify: (text: string) => void;
}

export const requestQuestId = (id: string): string => `quest.request.${id}`;
const deliveredFlag = (id: string): string => `request.${id}.delivered`;

/** Задания для дневника из шаблонов просьб (добавляются к quests.json при загрузке). */
export function requestQuests(data: RequestsData, itemName: (id: string) => string, npcName: (id: string) => string): QuestDataDefinition[] {
  return data.templates.map((t) => ({
    id: requestQuestId(t.id),
    title: `Просьба: ${t.title}`,
    giver: t.giver,
    description: t.post,
    objectives: [
      {
        id: 'item',
        text: `Собрать: ${itemName(t.item)} × ${t.qty}`,
        check: { any: [{ item: { id: t.item, qty: t.qty } }, { flag: deliveredFlag(t.id) }] },
      },
      { id: 'deliver', text: `Отдать: ${npcName(t.giver)}`, condition: { flag: deliveredFlag(t.id) } },
    ],
    rewards: { gold: t.gold },
  }));
}

function roll(seed: number, day: number): number {
  let h = (seed ^ Math.imul(day + 104729, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2654435761) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export class RequestSystem {
  state: RequestState = { offer: null, active: null, done: {}, total: 0 };
  private readonly byId = new Map<string, RequestTemplate>();

  constructor(
    readonly data: RequestsData,
    private readonly deps: RequestDeps,
  ) {
    for (const t of data.templates) this.byId.set(t.id, t);
  }

  template(id: string): RequestTemplate | undefined {
    return this.byId.get(id);
  }

  /** Подходит ли просьба сегодня: житель знаком, сезон, день, флаг; не та, что была недавно. */
  eligible(t: RequestTemplate): boolean {
    const d = this.deps;
    const day = d.today();
    if (!d.flag(`${t.giver}.met`)) return false;
    if (t.seasons && !t.seasons.includes(d.season())) return false;
    if (t.minDay && day < t.minDay) return false;
    if (t.needFlag && !d.flag(t.needFlag)) return false;
    const last = this.state.done[t.id];
    if (last !== undefined && day - last < 7) return false;
    return true;
  }

  /** Просьба на доске сегодня (выбирается один раз за день, детерминированно). */
  offerToday(): RequestTemplate | null {
    const day = this.deps.today();
    if (day < this.data.board.firstDay) return null;
    if (this.state.offer?.day === day) return this.byId.get(this.state.offer.id) ?? null;
    const pool = this.data.templates.filter((t) => this.eligible(t) && t.id !== this.state.active?.id);
    if (!pool.length) {
      this.state.offer = null;
      return null;
    }
    const t = pool[Math.floor(roll(this.deps.seed(), day) * pool.length)];
    this.state.offer = { day, id: t.id };
    return t;
  }

  /** Взять просьбу с доски. */
  accept(): { ok: boolean; reason?: 'busy' | 'none' } {
    if (this.state.active) return { ok: false, reason: 'busy' };
    const t = this.offerToday();
    if (!t) return { ok: false, reason: 'none' };
    const qid = requestQuestId(t.id);
    this.deps.setFlag(deliveredFlag(t.id), false);
    this.deps.forgetQuest(qid);
    this.deps.startQuest(qid);
    this.state.active = { id: t.id, day: this.deps.today() };
    this.state.offer = { day: this.deps.today(), id: '' };
    return { ok: true };
  }

  active(): RequestTemplate | null {
    return this.state.active ? (this.byId.get(this.state.active.id) ?? null) : null;
  }

  daysLeft(): number {
    if (!this.state.active) return 0;
    return this.state.active.day + this.data.board.days - this.deps.today();
  }

  /** Есть ли что отдать этому жителю прямо сейчас. */
  readyFor(npc: string): RequestTemplate | null {
    const t = this.active();
    if (!t || t.giver !== npc) return null;
    return this.deps.itemCount(t.item) >= t.qty ? t : null;
  }

  /** Отдать: забрать предметы, засчитать задание (награда деньгами — через задание), дружба. */
  deliver(npc: string): RequestTemplate | null {
    const t = this.readyFor(npc);
    if (!t) return null;
    if (!this.deps.takeItem(t.item, t.qty)) return null;
    this.deps.setFlag(deliveredFlag(t.id), true);
    this.deps.befriend(t.giver, t.friendship);
    this.state.done[t.id] = this.deps.today();
    this.state.total++;
    this.state.active = null;
    return t;
  }

  /** Утро: истёк ли срок вчерашней просьбы. */
  morning(): void {
    const t = this.active();
    if (!t) return;
    if (this.daysLeft() < 0) {
      this.deps.dropQuest(requestQuestId(t.id));
      this.deps.notify(`Просьба «${t.title}» снята с доски: ${this.deps.npcName(t.giver)} уже не ждёт.`);
      this.state.active = null;
    }
  }

  serialize(): RequestState {
    return JSON.parse(JSON.stringify(this.state));
  }

  deserialize(s: Partial<RequestState> | undefined): void {
    this.state = { offer: s?.offer ?? null, active: s?.active ?? null, done: { ...(s?.done ?? {}) }, total: s?.total ?? 0 };
  }

  reset(): void {
    this.state = { offer: null, active: null, done: {}, total: 0 };
  }
}
