import type { Direction, Emotion } from "../data/types";

/**
 * Модель NPC для будущей социальной симуляции (этапы 3–5).
 * На этапе 1 реализованы только типы и реестр — без поведения, чтобы не усложнять фундамент.
 *
 * Принцип «собственной воли»: игрок влияет на NPC через события, память и отношения,
 * но решения (пары, ссоры, примирения, браки, смена целей) NPC принимают сами,
 * оценивая свои цели, характер, потребности и отношения. Точка интеграции — NPCSystem.update().
 */

/** Характер: «Большая пятёрка» 0..1 + свободные черты (упрямый, романтик, сплетник...). */
export interface Personality {
  openness: number;
  conscientiousness: number;
  extraversion: number;
  agreeableness: number;
  neuroticism: number;
  traits: string[];
  /** Ценности: семья, свобода, деньги, традиции, искусство... — для оценки решений. */
  values: Record<string, number>;
}

export interface ScheduleEntry {
  /** Время начала ЧЧ:ММ. */
  time: string;
  mapId: string;
  /** Точка на карте (id зоны) или координаты. */
  location: string | { x: number; y: number };
  activity: string;
  facing?: Direction;
  /** Условия: день недели, сезон, погода, флаги. */
  when?: {
    weekdays?: number[];
    seasons?: string[];
    weather?: string[];
    flags?: string[];
  };
}

export interface NeedsState {
  energy: number;
  hunger: number;
  social: number;
  fun: number;
  purpose: number;
}

export interface Goal {
  id: string;
  type:
    | "career"
    | "relationship"
    | "family"
    | "wealth"
    | "craft"
    | "community"
    | "personal";
  description: string;
  priority: number;
  progress: number;
  /** Цель может меняться под действием событий. */
  status: "active" | "achieved" | "abandoned" | "dormant";
  targetId?: string;
}

export interface Preferences {
  lovedItems: string[];
  likedItems: string[];
  dislikedItems: string[];
  hatedItems: string[];
  likedTopics: string[];
  dislikedTopics: string[];
  /** Что привлекает в партнёре — для самостоятельного образования пар. */
  attraction?: { traits: string[]; minAffection: number };
}

export interface FamilyLink {
  npcId: string;
  role:
    | "parent"
    | "child"
    | "sibling"
    | "spouse"
    | "grandparent"
    | "grandchild"
    | "cousin"
    | "other";
}

export interface NpcDefinition {
  id: string;
  name: string;
  /** Только взрослые NPC участвуют в романтических механиках. */
  ageGroup: "adult" | "elder" | "teen" | "child";
  biography: string;
  profession: string;
  personality: Personality;
  preferences: Preferences;
  goals: Goal[];
  family: FamilyLink[];
  schedule: ScheduleEntry[];
  /** Ассеты: спрайт (humanoid_16x32), портреты по нарядам и эмоциям. */
  sprite: string;
  portraits: Record<string, Partial<Record<Emotion, string>>>;
  defaultOutfit: string;
  /** Может ли NPC вступать в отношения (с игроком и с другими NPC). */
  romanceable: boolean;
}

export interface NpcRuntimeState {
  id: string;
  mapId: string;
  x: number;
  y: number;
  facing: Direction;
  emotion: Emotion;
  /** Эмоциональное состояние −1..1 по осям; вычисляется из событий и памяти. */
  mood: { valence: number; arousal: number };
  needs: NeedsState;
  goals: Goal[];
  currentActivity?: string;
  /** Активные конфликты (id других персонажей и причина). */
  conflicts: {
    with: string;
    reason: string;
    since: number;
    severity: number;
  }[];
}

export class NPCSystem {
  private readonly definitions = new Map<string, NpcDefinition>();
  private readonly states = new Map<string, NpcRuntimeState>();

  register(def: NpcDefinition): void {
    if (this.definitions.has(def.id))
      throw new Error(`Повторный id NPC: ${def.id}`);
    this.definitions.set(def.id, def);
  }

  definition(id: string): NpcDefinition | undefined {
    return this.definitions.get(id);
  }

  state(id: string): NpcRuntimeState | undefined {
    return this.states.get(id);
  }

  setState(state: NpcRuntimeState): void {
    this.states.set(state.id, state);
  }

  /**
   * Точка интеграции социальной симуляции. На следующих этапах здесь будут:
   * расписания → перемещения, потребности → выбор действий, отношения NPC↔NPC → события
   * (знакомство, ссора, свидание, брак), память → реакции на поступки игрока.
   */
  update(_dtGameMinutes: number): void {
    // Этап 1: NPC ещё не населяют карту.
  }
}
