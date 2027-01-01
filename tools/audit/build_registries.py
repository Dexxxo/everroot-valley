"""Полная ревизия 0.7.29: машиночитаемые реестры графики, карт и жителей.

python3 tools/audit/build_registries.py docs/art/audit/0.7.29

Всё считается из репозитория: assets.json, PNG на диске, ссылки в данных, коде и картах.
Статусы графики:
  in_game      — файл есть, зарегистрирован и на него есть ссылка (прямая или по шаблону кода);
  registered_unused — файл есть и зарегистрирован, но ни данные, ни код, ни карты его не зовут;
  placeholder  — зарегистрирован, файла нет, игра рисует заглушку;
  missing      — зарегистрирован, файла нет и заглушки нет;
  unregistered — PNG лежит в public/assets, но в assets.json его нет.
"""
import csv
import hashlib
import json
import os
import re
import sys
from collections import defaultdict

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, sys.argv[1] if len(sys.argv) > 1 else 'docs/art/audit/0.7.29')
os.makedirs(OUT, exist_ok=True)
PUB = os.path.join(ROOT, 'public')


def load(p):
    return json.load(open(os.path.join(ROOT, p), encoding='utf-8'))


assets = load('public/data/assets.json')['assets']
A = {a['id']: a for a in assets}

# --- все тексты, где могут быть ссылки на id
corpus = {}
for base in ('public/data', 'src'):
    for dp, _, fs in os.walk(os.path.join(ROOT, base)):
        for f in fs:
            if f.endswith(('.json', '.ts', '.tmj', '.tsj')) and f != 'assets.json' and not f.endswith('.test.ts'):
                corpus[os.path.relpath(os.path.join(dp, f), ROOT)] = open(os.path.join(dp, f), encoding='utf-8').read()

sprites_of_entities = {e['sprite'] for e in load('public/data/entities.json')['entities'] if e.get('sprite')}
DYNAMIC = [
    (re.compile(r'\.(shadow|unlit|glow|dry)$'), 'шаблон кода: <sprite>.shadow/.unlit/.glow/.dry'),
    (re.compile(r'^npc\.[a-z_]+\.portrait\.'), 'портреты: cast.json / PortraitRig'),
    (re.compile(r'^tiles\.'), 'тайлсеты карт'),
    (re.compile(r'^crop\.'), 'культуры: farming.json по шаблону'),
    (re.compile(r'^item\.'), 'предметы: items.json по шаблону'),
    (re.compile(r'\.winter$|\.spring$|\.autumn$'), 'сезонный вариант атласа'),
    (re.compile(r'^hero\.(male|female)\.(portrait\.hud|farm_actions)$'), 'WorldScene: `${hero}.portrait.hud` / `${hero}.farm_actions`'),
    (re.compile(r'^ui\.kit\.'), 'набор Q37: uiArt.ts берёт все ui.kit.* в CSS'),
]


def refs_for(aid):
    hits = [p for p, t in corpus.items() if aid in t]
    if aid in sprites_of_entities and not hits:
        hits = ['public/data/entities.json']
    return hits


def png_info(path):
    try:
        im = Image.open(path)
    except Exception as e:  # noqa
        return {'error': str(e)}
    info = {'w': im.width, 'h': im.height, 'mode': im.mode}
    if im.mode in ('RGBA', 'LA', 'P'):
        a = im.convert('RGBA').getchannel('A')
        hist = a.histogram()
        info['alpha_semi'] = sum(hist[1:255])
        info['alpha_zero'] = hist[0]
    info['sha12'] = hashlib.sha256(open(path, 'rb').read()).hexdigest()[:12]
    return info


