/**
 * Состояние мира: флаги сюжета, переменные, изменения объектов на картах и открытая галерея.
 * Всё, что должно пережить сохранение и не относится к конкретной системе, хранится здесь.
 * Ключи флагов — постоянные идентификаторы вида `intro.completed`, `farm.mailbox.checked`.
 */
export type FlagValue = boolean | number | string | null;

export interface EntityOverride {
  removed?: boolean;
  /** Произвольные данные экземпляра (рост растения, содержимое ящика и т. п.). */
  data?: Record<string, unknown>;
}

export interface WorldStateData {
  flags: Record<string, FlagValue>;
  entities: Record<string, EntityOverride>;
  seenScripts: string[];
  gallery: string[];
}

export class WorldState {
  private flags = new Map<string, FlagValue>();
  private entities = new Map<string, EntityOverride>();
  private seenScripts = new Set<string>();
  private gallery = new Set<string>();

  constructor(
    private readonly onFlagChanged?: (key: string, value: FlagValue) => void,
  ) {}

  getFlag<T extends FlagValue = FlagValue>(key: string): T | undefined {
    return this.flags.get(key) as T | undefined;
  }

  hasFlag(key: string): boolean {
    return this.flags.has(key);
  }

  setFlag(key: string, value: FlagValue): void {
    if (this.flags.get(key) === value) return;
    this.flags.set(key, value);
    this.onFlagChanged?.(key, value);
  }

  incrementFlag(key: string, delta = 1): number {
    const current = this.flags.get(key);
    const next = (typeof current === "number" ? current : 0) + delta;
    this.setFlag(key, next);
    return next;
  }

  getEntityOverride(id: string): EntityOverride | undefined {
    return this.entities.get(id);
  }

  updateEntity(id: string, patch: EntityOverride): void {
    const prev = this.entities.get(id) ?? {};
    this.entities.set(id, {
      ...prev,
      ...patch,
      data: { ...prev.data, ...patch.data },
    });
  }

  markScriptSeen(id: string): void {
    this.seenScripts.add(id);
  }

  hasSeenScript(id: string): boolean {
    return this.seenScripts.has(id);
  }

  unlockGallery(id: string): void {
    this.gallery.add(id);
  }

  get galleryEntries(): string[] {
    return [...this.gallery];
  }

  serialize(): WorldStateData {
    return {
      flags: Object.fromEntries(this.flags),
      entities: Object.fromEntries(this.entities),
      seenScripts: [...this.seenScripts],
      gallery: [...this.gallery],
    };
  }

  deserialize(data: WorldStateData): void {
    this.flags = new Map(Object.entries(data.flags ?? {}));
    this.entities = new Map(Object.entries(data.entities ?? {}));
    this.seenScripts = new Set(data.seenScripts ?? []);
    this.gallery = new Set(data.gallery ?? []);
  }
}
