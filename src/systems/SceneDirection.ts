/**
 * Режиссура сцен (0.7.8): жесты, взгляд, предметы и «живые» обычные диалоги.
 *
 * Каналы сцены независимы: текст и портрет ведёт VNPresenter, тело в мире — DialogueStage
 * (WorldScene), звук и эффекты — существующие шаги сценария. Сценарий синхронизирует их
 * порядком шагов, флагом wait и шагом parallel. Стандарт — docs/art/SCENE_DIRECTION.md.
 *
 * Жест — данные (public/data/gestures.json): у каждого общий id, клип раскладки и цепочка
 * запасных вариантов. Если ни одного клипа у персонажа нет, сцена не ломается: персонаж
 * остаётся в стойке, а пробел попадает в реестр ArtGaps (видно в отладке и в отчётах).
 */
import type { FacingDirection } from '../data/types';

export type HandsStyle = 'never' | 'rare' | 'sometimes' | 'often' | 'always';

export interface GestureDef {
  /** Имя клипа в раскладке персонажа (talk_big, sig, work…). */
  clip: string;
  frames?: number;
  /** Держать позу после клипа до следующего жеста (слушает, работает). */
  loop?: boolean;
  /** Запасные жесты по порядку, если клипа нет. */
  fallback?: string[];
  desc?: string;
}

export interface CharacterStyle {
  hands: HandsStyle;
  /** Размах: big — руками широко, small — одной рукой, still — без рук. */
  amplitude: 'still' | 'small' | 'big';
  /** Поза, пока говорит другой. */
  listen?: string;
  /** Фирменный жест (‹sig›). */
  sig?: string;
}

export interface CharacterGestures {
  style: CharacterStyle;
  gestures?: Record<string, GestureDef>;
}

export interface GestureLibraryData {
  version: number;
  /** Метки текста (‹big›, ‹nod›…) → id жеста. */
  tags: Record<string, string>;
  universal: Record<string, GestureDef>;
  characters: Record<string, CharacterGestures>;
}

export const EMPTY_GESTURES: GestureLibraryData = { version: 1, tags: {}, universal: {}, characters: {} };

export interface ResolvedGesture {
  id: string;
  def: GestureDef;
  /** Запрошенный жест был заменён запасным. */
  substituted: boolean;
}

/** Общие жесты, при которых руки и корпус остаются как были. */
export const HEAD_ONLY_GESTURES = new Set(['talk_still', 'nod', 'shake', 'pause', 'startle']);

export class GestureLibrary {
  constructor(readonly data: GestureLibraryData = EMPTY_GESTURES) {}

  style(character: string): CharacterStyle {
    return this.data.characters[character]?.style ?? { hands: 'sometimes', amplitude: 'small', listen: 'listen' };
  }

  /** Метка (big, sig…) или id → id жеста этого персонажа. */
  normalize(character: string, gesture: string): string {
    if (gesture === 'sig') return this.style(character).sig ?? 'talk_small';
    return this.data.tags[gesture] ?? gesture;
  }

  def(character: string, id: string): GestureDef | undefined {
    return this.data.characters[character]?.gestures?.[id] ?? this.data.universal[id];
  }

  has(character: string, gesture: string): boolean {
    return !!this.def(character, this.normalize(character, gesture));
  }

  /**
   * Первый жест цепочки (сам жест → его запасные → запасные запасных), клип которого есть
   * у персонажа. hasClip — проверка листа (Character.anim.has).
   */
  resolve(character: string, gesture: string, hasClip: (clip: string) => boolean): ResolvedGesture | null {
    const first = this.normalize(character, gesture);
    const seen = new Set<string>();
    const queue = [first];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const def = this.def(character, id);
      if (!def) continue;
      if (hasClip(def.clip)) return { id, def, substituted: id !== first };
      queue.push(...(def.fallback ?? []));
    }
    return null;
  }

  /**
   * Общий жест, к которому сводится жест персонажа (сам он или первый общий по цепочке запасных).
   * Нужен портрету: жест «только головой» не меняет позу рук.
   */
  root(character: string, gesture: string): string | undefined {
    const queue = [this.normalize(character, gesture)];
    const seen = new Set<string>();
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      if (this.data.universal[id]) return id;
      queue.push(...(this.def(character, id)?.fallback ?? []));
    }
    return undefined;
  }

  /** Жест без рук и без смены позы тела (кивок, пауза…): поза портрета остаётся. */
  headOnly(character: string, gesture: string): boolean {
    const r = this.root(character, gesture);
    return r !== undefined && HEAD_ONLY_GESTURES.has(r);
  }

  /**
   * Жест для обычной реплики без указаний режиссёра: по характеру и интонации. Детерминирован
   * (одна и та же реплика — один и тот же жест), спокойные почти не двигаются.
   */
  autoTalk(character: string, text: string): string | null {
    const st = this.style(character);
    const chance = { never: 0, rare: 0.2, sometimes: 0.4, often: 0.7, always: 0.9 }[st.hands];
    const roll = hash01(`${character}|${text}`);
    if (st.hands === 'never') return roll < 0.5 ? 'talk_still' : null;
    if (roll >= chance) return roll < chance + 0.25 ? 'talk_still' : null;
    const loud = /!/.test(text);
    if (st.amplitude === 'big' && (loud || roll < chance * 0.5)) return 'talk_big';
    if (st.amplitude === 'still') return 'talk_still';
    return 'talk_small';
  }
}

export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

// ---------- Реестр недостающей сюжетной графики ----------

export type ArtGapKind = 'portrait' | 'pose' | 'gesture' | 'sprite' | 'prop' | 'outfit' | 'hair' | 'accessory';

export interface ArtGap {
  kind: ArtGapKind;
  character: string;
  /** Что просили: эмоция, поза, жест, предмет. */
  wanted: string;
  /** Что показали вместо этого (или «ничего»). */
  shown: string;
  /** Где: id сценария. */
  where: string;
  count: number;
}

/** Пробелы графики, найденные во время показа сцен: сцена не ломается, пробел копится здесь. */
export class ArtGaps {
  private readonly map = new Map<string, ArtGap>();

  note(gap: Omit<ArtGap, 'count'>): void {
    const key = `${gap.kind}|${gap.character}|${gap.wanted}|${gap.where}`;
    const g = this.map.get(key);
    if (g) g.count++;
    else this.map.set(key, { ...gap, count: 1 });
  }

  list(): ArtGap[] {
    return [...this.map.values()].sort((a, b) => b.count - a.count);
  }

  clear(): void {
    this.map.clear();
  }
}

// ---------- Сцена в мире (тело, взгляд, предметы) ----------

export interface ActOptions {
  gesture: string;
  facing?: FacingDirection;
  /** Повернуться к участнику сцены или 'player'. */
  target?: string;
  item?: string;
  loop?: boolean;
  /** Поза после жеста (listen, work…); по умолчанию — стойка. */
  then?: string;
}

/**
 * Сцена в мире во время диалога. Реализует WorldScene; в полноэкранной сцене и в тестах
 * её может не быть — тогда шаги act/look/prop ничего не делают.
 */
export interface DialogueStage {
  act(character: string, opts: ActOptions, where: string): Promise<void>;
  look(character: string, at: string | undefined, facing: FacingDirection | undefined): void;
  prop(id: string, state: string | null, where: string): void;
  /** Реплика без указаний режиссёра: говорящий жестикулирует по характеру, остальные слушают. */
  autoTalk(speaker: string, text: string, where: string): void;
  end(): void;
}
