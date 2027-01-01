#!/usr/bin/env python3
"""Деревня Эвервуд по генплану (map.settlement, 96×72 клетки) — с 0.7.11 это рабочая карта города.

Источник мест — сюжетные тексты (docs/maps/TOWN_PLAN.md, там же ссылки на документы жителей).
Правила расстановки — docs/maps/TOWN_SAMPLE.md: у каждой вещи есть причина, скамейки смотрят
на вид, деревья — посадки или лес, лесные массивы — границы деревни и будущие участки роста.

Здания, у которых уже есть утверждённый рисунок, стоят спрайтами. Для остальных — участок
(расчищенная земля под размер здания), его имя и хозяин — в LOTS и на схеме.
Постоянные ID объектов и зон сохранены (сохранения, сцены, свет, участки ссылаются на них):
settlement:shop, :house_thomas, :jeweler, :townhall, :house_a, :house_b, :fountain, :easel,
:route_north, :route_south, :route_east_sign; spawn.from_farm, spawn.shop_door, spawn.arden_door, exit.farm.
Повторяемо: python3 tools/maps/build_town_plan.py  (пишет public/data/maps/settlement.tmj и docs/maps/town_plan_lots.json)
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TS = 16
W, H = 96, 72
FT = {t['type']: t['id'] for t in json.load(open(os.path.join(ROOT, 'public/data/tilesets/farm_tileset.tsj')))['tiles']}
GRASS = (FT['grass_a'], FT['grass_b'], FT['grass_c'], FT['grass_overgrown'])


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
deco = [[-1] * W for _ in range(H)]
objects, zones, LOTS = [], [], []
blocked = set()


RENAME = {'ardens': 'jeweler', 'house_12a': 'house_a', 'house_12b': 'house_b', 'notice': 'notice_board',
          'gate_mill': 'route_north', 'barrier_south_bridge': 'route_south'}


def ent(name, entity, x, y, show_if=None, hide_if=None, lift=None):
    """show_if / hide_if (0.7.27): предмет стадии — стоит, только пока флаг мира поставлен / не поставлен."""
    name = RENAME.get(name, name)
    props = [{'name': 'entity', 'type': 'string', 'value': entity}]
    if show_if:
        props.append({'name': 'showIf', 'type': 'string', 'value': show_if})
    if hide_if:
        props.append({'name': 'hideIf', 'type': 'string', 'value': hide_if})
    if lift:
        props.append({'name': 'lift', 'type': 'int', 'value': lift})
    objects.append({'name': f'settlement:{name}', 'type': entity, 'x': round(x * TS), 'y': round(y * TS), 'width': 0, 'height': 0, 'point': True,
                    'properties': props})


def block(x0, y0, x1, y1):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            blocked.add((x, y))


def fill(x0, y0, x1, y1, tile):
    for y in range(max(y0, 0), min(y1, H - 1) + 1):
        for x in range(max(x0, 0), min(x1, W - 1) + 1):
            if ground[y][x] not in (FT['water_deep'], FT['water_shallow'], FT['wooden_bridge']):
                ground[y][x] = tile


def lot(lid, name, owner, x0, y0, x1, y1, why, art, bare=False):
    """Участок под здание без рисунка. В игре — обычная трава (голая земля выглядит недостроем),
    кроме мест, где пустырь есть по сюжету (bare). Границы участка — зона lot.<id> и схема."""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if bare and hsh(x, y, 7) > 0.08:
                # 0.7.28 (ревью ГПТ): край пустыря не по линейке — срезанные углы и две-три выемки по кромке.
                edge = x in (x0, x1) or y in (y0, y1)
                corner = (x in (x0, x1)) + (y in (y0, y1)) == 2
                near_corner = (x in (x0, x0 + 1, x1 - 1, x1)) and (y in (y0, y0 + 1, y1 - 1, y1)) and not corner
                if corner or (near_corner and hsh(x, y, 15) < 0.5) or (edge and noise(x, y, 3, 17) > 0.7):
                    continue
                ground[y][x] = FT['dirt']
    block(x0 - 1, y0 - 1, x1 + 1, y1 + 1)
    LOTS.append({'id': lid, 'name': name, 'owner': owner, 'rect': [x0, y0, x1, y1], 'why': why, 'art': art})
    zones.append({'name': f'lot.{lid}', 'type': 'lot', 'x': x0 * TS, 'y': y0 * TS, 'width': (x1 - x0 + 1) * TS, 'height': (y1 - y0 + 1) * TS,
                  'properties': [{'name': 'building', 'type': 'string', 'value': name}, {'name': 'owner', 'type': 'string', 'value': owner}]})


# --- трава пятнами
for y in range(H):
    for x in range(W):
        n = noise(x, y, 6, 5) * 0.85 + (hsh(x, y, 9) - 0.5) * 0.15
        ground[y][x] = FT['grass_a'] if n < 0.5 else FT['grass_b'] if n < 0.68 else FT['grass_c']

# --- река: с севера по восточной части, поворот на запад южнее площади, уходит на юго-запад.
CHANNEL = [(75, -1, 78, 22), (74, 21, 77, 40), (74, 39, 78, 57), (40, 54, 77, 57), (20, 53, 41, 57), (19, 56, 23, 72)]
river = set()
for x0, y0, x1, y1 in CHANNEL:
    for y in range(max(y0, 0), min(y1, H - 1) + 1):
        for x in range(x0, x1 + 1):
            river.add((x, y))
# расстояние до воды (по клеткам) — обход в ширину от русла
from collections import deque
dist = {}
q = deque()
for c in river:
    dist[c] = 0
    q.append(c)
while q:
    x, y = q.popleft()
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        n = (x + dx, y + dy)
        if 0 <= n[0] < W and 0 <= n[1] < H and n not in dist:
            dist[n] = dist[(x, y)] + 1
            q.append(n)
for c in river:
    del dist[c]
for (x, y) in river:
    inner = all((x + dx, y + dy) in river or not (0 <= x + dx < W and 0 <= y + dy < H) for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    ground[y][x] = FT['water_deep'] if inner else FT['water_shallow']
    blocked.add((x, y))
for (x, y), d in dist.items():
    beach = 34 <= x <= 50 and 50 <= y <= 53  # пляж под набережной
    if (beach and d <= 2) or (d == 1 and noise(x, y, 3, 41) > 0.4):
        ground[y][x] = FT['shore_sand']
        blocked.add((x, y))

# --- дороги
D, S = FT['dirt_road'], FT['stone_path_a']
fill(0, 34, 42, 35, D)            # западная дорога: ферма → развилка → площадь
fill(60, 34, 73, 35, D)           # от площади к главному мосту
fill(79, 34, 95, 35, D)           # восточная дорога: станция → двор Ренара → Валемонт (закрыта обвалом)
fill(14, 20, 15, 33, D)           # северная тропа к мельнице от развилки (дальше заросла)
fill(27, 36, 28, 46, D)           # переулок к домам «12»
fill(20, 47, 37, 48, D)
fill(52, 42, 53, 53, D)           # от площади к южному мосту
fill(30, 51, 51, 52, D)           # набережная
fill(46, 40, 47, 52, D)           # 0.7.25: к салону и набережной — вдоль восточной стены (дверь салона смотрит на юг)
fill(57, 13, 58, 29, D)           # вдоль ратуши к домику Виолы (дом появится позже; тропа идёт мимо её грядок)
fill(25, 21, 26, 33, D)           # к кладбищу
for y in (34, 35):
    for x in range(74, 79):
        ground[y][x] = FT['wooden_bridge']        # главный мост (рабочий)
for y in range(54, 58):
    for x in (52, 53):
        ground[y][x] = FT['wooden_bridge']        # южный мост: опоры подмыло, закрыт

# --- площадь: большая, неровный овал, центр — фонтан
PX, PY = 51.0, 35.0
for y in range(H):
    for x in range(W):
        dx, dy = (x + 0.5 - PX) / 9.4, (y + 0.5 - PY) / 7.2
        if math.sqrt(dx * dx + dy * dy) + 0.1 * (noise(x, y, 3, 51) - 0.5) <= 1:
            ground[y][x] = S if hsh(x, y, 61) > 0.3 else FT['stone_path_b']
            blocked.add((x, y))
ent('fountain', 'entity.garden_fountain', PX, PY + 1.1)
# 0.7.25 (ревью ГПТ): периметр без зеркальной симметрии, центр свободен для праздников и сцен.
# Запад: скамья у небольшого дерева и клумбы. Восток: отдельная пара — скамья и фонарь.
ent('plaza_tree_w', 'entity.tree_deciduous_small_b', 46.0, 30.4)
ent('bench_n_w', 'entity.garden_bench', 47.9, 31.1)
ent('plaza_lantern_ne', 'entity.garden_lantern', 60.9, 32.0)   # пара с «скамейкой Томаса» ниже (59.2, 32.4)
ent('bed_s_w', 'entity.garden_flowerbed', 44.0, 40.6)    # одна клумба на юге — проход к салону и мосту открыт
ent('easel', 'entity.easel', 48.6, 38.0)                 # мольберт Селин: рисует площадь
ent('thomas_bench', 'entity.garden_bench', 59.2, 32.4)   # «скамейка у края площади»: Томас с 18 до 19 смотрит на дорогу к станции
ent('notice', 'entity.town_notice_board', 41.4, 32.6)    # у въезда с запада
for i, (lx, ly) in enumerate(((41.6, 37.4), (60.6, 37.4), (50.0, 43.0))):
    ent(f'plaza_lantern_{i}', 'entity.garden_lantern', lx, ly)

# --- здания с готовым рисунком
ent('townhall', 'entity.townhall', 51.0, 27.4)           # ратуша и архив: колокол, вход с площади
block(46, 18, 56, 27)
ent('townhall_bed_w', 'entity.yard_civic_flowerbed', 44.4, 27.2)  # общественный сад ратуши
ent('townhall_bed_e', 'entity.yard_civic_flowerbed', 59.6, 26.0)
ent('shop', 'entity.shop_seeds', 38.5, 32.6)             # лавка Томаса у въезда на площадь
block(34, 25, 43, 32)
ent('shop_crates', 'entity.town_seed_crates', 32.9, 32.8)   # 0.7.26: отступ от куста лавки
ent('shop_potting', 'entity.yard_thomas_potting_bench', 44.0, 31.6)
ent('house_thomas', 'entity.house_thomas', 29.5, 32.6)   # дом Томаса рядом с лавкой
block(25, 25, 33, 32)
# Пробные грядки Томаса — за его домом (0.7.24: раньше стояли на участке кузни).
for y in (23, 25):
    for x in range(27, 33):
        ground[y][x] = FT['tilled_watered'] if (x + y) % 3 == 0 else FT['tilled_soil']
fill(27, 24, 31, 24, D)            # 0.7.26 (ревью ГПТ): межа между грядками — подход с западной тропы к началу рядов
block(26, 22, 33, 26)
# 0.7.24 Visual Pass R2 (PR #45): первый квартал — дом Томаса, лавка, запад площади. Дом «сидит» на
# своём месте: куст у стены, горшки у двери, вьюнок на углу; у лавки — осенний урожай; через дорогу —
# маленький сквер: дерево с крупной кроной, скамья в тени, куст и цветы, тропинка от улицы.
ent('thomas_shrub', 'entity.house_shrub_large', 25.3, 32.9)
ent('thomas_pot_l', 'entity.house_flower_pot', 28.3, 33.1)
ent('thomas_flowers', 'entity.farm_wildflowers', 32.4, 33.3)   # восточный угол крыльца — куртина, не второй горшок
ent('shop_shrub', 'entity.house_shrub_small', 34.6, 32.2)
ent('shop_pot', 'entity.house_flower_pot', 37.4, 33.0)
ent('harvest_pumpkin_a', 'entity.autumn_pumpkin_a', 36.1, 33.8)
ent('harvest_pumpkin_b', 'entity.autumn_pumpkin_b', 36.8, 34.0)
ent('harvest_basket', 'entity.autumn_apple_basket', 41.4, 33.6)
ent('harvest_sheaf', 'entity.autumn_sheaf', 42.3, 33.4)
ent('harvest_pumpkin_c', 'entity.autumn_pumpkin_c', 41.9, 34.0)
ent('square_oak', 'entity.tree_oak_broad', 36.0, 39.2)
ent('square_bench', 'entity.garden_bench', 33.6, 38.4)
ent('square_bush', 'entity.bush', 39.0, 38.8)
ent('square_flowers_a', 'entity.farm_wildflowers', 31.6, 38.9)
ent('square_flowers_b', 'entity.farm_wildflowers', 38.2, 40.0)
ent('square_lantern', 'entity.garden_lantern', 31.0, 37.2)
fill(33, 36, 34, 37, D)          # тропинка от улицы к скамье
block(29, 36, 41, 41)
ent('civic_blossom', 'entity.tree_blossom', 46.6, 26.6)   # у сада ратуши: цветущая крона над клумбой
ent('civic_shrub', 'entity.house_shrub_small', 42.2, 26.8)
ent('civic_flowers', 'entity.farm_wildflowers', 44.6, 29.2)
ent('thomas_apple', 'entity.tree_apple', 24.0, 27.4)
ent('thomas_mailbox', 'entity.mailbox', 26.6, 33.6)
ent('ardens', 'entity.jeweler_workshop', 59.0, 51.4)     # мастерская Арденов у южного моста, окна на площадь
block(53, 42, 65, 51)
ent('jeweler_sign', 'entity.jeweler_sign', 57.8, 51.6, lift=34)            # Q62: знак с камнем на стене справа от входа (lift)
ent('selin_table', 'entity.yard_selin_artist_table', 63.6, 51.2)   # 0.7.27: на траве у дома, не на тропе
# дома «12»: два пустых дома в переулке, забор у обоих — одна линия
ent('house_12a', 'entity.house_village_a', 23.5, 46.4)
ent('house_12b', 'entity.house_village_b', 32.5, 46.4)
block(18, 39, 37, 46)
for i, fx in enumerate((19.0, 21.0, 25.0, 30.0, 34.0, 36.0)):
    ent(f'fence_12_{i}', 'entity.yard_fence_panel', fx, 49.8)

# --- участки под здания, которых ещё нет на рисунке
lot('forge', 'Кузня Дамиана', 'npc.damian', 16, 26, 22, 32,
    'на развилке, у дороги с фермы; старый механизм у стены — вход в подземелье', 'ГПТ: здание 112×112')
lot('olden_house', 'Дом Ольдена', 'npc.village_head', 4, 37, 10, 43,
    'одна комната, окно на западную дорогу, фонарь у двери: он ходит этой дорогой без фонаря', 'ГПТ: здание 96×96')
lot('viola_house', 'Домик Виолы', 'npc.viola', 48, 10, 55, 16,
    'за ратушей: переписывает книгу общины двенадцать лет', 'ГПТ: здание 128×112')
lot('cafe', 'Кофейня Сандры', 'npc.sandra', 61, 25, 68, 32,
    'у площади, на восточной стороне — утром первая на пути к станции; синяя вывеска', 'ГПТ: здание 128×112 + столики')
lot('salon', 'Салон Тианы', 'npc.tiana', 39, 43, 45, 49,
    'у площади, на тихой южной стороне: Тиана избегает толпы, видит всех в зеркале', 'ГПТ: здание 112×112')
lot('bar', 'Бар «Колокольчик» Лекса (над баром — комната Ирвина)', 'npc.lex', 63, 39, 70, 46,
    'на улице к главному мосту: музыка слышна через реку у Тильды', 'ГПТ: здание 128×112')
lot('station', 'Станция дилижанса', 'world', 80, 27, 86, 32,
    'за главным мостом на восточной дороге: дилижанс в Валемонт три раза в неделю', 'ГПТ: навес и табличка «Жди»')
lot('renar_yard', 'Торговый двор Ренара (стадии: пустырь → стройка → филиал)', 'npc.renar', 87, 22, 95, 32,
    'за станцией: всё, что везут с востока, проходит мимо него', 'стадия 0 — пустырь с флажками и телегой; здания — ГПТ', bare=True)
lot('renar_house', 'Дом Ренара', 'npc.renar', 88, 38, 94, 44,
    'рядом со двором, через дорогу; три собаки', 'ГПТ: здание 112×112')
lot('tilda_house', 'Дом Тильды (огород по линейке, коза)', 'npc.tilda', 80, 38, 85, 43,
    'маленький дом у дороги рядом с двором Ренара; спит под музыку бара', 'ГПТ: здание 96×96 + коза')
lot('cemetery', 'Кладбище', 'world', 20, 11, 31, 19,
    'тихое место у северной опушки, за домом Томаса; камень кузнеца без имени', 'ГПТ: надгробия, ограда, калитка')
# --- свои дома: никто не живёт на работе (решение автора 29.12)
lot('damian_house', 'Дом Дамиана', 'npc.damian', 4, 24, 10, 30,
    'на опушке западного леса, ближе всех к ферме: из окна видно трубу дома героя; кровать всегда идеально заправлена', 'ГПТ: здание 112×112')
# 0.7.27: тропы к домам, которых ещё нет (Дамиан, Лекс, Заречная улица), появятся вместе с домами — см. TOWN_GROWTH.
lot('sandra_house', 'Дом Сандры', 'npc.sandra', 79, 45, 85, 51,
    'Заречная улица, тихо после шумной кофейни; соседка — Тиана, её «бро»', 'ГПТ: здание 112×112')
lot('tiana_house', 'Дом Тианы', 'npc.tiana', 88, 45, 94, 51,
    'Заречная улица, рядом с Сандрой: за неё можно спрятаться', 'ГПТ: здание 112×112')
# 0.7.24: первые здания E1 от ГПТ (летние кандидаты, примерка в игре) — по центру низа участка.
ent('forge', 'entity.forge', 19.5, 33.0)
ent('house_olden', 'entity.house_olden', 7.5, 44.0)
ent('cafe', 'entity.cafe_sun', 65.0, 33.0)
ent('cafe_table_1', 'entity.cafe_table', 69.7, 30.8)
ent('cafe_table_2', 'entity.cafe_table', 69.7, 32.8)
ent('salon', 'entity.salon', 42.5, 50.0)
ent('bar', 'entity.bar_bell', 67.0, 47.0)
ent('bell_stage', 'entity.bell_stage', 72.0, 44.8)
# 0.7.25: дворы по хозяину (ревью ГПТ) — у каждого своя примета, без одинаковых горшков.
fill(7, 45, 12, 46, D)            # Ольден: от двери на восток и к западной дороге — дом не стоит на траве
fill(11, 36, 12, 44, D)
ent('olden_lantern', 'entity.garden_lantern', 10.0, 44.2)        # Ольден: фонарь у двери — он им не пользуется
ent('olden_shrub', 'entity.house_shrub_small', 4.6, 44.0)
ent('forge_block', 'entity.stump', 23.6, 33.2)                    # Дамиан: колода для колки у стены, ящик угля
ent('forge_crate', 'entity.supply_crate', 15.8, 32.9)
ent('cafe_pot', 'entity.house_flower_pot', 61.6, 33.2)            # Сандра: горшок с мятой у входа
ent('salon_shrub', 'entity.house_shrub_small', 38.4, 49.8)         # Тиана: тихий угол — куст, без скамей
ent('salon_flowers', 'entity.farm_wildflowers', 45.2, 49.6)
ent('bar_crates', 'entity.supply_crate', 62.6, 46.8)
ent('bar_barrel', 'entity.barrel', 61.6, 46.4)                    # Q62: бочка у чёрного хода, в стороне от прохода              # Лекс: ящики у чёрного хода
lot('lex_house', 'Дом Лекса', 'npc.lex', 66, 47, 72, 52,
    'у реки, в двух шагах от бара: домой он приходит, только чтобы не было тихо одному', 'ГПТ: здание 112×96')

ent('renar_bunting', 'entity.festival_bunting', 91.0, 33.2, hide_if='renar.yard.3')   # стадия 0: «Скоро здесь — всё!» — верёвка с флажками
ent('renar_cart', 'entity.renar_cart', 88.0, 33.4, hide_if='renar.yard.2')       # Q62: грузовая тележка у ворот
ent('renar_sign', 'entity.renar_sign', 93.5, 33.4, hide_if='renar.yard.3')       # Q62: «Скоро здесь — всё!» (звезда)
ent('renar_planks', 'entity.plank_stack', 89.6, 27.6, show_if='renar.yard.1')     # стадия 1: разметка, доски, козлы
ent('renar_sawhorse', 'entity.sawhorse', 92.4, 27.8, show_if='renar.yard.1')
fill(90, 32, 91, 33, D)                                                        # протоптанный подход от дороги под флажками

# --- места дел жителей (распорядки из docs/game_text/residents/*.md, см. TOWN_PLAN.md §6)
ent('lex_box', 'entity.supply_crate', 42.5, 36.5)          # Лекс в 9:00 объявляет день с ящика; 0.7.27 — у западного фонаря, на кромке площади
for y in (14, 15):                                          # Виола в 6:30 — грядки у своего домика
    for x in range(52, 56):                                 # 0.7.27: у тропы вдоль ратуши, а не посреди луга
        ground[y][x] = FT['tilled_soil']
block(51, 13, 56, 16)
fill(55, 51, 56, 53, D)                                     # от двери Арденов к дороге южного моста
fill(54, 52, 56, 53, D)
fill(57, 52, 67, 53, D)                                     # 0.7.27: бар «Колокольчик» связан с тропой Арденов (тропинка от двери — автоматически)

# --- закрытые пути (уже есть в игре): северная тропа к мельнице, южный мост, восточная дорога
ent('gate_mill', 'entity.route_gate_forest', 14.9, 20.4)
ent('barrier_south_bridge', 'entity.route_barrier_road', 52.9, 53.6)
ent('route_east_sign', 'entity.route_sign_east', 93.0, 33.4)       # «ремонт дороги»: ID из everwood.json
ent('route_east', 'entity.route_barrier_road', 94.4, 36.0)
ent('route_south_sign', 'entity.route_sign_south', 54.6, 52.8)
ent('wayfinder', 'entity.town_wayfinder', 13.0, 37.0)        # указатель на развилке: город / мельница / ферма
ent('sign_farm', 'entity.signpost_farm', 2.4, 33.4)

# --- набережная: скамейки над водой смотрят на реку, между ними аллея для тени
# 0.7.25 (ревью ГПТ): ряд лавок и деревьев перед салоном читался как барьер. Теперь группы с
# неровным шагом, а у двери салона (x 40.5–45) — свободный вход к набережной.
ent('emb_shrub', 'entity.house_shrub_small', 35.6, 51.6)             # 0.7.28: одна небольшая группа у скамьи, берег свободен
ent('emb_flowers', 'entity.farm_wildflowers', 38.9, 51.7)
for i, (bx, by) in enumerate(((32.4, 51.0), (37.2, 51.2))):
    ent(f'river_bench_{i}', 'entity.garden_bench', bx, by)
for i, (tx, ty, kind_) in enumerate(((30.4, 50.4, 'tree_oak'), (34.6, 50.2, 'tree_birch'), (39.0, 50.6, 'tree_deciduous_small_a'), (49.0, 50.5, 'tree_oak'))):
    ent(f'alley_{i}', f'entity.{kind_}', tx, ty)
for i, (lx, ly) in enumerate(((29.6, 50.6), (51.2, 50.6), (73.0, 33.4), (79.6, 33.4))):
    ent(f'lantern_r_{i}', 'entity.garden_lantern', lx, ly)
block(29, 49, 52, 53)

# --- «Сад, который ждал»: общинный сад рядами 3×4 у дома Ольдена, колодец для полива
for r, gy in enumerate((48.6, 52.4, 56.2)):
    for c, gx in enumerate((3.0, 6.4, 9.8, 13.2)):
        ent(f'orchard_{r}_{c}', 'entity.tree_blossom', gx, gy)
        block(int(gx) - 1, int(gy) - 1, int(gx) + 1, int(gy))
ent('orchard_well', 'entity.farm_well', 8.2, 59.8)
block(6, 58, 10, 60)

# --- лесные массивы: границы деревни; каждый — будущая зона роста (лесники, расчистка, новые участки)
def forest(x0, y0, x1, y1, kinds, salt, holes=(), dense=0.5):
    """0.7.25 (ревью ГПТ): лес — группы по 2–5 деревьев и прогалины, а не ряды. Кандидаты на
    мелкой сетке с разбросом; плотность задаёт крупный шум (рощи и поляны) и средний (группы);
    между деревьями не меньше 1.6 клетки. Всё от координат и соли — каждый раз одинаково."""
    placed = []
    step = 1.15
    y = y0
    while y <= y1:
        x = x0
        while x <= x1:
            px = x + (hsh(int(x * 10), int(y * 10), salt) - 0.5) * 1.0
            py = y + (hsh(int(x * 10), int(y * 10), salt + 1) - 0.5) * 1.0
            grove = noise(px, py, 7, salt + 5)
            group = noise(px, py, 2.6, salt + 7)
            p = max(0.0, min(1.0, (grove - (0.5 - dense * 0.45)) * 2.6)) * (0.55 + group * 0.8)
            x += step
            if hsh(int(px * 13), int(py * 13), salt + 9) > p:
                continue
            if any((px - qx) ** 2 + (py - qy) ** 2 < 1.6 ** 2 for qx, qy in placed):
                continue
            tx, ty = int(px), int(py)
            ok = 0 <= tx < W and 0 <= ty < H and not any(a <= px <= b and c <= py <= d for a, c, b, d in holes)
            if ok and all((tx + dx, ty + dy) not in blocked for dx in (-1, 0, 1) for dy in (-1, 0)) and ground[ty][tx] in GRASS:
                placed.append((px, py))
                ent(f'f{salt}_{tx}_{ty}', f'entity.{kinds[int(hsh(tx, ty, salt + 2) * len(kinds))]}', px, py + 1)
                for yy in range(ty - 1, ty + 2):
                    for xx in range(tx - 1, tx + 2):
                        if 0 <= xx < W and 0 <= yy < H and ground[yy][xx] in GRASS:
                            ground[yy][xx] = FT['grass_shadow']
                blocked.add((tx, ty))
        y += step


EXPANSION = [
    ('north_mill', 'Северная чаща и тропа к мельнице', (0, 0, 73, 9), 'тропа «не расчищена»: лесники расчищают — открывается мельница и северные участки'),
    ('west_wood', 'Западный лес у фермы', (0, 10, 12, 22), 'дрова и грибы; после расчистки — дом и питомник Ясны (3–10 × 14–21), над домом Дамиана'),
    ('east_valemont', 'Восточный лес и обвал', (79, 0, 95, 20), 'за двором Ренара: ремонт дороги — Валемонт ближе, новые участки по разметке'),
    ('south_district', 'Заречье', (24, 59, 95, 71), 'за южным мостом («опоры подмыло»): ремонт моста — новый квартал, рыбак у воды'),
    ('south_west', 'Лес за садом', (0, 61, 18, 71), 'тихий лес за общинным садом'),
]
# Породы смешаны неравномерно: хвоя чаще на севере и востоке, у деревни — малые лиственные и берёзы.
forest(0.6, 0.6, 72.5, 8.0, ['tree_oak', 'tree_oak_broad', 'tree_pine', 'tree_spruce', 'tree_spruce', 'tree_birch'], 301, holes=((12.5, 0, 17, 9),), dense=0.75)
forest(0.6, 9.5, 11.5, 31.0, ['tree_oak', 'tree_pine', 'tree_oak_broad', 'tree_birch', 'tree_deciduous_small_a'], 302, holes=((12.5, 0, 17, 40), (2.5, 22.0, 12.0, 34.0)), dense=0.65)
forest(16.5, 9.5, 19.0, 24.0, ['tree_pine', 'tree_spruce', 'tree_birch'], 303, dense=0.6)
forest(79.5, 0.6, 95.5, 19.5, ['tree_spruce', 'tree_pine', 'tree_spruce', 'tree_oak'], 304, dense=0.75)
forest(24.5, 59.5, 95.5, 71.0, ['tree_oak', 'tree_oak_broad', 'tree_spruce', 'tree_pine', 'tree_birch', 'tree_deciduous_small_a', 'tree_deciduous_small_b'], 305, holes=((50, 58, 56, 64),), dense=0.6)
forest(0.6, 61.5, 17.5, 71.0, ['tree_oak', 'tree_blossom', 'tree_oak_broad', 'tree_deciduous_small_b', 'tree_birch'], 306, dense=0.6)
for eid, name, (x0, y0, x1, y1), why in EXPANSION:
    zones.append({'name': f'expansion.{eid}', 'type': 'expansion', 'x': x0 * TS, 'y': y0 * TS, 'width': (x1 - x0 + 1) * TS, 'height': (y1 - y0 + 1) * TS,
                  'properties': [{'name': 'title', 'type': 'string', 'value': name}, {'name': 'stage', 'type': 'string', 'value': 'forest'},
                                 {'name': 'opens', 'type': 'string', 'value': why}]})

# опушки: кусты и ягодник там, где лес встречается с лугом; пни у дороги в лес — тут рубят дрова
for i, (bx, by) in enumerate(((12.6, 12.0), (12.6, 24.0), (34.0, 10.4), (62.0, 10.4), (79.0, 21.8), (60.0, 60.4), (30.0, 60.4), (16.6, 60.6))):
    ent(f'edge_{i}', 'entity.berry_shrub' if i % 2 else 'entity.bush', bx, by)
ent('stump_mill', 'entity.stump', 16.8, 19.0)
ent('stump_east', 'entity.stump', 90.0, 21.6)

# --- луга и вода: цветы и высокая трава пятнами, камыши и кувшинки на мелководье
for y in range(H):
    for x in range(W):
        if (x, y) in blocked or ground[y][x] not in GRASS:
            continue
        m, r = noise(x, y, 4, 101), hsh(x, y, 102)
        if dist.get((x, y), 99) < 5 and r < 0.16:
            deco[y][x] = FT['tall_grass']
        elif m > 0.72 and r < 0.4:
            deco[y][x] = [FT['flowers_yellow'], FT['flowers_white'], FT['flowers_pink'], FT['flowers_blue']][int(noise(x, y, 7, 103) * 4) % 4]
        elif m < 0.2 and r < 0.3:
            deco[y][x] = FT['tall_grass']
        elif r < 0.04:
            deco[y][x] = FT['clover']
for (x, y) in river:
    if ground[y][x] == FT['water_shallow'] and not (33 <= y <= 36) and not (51 <= x <= 54):
        r = hsh(x, y, 111)
        if r < 0.14:
            deco[y][x] = FT['reeds']
        elif r < 0.22:
            deco[y][x] = FT['lily_pads']

fz = lambda v: [{'name': 'facing', 'type': 'string', 'value': v}]
zones += [
    {'name': 'spawn.from_farm', 'type': 'spawn', 'x': 3 * TS, 'y': 34 * TS + 4, 'width': 16, 'height': 16, 'properties': fz('right')},
    {'name': 'spawn.shop_door', 'type': 'spawn', 'x': round(38.5 * TS) + 3, 'y': round(32.6 * TS) + 6, 'width': 16, 'height': 12, 'properties': fz('down')},
    {'name': 'spawn.arden_door', 'type': 'spawn', 'x': round(59.0 * TS) - 43, 'y': round(51.4 * TS) + 6, 'width': 16, 'height': 12, 'properties': fz('down')},
    {'name': 'exit.farm', 'type': 'exit', 'x': 0, 'y': 32 * TS, 'width': 16, 'height': 5 * TS,
     'properties': [{'name': 'target', 'type': 'string', 'value': 'map.farm'}, {'name': 'spawn', 'type': 'string', 'value': 'spawn.from_settlement'}, {'name': 'facing', 'type': 'string', 'value': 'left'}]},
]
oid = 1
for o in objects + zones:
    o['id'] = oid
    oid += 1
    o.setdefault('rotation', 0)
    o.setdefault('visible', True)
tl = lambda name, data: {'name': name, 'type': 'tilelayer', 'x': 0, 'y': 0, 'width': W, 'height': H, 'opacity': 1, 'visible': True,
                         'data': [(t + 1 if t >= 0 else 0) for row in data for t in row]}
grp = lambda name, objs: {'name': name, 'type': 'objectgroup', 'draworder': 'topdown', 'x': 0, 'y': 0, 'opacity': 1, 'visible': True, 'objects': objs}
empty = [[-1] * W for _ in range(H)]
layers = [tl('Ground', ground), tl('Paths', empty), tl('Decorations', deco), tl('Overlays', empty), grp('Entities', objects), grp('Zones', zones), grp('Lighting', [])]
for i, l in enumerate(layers):
    l['id'] = i + 1
m = {'type': 'map', 'version': '1.10', 'tiledversion': '1.10.2', 'orientation': 'orthogonal', 'renderorder': 'right-down',
     'width': W, 'height': H, 'tilewidth': TS, 'tileheight': TS, 'infinite': False, 'nextlayerid': len(layers) + 1, 'nextobjectid': oid,
     'properties': [{'name': 'id', 'type': 'string', 'value': 'map.settlement'}, {'name': 'name', 'type': 'string', 'value': 'Эвервуд'},
                    {'name': 'generatedBy', 'type': 'string', 'value': 'tools/maps/build_town_plan.py'}],
     'tilesets': [{'firstgid': 1, 'source': '../tilesets/farm_tileset.tsj'}], 'layers': layers}
json.dump(m, open(os.path.join(ROOT, 'public/data/maps/settlement.tmj'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump({'lots': LOTS, 'expansion': [{'id': e[0], 'title': e[1], 'rect': e[2], 'opens': e[3]} for e in EXPANSION]},
          open(os.path.join(ROOT, 'docs/maps/town_plan_lots.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('settlement.tmj', W, 'x', H, 'объектов', len(objects), 'участков', len(LOTS))
