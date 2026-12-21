import { Container, Sprite } from 'pixi.js';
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

  setFrame(column: number, row: number): void {
    for (let i = 0; i < this.sprites.length; i++) {
      this.sprites[i].texture = this.assets.frameAt(this.ids[i], column, row);
    }
  }
}
