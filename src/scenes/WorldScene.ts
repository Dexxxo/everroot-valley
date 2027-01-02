import { openCommunity, openMill } from '../ui/EconomyPanels';
import { PLAYER_ID } from '../systems/RelationshipSystem';
import { WaterLayer } from '../world/WaterLayer';
import { qualityOf } from '../systems/InventorySystem';
import { evaluateQuest } from '../systems/QuestSystem';
import { compassPoint, indexMap, type CompassWorld, type MapIndexEntry, type TiledLike } from '../systems/QuestCompass';
import { CompassView } from '../ui/CompassView';
import { ObjectShadows, type ShadowCaster } from '../world/ObjectShadows';
import { CHIMNEYS, TownFx } from '../world/TownFx';
import { mergeLayouts } from '../systems/AnimationSystem';
import { ColorMatrixFilter, Container, Graphics, Sprite, TilingSprite, type Texture } from 'pixi.js';
const DEBUG_UI = (() => {
  try {
    return new URLSearchParams(location.search).has('debug') || localStorage.getItem('everroot.debug') === '1';
  } catch {
    return false;
  }
})();
import type { Game, Scene } from '../Game';
import { EntityManager, worldCollider, type Entity } from '../core/EntityManager';
import { t } from '../core/i18n';
import type { GameSession } from '../core/Session';
import type { Box, FacingDirection, ItemDefinition, MapZone } from '../data/types';
import type { BuildArea, PlacedFurniture, WorldSlot } from '../systems/BuildingSystem';
import { CameraController } from '../systems/CameraController';
import { CollisionSystem, boxesOverlap } from '../systems/CollisionSystem';
import { ScriptRunner, interpolate } from '../systems/CutsceneSystem';
import { EnvironmentalReactionSystem, resolveSurface } from '../systems/EnvironmentSystem';
import { LightingModel, rgbToNumber } from '../systems/LightingSystem';
import { NavigationSystem, PathFollower, type Point } from '../systems/NavigationSystem';
import { AUTOSAVE_SLOT } from '../systems/SaveSystem';
import { Hud, type HudButton } from '../ui/Hud';
import { TouchControls } from '../ui/TouchControls';
import { VNPresenter } from '../ui/VNPresenter';
import { openChest, openDebug, openInventory, openJournal, type DebugAction } from '../ui/WorldPanels';
import { openLetter, openShipping, openShop, showMorningSummary } from '../ui/FarmPanels';
import { FarmLayer } from '../world/FarmLayer';
import { NpcController } from '../world/NpcController';
import { FarmActionController } from '../world/FarmActions';
import { hashRoll } from '../systems/FarmingSystem';
import type { DayReport } from '../core/SessionSystems';
import { h, sleep } from '../ui/dom';
import { galleryPanel, openModal, settingsPanel } from '../ui/panels';
import { BuildMode } from '../world/BuildMode';
import { Character } from '../world/Character';
import { directionVector } from '../world/CharacterMotor';
import { ActionBuffer } from '../world/CharacterStateMachine';
import { CharacterView } from '../world/CharacterView';
import { applyTileCollisions, findZone, loadTiledMap, surfaceAt, type TileMapData } from '../world/TileMap';
import { TileMapRenderer } from '../world/TileMapRenderer';
import { WorldObjectView } from '../world/WorldObjectView';
import type { Pickup } from '../systems/WorldObjectLifecycle';
import { FurnitureLayer, FxLayer, LightLayer, RoomRenderer, mapLightSources, registerSoftPlaceholders, type LightSource } from '../world/WorldLayers';
import { CutsceneScene } from './CutsceneScene';
import type { ActOptions, DialogueStage } from '../systems/SceneDirection';
import { SUPPLY_CRATE_ID, SUPPLY_PENDING, takeSupplyCrate } from '../core/Session';
import { groupLevel, resolveLights, type LightGroupDef } from '../systems/LightGroups';
import { MusicDirector, pickAmbience, type MusicContext } from '../systems/MusicDirector';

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

/** 0.7.17: указатель карт для компаса — грузится один раз за запуск. */
let MAP_INDEX: Promise<Map<string, MapIndexEntry>> | null = null;
function loadMapIndex(game: Game): Promise<Map<string, MapIndexEntry>> {
  if (MAP_INDEX) return MAP_INDEX;
  const transitions: Record<string, string> = {};
  for (const e of game.content.entities) {
    const t = (e.interaction as { transition?: { map?: string } } | undefined)?.transition?.map;
    if (t) transitions[e.id] = t;
  }
  MAP_INDEX = Promise.all(
    Object.keys(game.content.index.maps).map(async (id) => {
      try {
        const json = (await (await fetch(game.base + game.content.mapPath(id))).json()) as TiledLike;
        return indexMap(json, transitions);
      } catch {
        return null;
      }
    }),
  ).then((list) => new Map(list.filter((m): m is MapIndexEntry => !!m).map((m) => [m.id, m])));
  return MAP_INDEX;
}

/** Тайлсеты улицы с сезонными листами (0.7.19: и город на земле E1). */
const SEASONAL_TILESETS = ['tiles.farm', 'tiles.town'];

/** Чем добывают: имя инструмента в творительном падеже. */
const TOOL_WITH: [string, string][] = [
  ['pickaxe', 'киркой'],
  ['axe', 'топором'],
  ['scythe', 'косой'],
  ['hoe', 'мотыгой'],
];

/**
 * Игровой мир: любая карта из content.json (ферма, дом, дальше — поселение, лес, пещеры).
 * Симуляция — фиксированные шаги 1/60 с; отрисовка — с интерполяцией.
 */
export class WorldScene implements Scene {
  readonly root = new Container();
  private readonly worldLayer = new Container();
  private readonly tinted = new Container();
  private readonly objectLayer = new Container();
  private farmLayer!: FarmLayer;
  /** Лесозаготовка: удары, падение, пень, ствол, дрова на земле. */
  private forest: WorldObjectView | null = null;
  private fullBagToastAt = -10;
  /** Сезон, с которым построены тайлы текущей карты. */
  private tileSeason = '';
  /** Промахи подряд (подсказка не на каждый взмах). */
  private missCount = 0;
  private npcs!: NpcController;
  private farm!: FarmActionController;
  /** Действие сцены, отложенное до конца диалога (открыть лавку). */
  private pendingAction: { action: string; args?: Record<string, unknown> } | null = null;

  private readonly overlayLayer = new Container();
  private readonly debugLayer = new Graphics();
  private tileRenderer!: TileMapRenderer;
  private water!: WaterLayer;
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
  /** 0.7.17: компас задания. */
  private compass = new CompassView();
  /** 0.7.22: тени предметов и жителей. */
  private objShadows = new ObjectShadows();
  /** Отладка снимков: не делать предметы полупрозрачными, когда герой «за» ними. */
  debugNoOcclusion = false;
  /** 0.7.24: свет фонарей на земле и дым из труб. */
  private townFx = new TownFx();
  private compassMaps: Map<string, MapIndexEntry> | null = null;
  private compassTimer = 0;
  private compassPt: ReturnType<typeof compassPoint> = null;
  private compassWarmShown = false;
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
  private musicTimer = 0;
  /** Клетки под подлеском (папоротник, мох, корни): не вскапываются. */
  private groundCover = new Set<string>();
  private music!: MusicDirector;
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
    this.water = new WaterLayer(game.app.renderer, game.assets, game.content.water);
    // Сезонные тайлсеты: та же карта и те же индексы, другой рисунок (только улица).
    this.tileRenderer.resolveAsset = (id) => {
      const seasonal = `${id}.${this.session.calendar.season}`;
      return SEASONAL_TILESETS.includes(id) && !this.map?.indoor && game.assets.has(seasonal) && game.assets.isFinal(seasonal) ? seasonal : id;
    };
    this.rooms = new RoomRenderer(game.assets, this.sys.building);
    this.furniture = new FurnitureLayer(game.assets, this.sys.building, this.objectLayer);
    this.lights = new LightLayer(game.assets);
    this.fx = new FxLayer(game.assets);
    this.farmLayer = new FarmLayer(game.assets, this.sys.farming, this.objectLayer, () => this.map?.tileset.assetId ?? 'tiles.farm');
    if (this.sys.lifecycle) {
      const scene = this;
      this.forest = new WorldObjectView(this.sys.lifecycle, {
        itemIcon: (item) => this.game.content.item(item)?.icon,
        assets: game.assets,
        objectLayer: this.objectLayer,
        entityViews: this.entityViews,
        collisions: () => scene.collisions,
        invalidateNav: () => scene.nav.invalidate(),
        season: () => scene.session.calendar.season,
        seasonIndex: () => scene.session.calendar.seasonIndex,
        playSfx: (id) => void game.audio.playSfx(id),
        freeForLog: (box, own) => scene.freeForLog(box, own),
        onCleared: () => {
          // Расчистка участка: один объект — один раз (ствол дерева, камень, сорняк).
          scene.session.world.incrementFlag('debris.cleared');
          scene.hud.refreshQuests();
        },
        today: () => scene.session.calendar.totalDays,
      });
    }
    this.npcs = new NpcController(game.assets, this.sys.npcs, this.objectLayer, game.content.character.movement);

    const hero = game.content.hero(s.profile.hero);
    const outfit = hero.outfits.find((o) => o.id === s.profile.outfit) ?? hero.outfits[0];
    const layers = [hero.baseSprite, ...outfit.spriteLayers];
    const fxIds = game.assets.idsWhere((e) => e.id.startsWith('fx.') || e.id.startsWith('light.'));
    const toolOverlays = game.content.items.map((i) => i.use?.overlay).filter(Boolean) as string[];
    await game.assets.load([...layers, ...fxIds, ...toolOverlays, 'ui.icon.interact', ...game.content.items.map((i) => i.icon), ...this.furniture.assetIds(), ...this.farmLayer.assetIds(), ...(this.forest?.assetIds() ?? []), ...this.npcs.assetIds(), 'ui.quality', 'ui.icon.weather', 'ui.keys', 'ui.hearts', ...this.water.assetIds(), ...game.assets.idsWhere((e) => e.id.startsWith('weather.')), `${s.profile.hero}.portrait.hud`, hero.outfits[0].portraits.neutral!]);

    this.worldLayer.addChild(this.tinted, this.emissive, this.townFx.glowRoot, this.lights.root, this.overlayLayer);
    this.overlayLayer.addChild(this.debugLayer);

    // Персонаж (общий класс с будущими NPC).
    // 0.7.18: посадка и сбор (ГПТ Q39) — дополнительный лист героя, если файл уже есть.
    const farmSheet = `${s.profile.hero}.farm_actions`;
    if (game.assets.has(farmSheet)) await game.assets.load([farmSheet]);
    const farmLayout = game.assets.has(farmSheet) && game.assets.isFinal(farmSheet) ? game.assets.layoutFor(farmSheet) : undefined;
    const baseLayout = game.assets.layoutFor(hero.baseSprite)!;
    const layout = farmLayout ? mergeLayouts(baseLayout, [{ asset: farmSheet, layout: farmLayout }]) : baseLayout;
    const view = new CharacterView(game.assets, layers);
    this.player = new Character('player', layout, null, game.content.character.movement, view);
    this.player.anim.onEvent((ev) => {
      if (ev === 'footstep_left' || ev === 'footstep_right') this.onFootstep();
    });
    this.farm = new FarmActionController(this.farmHost());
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

    this.sys.onNotify = (text) => {
      game.toast(text, 3000);
      if (text.startsWith('Задание выполнено')) void game.audio.playSfx('sfx.quest_complete');
      else if (text.includes(': уровень ')) void game.audio.playSfx('sfx.effect_gain');
    };
    s.clock.listener = {
      onTick: (minute) => this.onClockTick(minute),
      onDayEnd: () => void this.endDay('exhausted'),
    };

    await this.loadMap(s.mapId);
    game.ui.appendChild(this.compass.el);
    void loadMapIndex(game).then((m) => (this.compassMaps = m));
    this.placePlayer();
    this.camera.centerOn(this.player.motor.x, this.player.motor.y);
    this.sys.evaluateUnlocks();
    this.hud.update(this.lighting.phaseAt(s.clock.displayMinute));
    this.hud.refreshQuests();

