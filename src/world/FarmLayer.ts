/**
 * Отображение огорода (этап 03): вспаханная земля с автотайлами и растения.
 *
 * Земля: если готов автотайлсет tiles.soil — вариант выбирается по маске соседей
 * (одиночная клетка, края, углы, полосы, сплошные участки; сухая и политая).
 * Пока его нет — используются готовые тайлы tilled_soil / tilled_watered из
 * тайлсета фермы (без скругления краёв).
 *
 * Растения сортируются по Y вместе с персонажами и слегка качаются, когда рядом
 * проходят, их поливают или сажают.
 */
import { Container, Sprite, type Texture } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';
import { soilMask, type FarmingSystem } from '../systems/FarmingSystem';

const TS = 16;
const FALLBACK_DRY = 24;
const FALLBACK_WET = 25;

interface CropView {
  sprite: Sprite;
  wobble: number;
  phase: number;
  near: boolean;
}

export class FarmLayer {
  /** Вставляется над землёй карты, под объектами. */
  readonly soilRoot = new Container();
  private soil = new Map<string, Sprite>();
  private crops = new Map<string, CropView>();
  private mapId = '';

  constructor(
    private readonly assets: AssetManager,
    private readonly farming: FarmingSystem,
    private readonly objectLayer: Container,
    private readonly tilesetAsset: () => string,
  ) {}

  assetIds(): string[] {
    return ['tiles.soil', ...this.farming.config.crops.map((c) => c.sprite)];
  }

  rebuild(mapId: string): void {
    this.clear();
    this.mapId = mapId;
    for (const { x, y } of this.farming.cellsOn(mapId)) this.refreshCell(x, y);
  }

  clear(): void {
    for (const s of this.soil.values()) s.destroy();
    for (const c of this.crops.values()) c.sprite.destroy();
    this.soil.clear();
    this.crops.clear();
  }

  /** Клетка изменилась: перерисовать её и соседей (маска краёв). */
  refreshAround(x: number, y: number): void {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) this.refreshCell(x + dx, y + dy);
  }

  private soilTexture(x: number, y: number, wet: boolean): Texture {
    if (this.assets.isFinal('tiles.soil')) {
      const mask = soilMask((cx, cy) => !!this.farming.cell(this.mapId, cx, cy)?.tilled, x, y);
      return this.assets.frameAt('tiles.soil', (mask % 4) + (wet ? 4 : 0), Math.floor(mask / 4));
    }
    const frames = this.assets.frames(this.tilesetAsset());
    return frames[wet ? FALLBACK_WET : FALLBACK_DRY] ?? frames[0];
  }

  private refreshCell(x: number, y: number): void {
    const key = `${x},${y}`;
    const cell = this.farming.cell(this.mapId, x, y);
    // Земля.
    let s = this.soil.get(key);
    if (cell?.tilled) {
      if (!s) {
        s = new Sprite();
        s.position.set(x * TS, y * TS);
        this.soilRoot.addChild(s);
        this.soil.set(key, s);
      }
      s.texture = this.soilTexture(x, y, cell.watered);
    } else if (s) {
      s.destroy();
      this.soil.delete(key);
    }
    // Растение.
    let cv = this.crops.get(key);
    const inst = cell?.crop;
    if (!inst) {
      if (cv) {
        cv.sprite.destroy();
        this.crops.delete(key);
      }
      return;
    }
    const def = this.farming.crop(inst.cropId);
    if (!def) return;
    const vis = this.farming.visual(inst);
    const frames = this.assets.frames(def.sprite);
    const hasFrame = vis.frame < frames.length;
    if (!cv) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5, 1);
      sprite.position.set(x * TS + 8, y * TS + TS - 1);
      sprite.zIndex = y * TS + TS - 2;
      this.objectLayer.addChild(sprite);
      cv = { sprite, wobble: 0, phase: Math.random() * 6, near: false };
      this.crops.set(key, cv);
    }
    cv.sprite.texture = frames[hasFrame ? vis.frame : Math.min(frames.length - 1, def.stages.length - 1)];
    // Увядание без отдельного кадра — бурый оттенок.
    cv.sprite.tint = inst.withered && (!hasFrame || def.witheredFrame === undefined) ? 0x9a7a50 : 0xffffff;
  }

  wobble(x: number, y: number, amount = 1): void {
    const cv = this.crops.get(`${x},${y}`);
    if (cv) cv.wobble = Math.max(cv.wobble, amount);
  }

  /** Покачивание растений: проход рядом, полив, посадка. */
  update(dt: number, px: number, py: number): void {
    for (const [key, cv] of this.crops) {
      const [x, y] = key.split(',').map(Number);
      const near = Math.abs(px - (x * TS + 8)) < 10 && Math.abs(py - (y * TS + 14)) < 8;
      if (near && !cv.near) cv.wobble = Math.max(cv.wobble, 0.8);
      cv.near = near;
      if (cv.wobble > 0.001) {
        cv.phase += dt * 18;
        cv.sprite.skew.x = Math.sin(cv.phase) * 0.12 * cv.wobble;
        cv.wobble = Math.max(0, cv.wobble - dt * 1.6);
      } else cv.sprite.skew.x = 0;
    }
  }
}
