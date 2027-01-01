/**
 * Полировка земли при «запекании» тайловой карты (этап 05.2). Ничего не меняет в данных:
 * размеры тайлов, коллизии, координаты и сохранения прежние — меняется только картинка.
 *
 *  - Подложка: прозрачный декоративный тайл (цветы, клевер, камешки), оказавшийся в слое
 *    земли, рисуется поверх травы, а не на пустоте — отсюда были чёрные квадраты.
 *  - Мягкие края: трава «заходит» на соседние клетки земли, дороги, камня и песка неровной
 *    пиксельной кромкой (4 варианта на сторону и уголки) — нет резких квадратов.
 *  - Вариации: зеркальное отражение тайлов и плавная, крупная по масштабу разница тона,
 *    чтобы большие поля одной текстуры не выглядели сеткой.
 * Всё детерминировано от координат клетки — картинка одинакова при каждой загрузке.
 */
import { Container, Graphics, RenderTexture, Sprite, type Renderer, type Texture } from 'pixi.js';

export type GroundKind = 'grass' | 'soft' | 'water' | 'overlay' | 'other';

/** Классификация тайла по имени из тайлсета. */
export function groundKind(name: string): GroundKind {
  if (/^grass_(a|b|c|overgrown|shadow)$/.test(name) || /^e1_grass_\d$/.test(name)) return 'grass';
  if (/^(dirt|dirt_road|stone_path_[ab]|shore_sand|path_edge_grass)$/.test(name) || /^e1_sand_\d$/.test(name)) return 'soft';
  if (/^water_/.test(name)) return 'water';
  if (/^(flowers_\w+|clover|pebbles|tall_grass|lily_pads|reeds)$/.test(name)) return 'overlay';
  return 'other';
}

/** Детерминированный хэш клетки → [0, 1). */
export function cellHash(x: number, y: number, salt = 0): number {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Плавный шум крупного масштаба (билинейная интерполяция по сетке cell×cell клеток). */
export function smoothNoise(x: number, y: number, cell = 7, salt = 0): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = (x - gx * cell) / cell;
  const fy = (y - gy * cell) / cell;
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = cellHash(gx, gy, salt);
  const b = cellHash(gx + 1, gy, salt);
  const c = cellHash(gx, gy + 1, salt);
  const d = cellHash(gx + 1, gy + 1, salt);
  const top = a + (b - a) * s(fx);
  const bottom = c + (d - c) * s(fx);
  return top + (bottom - top) * s(fy);
}

/** Тон клетки: 0.94..1.0 по каждому каналу, чуть теплее или холоднее — без «шахматки». */
export function toneTint(x: number, y: number): number {
  const v = smoothNoise(x, y, 7, 11);
  const w = smoothNoise(x, y, 13, 23);
  const base = 0.94 + v * 0.06;
  const r = Math.round(255 * Math.min(1, base + (w - 0.5) * 0.03));
  const g = Math.round(255 * base);
  const b = Math.round(255 * Math.min(1, base - (w - 0.5) * 0.04));
  return (r << 16) | (g << 8) | b;
}

type Side = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const VARIANTS = 4;

/**
 * Кромки травы: тайл травы под пиксельной маской — неровная полоса 1–5 px вдоль стороны
 * или скруглённый уголок. Текстуры строятся один раз на тайлсет и переиспользуются.
 */
export class FringeCache {
  private readonly cache = new Map<string, Texture>();

  constructor(
    private readonly renderer: Renderer,
    private readonly size: number,
  ) {}

  get(grass: Texture, grassId: number, side: Side, variant: number, smooth = false): Texture {
    const key = `${grassId}|${side}|${variant}|${smooth ? 's' : 'r'}`;
    let t = this.cache.get(key);
    if (!t) {
      t = this.build(grass, side, variant, smooth);
      this.cache.set(key, t);
    }
    return t;
  }

