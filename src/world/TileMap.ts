import type { Direction, MapZone } from '../data/types';
import type { CollisionSystem } from '../systems/CollisionSystem';

/**
 * Загрузка многослойных тайловых карт в формате Tiled (.tmj + .tsj).
 * Карту можно открыть и править в бесплатном редакторе Tiled.
 *
 * Поддерживается: тайловые слои (CSV-массив), слои объектов `objects` (сущности,
 * свойство entity = id определения) и `zones` (spawn / exit / trigger), свойства карты
 * id, name, music. Свойство слоя drawAbovePlayer = true рисует слой поверх персонажей.
 * Один тайлсет на карту (первый).
 */
export interface TileInfo {
  id: number;
  name: string;
  collides: boolean;
  /** Поверхность для звуков шагов и реакций окружения (grass, stone, wood…). */
  surface?: string;
  stubColor?: string;
  stubPattern?: string;
}

export interface TilesetData {
  assetId: string;
  tileSize: number;
  columns: number;
  tileCount: number;
  tiles: Map<number, TileInfo>;
}

/**
 * Проход отрисовки тайлового слоя:
 * below — под персонажами; aboveRoom — поверх пола и обоев комнаты (окна, двери);
 * above — поверх персонажей (кроны, навесы); hidden — не рисуется (Collision, Navigation).
 */
export type LayerPass = 'below' | 'aboveRoom' | 'above' | 'hidden';

export interface TileLayerData {
  name: string;
  /** Индексы тайлов в тайлсете; −1 — пусто. */
  data: Int16Array;
  pass: LayerPass;
  /** Слой Collision: любой непустой тайл непроходим. */
  collision: boolean;
  /** Слой Navigation: непустой тайл запрещён для автоматических маршрутов. */
  navigation: boolean;
  /** @deprecated используйте pass === 'above'. */
  drawAbovePlayer: boolean;
}

export interface MapFurnitureObject {
  id: string;
  furniture: string;
  orientation: Direction;
  tx: number;
  ty: number;
}

export interface MapLight {
  id: string;
  x: number;
  y: number;
  asset: string;
  radius: number;
  when: 'night' | 'day' | 'always';
  color: string;
}

export interface MapObjectData {
  id: string;
  entity: string;
  x: number;
  y: number;
  /** 0.7.24: рисунок выше точки опоры на столько пикселей (вьюнок и ящики на фасаде): глубина — по точке опоры у земли. */
  lift?: number;
  /** 0.7.27: предмет стадии — стоит на карте, только пока флаг поставлен (showIf) или не поставлен (hideIf). */
  showIf?: string;
  hideIf?: string;
}

export interface TileMapData {
  id: string;
  name: string;
  width: number;
  height: number;
  tileSize: number;
  music?: string;
  indoor: boolean;
  tileset: TilesetData;
  layers: TileLayerData[];
  objects: MapObjectData[];
  zones: MapZone[];
  furniture: MapFurnitureObject[];
  lights: MapLight[];
}

/** Стандартные имена слоёв (регистр не важен). Старые имена этапа 01 тоже поддерживаются. */
const ENTITY_GROUPS = ['entities', 'objects', 'vegetation'];
const ABOVE_LAYERS = ['overlays', 'overhead'];
const ABOVE_ROOM_LAYERS = ['windows', 'doors'];
const HIDDEN_LAYERS = ['collision', 'navigation'];

function layerPass(name: string, props: TiledProperty[] | undefined): LayerPass {
  const n = name.toLowerCase();
  const explicit = prop<string>(props, 'pass') as LayerPass | undefined;
  if (explicit) return explicit;
  if (prop<boolean>(props, 'drawAbovePlayer') || ABOVE_LAYERS.includes(n)) return 'above';
  if (HIDDEN_LAYERS.includes(n)) return 'hidden';
  if (ABOVE_ROOM_LAYERS.includes(n)) return 'aboveRoom';
  return 'below';
}

interface TiledProperty {
  name: string;
  type?: string;
  value: unknown;
}

const prop = <T>(props: TiledProperty[] | undefined, name: string): T | undefined =>
  props?.find((p) => p.name === name)?.value as T | undefined;

export function parseTileset(json: any): TilesetData {
  const assetId = prop<string>(json.properties, 'assetId');
  if (!assetId) throw new Error(`Тайлсет ${json.name}: не задано свойство assetId`);
  const tiles = new Map<number, TileInfo>();
  for (const t of json.tiles ?? []) {
    tiles.set(t.id, {
      id: t.id,
      name: prop<string>(t.properties, 'name') ?? t.type ?? `tile_${t.id}`,
      collides: Boolean(prop<boolean>(t.properties, 'collides')),
      surface: prop<string>(t.properties, 'surface'),
      stubColor: prop<string>(t.properties, 'stubColor'),
      stubPattern: prop<string>(t.properties, 'stubPattern'),
    });
  }
  return { assetId, tileSize: json.tilewidth, columns: json.columns, tileCount: json.tilecount, tiles };
}

