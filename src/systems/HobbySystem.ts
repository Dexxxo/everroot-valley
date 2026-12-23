/**
 * Увлечения (07.0 G): жители делятся своим делом через диалоги, а не через вторую систему
 * отношений.
 *
 * Состояние хранится в WorldState: флаг `hobby.<id>` = UNKNOWN | DISCOVERED | INVITED | TRIED |
 * AVAILABLE. Переходы делаются только по таблице: эффектом диалога `{ hobby: { id, to } }` или
 * действием игрока (сбор урожая и т. п. — `trial` в данных). Отказ от приглашения возвращает в
 * DISCOVERED. Если механика увлечения ещё не готова (`mechanicReady: false`), приглашение не
 * предлагается и остаётся только рассказ.
 *
 * Условие для сценариев: `{ hobby: { id, is: 'INVITED' } }` или `{ hobby: { id, atLeast: 'TRIED' } }`.
 */
import type { ScriptExtension } from './CutsceneSystem';

export const HOBBY_STATES = ['UNKNOWN', 'DISCOVERED', 'INVITED', 'TRIED', 'AVAILABLE'] as const;
export type HobbyState = (typeof HOBBY_STATES)[number];

export interface HobbyDefinition {
  id: string;
  name: string;
  /** Наставник (житель). */
  mentor: string;
  /** Ценность из social.json, которой соответствует увлечение. */
  interest?: string;
  /** Короткое описание для дневника — по мере раскрытия. */
  journal: Partial<Record<HobbyState, string>>;
  /** Механика в игре уже есть — можно приглашать. */
  mechanicReady: boolean;
  /** Что игрок делает сам, чтобы INVITED → TRIED. */
  trial?: { harvest?: { crop?: string } };
}

const NEXT: Record<HobbyState, HobbyState[]> = {
  UNKNOWN: ['DISCOVERED'],
  DISCOVERED: ['INVITED'],
  INVITED: ['TRIED', 'DISCOVERED'],
  TRIED: ['AVAILABLE'],
  AVAILABLE: [],
};

export interface HobbyDeps {
  flag(key: string): unknown;
  setFlag(key: string, value: string): void;
  notify?(text: string): void;
}

export class HobbySystem implements ScriptExtension {
  private readonly defs = new Map<string, HobbyDefinition>();

  constructor(
    list: HobbyDefinition[],
    private readonly deps: HobbyDeps,
  ) {
    for (const d of list) this.defs.set(d.id, d);
  }

  get all(): HobbyDefinition[] {
    return [...this.defs.values()];
  }

  definition(id: string): HobbyDefinition | undefined {
    return this.defs.get(id);
  }

  state(id: string): HobbyState {
    const v = this.deps.flag(`hobby.${id}`);
    return HOBBY_STATES.includes(v as HobbyState) ? (v as HobbyState) : 'UNKNOWN';
  }

  /** Раскрытые увлечения для дневника. */
  known(): { def: HobbyDefinition; state: HobbyState; text: string }[] {
    return this.all
      .map((def) => ({ def, state: this.state(def.id) }))
      .filter((x) => x.state !== 'UNKNOWN')
      .map((x) => ({ ...x, text: x.def.journal[x.state] ?? '' }));
  }

  /** Переход по таблице. Возвращает true, если состояние изменилось. */
  advance(id: string, to: HobbyState): boolean {
    const def = this.defs.get(id);
    if (!def) return false;
    const from = this.state(id);
    if (!NEXT[from].includes(to)) return false;
    if (to === 'INVITED' && !def.mechanicReady) return false;
    this.deps.setFlag(`hobby.${id}`, to);
    if (to === 'AVAILABLE') this.deps.notify?.(`Новое увлечение: ${def.name}`);
    return true;
  }

  /** Игрок собрал урожай: приглашённые «попробовать вырастить» засчитываются. */
  onHarvest(cropId: string): string[] {
    const done: string[] = [];
    for (const d of this.defs.values()) {
      const h = d.trial?.harvest;
      if (!h || this.state(d.id) !== 'INVITED') continue;
      if (h.crop && h.crop !== cropId) continue;
      if (this.advance(d.id, 'TRIED')) done.push(d.id);
    }
    return done;
  }

  // ---------- Расширение сценариев ----------

  condition(c: Record<string, unknown>): boolean | undefined {
    if (!('hobby' in c)) return undefined;
    const q = c.hobby as { id: string; is?: HobbyState; atLeast?: HobbyState; ready?: boolean };
    const s = this.state(q.id);
    if (q.ready !== undefined && !!this.defs.get(q.id)?.mechanicReady !== q.ready) return false;
    if (q.is !== undefined && s !== q.is) return false;
    if (q.atLeast !== undefined && HOBBY_STATES.indexOf(s) < HOBBY_STATES.indexOf(q.atLeast)) return false;
    return true;
  }

  effect(e: Record<string, unknown>): boolean {
    if (!('hobby' in e)) return false;
    const q = e.hobby as { id: string; to: HobbyState };
    this.advance(q.id, q.to);
    return true;
  }
}
