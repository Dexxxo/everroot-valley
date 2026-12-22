import { Sprite, type Container } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';
import { worldCollider, type Entity } from '../core/EntityManager';
import type { WorldState } from '../core/WorldState';
import type { Box } from '../data/types';
import { boxesOverlap, type CollisionSystem } from '../systems/CollisionSystem';
import {
  activeParts, collectResourceDrop, hitResource, isTree, resourceKind, resourceTool,
  restoreResource, rockFrame, treePartFrame,
  type ResourcePart, type ResourcePoint, type ResourceState,
} from '../systems/ResourceLifecycle';

export const RESOURCE_ASSETS = ['veg.tree_lifecycle', 'veg.rock_weed_lifecycle'];
const TREE = RESOURCE_ASSETS[0];
const ROCK = RESOURCE_ASSETS[1];
interface Entry {
  entity: Entity;
  root: Sprite;
  state: ResourceState;
  children: Sprite[];
  /** Cosmetic animation only; permanent transition is already saved. */
  motion?: { elapsed: number; duration: number; falling: boolean; sign: number };
}
interface Host {
  assets: AssetManager;
  layer: Container;
  collision: CollisionSystem;
  world: WorldState;
  season: () => number;
  navChanged: () => void;
  addItem: (item: string, quantity: number) => number;
  collected: (item: string, quantity: number) => void;
  bonusRoll: (id: string) => number;
  cleared: () => void;
}
type HitOutcome = { sound: string; point: ResourcePoint } | null;

/** Runtime views are rebuilt from the durable root record every time a map is entered. */
export class ResourceField {
  private entries = new Map<string, Entry>();
  constructor(private readonly h: Host) {}

  register(entity: Entity, root: Sprite): void {
    const kind = resourceKind(entity.def.id);
    // The town's landscaping is not harvestable. Future maps can opt in explicitly.
    if (!kind || entity.mapId !== 'map.farm') return;
    const state = restoreResource(kind, this.h.world.getEntityOverride(entity.id)?.data?.resource);
    const e = { entity, root, state, children: [] };
    this.entries.set(entity.id, e);
    this.syncCollision(e);
    this.render(e);
  }
  isStanding(id: string): boolean {
    const e = this.entries.get(id);
    return !e || e.state.hp > 0;
  }
  destroy(): void {
    for (const e of this.entries.values()) for (const sp of e.children) sp.destroy();
    this.entries.clear();
  }
  private save(e: Entry): void {
    this.h.world.updateEntity(e.entity.id, { data: { resource: e.state } });
  }
  private partBox(e: Entry, part: ResourcePart): Box {
    if (part === 'root') return worldCollider(e.entity) ?? { x: e.entity.x - 6, y: e.entity.y - 6, w: 12, h: 6 };
    if (part === 'stump') return { x: e.entity.x - 7, y: e.entity.y - 8, w: 14, h: 8 };
    const p = e.state.log!;
    return p.vertical ? { x: p.x - 7, y: p.y - 28, w: 14, h: 28 } : { x: p.x - 21, y: p.y - 12, w: 42, h: 12 };
  }
  private syncCollision(e: Entry): void {
    const { collision } = this.h;
    collision.removeStatic(e.entity.id);
    if (e.state.hp > 0) {
      const box = worldCollider(e.entity);
      if (box) collision.addStatic(e.entity.id, box);
    } else if (e.state.stumpHp > 0) collision.addStatic(e.entity.id, this.partBox(e, 'stump'));
    // Logs are deliberately traversable: falling must never trap the player or block a path.
    this.h.navChanged();
  }
  private addSprite(e: Entry, asset: string, frame: number, point: ResourcePoint, size?: number): Sprite {
    const sp = new Sprite(this.h.assets.frames(asset)[frame]);
    sp.anchor.set(0.5, 1);
    sp.position.set(Math.round(point.x), Math.round(point.y));
    sp.zIndex = point.y;
    if (size) { sp.width = size; sp.height = size; }
    this.h.layer.addChild(sp);
    e.children.push(sp);
    return sp;
  }
  private render(e: Entry): void {
    for (const sp of e.children) sp.destroy();
    e.children = [];
    const s = e.state;
    const p = e.entity;
    e.root.rotation = 0;
    e.root.visible = s.hp > 0;
    if (s.kind.startsWith('rock') && s.hp > 0) {
      e.root.texture = this.h.assets.frames(ROCK)[rockFrame(s)];
      e.root.width = 32;
      e.root.height = 32;
    }
    if (s.stumpHp > 0) this.addSprite(e, TREE, treePartFrame(s, 'stump', this.h.season() === 3), p);
    if (s.logHp > 0 && s.log) this.addSprite(e, TREE, treePartFrame(s, 'log', this.h.season() === 3), s.log);
    for (const d of s.drops) {
      const asset = d.item === 'item.wood' ? TREE : ROCK;
      const frame = d.item === 'item.quartz' ? 9 : d.item === 'item.fiber' ? 10 : 8;
      // Pickups are smaller than full resource objects; separate quartz from stone visually.
      this.addSprite(e, asset, frame, { x: d.x + (d.item === 'item.quartz' ? 8 : 0), y: d.y + 3 }, asset === TREE ? 40 : 24);
    }
  }