export function parseTiledMap(json: any, tilesetJson: any): TileMapData {
  if (json.orientation !== 'orthogonal') throw new Error('Поддерживаются только ортогональные карты');
  if (json.infinite) throw new Error('Бесконечные карты Tiled не поддерживаются');
  const tileset = parseTileset(tilesetJson);
  const firstgid: number = json.tilesets?.[0]?.firstgid ?? 1;
  const id = prop<string>(json.properties, 'id');
  if (!id) throw new Error('У карты нет свойства id');

  const layers: TileLayerData[] = [];
  const objects: MapObjectData[] = [];
  const zones: MapZone[] = [];
  const furniture: MapFurnitureObject[] = [];
  const lights: MapLight[] = [];

  for (const layer of json.layers) {
    const lname = String(layer.name ?? '').toLowerCase();
    if (layer.type === 'tilelayer') {
      if (layer.data.length !== json.width * json.height) throw new Error(`Слой ${layer.name}: неверный размер данных`);
      const data = new Int16Array(layer.data.length);
      for (let i = 0; i < layer.data.length; i++) {
        // Старшие биты gid в Tiled — флаги отражения; на этом этапе не используются.
        const gid = layer.data[i] & 0x1fffffff;
        data[i] = gid === 0 ? -1 : gid - firstgid;
      }
      const pass = layerPass(layer.name, layer.properties);
      layers.push({ name: layer.name, data, pass, collision: lname === 'collision', navigation: lname === 'navigation', drawAbovePlayer: pass === 'above' });
    } else if (layer.type === 'objectgroup' && ENTITY_GROUPS.includes(lname)) {
      for (const o of layer.objects) {
        const entity = prop<string>(o.properties, 'entity') ?? o.type;
        if (!o.name) throw new Error(`Объект без постоянного id (поле name) на карте ${id}`);
        const lift = prop<number>(o.properties, 'lift');
        const showIf = prop<string>(o.properties, 'showIf');
        const hideIf = prop<string>(o.properties, 'hideIf');
        objects.push({ id: o.name, entity, x: o.x, y: o.y, ...(lift ? { lift } : {}), ...(showIf ? { showIf } : {}), ...(hideIf ? { hideIf } : {}) });
      }
    } else if (layer.type === 'objectgroup' && lname === 'furniture') {
      for (const o of layer.objects) {
        if (!o.name) throw new Error(`Мебель без постоянного id на карте ${id}`);
        furniture.push({
          id: o.name,
          furniture: prop<string>(o.properties, 'furniture') ?? o.type,
          orientation: (prop<string>(o.properties, 'orientation') ?? 'down') as Direction,
          tx: Math.round(o.x / json.tilewidth),
          ty: Math.round(o.y / json.tileheight),
        });
      }
    } else if (layer.type === 'objectgroup' && lname === 'lighting') {
      for (const o of layer.objects) {
        lights.push({
          id: o.name,
          x: o.x,
          y: o.y,
          asset: prop<string>(o.properties, 'asset') ?? 'light.lantern',
          radius: Number(prop<number>(o.properties, 'radius') ?? 32),
          when: (prop<string>(o.properties, 'when') ?? 'night') as MapLight['when'],
          color: prop<string>(o.properties, 'color') ?? '#ffd9a0',
        });
      }
    } else if (layer.type === 'objectgroup' && lname === 'zones') {
      for (const o of layer.objects) {
        const props: Record<string, unknown> = {};
        for (const p of o.properties ?? []) props[p.name] = p.value;
        zones.push({
          id: o.name,
          type: o.type,
          box: { x: o.x, y: o.y, w: o.width, h: o.height },
          target: prop<string>(o.properties, 'target'),
          script: prop<string>(o.properties, 'script'),
          facing: prop<Direction>(o.properties, 'facing'),
          spawn: prop<string>(o.properties, 'spawn'),
          condition: prop<string>(o.properties, 'condition'),
          props,
        });
      }
    }
  }

  return {
    id,
    name: prop<string>(json.properties, 'name') ?? id,
    width: json.width,
    height: json.height,
    tileSize: json.tilewidth,
    music: prop<string>(json.properties, 'music'),
    indoor: Boolean(prop<boolean>(json.properties, 'indoor')),
    tileset,
    layers,
    objects,
    zones,
    furniture,
    lights,
  };
}

export async function loadTiledMap(baseUrl: string, path: string): Promise<TileMapData> {
  const mapUrl = new URL(baseUrl + path, location.href);
  const mapJson = await (await fetch(mapUrl)).json();
  const tsRef = mapJson.tilesets?.[0];
  if (!tsRef) throw new Error(`Карта ${path}: нет тайлсета`);
  const tilesetJson = tsRef.source ? await (await fetch(new URL(tsRef.source, mapUrl))).json() : tsRef;
  return parseTiledMap(mapJson, tilesetJson);
}

/** Перенести непроходимые тайлы всех слоёв в систему коллизий. */
export function applyTileCollisions(map: TileMapData, collisions: CollisionSystem): number {
  let count = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const i = y * map.width + x;
      const solid = map.layers.some((l) => {
        const t = l.data[i];
        return t >= 0 && (l.collision || map.tileset.tiles.get(t)?.collides);
      });
      if (solid) {
        collisions.setSolidTile(x, y, true);
        count++;
      }
    }
  }
  return count;
}

export function findZone(map: TileMapData, id: string): MapZone | undefined {
  return map.zones.find((z) => z.id === id);
}

/** Поверхность под точкой: верхний непрозрачный слой со свойством surface. */
export function surfaceAt(map: TileMapData, x: number, y: number): string | undefined {
  const tx = Math.floor(x / map.tileSize);
  const ty = Math.floor(y / map.tileSize);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return undefined;
  const i = ty * map.width + tx;
  for (let l = map.layers.length - 1; l >= 0; l--) {
    const layer = map.layers[l];
    if (layer.pass === 'hidden') continue;
    const t = layer.data[i];
    if (t < 0) continue;
    const s = map.tileset.tiles.get(t)?.surface;
    if (s && s !== 'none') return s;
  }
  return undefined;
}
