#!/usr/bin/env python3
"""Реестр сюжетной графики: docs/art/SCENE_ART_BACKLOG.json.

Источники (только реальные):
  * сценарии игры (public/data/cutscenes, dialogues): какие эмоции, позы и жесты просят сцены;
  * тексты в docs/game_text и docs/*.md: метки ‹big› ‹still› ‹laugh›… у реплик жителей (сколько раз);
  * public/data/gestures.json: общая библиотека и индивидуальные жесты;
  * cast.json + assets.json + npcs.json: что уже нарисовано (портреты, клипы листов);
  * CURATED ниже — особые портреты из раздела «🎨 ГПТ» документов жителей (со ссылкой на раздел).
Повторяемо: python3 tools/art/build_scene_backlog.py
"""
import glob
import json
import os
import re
from collections import Counter, defaultdict
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = lambda p: json.load(open(os.path.join(ROOT, 'public', 'data', p), encoding='utf-8'))
OUT = os.path.join(ROOT, 'docs', 'art', 'SCENE_ART_BACKLOG.json')

NAMES = {'Ольден': 'npc.village_head', 'Томас': 'npc.thomas', 'Фарис': 'npc.faris', 'Селин': 'npc.selin', 'Ирвин': 'npc.irvin', 'Сандра': 'npc.sandra',
         'Виола': 'npc.viola', 'Лекс': 'npc.lex', 'Тиана': 'npc.tiana', 'Ренар': 'npc.renar', 'Дамиан': 'npc.damian'}
FOLDER = {'npc.village_head': 'village_head'}
DOC = {'npc.village_head': 'OLDEN', 'npc.thomas': 'THOMAS', 'npc.faris': 'FARIS', 'npc.selin': 'SELIN', 'npc.irvin': 'IRVIN', 'npc.sandra': 'SANDRA',
       'npc.viola': 'VIOLA', 'npc.lex': 'LEX', 'npc.tiana': 'TIANA', 'npc.renar': 'RENAR', 'npc.damian': 'DAMIAN'}
BASE_EMO = ['neutral', 'happy', 'sad', 'surprised', 'angry', 'thoughtful', 'embarrassed']
BASE_CLIPS = {'idle', 'walk', 'run', 'interact', 'tool_swing', 'water', 'sit', 'sleep', 'cast_magic', 'receive_effect'}

# Особые портреты: эмоция или поза → описание. Источник — «🎨 ГПТ» в docs/game_text/residents/<DOC>.md.
CURATED = {
    'npc.village_head': [('gaze', 'emotion', 'снял очки, долгий взгляд — важный разговор (LINE_A 🎨 8)'), ('look_west', 'emotion', 'смотрит на западную дорогу — грусть'), ('hm', 'emotion', '«хм», уголок рта — его улыбка')],
    'npc.thomas': [('smile_corner', 'emotion', 'улыбка краешком (редкая)'), ('wipe_hands', 'emotion', 'злость: вытирает руки фартуком'), ('pat_pocket', 'emotion', 'смущение: хлопает по карману'),
                   ('look_road', 'emotion', 'фирменный «смотрит на дорогу»'), ('wet', 'pose', 'мокрый после грозы'), ('her_tea', 'emotion', 'пьёт её чай')],
    'npc.faris': [('jealous', 'emotion', 'ревность: прищур через плечо'), ('hold_hand', 'emotion', 'держит руку рукой — срыв, правда'), ('laugh_knee', 'emotion', 'смех с хлопком по колену')],
    'npc.selin': [('squint', 'emotion', 'прищур художника, голова наклонена'), ('laugh_silent', 'emotion', 'беззвучный смех, рука у рта, пятно краски на щеке'), ('dry_brush', 'emotion', '«сухая кисть» — грусть'), ('tender', 'emotion', 'нежность: рисует, глядя на человека')],
    'npc.irvin': [('truth', 'emotion', '«правда»: без улыбки, трость опущена'), ('brush_seated', 'pose', 'держит кисть, сидя, лампа'), ('warm', 'emotion', 'тёплый (роман)'), ('real_laugh', 'emotion', 'настоящий смех — неуклюжий, громкий')],
    'npc.sandra': [('tease', 'emotion', '«подкол»: полуулыбка, полотенце-указка'), ('verdict', 'emotion', '«приговор»: холодный прямой взгляд'), ('outburst', 'pose', '«срыв»: замах тарелкой'),
                   ('floor', 'pose', '«на полу» после закрытия'), ('sweet', 'emotion', '«милаха»: мягкая улыбка, взгляд вниз'), ('seated', 'pose', '«села» при всех / напротив героя')],
    'npc.viola': [('no_glasses', 'emotion', 'без очков (редкий)'), ('folder', 'pose', 'папка у лица'), ('lies', 'emotion', '«врёт»: папка чуть выше, взгляд в сторону'), ('laugh_loud', 'emotion', 'смеётся вслух — один раз за игру')],
    'npc.lex': [('announce', 'pose', '«объявление»: рот открыт, колокольчик над головой'), ('quiet', 'emotion', '«тихий»: без улыбки, взгляд в пол — пугающий'), ('read_note', 'pose', 'читает записку'), ('father_hat', 'pose', 'в шляпе отца — велика, сползает')],
    'npc.tiana': [('mirror', 'pose', 'вид через зеркало салона'), ('eyes', 'emotion', '«в глаза» (редкий)'), ('panic', 'emotion', 'паника'), ('laugh_sandra', 'emotion', 'смеётся с Сандрой в голос')],
    'npc.damian': [('serious', 'emotion', '«серьёзный» вместо злости — повернулся целиком'), ('fire', 'pose', '«у огня»: свет снизу, не щурится 🔒'), ('after_666', 'pose', 'после 666: свет горна за спиной — только для героя 🔒')],
    'npc.renar': [('ring', 'emotion', 'задумчивый: крутит перстень'), ('warm_dog', 'pose', 'тёплый: без перчаток, Удача на руках')],
}