rows = []
by_hash = defaultdict(list)
registered_paths = set()
for a in assets:
    path = a.get('path', '')
    full = os.path.join(PUB, path)
    registered_paths.add(os.path.normpath(path))
    exists = os.path.exists(full) and os.path.isfile(full)
    info = png_info(full) if exists and full.endswith('.png') else {}
    refs = refs_for(a['id'])
    dyn = next((why for rx, why in DYNAMIC if rx.search(a['id'])), '')
    if not exists:
        status = 'placeholder' if a.get('placeholder') else 'missing'
    elif refs or dyn:
        status = 'in_game'
    else:
        status = 'registered_unused'
    problems = []
    if exists and info.get('w'):
        if a.get('width') and a.get('height') and (info['w'], info['h']) != (a['width'], a['height']):
            problems.append(f"размер файла {info['w']}×{info['h']} ≠ заявленному {a['width']}×{a['height']}")
        fw, fh = a.get('frameWidth'), a.get('frameHeight')
        if fw and info['w'] % fw:
            problems.append(f'ширина {info["w"]} не делится на кадр {fw}')
        if fh and info['h'] % fh:
            problems.append(f'высота {info["h"]} не делится на кадр {fh}')
        if info.get('alpha_semi', 0) and a.get('filter') == 'nearest' and a.get('category') not in ('portrait', 'menu', 'cutscene', 'lighting', 'fx', 'weather'):
            problems.append(f'полупрозрачных пикселей: {info["alpha_semi"]}')
        by_hash[info['sha12']].append(a['id'])
    rows.append({
        'assetId': a['id'], 'category': a.get('category', ''), 'path': path, 'status': status,
        'file_w': info.get('w', ''), 'file_h': info.get('h', ''), 'declared_w': a.get('width', ''), 'declared_h': a.get('height', ''),
        'frames': a.get('frames', 1), 'frameW': a.get('frameWidth', ''), 'frameH': a.get('frameHeight', ''),
        'directions': a.get('directions', ''), 'seasonal': bool(a.get('seasonal')), 'anchor': a.get('anchor', ''),
        'transparent': a.get('transparent', ''), 'filter': a.get('filter', ''), 'placeholder': bool(a.get('placeholder')),
        'stage': a.get('stage', ''), 'used_in': ';'.join(sorted(refs))[:400] or dyn, 'sha12': info.get('sha12', ''),
        'problems': '; '.join(problems), 'purpose': (a.get('purpose') or '')[:200],
    })

dups = {h: ids for h, ids in by_hash.items() if len(ids) > 1}
for r in rows:
    if r['sha12'] in dups:
        others = [i for i in dups[r['sha12']] if i != r['assetId']]
        r['problems'] = '; '.join(x for x in (r['problems'], 'тот же файл, что ' + ', '.join(others)) if x)

unreg = []
for dp, _, fs in os.walk(os.path.join(PUB, 'assets')):
    for f in fs:
        if not f.endswith('.png'):
            continue
        rel = os.path.normpath(os.path.relpath(os.path.join(dp, f), PUB))
        if rel in registered_paths:
            continue
        info = png_info(os.path.join(dp, f))
        used = [p for p, t in corpus.items() if f in t or rel.replace(os.sep, '/') in t]
        unreg.append({'path': rel, 'w': info.get('w'), 'h': info.get('h'), 'sha12': info.get('sha12'),
                      'used_by_path': ';'.join(used)[:300], 'same_as': ', '.join(by_hash.get(info.get('sha12'), []))})


