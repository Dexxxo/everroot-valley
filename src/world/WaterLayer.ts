import { Container, RenderTexture, Sprite, type Renderer, type Texture } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';

/**
 * Вода 0.7.13 (ChatGPT Q6, эскиз E11): автотайлы глубины, мелководья и берега + анимированные
 * блики поверх. Статичная часть «запекается» кусками, блики — отдельные спрайты, кадр раз в
 * 1/fps секунды, со сдвигом фазы по клетке, чтобы река не мигала разом.
 *
 * Раскладка атласа — в данных (`public/data/water.json`), ряды по 16 тайлов 16×16:
 * - deep / shallow — варианты середины;
 * - deepEdge — клетка глубины, бит маски = мелководье с этой стороны (N=1, E=2, S=4, W=8);
 * - shoreSand / shoreGrass — клетка мелководья, бит маски = суша с этой стороны;
 * - inner — внутренние углы суши (СЗ, СВ, ЮЗ, ЮВ) для песка и травы;
 * - glint — прозрачные блики: 4 кадра для глубины, 4 для мелководья.
 * Если атласа нет или он не готов, слой не рисуется и остаётся прежняя вода.
 */
export interface WaterConfig {
  asset: string;
  columns: number;
  fps: number;
  deep: [number, number[]];
  shallow: [number, number[]];
  deepEdge: number;
  shoreSand: number;
  shoreGrass: number;
  inner: [number, { sand: number[]; grass: number[] }];
  glint: [number, { deep: number[]; shallow: number[] }];
}

export interface WaterGrid {
  width: number;
  height: number;
  tileSize: number;
  isWater: (x: number, y: number) => boolean;
  /** Суша у этой клетки — песок (иначе трава). */
  isSand: (x: number, y: number) => boolean;
}

const N = 1;
const E = 2;
const S = 4;
const W = 8;
const CHUNK = 1024;

const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};

