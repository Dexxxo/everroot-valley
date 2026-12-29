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
rect(26, 17, 27, 22, D)         # с главной дороги на набережную
rect(19, 22, 32, 23, D)         # набережная вдоль реки
rect(41, 0, 42, 14, D)          # дорога в лес за рекой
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

# --- Каждая вещь стоит со смыслом (легенда — docs/maps/TOWN_SAMPLE.md):
# скамейки смотрят на то, ради чего на них садятся (спрайт скамейки обращён к зрителю, то есть на юг,
# поэтому скамейка стоит СЕВЕРНЕЕ вида); деревья — посадки (сад рядами, аллея вдоль набережной)
# или лес (сплошная опушка по краю); у каждого двора — вещи хозяина и его работы.

# --- постройки (точка = низ по центру спрайта)
ent('shop', 'entity.shop_seeds', 17.5 * TS, 9.6 * TS)
block(13, 3, 21, 9)
ent('house_thomas', 'entity.house_thomas', 7.5 * TS, 10.8 * TS)
block(4, 4, 11, 10)

# --- двор Томаса: он продаёт семена, у дома — пробные грядки. Грядки рядами через межу,
# ограда отделяет их от дороги, калитка — там, где тропинка. Яблоня у стены дома.
for y in (12, 14):
    for x in range(2, 7):
        ground[y][x] = FT['tilled_watered'] if (x + y) % 3 == 0 else FT['tilled_soil']
        blocked.add((x, y))
block(1, 11, 7, 15)
for i, fx in enumerate((1.6, 3.6, 5.6)):
    ent(f'thomas_fence_{i}', 'entity.yard_fence_panel', fx * TS, 15.9 * TS)
ent('thomas_planter', 'entity.farm_planter', 6.6 * TS, 13.7 * TS)     # рассада на конце грядки
ent('thomas_wheelbarrow', 'entity.farm_wheelbarrow', 1.2 * TS, 13.6 * TS)
ent('thomas_apple', 'entity.tree_apple', 2.6 * TS, 10.4 * TS)
ent('thomas_mailbox', 'entity.mailbox', 10.4 * TS, 11.8 * TS)          # у его тропинки, рядом с дверью

# --- лавка: товар у двери, у стены — стол, где Томас пересаживает рассаду
ent('shop_crates', 'entity.town_seed_crates', 12.8 * TS, 9.8 * TS)
ent('shop_potting', 'entity.yard_thomas_potting_bench', 22.4 * TS, 9.7 * TS)
block(11, 8, 24, 10)

# --- площадь: фонтан в центре; скамейки на северной стороне смотрят на фонтан;
# клумбы — на южной, обрамляют вид; фонари и доска объявлений — у въездов дороги.
ent('fountain', 'entity.garden_fountain', PX * TS, (PY + 1.1) * TS)
ent('bench_nw', 'entity.garden_bench', 14.0 * TS, 12.6 * TS)
ent('bench_ne', 'entity.garden_bench', 21.0 * TS, 12.6 * TS)
ent('bed_sw', 'entity.garden_flowerbed', 14.2 * TS, 19.4 * TS)
ent('bed_se', 'entity.garden_flowerbed', 20.8 * TS, 19.4 * TS)
ent('notice', 'entity.town_notice_board', 11.6 * TS, 14.2 * TS)       # входишь в город — видишь новости
ent('lantern_w', 'entity.garden_lantern', 11.2 * TS, 17.9 * TS)
ent('lantern_e', 'entity.garden_lantern', 23.8 * TS, 17.9 * TS)
ent('signpost', 'entity.signpost_settlement', 25.4 * TS, 14.4 * TS)   # развилка: мост / набережная
ent('planter_l', 'entity.town_stone_planter', 16.0 * TS, 11.2 * TS)   # по бокам крыльца лавки
ent('planter_r', 'entity.town_stone_planter', 19.0 * TS, 11.2 * TS)

# --- набережная: прогулочная тропа вдоль воды. Скамейки — над водой, смотрят на реку;
# между ними аллея — деревья для тени; фонари в начале и в конце.
for i, bx in enumerate((21.0, 25.0, 30.0)):
    ent(f'river_bench_{i}', 'entity.garden_bench', bx * TS, 22.2 * TS)