def write(name, data, fields=None):
    json.dump(data, open(os.path.join(OUT, name + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    if data and isinstance(data, list):
        fields = fields or list(data[0].keys())
        with open(os.path.join(OUT, name + '.csv'), 'w', newline='', encoding='utf-8') as fh:
            w = csv.DictWriter(fh, fieldnames=fields, extrasaction='ignore')
            w.writeheader()
            for d in data:
                w.writerow({k: (json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v) for k, v in d.items()})


write('assets', rows)
write('assets_unregistered', unreg)

# --- карты
content = load('public/data/content.json')
maps = []
for mid, rel in content['maps'].items():
    m = load('public/data/' + rel)
    props = {p['name']: p['value'] for p in m.get('properties', [])}
    exits, spawns, doors, zones, ents = [], [], [], [], defaultdict(int)
    for l in m['layers']:
        if l['type'] != 'objectgroup':
            continue
        for o in l['objects']:
            op = {p['name']: p['value'] for p in o.get('properties', [])}
            t = o.get('type') or o.get('class') or ''
            if t == 'exit' or 'target' in op:
                exits.append({'name': o.get('name'), 'target': op.get('target'), 'spawn': op.get('spawn'), 'requires': op.get('requires') or op.get('flag') or op.get('condition')})
            elif t == 'spawn':
                spawns.append(o.get('name'))
            elif t in ('door', 'interact') or 'door' in (o.get('name') or ''):
                doors.append({'name': o.get('name'), **{k: v for k, v in op.items() if k in ('target', 'map', 'locked', 'requires')}})
            elif t in ('zone', 'lot', 'area', 'region') or l['name'].lower() == 'zones':
                zones.append(o.get('name'))
            if op.get('entity'):
                ents[op['entity']] += 1
    tilesets = [os.path.basename(t.get('source', t.get('name', ''))) for t in m.get('tilesets', [])]
    missing_art = sorted({e for e in ents if e in {x['id'] for x in load('public/data/entities.json')['entities']}
                          and A.get(next((x['sprite'] for x in load('public/data/entities.json')['entities'] if x['id'] == e), ''), {}).get('placeholder')
                          and not os.path.exists(os.path.join(PUB, A.get(next((x['sprite'] for x in load('public/data/entities.json')['entities'] if x['id'] == e), ''), {}).get('path', '')))})
    maps.append({'id': mid, 'name': m.get('name') or props.get('name') or mid, 'file': rel, 'size_tiles': f"{m['width']}×{m['height']}",
                 'size_px': f"{m['width'] * m['tilewidth']}×{m['height'] * m['tileheight']}", 'indoor': bool(props.get('indoor')),
                 'music': props.get('music', ''), 'tilesets': tilesets, 'exits': exits, 'spawns': spawns, 'doors': doors,
                 'zones': len(zones), 'entities_total': sum(ents.values()), 'entity_kinds': len(ents),
                 'entities_without_art': missing_art})
write('maps', maps)

# --- жители
cast = {c['id']: c for c in load('public/data/cast.json')['cast']}
npcs = {n['id']: n for n in load('public/data/npcs.json')['npcs']}
gest = load('public/data/gestures.json')
dlg_emotions = defaultdict(lambda: defaultdict(int))
for dp, _, fs in os.walk(os.path.join(ROOT, 'public/data')):
    for f in fs:
        if not f.endswith('.json'):
            continue
        txt = open(os.path.join(dp, f), encoding='utf-8').read()
        for mt in re.finditer(r'"character":\s*"(npc\.[a-z_]+)"[^{}]*?"emotion":\s*"([a-z_]+)"', txt):
            dlg_emotions[mt.group(1)][mt.group(2)] += 1
        for mt in re.finditer(r'"emotion":\s*"([a-z_]+)"[^{}]*?"character":\s*"(npc\.[a-z_]+)"', txt):
            dlg_emotions[mt.group(2)][mt.group(1)] += 1
residents = []
for nid in sorted(set(cast) | set(npcs)):
    c, n = cast.get(nid, {}), npcs.get(nid, {})
    por = {}
    for outfit, emos in (c.get('portraits') or {}).items():
        for emo, aid in emos.items():
            a = A.get(aid, {})
            por[f'{outfit}.{emo}'] = 'file' if a and os.path.exists(os.path.join(PUB, a.get('path', ''))) else ('placeholder' if a else 'not_registered')
    sp = A.get(n.get('sprite', ''), {})
    sp_ok = bool(sp) and os.path.exists(os.path.join(PUB, sp.get('path', '')))
    called = dict(dlg_emotions.get(nid, {}))
    rig_path = os.path.join(PUB, 'data/portraits', nid.split('.', 1)[-1] + '.json')
    rig = json.load(open(rig_path, encoding='utf-8')) if os.path.exists(rig_path) else None
    if rig:   # модульный портрет (P01): лица из атласа + синонимы эмоций
        faces = set()
        for at in rig.get('atlases', {}).values():
            faces |= set(at.get('frames', {}))
        for emo in faces | set(rig.get('emotionAliases', {})):
            por[f'modular.{emo}'] = 'file'
        no_file = sorted(e for e in called if e not in faces and e not in rig.get('emotionAliases', {}) and e != 'mood')
    else:
        no_file = sorted(e for e in called if e != 'mood' and por.get(f"{c.get('defaultOutfit', 'default')}.{e}") != 'file')
    gs = sorted(k for k in (gest if isinstance(gest, dict) else {}) if k.split('.')[0] == nid.split('.', 1)[-1])
    extra_sheets = sorted(i for i in A if i.startswith(nid + '.') and '.portrait.' not in i and i != n.get('sprite'))
    residents.append({
        'id': nid, 'name': c.get('name') or n.get('name'), 'profession': n.get('profession', ''),
        'sprite': n.get('sprite', ''), 'sprite_file': sp_ok, 'sprite_size': f"{sp.get('width', '')}×{sp.get('height', '')}",
        'sprite_frames': sp.get('frames', ''), 'sprite_layout': sp.get('layout') or sp.get('animations') and list(sp['animations'].keys()) or '',
        'other_sheets': extra_sheets,
        'portraits': por, 'portraits_with_file': sum(1 for v in por.values() if v == 'file'), 'portraits_total': len(por),
        'emotions_called_in_dialogue': called, 'called_without_file': no_file,
        'gestures': gs, 'schedule_nodes': sorted(n.get('nodes', {}).keys()),
        'maps': sorted({v.get('map') for v in n.get('nodes', {}).values() if isinstance(v, dict) and v.get('map')}),
        'in_npcs_json': bool(n), 'in_cast_json': bool(c),
    })
# жители, которые есть в лоре и генплане города, но ещё не в данных игры
plan = open(os.path.join(ROOT, 'tools/maps/build_town_plan.py'), encoding='utf-8').read()
known = {r['id'] for r in residents}
for owner in sorted(set(re.findall(r"'(npc\.[a-z_]+)'", plan)) - known):
    residents.append({'id': owner, 'name': '', 'profession': 'только в генплане/лоре', 'sprite': '', 'sprite_file': False,
                      'portraits': {k: 'file' for k in [i for i in A if i.startswith(owner + '.portrait.')]},
                      'portraits_with_file': sum(1 for i in A if i.startswith(owner + '.portrait.') and os.path.exists(os.path.join(PUB, A[i]['path']))),
                      'portraits_total': sum(1 for i in A if i.startswith(owner + '.portrait.')),
                      'emotions_called_in_dialogue': dict(dlg_emotions.get(owner, {})), 'called_without_file': [],
                      'other_sheets': sorted(i for i in A if i.startswith(owner + '.') and '.portrait.' not in i),
                      'gestures': [], 'schedule_nodes': [], 'maps': [], 'in_npcs_json': False, 'in_cast_json': False, 'planned_only': True})
write('residents', residents)

summary = defaultdict(int)
for r in rows:
    summary[r['status']] += 1
print('assets', dict(summary), 'unregistered', len(unreg), 'dup groups', len(dups), 'maps', len(maps), 'residents', len(residents))
json.dump({'assets_by_status': dict(summary), 'unregistered_png': len(unreg), 'duplicate_groups': dups,
           'assets_with_problems': sum(1 for r in rows if r['problems'])},
          open(os.path.join(OUT, 'summary.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
