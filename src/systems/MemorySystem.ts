/**
 * Память персонажей. Каждое воспоминание принадлежит владельцу (NPC), касается одного
 * или нескольких участников и имеет важность (0..1) и эмоциональную окраску (−1..1).
 * Значимость со временем затухает; важные события (свадьба, ссора) помнятся дольше.
 * На этом слое будут строиться реакции NPC, сплетни и динамические конфликты.
 *
 * Этап 06.1: память — это знание конкретного жителя о факте, а не сам факт.
 *  - eventId — устойчивый id события: у владельца одна запись на событие (повторная
 *    обработка, повторный рассказ и перезагрузка ничего не добавляют);
 *  - sourceKind — откуда он знает: participant (участвовал), witness (видел),
 *    told (рассказали — sourceNpc), public (публичный источник), legacy (старое сохранение);
 *  - scope — private (не пересказывается), shareable (можно рассказать при встрече),
 *    public (общедоступно); certainty — known / reported / unverified;
 *  - supersededBy — событие, после которого факт устарел (план отменён и т. п.).
 * Эмоция (valence) принадлежит владельцу: при пересказе не копируется.
 */
export type MemorySource =
  "participant" | "witness" | "told" | "public" | "legacy";
export type MemoryScope = "private" | "shareable" | "public";
export type MemoryCertainty = "known" | "reported" | "unverified";

export interface MemoryEntry {
  id: string;
  owner: string;
  type: string;
  summary: string;
  subjects: string[];
  importance: number;
  valence: number;
  day: number;
  tags: string[];
  eventId?: string;
  sourceKind?: MemorySource;
  sourceNpc?: string;
  parentMemoryId?: string;
  /** День, когда владелец узнал (day — день самого события). */
  learnedDay?: number;
  scope?: MemoryScope;
  certainty?: MemoryCertainty;
  supersededBy?: string;
}

export interface MemoryState {
  entries: MemoryEntry[];
  nextId: number;
}

export interface RememberParams {
  owner: string;
  type: string;
  summary: string;
  subjects?: string[];
  importance?: number;
  valence?: number;
  tags?: string[];
  day: number;
  eventId?: string;
  sourceKind?: MemorySource;
  sourceNpc?: string;
  parentMemoryId?: string;
  learnedDay?: number;
  scope?: MemoryScope;
  certainty?: MemoryCertainty;
}

export class MemorySystem {
  private entries: MemoryEntry[] = [];
  private nextId = 1;
  /** Скорость затухания значимости за игровой день для воспоминания с важностью 0. */
  baseDecayPerDay = 0.04;
  /** Максимум воспоминаний на владельца; самые незначимые вытесняются. */
  capacityPerOwner = 200;

  remember(p: RememberParams): MemoryEntry {
    return this.record(p).entry;
  }

  /**
   * Записать знание. С eventId — не больше одной записи на (владелец, событие):
   * повтор возвращает существующую запись и created=false (эффекты не повторять).
   * Повторное сообщение может только уточнить: certainty → known, важность — не ниже.
   */
  record(p: RememberParams): { entry: MemoryEntry; created: boolean } {
    if (p.eventId) {
      const old = this.byEvent(p.owner, p.eventId);
      if (old) {
        if (p.certainty === "known" && old.certainty !== "known")
          old.certainty = "known";
        if ((p.importance ?? 0) > old.importance)
          old.importance = clamp(p.importance!, 0, 1);
        return { entry: old, created: false };
      }
    }
    const entry: MemoryEntry = {
      id: `memory.${this.nextId++}`,
      owner: p.owner,
      type: p.type,
      summary: p.summary,
      subjects: p.subjects ?? [],
      importance: clamp(p.importance ?? 0.5, 0, 1),
      valence: clamp(p.valence ?? 0, -1, 1),
      day: p.day,
      tags: p.tags ?? [],
      sourceKind: p.sourceKind ?? "participant",
      scope: p.scope ?? "private",
      certainty: p.certainty ?? "known",
      learnedDay: p.learnedDay ?? p.day,
    };
    if (p.eventId) entry.eventId = p.eventId;
    if (p.sourceNpc) entry.sourceNpc = p.sourceNpc;
    if (p.parentMemoryId) entry.parentMemoryId = p.parentMemoryId;
    this.entries.push(entry);
    this.enforceCapacity(p.owner, p.learnedDay ?? p.day);
    return { entry, created: true };
  }

