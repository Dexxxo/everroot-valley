import { Container, Sprite, Texture } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';

export interface CharacterViewOptions {
  /** Слои под телом (задняя часть волос, плаща, рюкзака) — MODULAR_ART_MASTER_PLAN.md §0.2. */
  under?: string[];
  /** Варианты слоёв «под телом» для дополнительных листов: sheet → ассет на каждый under-слой. */
  underSheets?: Record<string, (string | null)[]>;
  /**
   * Запечь стопку в одну текстуру листа при создании (§0.7): один спрайт вместо N,
   * слои не могут разъехаться между кадрами. Только если все слои уже загружены.
   */
  bake?: boolean;
}

/**
 * Отображение персонажа: стопка слоёв с общим кадром.
 * Порядок снизу вверх: under-слои → тело (база) → слои одежды, причёски и т. п. → накладка предмета.
 * Начало координат контейнера — точка у ног (pivot раскладки), по ней же идёт Y-сортировка.
 */
export class CharacterView extends Container {
  private sprites: Sprite[] = [];
  /** Полная стопка, которую рисуем (или одна запечённая текстура). */
  private stack: string[] = [];
  private baseIndex = 0;
  private pivotPx: [number, number] = [16, 44];
  private layers: string[] = [];
  private under: string[];
  private underSheets: Record<string, (string | null)[]>;
  private bake: boolean;
  /** Слой-накладка (инструмент в руках) — всегда сверху и никогда не запекается. */
  private overlayId: string | null = null;
  /** Запечённые листы: исходный лист (база или sheet) → id запечённого. */
  private baked: Record<string, string> | null = null;

  constructor(
    private readonly assets: AssetManager,
    layers: string[],
    opts: CharacterViewOptions = {},
  ) {
    super();
    this.under = opts.under ?? [];
    this.underSheets = opts.underSheets ?? {};
    this.bake = !!opts.bake;
    this.setLayers(layers);
  }

  /** layers[0] — тело (база), дальше — слои поверх. */
  setLayers(layers: string[]): void {
    this.layers = layers;
    this.rebuild();
  }

  /** Сменить слои «под телом» (смена причёски, плаща). */
  setUnder(under: string[]): void {
    this.under = under;
    this.rebuild();
  }

  private rebuild(): void {
    this.sprites.forEach((s) => s.destroy());
    const layout = this.assets.layoutFor(this.layers[0]);
    this.pivotPx = layout?.pivot ?? [16, 44];
    this.baked = this.bake ? this.tryBake() : null;
    const body = this.baked ? [this.baked[this.layers[0]]] : [...this.under, ...this.layers];
    this.baseIndex = this.baked ? 0 : this.under.length;
    this.stack = this.overlayId ? [...body, this.overlayId] : body;
    this.sprites = this.stack.map(() => {
      const s = new Sprite();
      s.position.set(-this.pivotPx[0], -this.pivotPx[1]);
      this.addChild(s);
      return s;
    });
  }

  /** Запечь основной лист и каждый дополнительный лист из sheetLayers. null — не все слои загружены. */
  private tryBake(): Record<string, string> | null {
    const all = [...this.under, ...this.layers];
    if (all.length < 2 || !all.every((id) => this.assets.isLoaded(id))) return null;
    const out: Record<string, string> = { [this.layers[0]]: this.assets.bakeStack(all) };
    for (const [sheet, ids] of Object.entries(this.sheetLayers)) {
      const under = this.underSheets[sheet] ?? this.under.map(() => null);
      const parts = [...under, sheet, ...ids].filter((x): x is string => !!x);
      if (!parts.every((id) => this.assets.isLoaded(id))) return null;
      out[sheet] = this.assets.bakeStack(parts);
    }
    return out;
  }

  /** Запечь сейчас (после того как заданы слои рабочих листов). */
  bakeNow(): void {
    this.bake = true;
    this.rebuild();
  }

  /** Сейчас нарисован одной текстурой (для проверок и замеров). */
  get isBaked(): boolean {
    return !!this.baked;
  }

  /** Временный слой поверх (инструмент в руках). null — убрать. */
  setOverlay(assetId: string | null): void {
    this.overlayId = assetId;
    this.rebuild();
  }

  /**
   * Послойные варианты дополнительных листов: sheet → ассет для каждого слоя из layers
   * (без тела, его заменяет сам sheet). Без записи слои поверх тела на время клипа скрыты.
   */
  private sheetLayers: Record<string, (string | null)[]> = {};

  setSheetLayers(map: Record<string, (string | null)[]>): void {
    this.sheetLayers = map;
    if (this.bake) this.rebuild();
  }

  /**
   * Кадр. sheet — дополнительный лист (рабочий цикл и т. п.): база берёт кадр из него,
   * слои — из своих вариантов этого листа (setSheetLayers), иначе скрыты: предметы в руках
   * уже нарисованы в рабочем листе.
   */
  setFrame(column: number, row: number, sheet?: string): void {
    if (this.baked) {
      const id = sheet ? this.baked[sheet] : this.baked[this.layers[0]];
      this.sprites[0].texture = id ? this.assets.frameAt(id, column, row) : Texture.EMPTY;
      if (this.overlayId) this.sprites[1].texture = sheet ? Texture.EMPTY : this.assets.frameAt(this.overlayId, column, row);
      return;
    }
    for (let i = 0; i < this.sprites.length; i++) {
      const id = this.layerFor(i, sheet);
      this.sprites[i].texture = id ? this.assets.frameAt(id, column, row) : Texture.EMPTY;
    }
  }

  private layerFor(i: number, sheet?: string): string | null | undefined {
    const own = this.stack[i];
    if (!sheet) return own;
    if (own === this.overlayId && i === this.stack.length - 1) return null;
    if (i < this.baseIndex) return this.underSheets[sheet]?.[i] ?? null;
    if (i === this.baseIndex) return sheet;
    return this.sheetLayers[sheet]?.[i - this.baseIndex - 1] ?? null;
  }
}
