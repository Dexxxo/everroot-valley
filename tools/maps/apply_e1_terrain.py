#!/usr/bin/env python3
"""0.7.19: Эвервуд на земле E1 (ГПТ Q44, public/assets/tiles/terrain_e1_summer.png).

Шаг после tools/maps/build_town_plan.py: карта собирается старым тайлсетом фермы, а этот
скрипт переводит землю города на атлас E1.

* Тайлсет города = тайлсет фермы (индексы 0–127, вода, мост, сезоны фермы) + атлас E1
  (индексы 128–239). Картинка складывается для каждого сезона из листа фермы этого сезона
  и летнего E1 (других сезонов E1 у ГПТ пока нет — см. docs/GAME_STATUS.md).
* Трава → 8 вариантов E1 пятнами (светлые и тёмные группы по шуму, не шахматкой);
  тень у леса → тёмная трава E1.
* Дорога и тропинки → песчаная дорожка по маске N1/E2/S4/W8 поверх травы (слой Paths),
  внутренние углы и варианты середины. Площадь → каменная мостовая по той же маске.
  Дорожка «видит» площадь как свою, чтобы входить в неё без травяной кромки.
* Песок у воды → сухой песок E1. Грядки Томаса → рассада E1.
* Цветы и клевер в слое Decorations → накладки E1.

Повторяемо: python3 tools/maps/build_town_plan.py && python3 tools/maps/apply_e1_terrain.py
0.7.30: ферма и южный лес — python3 tools/maps/apply_e1_terrain.py farm | south_forest.
Исходник этих карт (старый тайлсет) — tools/maps/src/<карта>.tmj: правки делать там, затем
пересобирать этим скриптом. Полоса «лесной стены» (forest_dense/edge) → тёмная трава, группы
деревьев и скрытый слой Collision по тем же клеткам, так что край карты остаётся закрытым.
"""
import sys
import json
import math
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
P = lambda *a: os.path.join(ROOT, *a)
MAPID = sys.argv[1] if len(sys.argv) > 1 else 'settlement'
TOWN = MAPID == 'settlement'
MAP = P(f'public/data/maps/{MAPID}.tmj')
SRC_MAP = MAP if TOWN else P(f'tools/maps/src/{MAPID}.tmj')
FARM_TSJ = P('public/data/tilesets/farm_tileset.tsj')
TOWN_TSJ = P('public/data/tilesets/town_tileset.tsj')
E1 = P('public/assets/tiles/terrain_e1_summer.png')
WATER_DECOR = P('public/assets/tiles/water_decor.png')
CONTACT = P('public/assets/tiles/ground_contact.png')  # ГПТ Q50: контакт зданий и предметов с землёй  # ГПТ Q6: камни, камыш, кувшинки, пена
BASE = 128  # первый индекс E1 в тайлсете города
COLS = 16


def e1(row, col):
    return BASE + row * COLS + col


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


# ---------- тайлсет города ----------
farm = json.load(open(FARM_TSJ))
names = {}
props = {}


def tile(i, name, surface, collides=False, color='#799a36'):
    names[i] = name
    props[i] = [
        {'name': 'name', 'type': 'string', 'value': name},
        {'name': 'collides', 'type': 'bool', 'value': collides},
        {'name': 'stubColor', 'type': 'string', 'value': color},
        {'name': 'surface', 'type': 'string', 'value': surface},
    ]


for c in range(8):
    tile(e1(0, c), f'e1_grass_{c}', 'grass')
for c, n in enumerate(['flowers_white', 'flowers_yellow', 'flowers_lilac', 'tuft', 'clover', 'pebble', 'grass_tuft_a', 'grass_tuft_b']):
    tile(e1(1, c), f'e1_{n}', 'grass')
for c in range(8):
    tile(e1(1, 8 + c), f'e1_pathleaf_{c}', 'dirt', color='#d6a66c')
for m in range(16):
    tile(e1(2, m), f'e1_path_{m}', 'dirt', color='#d6a66c')
    tile(e1(4, m), f'e1_plaza_{m}', 'stone', color='#a79a8a')
for c, n in enumerate(['nw', 'ne', 'sw', 'se']):
    tile(e1(3, c), f'e1_path_inner_{n}', 'dirt', color='#d6a66c')
    tile(e1(5, c), f'e1_plaza_inner_{n}', 'stone', color='#a79a8a')
for c in range(4):
    tile(e1(3, 4 + c), f'e1_path_mid_{c}', 'dirt', color='#d6a66c')
    tile(e1(5, 4 + c), f'e1_plaza_mid_{c}', 'stone', color='#a79a8a')
