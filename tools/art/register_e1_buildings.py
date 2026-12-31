#!/usr/bin/env python3
"""0.7.24: сущности первых зданий E1 от ГПТ (кузня, кофейня, бар, дом Ольдена, салон, сцена, столик).
Повторяемо; рисунки и записи в assets.json уже лежат в public/."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ep = os.path.join(ROOT, 'public/data/entities.json')
ed = json.load(open(ep)); E = {e['id']: e for e in ed['entities']}
for n, title, w in [('forge', 'Кузня Дамиана', 112), ('cafe_sun', 'Кофейня Сандры «Солнце»', 128), ('bar_bell', 'Бар «Колокольчик»', 128), ('house_olden', 'Дом Ольдена', 96), ('salon', 'Салон Тианы', 112)]:
    E[f'entity.{n}'] = {'id': f'entity.{n}', 'name': title, 'sprite': f'building.{n}.seasonal', 'collider': {'x': -w // 2 + 8, 'y': -38, 'w': w - 16, 'h': 34}, 'tags': ['building']}
E['entity.bell_stage'] = {'id': 'entity.bell_stage', 'name': 'Сцена', 'sprite': 'decor.bell_stage', 'collider': {'x': -22, 'y': -14, 'w': 44, 'h': 12}, 'tags': ['decor']}
E['entity.cafe_table'] = {'id': 'entity.cafe_table', 'name': 'Столик кофейни', 'sprite': 'decor.cafe_table', 'collider': {'x': -12, 'y': -8, 'w': 24, 'h': 6}, 'tags': ['decor']}
ed['entities'] = list(E.values())
open(ep, 'w').write(json.dumps(ed, ensure_ascii=False, indent=2) + '\n')
print('здания E1:', 7)
