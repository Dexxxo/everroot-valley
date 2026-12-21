/**
 * Память персонажей. Каждое воспоминание принадлежит владельцу (NPC), касается одного
 * или нескольких участников и имеет важность (0..1) и эмоциональную окраску (−1..1).
 * Значимость со временем затухает; важные события (свадьба, ссора) помнятся дольше.
 * На этом слое будут строиться реакции NPC, сплетни и динамические конфликты.
 */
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
}

export class MemorySystem {
  private entries: MemoryEntry[] = [];
  private nextId = 1;
  /** Скорость затухания значимости за игровой день для воспоминания с важностью 0. */
  baseDecayPerDay = 0.04;
  /** Максимум воспоминаний на владельца; самые незначимые вытесняются. */
  capacityPerOwner = 200;

  remember(p: RememberParams): MemoryEntry {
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
    };
    this.entries.push(entry);
    this.enforceCapacity(p.owner, p.day);
    return entry;
  }

  /** Значимость воспоминания на заданный день (важность с затуханием). */
  salience(entry: MemoryEntry, today: number): number {
    const age = Math.max(0, today - entry.day);
    const decay = this.baseDecayPerDay * (1 - entry.importance);
    return entry.importance * Math.exp(-decay * age) + (entry.importance >= 0.9 ? 0.1 : 0);
  }

  recall(
    owner: string,
    today: number,
    filter: { subject?: string; type?: string; tag?: string; limit?: number } = {},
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
    return { entries: this.entries.map((e) => ({ ...e, subjects: [...e.subjects], tags: [...e.tags] })), nextId: this.nextId };
  }

  deserialize(state: MemoryState): void {
    this.entries = (state.entries ?? []).map((e) => ({ ...e }));
    this.nextId = state.nextId ?? this.entries.length + 1;
  }

  private enforceCapacity(owner: string, today: number): void {
    const own = this.entries.filter((e) => e.owner === owner);
    if (own.length <= this.capacityPerOwner) return;
    own.sort((a, b) => this.salience(a, today) - this.salience(b, today));
    const drop = new Set(own.slice(0, own.length - this.capacityPerOwner).map((e) => e.id));
    this.entries = this.entries.filter((e) => !drop.has(e.id));
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