  private chooseLog(e: Entry, player: ResourcePoint): ResourceState['log'] {
    const { x, y } = e.entity;
    const away = player.x <= x ? 1 : -1;
    const candidates: NonNullable<ResourceState['log']>[] = [
      { x: x + away * 32, y, vertical: false },
      { x: x - away * 32, y, vertical: false },
      { x, y: y - 12, vertical: true },
      { x, y: y + 38, vertical: true },
      { x: x + away * 32, y: y + 16, vertical: false },
      { x: x - away * 32, y: y - 16, vertical: false },
    ];
    for (const p of candidates) {
      const box = p.vertical ? { x: p.x - 7, y: p.y - 28, w: 14, h: 28 } : { x: p.x - 21, y: p.y - 12, w: 42, h: 12 };
      if (!this.h.collision.isBlocked(box) && ![...this.entries.values()].some(other =>
        other.state.logHp > 0 && other.state.log && boxesOverlap(box, this.partBox(other, 'log')))) return p;
    }
    // In a crowded plot, place a traversable log at the accessible approach instead
    // of making a tree impossible to finish. It can still be chopped from another side.
    return { x: player.x, y: player.y, vertical: Math.abs(player.y - y) > Math.abs(player.x - x) };
  }
  hit(tool: string, front: Box, player: ResourcePoint): HitOutcome {
    const hits: { e: Entry; part: ResourcePart; distance: number; point: ResourcePoint }[] = [];
    for (const e of this.entries.values()) {
      if (e.motion?.falling || resourceTool(e.state.kind) !== tool) continue;
      for (const part of activeParts(e.state)) {
        const b = this.partBox(e, part);
        if (!boxesOverlap(b, front)) continue;
        const point = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        if (!this.h.collision.segmentClear({ x: player.x, y: player.y - 6 }, point, new Set([e.entity.id]))) continue;
        hits.push({ e, part, point, distance: Math.hypot(point.x - player.x, point.y - player.y) });
      }
    }
    const target = hits.sort((a, b) => a.distance - b.distance)[0];
    if (!target) return null;
    const { e, part, point } = target;
    const before = e.state;
    const log = isTree(before.kind) && before.hp === 1 ? this.chooseLog(e, player) : undefined;
    const r = hitResource(before, part, tool, { origin: e.entity, log, bonusRoll: this.h.bonusRoll(e.entity.id) });
    if (!r) return null;
    e.state = r.state;
    this.save(e);
    if (r.newlyCleared) this.h.cleared();
    this.syncCollision(e);
    if (r.felled) {
      // Keep the standing crown visible for the fall; on reload the saved log/stump are shown immediately.
      e.motion = { elapsed: 0, duration: 0.65, falling: true, sign: (log!.x >= e.entity.x ? 1 : -1) };
    } else {
      this.render(e);
      if (part === 'root' && !r.destroyedPart) e.motion = { elapsed: 0, duration: 0.18, falling: false, sign: player.x < e.entity.x ? 1 : -1 };
      else if (part === 'root' && r.destroyedPart && (before.kind.startsWith('rock') || before.kind === 'weed')) {
        const frame = before.kind === 'weed' ? 12 + this.h.season() : rockFrame(e.state);
        const rubble = this.addSprite(e, ROCK, frame, e.entity);
        // Re-rendering clears transient rubble, including on a map change.
        rubble.alpha = 0.85;
        e.motion = { elapsed: 0, duration: 0.38, falling: false, sign: 0 };
      }
    }
    return { sound: before.kind.startsWith('rock') ? 'sfx.tool_mine' : before.kind === 'weed' ? 'sfx.tool_cut' : 'sfx.tool_chop', point };
  }
  update(dt: number, player: ResourcePoint): void {
    for (const e of this.entries.values()) {
      const m = e.motion;
      if (m) {
        m.elapsed += dt;
        const t = Math.min(1, m.elapsed / m.duration);
        if (m.falling) e.root.rotation = m.sign * Math.PI / 2 * t * t;
        else if (m.sign) e.root.rotation = m.sign * Math.sin(t * Math.PI) * 0.09;
        else if (e.children.length) e.children[e.children.length - 1].alpha = 0.85 * (1 - t);
        if (t >= 1) { e.motion = undefined; this.render(e); }
        else continue;
      }
      for (const d of e.state.drops) {
        if (Math.hypot(player.x - d.x, player.y - d.y) > 16) continue;
        if (!this.h.collision.segmentClear(player, d)) continue;
        const next = collectResourceDrop(e.state, d.id, this.h.addItem);
        if (next === e.state) continue;
        const left = next.drops.find(x => x.id === d.id)?.quantity ?? 0;
        e.state = next;
        this.save(e);
        this.render(e);
        this.h.collected(d.item, d.quantity - left);
      }
    }
  }
}
