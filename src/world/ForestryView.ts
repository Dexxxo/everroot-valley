/**
 * Лесозаготовка на экране: удары по дереву (покачивание, щепки, звук), падение, пень и
 * лежащий ствол, дрова на земле и их подбор. Логика и сохранение — в ForestrySystem; здесь
 * только то, что из состояния выводится, плюс короткие анимации, которые не влияют на итог.
 */
import { Container, Sprite, type Texture } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';
import type { Entity } from '../core/EntityManager';
import { worldCollider } from '../core/EntityManager';
import type { Box } from '../data/types';
import { boxesOverlap, type CollisionSystem } from '../systems/CollisionSystem';
import type { FallDir, ForestrySystem, HitResult, Pickup, TreeState } from '../systems/ForestrySystem';

interface TreeViews {
  entity: Entity;
  stump?: Sprite;
  log?: Sprite;
}

interface Anim {
  sprite: Sprite;
  t: number;
  dur: number;
  kind: 'shake' | 'fall' | 'chip' | 'fade';
  dir?: FallDir;
  baseX: number;
  baseY: number;
  vx?: number;
  vy?: number;
  done?: () => void;
}

export interface ForestryHost {
  readonly assets: AssetManager;
  readonly objectLayer: Container;
  readonly entityViews: Map<string, Sprite>;
  collisions(): CollisionSystem;
  invalidateNav(): void;
  season(): string;
  seasonIndex(): number;
  playSfx(id: string): void;
  /** Можно ли положить ствол на это место (карта, зоны переходов, грядки, NPC, герой). */
  freeForLog(box: Box, ownId: string): boolean;
  /** Ствол разрублен — одно дерево расчищено (задания). */
  onLogCleared(): void;
}

export class ForestryView {
  private trees = new Map<string, TreeViews>();
  private pickupViews = new Map<string, Sprite>();
  private anims: Anim[] = [];
  /** Деревья в анимации падения: удары по ним не принимаются. */
  private falling = new Set<string>();
  private mapId = '';

  constructor(
    private readonly forestry: ForestrySystem,
    private readonly host: ForestryHost,
  ) {}

  assetIds(): string[] {
    return [this.forestry.config.atlas];
  }

  private frame(i: number): Texture {
    return this.host.assets.frames(this.forestry.config.atlas)[i];
  }

  private sprite(frame: number, x: number, y: number, z = y): Sprite {
    const s = new Sprite(this.frame(frame));
    s.anchor.set(0.5, 1);
    s.position.set(Math.round(x), Math.round(y));
    s.zIndex = z;
    this.host.objectLayer.addChild(s);
    return s;
  }

  clear(): void {
    for (const t of this.trees.values()) {
      t.stump?.destroy();
      t.log?.destroy();
    }
    for (const p of this.pickupViews.values()) p.destroy();
    for (const a of this.anims) if (a.kind === 'chip') a.sprite.destroy();
    this.trees.clear();
    this.pickupViews.clear();
    this.anims = [];
    this.falling.clear();
  }

  /** После расстановки объектов карты: повал. деревья — пнём и стволом вместо стоящего дерева. */
  rebuild(mapId: string, entities: Entity[]): void {
    this.clear();
    this.mapId = mapId;
    for (const e of entities) {
      if (!this.forestry.isChoppable(e.def.id, mapId)) continue;
      const st = this.forestry.state(e.id, e.def.id);
      this.trees.set(e.id, { entity: e });
      if (st.felled) this.showFelled(e, st, false);
    }
    for (const p of this.forestry.pickups(mapId)) this.showPickup(p);
  }

  /** Пень и ствол (с коллизиями); стоящее дерево и его коллизия убираются. */
  private showFelled(e: Entity, st: TreeState, invalidate: boolean): void {
    const sp = this.forestry.species(e.def.id)!;
    const tv = this.trees.get(e.id)!;
    const col = this.host.collisions();
    const view = this.host.entityViews.get(e.id);
    if (view) {
      view.destroy();
      this.host.entityViews.delete(e.id);
    }
    col.removeStatic(e.id);
    const winter = (st.season ?? this.host.season()) === 'winter';
    if (st.stump && !st.stump.cleared && !tv.stump) {
      tv.stump = this.sprite(winter ? sp.frames.winterStump : sp.frames.stump, e.x, e.y + 2, e.y);
      col.addStatic(`${e.id}#stump`, this.forestry.stumpBox(e.x, e.y));
    }
    if (st.log && !st.log.cleared && !tv.log) {
      const vertical = st.dir === 'up' || st.dir === 'down';
      const fr = winter ? (vertical ? this.forestry.config.frames.winterVertical : this.forestry.config.frames.winterHorizontal) : vertical ? sp.frames.vertical : sp.frames.horizontal;
      tv.log = this.sprite(fr, st.log.x, st.log.y + 2, st.log.y);
      if (st.dir === 'left') tv.log.scale.x = -1;
      col.addStatic(`${e.id}#log`, st.log.box);
    }
    if (invalidate) this.host.invalidateNav();
  }