def scripts():
    idx = D('content.json')
    for f in idx['scripts']:
        for s in D(f)['scripts']:
            yield f, s


def flat(steps):
    for st in steps:
        if st['op'] == 'parallel':
            yield from flat(st['steps'])
        else:
            yield st


def main():
    cast = {c['id']: c for c in D('cast.json')['cast']}
    assets = {a['id']: a for a in D('assets.json')['assets']}
    exists = lambda aid: aid in assets and os.path.exists(os.path.join(ROOT, 'public', assets[aid]['path']))
    npcs = {n['id']: n for n in D('npcs.json')['npcs']}
    gest = D('gestures.json')
    layouts = {l['id']: l for l in D('assets.json')['layouts']}
    rigs = {r['character']: r for r in (D(x) for x in D('content.json').get('stage9', {}).get('portraits', []))}

    def modular_has(ch, pose, emo):
        r = rigs.get(ch)
        if not r:
            return False
        pid = (r.get('poseAliases') or {}).get(pose, pose)
        if pid not in r['poses']:
            return False
        frames = set().union(*(a['frames'] for a in r['atlases'].values()))
        return emo in frames or (r.get('emotionAliases') or {}).get(emo) in frames

    def clips(ch):
        n = npcs.get(ch)
        if not n:
            return set()
        out = set(BASE_CLIPS)
        if n.get('sheets'):
            out.add('work')
        return out

    # --- спрос сцен игры
    want_portrait = defaultdict(lambda: {'count': 0, 'scenes': set()})
    want_gesture = defaultdict(lambda: {'count': 0, 'scenes': set()})
    for f, s in scripts():
        pose = {}
        for st in flat(s['steps']):
            ch = st.get('character')
            if st['op'] == 'pose':
                pose[ch] = st['pose']
            if st['op'] in ('show', 'emotion', 'say') and st.get('emotion') and ch in cast and '{' not in st['emotion'] and st['emotion'] != 'mood':
                k = (ch, pose.get(ch, cast[ch].get('defaultOutfit', 'default')), st['emotion'])
                want_portrait[k]['count'] += 1
                want_portrait[k]['scenes'].add(s['id'])
            if st['op'] == 'act':
                k = (ch, st['gesture'])
                want_gesture[k]['count'] += 1
                want_gesture[k]['scenes'].add(s['id'])

    # --- спрос текстов (метки у реплик)
    tag_use = defaultdict(Counter)
    for f in glob.glob(os.path.join(ROOT, 'docs', 'game_text', '**', '*.md'), recursive=True) + glob.glob(os.path.join(ROOT, 'docs', '*.md')):
        txt = open(f, encoding='utf-8').read()
        for m in re.finditer(r'\*\*([А-ЯЁ][а-яё]+)\*\*\s*(?:\([^)]*\))?\s*‹([^›]+)›', txt):
            ch = NAMES.get(m.group(1))
            if ch:
                for t in re.split(r'[,\s]+', m.group(2)):
                    if t:
                        tag_use[ch][t] += 1

    items = []

    def ref_for(ch):
        n = FOLDER.get(ch, ch.split('.')[1])
        p = f'public/assets/portraits/npc/{n}/{n}_default_neutral.png'
        return p if os.path.exists(os.path.join(ROOT, p)) else f'docs/art/references/approved/{n}.png (передаёт автор)'

    for ch, doc in DOC.items():
        name = next(k for k, v in NAMES.items() if v == ch)
        folder = FOLDER.get(ch, ch.split('.')[1])
        sets = cast.get(ch, {}).get('portraits', {})
        # базовые и особые портреты
        wanted = [(e, 'default', 'emotion', f'базовая эмоция {e}') for e in BASE_EMO]
        wanted += [(k, 'default' if kind == 'emotion' else k, kind, d) for k, kind, d in CURATED.get(ch, [])]
        for key, pose, kind, desc in wanted:
            emo = key if kind == 'emotion' else 'neutral'
            aid = sets.get(pose, {}).get(emo) or f'npc.{folder}.portrait.{pose}.{emo}'
            demand = want_portrait.get((ch, pose, emo), {'count': 0, 'scenes': set()})
            st = 'approved' if exists(aid) or modular_has(ch, pose, emo) else 'missing'
            if modular_has(ch, pose, emo):
                aid = f'{rigs[ch]["id"]}.{pose}.{emo}'
            items.append({
                'id': aid, 'kind': 'portrait' if kind == 'emotion' else 'portrait_pose', 'character': ch, 'name': name,
                'action': desc, 'emotion': emo, 'pose': pose,
                'scenes': sorted(demand['scenes'])[:12], 'scene_uses': demand['count'],
                'reference': ref_for(ch), 'source': f'docs/game_text/residents/{doc}.md (🎨 ГПТ, §2 «Тело»)',
                'format': '1024×1536 PNG, прозрачный фон, низ по центру, масштаб и свет как у принятых портретов (PORTRAIT_CONSISTENCY.md)',
                'check': 'лицо, глаза, причёска, одежда и аксессуары совпадают с основным референсом; 5 пальцев; смена эмоции не сдвигает голову; читается при высоте 300 px',
                'priority': 'P0' if ch == 'npc.sandra' and kind == 'emotion' and key in BASE_EMO else ('P1' if key in BASE_EMO else 'P2'),
                'status': st,
            })
        # жесты: индивидуальные + общие, которые этот житель реально использует в тексте
        g = gest['characters'].get(ch, {})
        have = clips(ch)
        uses = tag_use.get(ch, Counter())
        tag_of = {v: k for k, v in gest['tags'].items()}
        for gid, gd in (g.get('gestures') or {}).items():
            demand = want_gesture.get((ch, gid), {'count': 0, 'scenes': set()})
            sig_use = uses.get('sig', 0) if gid == g['style'].get('sig') else 0
            items.append({
                'id': f'gesture.{gid}', 'kind': 'gesture', 'character': ch, 'name': name, 'action': gd['desc'], 'clip': gd['clip'], 'frames': gd.get('frames'),
                'loop': bool(gd.get('loop')), 'fallback': gd.get('fallback', []),
                'scenes': sorted(demand['scenes'])[:12], 'scene_uses': demand['count'], 'text_uses': sig_use,
                'reference': 'docs/art/references/layout_humanoid_32x48.png; рабочие — layout_work_32x48.png',
                'source': f'docs/game_text/residents/{doc}.md §2; docs/game_text/01_LIVING_NPC.md §2.2',
                'format': f"строка клипа `{gd['clip']}` в листе жителя (кадр 32×48, ноги 16,44), {gd.get('frames', 4)} кадров × 4 направления; уникальный — цельным листом, общий — на шаблоне тела",
                'check': 'check_character.py без ошибок; жест читается за 0,5 с при масштабе ×3; переход из idle и обратно без скачка ног',
                'priority': 'P1' if demand['count'] or sig_use else 'P2',
                'status': 'approved' if gd['clip'] in have else 'missing',
            })
        for tag, n in uses.most_common():
            uid = gest['tags'].get(tag)
            if not uid or tag == 'sig':
                continue
            gd = gest['universal'][uid]
            items.append({
                'id': f'gesture.{ch.split(".")[1]}.{uid}', 'kind': 'gesture_universal', 'character': ch, 'name': name,
                'action': f'общий жест «{uid}» в манере жителя: {gd["desc"]}', 'clip': gd['clip'], 'frames': gd.get('frames'),
                'scenes': [], 'scene_uses': want_gesture.get((ch, uid), {'count': 0})['count'], 'text_uses': n,
                'reference': 'docs/art/references/layout_humanoid_32x48.png', 'source': 'метки ‹…› в текстах docs/game_text', 'format': f"строка клипа `{gd['clip']}`, {gd.get('frames', 4)} кадров × 4 направления",
                'check': 'та же поза у всех жителей тела, но амплитуда по профилю жителя (CHARACTER_GESTURES.md)',
                'priority': 'P1' if n >= 5 else 'P2', 'status': 'approved' if gd['clip'] in have else 'missing',
            })

    counts = Counter(i['status'] for i in items)
    kinds = Counter(i['kind'] for i in items if i['status'] == 'missing')
    doc = {'version': 1, 'generated': str(date.today()), 'generator': 'tools/art/build_scene_backlog.py',
           'summary': {'total': len(items), 'by_status': dict(counts), 'missing_by_kind': dict(kinds),
                       'scene_requests': sum(v['count'] for v in want_portrait.values()) + sum(v['count'] for v in want_gesture.values())},
           'pilot': 'dialogue.pilot.sandra_cafe (docs/art/SCENE_DIRECTION.md §8)',
           'items': items}
    json.dump(doc, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    open(OUT, 'a').write('\n')
    print(json.dumps(doc['summary'], ensure_ascii=False))


if __name__ == '__main__':
    main()