  /** Запись владельца об этом событии. */
  byEvent(owner: string, eventId: string): MemoryEntry | undefined {
    return this.entries.find((e) => e.owner === owner && e.eventId === eventId);
  }

  knows(owner: string, eventId: string): boolean {
    return !!this.byEvent(owner, eventId);
  }

  /** Все записи владельца (для пересказа и отладки). */
  of(owner: string): MemoryEntry[] {
    return this.entries.filter((e) => e.owner === owner);
  }

  /**
   * Пересказ: владелец узнаёт чужое знание. Только shareable/public; эмоция рассказчика не
   * копируется (valence 0), важность чуть ниже, certainty — reported. Без eventId у
   * источника пересказ невозможен (нечем защититься от повторов).
   */
  relay(
    from: MemoryEntry,
    to: string,
    day: number,
    sourceKind: MemorySource = "told",
  ): { entry: MemoryEntry; created: boolean } | null {
    if (
      !from.eventId ||
      (from.scope ?? "private") === "private" ||
      from.owner === to
    )
      return null;
    return this.record({
      owner: to,
      type: from.type,
      summary: from.summary,
      subjects: [...from.subjects],
      importance: Math.max(0.05, from.importance * 0.8),
      valence: 0,
      tags: [...from.tags],
      day: from.day,
      learnedDay: day,
      eventId: from.eventId,
      sourceKind,
      sourceNpc: sourceKind === "told" ? from.owner : undefined,
      parentMemoryId: from.id,
      scope: from.scope,
      certainty: sourceKind === "told" ? "reported" : "known",
    });
  }

  /** Факт устарел (план отменён): запись остаётся в истории, но реакции её не используют. */
  supersede(owner: string, eventId: string, by: string): boolean {
    const e = this.byEvent(owner, eventId);
    if (!e) return false;
    e.supersededBy = by;
    return true;
  }

  /** Значимость воспоминания на заданный день (важность с затуханием). */
  salience(entry: MemoryEntry, today: number): number {
    const age = Math.max(0, today - entry.day);
    const decay = this.baseDecayPerDay * (1 - entry.importance);
    return clamp(
      entry.importance * Math.exp(-decay * age) +
        (entry.importance >= 0.9 ? 0.1 : 0),
      0,
      1,
    );
  }

  recall(
    owner: string,
    today: number,
    filter: {
      subject?: string;
      type?: string;
      tag?: string;
      limit?: number;
    } = {},
  ): MemoryEntry[] {
    return this.entries
      .filter(
        (e) =>
          e.owner === owner &&
          (!filter.subject || e.subjects.includes(filter.subject)) &&
          (!filter.type || e.type === filter.type) &&
          (!filter.tag || e.tags.includes(filter.tag)),
      )
      .sort((a, b) => this.salience(b, today) - this.salience(a, today))
      .slice(0, filter.limit ?? Infinity);
  }

  /** Общее отношение владельца к субъекту по памяти: средняя окраска с весом значимости. */
  sentiment(owner: string, subject: string, today: number): number {
    const list = this.recall(owner, today, { subject });
    let sum = 0;
    let weight = 0;
    for (const e of list) {
      const w = this.salience(e, today);
      sum += e.valence * w;
      weight += w;
    }
    return weight === 0 ? 0 : sum / weight;
  }

  serialize(): MemoryState {
    return {
      entries: this.entries.map((e) => ({
        ...e,
        subjects: [...e.subjects],
        tags: [...e.tags],
      })),
      nextId: this.nextId,
    };
  }

  deserialize(state: MemoryState): void {
    // Старые записи (до 06.1) — legacy: источник неизвестен, наружу не пересказываются.
    this.entries = (state.entries ?? []).map((e) => ({
      sourceKind: "legacy" as const,
      scope: "private" as const,
      certainty: "known" as const,
      ...e,
    }));
    this.nextId = state.nextId ?? this.entries.length + 1;
  }

  private enforceCapacity(owner: string, today: number): void {
    const own = this.entries.filter((e) => e.owner === owner);
    if (own.length <= this.capacityPerOwner) return;
    own.sort((a, b) => this.salience(a, today) - this.salience(b, today));
    const drop = new Set(
      own.slice(0, own.length - this.capacityPerOwner).map((e) => e.id),
    );
    this.entries = this.entries.filter((e) => !drop.has(e.id));
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
