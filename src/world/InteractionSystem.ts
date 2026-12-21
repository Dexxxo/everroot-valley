import type { Entity } from '../core/EntityManager';
import type { FacingDirection } from '../data/types';
import { directionVector } from './CharacterMotor';

/**
 * Поиск объекта для взаимодействия перед персонажем.
 * Точка проверки — немного впереди ног по направлению взгляда; объект подходит,
 * если его точка взаимодействия ближе дальности (interaction.range).
 */
export interface InteractionCandidate {
  entity: Entity;
  distance: number;
  point: { x: number; y: number };
}

export function interactionPoint(e: Entity): { x: number; y: number } {
  const off = e.def.interaction?.offset ?? [0, 0];
  return { x: e.x + off[0], y: e.y + off[1] };
}

export function findInteractable(
  entities: Iterable<Entity>,
  feet: { x: number; y: number },
  facing: FacingDirection,
  reach: number,
): InteractionCandidate | null {
  const dir = directionVector(facing);
  const probe = { x: feet.x + dir.x * reach * 0.6, y: feet.y - 3 + dir.y * reach * 0.6 };
  let best: InteractionCandidate | null = null;
  for (const e of entities) {
    const def = e.def.interaction;
    if (!def) continue;
    const p = interactionPoint(e);
    const range = def.range ?? 18;
    const d = Math.hypot(p.x - probe.x, p.y - probe.y);
    if (d > range) continue;
    // Объект за спиной не выбираем.
    const toObj = { x: p.x - feet.x, y: p.y - feet.y };
    if (toObj.x * dir.x + toObj.y * dir.y < -6) continue;
    if (!best || d < best.distance) best = { entity: e, distance: d, point: p };
  }
  return best;
}
