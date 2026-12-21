/** Земледелие: модель культур и состояния почвы (этап 2). */

export interface CropDefinition {
  id: string;
  seedItem: string;
  harvestItem: string;
  seasons: string[];
  /** Дни в каждой стадии роста. */
  stageDays: number[];
  regrowDays?: number;
  /** Ассет: стадии роста — кадры одной ленты. */
  sprite: string;
}

export interface SoilTileState {
  tilled: boolean;
  watered: boolean;
  fertilizer?: string;
  crop?: { cropId: string; dayPlanted: number; stage: number; daysInStage: number };
}