for c in range(8):
    tile(e1(6, c), f'e1_sand_{c}', 'sand', color='#d9b67c')
tile(e1(6, 8), 'e1_seedlings_a', 'dirt', color='#6b4a2e')
tile(e1(6, 9), 'e1_seedlings_b', 'dirt', color='#6b4a2e')

e1img = Image.open(E1).convert('RGBA')
assert e1img.size == (256, 112), e1img.size
wdec = Image.open(WATER_DECOR).convert('RGBA')
assert wdec.size == (128, 32), wdec.size
WD = 240  # первый индекс декора воды (ряды 15–16 тайлсета, по 8 в ряду из 16)
contact_img = Image.open(CONTACT).convert('RGBA')
assert contact_img.size == (256, 64), contact_img.size
GC = 272  # первый индекс накладок контакта (ряды 17–20)
SEEDBEDS = P('public/assets/tiles/thomas_seedbeds.png')  # ГПТ Q44: грядки Томаса L/M/R × 4 сезона
seedbeds_img = Image.open(SEEDBEDS).convert('RGBA')
assert seedbeds_img.size == (48, 64), seedbeds_img.size
PE = 352  # ряды 22–23: окончания троп Q61; столбцы 0–3 как у ГПТ, 4–7 — зеркальные (сверху / справа)
SB = 336  # ряд 21: грядка Томаса — левый край, середина, правый край (в сезонном листе — свой сезон)
WATER_DECOR_WINTER = P('public/assets/tiles/water_decor_winter.png')  # ГПТ Q6 winter: камни в снегу, сухой камыш


def gc(row, col):
    return GC + row * COLS + col


for c in range(4):
    tile(gc(0, c), f'gc_tuft_{c}', 'grass')
    tile(gc(0, 4 + c), f'gc_moss_{c}', 'grass')
    tile(gc(1, c), f'gc_threshold_{c}', 'dirt', color='#dcb182')
    tile(gc(1, 4 + c), f'gc_steps_{c}', 'stone', color='#a79a8a')
    tile(gc(2, c), f'gc_pebbles_{c}', 'grass')
    tile(gc(2, 4 + c), f'gc_litter_{c}', 'grass')
    tile(gc(3, c), f'gc_trodden_{c}', 'grass')


for c, n in enumerate(['left', 'mid', 'right']):
    tile(SB + c, f'thomas_bed_{n}', 'dirt', color='#5b4a33')
for r in range(2):
    for c in range(8):
        tile(PE + r * 16 + c, f'path_end_{r}_{c}', 'dirt', color='#d6a66c')


def path_ends_sheet(season):
    """Q61 + зеркала: ряд 0 — вертикальный (0–3 подход снизу, 4–7 подход сверху),
    ряд 1 — горизонтальный (0–3 подход слева, 4–7 подход справа). Блок 2×2 зеркалится целиком."""
    src = Image.open(P(f'public/assets/tiles/path_ends_{season}.png')).convert('RGBA')
    out = Image.new('RGBA', (128, 32), (0, 0, 0, 0))
    out.paste(src, (0, 0))
    v = src.crop((0, 0, 64, 16))   # вертикальный: [ближ.Л, ближ.П, дальн.Л, дальн.П]
    for c in range(4):
        out.paste(v.crop((c * 16, 0, c * 16 + 16, 16)).transpose(Image.FLIP_TOP_BOTTOM), (64 + c * 16, 0))
    h = src.crop((0, 16, 64, 32))  # горизонтальный: [ближ.В, ближ.Н, дальн.В, дальн.Н]
    for c in range(4):
        out.paste(h.crop((c * 16, 0, c * 16 + 16, 16)).transpose(Image.FLIP_LEFT_RIGHT), (64 + c * 16, 16))
    return out


def wd(row, col):
    return WD + row * COLS + col


for c, n in enumerate(['stone_big', 'stone_mid', 'stones_small', 'pebbles_under', 'reeds_small', 'reeds_dense', 'lily_pads', 'bridge_shadow']):
    tile(wd(0, c), f'wd_{n}', 'water' if n in ('pebbles_under', 'lily_pads', 'reeds_small', 'reeds_dense', 'bridge_shadow') else 'sand', color='#377775')


FT0 = {t['type']: t['id'] for t in farm['tiles']}