for i, tx in enumerate((23.0, 28.0)):
    ent(f'alley_tree_{i}', 'entity.tree_oak', tx * TS, 21.4 * TS)
ent('lantern_prom_w', 'entity.garden_lantern', 19.2 * TS, 21.6 * TS)
ent('lantern_prom_e', 'entity.garden_lantern', 32.6 * TS, 21.6 * TS)
ent('lantern_bridge', 'entity.garden_lantern', 33.0 * TS, 14.4 * TS)
ent('lantern_bridge_e', 'entity.garden_lantern', 38.8 * TS, 14.4 * TS)
for i, (rx, ry) in enumerate(((22.6, 25.6), (31.4, 25.4), (33.4, 21.2))):   # камни на песке у воды
    ent(f'beach_rock_{i}', 'entity.rock_small', rx * TS, ry * TS)
for x in range(19, 34):
    for y in (20, 21, 22, 23):
        blocked.add((x, y))

# --- общинный вишнёвый сад: посадка рядами 3×3 с межой посередине
for r, gy in enumerate((20.6, 24.4, 28.2)):
    for c, gx in enumerate((3.0, 6.4, 9.8)):
        ent(f'orchard_{r}_{c}', 'entity.tree_blossom', gx * TS, gy * TS)
        block(int(gx) - 1, int(gy) - 1, int(gx) + 1, int(gy))
ent('orchard_well', 'entity.farm_well', 6.4 * TS, 32.4 * TS)          # колодец — поливать сад
block(5, 31, 8, 32)

# --- лес: сплошная опушка по краям — северный край деревни и чаща за рекой.
# Деревья рядами со сдвигом (как растут на опушке), без одиночек посреди луга.
def forest(x0, y0, x1, y1, kinds, salt, gap=None):
    row = 0
    y = y0
    while y <= y1:
        x = x0 + (1.1 if row % 2 else 0)
        while x <= x1:
            jx = (hsh(int(x * 10), int(y * 10), salt) - 0.5) * 0.8
            jy = (hsh(int(x * 10), int(y * 10), salt + 1) - 0.5) * 0.6
            px, py = x + jx, y + jy
            if gap and gap[0] <= px <= gap[1]:
                x += 2.2
                continue
            tx, ty = int(px), int(py)
            if 0 <= tx < W and 0 <= ty < H and (tx, ty) not in blocked and paths[ty][tx] < 0:
                kind = kinds[int(hsh(tx, ty, salt + 2) * len(kinds))]
                ent(f'forest{salt}_{tx}_{ty}', f'entity.{kind}', px * TS, (py + 1) * TS)
                for yy in range(ty - 1, ty + 2):
                    for xx in range(tx - 1, tx + 2):
                        if 0 <= xx < W and 0 <= yy < H and ground[yy][xx] in (FT['grass_a'], FT['grass_b'], FT['grass_c'], FT['grass_overgrown']):
                            ground[yy][xx] = FT['grass_shadow']
                blocked.add((tx, ty))
            x += 2.2
        y += 1.7
        row += 1


forest(0.6, 0.6, 12.6, 3.4, ['tree_oak', 'tree_oak_broad', 'tree_pine'], 201)
forest(12.6, 0.6, 22.5, 1.0, ['tree_pine', 'tree_oak'], 205)
forest(22.6, 0.6, 32.6, 5.2, ['tree_pine', 'tree_spruce', 'tree_oak'], 202)
forest(39.2, 0.2, 47.5, 12.2, ['tree_spruce', 'tree_pine'], 203, gap=(40.4, 43.4))
forest(39.2, 18.6, 47.5, 34.5, ['tree_oak', 'tree_oak_broad', 'tree_spruce'], 204)
# опушка: кусты и ягодник там, где лес встречается с лугом; пень у дороги в лес — тут рубят дрова
for i, (bx, by) in enumerate(((38.6, 4.6), (38.6, 9.4), (38.4, 22.4), (38.6, 27.6), (22.2, 3.6), (12.2, 2.6))):
    ent(f'edge_bush_{i}', 'entity.berry_shrub' if i % 2 else 'entity.bush', bx * TS, by * TS)
ent('forest_stump', 'entity.stump', 43.8 * TS, 13.6 * TS)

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