  private showPickup(p: Pickup): void {
    if (this.pickupViews.has(p.id)) return;
    const s = this.sprite(this.forestry.config.frames.woodPickup, p.x, p.y + 2, p.y - 1);
    this.pickupViews.set(p.id, s);
  }

  /** Есть ли повал. дерево/пень/ствол/дрова — для отладки и тестов. */
  debug(): { trees: string[]; logs: string[]; stumps: string[]; pickups: string[]; falling: string[] } {
    const t = [...this.trees.values()];
    return {
      trees: t.filter((x) => this.host.entityViews.has(x.entity.id)).map((x) => x.entity.id),
      logs: t.filter((x) => x.log).map((x) => x.entity.id),
      stumps: t.filter((x) => x.stump).map((x) => x.entity.id),
      pickups: [...this.pickupViews.keys()],
      falling: [...this.falling],
    };
  }

  /**
   * Удар топора по области перед героем. Возвращает true, если цель — дерево, пень или
   * ствол жизненного цикла (тогда обычная расчистка не вызывается).
   */
  hit(front: Box, playerDir: 'left' | 'right' | 'up' | 'down', playerBox: Box): boolean {
    const col = this.host.collisions();
    void col;
    // Сначала ствол и пень (лежат ниже кроны), затем стоящее дерево.
    for (const tv of this.trees.values()) {
      const e = tv.entity;
      if (this.falling.has(e.id)) continue;
      const st = this.forestry.state(e.id, e.def.id);
      if (!st.felled) continue;
      if (tv.log && st.log && boxesOverlap(st.log.box, front)) return this.applyPart(tv, 'log'), true;
      if (tv.stump && boxesOverlap(this.forestry.stumpBox(e.x, e.y), front)) return this.applyPart(tv, 'stump'), true;
    }
    for (const tv of this.trees.values()) {
      const e = tv.entity;
      const st = this.forestry.state(e.id, e.def.id);
      if (st.felled) continue;
      const box = worldCollider(e) ?? { x: e.x - 6, y: e.y - 6, w: 12, h: 6 };
      if (!boxesOverlap(box, front)) continue;
      if (this.falling.has(e.id)) return true; // уже падает — удар уходит в пустоту
      const r = this.forestry.hitTree(e.id, e.def.id, e.x, e.y, () => this.chooseDir(e, playerDir, playerBox), this.host.season());
      this.feedback(e.x, e.y - 18, tv, r);
      return true;
    }
    return false;
  }

  /** Направление падения: от героя, затем вбок, затем к герою (если не задевает его); иначе — на месте. */
  private chooseDir(e: Entity, playerDir: 'left' | 'right' | 'up' | 'down', playerBox: Box): FallDir {
    const side: Record<string, FallDir[]> = {
      right: ['right', 'down', 'up', 'left'],
      left: ['left', 'down', 'up', 'right'],
      up: ['up', 'right', 'left', 'down'],
      down: ['down', 'right', 'left', 'up'],
    };
    for (const d of side[playerDir]) {
      const p = this.forestry.logPlacement(e.x, e.y, d);
      if (boxesOverlap(p.box, playerBox)) continue;
      if (this.host.freeForLog(p.box, e.id)) return d;
    }
    return 'collapse';
  }

  private applyPart(tv: TreeViews, part: 'log' | 'stump'): void {
    const e = tv.entity;
    const r = this.forestry.hitPart(e.id, e.def.id, part, e.x, e.y, this.mapId);
    const st = this.forestry.state(e.id, e.def.id);
    const sprite = part === 'log' ? tv.log : tv.stump;
    const at = part === 'log' && st.log ? { x: st.log.x, y: st.log.y - 6 } : { x: e.x, y: e.y - 8 };
    this.chips(at.x, at.y);
    this.host.playSfx('sfx.tool_chop');
    if (r.kind === 'damaged' && sprite) this.shake(sprite, 2);
    if (r.kind === 'cleared' && sprite) {
      // Ствол/пень не исчезает мгновенно: короткое растворение, дрова уже на земле.
      if (part === 'log') tv.log = undefined;
      else tv.stump = undefined;
      this.host.collisions().removeStatic(`${e.id}#${part}`);
      this.host.invalidateNav();
      this.anims.push({ sprite, t: 0, dur: 0.25, kind: 'fade', baseX: sprite.x, baseY: sprite.y, done: () => sprite.destroy() });
      this.showPickup(r.pickup);
      if (part === 'log') this.host.onLogCleared();
    }
  }