    if (this.options.autosaveOnEnter) await this.save(AUTOSAVE_SLOT, false);
    // 0.7.7: первый вечер играется — у ворот короткая мысль, дальше герой сам.
    if (this.isEve() && !s.world.getFlag('prologue.eve.arrived')) setTimeout(() => void this.runDialogue('dialogue.eve.arrive'), 400);
  }

  /** Мебель, состояние которой задаёт сюжет (очаг горит с флагом hearth.lit). */
  private syncFurnitureFlags(mapId: string): void {
    const b = this.sys.building;
    for (const p of b.onMap(mapId)) {
      const flag = b.definition(p.furnitureId)?.function?.litFlag;
      if (flag) p.state.on = !!this.session.world.getFlag(flag);
    }
  }

  /** Участники текущей сцены в мире (жесты во время диалога). */
  private readonly stageActors = new Set<string>();

  /**
   * Сцена в мире для диалога (SCENE_DIRECTION.md): жесты и взгляд участников, предметы.
   * Нет клипа — стойка и запись в реестр пробелов; сцена не останавливается.
   */
  private makeStage(): DialogueStage {
    const lib = this.game.content.gestures;
    const gaps = this.game.artGaps;
    const props = new Map<string, string>();
    const actorOf = (id: string) => (id === 'player' ? this.player : this.npcs.actor(id));
    const faceTo = (c: NonNullable<ReturnType<typeof actorOf>>, target: string) => {
      const t = actorOf(target);
      if (!t) return;
      const dx = t.motor.x - c.motor.x;
      const dy = t.motor.y - c.motor.y;
      c.face(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
    };
    const play = async (id: string, opts: ActOptions, where: string): Promise<void> => {
      const c = actorOf(id);
      if (!c) {
        gaps.note({ kind: 'sprite', character: id, wanted: opts.gesture, shown: 'нет фигуры рядом', where });
        return;
      }
      this.stageActors.add(id);
      if (opts.target) faceTo(c, opts.target);
      if (opts.facing) c.face(opts.facing);
      const r = lib.resolve(id, opts.gesture, (clip) => c.anim.has(clip));
      if (!r) {
        gaps.note({ kind: 'gesture', character: id, wanted: lib.normalize(id, opts.gesture), shown: 'стойка', where });
        return;
      }
      if (r.substituted) gaps.note({ kind: 'gesture', character: id, wanted: lib.normalize(id, opts.gesture), shown: r.id, where });
      if (id === 'player') return; // герой в диалоге в своей стойке; его жесты — портретом
      if (r.def.loop || opts.loop) {
        c.holdPose(r.def.clip, 'working', c.facing);
        return;
      }
      c.clearPose();
      await c.playAction({ clip: r.def.clip, state: 'interacting' });
      if (opts.then) await play(id, { gesture: opts.then, loop: true }, where);
    };
    // Один жест на участника за раз: следующий ждёт конца предыдущего — анимации не конфликтуют.
    const chains = new Map<string, Promise<void>>();
    const queue = (id: string, opts: ActOptions, where: string): Promise<void> => {
      const next = (chains.get(id) ?? Promise.resolve()).then(() => play(id, opts, where));
      chains.set(id, next.catch(() => undefined));
      return next;
    };
    return {
      act: (id, opts, where) => queue(id, opts, where),
      look: (id, at, facing) => {
        const c = actorOf(id);
        if (!c) return;
        if (at) faceTo(c, at);
        else if (facing) c.face(facing);
      },
      prop: (id, state, where) => {
        if (state === null) props.delete(id);
        else {
          if (!props.has(id)) gaps.note({ kind: 'prop', character: '—', wanted: `${id}:${state}`, shown: 'нет рисунка предмета', where });
          props.set(id, state);
        }
      },
      autoTalk: (speaker, text, where) => {
        const g = lib.autoTalk(speaker, text);
        if (g && actorOf(speaker)) void queue(speaker, { gesture: g }, where);
        for (const other of this.stageActors) {
          if (other === speaker) continue;
          const listen = lib.style(other).listen;
          const c = actorOf(other);
          if (listen && c && !c.busy) {
            const r = lib.resolve(other, listen, (clip) => c.anim.has(clip));
            if (r) c.holdPose(r.def.clip, 'working', c.facing);
          }
        }
      },
      end: () => {
        for (const id of this.stageActors) {
          const c = actorOf(id);
          if (c && id !== 'player') {
            c.clearPose();
            c.anim.play('idle', c.facing);
          }
        }
        this.stageActors.clear();
        props.clear();
        chains.clear();
      },
    };
  }

  /** Первый вечер после пролога (до первого сна). */
  private isEve(): boolean {
    return !!this.session.world.getFlag('prologue.eve');
  }

  exit(): void {
    window.removeEventListener('keydown', this.onKey);
    this.game.app.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.game.app.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.session.clock.listener = {};
    this.sys.onNotify = () => {};
    this.game.audio.onMusicEnded = null;
    void this.game.audio.setAmbience('base', null);
    void this.game.audio.setAmbience('water', null);
    this.sys.reservations.clear();
    this.closeModal?.();
    this.build?.exit();
    this.hud.el.remove();
    this.compass.el.remove();
    this.touch.destroy();
    this.furniture.destroy(this.collisions);
    this.tileRenderer.destroy();
    this.water.destroy();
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
    if (SEASONAL_TILESETS.includes(map.tileset.assetId) && !map.indoor) spriteIds.add(`${map.tileset.assetId}.${this.session.calendar.season}`);
    // Праздник (этап 05): декор появляется на карте на весь день события.
    const crate = game.content.index.newGame.supplyCrate;
    const supply = crate && crate.map === mapId && this.session.world.getFlag(SUPPLY_PENDING) ? [{ id: SUPPLY_CRATE_ID, entity: 'entity.supply_crate', x: crate.x, y: crate.y }] : [];
    // 0.7.27: предметы стадий (двор Ренара, рост города) — по флагам мира; смена стадии видна со следующего входа на карту.
    const staged = map.objects.filter((o) => (!o.showIf || !!this.session.world.getFlag(o.showIf)) && (!o.hideIf || !this.session.world.getFlag(o.hideIf)));
    const objects = [...staged, ...supply, ...this.sys.events.decorationsFor(mapId, (id) => staged.find((o) => o.id === id)), ...(this.sys.lifecycle?.plantedTrees(mapId) ?? [])];
    if (!map.indoor) for (const id of ['fx.lantern_ground_light', 'fx.chimney_smoke', 'building.forge_cold.seasonal']) spriteIds.add(id);
    for (const o of objects) {
      const sp = this.entities.getDefinition(o.entity).sprite;
      if (game.assets.has(`${sp}.unlit`)) spriteIds.add(`${sp}.unlit`);
      if (game.assets.has(`${sp}.dry`)) spriteIds.add(`${sp}.dry`);
      if (game.assets.has(`${sp}.glow`)) spriteIds.add(`${sp}.glow`);
      if (sp === 'building.forge.seasonal') spriteIds.add('building.forge_cold.seasonal.glow');
    }
    for (const o of objects) {
      const sp = this.entities.getDefinition(o.entity).sprite;
      spriteIds.add(sp);
      if (game.assets.has(`${sp}.shadow`)) spriteIds.add(`${sp}.shadow`);
    }
    for (const o of objects) {
      const f = game.content.lightGroups?.facades?.[o.entity];
      if (f) [f.unlit, ...f.patches.map((p) => p.asset)].forEach((id) => spriteIds.add(id));
    }
    for (const l of map.lights) spriteIds.add(l.asset);
    await game.assets.load([...spriteIds]);

    this.collisions = new CollisionSystem(map.width, map.height, map.tileSize);
    applyTileCollisions(map, this.collisions);
    this.player.motor.collisions = this.collisions;
    this.nav = new NavigationSystem(this.collisions, (x, y) => this.player.motor.colliderAt(x, y));
    this.tileRenderer.build(map);
    this.buildWater(map);
    this.tileSeason = this.session.calendar.season;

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
    this.objShadows.invalidate();
    this.tinted.addChild(this.tileRenderer.below, this.water.root, this.farmLayer.soilRoot, this.rooms.root, this.tileRenderer.aboveRoom, this.objShadows.root, this.objectLayer, this.townFx.smokeRoot, this.fx.root, this.tileRenderer.above);
    this.objectLayer.removeChildren();
    this.zoneDecor = [];
    this.objectLayer.addChild(this.player.view!, this.shadow);

    this.entities.clearMap(mapId);
    for (const view of this.entityViews.values()) view.destroy();
    this.entityViews.clear();
    for (const o of objects) {
      if (this.session.world.getEntityOverride(String(o.id))?.removed) continue;
      // Открытый путь: преграды больше нет.
      const route = this.sys.settlement?.routeForBarrier(String(o.id));
      if (route && this.sys.settlement!.routeOpen(route.id)) continue;
      const e = this.entities.spawn({ id: o.id, defId: o.entity, mapId, x: o.x, y: o.y, data: 'lift' in o && o.lift ? { lift: o.lift } : undefined });
      const box = worldCollider(e);
      if (box) this.collisions.addStatic(e.id, box);
      this.entityViews.set(e.id, this.createEntityView(e));
    }
    this.buildFacadePatches();
    this.rebuildTownFx();
    this.groundCover.clear();
    for (const e of this.entities.byMap(mapId)) if (e.def.tags?.includes('understory')) this.groundCover.add(`${Math.floor(e.x / 16)},${Math.floor((e.y - 1) / 16)}`);
    this.spawnForage(mapId);
    this.refreshZoneDecor();
    this.forest?.rebuild(mapId, this.entities.byMap(mapId));
    this.syncFurnitureFlags(mapId);
    this.furniture.rebuild(mapId, this.collisions);
    this.regrowFarmWeeds();
    this.nav.invalidate();
    this.farmLayer.rebuild(mapId);
    this.npcs.sync(mapId, this.collisions);
    this.refreshMailbox();
    this.session.world.setFlag(`area.visited.${mapId}`, true);
    this.sys.updateQuests();

    // Окружение: вода для бликов, кроны для падающих листьев.
    this.waterTiles = [];
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++) if (surfaceAt(map, x * ts + 8, y * ts + 8) === 'water') this.waterTiles.push({ x: x * ts + 8, y: y * ts + 8 });
    this.treeTops = [...this.entities.byMap(mapId)].filter((e) => e.def.tags?.includes('tree') && this.entityViews.has(e.id) && this.sys.lifecycle?.growthStage(e.id, this.session.calendar.totalDays) !== 'seedling' && this.sys.lifecycle?.growthStage(e.id, this.session.calendar.totalDays) !== 'sapling').map((e) => ({ x: e.x, y: e.y - 40 }));

    this.camera = new CameraController(map.width * ts, map.height * ts);
    this.camera.smoothing = game.content.character.camera.smoothing;
    this.resize(game.deviceWidth, game.deviceHeight);
    this.updateMinimap();
    if (!this.music) {
      this.music = new MusicDirector(game.audio);
      game.audio.sceneMusic = false;
      game.audio.onMusicEnded = () => this.music.ended();
    }
    this.updateMusic(0, true);
  }

  // ---------- Этап 03: огород, жители, торговля ----------

  /** Имена тайлов в клетке (земля и декорации). */
  private tileNames(x: number, y: number): string[] {
    const map = this.map;
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return [];
    const i = y * map.width + x;
    const out: string[] = [];
    for (const l of map.layers) {
      if (l.pass === 'hidden' || l.collision || l.navigation) continue;
      const t = l.data[i];
      if (t >= 0) out.push(map.tileset.tiles.get(t)?.name ?? '?');
    }
    return out;
  }

  private farmHost() {
    const cfg = this.game.content.farming;
    const tillable = new Set(cfg.tillableTiles);
    const water = new Set(cfg.waterTiles);
    return {
      session: this.session,
      player: this.player,
      mapId: () => this.map.id,
      terrain: {
        tillable: (_m: string, x: number, y: number) => {
          if (this.groundCover.has(`${x},${y}`)) return false;
          const names = this.tileNames(x, y);
          return names.length > 0 && names.every((n) => tillable.has(n));
        },
        blocked: (_m: string, x: number, y: number) =>
          this.collisions.isSolidTile(x, y) || this.collisions.isBlockedIgnoring({ x: x * 16 + 2, y: y * 16 + 2, w: 12, h: 12 }, new Set(['player'])),
      },
      isWater: (x: number, y: number) => this.tileNames(x, y).some((n) => water.has(n)),
      walkTo: (p: Point, onArrive: () => void) => {
        const path = this.nav.findPath({ x: this.player.motor.x, y: this.player.motor.y }, p);
        if (!path) return false;
        this.startAuto(path, onArrive);
        return true;
      },
      canStand: (p: Point) => this.nav.canStand(p),
      toast: (text: string) => this.game.toast(text),
      sfx: (id: string) => void this.game.audio.playSfx(id),
      fx: (asset: string, x: number, y: number, opts?: { life?: number }) => this.fx.spawn(asset, x, y, { life: opts?.life ?? 0.45 }),
      soilChanged: (c: { x: number; y: number }) => this.farmLayer.refreshAround(c.x, c.y),
      popItem: (itemId: string, quality: number) => this.popItem(itemId, quality),
      wobble: (c: { x: number; y: number }) => this.farmLayer.wobble(c.x, c.y),
      refreshHud: () => {
        this.hud.renderToolbar();
        this.hud.updateStats();
        this.hud.refreshQuests();
      },
    };
  }

  /** Иконка полученного предмета поднимается над головой и тает. */
  private popItem(itemId: string, quality: number): void {
    const item = this.game.content.item(itemId);
    if (!item) return;
    const sp = new Sprite(this.game.assets.texture(item.icon));
    sp.anchor.set(0.5, 1);
    const m = this.player.motor;
    sp.position.set(m.x, m.y - 34);
    this.overlayLayer.addChild(sp);
    if (quality > 0) {
      const q = new Sprite(this.game.assets.frames('ui.quality')[quality] ?? this.game.assets.texture('ui.quality'));
      q.anchor.set(0, 1);
      q.position.set(2, 0);
      sp.addChild(q);
    }
    let t = 0;
    const tick = () => {
      t += 1 / 60;
      sp.y = m.y - 34 - Math.min(10, t * 30);
      sp.alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.4);
      if (t >= 1.1) {
        this.game.app.ticker.remove(tick);
        sp.destroy({ children: true });
      }
    };
    this.game.app.ticker.add(tick);
  }

  /** Клетка мира под указателем. */
  private cellAt(p: Point): { x: number; y: number } {
    return { x: Math.floor(p.x / 16), y: Math.floor(p.y / 16) };
  }

  /** Созревшие растения и жители — тоже объекты взаимодействия. */
  private stage3Interactables(): Interactable[] {
    const list: Interactable[] = [];
    const farming = this.sys.farming;
    for (const { x, y, cell } of farming.cellsOn(this.map.id)) {
      if (!cell.crop || !farming.isRipe(cell.crop)) continue;
      const area = { x: x * 16 + 3, y: y * 16 + 4, w: 10, h: 10 };
      list.push({
        key: `crop:${x},${y}`,
        prompt: `Собрать: ${farming.crop(cell.crop.cropId)?.name ?? ''}`,
        area,
        bounds: { x: x * 16, y: y * 16 - 8, w: 16, h: 24 },
        approaches: [
          { x: x * 16 + 8, y: (y + 1) * 16 + 10 },
          { x: x * 16 + 8, y: (y - 1) * 16 + 12 },
          { x: (x - 1) * 16 + 8, y: y * 16 + 12 },
          { x: (x + 1) * 16 + 8, y: y * 16 + 12 },
        ],
        ignore: new Set(),
        run: () => this.farm.harvest({ x, y }),
      });
    }
    for (const { id, character } of this.npcs.list) {
      const def = this.sys.npcs.definition(id)!;
      const m = character.motor;
      list.push({
        key: `npc:${id}`,
        prompt: `Поговорить: ${def.name}`,
        area: { x: m.x - 6, y: m.y - 10, w: 12, h: 12 },
        bounds: { x: m.x - 9, y: m.y - 34, w: 18, h: 36 },
        approaches: [
          { x: m.x, y: m.y + 14 },
          { x: m.x - 14, y: m.y },
          { x: m.x + 14, y: m.y },
          { x: m.x, y: m.y - 14 },
        ],
        // Через прилавок разговаривать можно.
        ignore: new Set(this.entities.byMap(this.map.id).filter((e) => e.def.tags?.includes('counter')).map((e) => e.id)),
        run: () => this.talkTo(id),
      });
    }
    return list;
  }

  /** Разговор с жителем: время стоит, NPC поворачивается к игроку. */
  private async talkTo(id: string): Promise<void> {
    const def = this.sys.npcs.definition(id);
    if (!def) return;
    // Судья конкурса с подходящим урожаем в руке: сначала — приём экспоната (важнее подарка).
    const fest = this.sys.events.today();
    if (fest?.contest?.judgeCast === id && this.sys.events.contestOpen(fest.id) && !this.sys.events.contestEntry(fest.id)) {
      const inv = this.session.inventory;
      const slot = inv.slots[inv.selected];
      if (slot && this.sys.events.scoreFor(fest.id, slot.itemId, qualityOf(slot)) !== null) {
        this.npcs.setTalking(id, true, { x: this.player.motor.x, y: this.player.motor.y });
        try {
          await this.contestInteract(fest.id);
        } finally {
          this.npcs.setTalking(id, false);
        }
        return;
      }
    }
    const s = this.session;
    const today = s.calendar.totalDays;
    // Продавец может держать несколько лавок (мастерская, палатка на ярмарке): берём ту, где он сейчас.
    const shops = this.sys.shops.all().filter((x) => x.keeper === id);
    const shop = shops.find((x) => this.keeperPresent(x.id)) ?? shops[0];
    // Реакция на поступки игрока и события (память жителя) — первая реплика разговора.
    // Выбор ничего не помечает: показ отмечает эффект reactionShown/lineShown (этап 06.1).
    const reaction = this.sys.social.pickReaction(id);
    const st = this.sys.npcs.state(id);
    // Фактическое занятие: в пути — «walk», а не занятие из расписания.
    const activity = st ? (st.route.length ? 'walk' : (st.activity ?? null)) : null;
    const node = st && !st.route.length ? st.node : null;
    const line = this.sys.social.pickLine(id, { node, activity, minute: s.clock.displayMinute });
    // Тексты реакций и реплик интерполируются заранее: подстановка в сценарии однопроходная.
    const ctx = s.scriptContext();
    s.extraVars = {
      npc: {
        id,
        talkedToday: s.world.getFlag(`${id}.lastTalkDay`) === today,
        atCounter: !!shop && this.keeperPresent(shop.id),
        // Где житель и чем занят — для реплик по месту и занятию (этапы 05.4, 06.1).
        node: st?.node ?? null,
        activity,
        reaction: reaction ? { id: reaction.id, text: interpolate(reaction.text, ctx.vars), emotion: reaction.emotion ?? 'mood' } : null,
        line: line ? { id: line.id, text: interpolate(line.text, ctx.vars), emotion: line.emotion } : null,
      },
    };
    // Разговор с героем прерывает встречу жителей (этап 06.3) и не даёт её начать.
    this.sys.social.busy.add(id);
    for (const p of this.sys.social.townInterrupt(id)) this.npcs.setTalking(p.a === id ? p.b : p.a, false);
    this.npcs.setTalking(id, true, { x: this.player.motor.x, y: this.player.motor.y });
    try {
      // Подарок: предмет в руке и житель с профилем — сначала спросить.
      const item = this.selectedItem();
      const resident = this.sys.social.resident(id);
      const giftable = !!item && !!resident && !['tool', 'quest'].includes(item.category) && item.sellable !== false;
      let gifted = await this.deliverRequest(id);
      if (!gifted && giftable) gifted = await this.offerGift(id, item!.id);
      if (!gifted) {
        // 0.7.13: Люди I «К месту» — первый разговор за день даёт +1 симпатии.
        if (this.sys.perk('people', 'to_the_point') && s.world.getFlag(`${id}.lastTalkDay`) !== today) s.relationships.adjust(id, PLAYER_ID, 'affection', 1, today);
        this.sys.social.dailyTalk(id);
        await this.runDialogue(def.dialogue);
      }
    } finally {
      this.npcs.setTalking(id, false);
      this.sys.social.busy.delete(id);
      s.extraVars = {};
      s.world.setFlag(`${id}.lastTalkDay`, today);
      this.sys.updateQuests();
      this.hud.refreshQuests();
    }
  }

  /** Предложить подарок. true — подарок вручён (обычный разговор не нужен). */
  private async offerGift(npc: string, itemId: string): Promise<boolean> {
    const social = this.sys.social;
    const item = this.game.content.item(itemId)!;
    const lib = this.game.content.scripts;
    let choice: 'gift' | 'talk' = 'talk';
    this.pendingAction = null;
    lib.put(
      {
        id: 'dialogue.gift.offer',
        mode: 'dialogue',
        steps: [
          { op: 'show', character: npc, slot: 'right', emotion: social.moodEmotion(npc) as never },
          {
            op: 'choice',
            options: [
              { text: `Подарить: ${item.name}`, effects: [{ action: 'gift' }], goto: 'end' },
              { text: 'Просто поговорить', goto: 'end' },
            ],
          },
          { op: 'label', name: 'end' },
        ],
      } as never);
    const prevAction = this.pendingAction;
    await this.runDialogue('dialogue.gift.offer');
    if ((this.pendingAction as { action: string } | null)?.action === 'gift') choice = 'gift';
    this.pendingAction = prevAction;
    if (choice !== 'gift') return false;
    // Транзакция подарка (этап 06.1): сначала проверка лимитов и наличия предмета, затем
    // списание, затем эффекты. Если предмета уже нет — ни памяти, ни очков, ни лимита.
    const name = social.resident(npc)?.name ?? '';
    const can = social.canGift(npc);
    if (!can.ok) {
      this.game.toast(can.reason === 'today' ? `${name}: сегодня подарок уже был` : `${name}: на этой неделе подарков уже достаточно`);
      return false;
    }
    const inv = this.session.inventory;
    const slot = inv.selected;
    const quality = inv.slots[slot]?.itemId === itemId ? qualityOf(inv.slots[slot]!) : 0;
    const removed = inv.slots[slot]?.itemId === itemId ? inv.removeAt(slot, 1) : inv.remove(itemId, 1);
    if (!removed) {
      this.game.toast('Предмета уже нет в сумке');
      return false;
    }
    let r: ReturnType<typeof social.giveGift>;
    try {
      r = social.giveGift(npc, itemId);
    } catch (err) {
      inv.add(itemId, 1, quality);
      throw err;
    }
    if ('error' in r) {
      inv.add(itemId, 1, quality);
      this.game.toast(r.error === 'unknown' ? 'Это нельзя подарить' : `${name}: подарок сейчас не получится вручить`);
      return false;
    }
    await Promise.all([this.player.playAction({ clip: 'interact' }), this.npcs.gesture(npc)]);
    const emotion = r.emotion ?? { love: 'happy', like: 'happy', neutral: 'neutral', dislike: 'thoughtful', hate: 'angry' }[r.tier];
    lib.put(
      {
        id: 'dialogue.gift.reaction',
        mode: 'dialogue',
        steps: [
          { op: 'show', character: npc, slot: 'right', emotion },
          ...(r.birthday ? [{ op: 'say', character: npc, text: 'Подарок на мой день рождения? Вы запомнили!', emotion: 'surprised' }] : []),
          { op: 'say', character: npc, text: r.line, emotion },
          { op: 'hide', character: npc },
        ],
      } as never);
    await this.runDialogue('dialogue.gift.reaction');
    this.sys.social.dailyTalk(npc);
    this.hud.renderToolbar();
    return true;
  }

  /** Глава истории, которая ждёт игрока здесь и сейчас, — показать (раз в полсекунды проверка). */
  private chapterCheckAt = 0;
  private async checkChapters(): Promise<void> {
    if (this.time < this.chapterCheckAt || this.modal !== 'none' || !['idle', 'moving'].includes(this.player.state.state) || this.farm.busy) return;
    this.chapterCheckAt = this.time + 0.5;
    // Сцены праздника и уникальные встречи (этап 05): отмечаются до запуска — не повторятся после загрузки.
    const ev = this.sys.events;
    const minute = this.session.clock.displayMinute;
    const weather = this.sys.weatherToday;
    // Порядок: сцена праздника → глава арки → встреча. Встречи ждут, пока жители реально
    // на месте; авторских сцен — не больше одной за день.
    const present = (req: { npc: string; nodes?: string[]; near?: number }) => {
      const st = this.sys.npcs.state(req.npc);
      if (!st || st.map !== this.map.id || st.hidden || st.route.length) return false;
      if (req.nodes && !req.nodes.includes(st.node)) return false;
      if (req.near !== undefined && Math.hypot(st.x - this.player.motor.x, st.y - this.player.motor.y) > req.near) return false;
      return true;
    };
    const fest = ev.pendingScene(this.map.id, minute, () => false, weather);
    const festOnly = fest && !fest.id.startsWith('enc:') ? fest : undefined;
    const pendCh = festOnly ? null : ev.storySeenToday() ? null : this.sys.social.pendingChapter(this.map.id, minute, present);
    const scene = festOnly ?? (pendCh ? undefined : ev.pendingScene(this.map.id, minute, present, weather));
    if (scene) {
      this.sys.events.markScene(scene.id);
      if (scene.story) ev.markStoryDay();
      this.game.toast(scene.title);
      await this.runDialogue(scene.script);
      this.sys.updateQuests();
      this.hud.refreshQuests();
      this.hud.renderToolbar();
      return;
    }
    const pend = pendCh;
    if (!pend) return;
    this.sys.social.markChapter(pend.chapter.id);
    ev.markStoryDay();
    this.game.toast(`${pend.arc.title}: «${pend.chapter.title}»`);
    await this.runDialogue(pend.chapter.script);
    this.sys.updateQuests();
    this.hud.refreshQuests();
    this.npcs.sync(this.map.id, this.collisions);
  }

  /** Стол конкурса: с подходящим предметом в руке — предложить его, иначе — сценарий судьи. */
  private async contestInteract(festivalId: string): Promise<void> {
    const ev = this.sys.events;
    const f = ev.get(festivalId);
    if (!f?.contest) return;
    const inv = this.session.inventory;
    const slot = inv.slots[inv.selected];
    const quality = qualityOf(slot);
    if (slot && !ev.contestEntry(festivalId) && ev.contestOpen(festivalId) && ev.scoreFor(festivalId, slot.itemId, quality) !== null) {
      const item = this.game.content.item(slot.itemId)!;
      const qName = this.game.content.economy.qualities.find((q) => q.id === quality)?.name ?? '';
      const who = f.contest.judgeCast;
      this.game.content.scripts.put(
        {
          id: 'dialogue.festival.contest.offer',
          mode: 'dialogue',
          steps: [
            ...(who ? [{ op: 'show', character: who, slot: 'right', emotion: 'mood' }] : []),
            { op: 'say', character: who ?? null, text: `${item.name}, качество «${qName}». Выставляете? Принимаю только один экспонат.` },
            {
              op: 'choice',
              options: [
                { text: `Выставить: ${item.name} (${qName})`, effects: [{ action: 'contestSubmit', args: { festival: festivalId } }], goto: 'ok' },
                { text: 'Подумаю ещё', goto: 'end' },
              ],
            },
            { op: 'label', name: 'ok' },
            { op: 'say', character: who ?? null, text: 'Записал. Итоги — в четыре, у этого же стола. Не опаздывайте.', emotion: 'happy' },
            { op: 'label', name: 'end' },
          ],
        } as never);
      await this.runDialogue('dialogue.festival.contest.offer');
      return;
    }
    await this.runDialogue(f.contest.script);
  }

  /** Принять экспонат: предмет уходит из сумки только если конкурс его принял. */
  private submitContest(festivalId: string): void {
    const inv = this.session.inventory;
    const slot = inv.slots[inv.selected];
    if (!slot) return;
    const r = this.sys.events.submit(festivalId, slot.itemId, qualityOf(slot));
    if ('error' in r) return;
    inv.removeAt(inv.selected, 1);
    this.hud.renderToolbar();
    this.game.toast('Экспонат принят');
  }

  private keeperPresent(shopId: string): boolean {
    const shop = this.sys.shops.get(shopId);
    if (!shop) return false;
    if (!shop.keeper) return true;
    return this.sys.npcs.isAt(shop.keeper, shop.keeperNode ?? '');
  }

  private openShopPanel(shopId: string): void {
    const s = this.session;
    if (!this.sys.shops.isOpenAt(shopId, s.clock.displayMinute, s.calendar.weekday)) {
      void this.runDialogue('dialogue.shop.closed');
      return;
    }
    if (!this.keeperPresent(shopId)) {
      void this.runDialogue('dialogue.shop.keeper_away');
      return;
    }
    this.openPanel((close) => openShop(this.game, shopId, () => this.keeperPresent(shopId), close, () => this.hud.renderToolbar()));
  }

  private async readMail(): Promise<boolean> {
    const letter = this.sys.unreadMail()[0];
    if (!letter) return false;
    void this.game.audio.playSfx('sfx.mailbox');
    await new Promise<void>((resolve) => this.openPanel((close) => openLetter(this.game, letter, close), resolve));
    this.sys.readMail(letter.id);
    this.refreshMailbox();
    this.hud.refreshQuests();
    return true;
  }

  /** Флажок почтового ящика: поднят, если есть непрочитанные письма. */
  private refreshMailbox(): void {
    const unread = this.sys.unreadMail().length > 0;
    for (const e of this.entities.byMap(this.map.id)) {
      if (!e.def.tags?.includes('mail')) continue;
      const view = this.entityViews.get(e.id) as Sprite | undefined;
      const frames = this.game.assets.frames(e.def.sprite);
      // 0.7.25: сезонный ящик (ГПТ Q57) — 8 кадров: сезон*2 + письмо.
      const i = frames.length >= 8 ? this.session.calendar.seasonIndex * 2 + (unread ? 1 : 0) : unread ? 1 : 0;
      if (view && frames.length > 1) view.texture = frames[i];
    }
  }

  private unloadMap(): void {
    this.farmLayer.clear();
    this.forest?.clear();
    this.npcs.clear();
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
    if (mapId === HOME_MAP && this.isEve() && !s.world.getFlag('prologue.eve.house_seen')) {
      s.world.setFlag('prologue.eve.house_minute', s.clock.displayMinute);
      await this.runDialogue('dialogue.eve.house');
    }
  }

  /**
   * Сезонный объект: ассет на 4 кадра (весна, лето, осень, зима) — растительность по тегам или
   * любой ассет с seasonal: true (здания 07.0). Меняется только рисунок: якорь, коллайдер,
   * двери и точки взаимодействия берутся из данных и от сезона не зависят.
   */
  private isSeasonal(e: Entity): boolean {
    const assets = this.game.assets;
    const sp = this.spriteOf(e);
    if (assets.frames(sp).length !== 4) return false;
    return !!assets.entry(sp).seasonal || (e.def.tags ?? []).some((tg) => SEASONAL_TAGS.includes(tg));
  }

  /** Рисунок объекта: погашенный фасад, если он есть и загружен, иначе обычный. */
  private spriteOf(e: Entity): string {
    const f = this.game.content.lightGroups?.facades?.[e.def.id];
    return f && this.game.assets.isFinal(f.unlit) ? f.unlit : e.def.sprite;
  }

  /** Патчи горящих стёкол поверх погашенных фасадов (не затемняются ночным тоном). */
  private readonly emissive = new Container();
  private facadePatches: { entity: string; group: LightGroupDef; asset: string; sprite: Sprite; level: number }[] = [];

  private buildFacadePatches(): void {
    for (const p of this.facadePatches) p.sprite.destroy();
    this.facadePatches = [];
    const lg = this.game.content.lightGroups;
    if (!lg?.facades) return;
    const assets = this.game.assets;
    for (const e of this.entities.byMap(this.map.id)) {
      const f = lg.facades[e.def.id];
      if (!f || this.spriteOf(e) !== f.unlit) continue;
      for (const patch of f.patches) {
        const group = lg.groups.find((g) => g.id === patch.group && g.anchor === e.id && g.map === this.map.id);
        if (!group || !assets.isFinal(patch.asset)) continue;
        const entry = assets.entry(patch.asset);
        const sp = new Sprite(assets.frames(patch.asset)[this.session.calendar.seasonIndex]);
        sp.anchor.set(entry.anchor[0], entry.anchor[1]);
        sp.position.set(Math.round(e.x), Math.round(e.y));
        sp.alpha = 0;
        this.emissive.addChild(sp);
        this.facadePatches.push({ entity: e.id, group, asset: patch.asset, sprite: sp, level: -1 });
      }
    }
  }

  /** Смена сезона на открытой карте: перерисовать сезонные объекты, не пересоздавая их. */
  private refreshSeasonEntities(): void {
    const i = this.session.calendar.seasonIndex;
    for (const e of this.entities.byMap(this.map.id)) {
      const v = this.entityViews.get(e.id);
      if (!v || v.destroyed || !this.isSeasonal(e)) continue;
      const sp = this.spriteOf(e);
      const entry = this.game.assets.entry(sp);
      if (v.width !== entry.frameWidth || v.height !== entry.frameHeight) continue; // молодое дерево — свой кадр
      v.texture = this.game.assets.frames(sp)[i];
    }
    for (const p of this.facadePatches) p.sprite.texture = this.game.assets.frames(p.asset)[i];
  }

  private createEntityView(e: Entity): Sprite {
    const assets = this.game.assets;
    const spriteId = this.spriteOf(e);
    const entry = assets.entry(spriteId);
    const frames = assets.frames(spriteId);
    let frame = 0;
    const tags = e.def.tags ?? [];
    if (this.isSeasonal(e)) frame = this.session.calendar.seasonIndex;
    else if (frames.length > 1 && tags.includes('debris')) frame = hashString(e.id) % frames.length;
    const lifecycle = this.sys.lifecycle;
    const stage = lifecycle?.growthStage(e.id, this.session.calendar.totalDays) ?? 'mature';
    const planting = lifecycle?.config.planting?.species[e.def.id];
    const young = stage !== 'mature' && !!planting && !!lifecycle;
    const sprite = new Sprite(young && lifecycle && planting ? assets.frames(lifecycle.config.atlas)[planting.frame] : frames[frame]);
    sprite.anchor.set(entry.anchor[0], entry.anchor[1]);
    sprite.width = young ? (stage === 'seedling' ? 48 : 76) : entry.frameWidth;
    sprite.height = young ? sprite.width : entry.frameHeight;
    const lift = Number(e.data.lift ?? 0);
    sprite.position.set(Math.round(e.x), Math.round(e.y - lift));
    sprite.zIndex = e.y;
    this.objectLayer.addChild(sprite);
    return sprite;
  }

  private placePlayer(): void {
    const s = this.session;
    // 07.0 и 0.7.11: город перестроен (сейчас генплан 96×72). Сохранение, сделанное в старом городе,
    // один раз ставит героя у въезда с фермы, а не в случайной точке новой карты. Прогресс не трогаем.
    if (this.map.id === 'map.settlement' && !s.world.getFlag('layout.settlement.v3')) {
      if (!s.pendingSpawn && s.world.getFlag('area.visited.map.settlement')) s.pendingSpawn = 'spawn.from_farm';
      s.world.setFlag('layout.settlement.v2', true);
      s.world.setFlag('layout.settlement.v3', true);
    }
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
    this.musicTimer += dt;
    if (this.musicTimer >= 1 && this.map) {
      this.updateMusic(this.musicTimer);
      this.musicTimer = 0;
    }
    if (this.map && this.tileSeason && this.tileSeason !== s.calendar.season) void this.refreshSeasonTiles();

    if (this.modal === 'none') {
      void this.checkChapters();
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
      if (this.modal === 'dialogue') this.npcs.animateInDialogue(dt, this.stageActors);
      return;
    }

    s.playTimeMs += dt * 1000;
    for (let i = 1; i <= 12; i++) if (input.consume(`hotbar${i}`)) this.selectSlot(i - 1);
    // 0.7.15: геймпад LB/RB — соседняя ячейка панели.
    if (input.consume('hotbarNext')) this.selectSlot((this.session.inventory.selected + 1) % 12);
    if (input.consume('hotbarPrev')) this.selectSlot((this.session.inventory.selected + 11) % 12);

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
    // Жители: расписание идёт вместе с часами; на карте игрока — настоящее движение.
    for (const ev of this.sys.npcs.update(dt, s.clock.displayMinute)) {
      if (ev.type === 'door' && this.sys.npcs.state(ev.id)?.map === this.map.id) void this.game.audio.playSfx('sfx.door');
    }
    this.npcs.playerPos = { x: this.player.motor.x, y: this.player.motor.y };
    this.npcs.fixedUpdate(dt, this.nav, this.map.id, this.collisions);
    this.npcs.sync(this.map.id, this.collisions);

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
    const shift = sys.weatherTick();
    if (shift) {
      const label = sys.weather.definition(shift)?.label ?? '';
      this.game.toast(sys.weather.definition(shift)?.watersCrops && !this.map.indoor ? `${label}: грядки политы дождём` : `Погода сменилась: ${label.toLowerCase()}`);
    }
    if (minute % 60 === 0) sys.evaluateUnlocks();
    void this.townTick(minute);
    this.firstDaysTick(minute);
    this.hud.update(this.lighting.phaseAt(this.session.clock.displayMinute));
    // Цель «Сейчас» зависит от времени (вечер → сон) и состояния грядок — обновлять по часам.
    this.hud.refreshQuests();
  }

  /** 0.7.7: первый вечер (корзина Сандры) и первое утро (записка Ольдена, если герой не вышел к 8:30). */
  private firstDaysTick(minute: number): void {
    const w = this.session.world;
    if (this.isEve()) {
      const at = Number(w.getFlag('prologue.eve.house_minute') ?? 0);
      const nearHome = this.map.id === HOME_MAP || this.map.id === 'map.farm';
      if (at && nearHome && !w.getFlag('sandra.basket_arrived') && minute >= at + 20 && this.modal === 'none') {
        void this.runDialogue(this.map.id === HOME_MAP ? 'dialogue.eve.knock' : 'dialogue.eve.basket_outside');
      }
      return;
    }
    if (w.getFlag('prologue.morning') && !w.getFlag('olden.d1.met') && !w.getFlag('olden.d1.note') && minute >= 8 * 60 + 30) {
      w.setFlag('olden.d1.note', true);
      this.sys.deliverMail();
      this.refreshMailbox();
    }
  }

  /** Встречи жителей (этап 06.3): не останавливают время; герой видит их, если рядом. */
  private townShown = new Set<string>();
  private async townTick(minute: number): Promise<void> {
    const r = await this.sys.social.townTick(minute);
    for (const p of r.started) {
      if (this.sys.npcs.state(p.a)?.map !== this.map.id) continue;
      const a = this.sys.npcs.state(p.a)!;
      const b = this.sys.npcs.state(p.b)!;
      this.npcs.setTalking(p.a, true, { x: b.x, y: b.y });
      this.npcs.setTalking(p.b, true, { x: a.x, y: a.y });
      if (p.witnessed) void this.showTownLines(p.id, p.template);
    }
    for (const p of [...r.completed, ...r.cancelled]) {
      this.npcs.setTalking(p.a, false);
      this.npcs.setTalking(p.b, false);
    }
  }

  /** Короткая сцена между жителями — ненавязчивыми подписями, без окна диалога. */
  private async showTownLines(planId: string, template: string): Promise<void> {
    if (this.townShown.has(planId)) return;
    this.townShown.add(planId);
    for (const l of this.sys.social.townLines(template)) {
      if (this.modal !== 'none') return;
      const name = this.sys.social.resident(l.speaker)?.name ?? '';
      this.game.ambient(name, l.text, 2600);
      await new Promise((res) => window.setTimeout(res, 2800));
    }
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
    list.push(...this.stage3Interactables());
    // 0.7.2: точки осмотра (зоны inspect) — видны, пока их условие выполнено.
    for (const z of this.activeInspectZones()) {
      const c = { x: z.box.x + z.box.w / 2, y: z.box.y + z.box.h / 2 };
      list.push({
        key: `zone:${z.id}`,
        prompt: String(z.props?.prompt ?? 'Осмотреть'),
        area: z.box,
        bounds: z.box,
        approaches: [c, { x: c.x, y: c.y + 12 }, { x: c.x - 14, y: c.y }, { x: c.x + 14, y: c.y }],
        ignore: new Set(),
        run: () => this.runDialogue(z.script!),
      });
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
    if (def.prompt === 'Постучать') void this.game.audio.playSfx('sfx.knock');
    if (def.hours) {
      const m = this.session.clock.displayMinute;
      const [oh, om] = def.hours.open.split(':').map(Number);
      const [ch, cm] = def.hours.close.split(':').map(Number);
      if (m < oh * 60 + om || m >= ch * 60 + cm) {
        await this.runDialogue(def.hours.closedScript);
        return;
      }
    }
    if (def.transition) {
      if (def.transition.map === HOME_MAP && this.isEve() && !this.session.world.getFlag('prologue.key_found')) {
        await this.runDialogue('dialogue.eve.locked');
        return;
      }
      await this.transition(def.transition.map, def.transition.spawn);
      return;
    }
    if (def.action === 'open_shipping') {
      await this.player.playAction({ clip: 'interact' });
      this.openPanel((close) => openShipping(this.game, close, () => this.hud.renderToolbar()));
      return;
    }
    if (def.action === 'open_shop') {
      // У прилавка говорим с продавцом: в разговоре есть «Покажи товары».
      const shopId = def.args?.shop ?? '';
      const shop = this.sys.shops.get(shopId);
      if (shop?.keeper && this.keeperPresent(shopId) && this.sys.shops.isOpenAt(shopId, this.session.clock.displayMinute, this.session.calendar.weekday)) await this.talkTo(shop.keeper);
      else this.openShopPanel(shopId);
      return;
    }
    if (def.action === 'festival_contest') {
      await this.contestInteract(String(def.args?.festival ?? ''));
      return;
    }
    if (def.action === 'open_supply') {
      await this.player.playAction({ clip: 'interact' });
      this.openSupplyCrate();
      return;
    }
    if (def.action === 'read_mail') {
      await this.player.playAction({ clip: 'interact' });
      if (await this.readMail()) return;
      if (def.script) await this.runDialogue(def.script);
      return;
    }
    await this.player.playAction({ clip: 'interact' });
    if (e.def.id === this.sys.requests?.data.board.entity && (await this.requestBoard())) return;
    if (def.script) await this.runDialogue(def.script);
  }

  /**
   * Доска просьб (0.7.12). true — показали просьбу (обычный текст доски не нужен).
   * Как в Stardew: одна просьба в день, одна взятая за раз, срок несколько дней.
   */
  private async requestBoard(): Promise<boolean> {
    const req = this.sys.requests;
    if (!req) return false;
    const lib = this.game.content.scripts;
    const name = (id: string) => this.sys.social.resident(id)?.name ?? id;
    const item = (id: string) => this.game.content.item(id)?.name ?? id;
    const busy = req.active();
    if (busy) {
      const left = req.daysLeft();
      lib.put({
        id: 'dialogue.request.busy',
        mode: 'dialogue',
        steps: [
          { op: 'narrate', text: `Твой листок ещё на доске, с пометкой «взято»: ${busy.title}. ${name(busy.giver)} ждёт: ${item(busy.item)} × ${busy.qty}.` },
          { op: 'narrate', text: left > 0 ? `Осталось дней: ${left}. Принеси жителю сам, в руки.` : 'Сегодня последний день.' },
        ],
      } as never);
      await this.runDialogue('dialogue.request.busy');
      return true;
    }
    const t = req.offerToday();
    if (!t) return false;
    this.pendingAction = null;
    lib.put({
      id: 'dialogue.request.offer',
      mode: 'dialogue',
      steps: [
        { op: 'narrate', text: `Свежий листок, приколот сегодня. «${t.post}» — ${name(t.giver)}.` },
        { op: 'narrate', text: `Нужно: ${item(t.item)} × ${t.qty}. Плата: ${t.gold} монет. Срок: ${req.data.board.days} дн.` },
        {
          op: 'choice',
          options: [
            { text: 'Взять листок', effects: [{ action: 'request_accept' }], goto: 'end' },
            { text: 'Оставить', goto: 'end' },
          ],
        },
        { op: 'label', name: 'end' },
      ],
    } as never);
    await this.runDialogue('dialogue.request.offer');
    if ((this.pendingAction as { action: string } | null)?.action === 'request_accept') {
      this.pendingAction = null;
      const r = req.accept();
      if (r.ok) {
        this.game.toast(`Взята просьба: ${t.title}`);
        this.sys.updateQuests();
        this.hud.refreshQuests();
      }
    }
    return true;
  }

  /** Предметы для сдачи: ID или `tag:<метка>` → какие именно ячейки снимать. */
  private resolveDelivery(items: [string, number][]): { id: string; qty: number; label: string }[] | null {
    const inv = this.session.inventory;
    const out: { id: string; qty: number; label: string }[] = [];
    for (const [key, qty] of items) {
      if (!key.startsWith('tag:')) {
        if (inv.count(key) < qty) return null;
        out.push({ id: key, qty, label: this.game.content.item(key)?.name ?? key });
        continue;
      }
      const tag = key.slice(4);
      const slot = inv.slots.find((x) => x && (this.game.content.item(x.itemId)?.tags ?? []).includes(tag) && inv.count(x.itemId) >= qty);
      if (!slot) return null;
      out.push({ id: slot.itemId, qty, label: this.game.content.item(slot.itemId)?.name ?? slot.itemId });
    }
    return out;
  }

  /** 0.7.12: задания со сдачей жителю (`deliver` в quests.json): пороги гостей пути и подобное. */
  private async deliverQuestItems(npc: string): Promise<boolean> {
    const s = this.session;
    for (const q of this.game.content.quests) {
      const d = q.deliver;
      if (!d || d.npc !== npc || !this.sys.activeQuests.includes(q.id) || s.world.getFlag(d.flag)) continue;
      // Сдавать можно, только когда все остальные шаги выполнены (камни разбиты, урожай собран).
      const steps = evaluateQuest(q, (k) => s.world.getFlag(k), this.sys.check).objectives;
      const own = new Set(q.objectives.filter((o) => o.condition?.flag === d.flag).map((o) => o.id));
      if (steps.some((o) => !own.has(o.id) && !o.done)) continue;
      const take = this.resolveDelivery(d.items);
      if (!take) continue;
      const lib = this.game.content.scripts;
      this.pendingAction = null;
      lib.put({
        id: 'dialogue.quest.deliver',
        mode: 'dialogue',
        steps: [
          { op: 'show', character: npc, slot: 'right', emotion: 'neutral' },
          {
            op: 'choice',
            options: [
              { text: d.label ?? `Отдать: ${take.map((t) => `${t.label} × ${t.qty}`).join(', ')}`, effects: [{ action: 'request_deliver' }], goto: 'end' },
              { text: 'Просто поговорить', goto: 'end' },
            ],
          },
          { op: 'label', name: 'end' },
        ],
      } as never);
      await this.runDialogue('dialogue.quest.deliver');
      if ((this.pendingAction as { action: string } | null)?.action !== 'request_deliver') return false;
      this.pendingAction = null;
      if (!take.every((t) => s.inventory.count(t.id) >= t.qty)) return false;
      for (const t of take) s.inventory.remove(t.id, t.qty);
      s.world.setFlag(d.flag, true);
      this.hud.renderToolbar();
      if (d.script) await this.runDialogue(d.script);
      this.sys.updateQuests();
      return true;
    }
    return false;
  }

  /** Сдать просьбу жителю в разговоре (0.7.12). true — разговор занят сдачей. */
  private async deliverRequest(npc: string): Promise<boolean> {
    if (await this.deliverQuestItems(npc)) return true;
    const req = this.sys.requests;
    const t = req?.readyFor(npc);
    if (!req || !t) return false;
    const lib = this.game.content.scripts;
    const item = this.game.content.item(t.item)?.name ?? t.item;
    this.pendingAction = null;
    lib.put({
      id: 'dialogue.request.deliver',
      mode: 'dialogue',
      steps: [
        { op: 'show', character: npc, slot: 'right', emotion: 'neutral' },
        {
          op: 'choice',
          options: [
            { text: `Отдать: ${item} × ${t.qty}`, effects: [{ action: 'request_deliver' }], goto: 'end' },
            { text: 'Просто поговорить', goto: 'end' },
          ],
        },
        { op: 'label', name: 'end' },
      ],
    } as never);
    await this.runDialogue('dialogue.request.deliver');
    if ((this.pendingAction as { action: string } | null)?.action !== 'request_deliver') return false;
    this.pendingAction = null;
    if (!req.deliver(npc)) return false;
    this.hud.renderToolbar();
    lib.put({
      id: 'dialogue.request.thanks',
      mode: 'dialogue',
      steps: [{ op: 'say', character: npc, text: t.thanks, emotion: 'happy' }],
    } as never);
    await this.runDialogue('dialogue.request.thanks');
    this.sys.updateQuests();
    return true;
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
    if (sys.lifecycle?.plantingSpecies(item.id)) {
      await this.plantSapling(item, this.farm.frontCell());
      return;
    }
    if (FarmActionController.kindOf(item)) {
      await this.farm.use(item, this.session.inventory.selected);
      return;
    }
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
    const toolKind = item.id.includes('axe') && !item.id.includes('pickaxe') ? 'axe' : item.id.includes('pickaxe') ? 'pickaxe' : null;
    const cost = Math.max(0, Math.round((use.energy ?? 0) * sys.effects.value('energyCost', 1) * (toolKind ? sys.toolEnergy(toolKind) : 1)));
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
        const front = this.frontBox(12);
        if (ev === 'water_release') {
          sys.stats.spend('energy', cost);
          this.fx.spawn('fx.water.pour', front.x + 8, front.y + 6, { life: 0.5 });
          void this.game.audio.playSfx('sfx.water_pour');
        } else {
          // P0: в кадре удара либо попадание по настоящей цели, либо промах. Дерево, ствол,
          // пень, камень и сорняк фермы — общий модуль; остальное — прежняя расчистка.
          const contact =
            (this.forest?.hit(front, this.player.motor.facing, this.player.motor.colliderAt(this.player.motor.x, this.player.motor.y), use.targets ?? [], use.power ?? 1)
              ? this.forest.lastContact
              : null) ?? this.hitDebris(item, front);
          if (!contact) {
            // Промах: короткий взмах без энергии, опыта, щепок и звука дерева/камня.
            this.missCount++;
            void this.game.audio.playSfx('sfx.tool_miss');
            if (this.missCount === 1 || this.missCount % 4 === 0) this.game.toast(this.missHint(use.targets ?? []));
            this.session.world.setFlag('tool.used', true);
            return;
          }
          this.missCount = 0;
          sys.stats.spend('energy', cost);
          this.fx.spawn('fx.tool.impact', contact.x, contact.y, { life: 0.4, z: contact.y + 1 });
        }
        if (use.skill) sys.skills.addXp(use.skill, use.xp ?? 1);
        this.session.world.setFlag('tool.used', true);
        this.hud.updateStats();
      },
    });
    if (use.overlay && view) view.setOverlay(null);
  }

  /** Подсказка после промаха: какую цель ищет инструмент. */
  private missHint(targets: string[]): string {
    if (targets.includes('choppable')) return 'Мимо. Подойди к стволу и встань к нему лицом.';
    if (targets.includes('breakable')) return 'Мимо. Подойди вплотную к камню.';
    if (targets.includes('cuttable')) return 'Мимо. Коса срезает сорняки перед тобой.';
    return 'Мимо.';
  }

  /** Grass only: never replace a road, cultivated crop, furniture or doorway. */
  private grassPlot(cx: number, cy: number): boolean {
    const names = this.tileNames(cx, cy);
    return names.length > 0 && names.every(n => n.startsWith('grass_') || n === 'tall_grass' || n === 'clover' || n.startsWith('flowers_'))
      && !this.sys.farming.cell(this.map.id, cx, cy)?.tilled;
  }

  private spawnRenewed(id: string, entity: string, x: number, y: number): void {
    const e = this.entities.spawn({ id, defId: entity, mapId: this.map.id, x, y });
    const box = worldCollider(e);
    if (box) this.collisions.addStatic(id, box);
    this.entityViews.set(id, this.createEntityView(e));
    this.forest?.registerRenewed(e);
    this.nav.invalidate();
  }

  /** Only original weed plots regrow, never across crops or construction. */
  private regrowFarmWeeds(): void {
    const lifecycle = this.sys.lifecycle;
    if (!lifecycle || !this.forest || this.map.id !== 'map.farm') return;
    for (const o of this.map.objects) {
      if (o.entity !== 'entity.weeds') continue;
      lifecycle.scheduleOldWeed(o.id, this.session.calendar.totalDays);
      if (!lifecycle.canRegrowWeed(o.id, this.session.calendar.totalDays)) continue;
      const c = this.entities.getDefinition(o.entity).collider!;
      const box = { x: o.x + c.x, y: o.y + c.y, w: c.w, h: c.h };
      const cx = Math.floor(o.x / 16), cy = Math.floor((o.y - 1) / 16);
      if (lifecycle.regrowWeed(o.id, this.session.calendar.totalDays, () =>
        this.grassPlot(cx, cy) && this.freeForLog(box, o.id))) this.spawnRenewed(o.id, o.entity, o.x, o.y);
    }
  }

  /** Planting follows the same reach, action event and exact slot contract as crops. */
  private async plantSapling(item: ItemDefinition, cell: { x: number; y: number }, slot = this.session.inventory.selected, approach = true): Promise<void> {
    const lifecycle = this.sys.lifecycle;
    const defId = lifecycle?.plantingSpecies(item.id);
    if (!lifecycle || !defId || !this.forest || this.modal !== 'none' || this.player.busy || this.farm.busy) return;
    if (this.map.id !== 'map.farm') return this.game.toast('Сажать деревья можно только на своей ферме');
    if (this.session.calendar.season === 'winter') return this.game.toast('Зимой деревья отдыхают. Посадите саженец весной.');
    const ts = this.map.tileSize;
    const x = cell.x * ts + ts / 2, y = cell.y * ts + ts - 4;
    const c = this.entities.getDefinition(defId).collider!;
    const box = { x: x + c.x, y: y + c.y, w: c.w, h: c.h };
    const spacing = lifecycle.config.planting!.spacing;
    const free = () => this.grassPlot(cell.x, cell.y) && this.freeForLog(box, '') &&
      !this.entities.byMap(this.map.id).some(e => e.def.tags?.includes('tree') &&
        !this.session.world.getEntityOverride(e.id)?.removed && Math.hypot(e.x - x, e.y - y) < spacing);
    if (!free()) return this.game.toast('Нужен свободный участок травы, вдали от деревьев и грядок');
    if (!this.farm.inReach(cell)) {
      if (!approach) return this.game.toast('Подойдите ближе к участку');
      const m = this.player.motor;
      const candidates = [
        { x: x - ts, y }, { x: x + ts, y }, { x, y: y - ts }, { x, y: y + ts },
      ].sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y));
      for (const p of candidates) {
        const path = this.nav.findPath({ x: m.x, y: m.y }, p);
        if (path) { this.startAuto(path, () => void this.plantSapling(item, cell, slot, false)); return; }
      }
      return this.game.toast('Туда не подойти');
    }
    const m = this.player.motor;
    if (boxesOverlap(m.colliderAt(m.x, m.y), box)) return this.game.toast('Отойдите на соседнюю клетку');
    const dx = x - m.x, dy = y - m.y;
    this.player.face(Math.abs(dx) > Math.abs(dy) ? dx < 0 ? 'left' : 'right' : dy < 0 ? 'up' : 'down');
    let applied = false;
    await this.player.playAction({
      clip: this.farm.clipFor('plant'), state: 'interacting',
      onEvent: (event) => {
        if (applied || event !== 'item_attach') return;
        applied = true;
        if (this.map.id !== 'map.farm') return;
        const inv = this.session.inventory;
        const planted = lifecycle.plantTree(item.id, this.map.id, x, y, this.session.calendar.totalDays,
          () => free() && !boxesOverlap(m.colliderAt(m.x, m.y), box) && this.farm.inReach(cell),
          () => inv.slots[slot]?.itemId === item.id && inv.removeAt(slot, 1));
        if (!planted) { this.game.toast('Посадить здесь не получилось'); return; }
        this.spawnRenewed(planted.id, planted.entity, x, y);
        this.fx.spawn('fx.soil', x, y, { life: 0.4 });
        void this.game.audio.playSfx('sfx.harvest');
        this.game.toast(`Посажен ${item.name.toLowerCase()}. Рост в тёплые дни: ${lifecycle.config.planting!.species[defId].days}.`);
        this.hud.renderToolbar();
      },
    });
  }

  /** Смена сезона без смены карты: подгрузить сезонный тайлсет и перестроить рисунок земли. */
  private async refreshSeasonTiles(): Promise<void> {
    const season = this.session.calendar.season;
    this.tileSeason = season;
    this.refreshSeasonEntities();
    if (!SEASONAL_TILESETS.includes(this.map.tileset.assetId) || this.map.indoor) return;
    await this.game.assets.load([`${this.map.tileset.assetId}.${season}`]);
    if (this.session.calendar.season === season) {
      this.tileRenderer.build(this.map);
      this.buildWater(this.map);
    }
  }

  /** Подобрать дрова: сколько влезло — в сумку, остаток остаётся на земле. */
  /**
   * 0.7.13: находки (как forage в Stardew). Раз в день на карте раскладываются сезонные
   * находки в случайных проходимых местах; в дождь грибов втрое больше. Предмет появляется
   * только если у него есть готовая иконка — заглушки в мир не попадают.
   */
  private spawnForage(mapId: string): void {
    const cfg = this.game.content.farming.forage;
    const lc = this.sys.lifecycle;
    const range = cfg?.maps[mapId];
    if (!cfg || !lc || !range || this.map.indoor) return;
    const w = this.session.world;
    const today = this.session.calendar.totalDays;
    const key = `forage.${mapId}.day`;
    if (w.getFlag(key) === today) return;
    w.setFlag(key, today);
    const season = this.session.calendar.season;
    const rain = this.sys.weather.definition(this.sys.weather.forecast(today, season))?.watersCrops;
    const pool = cfg.items
      .filter((x) => x.seasons.includes(season) && this.game.assets.has(this.game.content.item(x.item)?.icon ?? '') && this.game.assets.isFinal(this.game.content.item(x.item)!.icon))
      .map((x) => ({ ...x, weight: x.weight * (rain && cfg.rainBonus && this.game.content.item(x.item)?.tags?.includes(cfg.rainBonus.tag) ? cfg.rainBonus.mult : 1) }));
    if (!pool.length) {
      lc.setForage(mapId, []);
      return;
    }
    const seed = this.sys.weather.seed;
    const roll = (k: string) => hashRoll(seed, `forage|${mapId}|${today}|${k}`);
    const n = range[0] + Math.floor(roll('n') * (range[1] - range[0] + 1));
    const total = pool.reduce((a, x) => a + x.weight, 0);
    const W = this.map.width * 16;
    const H = this.map.height * 16;
    const out: Pickup[] = [];
    for (let i = 0, tries = 0; out.length < n && tries < 400; tries++) {
      const x = 24 + roll(`x${tries}`) * (W - 48);
      const y = 24 + roll(`y${tries}`) * (H - 48);
      if (!this.nav.canStand({ x, y }) || out.some((p) => Math.hypot(p.x - x, p.y - y) < 48)) continue;
      let r = roll(`i${tries}`) * total;
      const pick = pool.find((x) => (r -= x.weight) < 0) ?? pool[0];
      out.push({ id: `forage|${mapId}|${today}|${i++}`, mapId, item: pick.item, qty: 1, x: Math.round(x), y: Math.round(y) });
    }
    lc.setForage(mapId, out);
  }

  /** 0.7.13: новая вода (Q6) поверх земли, если атлас готов; иначе остаётся прежняя. */
  private buildWater(map: TileMapData): void {
    const ts = map.tileSize;
    const ground = map.layers.find((l) => l.name.toLowerCase() === 'ground');
    const nameAt = (x: number, y: number) => (ground ? map.tileset.tiles.get(ground.data[y * map.width + x])?.name ?? '' : '');
    this.water.season = map.indoor ? 'summer' : this.session.calendar.season;
    this.water.build({
      width: map.width,
      height: map.height,
      tileSize: ts,
      isWater: (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height && surfaceAt(map, x * ts + 8, y * ts + 8) === 'water',
      isSand: (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height && /sand|shore/.test(nameAt(x, y)),
    });
  }

  private collectPickup(p: Pickup): void {
    const r = this.sys.lifecycle!.collect(p.id, (item, qty) => this.session.inventory.add(item, qty));
    const name = this.game.content.item(p.item)?.name ?? p.item;
    if (r.taken > 0 && p.id.startsWith('forage|')) this.sys.skills.addXp('foraging', 4);
    if (r.taken > 0) {
      this.game.toast(`+${r.taken} ${name}${r.left ? ` (ещё ${r.left} на земле)` : ''}`);
      void this.game.audio.playSfx('sfx.harvest');
      this.hud.renderToolbar();
      this.sys.updateQuests();
      this.hud.refreshQuests();
    } else if (this.time - this.fullBagToastAt > 3) {
      this.fullBagToastAt = this.time;
      this.game.toast('Сумка полна — предметы остаются на земле');
    }
  }

  /** Можно ли положить упавший ствол: в пределах карты, без стен и объектов, переходов, грядок, людей. */
  private freeForLog(box: Box, ownId: string): boolean {
    const map = this.map;
    const ts = map.tileSize;
    if (box.x < ts || box.y < ts || box.x + box.w > (map.width - 1) * ts || box.y + box.h > (map.height - 1) * ts) return false;
    if (this.collisions.isBlockedIgnoring(box, new Set([ownId]))) return false;
    if (map.zones.some((z) => (z.type === 'exit' || z.type === 'spawn' || z.type === 'trigger') && boxesOverlap(z.box, box))) return false;
    for (let ty = Math.floor(box.y / ts); ty <= Math.floor((box.y + box.h - 1) / ts); ty++)
      for (let tx = Math.floor(box.x / ts); tx <= Math.floor((box.x + box.w - 1) / ts); tx++) if (this.sys.farming.cell(map.id, tx, ty)?.tilled) return false;
    for (const n of this.sys.npcs.all()) {
      const st = this.sys.npcs.state(n.id);
      if (st && st.map === map.id && !st.hidden && boxesOverlap({ x: st.x - 8, y: st.y - 8, w: 16, h: 10 }, box)) return false;
    }
    return true;
  }

  private frontBox(dist: number): Box {
    const m = this.player.motor;
    const d = directionVector(m.facing);
    return { x: m.x + d.x * dist - 8, y: m.y - 6 + d.y * dist - 6, w: 16, h: 12 };
  }

  /** Прежняя расчистка (ветки, старые пни). Возвращает точку контакта или null при промахе. */
  private hitDebris(item: ItemDefinition, front: Box): { x: number; y: number } | null {
    const use = item.use!;
    const targets = use.targets ?? [];
    if (!targets.length) return null;
    const hit = this.entities.byMap(this.map.id).find((e) => {
      if (!(e.def.tags ?? []).some((tg) => targets.includes(tg))) return false;
      // Объекты жизненного цикла — только через общий модуль; деревья в городе под защитой.
      if (this.sys.lifecycle?.species(e.def.id) || this.sys.lifecycle?.isResource(e.def.id, this.map.id)) return false;
      const c = worldCollider(e) ?? { x: e.x - 6, y: e.y - 6, w: 12, h: 6 };
      return boxesOverlap(c, front);
    });
    if (!hit) return null;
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
    const bonus = use.bonusYield?.[hit.def.id];
    if (bonus && hashRoll(this.sys.weather.seed, `bonus|${hit.id}`) < bonus[2] && this.session.inventory.add(bonus[0], bonus[1]) === 0) {
      this.game.toast(`Находка: ${this.game.content.item(bonus[0])?.name ?? bonus[0]}`);
      this.hud.renderToolbar();
    }
    world.incrementFlag('debris.cleared');
    void this.game.audio.playSfx(hit.def.tags?.includes('breakable') ? 'sfx.tool_mine' : hit.def.tags?.includes('cuttable') ? 'sfx.tool_cut' : 'sfx.tool_chop');
    this.hud.refreshQuests();
    return { x: hit.x, y: hit.y - 4 };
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
    if (e.pointerType === 'mouse' && e.button === 0 && item && this.sys.lifecycle?.plantingSpecies(item.id)) {
      void this.plantSapling(item, this.cellAt(p));
      return;
    }
    if (e.pointerType === 'mouse' && e.button === 0 && FarmActionController.kindOf(item)) {
      void this.farm.use(item!, this.session.inventory.selected, this.cellAt(p));
      return;
    }
    // 0.7.13: касание по клетке рядом с героем на телефоне — действие инструментом или семенами
    // прямо там (как в Stardew на телефоне). Дальше — обычная ходьба.
    if (e.pointerType !== 'mouse' && FarmActionController.kindOf(item) && this.farm.inReach(this.cellAt(p))) {
      void this.farm.use(item!, this.session.inventory.selected, this.cellAt(p));
      return;
    }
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
  async runDialogue(scriptId: string, mode: 'dialogue' | 'cutscene' = 'dialogue'): Promise<void> {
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
      const ctx = s.scriptContext(async (action, args) => {
        if (action === 'sleep') this.pendingSleep = true;
        else if (action === 'openShop' || action === 'gift' || action === 'request_accept' || action === 'request_deliver' || action === 'openCommunity' || action === 'openMill') this.pendingAction = { action, args };
        else if (action === 'contestSubmit') this.submitContest(String((args as { festival?: string }).festival ?? ''));
        else if (action === 'work') {
          // 0.7.14: работа в сцене (расчистка тропы): силы и время дня.
          const a = args as { energy?: number; minutes?: number };
          if (a.energy) this.sys.stats.spend('energy', Math.min(a.energy, this.sys.stats.get('energy')));
          if (a.minutes) s.clock.setMinute(s.clock.exactMinute + a.minutes);
          this.hud.updateStats();
        } else if (action === 'takeItem') {
          const a = args as { item: string; qty: number };
          if (!s.inventory.remove(a.item, a.qty)) console.warn('[World] takeItem: не хватает предметов', a);
          this.hud.renderToolbar();
        }
      });
      await this.runner.run(scriptId, new VNPresenter(this.game, mode, ctx.vars, mode === 'dialogue' ? this.makeStage() : undefined), ctx);
    } catch (err) {
      console.error(`[World] ошибка диалога ${scriptId}`, err);
    } finally {
      if (this.game.audio.sceneMusic) {
        this.game.audio.sceneMusic = false;
        this.updateMusic(0, true);
      }
      s.clock.resume('dialogue');
      this.player.state.finish();
      this.modal = prevModal === 'transition' ? 'transition' : 'none';
      // Диалог мог поставить флаги заданий (осмотр, сдача) — цель «Сейчас» сразу по ним.
      this.sys.updateQuests();
      this.refreshZoneDecor();
      this.hud.refreshQuests();
      this.hud.setVisible(true);
      this.touch.el.hidden = false;
      this.game.input.reset();
      this.actionBuffer.clear();
      this.interactCooldownUntil = this.time + 0.25;
    }
    const pending = this.pendingAction;
    if (pending?.action !== 'gift' && pending?.action !== 'request_accept' && pending?.action !== 'request_deliver') this.pendingAction = null;
    if (pending?.action === 'openShop') this.openShopPanel(String(pending.args?.shop ?? ''));
    if (pending?.action === 'openCommunity' && this.sys.community) this.openPanel((close) => openCommunity(this.game, true, close, () => this.hud.renderToolbar()));
    if (pending?.action === 'openMill' && this.sys.mill) this.openPanel((close) => openMill(this.game, close, () => this.hud.renderToolbar()));
    if (this.pendingSleep && scriptId !== 'dialogue.bed.sleep') {
      this.pendingSleep = false;
      await this.endDay('sleep');
    }
  }

  // ---------- Смена дня ----------

  private lastReport: DayReport | null = null;

  /** Утро: отчёт о продажах, погода, письма — коротко и без лишних окон. */
  private async morningNotes(report: DayReport | null): Promise<void> {
    if (!report) return;
    const s = this.session;
    const sys = this.sys;
    const cal = s.calendar;
    const W = (k: string) => sys.weather.definition(k as never);
    const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    // Погода: сегодня, смена днём, прогноз на завтра (как ТВ в Stardew — только честный).
    const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
    const day = sys.weather.day(cal.totalDays, cal.season);
    const tomorrowSeason = cal.day >= 28 ? SEASONS[(SEASONS.indexOf(cal.season) + 1) % 4] : cal.season;
    const tomorrow = sys.weather.forecast(cal.totalDays + 1, tomorrowSeason);
    const weather = [{ icon: W(day.morning)?.icon ?? 0, text: `Сегодня: ${(W(day.morning)?.label ?? '').toLowerCase()}` }];
    if (day.later && day.at !== undefined) weather.push({ icon: W(day.later)?.icon ?? 0, text: `Около ${hhmm(day.at)} — ${(W(day.later)?.label ?? '').toLowerCase()}${W(day.later)?.watersCrops ? ': грядки польёт' : ''}` });
    weather.push({ icon: W(tomorrow)?.icon ?? 0, text: `Завтра: ${(W(tomorrow)?.label ?? '').toLowerCase()}` });
    const farm: string[] = [];
    if (report.rained > 0) farm.push(`${W(report.weather)?.label ?? 'Дождь'} полил грядки: ${report.rained}`);
    if (report.growth.ripened > 0) farm.push(`Созрело: ${report.growth.ripened}. Пора собирать`);
    const dry = sys.farming.cellsOn('map.farm').filter((c) => c.cell.crop && !c.cell.watered && !sys.farming.isRipe(c.cell.crop)).length;
    if (dry > 0) farm.push(`Ждут полива: ${dry}`);
    if (report.withered > 0) farm.push(`Новый сезон: увяло растений — ${report.withered}`);
    if (report.seasonChanged) farm.push('Новый сезон: в лавке Томаса другие семена');
    // Только то, что герой может знать: объявления и события города. Ночную жизнь жителей он узнаёт слухами (02_PACING.md §2).
    const village = [...(report.events ?? [])].slice(0, 5);
    // 0.7.13: Люди I «Слух с площади» — один слух дня.
    if (sys.perk('people', 'gossip')) {
      const g = sys.social.latestGossip();
      if (g) village.unshift(`Говорят: ${g}`);
    }
    // 0.7.15: спрос недели — видно каждое утро.
    const market = sys.market?.line();
    if (market) village.unshift(market);
    if (s.world.getFlag('town.fountain.fixed') && s.calendar.weekday === 5) village.unshift('Суббота: ярмарка у фонтана, весь урожай сегодня на 10% дороже.');
    const todo: string[] = [];
    if (sys.mill?.ready().length) todo.push('На мельнице готова мука: забрать у калитки северной тропы');
    if (report.letters.length) todo.push(report.letters.length === 1 ? 'В почтовом ящике письмо' : `В почтовом ящике писем: ${report.letters.length}`);
    const req = sys.requests;
    const active = req?.active();
    if (active) {
      const left = req!.daysLeft();
      todo.push(`Просьба «${active.title}»: ${left > 0 ? `осталось дней — ${left}` : 'сегодня последний день'}`);
    } else {
      const offer = req?.offerToday();
      if (offer) todo.push(`На доске на площади новая просьба: ${sys.social.resident(offer.giver)?.name ?? ''}`);
    }
    todo.push(...this.dayPlan(day.morning));
    if (report.sales && report.sales.total > 0) void this.game.audio.playSfx('sfx.coins');
    if (report.letters.length) void this.game.audio.playSfx('sfx.letter_new');
    await showMorningSummary(this.game, {
      title: `${t(`season.${cal.season}`)}, ${cal.day}`,
      sales: report.sales,
      weather,
      farm,
      village,
      todo,
    });
    this.hud.updateStats();
  }

  /**
   * 0.7.15: «Чем заняться сегодня» — 2–5 конкретных дел из того, что есть в мире прямо сейчас.
   * Каждое — с местом и причиной, чтобы день сразу был понятен (автор: «чтобы каждый день было чем заняться»).
   */
  private dayPlan(weatherKind: string): string[] {
    const s = this.session;
    const sys = this.sys;
    const w = s.world;
    const name = (id: string) => this.game.content.item(id)?.name ?? id;
    const out: string[] = [];
    // Дни рождения знакомых жителей.
    for (const r of sys.social.residents) {
      if (w.getFlag(`${r.id}.met`) && sys.social.isBirthday(r.id)) out.push(`Сегодня день рождения у ${r.name}: подарок принесёт вчетверо больше симпатии`);
    }
    // Тропа с Ольденом.
    if (w.getFlag('trail.started') && !w.getFlag('trail.cleared')) {
      if (!w.getFlag('trail.wood_given')) out.push(`Тропа к мельнице: сложить 30 древесины у калитки северной тропы (в сумке ${s.inventory.count('item.wood')})`);
      else out.push(`До 14:00 — расчистка тропы с Ольденом у калитки (${Number(w.getFlag('trail.days') ?? 0)} из 3)`);
    }
    // Книга общины: ближайший к сдаче набор.
    const c = sys.community;
    if (c?.open) {
      let best: { title: string; give: string[]; left: number } | null = null;
      for (const p of c.data.places) {
        if (!c.placeOpen(p)) continue;
        for (const b of p.bundles) {
          if (c.isDone(b.id) || b.gold) continue;
          const give = (b.slots ?? []).filter((sl, i) => c.given(b.id, i) < sl.qty && c.fits(sl).length).map((sl) => (sl.item ? name(sl.item).toLowerCase() : (sl.label ?? '').toLowerCase()));
          const [have, need] = c.progress(b.id);
          if (give.length && (!best || need - have < best.left)) best = { title: b.title, give, left: need - have };
        }
      }
      if (best) out.push(`Книга общины у ратуши: в «${best.title}» можно сдать ${best.give.slice(0, 3).join(', ')}`);
    }
    // Что в сумке сейчас продаётся дороже.
    const boosted = [...new Set(s.inventory.slots.filter((x) => x && (sys.market?.multiplier(x.itemId) ?? 1) > 1).map((x) => x!.itemId))];
    if (boosted.length) out.push(`Продать дороже: ${boosted.map((id) => name(id).toLowerCase()).join(', ')} — скупщики дают +50% до конца недели`);
    // Скидка дня у Томаса.
    const deal = sys.seedDeal();
    if (deal && w.getFlag('npc.thomas.met')) out.push(`У Томаса скидка дня: ${name(deal).toLowerCase()} на 25% дешевле`);
    // Дождь — свободное утро.
    if (sys.weather.definition(weatherKind as never)?.watersCrops) out.push('Дождь польёт грядки сам: свободное утро для города, леса или Книги общины');
    return out.slice(0, 5);
  }

  // ---------- Погода ----------

  private weatherSprite: TilingSprite | null = null;
  private weatherNear: TilingSprite | null = null;
  private rainBoost: ColorMatrixFilter | null = null;
  private weatherAsset = '';
  private weatherTime = 0;
  private lightning: Graphics | null = null;
  private weatherShade: Graphics | null = null;
  private nextFlash = 4;
  private flash = 0;

  /**
   * Осадки поверх мира (0.7.12): дождь, гроза (гуще и с молниями), снег (медленно, с ветром).
   * В помещении осадков нет. Ветер и цветение пока без своего листа (🎨 GPT_QUEUE Q41).
   */
  private updateWeather(dt: number): void {
    const kind = this.sys.weatherToday;
    const def = this.sys.weather.definition(kind);
    const asset = !this.map.indoor && (kind === 'rain' || kind === 'storm' || kind === 'snow') ? (def?.effects[0] ?? 'weather.rain') : '';
    const storm = kind === 'storm' && !this.map.indoor;
    if (!asset || !this.game.assets.has(asset)) {
      if (this.weatherSprite) this.weatherSprite.visible = false;
      if (this.weatherNear) this.weatherNear.visible = false;
      if (this.lightning) this.lightning.visible = false;
      if (this.weatherShade) this.weatherShade.visible = false;
      return;
    }
    // Небо темнеет в дождь и грозу, светлеет в снег: погоду видно и без капель.
    if (!this.weatherShade) {
      this.weatherShade = new Graphics();
      this.root.addChild(this.weatherShade);
    }
    const shade = kind === 'snow' ? { c: 0xe6eef8, a: 0.1 } : storm ? { c: 0x1a2433, a: 0.3 } : { c: 0x22304a, a: 0.2 };
    this.weatherShade.visible = true;
    this.weatherShade.clear().rect(0, 0, this.game.deviceWidth, this.game.deviceHeight).fill({ color: shade.c, alpha: shade.a });
    if (!this.weatherSprite || this.weatherAsset !== asset) {
      this.weatherSprite?.destroy();
      const frames = this.game.assets.frames(asset);
      this.weatherSprite = new TilingSprite({ texture: frames[0], width: 64, height: 64 });
      this.weatherAsset = asset;
      this.root.addChild(this.weatherSprite);
    }
    // Тень неба — под осадками.
    if (this.root.getChildIndex(this.weatherShade) > this.root.getChildIndex(this.weatherSprite)) this.root.setChildIndex(this.weatherShade, this.root.getChildIndex(this.weatherSprite));
    const ws = this.weatherSprite;
    ws.visible = true;
    ws.alpha = kind === 'snow' ? 0.85 : 1;
    ws.width = this.game.deviceWidth;
    ws.height = this.game.deviceHeight;
    ws.tileScale.set(this.scale);
    this.weatherTime += dt;
    const frames = this.game.assets.frames(asset);
    const fps = kind === 'snow' ? 4 : 10;
    ws.texture = frames[Math.floor(this.weatherTime * fps) % frames.length];
    const fall = kind === 'snow' ? 38 : storm ? 320 : 220;
    const drift = kind === 'snow' ? Math.sin(this.weatherTime * 0.7) * 14 * this.weatherTime * 0.05 + this.weatherTime * 9 : storm ? this.weatherTime * 40 : 0;
    const tile = 64 * this.scale;
    ws.tilePosition.set(((-this.camera.renderX * this.scale + drift) % tile), (-this.camera.renderY * this.scale + this.weatherTime * fall) % tile);
    // 0.7.30 (ISS-004): дождь — второй, ближний слой того же листа: крупнее, быстрее, со сдвигом фазы.
    // Два слоя с разной скоростью дают глубину и делают струи заметными и на траве, и на камне.
    if (kind === 'rain' || kind === 'storm') {
      if (!this.weatherNear || this.weatherNear.destroyed) {
        this.weatherNear = new TilingSprite({ texture: frames[0], width: 64, height: 64 });
        this.root.addChildAt(this.weatherNear, this.root.getChildIndex(ws) + 1);
      }
      const wn = this.weatherNear;
      wn.visible = true;
      wn.width = ws.width;
      wn.height = ws.height;
      wn.alpha = 0.9;
      wn.tileScale.set(this.scale * 1.5);
      wn.texture = frames[(Math.floor(this.weatherTime * fps) + 2) % frames.length];
      const tileN = 64 * this.scale * 1.5;
      wn.tilePosition.set(((-this.camera.renderX * this.scale * 1.15 + drift * 1.3 + tileN * 0.37) % tileN), (-this.camera.renderY * this.scale * 1.15 + this.weatherTime * fall * 1.45 + tileN * 0.61) % tileN);
      // Лист дождя ГПТ нарисован очень лёгкими каплями (альфа до ~90): фильтр поднимает альфу и
      // осветляет струи, рисунок и раскладка кадров не меняются.
      if (!this.rainBoost) {
        this.rainBoost = new ColorMatrixFilter();
        this.rainBoost.matrix = [1.35, 0, 0, 0, 0.12, 0, 1.35, 0, 0, 0.12, 0, 0, 1.3, 0, 0.12, 0, 0, 0, 2.6, 0];
      }
      ws.filters = [this.rainBoost];
      wn.filters = [this.rainBoost];
      ws.tint = 0xffffff;
    } else {
      ws.filters = [];
      if (this.weatherNear) this.weatherNear.visible = false;
      ws.tint = 0xffffff;
    }
    // Молнии в грозу: короткая белая вспышка раз в 6–14 секунд.
    if (storm) {
      if (!this.lightning) {
        this.lightning = new Graphics();
        this.root.addChild(this.lightning);
      }
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.flash = 0.35;
        this.nextFlash = 6 + ((Math.floor(this.weatherTime * 1000) % 8000) / 1000);
      }
      this.flash = Math.max(0, this.flash - dt);
      const lg = this.lightning;
      lg.visible = this.flash > 0;
      if (lg.visible) {
        lg.clear().rect(0, 0, this.game.deviceWidth, this.game.deviceHeight).fill({ color: 0xffffff, alpha: Math.min(0.45, this.flash * 1.4) });
        this.root.addChild(lg);
      }
    } else if (this.lightning) this.lightning.visible = false;
  }

  /** Завершение дня: сон или 02:00. Календарь продвигается ровно один раз. */
  async endDay(reason: 'sleep' | 'exhausted'): Promise<void> {
    if (this.isEve()) return this.endEve();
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
      void this.game.audio.playSfx('sfx.sleep');
      await this.game.fade('black', 700);
      // Единый процесс завершения дня: продажи, рост, календарь, погода, полив, силы, задания.
      const report = await sys.endDay(reason);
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
      this.farmLayer.rebuild(this.map.id);
      this.npcs.clear();
      this.npcs.sync(this.map.id, this.collisions);
      this.refreshMailbox();
      this.lastReport = report;
      this.hud.update(this.lighting.phaseAt(s.clock.displayMinute));
      this.hud.refreshQuests();
      const card = h('div', { class: 'day-card', text: t('day.newDay', { season: t(`season.${s.calendar.season}`), day: s.calendar.day }) });
      document.body.append(card);
      requestAnimationFrame(() => card.classList.add('on'));
      await this.save(AUTOSAVE_SLOT, false);
      await sleep(900);
      card.classList.remove('on');
      setTimeout(() => card.remove(), 600);
      this.camera.centerOn(this.player.motor.x, this.player.motor.y);
      await this.game.fade('clear', 700);
      await this.morningNotes(this.lastReport);
    } finally {
      s.clock.resume('transition');
      this.player.state.finish();
      this.modal = 'none';
      this.dayEnding = false;
    }
  }

  /**
   * Первый вечер кончается сном, но день не сменяется: сцена очага, потом утро того же
   * первого дня (06:00). Так все события первой недели, привязанные к дням, остаются на местах.
   */
  private async endEve(): Promise<void> {
    if (this.dayEnding) return;
    this.dayEnding = true;
    const s = this.session;
    const w = s.world;
    try {
      while (this.modal !== 'none') await sleep(50);
      if (!w.getFlag('sandra.basket_arrived')) w.setFlag('sandra.basket_arrived', true);
      await this.runDialogue('cutscene.first_night', 'cutscene');
      this.modal = 'transition';
      s.clock.pause('transition');
      this.player.state.force('transition');
      this.cancelAuto();
      await this.game.fade('black', 200);
      w.setFlag('prologue.eve', false);
      w.setFlag('prologue.morning', true);
      s.clock.startNewDay();
      this.sys.stats.fill('energy');
      this.sys.npcs.startDay(s.clock.displayMinute);
      this.sys.social.planTown();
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
      this.npcs.clear();
      this.npcs.sync(this.map.id, this.collisions);
      // Очаг загорелся ночью — в доме он теперь горит.
      this.syncFurnitureFlags(this.map.id);
      this.furniture.rebuild(this.map.id, this.collisions);
      this.refreshMailbox();
      this.hud.update(this.lighting.phaseAt(s.clock.displayMinute));
      this.hud.refreshQuests();
      await this.save(AUTOSAVE_SLOT, false);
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
              h('button', { class: 'btn light', type: 'button', text: 'Скачать сохранение (файл)', onclick: () => void this.downloadSave() }),
              h('button', { class: 'btn', type: 'button', text: t('pause.settings'), onclick: () => openModal(this.game, (cc) => settingsPanel(this.game, cc)) }),
              h('button', {
                class: 'btn',
                type: 'button',
                text: t('pause.gallery'),
                onclick: () => openModal(this.game, (cc) => galleryPanel(this.game, cc, (id) => void this.replayCutscene(id))),
              }),
              // 0.7.30 (ISS-009): отладка — только в тестовой сборке (?debug или everroot.debug=1); F9 работает как раньше.
              DEBUG_UI ? h('button', { class: 'btn light', type: 'button', text: 'Режим отладки (F9)', onclick: () => (c(), setTimeout(() => this.openDebugMode(), 30)) }) : null,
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
      { label: 'Образец квартала (новая деревня)', run: () => (setTimeout(() => void this.transition('map.town_sample', 'spawn.entry'), 50), 'переход') },
      { label: 'Пилот режиссуры: Сандра в кофейне', run: () => (setTimeout(() => void this.runDialogue('dialogue.pilot.sandra_cafe'), 50), 'сцена') },
      { label: 'Портреты: проверка Сандры (эмоции × позы)', run: () => (setTimeout(() => void this.runDialogue('dialogue.qa.portraits_sandra'), 50), 'сцена') },
      {
        label: 'Пробелы сюжетной графики',
        run: () => {
          const list = this.game.artGaps.list();
          console.table(list);
          return list.length ? list.slice(0, 12).map((g) => `${g.kind} ${g.character} ${g.wanted} → ${g.shown} ×${g.count}`).join('; ') : 'нет';
        },
      },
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

  /** 0.7.12: скачать сохранение файлом — тестер прикладывает его к отчёту об ошибке. */
  private async downloadSave(): Promise<void> {
    await this.save(AUTOSAVE_SLOT, false);
    const text = await this.game.saves.exportText(AUTOSAVE_SLOT);
    if (!text) return;
    const c = this.session.calendar;
    const name = `everroot_${this.session.profile.farmName || 'farm'}_y${c.year}_${c.season}_${c.day}.json`.replace(/[^\p{L}\p{N}._-]+/gu, '_');
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    this.game.toast('Файл сохранения скачан');
  }

  private selectSlot(i: number): void {
    this.session.inventory.select(i);
    this.hud.renderToolbar();
  }

  private updatePrompt(): void {
    const prompt = this.target?.prompt ?? null;
    const touch = this.game.input.lastDevice === 'touch';
    this.hud.setPrompt(prompt ? (touch ? t('prompt.interact.touch', { action: prompt }) : prompt) : null, touch ? undefined : 'E');
    const label = prompt ?? t('touch.action');
    if (label !== this.lastTouchLabel) {
      this.lastTouchLabel = label;
      const btn = this.touch.el.querySelector('[data-action="interact"]');
      if (btn) btn.textContent = label;
    }
  }

  // ---------- Окружение ----------

  /** Фактическая поверхность точки: грядки, стерня и снег поверх исходной карты (P0). */
  surfaceUnder(x: number, y: number): string | undefined {
    const tx = Math.floor(x / this.map.tileSize);
    const ty = Math.floor(y / this.map.tileSize);
    const cell = this.sys.farming.cell(this.map.id, tx, ty);
    const today = this.session.calendar.totalDays;
    const cut = !!this.sys.lifecycle?.stubble(this.map.id, today).some((s) => Math.floor(s.x / this.map.tileSize) === tx && Math.floor((s.y - 2) / this.map.tileSize) === ty);
    const season = this.session.calendar.season;
    const snowVisible = season === 'winter' && !this.map.indoor && SEASONAL_TILESETS.includes(this.map.tileset.assetId) && this.game.assets.isFinal(`${this.map.tileset.assetId}.winter`);
    return resolveSurface({ base: surfaceAt(this.map, x, y), soil: cell?.tilled ? { watered: !!cell.watered } : null, cut, snowVisible });
  }

  private onFootstep(): void {
    const m = this.player.motor;
    const req = this.env.footstep(this.surfaceUnder(m.x, m.y - 2), m.x, m.y, this.time * 1000);
    if (req.sound) void this.game.audio.playSfx(req.sound);
    if (req.particle) this.fx.spawn(req.particle, m.x + (Math.random() - 0.5) * 6, m.y - 1, { life: 0.4, vy: -6, z: m.y - 0.5 });
  }

  /** Ящик припасов у двери: всё в сумку одной транзакцией, ящик исчезает. */
  openSupplyCrate(): boolean {
    const crate = this.game.content.index.newGame.supplyCrate;
    if (!crate) return false;
    const got = takeSupplyCrate(this.session, crate.items);
    if (!got) {
      if (this.session.world.getFlag(SUPPLY_PENDING)) this.game.toast('Сумка полна — освободи место для припасов');
      return false;
    }
    void this.game.audio.playSfx('sfx.chest_open');
    this.collisions.removeStatic(SUPPLY_CRATE_ID);
    this.entityViews.get(SUPPLY_CRATE_ID)?.destroy();
    this.entityViews.delete(SUPPLY_CRATE_ID);
    this.entities.remove(SUPPLY_CRATE_ID);
    this.nav.invalidate();
    const names = got.map(([id, q]) => `${this.game.content.item(id)?.name ?? id}${q > 1 ? ` ×${q}` : ''}`);
    this.game.toast(`Взято из ящика: ${names.join(', ')}`, 4500);
    this.hud.renderToolbar();
    this.sys.updateQuests();
    this.hud.refreshQuests();
    return true;
  }

  /** Что звучит здесь и сейчас (ТЗ: docs/MUSIC_BRIEF.md). */
  musicContext(): MusicContext {
    const s = this.session;
    const ev = this.sys.events;
    const f = ev.today();
    const festival = f && f.map === this.map.id && ev.isOpen(f.id) ? f.id : null;
    return {
      mapId: this.map.id,
      season: s.calendar.season as MusicContext['season'],
      minute: s.clock.displayMinute,
      weather: this.sys.weatherToday,
      festival,
      indoor: !!this.map.indoor,
    };
  }

  private updateMusic(dt: number, force = false): void {
    const audio = this.game.audio;
    const c = this.musicContext();
    if (!audio.sceneMusic) {
      if (this.map.music && force) void audio.playMusicFirst([this.map.music]);
      else if (!this.map.music) this.music.update(dt, c, force);
    }
    const amb = pickAmbience(c);
    void audio.setAmbience('base', amb.base);
    // Вода: громче у реки, тише вдали (по ближайшей клетке воды).
    let level = 0;
    if (amb.water && this.waterTiles.length) {
      const m = this.player.motor;
      let d2 = Infinity;
      for (const w of this.waterTiles) d2 = Math.min(d2, (w.x - m.x) ** 2 + (w.y - m.y) ** 2);
      level = Math.max(0, 1 - Math.sqrt(d2) / 180);
    }
    if (level > 0.02) void audio.setAmbience('water', 'ambience.river', level, force ? 800 : 900);
    else void audio.setAmbience('water', null, 0, 1200);
  }

  /**
   * 0.7.15: у зоны осмотра может быть «декор» — настоящие спрайты (куча мебели у стены и т. п.),
   * видимые, пока зона активна. Формат: `assetId@dx,dy;…` от середины нижнего края зоны.
   */
  private zoneDecor: Sprite[] = [];
  private refreshZoneDecor(): void {
    for (const sp of this.zoneDecor) sp.destroy();
    this.zoneDecor = [];
    if (!this.map) return;
    for (const z of this.activeInspectZones()) {
      const spec = String(z.props?.decor ?? '');
      if (!spec) continue;
      const bx = z.box.x + z.box.w / 2;
      const by = z.box.y + z.box.h;
      for (const part of spec.split(';')) {
        const [id, off] = part.split('@');
        if (!id || !this.game.assets.has(id)) continue;
        // Только настоящая графика: заглушки в мир не ставим (место отмечают искры зоны).
        if (this.game.assets.status(id) === undefined) {
          void this.game.assets.load([id]).then(() => this.refreshZoneDecor());
          continue;
        }
        if (!this.game.assets.isFinal(id)) continue;
        const [dx, dy] = (off ?? '0,0').split(',').map(Number);
        const entry = this.game.assets.entry(id);
        const sp = new Sprite(this.game.assets.frames(id)[0] ?? this.game.assets.texture(id));
        sp.anchor.set(entry.anchor[0] > 1 ? entry.anchor[0] / entry.frameWidth : entry.anchor[0], entry.anchor[1] > 1 ? entry.anchor[1] / entry.frameHeight : entry.anchor[1]);
        sp.position.set(Math.round(bx + (dx || 0)), Math.round(by + (dy || 0)));
        sp.zIndex = sp.y;
        this.objectLayer.addChild(sp);
        this.zoneDecor.push(sp);
      }
    }
  }

  /** Зоны осмотра этой карты, доступные сейчас (флаг-условие есть, флаг «готово» ещё нет). */
  private activeInspectZones(): MapZone[] {
    const w = this.session.world;
    return this.map.zones.filter(
      (z) => z.type === 'inspect' && z.script && (!z.condition || w.getFlag(z.condition)) && !(z.props?.doneFlag && w.getFlag(String(z.props.doneFlag))),
    );
  }

  private updateAmbient(dt: number): void {
    this.ambientTimer += dt;
    if (this.ambientTimer < 1) return;
    this.ambientTimer = 0;
    // Мягкие искры над активными точками осмотра — чтобы место было видно без новой графики.
    for (const z of this.activeInspectZones()) {
      if (Math.random() < 0.6) this.fx.spawn('fx.status.sparkle', z.box.x + z.box.w / 2 + (Math.random() - 0.5) * 10, z.box.y + z.box.h / 2 - 8, { life: 0.9, vy: -10, z: z.box.y + z.box.h });
    }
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

  private lightSources(darkness: number): LightSource[] {
    const list = mapLightSources(this.map.lights);
    const lg = this.game.content.lightGroups;
    if (lg) {
      const ev = this.sys.events;
      const f = ev.today();
      const open = !!f && f.map === this.map.id && ev.isOpen(f.id);
      const world = {
        minute: this.session.clock.displayMinute,
        darkness,
        // Узел жителя (дома, в мастерской за стеной) — у каждого свои имена узлов.
        npcNode: (id: string) => this.sys.npcs.state(id)?.node,
        eventOpen: (id: string) => open && f!.id === id,
        anyEvent: open,
      };
      // Стёкла погашенных фасадов: плавно загораются и гаснут вместе со своей группой.
      for (const p of this.facadePatches) {
        const target = groupLevel(p.group.rule, world) > 0 ? 1 : 0;
        p.level = p.level < 0 ? target : p.level + (target - p.level) * 0.08;
        if (Math.abs(target - p.level) < 0.01) p.level = target;
        p.sprite.alpha = p.level;
      }
      const ents = this.entities.byMap(this.map.id).map((e) => ({ id: e.id, defId: e.def.id, x: e.x, y: e.y }));
      for (const r of resolveLights(lg, this.map.id, (id) => this.entities.get(id), ents, world))
        list.push({ id: r.id, x: r.x, y: r.y, asset: r.asset, radius: r.radius, color: r.color, when: 'night', on: r.level > 0, level: r.level });
    }
    const b = this.sys.building;
    for (const p of b.onMap(this.map.id)) {
      const light = b.definition(p.furnitureId)?.function?.light;
      if (!light || !this.furniture.visible(p)) continue;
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

  /**
   * 0.7.25: свет зданий E1 по графику и присутствию (ГПТ Q52 R3): горят окна — обычный лист,
   * нет никого или закрыто — погашенные окна. Кузня: горн 8–19, потом холодный; окно жилья над
   * кузней светится до 23:00 (холодная лента), ночью — погашенная (сделана из холодной).
   */
  private e1Glows = new Map<string, Sprite>();

  private updateE1Lighting(minute: number, darkness = 0): void {
    const season = this.session.calendar.seasonIndex;
    const h = minute / 60;
    const SCHEDULE: Record<string, (h: number) => 'lit' | 'unlit' | 'cold'> = {
      'entity.forge': (t) => (t >= 8 && t < 19 ? 'lit' : t >= 19 && t < 23 ? 'cold' : 'unlit'),
      'entity.cafe_sun': (t) => (t >= 7 && t < 21 ? 'lit' : 'unlit'),
      'entity.bar_bell': (t) => (t >= 16 || t < 1 ? 'lit' : 'unlit'),
      'entity.salon': (t) => (t >= 9 && t < 19 ? 'lit' : 'unlit'),
      'entity.house_olden': (t) => (t >= 6 && t < 23 ? 'lit' : 'unlit'),
    };
    // Фонтан (ревью ГПТ): до сюжетного ремонта (town.fountain.fixed) — без струй, если есть
    // рисунок «сухого» фонтана; после ремонта — обычный лист со струями.
    const fixed = !!this.session.world.getFlag('town.fountain.fixed');
    for (const e of this.entities.byMap(this.map.id)) {
      if (e.def.id === 'entity.garden_fountain') {
        const v = this.entityViews.get(e.id);
        const dry = `${e.def.sprite}.dry`;
        const id = !fixed && this.game.assets.has(dry) && this.game.assets.isFinal(dry) ? dry : e.def.sprite;
        const tex = v && !v.destroyed ? this.game.assets.frames(id)[season] : undefined;
        if (v && tex && v.texture !== tex) v.texture = tex;
        continue;
      }
      const rule = SCHEDULE[e.def.id];
      if (!rule) continue;
      const v = this.entityViews.get(e.id);
      if (!v || v.destroyed) continue;
      const state = rule(h);
      const base = e.def.sprite;
      const id = state === 'lit' ? base : state === 'cold' ? 'building.forge_cold.seasonal' : `${base}.unlit`;
      const pick = this.game.assets.has(id) && this.game.assets.isFinal(id) ? id : base;
      const frames = this.game.assets.frames(pick);
      const tex = frames[Math.min(season, frames.length - 1)];
      if (v.texture !== tex) v.texture = tex;
      // Горящие окна ночью светятся поверх ночного тона (пиксели стекла из того же листа).
      const glowId = state === 'lit' ? `${base}.glow` : state === 'cold' ? 'building.forge_cold.seasonal.glow' : '';
      let glow = this.e1Glows.get(e.id);
      if (glowId && this.game.assets.isFinal(glowId) && darkness > 0.02) {
        if (!glow || glow.destroyed) {
          glow = new Sprite();
          const entry = this.game.assets.entry(glowId);
          glow.anchor.set(entry.anchor[0], entry.anchor[1]);
          glow.position.set(Math.round(e.x), Math.round(e.y));
          this.emissive.addChild(glow);
          this.e1Glows.set(e.id, glow);
        }
        glow.texture = this.game.assets.frames(glowId)[season];
        glow.alpha = Math.min(1, darkness * 0.9);
        glow.visible = v.visible && v.alpha > 0.6;
      } else if (glow && !glow.destroyed) glow.visible = false;
    }
  }

  private rebuildTownFx(): void {
    for (const g of this.e1Glows.values()) g.destroy();
    this.e1Glows.clear();
    const assets = this.game.assets;
    const ents = this.map.indoor ? [] : this.entities.byMap(this.map.id);
    const chimneys: { x: number; y: number }[] = [];
    for (const e of ents) {
      const pts = CHIMNEYS[e.def.id];
      if (!pts) continue;
      const entry = assets.entry(this.spriteOf(e));
      for (const [cx, cy] of pts) chimneys.push({ x: e.x - entry.frameWidth * entry.anchor[0] + cx, y: e.y - entry.frameHeight * entry.anchor[1] + cy });
    }
    const final = (id: string) => assets.has(id) && assets.isFinal(id);
    this.townFx.rebuild({
      lanterns: ents.filter((e) => e.def.id === 'entity.garden_lantern').map((e) => ({ x: e.x, y: e.y })),
      lightFrames: final('fx.lantern_ground_light') ? assets.frames('fx.lantern_ground_light') : null,
      chimneys,
      smokeFrames: final('fx.chimney_smoke') ? assets.frames('fx.chimney_smoke') : null,
    });
  }

  /** 0.7.22: тени предметов (по видимым спрайтам) и жителей. */
  private updateObjectShadows(): void {
    const casters: ShadowCaster[] = [];
    for (const [id, view] of this.entityViews) {
      if (!view.visible || view.alpha < 0.05 || view.destroyed) continue;
      const e = this.entities.get(id);
      if (!e) continue;
      const w = Math.abs(view.width);
      const h = Math.abs(view.height);
      const shadowId = `${this.spriteOf(e)}.shadow`;
      const sh = this.game.assets.has(shadowId) && this.game.assets.isFinal(shadowId) ? this.game.assets.entry(shadowId) : null;
      const painted = sh ? { texture: this.game.assets.frames(shadowId)[sh.frames === 4 ? this.session.calendar.seasonIndex : 0], anchor: sh.anchor as [number, number], offset: (sh.shadowOffset ?? [0, 0]) as [number, number] } : undefined;
      casters.push({ id: e.def.id, tags: e.def.tags ?? [], w, h, x: view.x + (0.5 - view.anchor.x) * w, y: view.y + (1 - view.anchor.y) * h, painted });
    }
    const indoor = !!this.map?.indoor;
    this.objShadows.sync(casters, indoor);
    this.objShadows.actorsAt(
      this.npcs.list.filter(({ character }) => character.view?.visible !== false).map(({ character }) => ({ x: character.motor.x, y: character.motor.y })),
      indoor,
    );
  }

  /** 0.7.17: компас Дамиана — куда идти по текущей или выбранной цели. */
  private updateCompass(dt: number, p: { x: number; y: number }): void {
    const s = this.session;
    const on = !!s.world.getFlag('compass.owned') && this.modal === 'none' && !!this.compassMaps && !this.hud.el.hidden;
    if (!on) {
      this.hud.setCompass(!!s.world.getFlag('compass.owned') && this.modal !== 'build', null, dt);
      this.compass.hide();
      if (this.hud.goalWhere === null) this.hud.setGoalNote('');
      return;
    }
    this.compassTimer -= dt;
    if (this.compassTimer <= 0) {
      this.compassTimer = 0.25;
      this.compassPt = compassPoint(this.hud.goalWhere, this.compassWorld(p));
      const pt = this.compassPt;
      this.hud.setGoalNote(pt?.note ?? '');
      // Один раз — мысль героя: тонкая подсказка о том, чья это вещь (LORE_BIBLE §11).
      if (pt && !this.compassWarmShown && !s.world.getFlag('compass.warm_noted')) {
        this.compassWarmShown = true;
        s.world.setFlag('compass.warm_noted', true);
        this.game.toast('Компас тёплый, будто весь день пролежал на солнце. Стрелка дрогнула и показала куда-то.', 4200);
      }
    }
    const pt = this.compassPt;
    if (!pt || !Number.isFinite(pt.x)) {
      this.hud.setCompass(true, null, dt);
      this.compass.hide();
      return;
    }
    const dpr = this.game.dpr;
    const sx = (pt.x * this.scale + this.worldLayer.x) / dpr;
    const sy = ((pt.y - 12) * this.scale + this.worldLayer.y) / dpr;
    const hx = (p.x * this.scale + this.worldLayer.x) / dpr;
    const hy = ((p.y - 12) * this.scale + this.worldLayer.y) / dpr;
    this.hud.setCompass(true, Math.atan2(sx - hx, -(sy - hy)), dt);
    const w = this.game.deviceWidth / dpr;
    const hgt = this.game.deviceHeight / dpr;
    const label = `${pt.label}${pt.tiles > 3 ? ` · ${pt.tiles} ш.` : ''}`;
    // Свободная от интерфейса область: сверху цель и часы, справа кнопки, снизу панель.
    const touch = document.body.classList.contains('touch');
    this.compass.show(sx, sy, w, hgt, label, pt.direct && pt.tiles <= 1, { top: 96, right: touch ? 24 : 84, bottom: touch ? 150 : 96, left: touch ? 170 : 24 });
  }

  private compassWorld(p: { x: number; y: number }): CompassWorld {
    const s = this.session;
    const sys = this.sys;
    const content = this.game.content;
    const minute = s.clock.displayMinute;
    const map = this.map;
    return {
      maps: this.compassMaps!,
      playerMap: map.id,
      player: p,
      minute,
      npc: (id) => {
        const st = sys.npcs.state(id);
        const def = sys.npcs.definition(id);
        if (!st || !def) return undefined;
        let nextOut: number | undefined;
        if (st.hidden) {
          for (let t = minute + 10; t < minute + 24 * 60; t += 10) {
            const g = sys.npcs.goalAt(id, t % (24 * 60));
            if (!def.nodes[g.node]?.hidden) {
              nextOut = t % (24 * 60);
              break;
            }
          }
        }
        return { name: def.name, map: st.map, x: st.x, y: st.y, hidden: st.hidden, activity: sys.npcs.activityDef(id)?.label, nextOut };
      },
      liveEntities: () =>
        this.entities
          .byMap(map.id)
          .filter((e) => !s.world.getEntityOverride(e.id)?.removed)
          .map((e) => ({ entity: e.def.id, x: e.x, y: e.y })),
      sources: (itemId) => {
        const out: { entity: string; tool?: string; chance?: number }[] = [];
        for (const it of content.items) {
          const u = it.use as { yield?: Record<string, [string, number]>; bonusYield?: Record<string, [string, number, number]> } | undefined;
          if (!u) continue;
          const tool = TOOL_WITH.find(([k]) => it.id.includes(k))?.[1];
          for (const [ent, y] of Object.entries(u.yield ?? {})) if (y[0] === itemId && !out.some((o) => o.entity === ent)) out.push({ entity: ent, tool });
          for (const [ent, y] of Object.entries(u.bonusYield ?? {})) if (y[0] === itemId && !out.some((o) => o.entity === ent)) out.push({ entity: ent, tool, chance: y[2] });
        }
        const wo = content.farming.worldObjects;
        if (wo && wo.rewardItem === itemId) for (const id of Object.keys(wo.species)) if (!out.some((o) => o.entity === id)) out.push({ entity: id, tool: 'топором' });
        return out;
      },
      item: (id) => {
        const it = content.item(id);
        if (!it) return undefined;
        const tags = it.tags ?? [];
        return { name: it.name, tags, crop: content.farming.crops.some((c) => c.harvestItem === id), forage: id.startsWith('item.forage') };
      },
      entityName: (id) => content.entities.find((e) => e.id === id)?.name ?? id,
      farmCells: () =>
        map.id !== 'map.farm'
          ? []
          : sys.farming.cellsOn(map.id).map(({ x, y, cell }) => ({ x: x * 16 + 8, y: y * 16 + 12, tilled: true, crop: !!cell.crop, watered: !!cell.watered, ripe: !!cell.crop && sys.farming.isRipe(cell.crop) })),
      fieldSpot: { map: 'map.farm', x: 256, y: 248 },
    };
  }

  render(alpha: number, frameDt: number): void {
    if (!this.camera) return;
    const s = this.session;
    this.player.render(alpha);
    this.npcs.render(alpha);
    const p = this.player.motor.interpolated(alpha);
    this.farmLayer.update(frameDt, p.x, p.y);
    this.forest?.update(frameDt, p, (pk) => this.collectPickup(pk));
    this.updateWeather(frameDt);
    this.water.update(frameDt);
    this.shadow.position.set(Math.round(p.x), Math.round(p.y));
    this.updateObjectShadows();
    this.shadow.zIndex = p.y - 0.2;

    if (this.scale !== this.game.pixelScale) this.resize(this.game.deviceWidth, this.game.deviceHeight);
    this.camera.follow(p.x, p.y - 12, frameDt);
    this.worldLayer.x = -this.camera.renderX * this.scale;
    this.worldLayer.y = -this.camera.renderY * this.scale;
    // В строительстве панель снизу закрывает часть экрана — комнату поднимаем над ней.
    if (this.modal === 'build') {
      const bar = document.querySelector('.build-bar') as HTMLElement | null;
      if (bar) this.worldLayer.y -= Math.round((bar.getBoundingClientRect().height / 2) * this.game.dpr);
    }
    this.updateCompass(frameDt, p);

    // Освещение по времени суток (интерьер днём немного темнее улицы).
    const c = this.lighting.colorAt(s.clock.exactMinute);
    // Свет из окон и фонарей заметен только в сумерках и ночью.
    const darkness = Math.max(0, Math.min(1, (1 - (c.r + c.g + c.b) / (3 * 255)) * 2 - 0.5));
    if (this.map.indoor) {
      // 0.7.30 (ISS-023): в доме ночью не уличная синева, а тёплый полумрак ламп и очага.
      const f = darkness * 0.55;
      const warm = { r: 176, g: 136, b: 100 };
      this.tinted.tint = rgbToNumber({ r: (c.r * (1 - f) + warm.r * f) * 0.92, g: (c.g * (1 - f) + warm.g * f) * 0.92, b: (c.b * (1 - f) + warm.b * f) * 0.92 });
    } else this.tinted.tint = rgbToNumber(c);
    this.lights.sync(this.lightSources(darkness), darkness);
    const minute = s.clock.displayMinute;
    const smoking = !this.map.indoor && (s.calendar.seasonIndex === 3 || (minute >= 360 && minute < 600) || (minute >= 1020 && minute < 1380));
    this.townFx.update(frameDt, darkness, smoking);
    this.updateE1Lighting(minute, darkness);

    // Частичное скрытие крупных объектов, закрывающих героя.
    for (const [id, view] of this.entityViews) {
      const e = this.entities.get(id);
      if (!e || !(e.def.tags ?? []).some((tg) => OCCLUDER_TAGS.includes(tg))) continue;
      const b = spriteBounds(view);
      const covers = e.y > p.y + 2 && p.x > b.x && p.x < b.x + b.w && p.y - 20 > b.y && p.y - 20 < e.y - 6;
      // Для снимков города без героя (tools/render: debugNoOcclusion) прозрачность не нужна.
      const target = covers && !this.debugNoOcclusion ? 0.5 : 1;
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
