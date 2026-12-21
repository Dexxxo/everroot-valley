#!/usr/bin/env node
/**
 * Интерьер старого дома (Tiled .tmj). Как и карта фермы, генерируется один раз,
 * дальше редактируется в Tiled. Слои названы по стандарту ARCHITECTURE.md:
 * Ground, Walls, Windows, Doors, Collision, Furniture, Zones, Lighting.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ts = JSON.parse(readFileSync(resolve(root, 'public/data/tilesets/interior_tileset.tsj'), 'utf8'));
const T = Object.fromEntries(ts.tiles.map((t) => [t.type, t.id]));
const W = 16;
const H = 12;
const TS = 16;
const DOOR = [7, 8];
const blank = () => new Array(W * H).fill(-1);
const ground = blank();
const walls = blank();
const windows = blank();
const doors = blank();
const set = (arr, x, y, t) => (arr[y * W + x] = t);

for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    if (x === 0 || x === W - 1) set(walls, x, y, T.wall_side);
    else if (y === 0) set(walls, x, y, T.wall_top);
    else if (y >= 1 && y <= 3) set(walls, x, y, T.wall_face);
    else if (y === H - 1) {
      if (DOOR.includes(x)) set(doors, x, y, T.door_mat);
      else set(walls, x, y, T.wall_top);
    } else set(ground, x, y, T.floor_base);
    if (y === H - 1 && DOOR.includes(x)) set(ground, x, y, T.threshold);
  }
for (const x of [4, 11]) set(windows, x, 2, T.window);

const gid = (a) => a.map((t) => (t < 0 ? 0 : t + 1));
const layer = (id, name, data) => ({ id, name, type: 'tilelayer', x: 0, y: 0, width: W, height: H, opacity: 1, visible: true, data: gid(data) });
let oid = 1;
const obj = (name, type, x, y, w, h, props = {}) => ({
  id: oid++, name, type, x, y, width: w, height: h, rotation: 0, visible: true,
  properties: Object.entries(props).map(([k, v]) => ({ name: k, type: typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? 'float' : 'string', value: v })),
});

const map = {
  type: 'map', version: '1.10', tiledversion: '1.10.2', orientation: 'orthogonal', renderorder: 'right-down',
  width: W, height: H, tilewidth: TS, tileheight: TS, infinite: false, nextlayerid: 9,
  properties: [
    { name: 'id', type: 'string', value: 'map.farmhouse' },
    { name: 'name', type: 'string', value: 'Старый дом' },
    { name: 'indoor', type: 'bool', value: true },
    { name: 'generatedBy', type: 'string', value: 'tools/generate-interior-map.mjs' },
  ],
  tilesets: [{ firstgid: 1, source: '../tilesets/interior_tileset.tsj' }],
  layers: [
    layer(1, 'Ground', ground),
    layer(2, 'Walls', walls),
    layer(3, 'Windows', windows),
    layer(4, 'Doors', doors),
    {
      id: 5, name: 'Furniture', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true,
      objects: [obj('farmhouse:bed', 'furniture', 2 * TS, 4 * TS, 0, 0, { furniture: 'furniture.bed_simple', orientation: 'down' })],
    },
    {
      id: 6, name: 'Zones', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true,
      objects: [
        obj('spawn.entry', 'spawn', 7 * TS + 8, 9 * TS + 4, 16, 8, { facing: 'up' }),
        obj('exit.farm', 'exit', DOOR[0] * TS, (H - 1) * TS + 6, 2 * TS, 10, { target: 'map.farm', spawn: 'spawn.house_door', facing: 'down' }),
        obj('room.main', 'room', 1 * TS, 4 * TS, 14 * TS, 7 * TS, { floor: 'floor.wood_oak', wallpaper: 'wall.plaster_cream', wallTop: 1, wallBottom: 4 }),
        obj('build.main', 'buildable', 1 * TS, 4 * TS, 14 * TS, 7 * TS, { where: 'indoor', exitCells: `${DOOR[0]},${H - 2};${DOOR[1]},${H - 2}` }),
      ],
    },
    {
      id: 7, name: 'Lighting', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true,
      objects: [
        obj('farmhouse:window_light_l', 'light', 4 * TS + 8, 4 * TS + 4, 0, 0, { asset: 'light.window_glow', radius: 40, when: 'day', color: '#fff2d0' }),
        obj('farmhouse:window_light_r', 'light', 11 * TS + 8, 4 * TS + 4, 0, 0, { asset: 'light.window_glow', radius: 40, when: 'day', color: '#fff2d0' }),
      ],
    },
  ],
  nextobjectid: 0,
};
map.nextobjectid = oid;
writeFileSync(resolve(root, 'public/data/maps/farmhouse.tmj'), JSON.stringify(map));
console.log('farmhouse.tmj', `${W}×${H}`);
