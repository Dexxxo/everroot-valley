/**
 * Объекты мира на экране: удары (покачивание, осколки, звук), падение дерева, пень и ствол,
 * трещины и осыпь камней, стерня сорняков, предметы на земле и их подбор. Логика и
 * сохранение — в WorldObjectLifecycle; здесь только вывод из состояния и короткие анимации,
 * которые не влияют на итог.
 */
import { Container, Sprite, type Texture } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';
import type { Entity } from '../core/EntityManager';
import { worldCollider } from '../core/EntityManager';
import type { Box } from '../data/types';
import { boxesOverlap, type CollisionSystem } from '../systems/CollisionSystem';
import type { FallDir, WorldObjectLifecycle, HitResult, Pickup, TreeState } from '../systems/WorldObjectLifecycle';

interface TreeViews {
  entity: Entity;
  stump?: Sprite;
  log?: Sprite;
}

interface Anim {
  sprite: Sprite;
  t: number;
  dur: number;
  kind: 'shake' | 'fall' | 'chip' | 'fade' | 'flash' | 'drop';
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
  /** Объект расчищен (ствол дерева разрублен, камень разбит, сорняк срезан) — задания. */
  onCleared(): void;
  today(): number;
  /** Иконка предмета (для находок на земле). */
  itemIcon?(item: string): string | undefined;
}

export class WorldObjectView {
  private trees = new Map<string, TreeViews>();
  private pickupViews = new Map<string, Sprite>();
  private anims: Anim[] = [];
  /** Деревья в анимации падения: удары по ним не принимаются. */
  private falling = new Set<string>();
  private mapId = '';

  constructor(
    private readonly forestry: WorldObjectLifecycle,
    private readonly host: ForestryHost,
  ) {}

  /** Камни и сорняки на карте: ещё стоящие объекты (вид меняется по ударам). */
  private resources = new Map<string, Entity>();
  private stubbleViews = new Map<string, Sprite>();
  /** Разрушаются (осыпь): коллизия снимается по окончании короткой анимации. */
  private breaking = new Set<string>();
  /** Только что выпавшие предметы: подбираются после короткой паузы, чтобы их было видно. */
  private fresh = new Map<string, number>();
  private clock = 0;

  assetIds(): string[] {
    return [this.forestry.config.atlas, ...(this.forestry.config.resources ? [this.forestry.config.resources.atlas] : [])];
  }

  private frame(i: number, atlas = this.forestry.config.atlas): Texture {
    return this.host.assets.frames(atlas)[i];
  }

  private sprite(frame: number, x: number, y: number, z = y, atlas = this.forestry.config.atlas): Sprite {
    const s = new Sprite(this.frame(frame, atlas));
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
    for (const p of this.stubbleViews.values()) p.destroy();
    for (const a of this.anims) if (a.kind === 'chip' || a.kind === 'fade' || a.kind === 'drop') a.sprite.destroy();
    this.trees.clear();
    this.resources.clear();
    this.stubbleViews.clear();
    this.breaking.clear();
    this.fresh.clear();
    this.pickupViews.clear();
    this.anims = [];
    this.falling.clear();
  }

  /** После расстановки объектов карты: повал. деревья — пнём и стволом вместо стоящего дерева. */
  rebuild(mapId: string, entities: Entity[]): void {
    this.clear();
    this.mapId = mapId;
    for (const e of entities) {
      // Сейвы промежуточной версии 06.6 (data.resource) переводятся в общий формат один раз.
      if (this.forestry.adoptLegacy(e.id, e.def.id, e.x, e.y, mapId)) {
        this.host.entityViews.get(e.id)?.destroy();
        this.host.entityViews.delete(e.id);
        this.host.collisions().removeStatic(e.id);
        this.host.invalidateNav();
        continue;
      }
      if (this.forestry.isResource(e.def.id, mapId)) {
        this.resources.set(e.id, e);
        this.showDamage(e, false);
        continue;
      }
      if (!this.forestry.isChoppable(e.def.id, mapId)) continue;
      const st = this.forestry.state(e.id, e.def.id);
      this.trees.set(e.id, { entity: e });
      if (st.felled) {
        this.forestry.fitLog(e.id, e.def.id, e.x, e.y);
        this.showFelled(e, this.forestry.state(e.id, e.def.id), false);
      }
    }
    for (const p of this.forestry.pickups(mapId)) this.showPickup(p);
    for (const st of this.forestry.stubble(mapId, this.host.today())) {
      const res = this.forestry.config.resources!;
      this.stubbleViews.set(st.id, this.sprite(st.frame, st.x, st.y + 2, st.y - 4, res.atlas));
    }
  }

