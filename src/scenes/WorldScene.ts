import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { Game, Scene } from '../Game';
import { EntityManager, worldCollider, type Entity } from '../core/EntityManager';
import { t } from '../core/i18n';
import type { GameSession } from '../core/Session';
import type { Box, FacingDirection, ItemDefinition, MapZone } from '../data/types';
import type { BuildArea, PlacedFurniture, WorldSlot } from '../systems/BuildingSystem';
import { CameraController } from '../systems/CameraController';
import { CollisionSystem, boxesOverlap } from '../systems/CollisionSystem';
import { ScriptRunner } from '../systems/CutsceneSystem';
import { EnvironmentalReactionSystem } from '../systems/EnvironmentSystem';
import { LightingModel, rgbToNumber } from '../systems/LightingSystem';
import { NavigationSystem, PathFollower, type Point } from '../systems/NavigationSystem';
import { AUTOSAVE_SLOT } from '../systems/SaveSystem';
import { Hud, type HudButton } from '../ui/Hud';
import { TouchControls } from '../ui/TouchControls';
import { VNPresenter } from '../ui/VNPresenter';
import { openChest, openDebug, openInventory, openJournal, type DebugAction } from '../ui/WorldPanels';
import { h, sleep } from '../ui/dom';
import { galleryPanel, openModal, settingsPanel } from '../ui/panels';
import { BuildMode } from '../world/BuildMode';
import { Character } from '../world/Character';
import { directionVector } from '../world/CharacterMotor';
import { ActionBuffer } from '../world/CharacterStateMachine';
import { CharacterView } from '../world/CharacterView';
import { applyTileCollisions, findZone, loadTiledMap, surfaceAt, type TileMapData } from '../world/TileMap';
import { TileMapRenderer } from '../world/TileMapRenderer';
import { FurnitureLayer, FxLayer, LightLayer, RoomRenderer, mapLightSources, registerSoftPlaceholders, type LightSource } from '../world/WorldLayers';
import { CutsceneScene } from './CutsceneScene';

export interface WorldSceneOptions {
  /** Сохранить игру сразу после входа (новая игра после вступления). */
  autosaveOnEnter?: boolean;
}

export const MANUAL_SLOT = 'manual';
const HOME_MAP = 'map.farmhouse';
const SEASONAL_TAGS = ['tree', 'bush', 'debris'];
const OCCLUDER_TAGS = ['tree', 'building'];

/** Объект, с которым можно взаимодействовать (сущность карты или место у мебели). */
interface Interactable {
  key: string;
  prompt: string;
  /** Область объекта для проверки дальности (мир). */
  area: Box;
  /** Область выбора указателем (спрайт). */
  bounds: Box;
  approaches: Point[];
  facing?: FacingDirection;
  /** Коллайдеры, которые не мешают «прямой видимости» (сам объект). */
  ignore: Set<string>;
  run: () => Promise<void> | void;
}

type Modal = 'none' | 'dialogue' | 'menu' | 'transition' | 'build';

/**
 * Игровой мир: любая карта из content.json (ферма, дом, дальше — поселение, лес, пещеры).
 * Симуляция — фиксированные шаги 1/60 с; отрисовка — с интерполяцией.
 */
