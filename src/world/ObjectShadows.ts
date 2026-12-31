/**
 * 0.7.22: тени предметов мира (замечание автора 30.12: «на референсе здания объёмнее, у лавочек
 * есть тень, а сейчас все объекты как картинки, не вписаны в мир»).
 *
 * Рисунки ГПТ приходят без запечённых теней (README Q45: «тень ставит движок»), а движок до этого
 * клал тень только под героя. Здесь — один слой под всеми предметами и над землёй:
 *  - мелочь (лавки, фонари, ящики, бочки, вывески): мягкое пятно под основанием;
 *  - деревья и кусты: широкое пятно под кроной со сдвигом вправо-вниз (свет сверху-слева, как на E1);
 *  - здания: падающая тень вдоль нижнего края и по правой стороне;
 *  - жители: пятно под ногами, как у героя.
 * Мягкость — два слоя полупрозрачных фигур (без размытия, чтобы не ломать пиксельный вид).
 * Ничего не меняет в данных и коллизиях.
 */
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';

export interface ShadowCaster {
  /** 0.7.24: нарисованная тень здания (ГПТ Q52): кадр, якорь и смещение света. */
  painted?: { texture: Texture; anchor: [number, number]; offset: [number, number] };
  x: number;
  y: number;
  /** Размер рисунка на экране мира. */
  w: number;
  h: number;
  tags: readonly string[];
  id: string;
}

export type ShadowKind = 'tree' | 'building' | 'prop' | 'flat' | 'none';

const NONE = /^(entity\.(light|marker|zone|lot|expansion|forage)|light\.)/;
const FLAT = ['understory', 'debris', 'flat', 'ground', 'path', 'facade'];

export function shadowKind(c: ShadowCaster): ShadowKind {
  const id = c.id;
  if (NONE.test(id) || c.w <= 0 || c.h <= 0) return 'none';
  if (c.tags.includes('tree') || /tree_|bush|shrub/.test(id)) return 'tree';
  if (c.tags.includes('house_green') && !c.tags.includes('facade')) return c.tags.includes('bush') ? 'tree' : 'prop';
  if (/fountain|well|wheelbarrow|crates|bench|lantern|easel|notice_board|signpost|wayfinder|mailbox/.test(id)) return 'prop';
  if (c.tags.includes('building') || /house|shop_seeds|townhall|jeweler|workshop|station|cafe|salon|forge|bar_/.test(id) || (c.w >= 64 && c.h >= 80)) return 'building';
  if (c.tags.some((t) => FLAT.includes(t)) || /weeds|twig|flowerbed|fence_panel/.test(id)) return 'flat';
  return 'prop';
}

export class ObjectShadows {
  readonly root = new Container();
  private readonly statics = new Graphics();
  private readonly painted = new Container();
  private readonly actors = new Graphics();
  private key = '';
  color = 0x1b2612;

  constructor() {
    this.root.addChild(this.painted, this.statics, this.actors);
    this.root.eventMode = 'none';
  }

  /**
   * Пиксельный эллипс: строки целых пикселей, без сглаживания — как нарисованная тень, а не
   * размытое пятно (замечание автора 30.12: «серые кляксы»). Один тон, без двойных слоёв.
   */
  private pxEllipse(g: Graphics, cx: number, cy: number, rx: number, ry: number, color: number, alpha: number): void {
    const x0 = Math.round(cx);
    const y0 = Math.round(cy);
    const R = Math.max(1, Math.round(ry));
    for (let dy = -R; dy <= R; dy++) {
      const t = dy / (ry + 0.5);
      const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)));
      if (half <= 0) continue;
      g.rect(x0 - half, y0 + dy, half * 2, 1).fill({ color, alpha });
    }
  }

  /** Перерисовать тени предметов, если набор изменился (ключ — число и сумма координат). */
  sync(casters: ShadowCaster[], indoor: boolean): void {
    let sum = 0;
    for (const c of casters) sum = (sum + c.x * 31 + c.y * 17 + c.w) % 1e9;
    const key = `${casters.length}|${Math.round(sum)}|${indoor}`;
    if (key === this.key) return;
    this.key = key;
    const g = this.statics.clear();
    for (const c of this.painted.removeChildren()) c.destroy();
    const col = indoor ? 0x2a170e : this.color;
    const A = indoor ? 0.2 : 0.24;
    for (const c of casters) {
      const kind = shadowKind(c);
      if (kind === 'none' || kind === 'flat') continue;
      const { x, y, w } = c;
      if (kind === 'tree') {
        // Под кроной, чуть вправо (свет сверху-слева); не шире ствола-кроны.
        const rx = Math.max(6, Math.min(20, w * 0.3));
        this.pxEllipse(g, x + 2, y - 1, rx, Math.max(2, rx * 0.3), col, A);
      } else if (kind === 'building') {
        // У зданий разный низ рисунка (крыльцо, ступени, пустые поля) — тень по габариту не сходится
        // (замечание автора 30.12), поэтому только нарисованная ГПТ тень (Q52) со смещением света.
        if (c.painted) {
          const sp = new Sprite(c.painted.texture);
          sp.anchor.set(c.painted.anchor[0], c.painted.anchor[1]);
          sp.position.set(Math.round(c.x + c.painted.offset[0]), Math.round(c.y + c.painted.offset[1]));
          sp.alpha = indoor ? 0.3 : 0.36;
          this.painted.addChild(sp);
        }
        continue;
      } else {
        const rx = Math.max(4, Math.min(16, w * 0.36));
        this.pxEllipse(g, x + 1, y - 1, rx, Math.max(1.5, rx * 0.28), col, A);
      }
    }
  }

  /** Тени жителей и животных — каждый кадр (их мало). */
  actorsAt(list: { x: number; y: number }[], indoor: boolean): void {
    const g = this.actors.clear();
    const col = indoor ? 0x2a170e : this.color;
    for (const p of list) this.pxEllipse(g, p.x, p.y - 1, 6, 2, col, 0.24);
  }

  invalidate(): void {
    this.key = '';
  }
}