def seasonal_e1(farm_img, season):
    """Земля E1 для сезона. У ГПТ пока только лето (Q44): весной — лето E1 (на эскизе E1 весна
    отличается в основном цветами), осенью и зимой трава E1 заменяется уже утверждённой сезонной
    травой фермы того же сезона, цветы и зелёные накладки убираются (зимой — всё, кроме камешка),
    песок у воды зимой — заснеженный песок фермы. Дорожки и площадь — E1: на эскизе зимы E1
    протоптанные дорожки тоже бежевые. Когда ГПТ сдаст сезоны E1, эта подмена уйдёт."""
    own = P(f'public/assets/tiles/terrain_e1_{season}.png')
    if os.path.exists(own):
        # 0.7.24: сезоны E1 от ГПТ (Q44 spring/autumn/winter) — та же раскладка, свои клетки.
        img = Image.open(own).convert('RGBA')
        assert img.size == (256, 112), (own, img.size)
        return img
    img = e1img.copy()
    if season not in ('autumn', 'winter'):
        return img
    def farm_tile(name):
        t = FT0[name]
        return farm_img.crop(((t % 16) * 16, (t // 16) * 16, (t % 16) * 16 + 16, (t // 16) * 16 + 16))
    grass = [farm_tile(n) for n in ('grass_a', 'grass_b', 'grass_c', 'grass_a', 'grass_b', 'grass_b', 'grass_shadow', 'grass_shadow')]
    for c, tile in enumerate(grass):
        img.paste(tile, (c * 16, 0))
    clear = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    for c in range(8):
        if season == 'winter' and c == 5:
            continue
        img.paste(clear, (c * 16, 16))
    if season == 'winter':
        for c in range(4):
            img.paste(farm_tile('shore_sand'), (c * 16, 96))
    return img


def combined(farm_png, out_png, season='summer'):
    f = Image.open(farm_png).convert('RGBA')
    assert f.size == (256, 128)
    out = Image.new('RGBA', (256, 384), (0, 0, 0, 0))
    out.paste(f, (0, 0))
    out.paste(seasonal_e1(f, season), (0, 128))
    # 0.7.25: зимой — зимний декор воды ГПТ (кувшинки прозрачны, камыш сухой); не оба сразу.
    out.paste(Image.open(WATER_DECOR_WINTER).convert('RGBA') if season == 'winter' and os.path.exists(WATER_DECOR_WINTER) else wdec, (0, 240))
    si = ['spring', 'summer', 'autumn', 'winter'].index(season)
    out.paste(seedbeds_img.crop((0, si * 16, 48, si * 16 + 16)), (0, 336))
    out.paste(path_ends_sheet(season), (0, 352))
    gcs = contact_img.copy()
    if season == 'winter':
        # README Q50: летние пучки зимой не использовать — зелень контакта под снегом прячем.
        clear = Image.new('RGBA', (128, 16), (0, 0, 0, 0))
        gcs.paste(clear, (0, 0))
        gcs.paste(clear, (0, 48))
        gcs.paste(Image.new('RGBA', (64, 16), (0, 0, 0, 0)), (64, 32))
    out.paste(gcs, (0, 272))
    out.save(out_png)


combined(P('public/assets/tiles/farm_tileset.png'), P('public/assets/tiles/town_tileset.png'))
os.makedirs(P('public/assets/tiles/seasons'), exist_ok=True)
for season in ['spring', 'summer', 'autumn', 'winter']:
    src = P(f'public/assets/tiles/seasons/farm_{season}.png')
    if os.path.exists(src):
        combined(src, P(f'public/assets/tiles/seasons/town_{season}.png'), season)

town = {k: v for k, v in farm.items() if k != 'tiles'}
town.update({
    'name': 'town_tileset', 'image': '../../assets/tiles/town_tileset.png', 'imageheight': 384, 'tilecount': 384,
    'properties': [{'name': 'assetId', 'type': 'string', 'value': 'tiles.town'}],
})
town['tiles'] = list(farm['tiles']) + [{'id': i, 'type': names[i], 'properties': props[i]} for i in sorted(names)]
json.dump(town, open(TOWN_TSJ, 'w'), ensure_ascii=False, indent=1)

# ---------- карта ----------
m = json.load(open(SRC_MAP))
src = m['tilesets'][0]['source']
if 'town_tileset' in src:
    raise SystemExit(f'{MAPID}: исходник уже на земле E1 — сначала пересоберите его')
W, H = m['width'], m['height']
FT = {t['type']: t['id'] for t in farm['tiles']}
layers = {l['name']: l for l in m['layers'] if l['type'] == 'tilelayer'}
ground = [g - 1 for g in layers['Ground']['data']]
deco = [g - 1 for g in layers['Decorations']['data']]
paths = [-1] * (W * H)
if 'Paths' not in layers:   # ферма и лес: слоя дорожек не было — добавляем над землёй
    gi = next(n for n, l in enumerate(m['layers']) if l['name'] == 'Ground')
    pl = {'name': 'Paths', 'type': 'tilelayer', 'x': 0, 'y': 0, 'width': W, 'height': H, 'opacity': 1, 'visible': True, 'data': [0] * (W * H)}
    m['layers'].insert(gi + 1, pl)
    layers['Paths'] = pl
FOREST = {FT['forest_dense'], FT['forest_edge']}
forest_cells = set()

GRASS = {FT['grass_a'], FT['grass_b'], FT['grass_c'], FT['grass_overgrown']}
SHADOW = FT['grass_shadow']
PATH = {FT['dirt_road'], FT['dirt']}
PLAZA = {FT['stone_path_a'], FT['stone_path_b']}
SAND = FT['shore_sand']
TILLED = {FT['tilled_soil'], FT['tilled_watered']}

kind = ['grass'] * (W * H)
for i, t in enumerate(ground):
    if not TOWN and (t in FOREST or deco[i] in FOREST):
        forest_cells.add((i % W, i // W))
        ground[i] = SHADOW
        if deco[i] in FOREST:
            deco[i] = -1
        continue
    if not TOWN and t in (FT['dirt'], FT['path_edge_grass']):
        ground[i] = FT['grass_a']   # на ферме голая земля поля и кромки — трава E1 (вскапывается как раньше)
        continue
    if t in PATH:
        kind[i] = 'path'
    elif t in PLAZA:
        kind[i] = 'path' if not TOWN else 'plaza'   # на ферме каменная лента в 1 клетку → дорожка E1
    elif t not in GRASS and t != SHADOW:
        kind[i] = 'other'


# Лес: края широких дорог из генератора идут «лесенкой» — сглаживаем большинством 3×3
# (одиночные выступы срезаются, выемки заполняются). Узкие тропы фермы этот фильтр не трогает.
if MAPID == 'south_forest':
    for _ in range(2):
        nk = kind[:]
        for y in range(1, H - 1):
            for x in range(1, W - 1):
                i = y * W + x
                if kind[i] not in ('path', 'grass'):
                    continue
                n = sum(1 for dy in (-1, 0, 1) for dx in (-1, 0, 1) if kind[(y + dy) * W + x + dx] == 'path')
                if kind[i] == 'grass' and n >= 6:
                    nk[i] = 'path'
                elif kind[i] == 'path' and n <= 3:
                    nk[i] = 'grass'
        kind = nk


# Тропинка от двери к дороге — на эскизе E1 у каждого дома своя (иначе дом «стоит на траве»).
ENTS = {e['id']: e for e in json.load(open(P('public/data/entities.json')))['entities']}
yard_n = 0
DOORS = []
for l in (m['layers'] if TOWN else []):
    if l['type'] != 'objectgroup' or l['name'].lower() != 'entities':
        continue
    for o in l['objects']:
        ent = next((p['value'] for p in o.get('properties', []) if p['name'] == 'entity'), o.get('type', ''))
        e = ENTS.get(ent, {})
        tr = (e.get('interaction') or {})
        if not ('building' in e.get('tags', []) or (any(w in ent for w in ('house', 'shop_seeds', 'townhall', 'jeweler')) and 'house_green' not in e.get('tags', []))):
            continue
        ox = (tr.get('offset') or [0, 0])[0]
        door_x = o['x'] + ox
        cx0 = int((door_x - 8) // 16)
        y0 = int(o['y'] // 16)
        cols = (cx0, cx0 + 1)
        DOORS.append((cx0, y0))
        run = []
        for yy in range(y0, min(H, y0 + 9)):
            if any(0 <= c < W and kind[yy * W + c] in ('path', 'plaza') for c in cols):
                for (c, r) in run:
                    kind[r * W + c] = 'path'
                # 0.7.25 (ревью ГПТ): у выхода на дорогу тропинка расширяется — вход без «горлышка».
                if run:
                    for c in (cols[0] - 1, cols[1] + 1):
                        if 0 <= c < W and kind[(yy - 1) * W + c] == 'grass':
                            kind[(yy - 1) * W + c] = 'path'
                yard_n += 1
                break
            if any(not (0 <= c < W) or kind[yy * W + c] == 'other' for c in cols):
                break
            run += [(c, yy) for c in cols]


def k(x, y):
    return kind[y * W + x] if 0 <= x < W and 0 <= y < H else 'edge'


# 0.7.26 (ревью ГПТ 0.7.25): вместо одиночных «выпусков» по всей дороге — только осмысленные места.
# 1) Площадки у мостов: дорога у берега шире на клетку с каждой стороны (место стоять и рыбачить).
for bx0, bx1, by0, by1 in (((70, 73, 33, 36), (79, 82, 33, 36)) if TOWN else ()):
    for y in range(by0, by1 + 1):
        for x in range(bx0, bx1 + 1):
            near = abs(x - (73 if bx0 < 74 else 79)) <= (1 if y in (by0, by1) else 3)
            if near and k(x, y) == 'grass':
                kind[y * W + x] = 'path'
# 2) Развилки: внутренний угол между двумя дорогами срезан одной клеткой — стык не «буквой Т из плиток».
cham = []
for y in range(1, H - 1):
    for x in range(1, W - 1):
        if k(x, y) != 'grass':
            continue
        for (ax, ay), (bx, by) in (((0, -1), (1, 0)), ((1, 0), (0, 1)), ((0, 1), (-1, 0)), ((-1, 0), (0, -1))):
            if k(x + ax, y + ay) == 'path' and k(x + bx, y + by) == 'path' and k(x + ax + bx, y + ay + by) == 'path':
                cham.append((x, y))
                break
for x, y in cham:
    kind[y * W + x] = 'path'
# 3) Тупики: последняя пара клеток дороги, которая никуда не ведёт (будущий участок, заросшая тропа),
#    становится протоптанной травой — дорожка сходит на нет, а не обрывается прямоугольником.
#    У дверей, мостов и краёв карты дорога не укорачивается.
fade = []
for y in range(2, H - 2):
    for x in range(2, W - 2):
        if k(x, y) != 'path':
            continue
        for fx, fy, sx, sy in ((0, 1, 1, 0), (0, -1, 1, 0), (1, 0, 0, 1), (-1, 0, 0, 1)):
            mate = (x + sx, y + sy)
            if (k(*mate) == 'path' and k(x + fx, y + fy) == 'grass' and k(mate[0] + fx, mate[1] + fy) == 'grass'
                    and k(x - fx, y - fy) == 'path' and k(mate[0] - fx, mate[1] - fy) == 'path'
                    and k(x - sx, y - sy) == 'grass' and k(mate[0] + sx, mate[1] + sy) == 'grass'
                    and all(abs(x - dx_) > 2 or abs(y - dy_) > 3 for dx_, dy_ in DOORS)):
                # 0.7.28: конец тропы — блок 2×2 ГПТ Q61: последний ряд дорожки (ближний) + клетка травы
                # за ним (дальний), где песок сходит на нет.
                fade.append(((x, y), mate, (fx, fy)))
END_TILES = {}
for (x, y), (mx, my), (fx, fy) in fade:
    far = [(x + fx, y + fy), (mx + fx, my + fy)]
    if fy:   # вертикальная тропа: x — левая клетка (mate справа)
        base, col = PE, (0 if fy < 0 else 4)
    else:    # горизонтальная: x — верхняя клетка (mate снизу)
        base, col = PE + 16, (0 if fx > 0 else 4)
    END_TILES[(x, y)] = base + col + 0
    END_TILES[(mx, my)] = base + col + 1
    END_TILES[far[0]] = base + col + 2
    END_TILES[far[1]] = base + col + 3
FADE_GRASS = set()


def grass_tile(x, y, shadow=False):
    if shadow:
        return e1(0, 6 + int(hsh(x, y, 5) * 2))
    n = noise(x, y, 7, 11)
    if n > 0.68:
        return e1(0, 4 + int(hsh(x, y, 3) * 2))
    if n < 0.26:
        return e1(0, 6 + int(hsh(x, y, 4) * 2))
    return e1(0, int(hsh(x, y, 2) * 4))


def mask(x, y, same):
    return (1 if k(x, y - 1) in same else 0) | (2 if k(x + 1, y) in same else 0) | (4 if k(x, y + 1) in same else 0) | (8 if k(x - 1, y) in same else 0)


def surface_tile(x, y, row, inner_row, same):
    mk = mask(x, y, same)
    if mk != 15:
        return e1(row, mk)
    # Середина: внутренний угол, если по диагонали не своё; иначе — вариант середины.
    for c, (dx, dy) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)]):
        if k(x + dx, y + dy) not in same and k(x + dx, y + dy) != 'edge':
            return e1(inner_row, c)
    h = hsh(x, y, 9)
    return e1(inner_row, 7) if h < 0.7 else e1(inner_row, 4 + int(h * 10) % 3)


# Тень у деревьев и вдоль зданий: тёмная трава E1 — так на E1 читается объём.
SHADE = set()
for l in m['layers']:
    if l['type'] != 'objectgroup' or l['name'].lower() not in ('entities', 'objects', 'vegetation'):
        continue
    for o in l['objects']:
        ent = next((p['value'] for p in o.get('properties', []) if p['name'] == 'entity'), o.get('type', ''))
        cx, cy = int(o['x'] // 16), int((o['y'] - 1) // 16)
        if 'tree' in ent:
            for dx in (-1, 0, 1):
                for dy in (-1, 0):
                    SHADE.add((cx + dx, cy + dy))
        elif any(k in ent for k in ('house_thomas', 'house_village', 'house_olden', 'shop_seeds', 'townhall', 'jeweler', 'forge', 'cafe_sun', 'bar_bell', 'salon')):
            for dx in range(-3, 4):
                SHADE.add((cx + dx, cy + 1))

tilled_n = 0
for y in range(H):
    for x in range(W):
        i = y * W + x
        t = ground[i]
        kd = kind[i]
        if kd == 'path':
            ground[i] = grass_tile(x, y)
            paths[i] = surface_tile(x, y, 2, 3, {'path', 'plaza'})
        elif kd == 'plaza':
            # Кромка мостовой прозрачная: под ней трава, а где к площади подходит дорожка — песок.
            near_path = any(k(x + dx, y + dy) == 'path' for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)))
            ground[i] = e1(3, 7) if near_path else grass_tile(x, y)
            paths[i] = surface_tile(x, y, 4, 5, {'plaza'})
        elif t in GRASS:
            ground[i] = grass_tile(x, y, shadow=(x, y) in SHADE)
        elif t == SHADOW:
            ground[i] = grass_tile(x, y, shadow=True)
        elif t == SAND:
            ground[i] = e1(6, int(hsh(x, y, 6) * 4))
        elif t in TILLED and TOWN:
            # 0.7.25: грядки Томаса — непрерывная полоса ГПТ Q44: L + середины + R, без рамок в ряду.
            left = layers['Ground']['data'][i - 1] - 1 in TILLED if x > 0 else False
            right = layers['Ground']['data'][i + 1] - 1 in TILLED if x < W - 1 else False
            ground[i] = grass_tile(x, y)
            paths[i] = SB + (1 if left and right else 0 if not left else 2)
            tilled_n += 1
for (x, y), t in END_TILES.items():
    paths[y * W + x] = t
    kind[y * W + x] = 'path'   # дальняя клетка окончания не получает цветов и пучков травы
print(f'{MAPID}: окончаний троп Q61: {len(END_TILES) // 4}')

DECO = {
    FT.get('flowers_white'): e1(1, 0),
    FT.get('flowers_yellow'): e1(1, 1),
    FT.get('flowers_blue'): e1(1, 2),
    FT.get('flowers_pink'): e1(1, 2),
    FT.get('clover'): e1(1, 4),
    FT.get('tall_grass'): e1(1, 6),
    FT.get('pebbles'): e1(1, 5),
}
# Старые кувшинки и камыш фермы нарисованы на непрозрачной воде прошлой палитры — меняем на декор Q6.
# Декор воды — свой слой над водой и под героем (pass aboveRoom), иначе вода его закрывает.
LILY, REEDS = FT.get('lily_pads'), FT.get('reeds')
wdeco = [-1] * (W * H)
WATER = {FT['water_deep'], FT['water_shallow']}
for i, t in enumerate(deco):
    if t == LILY:
        wdeco[i] = wd(0, 6)
        deco[i] = -1
    elif t == REEDS:
        wdeco[i] = wd(0, 4 + int(hsh(i, 2, 8) * 2))
        deco[i] = -1
# Камни на песке у воды — редко, чтобы берег не стал цепочкой одинаковых валунов (README Q6).
for y in range(H):
    for x in range(W):
        i = y * W + x
        if ground[i] < e1(6, 0) or ground[i] > e1(6, 3) or wdeco[i] >= 0:
            continue
        near_water = any(0 <= x + dx < W and 0 <= y + dy < H and layers['Ground']['data'][(y + dy) * W + x + dx] - 1 in WATER for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)))
        h = hsh(x, y, 21)
        if near_water and h < 0.09:
            wdeco[i] = wd(0, 0 if h < 0.02 else 1 if h < 0.05 else 2)
for i, t in enumerate(deco):
    if t in DECO and kind[i] == 'grass':
        deco[i] = DECO[t] if t != FT.get('tall_grass') else e1(1, 6 + int(hsh(i, 1, 7) * 2))
    elif t in DECO and kind[i] != 'grass':
        deco[i] = -1

# Живая трава как на E1: цветы растут куртинами одного цвета, пучки — у дорожек и в тени,
# клевер и камешки — редко. Всё по шуму от координат: каждый раз одинаково.
for y in range(H):
    for x in range(W):
        i = y * W + x
        if kind[i] != 'grass' or deco[i] >= 0 or not (e1(0, 0) <= ground[i] <= e1(0, 7)):
            continue
        if (x, y) in FADE_GRASS:   # заросший конец тропы: пучки высокой травы и клевер
            deco[i] = e1(1, (6, 7, 3, 4)[int(hsh(x, y, 47) * 4)])
            continue
        near_path = any(k(x + dx, y + dy) in ('path', 'plaza') for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)))
        bloom = noise(x, y, 5, 31)
        h = hsh(x, y, 41)
        if bloom > 0.72 and h < 0.45:
            deco[i] = e1(1, int(noise(x, y, 9, 37) * 3) % 3)
        elif near_path and h < 0.16:
            deco[i] = e1(1, 6 + int(hsh(x, y, 43) * 2))
        elif (x, y) in SHADE and h < 0.22:
            deco[i] = e1(1, 3 if h < 0.08 else 6 + int(hsh(x, y, 44) * 2))
        elif h < 0.035:
            deco[i] = e1(1, 4)
        elif h < 0.05:
            deco[i] = e1(1, 6 + int(hsh(x, y, 45) * 2))
        elif h < 0.056:
            deco[i] = e1(1, 5)