  /** smooth — для берега: кромка 2–4 px, меняется плавно, без одиночных травинок. */
  private build(grass: Texture, side: Side, variant: number, smooth = false): Texture {
    const n = this.size;
    const mask = new Graphics();
    const rnd = (i: number) => cellHash(i, variant, side.charCodeAt(0) + side.length * 31);
    if (side.length === 1) {
      // Глубина кромки — плавное случайное блуждание 1..5 px, плюс одиночные пиксели-«травинки».
      let d = 2 + Math.floor(rnd(0) * 3);
      const lo = smooth ? 3 : 1;
      const hi = smooth ? 5 : 5;
      const step = smooth ? 0.14 : 0.33;
      for (let i = 0; i < n; i++) {
        // Плавная кромка меняется не чаще раза в 2 px.
        const r = rnd(i + 1);
        if (!smooth || i % 2 === 0) d = Math.max(lo, Math.min(hi, d + (r < step ? -1 : r > 1 - step ? 1 : 0)));
        const tuft = !smooth && rnd(i + 40) > 0.82 ? 1 : 0;
        if (side === 'n') mask.rect(i, 0, 1, d + tuft);
        if (side === 's') mask.rect(i, n - d - tuft, 1, d + tuft);
        if (side === 'w') mask.rect(0, i, d + tuft, 1);
        if (side === 'e') mask.rect(n - d - tuft, i, d + tuft, 1);
      }
    } else {
      // Уголок: четверть круга радиусом 4..6 px с неровным краем.
      const r = smooth ? 7 + Math.floor(rnd(1) * 2) : 4 + Math.floor(rnd(1) * 3);
      for (let y = 0; y < r + 1; y++)
        for (let x = 0; x < r + 1; x++) {
          const dist = Math.hypot(x + 0.5, y + 0.5);
          if (dist > r + (rnd(x * 7 + y) - 0.5) * 1.6) continue;
          const px = side.includes('w') ? x : n - 1 - x;
          const py = side.includes('n') ? y : n - 1 - y;
          mask.rect(px, py, 1, 1);
        }
    }
    mask.fill(0xffffff);
    const c = new Container();
    const s = new Sprite(grass);
    s.mask = mask;
    c.addChild(s, mask);
    const rt = RenderTexture.create({ width: n, height: n, scaleMode: 'nearest' });
    this.renderer.render({ container: c, target: rt, clear: true });
    c.destroy({ children: true });
    return rt;
  }

  destroy(): void {
    this.cache.forEach((t) => t.destroy(true));
    this.cache.clear();
  }
}

export interface PolishInput {
  width: number;
  height: number;
  tileSize: number;
  data: ArrayLike<number>;
  frames: Texture[];
  kindOf: (tile: number) => GroundKind;
  /** 0.7.29 (Q63): непрозрачные тайлы «прочее», которые тонируются как трава вокруг (окончания троп Q61). */
  tintAlways?: (tile: number) => boolean;
  /** Тайл травы, который подкладывается под прозрачные декоративные тайлы. */
  underlay: number;
  /**
   * Автотайлы дорожек ChatGPT (этап 05.2, FARM_VISUAL_REFRESH.md): семейство тайла → первый
   * индекс набора из 16 масок (N=1, E=2, S=4, W=8). Края рисуются поверх травы; середина
   * (маска 15) остаётся исходным тайлом карты — с его вариациями.
   */
  pathFamily?: (tile: number) => number | undefined;
  /** Песок берега: заходит кромкой на воду. */
  isShore?: (tile: number) => boolean;
  /** Глубокая вода: на неё кромкой заходит мелководье. */
  isDeep?: (tile: number) => boolean;
}

/**
 * Спрайты одной клетки слоя земли с учётом полировки: подложка, сам тайл (с отражением
 * и тоном), кромки травы от соседей. x, y — координаты клетки; ox, oy — смещение куска.
 */
