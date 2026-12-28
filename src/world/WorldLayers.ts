import { Container, Sprite, TilingSprite, type Texture, AnimatedSprite } from 'pixi.js';
import type { AssetManager } from '../core/AssetManager';
import { radialPainter } from '../core/PlaceholderFactory';
import type { BuildingSystem, PlacedFurniture } from '../systems/BuildingSystem';
import type { CollisionSystem } from '../systems/CollisionSystem';
import type { MapLight, TileMapData } from './TileMap';

/** Технические заглушки для света и теней — мягкие радиальные маски (см. PlaceholderFactory). */
export function registerSoftPlaceholders(assets: AssetManager): void {
  for (const id of assets.idsWhere((e) => e.id.startsWith('light.') && e.id !== 'light.vignette' && e.id !== 'light.sun_rays')) {
    assets.setPlaceholderPainter(id, radialPainter('rgba(255,220,160,0.9)'));
  }
  assets.setPlaceholderPainter('fx.shadow', radialPainter('rgba(0,0,0,0.35)', true));
}

// ---------- Мебель ----------

export interface FurnitureView {
  uid: string;
  sprite: Sprite;
  decor: Sprite[];
}

/**
 * Отображение размещённой мебели + её коллайдеры. Обновляется целиком при любом изменении
 * BuildingSystem (мебели в доме немного — пересборка дешевле, чем отслеживание различий).
 */
export class FurnitureLayer {
  readonly views = new Map<string, FurnitureView>();

  constructor(
    private readonly assets: AssetManager,
    private readonly building: BuildingSystem,
    private readonly objectLayer: Container,
  ) {}

  /** Все ассеты мебели карты — для предзагрузки. */
  assetIds(): string[] {
    const ids = new Set<string>();
    for (const f of this.building.allFurniture()) for (const o of Object.values(f.orientations)) if (o) ids.add(o.sprite);
    for (const d of this.building.allDecor()) ids.add(d.sprite);
    for (const s of [...this.building.floorStyles, ...this.building.wallpaperStyles]) ids.add(s.asset);
    return [...ids];
  }

  rebuild(mapId: string, collisions: CollisionSystem): void {
    for (const v of this.views.values()) this.destroyView(v, collisions);
    this.views.clear();
    for (const p of this.building.onMap(mapId)) {
      const view = this.createView(p, collisions);
      if (view) this.views.set(p.uid, view);
    }
  }

  /** Мебель без готового рисунка и с requiresArt не показывается (и не мешает проходу). */
  visible(p: PlacedFurniture): boolean {
    const def = this.building.definition(p.furnitureId);
    return !def?.requiresArt || this.assets.isFinal(this.building.orientationDef(p).sprite);
  }

  private createView(p: PlacedFurniture, collisions: CollisionSystem): FurnitureView | null {
    if (!this.visible(p)) return null;
    const o = this.building.orientationDef(p);
    const def = this.building.definition(p.furnitureId)!;
    const frames = this.assets.frames(o.sprite);
    const fn = def.function?.type;
    const frame = ((fn === 'light' || fn === 'hearth') && p.state.on) || ((fn === 'door' || fn === 'storage') && p.state.open) ? 1 : 0;
    const entry = this.assets.entry(o.sprite);
    const sprite = new Sprite(frames[Math.min(frame, frames.length - 1)]);
    sprite.anchor.set(0.5, 1);
    sprite.width = entry.frameWidth;
    sprite.height = entry.frameHeight;
    const baseX = p.tx * 16 + (o.footprint.w * 16) / 2;
    const baseY = (p.ty + o.footprint.h) * 16;
    sprite.position.set(baseX, baseY);
    sprite.zIndex = baseY - 0.5;
    this.objectLayer.addChild(sprite);
    const decor: Sprite[] = [];
    for (const s of o.surfaces ?? []) {
      const decorId = p.surfaces[s.id];
      const d = decorId && this.building.decorDef(decorId);
      if (!d) continue;
      const ds = new Sprite(this.assets.texture(d.sprite));
      ds.anchor.set(0.5, 1);
      ds.position.set(p.tx * 16 + s.offset[0], p.ty * 16 + s.offset[1]);
      ds.zIndex = baseY - 0.4;
      this.objectLayer.addChild(ds);
      decor.push(ds);
    }
    // Огонь очага (печи, горна) — анимированный эффект поверх, пока горит.
    const fire = def.function?.fire;
    if (fire && p.state.on && this.assets.isFinal(fire.asset)) {
      const fs = new AnimatedSprite(this.assets.frames(fire.asset));
      fs.anchor.set(0.5, 1);
      fs.position.set(baseX + fire.offset[0], baseY + fire.offset[1]);
      fs.zIndex = baseY - 0.3;
      fs.animationSpeed = (fire.fps ?? 6) / 60;
      fs.play();
      this.objectLayer.addChild(fs);
      decor.push(fs);
    }
    const box = this.building.worldCollider(p);
    if (box) collisions.addStatic(`furn:${p.uid}`, box);
    return { uid: p.uid, sprite, decor };
  }

  private destroyView(v: FurnitureView, collisions: CollisionSystem): void {
    collisions.removeStatic(`furn:${v.uid}`);
    v.sprite.destroy();
    v.decor.forEach((d) => d.destroy());
  }

  destroy(collisions: CollisionSystem): void {
    for (const v of this.views.values()) this.destroyView(v, collisions);
    this.views.clear();
  }
}

// ---------- Полы и обои ----------