  private feedback(x: number, y: number, tv: TreeViews, r: HitResult): void {
    const view = this.host.entityViews.get(tv.entity.id);
    this.chips(x, y);
    this.host.playSfx('sfx.tool_chop');
    if (r.kind === 'damaged' && view) this.shake(view, 2.5);
    if (r.kind === 'felled' && view) {
      // Логически дерево уже лежит; анимация падения — от стоящего рисунка.
      const e = tv.entity;
      this.falling.add(e.id);
      this.host.collisions().removeStatic(e.id);
      this.anims.push({
        sprite: view,
        t: 0,
        dur: this.forestry.config.fallDurationMs / 1000,
        kind: 'fall',
        dir: r.dir,
        baseX: e.x,
        baseY: e.y,
        done: () => {
          this.falling.delete(e.id);
          this.showFelled(e, this.forestry.state(e.id, e.def.id), true);
          this.chips(e.x, e.y - 4, 6);
        },
      });
    }
  }

  private shake(sprite: Sprite, amp: number): void {
    if (this.anims.some((a) => a.sprite === sprite && a.kind === 'shake')) return;
    this.anims.push({ sprite, t: 0, dur: 0.28, kind: 'shake', baseX: sprite.x, baseY: sprite.y, vx: amp });
  }

  private chips(x: number, y: number, n = 4): void {
    for (let i = 0; i < n; i++) {
      const s = this.sprite(this.forestry.config.frames.woodChips, x, y + 16, y + 40);
      s.scale.set(0.5);
      this.anims.push({ sprite: s, t: 0, dur: 0.4, kind: 'chip', baseX: x, baseY: y + 16, vx: (Math.random() - 0.5) * 70, vy: -40 - Math.random() * 40 });
    }
  }

  update(dt: number, player: { x: number; y: number }, collect: (p: Pickup) => void): void {
    for (const a of [...this.anims]) {
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      if (a.sprite.destroyed) {
        this.anims.splice(this.anims.indexOf(a), 1);
        continue;
      }
      if (a.kind === 'shake') a.sprite.x = a.baseX + Math.sin(a.t * 60) * (a.vx ?? 2) * (1 - k);
      if (a.kind === 'chip') {
        a.sprite.x += (a.vx ?? 0) * dt;
        a.vy = (a.vy ?? 0) + 260 * dt;
        a.sprite.y += a.vy * dt;
        a.sprite.alpha = 1 - k;
      }
      if (a.kind === 'fade') a.sprite.alpha = 1 - k;
      if (a.kind === 'fall') {
        const ease = k * k; // ускоряется к земле
        if (a.dir === 'left' || a.dir === 'right') a.sprite.rotation = (a.dir === 'right' ? 1 : -1) * ease * (Math.PI / 2);
        else if (a.dir === 'down') a.sprite.scale.y = 1 - ease * 0.85;
        else if (a.dir === 'up') {
          a.sprite.scale.y = 1 - ease * 0.6;
          a.sprite.alpha = 1 - ease * 0.3;
        } else a.sprite.scale.y = 1 - ease * 0.7;
      }
      if (k >= 1) {
        this.anims.splice(this.anims.indexOf(a), 1);
        if (a.kind === 'shake') a.sprite.x = a.baseX;
        if (a.kind === 'chip') a.sprite.destroy();
        a.done?.();
      }
    }
    // Подбор: подойти к дровам.
    for (const [id, s] of this.pickupViews) {
      if (Math.abs(s.x - player.x) > 12 || Math.abs(s.y - 2 - player.y) > 10) continue;
      const p = this.forestry.pickups(this.mapId).find((x) => x.id === id);
      if (!p) {
        s.destroy();
        this.pickupViews.delete(id);
        continue;
      }
      collect(p);
      if (!this.forestry.pickups(this.mapId).some((x) => x.id === id)) {
        s.destroy();
        this.pickupViews.delete(id);
      }
    }
  }
}
