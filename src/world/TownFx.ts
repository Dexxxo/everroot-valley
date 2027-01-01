/**
 * 0.7.24: живые мелочи города (Visual Pass R2, PR #45): пятно света под фонарями (ГПТ Q54)
 * и дым из труб (ГПТ Q58).
 *
 * Свет: кадры 0–1–2–3 по ~210 мс, центр (32,16) у основания фонаря, видимость — по темноте
 * (как окна), обычное смешивание, без выбеливания. Слой не затемняется ночным тоном.
 * Дым: отдельные клубы из точки трубы, кадры 0–5 по ~150 мс, следующий — с задержкой.
 * Только у жилых домов и в часы, когда топят: утро и вечер, зимой весь день. Пустые дома A/B
 * без дыма; кузня по лору почти без дыма.
 */
import { AnimatedSprite, Container, Sprite, type Texture } from 'pixi.js';

/** Точки труб в кадре рисунка (px от левого верхнего угла кадра). */
export const CHIMNEYS: Record<string, [number, number][]> = {
  'entity.house_thomas': [[69, 28]],
  'entity.shop_seeds': [[32, 16]],
  'entity.house_olden': [[23, 11]],
  'entity.cafe_sun': [[44, 3]],
  'entity.bar_bell': [[29, 4]],
};

interface Puff {
  sprite: Sprite;
  t: number;
}

interface Stack {
  x: number;
  y: number;
  next: number;
}

export class TownFx {
  /** Не затемняется ночным тоном: свет фонарей. */
  readonly glowRoot = new Container();
  /** Затемняется вместе с миром: дым. */
  readonly smokeRoot = new Container();
  private pools: AnimatedSprite[] = [];
  private clock = 0;
  private stacks: Stack[] = [];
  private puffs: Puff[] = [];
  private smokeFrames: Texture[] = [];

  constructor() {
    this.glowRoot.eventMode = 'none';
    this.smokeRoot.eventMode = 'none';
  }

  rebuild(opts: {
    lanterns: { x: number; y: number }[];
    lightFrames: Texture[] | null;
    chimneys: { x: number; y: number }[];
    smokeFrames: Texture[] | null;
  }): void {
    for (const p of this.pools) p.destroy();
    this.pools = [];
    for (const p of this.puffs) p.sprite.destroy();
    this.puffs = [];
    this.stacks = [];
    if (opts.lightFrames?.length) {
      for (const [i, l] of opts.lanterns.entries()) {
        const a = new AnimatedSprite(opts.lightFrames);
        a.anchor.set(0.5, 0.5);
        a.position.set(Math.round(l.x), Math.round(l.y - 2));
        // 0.7.28 (ревью ГПТ): фонари не в такт — своя скорость (±20 %) и свой начальный кадр.
        const h = ((Math.round(l.x) * 73856093) ^ (Math.round(l.y) * 19349663)) >>> 0;
        a.animationSpeed = (1 / 12.6) * (0.8 + (h % 41) / 100);
        a.gotoAndPlay((i + h) % 4);
        a.alpha = 0;
        this.glowRoot.addChild(a);
        this.pools.push(a);
      }
    }
    this.smokeFrames = opts.smokeFrames ?? [];
    if (this.smokeFrames.length) this.stacks = opts.chimneys.map((c, i) => ({ x: Math.round(c.x), y: Math.round(c.y), next: (i * 0.7) % 2.2 }));
  }

  update(dt: number, darkness: number, smoking: boolean): void {
    const a = Math.min(1, Math.max(0, (darkness - 0.15) / 0.5)) * 0.9;
    this.clock += dt;
    // Лёгкое дыхание света у каждого фонаря со своей фазой (±6 %), без общего мигания.
    for (const [i, p] of this.pools.entries()) p.alpha = a * (0.94 + 0.06 * Math.sin(this.clock * (1.3 + (i % 5) * 0.17) + i * 2.1));
    if (!this.smokeFrames.length) return;
    if (smoking) {
      for (const s of this.stacks) {
        s.next -= dt;
        if (s.next > 0) continue;
        s.next = 0.9 + ((s.x * 7 + s.y) % 5) * 0.12;
        const sp = new Sprite(this.smokeFrames[0]);
        sp.anchor.set(8 / 16, 15 / 16);
        sp.position.set(s.x, s.y);
        this.smokeRoot.addChild(sp);
        this.puffs.push({ sprite: sp, t: 0 });
      }
    }
    const FRAME = 0.15;
    for (const p of this.puffs) {
      p.t += dt;
      const f = Math.floor(p.t / FRAME);
      if (f >= this.smokeFrames.length) {
        p.sprite.destroy();
        continue;
      }
      p.sprite.texture = this.smokeFrames[f];
      // Клуб поднимается на 1 px за кадр анимации и чуть сносится ветром — целые пиксели.
      p.sprite.y = Math.round(p.sprite.y - (f > 0 && p.t % FRAME < dt ? 1 : 0));
    }
    this.puffs = this.puffs.filter((p) => !p.sprite.destroyed);
  }
}
