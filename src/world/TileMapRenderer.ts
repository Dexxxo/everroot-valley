import { Container, RenderTexture, Sprite, type Renderer } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';
import { paintTilesetPlaceholder } from '../core/PlaceholderFactory';
import type { TileMapData } from './TileMap';
import { cellHash, FringeCache, groundKind, polishedCell, type PolishInput } from './GroundPolish';

const CHUNK = 1024;

/**
 * Отрисовка тайловых слоёв. Статичные слои «запекаются» в текстуры кусками 1024×1024 —
 * тысячи тайлов превращаются в несколько спрайтов, что держит 60 FPS даже на телефонах.
 * Слои с drawAbovePlayer рисуются поверх персонажей.
 */
/** Мелкие накладки, которые рисуются вразброс, а не по центру клетки. */
const SCATTER = /^(e1_(flowers_\w+|clover|tuft|grass_tuft_[ab]|pebble|pathleaf_\d)|wd_(stone_\w+|stones_small))$/;

export class TileMapRenderer {
  readonly below = new Container();
  /** Окна и двери — поверх пола и обоев комнаты. */
  readonly aboveRoom = new Container();
  readonly above = new Container();
  private textures: RenderTexture[] = [];
  private fringes: FringeCache | null = null;
  private fringeKey = '';

  constructor(
    private readonly renderer: Renderer,
    private readonly assets: AssetManager,
  ) {}

  /** Заглушка тайлсета строится по цветам из свойств тайлов (stubColor) — карта остаётся читаемой. */
  static registerTilesetPlaceholder(assets: AssetManager, map: TileMapData): void {
    const ts = map.tileset;
    assets.setPlaceholderPainter(ts.assetId, (ctx) =>
      paintTilesetPlaceholder(
        ctx,
        ts.tileSize,
        ts.columns,
        [...ts.tiles.values()].map((t) => ({ id: t.id, color: t.stubColor ?? '#808080', pattern: t.stubPattern })),
      ),
    );
  }

  /**
   * Подмена рисунка тайлсета (сезоны): логические индексы, коллизии и поверхности остаются
   * от исходного тайлсета, меняется только текстура.
   */
  resolveAsset: (assetId: string) => string = (id) => id;

  build(map: TileMapData): void {
    this.destroyContent();
    const assetId = this.resolveAsset(map.tileset.assetId);
    const frames = this.assets.frames(assetId);
    const ts = map.tileSize;
    const pxW = map.width * ts;
    const pxH = map.height * ts;
    // Полировка слоя земли (этап 05.2): подложка под прозрачные тайлы, мягкие кромки, вариации.
    const names = new Map([...map.tileset.tiles.values()].map((t) => [t.id, t.name]));
    const kinds = new Map([...names].map(([id, n]) => [id, groundKind(n)]));
    const underlay = [...names].find(([, n]) => n === 'grass_a')?.[0] ?? -1;
    const groundIndex = map.layers.findIndex((l) => l.name.toLowerCase() === 'ground');
    // Автотайлы дорожек есть только в готовом тайлсете фермы (индексы 32–47 камень, 48–63 грунт).
    const autotiles = this.assets.isFinal(assetId) && frames.length >= 64;
    const STONE = new Set(['stone_path_a', 'stone_path_b']);
    const DIRT = new Set(['dirt', 'dirt_road', 'path_edge_grass']);
    const pathFamily = autotiles
      ? (t: number) => {
          const n = names.get(t) ?? '';
          return STONE.has(n) ? 32 : DIRT.has(n) ? 48 : undefined;
        }
      : undefined;
    const polish = underlay >= 0 && groundIndex >= 0;
    if (polish && this.fringeKey !== assetId) {
      this.fringes?.destroy();
      this.fringes = new FringeCache(this.renderer, ts);
      this.fringeKey = assetId;
    }
    for (const [li, layer] of map.layers.entries()) {
      const input: PolishInput | null =
        polish && li === groundIndex
          ? { width: map.width, height: map.height, tileSize: ts, data: layer.data, frames, kindOf: (t) => kinds.get(t) ?? 'other', tintAlways: (t) => (names.get(t) ?? '').startsWith('path_end_'), underlay, pathFamily, isShore: (t) => /^(shore_sand|e1_sand_\d)$/.test(names.get(t) ?? ''), isDeep: (t) => names.get(t) === 'water_deep' }
          : null;
      if (layer.pass === 'hidden' || !layer.data.some((t) => t >= 0)) continue;
      const target = layer.pass === 'above' ? this.above : layer.pass === 'aboveRoom' ? this.aboveRoom : this.below;
      for (let cy = 0; cy < pxH; cy += CHUNK) {
        for (let cx = 0; cx < pxW; cx += CHUNK) {
          const w = Math.min(CHUNK, pxW - cx);
          const hgt = Math.min(CHUNK, pxH - cy);
          const batch = new Container();
          let any = false;
          for (let ty = cy / ts; ty < (cy + hgt) / ts; ty++) {
            for (let tx = cx / ts; tx < (cx + w) / ts; tx++) {
              if (input) {
                if (polishedCell(input, this.fringes!, tx, ty, cx, cy, batch)) any = true;
                continue;
              }
              const tile = layer.data[ty * map.width + tx];
              if (tile < 0 || !frames[tile]) continue;
              const s = new Sprite(frames[tile]);
              s.x = tx * ts - cx;
              s.y = ty * ts - cy;
              // 0.7.21: цветы, пучки, клевер и камешки E1 — не по сетке: сдвиг в пределах клетки
              // и зеркало, детерминированно от координат (иначе куртина читается рядами).
              if (SCATTER.test(names.get(tile) ?? '')) {
                const flip = cellHash(tx, ty, 61) > 0.5;
                s.x += Math.round((cellHash(tx, ty, 62) - 0.5) * 8) + (flip ? ts : 0);
                s.y += Math.round((cellHash(tx, ty, 63) - 0.5) * 6);
                if (flip) s.scale.x = -1;
              }
              batch.addChild(s);
              any = true;
            }
          }
          if (!any) {
            batch.destroy({ children: true });
            continue;
          }
          const rt = RenderTexture.create({ width: w, height: hgt, scaleMode: 'nearest' });
          this.renderer.render({ container: batch, target: rt, clear: true });
          batch.destroy({ children: true });
          const sprite = new Sprite(rt);
          sprite.position.set(cx, cy);
          target.addChild(sprite);
          this.textures.push(rt);
        }
      }
    }
  }

  private destroyContent(): void {
    for (const c of [this.below, this.aboveRoom, this.above]) c.removeChildren().forEach((ch) => ch.destroy());
    this.textures.forEach((t) => t.destroy(true));
    this.textures = [];
  }

  destroy(): void {
    this.destroyContent();
    this.fringes?.destroy();
    this.fringes = null;
    this.below.destroy();
    this.aboveRoom.destroy();
    this.above.destroy();
  }
}
