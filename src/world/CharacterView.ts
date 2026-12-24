import { Container, Sprite, Texture } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';

/**
 * Отображение персонажа: стопка слоёв (база, одежда, причёска…) с общим кадром.
 * Начало координат контейнера — точка у ног (pivot раскладки), по ней же идёт Y-сортировка.
 */
export class CharacterView extends Container {
  private sprites: Sprite[] = [];
  private ids: string[] = [];
  private pivotPx: [number, number] = [16, 44];

  constructor(private readonly assets: AssetManager, layers: string[]) {
    super();
    this.setLayers(layers);
  }

  setLayers(layers: string[]): void {
    this.sprites.forEach((s) => s.destroy());
    this.ids = layers;
    const layout = this.assets.layoutFor(layers[0]);
    this.pivotPx = layout?.pivot ?? [16, 44];
    this.sprites = layers.map(() => {
      const s = new Sprite();
      s.position.set(-this.pivotPx[0], -this.pivotPx[1]);
      this.addChild(s);
      return s;
    });
  }

  /** Временный слой поверх (инструмент в руках). null — убрать. */
  setOverlay(assetId: string | null): void {
    const base = this.ids.filter((id) => id !== this.overlayId);
    this.overlayId = assetId;
    this.setLayers(assetId ? [...base, assetId] : base);
  }

  private overlayId: string | null = null;

  /**
   * Послойные варианты дополнительных листов: sheet → ассет для каждого слоя стопки
   * (индекс 0 — база, его заменяет сам sheet). Без записи слои поверх базы на время клипа скрыты.
   */
  private sheetLayers: Record<string, (string | null)[]> = {};

  setSheetLayers(map: Record<string, (string | null)[]>): void {
    this.sheetLayers = map;
  }

  /**
   * Кадр. sheet — дополнительный лист (рабочий цикл и т. п.): база берёт кадр из него,
   * слои — из своих вариантов этого листа (setSheetLayers), иначе скрыты: предметы в руках
   * уже нарисованы в рабочем листе.
   */
  setFrame(column: number, row: number, sheet?: string): void {
    for (let i = 0; i < this.sprites.length; i++) {
      if (sheet) {
        const id = i === 0 ? sheet : this.sheetLayers[sheet]?.[i - 1];
        this.sprites[i].texture = id ? this.assets.frameAt(id, column, row) : Texture.EMPTY;
      }
      else this.sprites[i].texture = this.assets.frameAt(this.ids[i], column, row);
    }
  }
}