/** Рисует выбранные пол и обои поверх базовых тайлов комнаты (зоны type=room). */
export class RoomRenderer {
  readonly root = new Container();

  constructor(
    private readonly assets: AssetManager,
    private readonly building: BuildingSystem,
  ) {}

  rebuild(map: TileMapData): void {
    this.root.removeChildren().forEach((c) => c.destroy());
    for (const z of map.zones.filter((z) => z.type === 'room')) {
      const style = this.building.roomStyle(map.id, z.id);
      if (!style) continue;
      const floor = this.building.floorStyles.find((f) => f.id === style.floor);
      const wall = this.building.wallpaperStyles.find((w) => w.id === style.wallpaper);
      if (floor) this.root.addChild(this.tiling(floor.asset, z.box.x, z.box.y, z.box.w, z.box.h));
      const top = Number(z.props?.wallTop ?? 1) * map.tileSize;
      const bottom = Number(z.props?.wallBottom ?? 4) * map.tileSize;
      if (wall) this.root.addChild(this.tiling(wall.asset, z.box.x, top, z.box.w, bottom - top));
    }
  }

  private tiling(assetId: string, x: number, y: number, w: number, h: number): TilingSprite {
    const tex = this.assets.texture(assetId);
    const e = this.assets.entry(assetId);
    const t = new TilingSprite({ texture: tex, width: w, height: h });
    t.tileScale.set(e.width / tex.width, e.height / tex.height);
    t.position.set(x, y);
    return t;
  }
}

// ---------- Свет ----------

export interface LightSource {
  id: string;
  x: number;
  y: number;
  asset: string;
  radius: number;
  color: number;
  when: 'night' | 'day' | 'always';
  on: boolean;
  /** Сила 0..1 (группы света города): множитель к обычной яркости. */
  level?: number;
}

/**
 * Источники света: окна, светильники, заклинание «Светлячок». Слой лежит поверх
 * затемнённого мира и не затемняется сам; яркость растёт с наступлением ночи.
 * Свечение намеренно мягкое и неяркое.
 */
export class LightLayer {
  readonly root = new Container();
  private readonly sprites = new Map<string, Sprite>();

  constructor(private readonly assets: AssetManager) {}

  sync(sources: LightSource[], darkness: number): void {
    const seen = new Set<string>();
    for (const s of sources) {
      seen.add(s.id);
      let sp = this.sprites.get(s.id);
      if (!sp) {
        sp = new Sprite(this.assets.texture(s.asset));
        sp.anchor.set(0.5);
        sp.blendMode = 'add';
        this.root.addChild(sp);
        this.sprites.set(s.id, sp);
      }
      sp.position.set(Math.round(s.x), Math.round(s.y));
      sp.width = sp.height = s.radius * 2;
      sp.tint = s.color;
      const k = s.when === 'night' ? darkness : s.when === 'day' ? (1 - darkness) * 0.35 : Math.max(0.25, darkness);
      sp.alpha = s.on ? Math.min(0.85, k * 0.9) * Math.min(1.2, s.level ?? 1) : 0;
    }
    for (const [id, sp] of this.sprites) {
      if (!seen.has(id)) {
        sp.destroy();
        this.sprites.delete(id);
      }
    }
  }

  clear(): void {
    this.root.removeChildren().forEach((c) => c.destroy());
    this.sprites.clear();
  }
}

export function mapLightSources(lights: MapLight[]): LightSource[] {
  return lights.map((l) => ({ id: l.id, x: l.x, y: l.y, asset: l.asset, radius: l.radius, color: parseInt(l.color.slice(1), 16), when: l.when, on: true }));
}

// ---------- Частицы ----------

interface Particle {
  sprite: Sprite;
  frames: Texture[];
  age: number;
  life: number;
  vx: number;
  vy: number;
}

/** Небольшой пул частиц (пыль, брызги, листья, искры). Не больше 40 одновременно. */
export class FxLayer {
  readonly root = new Container();
  private readonly pool: Particle[] = [];
  private readonly max = 40;

  constructor(private readonly assets: AssetManager) {}

  spawn(assetId: string, x: number, y: number, opts: { life?: number; vx?: number; vy?: number; z?: number } = {}): void {
    if (!this.assets.has(assetId)) return;
    if (this.pool.length >= this.max) this.recycle(this.pool.shift()!);
    const frames = this.assets.frames(assetId);
    const e = this.assets.entry(assetId);
    const sprite = new Sprite(frames[0]);
    sprite.anchor.set(0.5, 0.5);
    sprite.width = e.frameWidth;
    sprite.height = e.frameHeight;
    sprite.position.set(x, y);
    sprite.zIndex = opts.z ?? y;
    this.root.addChild(sprite);
    this.pool.push({ sprite, frames, age: 0, life: opts.life ?? 0.45, vx: opts.vx ?? 0, vy: opts.vy ?? 0 });
  }

  update(dt: number): void {
    for (const p of [...this.pool]) {
      p.age += dt;
      if (p.age >= p.life) {
        this.recycle(p);
        this.pool.splice(this.pool.indexOf(p), 1);
        continue;
      }
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      const f = Math.min(p.frames.length - 1, Math.floor((p.age / p.life) * p.frames.length));
      p.sprite.texture = p.frames[f];
      p.sprite.alpha = 1 - Math.max(0, (p.age / p.life - 0.6) / 0.4);
    }
  }

  private recycle(p: Particle): void {
    p.sprite.destroy();
  }

  clear(): void {
    this.pool.forEach((p) => p.sprite.destroy());
    this.pool.length = 0;
  }
}