export class WorldScene implements Scene {
  readonly root = new Container();
  private readonly worldLayer = new Container();
  private readonly tinted = new Container();
  private readonly objectLayer = new Container();
  private readonly overlayLayer = new Container();
  private readonly debugLayer = new Graphics();
  private tileRenderer!: TileMapRenderer;
  private rooms!: RoomRenderer;
  private furniture!: FurnitureLayer;
  private lights!: LightLayer;
  private fx!: FxLayer;
  private map!: TileMapData;
  private collisions!: CollisionSystem;
  private nav!: NavigationSystem;
  private readonly entities = new EntityManager();
  private readonly entityViews = new Map<string, Sprite>();
  private player!: Character;
  private shadow!: Sprite;
  private camera!: CameraController;
  private lighting!: LightingModel;
  private env!: EnvironmentalReactionSystem;
  private hud!: Hud;
  private touch!: TouchControls;
  private runner!: ScriptRunner;
  private build: BuildMode | null = null;
  private interactIcon!: Sprite;
  private interactFrames: Texture[] = [];
  private interactables: Interactable[] = [];
  private target: Interactable | null = null;
  private readonly actionBuffer: ActionBuffer<'interact' | 'use'>;
  private auto: { follower: PathFollower; onArrive?: () => void; retried?: boolean } | null = null;
  private scale = 1;
  private modal: Modal = 'none';
  private dayEnding = false;
  private pendingSleep = false;
  private lastSafe = { x: 0, y: 0 };
  private debugColliders = false;
  private time = 0;
  private interactCooldownUntil = 0;
  private closeModal: (() => void) | null = null;
  private waterTiles: Point[] = [];
  private treeTops: Point[] = [];
  private ambientTimer = 0;
  private lastTouchLabel = '';

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.code === 'F3') {
      e.preventDefault();
      this.debugColliders = !this.debugColliders;
      this.drawDebug();
    }
  };
  private readonly onPointerDown = (e: PointerEvent) => this.handlePointer(e);
  private readonly onContextMenu = (e: Event) => e.preventDefault();

  constructor(
    private readonly game: Game,
    private readonly options: WorldSceneOptions = {},
  ) {
    const cfg = game.content.character.interaction;
    this.actionBuffer = new ActionBuffer(cfg.actionBufferSize, cfg.actionBufferMs);
    this.objectLayer.sortableChildren = true;
    this.root.addChild(this.worldLayer);
  }

  get session(): GameSession {
    const s = this.game.session;
    if (!s) throw new Error('WorldScene без активной сессии');
    return s;
  }

  private get sys() {
    return this.session.systems;
  }

  // ---------- Жизненный цикл ----------

  async enter(): Promise<void> {
    const { game } = this;
    const s = this.session;
    this.lighting = new LightingModel(game.content.lighting);
    this.runner = new ScriptRunner(game.content.scripts);
    this.env = new EnvironmentalReactionSystem(game.content.surfaces);
    this.entities.registerDefinitions(game.content.entities);
    registerSoftPlaceholders(game.assets);
    this.tileRenderer = new TileMapRenderer(game.app.renderer, game.assets);
    this.rooms = new RoomRenderer(game.assets, this.sys.building);
    this.furniture = new FurnitureLayer(game.assets, this.sys.building, this.objectLayer);
    this.lights = new LightLayer(game.assets);
    this.fx = new FxLayer(game.assets);

    const hero = game.content.hero(s.profile.hero);
    const outfit = hero.outfits.find((o) => o.id === s.profile.outfit) ?? hero.outfits[0];
    const layers = [hero.baseSprite, ...outfit.spriteLayers];
    const fxIds = game.assets.idsWhere((e) => e.id.startsWith('fx.') || e.id.startsWith('light.'));
    const toolOverlays = game.content.items.map((i) => i.use?.overlay).filter(Boolean) as string[];
    await game.assets.load([...layers, ...fxIds, ...toolOverlays, 'ui.icon.interact', ...game.content.items.map((i) => i.icon), ...this.furniture.assetIds()]);

    this.worldLayer.addChild(this.tinted, this.lights.root, this.overlayLayer);
    this.overlayLayer.addChild(this.debugLayer);

    // Персонаж (общий класс с будущими NPC).
    const layout = game.assets.layoutFor(hero.baseSprite)!;
    const view = new CharacterView(game.assets, layers);
    this.player = new Character('player', layout, null, game.content.character.movement, view);
    this.player.anim.onEvent((ev) => {
      if (ev === 'footstep_left' || ev === 'footstep_right') this.onFootstep();
    });
    this.shadow = new Sprite(game.assets.texture('fx.shadow'));
    this.shadow.anchor.set(0.5);
    this.shadow.alpha = 0.6;

    this.interactFrames = game.assets.frames('ui.icon.interact');
    this.interactIcon = new Sprite(this.interactFrames[0]);
    this.interactIcon.anchor.set(0.5, 1);
    this.interactIcon.visible = false;
    this.overlayLayer.addChild(this.interactIcon);

    // Интерфейс
    this.hud = new Hud(game, (b) => this.onHudButton(b), (i) => this.selectSlot(i));
    this.touch = new TouchControls(game.input, [
      { action: 'use', label: 'Инструмент' },
      { action: 'interact', label: t('touch.action'), big: true },
    ]);
    game.ui.append(this.hud.el, this.touch.el);
    window.addEventListener('keydown', this.onKey);
    game.app.canvas.addEventListener('pointerdown', this.onPointerDown);
    game.app.canvas.addEventListener('contextmenu', this.onContextMenu);

    this.sys.onNotify = (text) => game.toast(text, 3000);
    s.clock.listener = {
      onTick: (minute) => this.onClockTick(minute),
      onDayEnd: () => void this.endDay('exhausted'),
    };

    await this.loadMap(s.mapId);
    this.placePlayer();
    this.camera.centerOn(this.player.motor.x, this.player.motor.y);
    this.sys.evaluateUnlocks();
    this.hud.update(this.lighting.phaseAt(s.clock.displayMinute));
    this.hud.refreshQuests();

    if (this.options.autosaveOnEnter) await this.save(AUTOSAVE_SLOT, false);
  }

  exit(): void {
    window.removeEventListener('keydown', this.onKey);
    this.game.app.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.game.app.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.session.clock.listener = {};
    this.sys.onNotify = () => {};
    this.sys.reservations.clear();
    this.closeModal?.();
    this.build?.exit();
    this.hud.el.remove();
    this.touch.destroy();
    this.furniture.destroy(this.collisions);
    this.tileRenderer.destroy();
    this.root.destroy({ children: true });
  }

  // ---------- Карты и переходы (WorldManager) ----------

  /** Загрузить карту: тайлы, коллизии, навигацию, объекты, мебель, комнаты, свет. */
  private async loadMap(mapId: string): Promise<void> {
    const { game } = this;
    const map = await loadTiledMap(game.base, game.content.mapPath(mapId));
    this.map = map;
    TileMapRenderer.registerTilesetPlaceholder(game.assets, map);
    const spriteIds = new Set<string>([map.tileset.assetId]);
    for (const o of map.objects) spriteIds.add(this.entities.getDefinition(o.entity).sprite);
    for (const l of map.lights) spriteIds.add(l.asset);
    await game.assets.load([...spriteIds]);

    this.collisions = new CollisionSystem(map.width, map.height, map.tileSize);
    applyTileCollisions(map, this.collisions);
    this.player.motor.collisions = this.collisions;
    this.nav = new NavigationSystem(this.collisions, (x, y) => this.player.motor.colliderAt(x, y));
    this.tileRenderer.build(map);

    // Строительство: участки, комнаты и начальная мебель из данных карты.
    const ts = map.tileSize;
    const areas: BuildArea[] = map.zones
      .filter((z) => z.type === 'buildable')
      .map((z) => ({
        id: z.id,
        mapId,
        x: Math.round(z.box.x / ts),
        y: Math.round(z.box.y / ts),
        w: Math.round(z.box.w / ts),
        h: Math.round(z.box.h / ts),
        where: (z.props?.where as 'indoor' | 'outdoor') ?? (map.indoor ? 'indoor' : 'outdoor'),
        exitCells: String(z.props?.exitCells ?? '')
          .split(';')
          .filter(Boolean)
          .map((p) => p.split(',').map(Number) as [number, number]),
        requires: z.props?.requires as string | undefined,
      }));
    this.sys.building.setAreas(mapId, areas);
    this.sys.building.seedFromMap(
      mapId,
      map.furniture,
      map.zones.filter((z) => z.type === 'room').map((z) => ({ id: z.id, floor: String(z.props?.floor), wallpaper: String(z.props?.wallpaper) })),
    );
    this.rooms.rebuild(map);

    this.tinted.removeChildren();
    this.tinted.addChild(this.tileRenderer.below, this.rooms.root, this.tileRenderer.aboveRoom, this.objectLayer, this.fx.root, this.tileRenderer.above);
    this.objectLayer.removeChildren();
    this.objectLayer.addChild(this.player.view!, this.shadow);

    this.entities.clearMap(mapId);
    for (const view of this.entityViews.values()) view.destroy();
    this.entityViews.clear();
    for (const o of map.objects) {
      if (this.session.world.getEntityOverride(o.id)?.removed) continue;
      const e = this.entities.spawn({ id: o.id, defId: o.entity, mapId, x: o.x, y: o.y });
      const box = worldCollider(e);
      if (box) this.collisions.addStatic(e.id, box);
      this.entityViews.set(e.id, this.createEntityView(e));
    }
    this.furniture.rebuild(mapId, this.collisions);
    this.nav.invalidate();

    // Окружение: вода для бликов, кроны для падающих листьев.
    this.waterTiles = [];
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++) if (surfaceAt(map, x * ts + 8, y * ts + 8) === 'water') this.waterTiles.push({ x: x * ts + 8, y: y * ts + 8 });
    this.treeTops = [...this.entities.byMap(mapId)].filter((e) => e.def.tags?.includes('tree')).map((e) => ({ x: e.x, y: e.y - 40 }));

    this.camera = new CameraController(map.width * ts, map.height * ts);
    this.camera.smoothing = game.content.character.camera.smoothing;
    this.resize(game.deviceWidth, game.deviceHeight);
    this.updateMinimap();
    void game.audio.playMusic(map.music ?? null);
  }

  private unloadMap(): void {
    this.furniture.destroy(this.collisions);
    this.fx.clear();
    this.lights.clear();
    this.cancelAuto();
    this.sys.reservations.releaseActor('player');
  }

  /** Переход: блок ввода → затемнение → загрузка → безопасная позиция → камера → появление. */
  async transition(mapId: string, spawn: string, facing?: FacingDirection): Promise<void> {
    if (this.modal === 'transition') return;
    if (!this.game.content.index.maps[mapId]) {
      console.warn(`[World] переход на незарегистрированную карту ${mapId}`);
      return;
    }
    const s = this.session;
    this.modal = 'transition';
    this.player.state.force('transition');
    this.game.input.reset();
    this.hud.setPrompt(null);
    try {
      await this.game.fade('black', 300);
      this.unloadMap();
      s.mapId = mapId;
      s.pendingSpawn = spawn;
      await this.loadMap(mapId);
      this.placePlayer();
      if (facing) this.player.face(facing);
      this.camera.centerOn(this.player.motor.x, this.player.motor.y);
      if (mapId === HOME_MAP && !s.world.getFlag('house.entered')) {
        s.world.setFlag('house.entered', true);
        this.sys.evaluateUnlocks();
      }
      this.hud.refreshQuests();
      await this.game.fade('clear', 300);
    } finally {
      this.player.state.finish();
      this.modal = 'none';
    }
  }

  private createEntityView(e: Entity): Sprite {
    const assets = this.game.assets;
    const entry = assets.entry(e.def.sprite);
    const frames = assets.frames(e.def.sprite);
    let frame = 0;
    const tags = e.def.tags ?? [];
    if (frames.length === 4 && tags.some((tg) => SEASONAL_TAGS.includes(tg))) frame = this.session.calendar.seasonIndex;
    else if (frames.length > 1 && tags.includes('debris')) frame = hashString(e.id) % frames.length;
    const sprite = new Sprite(frames[frame]);
    sprite.anchor.set(entry.anchor[0], entry.anchor[1]);
    sprite.width = entry.frameWidth;
    sprite.height = entry.frameHeight;
    sprite.position.set(Math.round(e.x), Math.round(e.y));
    sprite.zIndex = e.y;
    this.objectLayer.addChild(sprite);
    return sprite;
  }

  private placePlayer(): void {
    const s = this.session;
    if (s.pendingSpawn) {
      const special = s.pendingSpawn === 'bed' ? this.bedWakePoint() : null;
      const zone = special ? null : findZone(this.map, s.pendingSpawn);
      if (special) {
        s.position = special.point;
        s.facing = special.facing;
      } else if (zone) {
        s.position = { x: zone.box.x + zone.box.w / 2, y: zone.box.y + zone.box.h / 2 };
        s.facing = zone.facing ?? 'down';
      } else {
        console.warn(`Точка появления ${s.pendingSpawn} не найдена на карте ${this.map.id}`);
      }
      s.pendingSpawn = null;
    }
    const safe = this.findSafePosition(s.position.x, s.position.y);
    this.player.motor.teleport(safe.x, safe.y, s.facing);
    this.player.face(s.facing);
    this.lastSafe = { ...safe };
  }

  /** Утро: персонаж просыпается у своей кровати (если она есть). */
  private bedWakePoint(): { point: Point; facing: FacingDirection } | null {
    const bed = this.sys.building.onMap(this.map.id).find((p) => this.sys.building.definition(p.furnitureId)?.function?.type === 'bed');
    if (!bed) return null;
    const slot = this.sys.building.worldSlots(bed)[0];
    const point = slot?.approaches.find((a) => this.nav.canStand(a));
    return point ? { point, facing: 'down' } : null;
  }

  private findSafePosition(x: number, y: number): Point {
    const fits = (px: number, py: number) => !this.collisions.isBlocked(this.player.motor.colliderAt(px, py));
    if (fits(x, y)) return { x, y };
    for (let r = 2; r < 96; r += 2) {
      for (let a = 0; a < 16; a++) {
        const px = x + Math.cos((a / 16) * Math.PI * 2) * r;
        const py = y + Math.sin((a / 16) * Math.PI * 2) * r;
        if (fits(px, py)) return { x: px, y: py };
      }
    }
    return { x, y };
  }

  // ---------- Симуляция ----------

  fixedUpdate(dt: number): void {
    const s = this.session;
    const input = this.game.input;
    this.time += dt;
    this.fx.update(dt);

    if (this.modal === 'none') {
      if (input.consume('menu')) return this.openPause();
      if (input.consume('build')) return void this.enterBuild();
      if (input.consume('inventory')) return this.onHudButton('inventory');
      if (input.consume('journal')) return this.onHudButton('journal');
      if (input.consume('map')) return this.onHudButton('map');
      if (input.consume('debugMode')) return this.openDebugMode();
    }
    if (this.modal !== 'none') {
      this.player.intent = { x: 0, y: 0 };
      this.player.fixedUpdate(dt);
      return;
    }

    s.playTimeMs += dt * 1000;
    for (let i = 1; i <= 12; i++) if (input.consume(`hotbar${i}`)) this.selectSlot(i - 1);

    // Движение: ручное управление всегда главнее автоматического маршрута.
    const manual = input.moveVector();
    const manualActive = Math.hypot(manual.x, manual.y) > 0.01;
    if (manualActive && this.auto) this.cancelAuto();
    this.player.motor.altMode = input.isHeld('walk');
    this.player.motor.speedMultiplier = this.sys.effects.value('speed', 1);
    if (this.auto && !manualActive) {
      const pos = { x: this.player.motor.x, y: this.player.motor.y };
      const dir = this.auto.follower.intent(pos, dt, this.player.motor.speed);
      if (this.auto.follower.stuck) this.recoverAuto(pos);
      else if (!dir) {
        const arrive = this.auto.onArrive;
        this.cancelAuto();
        arrive?.();
        this.player.intent = { x: 0, y: 0 };
      } else this.player.intent = dir;
    } else this.player.intent = manual;
    this.player.fixedUpdate(dt);
    s.clock.update(dt * 1000);

    this.checkZones();

    // Взаимодействие и инструменты (с буфером ввода).
    this.interactables = this.collectInteractables();
    this.target = this.findTarget();
    const now = this.time * 1000;
    if (input.consume('interact') && this.time >= this.interactCooldownUntil) this.actionBuffer.push('interact', now);
    if (input.consume('use')) this.actionBuffer.push('use', now);
    if (!this.player.busy && this.player.state.rules.canAct) {
      const action = this.actionBuffer.take(now);
      if (action === 'interact' && this.target) void this.runInteractable(this.target);
      else if (action === 'use') void this.useSelected();
    }
    this.updatePrompt();
    this.updateAmbient(dt);
  }

  private onClockTick(minute: number): void {
    const sys = this.sys;
    const regen = sys.effects.tick(10);
    if (regen.health) sys.stats.restore('health', regen.health);
    if (regen.mana) sys.stats.restore('mana', regen.mana);
    sys.magic.tick(10);
    if (minute % 60 === 0) sys.evaluateUnlocks();
    this.hud.update(this.lighting.phaseAt(this.session.clock.displayMinute));
  }

  private checkZones(): void {
    const box = this.player.motor.colliderAt();
    let inExit: MapZone | null = null;
    for (const z of this.map.zones) if (z.type === 'exit' && boxesOverlap(box, z.box)) inExit = z;
    if (!inExit) {
      this.lastSafe = { x: this.player.motor.x, y: this.player.motor.y };
      return;
    }
    const target = inExit.target;
    const allowed = !inExit.condition || Boolean(this.session.world.getFlag(inExit.condition));
    if (target && this.game.content.index.maps[target] && allowed) {
      void this.transition(target, inExit.spawn ?? 'spawn.house_door', inExit.facing);
      return;
    }
    // Цель закрыта — сообщение и шаг назад.
    const back = directionVector(this.player.facing);
    this.player.motor.teleport(this.lastSafe.x - back.x * 4, this.lastSafe.y - back.y * 4);
    this.cancelAuto();
    this.game.input.reset();
    if (inExit.script) void this.runDialogue(inExit.script);
  }

  // ---------- Взаимодействие ----------

  private collectInteractables(): Interactable[] {
    const list: Interactable[] = [];
    for (const e of this.entities.byMap(this.map.id)) {
      const def = e.def.interaction;
      if (!def) continue;
      const off = def.offset ?? [0, 0];
      const p = { x: e.x + off[0], y: e.y + off[1] };
      const view = this.entityViews.get(e.id);
      const bounds = view ? spriteBounds(view) : { x: p.x - 8, y: p.y - 16, w: 16, h: 16 };
      list.push({
        key: e.id,
        prompt: def.prompt,
        area: { x: p.x - 5, y: p.y - 6, w: 10, h: 8 },
        bounds,
        approaches: [
          { x: p.x, y: p.y + 12 },
          { x: p.x - 14, y: p.y + 2 },
          { x: p.x + 14, y: p.y + 2 },
          { x: p.x, y: p.y - 12 },
        ],
        ignore: new Set([e.id]),
        run: () => this.runEntity(e),
      });
    }
    const b = this.sys.building;
    for (const p of b.onMap(this.map.id)) {
      const view = this.furniture.views.get(p.uid);
      const fp = b.orientationDef(p).footprint;
      const area = { x: p.tx * 16, y: p.ty * 16, w: fp.w * 16, h: fp.h * 16 };
      for (const slot of b.worldSlots(p)) {
        if (!this.sys.reservations.isFree(p.uid, slot.id, 'player')) continue;
        list.push({
          key: `${p.uid}#${slot.id}`,
          prompt: this.slotPrompt(p, slot),
          area,
          bounds: view ? spriteBounds(view.sprite) : area,
          approaches: slot.approaches,
          facing: slot.facing,
          ignore: new Set([`furn:${p.uid}`]),
          run: () => this.runFurniture(p, slot),
        });
      }
    }
    return list;
  }

  private slotPrompt(p: PlacedFurniture, slot: WorldSlot): string {
    switch (slot.action) {
      case 'sit':
        return 'Сесть';
      case 'sleep':
        return 'Лечь спать';
      case 'open_storage':
        return 'Открыть сундук';
      case 'toggle_light':
        return p.state.on ? 'Выключить свет' : 'Включить свет';
      case 'toggle_door':
        return p.state.open ? 'Закрыть дверь' : 'Открыть дверь';
      default:
        return 'Осмотреть';
    }
  }

  /** Объект перед персонажем в пределах досягаемости, не за стеной и не за спиной. */
  private findTarget(): Interactable | null {
    const reach = this.game.content.character.interaction.reach;
    const m = this.player.motor;
    const dir = directionVector(m.facing);
    const feet = { x: m.x, y: m.y - 3 };
    const probe = { x: feet.x + dir.x * reach * 0.6, y: feet.y + dir.y * reach * 0.6 };
    let best: Interactable | null = null;
    let bestD = Infinity;
    for (const it of this.interactables) {
      const c = closestPoint(it.area, probe);
      const d = Math.hypot(c.x - probe.x, c.y - probe.y);
      if (d > reach * 0.75) continue;
      const toObj = { x: c.x - feet.x, y: c.y - feet.y };
      if (toObj.x * dir.x + toObj.y * dir.y < -4) continue;
      if (!this.collisions.segmentClear(feet, closestPoint(it.area, feet), it.ignore)) continue; // не через стену
      if (d < bestD) {
        bestD = d;
        best = it;
      }
    }
    return best;
  }

  private async runInteractable(it: Interactable): Promise<void> {
    if (it.facing === undefined) {
      const c = closestPoint(it.area, { x: this.player.motor.x, y: this.player.motor.y });
      const dx = c.x - this.player.motor.x;
      const dy = c.y - this.player.motor.y;
      this.player.face(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
    }
    await it.run();
  }

  /** Автоподход: путь к ближайшей доступной точке, поворот, действие. */
  private approach(it: Interactable): void {
    const from = { x: this.player.motor.x, y: this.player.motor.y };
    let best: { path: Point[]; len: number } | null = null;
    for (const a of it.approaches) {
      if (!this.nav.canStand(a)) continue;
      const path = this.nav.findPath(from, a);
      if (!path) continue;
      let len = 0;
      let prev = from;
      for (const p of path) {
        len += Math.hypot(p.x - prev.x, p.y - prev.y);
        prev = p;
      }
      if (!best || len < best.len) best = { path, len };
    }
    if (!best) {
      this.game.toast('Сюда не подойти');
      return;
    }
    this.startAuto(best.path, () => {
      if (it.facing) this.player.face(it.facing);
      else {
        const c = closestPoint(it.area, { x: this.player.motor.x, y: this.player.motor.y });
        const dx = c.x - this.player.motor.x;
        const dy = c.y - this.player.motor.y;
        this.player.face(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
      }
      void this.runInteractable(it);
    });
  }

  private startAuto(path: Point[], onArrive?: () => void): void {
    if (!this.player.state.rules.canMove) return;
    this.auto = { follower: new PathFollower(path, this.game.content.character.movement.autoMoveArriveRadius), onArrive };
    this.player.clearPose();
    this.player.state.enter('autoMoving');
  }

  /** Застряли: если цель рядом — считаем, что пришли; иначе один раз пересчитываем путь. */
  private recoverAuto(pos: Point): void {
    const auto = this.auto!;
    const dest = auto.follower.destination!;
    if (Math.hypot(dest.x - pos.x, dest.y - pos.y) < 4) {
      this.cancelAuto();
      auto.onArrive?.();
      return;
    }
    const path = auto.retried ? null : this.nav.findPath(pos, dest);
    if (!path) {
      this.cancelAuto();
      this.game.toast('Сюда не пройти');
      return;
    }
    this.auto = { follower: new PathFollower(path, this.game.content.character.movement.autoMoveArriveRadius), onArrive: auto.onArrive, retried: true };
  }

  private cancelAuto(): void {
    if (!this.auto) return;
    this.auto = null;
    if (this.player.state.state === 'autoMoving') this.player.state.finish();
  }

  private async runEntity(e: Entity): Promise<void> {
    const def = e.def.interaction;
    if (!def) return;
    if (def.transition) {
      await this.transition(def.transition.map, def.transition.spawn);
      return;
    }
    await this.player.playAction({ clip: 'interact' });
    if (def.script) await this.runDialogue(def.script);
  }

  private async runFurniture(p: PlacedFurniture, slot: WorldSlot): Promise<void> {
    const b = this.sys.building;
    const res = this.sys.reservations;
    const world = this.session.world;
    switch (slot.action) {
      case 'sit': {
        if (!res.reserve(p.uid, slot.id, 'player') || !slot.position) return;
        const standUp = slot.approaches.find((a) => this.nav.canStand(a)) ?? { x: this.player.motor.x, y: this.player.motor.y };
        this.player.motor.teleport(slot.position.x, slot.position.y, slot.facing);
        this.player.holdPose('sit', 'sitting', slot.facing, () => {
          res.release(p.uid, slot.id, 'player');
          this.player.motor.teleport(standUp.x, standUp.y);
        });
        world.setFlag('furniture.sat', true);
        return;
      }
      case 'sleep': {
        if (!res.reserve(p.uid, slot.id, 'player')) return;
        await this.runDialogue('dialogue.bed.sleep');
        if (!this.pendingSleep) {
          res.release(p.uid, slot.id, 'player');
          return;
        }
        this.pendingSleep = false;
        if (slot.position) this.player.motor.teleport(slot.position.x, slot.position.y);
        this.player.holdPose('sleep', 'sleeping', slot.facing, () => res.release(p.uid, slot.id, 'player'));
        await sleep(400);
        await this.endDay('sleep');
        return;
      }
      case 'open_storage': {
        const storage = b.storage(p.uid);
        if (!storage || !res.reserve(p.uid, slot.id, 'player')) return;
        await this.player.playAction({ clip: 'interact', facing: slot.facing, onEvent: (ev) => ev === 'item_attach' && b.setState(p.uid, { open: true }) });
        void this.game.audio.playSfx('sfx.chest_open');
        this.furniture.rebuild(this.map.id, this.collisions);
        world.setFlag('furniture.storage_opened', true);
        this.hud.refreshQuests();
        this.openPanel(
          (close) => openChest(this.game, b.definition(p.furnitureId)!.name, storage, close, () => this.hud.renderToolbar()),
          () => {
            b.setState(p.uid, { open: false });
            res.release(p.uid, slot.id, 'player');
            this.furniture.rebuild(this.map.id, this.collisions);
          },
        );
        return;
      }
      case 'toggle_light':
      case 'toggle_door': {
        // Переключение происходит на событии анимации, а не в момент нажатия.
        await this.player.playAction({
          clip: 'interact',
          facing: slot.facing,
          onEvent: (ev) => {
            if (ev !== 'item_attach') return;
            if (slot.action === 'toggle_light') {
              b.setState(p.uid, { on: !p.state.on });
              world.setFlag('furniture.light_toggled', true);
              void this.game.audio.playSfx('sfx.lamp_toggle');
            } else {
              b.setState(p.uid, { open: !p.state.open });
              void this.game.audio.playSfx('sfx.door');
            }
            this.furniture.rebuild(this.map.id, this.collisions);
            this.nav.invalidate();
            this.hud.refreshQuests();
          },
        });
        return;
      }
      default:
        await this.player.playAction({ clip: 'interact', facing: slot.facing });
        await this.runDialogue('dialogue.table.inspect');
    }
  }

  // ---------- Предметы и инструменты ----------

  private selectedItem(): ItemDefinition | undefined {
    const inv = this.session.inventory;
    const slot = inv.slots[inv.selected];
    return slot ? this.game.content.item(slot.itemId) : undefined;
  }

  /** Применить выбранный предмет (Пробел / левая кнопка мыши / экранная кнопка). */
  private async useSelected(): Promise<void> {
    const item = this.selectedItem();
    const use = item?.use;
    if (!item || !use) {
      if (item?.category === 'furniture' || item?.category === 'decor') this.game.toast('Мебель и декор ставятся в режиме строительства (B)');
      return;
    }
    const sys = this.sys;
    if (use.type === 'consume') {
      await this.player.playAction({
        clip: use.clip,
        onEvent: (ev) => {
          if (ev !== 'item_attach') return;
          if (!this.session.inventory.remove(item.id, 1)) return;
          for (const [stat, v] of Object.entries(use.restore ?? {})) sys.stats.restore(stat as 'energy', v ?? 0);
          if (use.effect) {
            sys.effects.apply(use.effect, item.id);
            this.fx.spawn('fx.status.sparkle', this.player.motor.x, this.player.motor.y - 30, { life: 0.6, z: this.player.motor.y + 1 });
            this.game.toast(`${item.name}: ${sys.effects.definition(use.effect)?.name ?? ''}`);
          }
          void this.game.audio.playSfx('sfx.eat');
          this.session.world.setFlag('item.consumed_any', true);
          this.hud.renderToolbar();
          this.hud.updateStats();
        },
      });
      return;
    }
    // Инструмент: энергия тратится на работу, а не на ходьбу.
    const cost = Math.max(0, Math.round((use.energy ?? 0) * sys.effects.value('energyCost', 1)));
    if (sys.stats.get('energy') < cost) {
      this.game.toast('Нет сил. Нужно отдохнуть или перекусить.');
      return;
    }
    const view = this.player.view;
    if (use.overlay && view) view.setOverlay(use.overlay);
    let applied = false;
    await this.player.playAction({
      clip: use.clip,
      state: 'usingTool',
      onEvent: (ev) => {
        if (applied || (ev !== 'tool_impact' && ev !== 'water_release')) return;
        applied = true; // ровно одно применение за взмах
        sys.stats.spend('energy', cost);
        const front = this.frontBox(12);
        if (ev === 'water_release') {
          this.fx.spawn('fx.water.pour', front.x + 8, front.y + 6, { life: 0.5 });
          void this.game.audio.playSfx('sfx.water_pour');
        } else {
          this.fx.spawn('fx.tool.impact', front.x + 8, front.y + 6, { life: 0.4 });
          this.hitDebris(item, front);
        }
        if (use.skill) sys.skills.addXp(use.skill, use.xp ?? 1);
        this.session.world.setFlag('tool.used', true);
        this.hud.updateStats();
      },
    });
    if (use.overlay && view) view.setOverlay(null);
  }

  private frontBox(dist: number): Box {
    const m = this.player.motor;
    const d = directionVector(m.facing);
    return { x: m.x + d.x * dist - 8, y: m.y - 6 + d.y * dist - 6, w: 16, h: 12 };
  }

  private hitDebris(item: ItemDefinition, front: Box): void {
    const use = item.use!;
    const targets = use.targets ?? [];
    if (!targets.length) return;
    const hit = this.entities.byMap(this.map.id).find((e) => {
      if (!(e.def.tags ?? []).some((tg) => targets.includes(tg))) return false;
      const c = worldCollider(e) ?? { x: e.x - 6, y: e.y - 6, w: 12, h: 6 };
      return boxesOverlap(c, front);
    });
    if (!hit) return;
    const world = this.session.world;
    world.updateEntity(hit.id, { removed: true });
    this.collisions.removeStatic(hit.id);
    this.entityViews.get(hit.id)?.destroy();
    this.entityViews.delete(hit.id);
    this.entities.remove(hit.id);
    this.nav.invalidate();
    const reward = use.yield?.[hit.def.id];
    if (reward) {
      const left = this.session.inventory.add(reward[0], reward[1]);
      const name = this.game.content.item(reward[0])?.name ?? reward[0];
      this.game.toast(left ? 'Сумка полна' : `+${reward[1] - left} ${name}`);
      this.hud.renderToolbar();
    }
    world.incrementFlag('debris.cleared');
    void this.game.audio.playSfx(hit.def.tags?.includes('breakable') ? 'sfx.tool_mine' : hit.def.tags?.includes('cuttable') ? 'sfx.tool_cut' : 'sfx.tool_chop');
    this.hud.refreshQuests();
  }

  /** Сотворить заклинание: эффект применяется на событии spell_release, ровно один раз. */
  async castSpell(id: string): Promise<string> {
    const magic = this.sys.magic;
    const check = magic.canCast(id);
    if (!check.ok) {
      const reasons: Record<string, string> = {
        locked: 'заклинание не открыто',
        mana: 'не хватает маны',
        cooldown: 'перезарядка',
        level: 'мал уровень школы',
        condition: 'условия не выполнены',
        planned: 'запланировано на следующих этапах',
        not_implemented: 'нет обработчика эффекта',
        unknown: 'неизвестное заклинание',
      };
      this.game.toast(`Нельзя: ${reasons[check.reason]}`);
      return `отказ: ${check.reason}`;
    }
    const spell = magic.registry.get(id)!;
    let released = false;
    const ok = await this.player.playAction({
      clip: spell.animation,
      state: 'casting',
      onEvent: (ev) => {
        if (ev !== 'spell_release' || released) return;
        released = magic.release(id);
        if (released) {
          this.fx.spawn(spell.vfx, this.player.motor.x, this.player.motor.y - 4, { life: 0.7, z: this.player.motor.y - 1 });
          void this.game.audio.playSfx(spell.sfx);
        }
      },
    });
    this.hud.updateStats();
    return ok && released ? `${spell.name}: мана −${spell.manaCost}` : 'прервано';
  }

  // ---------- Указатель: щелчок/касание по миру ----------

  private screenToWorld(clientX: number, clientY: number): Point {
    const r = this.game.app.canvas.getBoundingClientRect();
    const dx = (clientX - r.left) * this.game.dpr;
    const dy = (clientY - r.top) * this.game.dpr;
    return { x: (dx - this.worldLayer.x) / this.scale, y: (dy - this.worldLayer.y) / this.scale };
  }

  private handlePointer(e: PointerEvent): void {
    if (this.modal !== 'none' || !this.player.state.rules.canMove) return;
    const p = this.screenToWorld(e.clientX, e.clientY);
    const hit = this.collectInteractables()
      .filter((it) => p.x >= it.bounds.x && p.x <= it.bounds.x + it.bounds.w && p.y >= it.bounds.y && p.y <= it.bounds.y + it.bounds.h)
      .sort((a, b) => b.bounds.y + b.bounds.h - (a.bounds.y + a.bounds.h))[0];
    if (hit) {
      // Объект рядом и виден — сразу; иначе автоподход.
      this.interactables = this.collectInteractables();
      if (this.findTarget()?.key === hit.key) void this.runInteractable(hit);
      else this.approach(hit);
      return;
    }
    const item = this.selectedItem();
    if (e.pointerType === 'mouse' && e.button === 0 && item?.use) {
      const dx = p.x - this.player.motor.x;
      const dy = p.y - this.player.motor.y;
      this.player.face(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
      this.actionBuffer.push('use', this.time * 1000);
      return;
    }
    const path = this.nav.findPath({ x: this.player.motor.x, y: this.player.motor.y }, p);
    if (path) {
      this.startAuto(path);
      this.fx.spawn('fx.dust', p.x, p.y, { life: 0.3 });
    }
  }

  // ---------- Диалоги ----------

  /** Диалог поверх мира: время стоит, персонаж в состоянии dialogue. */
  async runDialogue(scriptId: string): Promise<void> {
    if ((this.modal !== 'none' && this.modal !== 'transition') || this.runner.isRunning) return;
    const s = this.session;
    const prevModal = this.modal;
    this.modal = 'dialogue';
    s.clock.pause('dialogue');
    this.player.state.force('dialogue');
    this.hud.setPrompt(null);
    this.hud.setVisible(false);
    this.touch.el.hidden = true;
    try {
      const ctx = s.scriptContext(async (action) => {
        if (action === 'sleep') this.pendingSleep = true;
      });
      await this.runner.run(scriptId, new VNPresenter(this.game, 'dialogue', ctx.vars), ctx);
    } catch (err) {
      console.error(`[World] ошибка диалога ${scriptId}`, err);
    } finally {
      s.clock.resume('dialogue');
      this.player.state.finish();
      this.modal = prevModal === 'transition' ? 'transition' : 'none';
      this.hud.setVisible(true);
      this.touch.el.hidden = false;
      this.game.input.reset();
      this.actionBuffer.clear();
      this.interactCooldownUntil = this.time + 0.25;
    }
    if (this.pendingSleep && scriptId !== 'dialogue.bed.sleep') {
      this.pendingSleep = false;
      await this.endDay('sleep');
    }
  }

  // ---------- Смена дня ----------

  /** Завершение дня: сон или 02:00. Календарь продвигается ровно один раз. */
  async endDay(reason: 'sleep' | 'exhausted'): Promise<void> {
    if (this.dayEnding) return;
    this.dayEnding = true;
    const s = this.session;
    const sys = this.sys;
    try {
      if (reason === 'exhausted') {
        while (this.modal !== 'none') await sleep(50);
        await this.runDialogue(this.game.content.index.scripts_daily.exhausted);
      }
      this.modal = 'transition';
      s.clock.pause('transition');
      this.player.state.force('transition');
      this.cancelAuto();
      await this.game.fade('black', 700);
      s.calendar.advanceDay();
      s.clock.startNewDay();
      // Сон восстанавливает силы; если упасть от усталости — только половину энергии.
      sys.stats.fill('health');
      sys.stats.fill('mana');
      if (reason === 'sleep') sys.stats.fill('energy');
      else sys.stats.set('energy', Math.max(sys.stats.get('energy'), sys.stats.max('energy') / 2));
      sys.reservations.releaseActor('player');
      this.player.clearPose();
      if (this.map.id !== HOME_MAP) {
        this.unloadMap();
        s.mapId = HOME_MAP;
        await this.loadMap(HOME_MAP);
      }
      s.pendingSpawn = 'bed';
      this.placePlayer();
      if (!this.bedWakePoint()) {
        s.pendingSpawn = 'spawn.entry';
        this.placePlayer();
      }
      for (const [id, view] of this.entityViews) {
        const e = this.entities.get(id);
        if (e) {
          view.destroy();
          this.entityViews.set(id, this.createEntityView(e));
        }
      }
      sys.evaluateUnlocks();
      this.hud.update(this.lighting.phaseAt(s.clock.displayMinute));
      const card = h('div', { class: 'day-card', text: t('day.newDay', { season: t(`season.${s.calendar.season}`), day: s.calendar.day }) });
      document.body.append(card);
      requestAnimationFrame(() => card.classList.add('on'));
      await this.save(AUTOSAVE_SLOT, false);
      await sleep(900);
      card.classList.remove('on');
      setTimeout(() => card.remove(), 600);
      this.camera.centerOn(this.player.motor.x, this.player.motor.y);
      await this.game.fade('clear', 700);
    } finally {
      s.clock.resume('transition');
      this.player.state.finish();
      this.modal = 'none';
      this.dayEnding = false;
    }
  }

  // ---------- Меню, панели, строительство, отладка ----------

  private openPanel(build: (close: () => void) => () => void, onClosed?: () => void): void {
    if (this.modal !== 'none') return;
    this.modal = 'menu';
    this.session.clock.pause('menu');
    this.hud.setPrompt(null);
    this.cancelAuto();
    this.closeModal = build(() => {
      this.closeModal = null;
      this.session.clock.resume('menu');
      this.modal = 'none';
      this.game.input.reset();
      onClosed?.();
      this.hud.renderToolbar();
      this.hud.updateStats();
    });
  }

  private onHudButton(b: HudButton): void {
    switch (b) {
      case 'inventory':
        return this.openPanel((close) => openInventory(this.game, close, () => this.hud.renderToolbar()));
      case 'journal':
        return this.openPanel((close) => openJournal(this.game, close, (id) => setTimeout(() => void this.castSpell(id), 50)));
      case 'map':
        return this.openPanel((close) =>
          openModal(
            this.game,
            (c) => {
              const big = h('canvas', { class: 'hud-minimap-canvas', style: 'width:min(720px,88vw);image-rendering:pixelated' }) as HTMLCanvasElement;
              big.width = this.hud.minimap.width;
              big.height = this.hud.minimap.height;
              big.getContext('2d')!.drawImage(this.hud.minimap, 0, 0);
              return h('div', { class: 'panel ornate modal wide' }, h('h2', { text: this.map.name }), big, h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: 'Закрыть', onclick: c })));
            },
            close,
          ),
        );
      case 'build':
        return void this.enterBuild();
      case 'menu':
        return this.openPause();
    }
  }

  private enterBuild(): void {
    if (this.modal !== 'none') return;
    if (!this.sys.hasUnlock('unlock.build_mode')) {
      this.game.toast('Строительство откроется, когда вы войдёте в дом');
      return;
    }
    if (!this.sys.building.areasOn(this.map.id).length) {
      this.game.toast('Здесь строить нельзя — зайдите в дом');
      return;
    }
    this.modal = 'build';
    this.cancelAuto();
    this.session.clock.pause('build');
    this.player.state.force('building');
    this.hud.setBuildMode(true);
    this.hud.setPrompt(null);
    this.touch.el.hidden = true;
    this.build = new BuildMode(this.game, {
      map: this.map,
      worldLayer: this.overlayLayer,
      objectLayer: this.objectLayer,
      playerCell: () => [Math.floor(this.player.motor.x / 16), Math.floor((this.player.motor.y - 3) / 16)],
      screenToWorld: (x, y) => this.screenToWorld(x, y),
      onChanged: () => {
        this.furniture.rebuild(this.map.id, this.collisions);
        this.rooms.rebuild(this.map);
        this.nav.invalidate();
        this.hud.renderToolbar();
        this.hud.refreshQuests();
      },
      onExit: () => {
        this.build = null;
        this.furniture.rebuild(this.map.id, this.collisions);
        this.nav.invalidate();
        this.session.clock.resume('build');
        this.player.state.finish();
        this.hud.setBuildMode(false);
        this.touch.el.hidden = false;
        this.modal = 'none';
        this.game.input.reset();
        this.sys.evaluateUnlocks();
      },
    });
    this.build.enter();
  }

  private openPause(): void {
    this.openPanel((close) =>
      openModal(
        this.game,
        (c) =>
          h(
            'div',
            { class: 'panel ornate modal pause-menu', role: 'dialog', 'aria-label': t('pause.title') },
            h('h2', { text: t('pause.title') }),
            h(
              'div',
              { class: 'menu-buttons' },
              h('button', { class: 'btn', type: 'button', text: t('pause.resume'), onclick: c }),
              h('button', { class: 'btn', type: 'button', text: t('pause.save'), onclick: () => void this.save(MANUAL_SLOT, true) }),
              h('button', { class: 'btn', type: 'button', text: t('pause.settings'), onclick: () => openModal(this.game, (cc) => settingsPanel(this.game, cc)) }),
              h('button', {
                class: 'btn',
                type: 'button',
                text: t('pause.gallery'),
                onclick: () => openModal(this.game, (cc) => galleryPanel(this.game, cc, (id) => void this.replayCutscene(id))),
              }),
              h('button', { class: 'btn light', type: 'button', text: 'Режим отладки (F9)', onclick: () => (c(), setTimeout(() => this.openDebugMode(), 30)) }),
              h('button', {
                class: 'btn light',
                type: 'button',
                text: t('pause.toMenu'),
                onclick: async () => {
                  c();
                  await this.save(AUTOSAVE_SLOT, false);
                  const { MainMenuScene } = await import('./MainMenuScene');
                  await this.game.setScene(new MainMenuScene(this.game));
                },
              }),
            ),
          ),
        close,
      ),
    );
  }

  /** Режим отладки: проверка магии, эффектов, характеристик и переходов. */
  private openDebugMode(): void {
    const sys = this.sys;
    const s = this.session;
    const actions: DebugAction[] = [
      {
        label: 'Пробудить магию',
        run: () => {
          s.world.setFlag('story.magic_awakened', true);
          sys.evaluateUnlocks();
          this.hud.updateStats();
          return sys.hasUnlock('unlock.magic') ? 'магия открыта, мана видна' : 'не удалось';
        },
      },
      { label: 'Сотворить «Светлячок»', run: () => new Promise<string>((r) => setTimeout(() => void this.castSpell('spell.household.glow').then(r), 60)) },
      { label: 'Энергия −30', run: () => (sys.stats.set('energy', sys.stats.get('energy') - 30), this.hud.updateStats(), `энергия ${sys.stats.get('energy')}`) },
      { label: 'Мана −30', run: () => (sys.stats.set('mana', sys.stats.get('mana') - 30), this.hud.updateStats(), `мана ${sys.stats.get('mana')}`) },
      { label: 'Восстановить всё', run: () => (['health', 'energy', 'mana'] as const).forEach((k) => sys.stats.fill(k)) },
      { label: 'Эффект «Лёгкий шаг»', run: () => (sys.effects.apply('effect.swift_step', 'debug'), this.hud.updateStats(), `скорость ×${sys.effects.value('speed', 1)}`) },
      { label: 'Эффект «Поток маны»', run: () => (sys.effects.apply('effect.mana_flow', 'debug'), this.hud.updateStats(), 'готово') },
      { label: '+1 игровой час', run: () => (s.clock.setMinute(s.clock.exactMinute + 60), this.onClockTick(s.clock.displayMinute), `время ${s.clock.displayMinute}`) },
      { label: 'Ночь (22:00)', run: () => (s.clock.setMinute(22 * 60), this.onClockTick(22 * 60), 'готово') },
      { label: 'Выдать мебель', run: () => (['chair_wood', 'table_small', 'chest_wood', 'lamp_floor'].forEach((f) => s.inventory.add(`item.furniture.${f}`, 1)), this.hud.renderToolbar(), 'готово') },
      { label: 'Перейти в дом', run: () => (setTimeout(() => void this.transition(HOME_MAP, 'spawn.entry'), 50), 'переход') },
      { label: 'Перейти на ферму', run: () => (setTimeout(() => void this.transition('map.farm', 'spawn.house_door'), 50), 'переход') },
      { label: 'Коллизии (F3)', run: () => ((this.debugColliders = !this.debugColliders), this.drawDebug(), this.debugColliders ? 'вкл' : 'выкл') },
      {
        label: 'Состояние',
        run: () =>
          JSON.stringify({ state: this.player.state.state, anim: this.player.anim.current, stats: sys.stats.serialize().values, effects: sys.effects.list.map((e) => e.id), unlocks: sys.unlocks.serialize().unlocked }),
      },
    ];
    this.openPanel((close) => openDebug(this.game, actions, close));
  }

  private async replayCutscene(id: string): Promise<void> {
    await this.save(AUTOSAVE_SLOT, false);
    await this.game.setScene(
      new CutsceneScene(this.game, id, async () => {
        await this.game.setScene(new WorldScene(this.game), { fade: false });
      }),
    );
  }

  async save(slot: string, notify: boolean): Promise<void> {
    const s = this.session;
    s.mapId = this.map.id;
    s.position = { x: this.player.motor.x, y: this.player.motor.y };
    s.facing = this.player.facing;
    try {
      await this.game.saves.save(s.toSave(slot));
      if (notify) {
        this.game.toast(t('pause.saved'));
        void this.game.audio.playSfx('sfx.save');
      }
    } catch (err) {
      console.error('[Save] ошибка сохранения', err);
      this.game.toast(`Ошибка сохранения: ${String(err)}`, 4000);
    }
  }

  private selectSlot(i: number): void {
    this.session.inventory.select(i);
    this.hud.renderToolbar();
  }

  private updatePrompt(): void {
    const prompt = this.target?.prompt ?? null;
    const touch = this.game.input.lastDevice === 'touch';
    this.hud.setPrompt(prompt ? (touch ? t('prompt.interact.touch', { action: prompt }) : t('prompt.interact.keyboard', { action: prompt })) : null);
    const label = prompt ?? t('touch.action');
    if (label !== this.lastTouchLabel) {
      this.lastTouchLabel = label;
      const btn = this.touch.el.querySelector('[data-action="interact"]');
      if (btn) btn.textContent = label;
    }
  }

  // ---------- Окружение ----------

  private onFootstep(): void {
    const m = this.player.motor;
    const req = this.env.footstep(surfaceAt(this.map, m.x, m.y - 2), m.x, m.y, this.time * 1000);
    if (req.sound) void this.game.audio.playSfx(req.sound);
    if (req.particle) this.fx.spawn(req.particle, m.x + (Math.random() - 0.5) * 6, m.y - 1, { life: 0.4, vy: -6, z: m.y - 0.5 });
  }

  private updateAmbient(dt: number): void {
    this.ambientTimer += dt;
    if (this.ambientTimer < 1) return;
    this.ambientTimer = 0;
    const amb = this.game.content.surfaces.ambient;
    const view = { x: this.camera.x, y: this.camera.y, w: this.camera.viewWidth, h: this.camera.viewHeight };
    const inView = (p: Point) => p.x > view.x && p.x < view.x + view.w && p.y > view.y && p.y < view.y + view.h;
    if (amb.leafFall.seasons.includes(this.session.calendar.season) && Math.random() < amb.leafFall.perMinute / 60) {
      const trees = this.treeTops.filter(inView);
      const tree = trees[Math.floor(Math.random() * trees.length)];
      if (tree) this.fx.spawn(amb.leafFall.asset, tree.x + (Math.random() - 0.5) * 24, tree.y, { life: 3, vx: 6, vy: 14, z: tree.y + 60 });
    }
    if (Math.random() < amb.waterSparkle.perMinute / 60) {
      const water = this.waterTiles.filter(inView);
      const w = water[Math.floor(Math.random() * water.length)];
      if (w) this.fx.spawn(amb.waterSparkle.asset, w.x, w.y, { life: 0.8, z: w.y - 100 });
    }
  }

  private lightSources(): LightSource[] {
    const list = mapLightSources(this.map.lights);
    const b = this.sys.building;
    for (const p of b.onMap(this.map.id)) {
      const light = b.definition(p.furnitureId)?.function?.light;
      if (!light) continue;
      list.push({ id: `lamp:${p.uid}`, x: p.tx * 16 + light.offset[0], y: p.ty * 16 + light.offset[1] + 16, asset: light.asset, radius: light.radius, color: parseInt(light.color.slice(1), 16), when: 'always', on: !!p.state.on });
    }
    const glow = this.sys.effects.value('lightRadius', 0);
    if (glow > 0) {
      const pp = this.player.motor.interpolated(1);
      list.push({ id: 'player:glow', x: pp.x, y: pp.y - 16, asset: 'light.lantern', radius: glow, color: 0xc8ecff, when: 'always', on: true });
    }
    return list;
  }

  // ---------- Отрисовка ----------

  resize(w: number, hgt: number): void {
    this.scale = this.game.pixelScale;
    this.worldLayer.scale.set(this.scale);
    this.camera?.setViewSize(w / this.scale, hgt / this.scale);
    if (this.player && this.camera) this.camera.centerOn(this.player.motor.x, this.player.motor.y);
  }

  render(alpha: number, frameDt: number): void {
    if (!this.camera) return;
    const s = this.session;
    this.player.render(alpha);
    const p = this.player.motor.interpolated(alpha);
    this.shadow.position.set(Math.round(p.x), Math.round(p.y));
    this.shadow.zIndex = p.y - 0.2;

    if (this.scale !== this.game.pixelScale) this.resize(this.game.deviceWidth, this.game.deviceHeight);
    this.camera.follow(p.x, p.y - 12, frameDt);
    this.worldLayer.x = -this.camera.renderX * this.scale;
    this.worldLayer.y = -this.camera.renderY * this.scale;

    // Освещение по времени суток (интерьер днём немного темнее улицы).
    const c = this.lighting.colorAt(s.clock.exactMinute);
    const k = this.map.indoor ? 0.92 : 1;
    this.tinted.tint = rgbToNumber({ r: c.r * k, g: c.g * k, b: c.b * k });
    // Свет из окон и фонарей заметен только в сумерках и ночью.
    const darkness = Math.max(0, Math.min(1, (1 - (c.r + c.g + c.b) / (3 * 255)) * 2 - 0.5));
    this.lights.sync(this.lightSources(), darkness);

    // Частичное скрытие крупных объектов, закрывающих героя.
    for (const [id, view] of this.entityViews) {
      const e = this.entities.get(id);
      if (!e || !(e.def.tags ?? []).some((tg) => OCCLUDER_TAGS.includes(tg))) continue;
      const b = spriteBounds(view);
      const covers = e.y > p.y + 2 && p.x > b.x && p.x < b.x + b.w && p.y - 20 > b.y && p.y - 20 < e.y - 6;
      const target = covers ? 0.5 : 1;
      view.alpha += (target - view.alpha) * Math.min(1, frameDt * 10);
    }

    // Значок взаимодействия над объектом.
    const target = this.target;
    this.interactIcon.visible = !!target && this.modal === 'none';
    if (target) {
      this.interactIcon.position.set(Math.round(target.bounds.x + target.bounds.w / 2), Math.round(target.bounds.y - 2 + Math.sin(this.time * 4) * 1.5));
      this.interactIcon.texture = this.interactFrames[Math.floor(this.time * 6) % this.interactFrames.length];
    }
    const mapW = this.map.width * this.map.tileSize;
    const mapH = this.map.height * this.map.tileSize;
    this.hud.setMinimapPlayer(p.x / mapW, p.y / mapH);
    if (this.debugColliders) this.drawDebug();
  }

  private updateMinimap(): void {
    try {
      const canvas = this.game.app.renderer.extract.canvas({ target: this.tileRenderer.below }) as HTMLCanvasElement;
      this.hud.setMinimapImage(canvas, this.map.width / this.map.height);
    } catch (err) {
      console.warn('[World] миникарта недоступна', err);
      this.hud.setMinimapImage(null, this.map.width / this.map.height);
    }
  }

  /** F3: отладочная отрисовка коллизий, коллайдера персонажа, зон и маршрута. */
  private drawDebug(): void {
    const g = this.debugLayer;
    g.clear();
    if (!this.debugColliders) return;
    const ts = this.map.tileSize;
    for (let y = 0; y < this.map.height; y++)
      for (let x = 0; x < this.map.width; x++) if (this.collisions.isSolidTile(x, y)) g.rect(x * ts, y * ts, ts, ts);
    g.fill({ color: 0xff0000, alpha: 0.18 });
    for (const e of this.entities.byMap(this.map.id)) {
      const b = worldCollider(e);
      if (b) g.rect(b.x, b.y, b.w, b.h);
    }
    for (const fp of this.sys.building.onMap(this.map.id)) {
      const b = this.sys.building.worldCollider(fp);
      if (b) g.rect(b.x, b.y, b.w, b.h);
    }
    g.stroke({ color: 0xffff00, width: 1, alpha: 0.9 });
    const pb = this.player.motor.colliderAt();
    g.rect(pb.x, pb.y, pb.w, pb.h).stroke({ color: 0x00ffff, width: 1 });
    for (const z of this.map.zones) g.rect(z.box.x, z.box.y, z.box.w, z.box.h).stroke({ color: z.type === 'exit' ? 0xff8800 : 0x00ff00, width: 1 });
    if (this.auto) {
      let prev = { x: this.player.motor.x, y: this.player.motor.y };
      for (const pt of this.auto.follower.points) {
        g.moveTo(prev.x, prev.y).lineTo(pt.x, pt.y);
        prev = pt;
      }
      g.stroke({ color: 0xffffff, width: 1 });
    }
  }
}

function spriteBounds(s: Sprite): Box {
  return { x: s.x - s.width * s.anchor.x, y: s.y - s.height * s.anchor.y, w: s.width, h: s.height };
}

function closestPoint(b: Box, p: Point): Point {
  return { x: Math.max(b.x, Math.min(p.x, b.x + b.w)), y: Math.max(b.y, Math.min(p.y, b.y + b.h)) };
}

function hashString(s: string): number {
  let hsh = 2166136261;
  for (let i = 0; i < s.length; i++) hsh = Math.imul(hsh ^ s.charCodeAt(i), 16777619);
  return hsh >>> 0;
}
