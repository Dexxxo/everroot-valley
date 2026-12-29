#!/usr/bin/env python3
"""Образец квартала новой деревни (map.town_sample, 48×36 клеток): площадь с фонтаном, лавка и дом
Томаса с дворами, участок под кофейню Сандры, река с изгибом, песчаным берегом и мостом,
кривые дороги, рощи по краям. Только утверждённая графика из тайлсета и entities.json.

Это одна четверть будущей карты 96×72: после «да» автора квартал переносится в неё целиком.
Повторяемо: python3 tools/maps/build_town_sample.py
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TS = 16
W, H = 48, 36
FT = {t['type']: t['id'] for t in json.load(open(os.path.join(ROOT, 'public/data/tilesets/farm_tileset.tsj')))['tiles']}


def hsh(x, y, salt=0):
    h = (x * 374761393 + y * 668265263 + salt * 2246822519) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h ^= h >> 16
    return h / 4294967296


def noise(x, y, cell, salt):
    gx, gy = math.floor(x / cell), math.floor(y / cell)
    fx, fy = (x - gx * cell) / cell, (y - gy * cell) / cell
    sm = lambda t: t * t * (3 - 2 * t)
    a, b, c, d = hsh(gx, gy, salt), hsh(gx + 1, gy, salt), hsh(gx, gy + 1, salt), hsh(gx + 1, gy + 1, salt)
    top, bot = a + (b - a) * sm(fx), c + (d - c) * sm(fx)
    return top + (bot - top) * sm(fy)


ground = [[FT['grass_a']] * W for _ in range(H)]
paths = [[-1] * W for _ in range(H)]
deco = [[-1] * W for _ in range(H)]
objects = []
blocked = set()  # клетки под постройками и водой: без цветов и деревьев


def ent(name, entity, x, y):
    objects.append({'name': f'town_sample:{name}', 'type': entity, 'x': round(x), 'y': round(y), 'width': 0, 'height': 0, 'point': True,
                    'rotation': 0, 'visible': True, 'properties': [{'name': 'entity', 'type': 'string', 'value': entity}]})


def block(x0, y0, x1, y1):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            blocked.add((x, y))


# --- трава пятнами, у краёв — заросшая, в рощах — тень
for y in range(H):
    for x in range(W):
        n = noise(x, y, 6, 5) * 0.85 + (hsh(x, y, 9) - 0.5) * 0.15
        ground[y][x] = FT['grass_a'] if n < 0.5 else FT['grass_b'] if n < 0.68 else FT['grass_c']
        edge = min(x, y, W - 1 - x)
        if edge < 3 and noise(x, y, 4, 17) > 0.45:
            ground[y][x] = FT['grass_overgrown']

# --- река: прямые участки с поворотами (как в Стардью); тайлы на диагонали дают лесенку.
# Русло 4 клетки: мелководье у берегов, глубина в середине. Повороты скругляет кромка берега.
CHANNEL = [(35, -1, 38, 8), (34, 7, 37, 20), (33, 19, 37, 30), (22, 26, 36, 30), (14, 27, 24, 30), (13, 29, 17, 36)]  # x0, y0, x1, y1 включительно; уступы на 1 клетку и разная ширина
river = set()
for x0, y0, x1, y1 in CHANNEL:
    for y in range(max(y0, 0), min(y1, H - 1) + 1):
        for x in range(x0, x1 + 1):
            river.add((x, y))
water_d = [[99.0] * W for _ in range(H)]
for y in range(H):
    for x in range(W):
        water_d[y][x] = 0 if (x, y) in river else min(abs(x - rx) + abs(y - ry) for rx, ry in river)
for (x, y) in river:
    inner = all((x + dx, y + dy) in river or not (0 <= x + dx < W and 0 <= y + dy < H) for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    ground[y][x] = FT['water_deep'] if inner else FT['water_shallow']
    blocked.add((x, y))
# песок: пляж на внутреннем изгибе шире, у остального берега — полоса 1 клетка с разрывами
for y in range(H):
    for x in range(W):
        if (x, y) in river:
            continue
        d = water_d[y][x]
        beach = (19 <= x <= 32 and 22 <= y <= 25) or (30 <= x <= 32 and 18 <= y <= 25)
        if (beach and d <= 3 - (noise(x, y, 4, 43) > 0.6)) or (d == 1 and noise(x, y, 3, 41) > 0.35):
            ground[y][x] = FT['shore_sand']
            blocked.add((x, y))

# --- дороги: прямые полосы с поворотами под прямым углом
def rect(x0, y0, x1, y1, tile):
    for y in range(max(y0, 0), min(y1, H - 1) + 1):
        for x in range(max(x0, 0), min(x1, W - 1) + 1):
            if (x, y) in river:
                continue
            paths[y][x] = tile


def lay(path_pts, half, tile, salt):
    seg_pts = []
    for (x0, y0), (x1, y1) in zip(path_pts, path_pts[1:]):
        n = int(max(abs(x1 - x0), abs(y1 - y0)) * 4) + 1
        for i in range(n):
            t = i / n
            seg_pts.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))
    seg_pts.append(path_pts[-1])
    for y in range(H):
        for x in range(W):
            d = min((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 for px, py in seg_pts)
            hw = half + 0.35 * (noise(x, y, 5, salt) - 0.5)
            if d <= hw * hw:
                if ground[y][x] in (FT['water_deep'], FT['water_shallow']):
                    continue
                paths[y][x] = tile


D = FT['dirt_road']
rect(0, 15, 12, 16, D)          # с запада к площади
rect(22, 15, 33, 16, D)         # от площади к мосту
rect(34, 15, 37, 16, D)         # (под мостом заменится досками)
rect(38, 15, 47, 16, D)         # за мостом на восток
rect(8, 11, 9, 14, D)           # от двери Томаса
rect(26, 17, 27, 21, D)         # к пляжу
rect(41, 0, 42, 14, D)          # на север за рекой
# мост поперёк русла
for y in (15, 16):
    for x in range(34, 38):
        ground[y][x] = FT['wooden_bridge']

# --- площадь: камень неровным овалом, центр — фонтан
PX, PY = 17.5, 15.0
for y in range(H):
    for x in range(W):
        dx, dy = (x + 0.5 - PX) / 6.2, (y + 0.5 - PY) / 4.6
        r = math.sqrt(dx * dx + dy * dy) + 0.12 * (noise(x, y, 3, 51) - 0.5)
        if r <= 1:
            paths[y][x] = FT['stone_path_a'] if hsh(x, y, 61) > 0.3 else FT['stone_path_b']
lay([(17.5, 9.5), (17.5, 10.8)], 1.1, FT['stone_path_a'], 9)  # крыльцо лавки

# --- постройки (точка = низ по центру спрайта)
ent('shop', 'entity.shop_seeds', 17.5 * TS, 9.6 * TS)
block(13, 3, 21, 9)
ent('house_thomas', 'entity.house_thomas', 7.5 * TS, 10.8 * TS)
block(4, 4, 11, 10)
# двор Томаса: огород, забор, ящик, яблоня
for y in (13, 14):
    for x in range(2, 6):
        ground[y][x] = FT['tilled_soil']
        blocked.add((x, y))
for i, fx in enumerate((2.5, 4.5, 6.4)):
    ent(f'thomas_fence_{i}', 'entity.yard_fence_panel', fx * TS, 15.9 * TS)
ent('thomas_mailbox', 'entity.mailbox', 10.2 * TS, 12.4 * TS)
ent('thomas_apple', 'entity.tree_apple', 2.2 * TS, 9.6 * TS)
ent('thomas_planter', 'entity.farm_planter', 5.6 * TS, 12.4 * TS)
ent('thomas_wheelbarrow', 'entity.farm_wheelbarrow', 1.6 * TS, 13.7 * TS)
block(1, 12, 7, 16)
# двор лавки
ent('shop_crates', 'entity.town_seed_crates', 12.6 * TS, 9.8 * TS)
ent('shop_potting', 'entity.yard_thomas_potting_bench', 22.6 * TS, 9.7 * TS)
ent('shop_bin', 'entity.shipping_bin', 24.6 * TS, 9.8 * TS)
block(11, 8, 25, 10)

# --- площадь
ent('fountain', 'entity.garden_fountain', PX * TS, (PY + 1.1) * TS)
ent('bench_w', 'entity.garden_bench', 13.4 * TS, 19.0 * TS)
ent('bench_e', 'entity.garden_bench', 21.6 * TS, 19.0 * TS)
ent('bed_w', 'entity.garden_flowerbed', 12.6 * TS, 13.4 * TS)
ent('bed_e', 'entity.garden_flowerbed', 22.4 * TS, 13.4 * TS)
ent('notice', 'entity.town_notice_board', 24.0 * TS, 19.6 * TS)
for i, (lx, ly) in enumerate(((12.6, 11.9), (22.4, 18.6), (12.6, 18.6))):
    ent(f'lantern_{i}', 'entity.garden_lantern', lx * TS, ly * TS)
ent('planter_l', 'entity.town_stone_planter', 15.4 * TS, 11.3 * TS)
ent('planter_r', 'entity.town_stone_planter', 19.6 * TS, 11.3 * TS)
ent('signpost', 'entity.signpost_settlement', 10.6 * TS, 14.6 * TS)

# --- участок под кофейню Сандры: расчищенная земля, ящики, ограда с проходом к площади
for y in range(9, 14):
    for x in range(25, 32):
        if hsh(x, y, 71) > 0.12 and (x, y) not in blocked:
            ground[y][x] = FT['dirt']
block(24, 8, 32, 14)
ent('cafe_crate_a', 'entity.supply_crate', 27.0 * TS, 11.6 * TS)
for i, fx in enumerate((25.0, 29.0, 31.0)):
    ent(f'cafe_fence_{i}', 'entity.yard_fence_panel', fx * TS, 14.6 * TS)

# --- у реки
ent('river_bench', 'entity.garden_bench', 23.0 * TS, 23.4 * TS)
ent('river_rock_a', 'entity.rock_small', 20.4 * TS, 31.6 * TS)
ent('river_rock_b', 'entity.rock_small', 39.6 * TS, 19.2 * TS)
ent('river_stump', 'entity.stump', 29.5 * TS, 22.2 * TS)

# --- мелочи у дорог: полевые цветы, кусты, фонарь у моста
for i, (wx, wy) in enumerate(((14.5, 22.5), (19.0, 23.6), (30.5, 9.0), (11.5, 24.0), (21.5, 5.5), (6.0, 18.5), (44.5, 18.6))):
    ent(f'wildflowers_{i}', 'entity.farm_wildflowers', wx * TS, wy * TS)
for i, (bx, by) in enumerate(((12.0, 21.0), (20.5, 21.2), (31.5, 6.5), (39.8, 18.6), (2.5, 18.2))):
    ent(f'bush_{i}', 'entity.bush' if i % 2 == 0 else 'entity.berry_shrub', bx * TS, by * TS)
ent('lantern_bridge', 'entity.garden_lantern', 32.6 * TS, 14.6 * TS)
ent('lantern_bridge_e', 'entity.garden_lantern', 39.4 * TS, 14.6 * TS)
for x0, y0 in ((12, 21), (20, 21), (31, 6), (39, 18), (2, 18), (14, 22), (19, 23), (30, 9), (11, 24), (21, 5), (6, 18), (44, 18)):
    blocked.add((x0, y0))

# --- рощи: группы деревьев по краям и у реки, под ними тень, кусты и папоротник
GROVES = [
    # (центр x, y, радиус, количество, породы)
    (4, 2.5, 4, 7, ['tree_oak', 'tree_pine', 'tree_oak_broad']),
    (28, 2.5, 5, 7, ['tree_pine', 'tree_spruce', 'tree_oak']),
    (44, 6, 4, 7, ['tree_spruce', 'tree_pine']),
    (43, 25, 5, 9, ['tree_oak', 'tree_oak_broad', 'tree_spruce']),
    (3, 28, 4, 6, ['tree_blossom', 'tree_oak']),
    (11, 31, 4, 5, ['tree_blossom', 'tree_apple']),
    (44, 10, 3, 4, ['tree_pine', 'tree_spruce']),
    (24, 33, 4, 5, ['tree_oak', 'tree_blossom']),
    (6, 21, 3, 3, ['tree_oak', 'tree_apple']),
]
taken = []
for gi, (cx, cy, r, n, kinds) in enumerate(GROVES):
    placed = 0
    for k in range(60):
        if placed >= n:
            break
        a = hsh(gi, k, 81) * math.tau
        d = r * math.sqrt(hsh(gi, k, 82))
        x, y = cx + math.cos(a) * d, cy + math.sin(a) * d * 0.8
        tx, ty = int(x), int(y)
        if not (1 <= x < W - 1 and 2 <= y < H):
            continue
        if any((tx + dx, ty + dy) in blocked for dx in (-1, 0, 1) for dy in (-1, 0)) or paths[ty][tx] >= 0:
            continue
        if any((x - ox) ** 2 + (y - oy) ** 2 < 4.2 for ox, oy in taken):
            continue
        taken.append((x, y))
        kind = kinds[int(hsh(gi, k, 83) * len(kinds))]
        ent(f'grove{gi}_{placed}', f'entity.{kind}', x * TS, (y + 1) * TS)
        for yy in range(ty - 1, ty + 2):
            for xx in range(tx - 1, tx + 2):
                if 0 <= xx < W and 0 <= yy < H and ground[yy][xx] in (FT['grass_a'], FT['grass_b'], FT['grass_c']) and hsh(xx, yy, 84) > 0.35:
                    ground[yy][xx] = FT['grass_shadow']
        placed += 1
    # подлесок у рощи
    for k in range(n // 2 + 1):
        a = hsh(gi, k, 91) * math.tau
        x, y = cx + math.cos(a) * (r + 0.8), cy + math.sin(a) * (r * 0.6 + 0.5)
        tx, ty = int(x), int(y)
        if 0 < tx < W - 1 and 1 < ty < H and (tx, ty) not in blocked and paths[ty][tx] < 0 and all((x - ox) ** 2 + (y - oy) ** 2 > 2.5 for ox, oy in taken):
            kind = ['bush', 'berry_shrub', 'understory_fern', 'understory_moss'][int(hsh(gi, k, 92) * 4)]
            ent(f'grove{gi}_u{k}', f'entity.{kind}', x * TS, (y + 1) * TS)
            taken.append((x, y))

# --- луга: высокая трава, цветы и клевер пятнами, не на дорогах и не у дверей
for y in range(H):
    for x in range(W):
        if (x, y) in blocked or paths[y][x] >= 0 or ground[y][x] not in (FT['grass_a'], FT['grass_b'], FT['grass_c'], FT['grass_overgrown']):
            continue
        m = noise(x, y, 4, 101)
        r = hsh(x, y, 102)
        near_water = water_d[y][x] < 5.5
        if near_water and r < 0.18:
            deco[y][x] = FT['tall_grass']
        elif m > 0.7 and r < 0.45:
            deco[y][x] = [FT['flowers_yellow'], FT['flowers_white'], FT['flowers_pink'], FT['flowers_blue']][int(noise(x, y, 7, 103) * 4) % 4]
        elif m < 0.22 and r < 0.35:
            deco[y][x] = FT['tall_grass']
        elif r < 0.05:
            deco[y][x] = FT['clover']
        elif r < 0.07:
            deco[y][x] = FT['pebbles']

# --- вода: камыши у берега, кувшинки на мелководье
for y in range(H):
    for x in range(W):
        if ground[y][x] == FT['water_shallow'] and abs(y - 15.5) > 2:
            r = hsh(x, y, 111)
            if r < 0.16:
                deco[y][x] = FT['reeds']
            elif r < 0.26:
                deco[y][x] = FT['lily_pads']

# --- зоны
zones = [
    {'name': 'spawn.entry', 'type': 'spawn', 'x': 2 * TS, 'y': 15 * TS, 'width': 16, 'height': 16, 'properties': [{'name': 'facing', 'type': 'string', 'value': 'right'}]},
    {'name': 'spawn.shop_door', 'type': 'spawn', 'x': 17 * TS + 3, 'y': 10 * TS + 2, 'width': 16, 'height': 12, 'properties': [{'name': 'facing', 'type': 'string', 'value': 'down'}]},
    {'name': 'exit.west', 'type': 'exit', 'x': 0, 'y': 13 * TS, 'width': 16, 'height': 5 * TS,
     'properties': [{'name': 'target', 'type': 'string', 'value': 'map.settlement'}, {'name': 'spawn', 'type': 'string', 'value': 'spawn.from_farm'}]},
]

# Дороги и камень площади — в слое земли: там работают автотайлы краёв и травяная кромка.
for y in range(H):
    for x in range(W):
        if paths[y][x] >= 0:
            ground[y][x] = paths[y][x]
            paths[y][x] = -1

oid = 1
for o in objects + zones:
    o['id'] = oid
    oid += 1
    o.setdefault('rotation', 0)
    o.setdefault('visible', True)

tl = lambda name, data: {'name': name, 'type': 'tilelayer', 'x': 0, 'y': 0, 'width': W, 'height': H, 'opacity': 1, 'visible': True,
                         'data': [(t + 1 if t >= 0 else 0) for row in data for t in row]}
grp = lambda name, objs: {'name': name, 'type': 'objectgroup', 'draworder': 'topdown', 'x': 0, 'y': 0, 'opacity': 1, 'visible': True, 'objects': objs}
layers = [tl('Ground', ground), tl('Paths', paths), tl('Decorations', deco), tl('Overlays', [[-1] * W for _ in range(H)]),
          grp('Entities', objects), grp('Zones', zones), grp('Lighting', [])]
for i, l in enumerate(layers):
    l['id'] = i + 1
m = {'type': 'map', 'version': '1.10', 'tiledversion': '1.10.2', 'orientation': 'orthogonal', 'renderorder': 'right-down',
     'width': W, 'height': H, 'tilewidth': TS, 'tileheight': TS, 'infinite': False, 'nextlayerid': len(layers) + 1, 'nextobjectid': oid,
     'properties': [{'name': 'id', 'type': 'string', 'value': 'map.town_sample'}, {'name': 'name', 'type': 'string', 'value': 'Эвервуд — образец квартала'},
                    {'name': 'generatedBy', 'type': 'string', 'value': 'tools/maps/build_town_sample.py'}],
     'tilesets': [{'firstgid': 1, 'source': '../tilesets/farm_tileset.tsj'}], 'layers': layers}
out = os.path.join(ROOT, 'public/data/maps/town_sample.tmj')
json.dump(m, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('town_sample.tmj', W, 'x', H, 'объектов', len(objects))
