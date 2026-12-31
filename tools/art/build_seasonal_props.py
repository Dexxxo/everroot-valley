#!/usr/bin/env python3
"""0.7.24: сезонные листы предметов города из поставок ГПТ — без изменения пикселей.

* Q57: зимние кадры лавки, фонаря, ящиков семян, фонтана, мольберта → лист 4 кадра
  (весна, лето, осень = исходный рисунок; зима = кадр Q57).
* Q55: клумба площади — готовый лист из 4 сезонов.
* Q56: осенний урожай — лист 4 кадра, где виден только осенний (остальные прозрачны):
  тыквы, корзина, сноп, мешок стоят у лавки только осенью, без отдельной логики.
* Q51: зелень у домов — листы уже по 4 сезона, только регистрируются.

Пишет: public/assets/decor/seasonal/*.png, записи в public/data/assets.json (seasonal: true),
сущности в public/data/entities.json. Повторяемо.
"""
import json
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
P = lambda *a: os.path.join(ROOT, *a)
OUT = P('public/assets/decor/seasonal')
os.makedirs(OUT, exist_ok=True)
assets = json.load(open(P('public/data/assets.json')))
A = {a['id']: a for a in assets['assets']}
ents = json.load(open(P('public/data/entities.json')))
E = {e['id']: e for e in ents['entities']}


def asset(id_, path, fw, fh, n, purpose, anchor=(0.5, 1), seasonal=True, category='decor'):
    entry = {
        'id': id_, 'category': category, 'path': path, 'width': fw * n, 'height': fh, 'format': 'png', 'transparent': True,
        'frames': n, 'frameWidth': fw, 'frameHeight': fh, 'anchor': list(anchor), 'filter': 'nearest', 'purpose': purpose,
        'priority': 'P1', 'stage': 24,
    }
    if seasonal:
        entry['seasonal'] = True
    if id_ in A:
        A[id_].update(entry)
    else:
        assets['assets'].append(entry)
        A[id_] = entry


def sheet(frames, out):
    w, h = next(f for f in frames if f is not None).size
    s = Image.new('RGBA', (w * 4, h), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        if f is not None:
            assert f.size == (w, h), (out, f.size, (w, h))
            s.paste(f, (i * w, 0))
    s.save(os.path.join(OUT, out))
    return w, h


def img(rel):
    return Image.open(P('public', rel)).convert('RGBA')


# Q57 — зимние кадры поверх исходных форм.
WINTER = [
    ('decor.garden_bench', 'decor/garden_bench_winter.png', 'entity.garden_bench'),
    ('decor.garden_lantern', 'decor/garden_lantern_winter.png', 'entity.garden_lantern'),
    ('decor.town_seed_crates', 'decor/town_seed_crates_winter.png', 'entity.town_seed_crates'),
    ('decor.garden_fountain', 'decor/garden_fountain_winter.png', 'entity.garden_fountain'),
    ('decor.easel', 'furniture/easel_winter.png', 'entity.easel'),
]
for base_id, winter_rel, ent in WINTER:
    base = img(A[base_id]['path'])
    win = img('assets/' + winter_rel)
    name = base_id.split('.')[-1] + '.png'
    w, h = sheet([base, base, base, win], name)
    sid = base_id + '.seasonal'
    asset(sid, f'assets/decor/seasonal/{name}', w, h, 4, f'{A[base_id]["purpose"]} — 4 сезона: весна/лето/осень = исходный, зима = ГПТ Q57.', tuple(A[base_id]['anchor']))
    if ent in E:
        E[ent]['sprite'] = sid

# Полевые цветы зимой не цветут: зимний кадр пустой.
wf = img(A['decor.farm_wildflowers']['path'])
w, h = sheet([wf, wf, wf, None], 'farm_wildflowers.png')
asset('decor.farm_wildflowers.seasonal', 'assets/decor/seasonal/farm_wildflowers.png', w, h, 4, 'Полевые цветы: весна/лето/осень — исходный рисунок, зимой нет.', tuple(A['decor.farm_wildflowers']['anchor']))
E['entity.farm_wildflowers']['sprite'] = 'decor.farm_wildflowers.seasonal'

# Q55 — клумба площади, готовый лист весна–лето–осень–зима.
asset('decor.garden_flowerbed.seasonal', 'assets/decor/garden_flowerbed_seasonal.png', 48, 32, 4, 'Клумба площади, 4 сезона (ГПТ Q55): тюльпаны и нарциссы, летние цветы, астры, под снегом.')
E['entity.garden_flowerbed']['sprite'] = 'decor.garden_flowerbed.seasonal'

# Q56 — осенний урожай: виден только осенью.
HARVEST = [
    ('autumn_pumpkin_a', 'Тыква', 16, 16), ('autumn_pumpkin_b', 'Тыква', 16, 16), ('autumn_pumpkin_c', 'Тыква', 16, 16),
    ('autumn_apple_basket', 'Корзина яблок', 16, 16), ('autumn_sheaf', 'Сноп', 16, 32), ('autumn_sack', 'Мешок урожая', 16, 32),
]
for n, title, w, h in HARVEST:
    f = img(f'assets/decor/{n}.png')
    sheet([None, None, f, None], f'{n}.png')
    sid = f'decor.{n}.seasonal'
    asset(sid, f'assets/decor/seasonal/{n}.png', w, h, 4, f'{title} у лавки (ГПТ Q56): кадр только осенью, остальные сезоны прозрачны.')
    E[f'entity.{n}'] = {'id': f'entity.{n}', 'name': title, 'sprite': sid, 'tags': ['decor', 'flat', 'season.autumn']}

# Q51 — зелень у домов, листы уже 4 сезона.
GREEN = [
    ('house_shrub_small', 'Куст у дома', 32, 48, {'x': -10, 'y': -8, 'w': 20, 'h': 7}, ['bush', 'house_green']),
    ('house_shrub_large', 'Большой куст у дома', 48, 48, {'x': -16, 'y': -9, 'w': 32, 'h': 8}, ['bush', 'house_green']),
    ('house_flower_pot', 'Горшок с цветами', 16, 16, {'x': -5, 'y': -5, 'w': 10, 'h': 4}, ['decor', 'house_green']),
    ('house_ivy', 'Вьюнок на стене', 16, 32, None, ['facade', 'flat', 'house_green']),
    ('house_window_box', 'Ящик с цветами под окном', 32, 16, None, ['facade', 'flat', 'house_green']),
]
for n, title, w, h, col, tags in GREEN:
    sid = f'veg.{n}'
    asset(sid, f'assets/vegetation/{n}.png', w, h, 4, f'{title} (ГПТ Q51), 4 сезона: весна, лето, осень, зима.', category='vegetation')
    e = {'id': f'entity.{n}', 'name': title, 'sprite': sid, 'tags': tags}
    if col:
        e['collider'] = col
    E[f'entity.{n}'] = e

ents['entities'] = list(E.values())
json.dump(assets, open(P('public/data/assets.json'), 'w'), ensure_ascii=False, indent=2)
open(P('public/data/assets.json'), 'a').write('\n')
json.dump(ents, open(P('public/data/entities.json'), 'w'), ensure_ascii=False, indent=2)
open(P('public/data/entities.json'), 'a').write('\n')
print('сезонные листы:', len(os.listdir(OUT)))
