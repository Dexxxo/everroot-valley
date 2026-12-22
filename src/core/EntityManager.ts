import type { Box, EntityDefinition } from "../data/types";

/**
 * Экземпляр объекта в мире. Определение (def) берётся из каталога сущностей,
 * экземпляр хранит только позицию, карту и постоянный уникальный id.
 * Отображение (view) и физика подключаются системами, а не хранятся в данных.
 */
export interface Entity {
  /** Постоянный уникальный идентификатор экземпляра, например farm:tree_007. */
  readonly id: string;
  readonly def: EntityDefinition;
  readonly mapId: string;
  /** Точка привязки (низ по центру) в пикселях мира. */
  x: number;
  y: number;
  /** Дополнительные данные экземпляра из карты или сохранения. */
  data: Record<string, unknown>;
}

export class EntityManager {
  private readonly entities = new Map<string, Entity>();
  private readonly definitions = new Map<string, EntityDefinition>();

  registerDefinitions(defs: EntityDefinition[]): void {
    for (const def of defs) {
      if (this.definitions.has(def.id))
        throw new Error(`Повторный id определения сущности: ${def.id}`);
      this.definitions.set(def.id, def);
    }
  }

  getDefinition(id: string): EntityDefinition {
    const def = this.definitions.get(id);
    if (!def) throw new Error(`Неизвестное определение сущности: ${id}`);
    return def;
  }

  spawn(params: {
    id: string;
    defId: string;
    mapId: string;
    x: number;
    y: number;
    data?: Record<string, unknown>;
  }): Entity {
    if (this.entities.has(params.id))
      throw new Error(`Повторный id экземпляра: ${params.id}`);
    const entity: Entity = {
      id: params.id,
      def: this.getDefinition(params.defId),
      mapId: params.mapId,
      x: params.x,
      y: params.y,
      data: params.data ?? {},
    };
    this.entities.set(entity.id, entity);
    return entity;
  }

  get(id: string): Entity | undefined {
    return this.entities.get(id);
  }

  remove(id: string): boolean {
    return this.entities.delete(id);
  }

  byMap(mapId: string): Entity[] {
    return [...this.entities.values()].filter((e) => e.mapId === mapId);
  }

  clearMap(mapId: string): void {
    for (const e of this.byMap(mapId)) this.entities.delete(e.id);
  }

  get size(): number {
    return this.entities.size;
  }
}

/** Коллайдер сущности в координатах мира. */
export function worldCollider(entity: Entity): Box | null {
  const c = entity.def.collider;
  if (!c) return null;
  return { x: entity.x + c.x, y: entity.y + c.y, w: c.w, h: c.h };
}
