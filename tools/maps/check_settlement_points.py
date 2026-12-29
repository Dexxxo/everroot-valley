#!/usr/bin/env python3
"""Проверка: все точки жителей, праздников и встреч на map.settlement стоят на проходимом месте
(не в стене здания, не в воде, не в коллайдере вещи). Повторяемо после правки карты."""
import json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = lambda p: json.load(open(os.path.join(ROOT, 'public/data', p), encoding='utf-8'))
m = D('maps/settlement.tmj'); W, H = m['width'], m['height']
ts = {t['id']: {p['name']: p['value'] for p in t.get('properties', [])} for t in D('tilesets/farm_tileset.tsj')['tiles']}
solid = set()
for L in m['layers']:
    if L['type'] == 'tilelayer':
        for i, g in enumerate(L['data']):
            if g and ts.get(g - 1, {}).get('collides'):
                solid.add((i % W, i // W))
E = {e['id']: e for e in D('entities.json')['entities']}
rects = []
for L in m['layers']:
    if L['type'] == 'objectgroup' and L['name'] == 'Entities':
        for o in L['objects']:
            c = E.get(o['type'], {}).get('collider')
            if c:
                rects.append((o['name'], o['x'] + c['x'], o['y'] + c['y'], c['w'], c['h']))
def bad(x, y):
    if (int(x // 16), int(y // 16)) in solid:
        return 'вода/стена'
    for n, rx, ry, rw, rh in rects:
        if rx - 4 <= x <= rx + rw + 4 and ry - 3 <= y <= ry + rh + 3:
            return n
    return None
pts = []
for n in D('npcs.json')['npcs']:
    for k, v in n['nodes'].items():
        if v['map'] == 'map.settlement' and not v.get('hidden'):
            pts.append((f"{n['id']}.{k}", v['x'], v['y']))
for f in D('events.json')['festivals']:
    for npc, v in f.get('npcs', {}).items():
        for k, nd in v.get('nodes', {}).items():
            if nd.get('map') == 'map.settlement':
                pts.append((f"{f['id']}:{npc}.{k}", nd['x'], nd['y']))
for z in [o for L in m['layers'] if L['type'] == 'objectgroup' and L['name'] == 'Zones' for o in L['objects'] if o['type'] == 'spawn']:
    pts.append((z['name'], z['x'] + z['width'] / 2, z['y'] + z['height'] / 2))
errs = [(n, x, y, bad(x, y)) for n, x, y in pts if bad(x, y)]
for f in D('events.json')['festivals']:
    for dec in f.get('decorations', []):
        if 'x' in dec and (int(dec['x'] // 16), int(dec['y'] // 16)) in solid:
            errs.append((f"{f['id']}:декор {dec['entity']}", dec['x'], dec['y'], 'вода/стена'))
for e in errs:
    print('✗', e)
print(f'точек {len(pts)}, ошибок {len(errs)}')
sys.exit(1 if errs else 0)
