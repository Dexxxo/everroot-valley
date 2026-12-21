/** Контент будущих этапов: фестивали, жизненные события NPC, предприятия. */
import type { Condition, Effect } from './types';

export interface FestivalDefinition {
  id: string;
  name: string;
  season: string;
  day: number;
  mapId: string;
  startTime: string;
  endTime: string;
  script: string;
}

export interface LifeEventDefinition {
  id: string;
  type: 'courtship' | 'breakup' | 'reconciliation' | 'wedding' | 'birth' | 'move' | 'career_change' | 'conflict';
  /** Условия, при которых NPC могут сами инициировать событие. */
  trigger: Condition;
  participants: { role: string; filter?: Condition }[];
  effects: Effect[];
  script?: string;
}

export interface BusinessDefinition {
  id: string;
  name: string;
  ownerNpc?: string;
  mapId: string;
  openHours: { from: string; to: string; weekdays: number[] };
  stock: { itemId: string; price: number; seasons?: string[] }[];
}