export function polishedCell(p: PolishInput, fringes: FringeCache, tx: number, ty: number, ox: number, oy: number, out: Container): boolean {
  const ts = p.tileSize;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= p.width || y >= p.height ? -1 : p.data[y * p.width + x]);
  const tile = at(tx, ty);
  if (tile < 0 || !p.frames[tile]) return false;
  const kind = p.kindOf(tile);
  const tint = toneTint(tx, ty);
  const put = (tex: Texture, flip: boolean, tinted: boolean) => {
    const s = new Sprite(tex);
    s.x = tx * ts - ox + (flip ? ts : 0);
    s.y = ty * ts - oy;
    if (flip) s.scale.x = -1;
    if (tinted) s.tint = tint;
    out.addChild(s);
  };
  if (kind === 'overlay' && p.frames[p.underlay]) put(p.frames[p.underlay], cellHash(tx, ty, 5) > 0.5, true);
  // Дорожка с автотайлами: маска соседей того же семейства.
  const base = p.pathFamily?.(tile);
  if (base !== undefined) {
    const same = (x: number, y: number) => {
      const t = at(x, y);
      return t >= 0 && p.pathFamily!(t) === base;
    };
    const mask = (same(tx, ty - 1) ? 1 : 0) | (same(tx + 1, ty) ? 2 : 0) | (same(tx, ty + 1) ? 4 : 0) | (same(tx - 1, ty) ? 8 : 0);
    if (mask !== 15 && p.frames[base + mask]) {
      // Под прозрачный край — трава соседа (или основная трава).
      const nb = [at(tx, ty - 1), at(tx + 1, ty), at(tx, ty + 1), at(tx - 1, ty)].find((t) => t >= 0 && p.kindOf(t) === 'grass');
      put(p.frames[nb ?? p.underlay] ?? p.frames[p.underlay], cellHash(tx, ty, 5) > 0.5, true);
      put(p.frames[base + mask], false, true);
      return true;
    }
  }
  // Траву и землю можно отражать; камень и воду — тоже (рисунок симметричный), остальное как есть.
  const flippable = kind === 'grass' || kind === 'soft' || kind === 'water';
  put(p.frames[tile], flippable && cellHash(tx, ty, 1) > 0.5, kind !== 'other' || p.tintAlways?.(tile) === true);
  if (kind !== 'soft' && kind !== 'water') return true;
  // Кромки: соседняя трава заходит на эту клетку. На воду заходят и трава, и песок берега,
  // а мелководье — на глубину: берег и переход глубины получаются неровными и скруглёнными,
  // а не лесенкой из квадратов.
  const deep = kind === 'water' && p.isDeep?.(tile) === true;
  const grassAt = (x: number, y: number) => {
    const t = at(x, y);
    if (t < 0) return -1;
    const k = p.kindOf(t);
    if (k === 'grass') return t;
    if (kind === 'water' && k === 'soft' && p.isShore?.(t)) return t;
    if (deep && k === 'water' && !p.isDeep?.(t)) return t;
    return -1;
  };
  const sides: [Side, number, number][] = [
    ['n', 0, -1],
    ['s', 0, 1],
    ['w', -1, 0],
    ['e', 1, 0],
  ];
  const has: Record<string, number> = {};
  const onWater = kind === 'water';
  /** Берег над водой: тень на 1 px от суши, потом сама кромка. На глубину от мелководья тени нет. */
  const edge = (tex: Texture, g: number, dx: number, dy: number, tint: number) => {
    if (onWater && p.kindOf(g) !== 'water') {
      const sh = new Sprite(tex);
      sh.x = tx * ts - ox - Math.sign(dx);
      sh.y = ty * ts - oy - Math.sign(dy);
      sh.tint = 0x1d3a4a;
      sh.alpha = 0.45;
      out.addChild(sh);
    }
    const s = new Sprite(tex);
    s.x = tx * ts - ox;
    s.y = ty * ts - oy;
    s.tint = tint;
    out.addChild(s);
  };
  for (const [side, dx, dy] of sides) {
    const g = grassAt(tx + dx, ty + dy);
    has[side] = g;
    if (g >= 0) edge(fringes.get(p.frames[g], g, side, Math.floor(cellHash(tx, ty, side.charCodeAt(0)) * VARIANTS), onWater), g, dx, dy, toneTint(tx + dx, ty + dy));
  }
  // Уголки: трава по диагонали, а по обеим сторонам — нет.
  const corners: [Side, number, number, string, string][] = [
    ['nw', -1, -1, 'n', 'w'],
    ['ne', 1, -1, 'n', 'e'],
    ['sw', -1, 1, 's', 'w'],
    ['se', 1, 1, 's', 'e'],
  ];
  for (const [side, dx, dy, a, b] of corners) {
    // У воды внутренний угол (берег с двух сторон) тоже скругляется: суша заполняет угол дугой.
    if (onWater && has[a] >= 0 && has[b] >= 0) {
      const g = has[a];
      edge(fringes.get(p.frames[g], g, side, Math.floor(cellHash(tx, ty, 78) * VARIANTS), true), g, dx, dy, toneTint(tx + dx, ty + dy));
      continue;
    }
    if (has[a] >= 0 || has[b] >= 0) continue;
    const g = grassAt(tx + dx, ty + dy);
    if (g < 0) continue;
    edge(fringes.get(p.frames[g], g, side, Math.floor(cellHash(tx, ty, 77) * VARIANTS), onWater), g, dx, dy, toneTint(tx + dx, ty + dy));
  }
  return true;
}