# Осенние листья на дорожках и площади (ряд 1, клетки 8–15: в другие сезоны прозрачны).
for y in range(H):
    for x in range(W):
        i = y * W + x
        if kind[i] in ('path', 'plaza') and deco[i] < 0 and hsh(x, y, 51) < 0.11:
            deco[i] = e1(1, 8 + int(hsh(x, y, 52) * 8))

layers['Ground']['data'] = [t + 1 if t >= 0 else 0 for t in ground]
layers['Paths']['data'] = [t + 1 if t >= 0 else 0 for t in paths]
layers['Decorations']['data'] = [t + 1 if t >= 0 else 0 for t in deco]
# Контакт с землёй (Q50): пучки и мох у фундамента, камешки на углах, вытоптанная трава под
# скамейками, щепки у кузни. Только там, где есть предмет — не вразброс по газону.
contact = [-1] * (W * H)
def put_contact(cx, cy, t):
    if 0 <= cx < W and 0 <= cy < H and kind[cy * W + cx] == 'grass' and contact[cy * W + cx] < 0:
        contact[cy * W + cx] = t
SPR = {a['id']: a for a in json.load(open(P('public/data/assets.json')))['assets']}
for l in m['layers']:
    if l['type'] != 'objectgroup' or l['name'].lower() != 'entities':
        continue
    for o in l['objects']:
        ent = next((p['value'] for p in o.get('properties', []) if p['name'] == 'entity'), o.get('type', ''))
        e = ENTS.get(ent, {})
        a = SPR.get(e.get('sprite', ''), {})
        fw = a.get('frameWidth', 16)
        bx, by = o['x'], o['y']
        if 'building' in e.get('tags', []) or (any(w in ent for w in ('house', 'shop_seeds', 'townhall', 'jeweler')) and 'house_green' not in e.get('tags', [])):
            row = int((by - 6) // 16)
            x0, x1 = int((bx - fw / 2 + 8) // 16), int((bx + fw / 2 - 8) // 16)
            for cx in range(x0, x1 + 1):
                h = hsh(cx, row, 71)
                if h < 0.55:
                    put_contact(cx, row + 1 if kind[row * W + cx] != 'grass' else row, gc(0, int(h * 7) % 4) if h < 0.4 else gc(0, 4 + int(h * 9) % 4))
            put_contact(x0 - 1, row + 1, gc(2, int(hsh(x0, row, 72) * 4)))
            put_contact(x1 + 1, row + 1, gc(2, int(hsh(x1, row, 73) * 4)))
            if 'forge' in ent:
                for dx in (1, 2):
                    put_contact(x1 + dx, row, gc(2, 6 + dx % 2))
        elif 'bench' in ent:
            cy = int((by - 2) // 16)
            for dx in (-1, 0, 1):
                put_contact(int(bx // 16) + dx, cy, gc(3, int(hsh(int(bx), dx, 74) * 4)))
        elif ent in ('entity.tree_oak_broad', 'entity.tree_apple') or 'lantern' in ent or 'well' in ent:
            put_contact(int(bx // 16), int((by - 2) // 16), gc(0, 4 + int(hsh(int(bx), int(by), 75) * 4)))


# 0.7.25: камешки по краям дорог — неровными группами (шум), не цепочкой вдоль всей кромки.
for y in range(H):
    for x in range(W):
        if k(x, y) != 'grass' or not any(k(x + dx, y + dy) == 'path' for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0))):
            continue
        if noise(x, y, 4, 93) > 0.7 and hsh(x, y, 94) < 0.55:
            put_contact(x, y, gc(2, int(hsh(x, y, 95) * 4)))

# Мусор поля (ветки, сорняки, камешки) не лежит на дорожках — иначе тропа читается заваленной.
if not TOWN:
    DEBRIS = {'entity.twig', 'entity.weeds', 'entity.rock_small'}
    for l in m['layers']:
        if l['type'] == 'objectgroup' and l['name'].lower() == 'entities':
            before = len(l['objects'])
            l['objects'] = [o for o in l['objects'] if not (
                next((p_['value'] for p_ in o.get('properties', []) if p_['name'] == 'entity'), o.get('type', '')) in DEBRIS
                and k(int(o['x'] // 16), int((o['y'] - 1) // 16)) == 'path')]
            if before != len(l['objects']):
                print(f'{MAPID}: убрано с дорожек мусора: {before - len(l["objects"])}')

# Лесная стена (ферма, лес): группы деревьев вместо плоской текстуры; Collision держит край закрытым.
extra_layers = []
if forest_cells:
    ents_layer = next(l for l in m['layers'] if l['type'] == 'objectgroup' and l['name'].lower() == 'entities')
    nid = max([o['id'] for l in m['layers'] if l['type'] == 'objectgroup' for o in l['objects']] + [0]) + 1
    kinds = ['tree_pine', 'tree_spruce', 'tree_oak', 'tree_oak_broad', 'tree_spruce', 'tree_birch', 'tree_pine']
    placed = []
    for (cx, cy) in sorted(forest_cells, key=lambda c: (c[1], c[0])):
        px = cx + 0.5 + (hsh(cx, cy, 61) - 0.5) * 0.8
        py = cy + 0.9 + (hsh(cx, cy, 62) - 0.5) * 0.6
        if any((px - qx) ** 2 + (py - qy) ** 2 < 1.45 ** 2 for qx, qy in placed):
            continue
        if hsh(cx, cy, 63) > 0.86:   # редкая прогалина, чтобы ряд не читался решёткой
            continue
        placed.append((px, py))
        kindn = kinds[int(noise(cx, cy, 6, 64) * len(kinds)) % len(kinds)]
        ents_layer['objects'].append({'id': nid, 'name': f'{MAPID}:edge_{cx}_{cy}', 'type': f'entity.{kindn}', 'x': round(px * 16), 'y': round(py * 16),
                                      'width': 0, 'height': 0, 'point': True, 'rotation': 0, 'visible': True,
                                      'properties': [{'name': 'entity', 'type': 'string', 'value': f'entity.{kindn}'}]})
        nid += 1
    coll = [1 if (i % W, i // W) in forest_cells else 0 for i in range(W * H)]
    extra_layers.append({'name': 'Collision', 'type': 'tilelayer', 'x': 0, 'y': 0, 'width': W, 'height': H, 'opacity': 1, 'visible': False, 'data': coll})
    print(f'{MAPID}: лесная стена {len(forest_cells)} клеток → {len(placed)} деревьев + Collision')

cl = {'name': 'Contact', 'type': 'tilelayer', 'x': 0, 'y': 0, 'width': W, 'height': H, 'opacity': 1, 'visible': True,
      'data': [t + 1 if t >= 0 else 0 for t in contact]}
wl = {'name': 'WaterDecor', 'type': 'tilelayer', 'x': 0, 'y': 0, 'width': W, 'height': H, 'opacity': 1, 'visible': True,
      'properties': [{'name': 'pass', 'type': 'string', 'value': 'aboveRoom'}], 'data': [t + 1 if t >= 0 else 0 for t in wdeco]}
idx = next(n for n, l in enumerate(m['layers']) if l['name'] == 'Decorations')
m['layers'] = [l for l in m['layers'] if l['name'] not in ('WaterDecor', 'Contact') and not (extra_layers and l['name'] == 'Collision')]
m['layers'].insert(idx + 1, cl)
m['layers'].insert(idx + 2, wl)
for xl in extra_layers:
    m['layers'].insert(idx + 3, xl)
for n, l in enumerate(m['layers']):
    l['id'] = n + 1
m['nextlayerid'] = len(m['layers']) + 1
m['tilesets'][0]['source'] = '../tilesets/town_tileset.tsj'
m['properties'] = [p for p in m['properties'] if p['name'] != 'terrain'] + [{'name': 'terrain', 'type': 'string', 'value': 'e1 (tools/maps/apply_e1_terrain.py)'}]
json.dump(m, open(MAP, 'w'), ensure_ascii=False)
print(f'{MAPID}: E1', sum(1 for p in paths if p >= 0), 'клеток дорожек и площади;', tilled_n, 'грядок рассады;', yard_n, 'тропинок от дверей')