  /** Add a newly planted/regrown entity without resetting other animations and pickups. */
  registerRenewed(e: Entity): void {
    if (this.forestry.isChoppable(e.def.id, this.mapId)) this.trees.set(e.id, { entity: e });
    else if (this.forestry.isResource(e.def.id, this.mapId)) this.resources.set(e.id, e);
  }

  /** Камень с трещинами: кадр по числу полученных ударов (целый — прежний рисунок). */
  private showDamage(e: Entity, flash: boolean): void {
    const kind = this.forestry.resourceKind(e.def.id);
    const view = this.host.entityViews.get(e.id);
    const hits = this.forestry.hits(e.id);
    if (!kind || !view || !hits || !kind.damageFrames) return;
    const res = this.forestry.config.resources!;
    const fr = kind.damageFrames[Math.min(hits, kind.damageFrames.length) - 1];
    const apply = () => {
      if (view.destroyed) return;
      view.texture = this.frame(fr, res.atlas);
      view.anchor.set(0.5, 1);
      view.width = 32;
      view.height = 32;
      view.y = e.y + 2;
    };
    if (flash && kind.impactFrame !== undefined && hits === 1) {
      view.texture = this.frame(kind.impactFrame, res.atlas);
      view.anchor.set(0.5, 1);
      view.width = 32;
      view.height = 32;
      view.y = e.y + 2;
      this.anims.push({ sprite: view, t: 0, dur: 0.12, kind: 'flash', baseX: view.x, baseY: view.y, done: apply });
    } else apply();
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
      const k = this.forestry.config.partScale ?? 1;
      tv.stump = this.sprite(winter ? sp.frames.winterStump : sp.frames.stump, e.x, e.y + Math.round(2 * k), e.y);
      tv.stump.scale.set(k);
      col.addStatic(`${e.id}#stump`, this.forestry.stumpBox(e.x, e.y));
    }
    if (st.log && !st.log.cleared && !tv.log) {
      const vertical = st.dir === 'up' || st.dir === 'down';
      const fr = winter ? (vertical ? this.forestry.config.frames.winterVertical : this.forestry.config.frames.winterHorizontal) : vertical ? sp.frames.vertical : sp.frames.horizontal;
      const k = this.forestry.config.partScale ?? 1;
      tv.log = this.sprite(fr, st.log.x, st.log.y + Math.round(2 * k), st.log.y);
      tv.log.scale.set(st.dir === 'left' ? -k : k, k);
      col.addStatic(`${e.id}#log`, st.log.box);
    }
    if (invalidate) this.host.invalidateNav();
  }

  private showPickup(p: Pickup, bounce = false): void {
    if (this.pickupViews.has(p.id)) return;
    const res = this.forestry.config.resources;
    const fr = res?.pickupFrames[p.item];
    const sapling = this.forestry.plantingSpecies(p.item);
    // 0.7.13: находки леса лежат на земле своей иконкой.
    const forage = p.id.startsWith('forage|') ? this.host.itemIcon?.(p.item) : undefined;
    const s = forage ? this.sprite(0, p.x, p.y + 2, p.y - 1, forage) : sapling ? this.sprite(0, p.x, p.y + 2, p.y - 1, p.item) :
      fr !== undefined ? this.sprite(fr, p.x, p.y + 2, p.y - 1, res!.atlas) : this.sprite(this.forestry.config.frames.woodPickup, p.x, p.y + 2, p.y - 1);
    if (fr !== undefined) s.scale.set(0.75);
    else if (!sapling) s.scale.set(this.forestry.config.partScale ?? 1); // дрова — того же масштаба, что бревно
    this.pickupViews.set(p.id, s);
    // Падение на землю — только вид: предмет уже лежит в состоянии мира.
    if (bounce) {
      this.anims.push({ sprite: s, t: 0, dur: 0.35, kind: 'drop', baseX: s.x, baseY: s.y });
      this.fresh.set(p.id, this.clock + 0.6);
    }
  }

  /** Есть ли повал. дерево/пень/ствол/дрова — для отладки и тестов. */
  debug(): { trees: string[]; logs: string[]; stumps: string[]; pickups: string[]; falling: string[]; resources: string[]; stubble: string[] } {
    const t = [...this.trees.values()];
    return {
      trees: t.filter((x) => this.host.entityViews.has(x.entity.id)).map((x) => x.entity.id),
      logs: t.filter((x) => x.log).map((x) => x.entity.id),
      stumps: t.filter((x) => x.stump).map((x) => x.entity.id),
      pickups: [...this.pickupViews.keys()],
      falling: [...this.falling],
      resources: [...this.resources.keys()],
      stubble: [...this.stubbleViews.keys()],
    };
  }

  /**
   * Удар топора по области перед героем. Возвращает true, если цель — дерево, пень или
   * ствол жизненного цикла (тогда обычная расчистка не вызывается).
   */
  /** Сила текущего удара (улучшенный инструмент снимает больше прочности). */
  private power = 1;
  /** Точка контакта последнего попадания (для эффекта удара в сцене). */
  lastContact: { x: number; y: number } | null = null;

  /**
   * Удар инструмента. Цель выбирается среди всех подходящих в зоне удара — ближайшая к
   * центру зоны по точке контакта (основание ствола, середина бревна, пень, камень), крона не
   * в счёт. Падающее дерево и рассыпающийся камень — не цель: удар считается промахом.
   * Возвращает true при попадании; точка контакта — в lastContact.
   */
  hit(front: Box, playerDir: 'left' | 'right' | 'up' | 'down', playerBox: Box, targets: string[] = ['choppable'], power = 1): boolean {
    this.power = power;
    this.lastContact = null;
    const cx = front.x + front.w / 2;
    const cy = front.y + front.h / 2;
    const cands: { d: number; at: { x: number; y: number }; run: () => void }[] = [];
    const add = (box: Box, at: { x: number; y: number }, run: () => void) => {
      if (boxesOverlap(box, front)) cands.push({ d: Math.hypot(at.x - cx, at.y - cy), at, run });
    };
    // Камни и сорняки: тот же модуль; инструмент выбирает по тегам объекта.
    for (const e of this.resources.values()) {
      if (!(e.def.tags ?? []).some((tg) => targets.includes(tg)) || this.breaking.has(e.id)) continue;
      add(worldCollider(e) ?? { x: e.x - 6, y: e.y - 6, w: 12, h: 6 }, { x: e.x, y: e.y - 5 }, () => this.applyResource(e));
    }
    if (targets.includes('choppable')) {
      for (const tv of this.trees.values()) {
        const e = tv.entity;
        if (this.falling.has(e.id)) continue;
        const st = this.forestry.state(e.id, e.def.id);
        if (st.felled) {
          if (tv.log && st.log) {
            const lb = st.log.box;
            add(lb, { x: lb.x + lb.w / 2, y: lb.y + lb.h / 2 }, () => this.applyPart(tv, 'log'));
          }
          if (tv.stump) add(this.forestry.stumpBox(e.x, e.y), { x: e.x, y: e.y - 4 }, () => this.applyPart(tv, 'stump'));
          continue;
        }
        add(worldCollider(e) ?? { x: e.x - 6, y: e.y - 6, w: 12, h: 6 }, { x: e.x, y: e.y - 8 }, () => this.chopStanding(tv, playerDir, playerBox));
      }
    }
    if (!cands.length) return false;
    cands.sort((p, q) => p.d - q.d);
    this.lastContact = cands[0].at;
    cands[0].run();
    return true;
  }

  private chopStanding(tv: TreeViews, playerDir: 'left' | 'right' | 'up' | 'down', playerBox: Box): void {
    const e = tv.entity;
    if (this.forestry.growthStage(e.id, this.host.today()) !== 'mature') {
      const pickup = this.forestry.removeYoung(e.id, this.host.today());
      if (pickup) {
        this.trees.delete(e.id);
        this.host.entityViews.get(e.id)?.destroy();
        this.host.entityViews.delete(e.id);
        this.host.collisions().removeStatic(e.id);
        this.host.invalidateNav();
        this.showPickup(pickup, true);
        this.host.playSfx('sfx.tool_chop');
      }
      return;
    }
    const r = this.forestry.hitTree(e.id, e.def.id, e.x, e.y, () => this.chooseDir(e, playerDir, playerBox), this.host.season(), this.host.today(), this.power);
    this.feedback(e.x, e.y - 18, tv, r);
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

  private applyResource(e: Entity): void {
    const kind = this.forestry.resourceKind(e.def.id)!;
    const res = this.forestry.config.resources!;
    const r = this.forestry.hitResource(e.id, e.def.id, e.x, e.y, this.mapId, this.host.seasonIndex(), this.host.today(), this.power);
    const view = this.host.entityViews.get(e.id);
    this.host.playSfx(kind.sfx);
    this.chips(e.x, e.y - 8, 4, res.atlas, res.chipFrame);
    if (r.kind === 'damaged') {
      if (view) this.shake(view, 1.5);
      this.showDamage(e, true);
      return;
    }
    if (r.kind !== 'broken') return;
    if (!r.stubble) this.host.playSfx('sfx.rock_break');
    this.resources.delete(e.id);
    this.host.entityViews.delete(e.id);
    this.host.onCleared();
    for (const p of r.pickups) this.showPickup(p, true);
    if (r.stubble) {
      // Сорняк: сразу стерня по сезону, коллизии больше нет.
      view?.destroy();
      this.host.collisions().removeStatic(e.id);
      this.host.invalidateNav();
      this.stubbleViews.set(e.id, this.sprite(r.stubble.frame, e.x, e.y + 2, e.y - 4, res.atlas));
      return;
    }
    // Камень: короткая осыпь, проход открывается по её окончании.
    this.breaking.add(e.id);
    const finish = () => {
      this.breaking.delete(e.id);
      this.host.collisions().removeStatic(e.id);
      this.host.invalidateNav();
    };
    if (view && kind.rubbleFrame !== undefined) {
      view.texture = this.frame(kind.rubbleFrame, res.atlas);
      view.anchor.set(0.5, 1);
      view.width = 32;
      view.height = 32;
      view.y = e.y + 2;
      this.anims.push({ sprite: view, t: 0, dur: 0.3, kind: 'fade', baseX: view.x, baseY: view.y, done: finish });
    } else {
      view?.destroy();
      finish();
    }
  }

  private applyPart(tv: TreeViews, part: 'log' | 'stump'): void {
    const e = tv.entity;
    const r = this.forestry.hitPart(e.id, e.def.id, part, e.x, e.y, this.mapId, this.power);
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
      this.anims.push({ sprite, t: 0, dur: 0.25, kind: 'fade', baseX: sprite.x, baseY: sprite.y });
      this.showPickup(r.pickup);
      for (const p of r.extraPickups ?? []) this.showPickup(p, true);
      if (part === 'log') this.host.onCleared();
    }
  }

  private feedback(x: number, y: number, tv: TreeViews, r: HitResult): void {
    const view = this.host.entityViews.get(tv.entity.id);
    this.chips(x, y);
    this.host.playSfx('sfx.tool_chop');
    if (r.kind === 'damaged' && view) this.shake(view, 2.5);
    if (r.kind === 'felled' && view) {
      const thud = this.forestry.config.fallDurationMs * 0.8;
      setTimeout(() => this.host.playSfx('sfx.tree_fall'), thud);
      // Логически дерево уже лежит; анимация падения — от стоящего рисунка.
      const e = tv.entity;
      this.falling.add(e.id);
      // P0: место падения занято с первого кадра — пень и будущий ствол уже коллайдеры,
      // герой не вбежит под падающее дерево и не застрянет в бревне.
      const col = this.host.collisions();
      col.removeStatic(e.id);
      const st = this.forestry.state(e.id, e.def.id);
      col.addStatic(`${e.id}#stump`, this.forestry.stumpBox(e.x, e.y));
      if (st.log && !st.log.cleared) col.addStatic(`${e.id}#log`, st.log.box);
      this.host.invalidateNav();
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

  private chips(x: number, y: number, n = 4, atlas = this.forestry.config.atlas, frame = this.forestry.config.frames.woodChips): void {
    for (let i = 0; i < n; i++) {
      const s = this.sprite(frame, x, y + 16, y + 40, atlas);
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
      if (a.kind === 'drop') a.sprite.y = a.baseY - Math.sin(k * Math.PI) * 6;
      if (a.kind === 'fall') {
        const ease = k * k; // ускоряется к земле
        // Вбок — поворот вокруг основания. Вверх, вниз и оседание — без сплющивания рисунка
        // (P0): лёгкий наклон и опускание, во второй половине крона растворяется над лежащим
        // стволом. Отдельные рисованные фазы заменят это, когда будут готовы.
        if (a.dir === 'left' || a.dir === 'right') a.sprite.rotation = (a.dir === 'right' ? 1 : -1) * ease * (Math.PI / 2);
        else {
          const tilt = a.dir === 'down' ? 0.18 : a.dir === 'up' ? -0.18 : 0.08;
          a.sprite.rotation = tilt * ease;
          a.sprite.y = a.baseY + (a.dir === 'up' ? -4 : 6) * ease;
          a.sprite.alpha = k < 0.45 ? 1 : Math.max(0, 1 - (k - 0.45) / 0.55);
        }
      }
      if (k >= 1) {
        this.anims.splice(this.anims.indexOf(a), 1);
        if (a.kind === 'shake') a.sprite.x = a.baseX;
        if (a.kind === 'drop') a.sprite.y = a.baseY;
        a.done?.();
        if (a.kind === 'chip' || a.kind === 'fade') a.sprite.destroy();
      }
    }
    // Подбор: подойти к предмету на земле.
    this.clock += dt;
    for (const [id, s] of this.pickupViews) {
      if ((this.fresh.get(id) ?? 0) > this.clock) continue;
      if (Math.abs(s.x - player.x) > 12 || Math.abs(s.y - 2 - player.y) > 10) continue;
      const p = this.forestry.pickups(this.mapId).find((x) => x.id === id);
      if (!p) {
        s.destroy();
        this.pickupViews.delete(id);
        continue;
      }
      collect(p);
      this.host.playSfx('sfx.pickup');
      if (!this.forestry.pickups(this.mapId).some((x) => x.id === id)) {
        s.destroy();
        this.pickupViews.delete(id);
      }
    }
  }
}