/** Что лежит в клетке воды: номер тайла базы, углы и набор бликов. Чистая функция — для тестов. */
export function waterCell(cfg: WaterConfig, g: WaterGrid, x: number, y: number): { base: number; corners: number[]; glint: 'deep' | 'shallow' } | null {
  if (!g.isWater(x, y)) return null;
  const land = (dx: number, dy: number) => {
    const nx = x + dx;
    const ny = y + dy;
    return nx >= 0 && ny >= 0 && nx < g.width && ny < g.height && !g.isWater(nx, ny);
  };
  const mask = (land(0, -1) ? N : 0) | (land(1, 0) ? E : 0) | (land(0, 1) ? S : 0) | (land(-1, 0) ? W : 0);
  const row = (r: number, i: number) => r * cfg.columns + i;
  const nearLand = mask > 0 || land(-1, -1) || land(1, -1) || land(-1, 1) || land(1, 1);
  const sandNear = [[0, -1], [1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].filter(([dx, dy]) => land(dx, dy)).some(([dx, dy]) => g.isSand(x + dx, y + dy));
  const corners: number[] = [];
  if (nearLand) {
    // Внутренние углы: суша по диагонали, а по обеим сторонам — вода.
    const [ir, sets] = cfg.inner;
    const set = sandNear ? sets.sand : sets.grass;
    if (land(-1, -1) && !(mask & N) && !(mask & W)) corners.push(row(ir, set[0]));
    if (land(1, -1) && !(mask & N) && !(mask & E)) corners.push(row(ir, set[1]));
    if (land(-1, 1) && !(mask & S) && !(mask & W)) corners.push(row(ir, set[2]));
    if (land(1, 1) && !(mask & S) && !(mask & E)) corners.push(row(ir, set[3]));
    const base = mask > 0 ? row(sandNear ? cfg.shoreSand : cfg.shoreGrass, mask) : row(cfg.shallow[0], cfg.shallow[1][hash(x, y) % cfg.shallow[1].length]);
    return { base, corners, glint: 'shallow' };
  }
  // Глубина: край к мелководью — клетки-соседи, у которых рядом суша.
  const shallowAt = (dx: number, dy: number) => {
    const nx = x + dx;
    const ny = y + dy;
    if (!g.isWater(nx, ny)) return false;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if ((ox || oy) && nx + ox >= 0 && ny + oy >= 0 && nx + ox < g.width && ny + oy < g.height && !g.isWater(nx + ox, ny + oy)) return true;
    return false;
  };
  const edge = (shallowAt(0, -1) ? N : 0) | (shallowAt(1, 0) ? E : 0) | (shallowAt(0, 1) ? S : 0) | (shallowAt(-1, 0) ? W : 0);
  const base = edge > 0 ? row(cfg.deepEdge, edge) : row(cfg.deep[0], cfg.deep[1][hash(x, y) % cfg.deep[1].length]);
  return { base, corners, glint: 'deep' };
}

export class WaterLayer {
  readonly root = new Container();
  private textures: RenderTexture[] = [];
  private glints: { sprite: Sprite; set: Texture[]; phase: number; speed: number; last: number }[] = [];
  /** 0.7.25: сезон — зимой свой атлас (ГПТ Q6 winter), открытая вода анимируется так же. */
  season = 'summer';
  private time = 0;

  constructor(
    private readonly renderer: Renderer,
    private readonly assets: AssetManager,
    private readonly cfg: WaterConfig | null,
  ) {}

  /** Готов ли атлас новой воды (иначе остаётся прежняя). */
  ready(): boolean {
    return !!this.cfg && this.assets.has(this.cfg.asset) && this.assets.isFinal(this.cfg.asset);
  }

  private atlas(): string {
    const id = `${this.cfg!.asset}.${this.season}`;
    return this.assets.has(id) && this.assets.isFinal(id) ? id : this.cfg!.asset;
  }

  /** Ассеты воды для загрузки (летний и сезонные, если есть). */
  assetIds(): string[] {
    if (!this.cfg) return [];
    return [this.cfg.asset, ...['spring', 'autumn', 'winter'].map((s) => `${this.cfg!.asset}.${s}`).filter((id) => this.assets.has(id))];
  }

  build(g: WaterGrid): void {
    this.clear();
    if (!this.ready()) return;
    const cfg = this.cfg!;
    const frames = this.assets.frames(this.atlas());
    const ts = g.tileSize;
    const pxW = g.width * ts;
    const pxH = g.height * ts;
    const glintRow = (set: number[]) => set.map((i) => frames[cfg.glint[0] * cfg.columns + i]).filter(Boolean);
    const deepG = glintRow(cfg.glint[1].deep);
    const shallowG = glintRow(cfg.glint[1].shallow);
    for (let cy = 0; cy < pxH; cy += CHUNK) {
      for (let cx = 0; cx < pxW; cx += CHUNK) {
        const w = Math.min(CHUNK, pxW - cx);
        const h = Math.min(CHUNK, pxH - cy);
        const batch = new Container();
        let any = false;
        for (let ty = cy / ts; ty < (cy + h) / ts; ty++) {
          for (let tx = cx / ts; tx < (cx + w) / ts; tx++) {
            const cell = waterCell(cfg, g, tx, ty);
            if (!cell) continue;
            for (const id of [cell.base, ...cell.corners]) {
              if (!frames[id]) continue;
              const s = new Sprite(frames[id]);
              s.position.set(tx * ts - cx, ty * ts - cy);
              batch.addChild(s);
            }
            // 0.7.25 (ревью ГПТ): блики не на каждой клетке и не в такт — решётка исчезает.
            // ≈35 % глубины и ≈20 % мелководья, у каждого своя фаза и немного своя скорость.
            const set = cell.glint === 'deep' ? deepG : shallowG;
            const share = cell.glint === 'deep' ? 35 : 20;
            const hv = hash(tx * 7 + 3, ty * 13 + 5);
            if (set.length && hv % 100 < share) {
              const sp = new Sprite(set[0]);
              sp.position.set(tx * ts, ty * ts);
              this.glints.push({ sprite: sp, set, phase: hash(tx, ty) % 97, speed: 0.7 + (hv % 7) * 0.1, last: -1 });
            }
            any = true;
          }
        }
        if (!any) {
          batch.destroy({ children: true });
          continue;
        }
        const rt = RenderTexture.create({ width: w, height: h, scaleMode: 'nearest' });
        this.renderer.render({ container: batch, target: rt, clear: true });
        batch.destroy({ children: true });
        const sprite = new Sprite(rt);
        sprite.position.set(cx, cy);
        this.root.addChild(sprite);
        this.textures.push(rt);
      }
    }
    for (const g2 of this.glints) this.root.addChild(g2.sprite);
  }

  update(dt: number): void {
    if (!this.glints.length || !this.cfg) return;
    this.time += dt;
    for (const g of this.glints) {
      const f = Math.floor(this.time * this.cfg.fps * g.speed + g.phase);
      if (f === g.last) continue;
      g.last = f;
      g.sprite.texture = g.set[f % g.set.length];
    }
  }

  clear(): void {
    this.root.removeChildren().forEach((c) => c.destroy());
    this.textures.forEach((t) => t.destroy(true));
    this.textures = [];
    this.glints = [];
  }

  destroy(): void {
    this.clear();
    this.root.destroy();
  }
}
