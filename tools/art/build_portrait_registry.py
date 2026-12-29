#!/usr/bin/env python3
"""Реестр модульных диалоговых портретов по жителям: docs/art/PORTRAIT_REGISTRY.{json,md}.

Что берётся (только реальные источники):
  * docs/art/SCENE_ART_BACKLOG.json — спрос сцен и текстов (эмоции, позы, жесты, сколько раз);
  * public/data/gestures.json — поза слушания (listen) и фирменный жест (sig) каждого жителя;
  * public/data/portraits/*.json — что уже собрано модульно;
  * public/assets/portraits/npc/* — прежние цельные портреты (режутся на модули без перерисовки);
  * docs/art/references/{approved,pending_review} — эталоны жителей без портретов.

Решение по каждой потребности (DECISIONS ниже) — чем закрыть без дублей:
  alias   — уже нарисованный кадр (эмоция) или поза; новой картинки нет;
  face    — один новый кадр лица 1:1 в атлас этого ракурса;
  pose    — новое тело позы под ту же голову (голова и лица переиспользуются);
  prop    — предмет отдельным слоем в позе (спереди / сзади руки);
  acc     — аксессуар отдельным слоем (очки, шляпа, пятно краски) с правилами совместимости;
  outfit  — наряд: тело позы в другой одежде;
  cg      — особый кадр сцены (уникальный ракурс, двое в кадре, свет) — не модуль;
  sprite  — только тело в мире (пиксельный жест), портрет не меняется.
Повторяемо: python3 tools/art/build_portrait_registry.py
"""
import glob
import importlib.util
import json
import os
from collections import defaultdict
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location('sb', os.path.join(ROOT, 'tools', 'art', 'build_scene_backlog.py'))
sb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sb)
D = lambda p: json.load(open(os.path.join(ROOT, 'public', 'data', p), encoding='utf-8'))
OUT_J = os.path.join(ROOT, 'docs', 'art', 'PORTRAIT_REGISTRY.json')
OUT_M = os.path.join(ROOT, 'docs', 'art', 'PORTRAIT_REGISTRY.md')

BASE = sb.BASE_EMO
FOLDER = lambda ch: {'npc.village_head': 'village_head'}.get(ch, ch.split('.')[1])

# Особые потребности из документов жителей (CURATED в build_scene_backlog) → решение.
# (тип, что рисовать / чем закрыто, приоритет)
DECISIONS = {
    'npc.village_head': {
        'gaze': ('acc', 'очки — отдельный слой поверх лица (решение автора 29.12): обычно в очках, в этой сцене снимает; лицо — долгий прямой взгляд без улыбки (новый кадр)', 'P1'),
        'look_west': ('face', 'look_away: взгляд в сторону, лёгкая грусть; голова не поворачивается', 'P2'),
        'hm': ('face', '«хм»: один уголок рта вверх, глаза открыты (не как happy с закрытыми глазами)', 'P2'),
    },
    'npc.thomas': {
        'smile_corner': ('alias', 'happy — у Томаса уже сдержанная улыбка', '—'),
        'wipe_hands': ('pose', 'вытирает руки фартуком (злость), лицо angry', 'P2'),
        'pat_pocket': ('sprite', 'хлопок по карману — жест тела в мире; портрет embarrassed', '—'),
        'look_road': ('face', 'look_away: взгляд вдаль', 'P2'),
        'wet': ('outfit', 'мокрые рубашка и волосы после грозы: тело + голова позы idle', 'P3'),
        'her_tea': ('prop', 'чашка в руке в позе idle (слой спереди руки)', 'P3'),
    },
    'npc.faris': {
        'jealous': ('face', 'прищур через плечо (только глаза и брови, голова на месте)', 'P2'),
        'hold_hand': ('cg', 'держит руку героя — двое в кадре, особый кадр', 'P3'),
        'laugh_knee': ('alias', 'happy + жест тела laugh в мире', '—'),
    },
    'npc.selin': {
        'squint': ('face', 'прищур художника; наклон головы — только если голова в кадре лица', 'P2'),
        'laugh_silent': ('pose', 'рука у рта, беззвучный смех + слой-аксессуар «пятно краски на щеке»', 'P2'),
        'dry_brush': ('prop', 'кисть в опущенной руке, лицо sad', 'P2'),
        'tender': ('prop', 'альбом и карандаш в позе рисования, лицо happy', 'P2'),
    },
    'npc.irvin': {
        'truth': ('face', 'serious: без улыбки (у Ирвина нейтральный уже с полуулыбкой)', 'P2'),
        'brush_seated': ('pose', 'сидит с кистью (семья поз «сидя»)', 'P3'),
        'warm': ('alias', 'happy', '—'),
        'real_laugh': ('face', 'laugh: громкий, неуклюжий смех, рот открыт', 'P2'),
    },
    'npc.sandra': {
        'tease': ('alias', 'happy + поза «рука на бедре» (P01b)', '—'),
        'verdict': ('face', 'cold: холодный прямой взгляд — своё лицо (решение автора: эмоция видна на лице, не в тексте). Пока показывается thoughtful', 'P1'),
        'outburst': ('cg', 'замах тарелкой — движение и осколки, особый кадр', 'P3'),
        'floor': ('pose', 'сидит на полу после закрытия (семья «сидя»)', 'P3'),
        'sweet': ('face', 'sweet: мягкая улыбка, взгляд вниз — своё лицо. Пока показывается happy', 'P1'),
        'seated': ('pose', 'села на стул напротив героя (семья «сидя»); голова того же ракурса, если шея и плечи совпадают', 'P1'),
    },
    'npc.viola': {
        'no_glasses': ('acc', 'очки — отдельный слой поверх лица с первого же портрета; без слоя — «без очков»', 'P1'),
        'folder': ('prop', 'папка у лица — её фирменная поза (слой спереди руки)', 'P1'),
        'lies': ('face', 'look_away + папка чуть выше (та же поза folder)', 'P2'),
        'laugh_loud': ('face', 'laugh: смеётся вслух, один раз за игру', 'P3'),
    },
    'npc.lex': {
        'announce': ('prop', 'колокольчик над головой, рот открыт — поза announce', 'P1'),
        'quiet': ('face', 'quiet: без улыбки, взгляд в пол', 'P2'),
        'read_note': ('prop', 'записка в руках', 'P2'),
        'father_hat': ('acc', 'шляпа отца — велика, сползает; совместима только с причёской под шляпу', 'P3'),
    },
    'npc.tiana': {
        'mirror': ('cg', 'вид через зеркало салона — особый ракурс', 'P3'),
        'eyes': ('face', 'direct: смотрит прямо в глаза (редкий)', 'P2'),
        'panic': ('face', 'panic', 'P2'),
        'laugh_sandra': ('face', 'laugh: смеётся в голос', 'P2'),
    },
    'npc.damian': {
        'serious': ('face', 'serious — вместо angry (по документу Дамиан не злится): angry → serious', 'P1'),
        'fire': ('cg', 'у огня, свет снизу — особый свет, не модуль 🔒', 'P3'),
        'after_666': ('cg', 'после 666: свет горна за спиной 🔒', 'P3'),
    },
    'npc.renar': {
        'ring': ('pose', 'крутит перстень, лицо thoughtful', 'P2'),
        'warm_dog': ('outfit', 'без перчаток + Удача на руках (предмет-животное слоем спереди)', 'P3'),
    },
}

STATIC_FOLDER = os.path.join(ROOT, 'public', 'assets', 'portraits', 'npc')


def main():
    back = json.load(open(os.path.join(ROOT, 'docs', 'art', 'SCENE_ART_BACKLOG.json'), encoding='utf-8'))['items']
    gest = D('gestures.json')
    index = D('content.json')
    rigs = {}
    for p in index.get('stage9', {}).get('portraits', []):
        r = D(p)
        rigs[r['character']] = r
    demand = defaultdict(lambda: defaultdict(int))
    for it in back:
        demand[it['character']][(it['kind'], it.get('emotion'), it.get('pose'), it['id'])] = it.get('scene_uses', 0) + it.get('text_uses', 0)

    people = []
    for ch, doc in sb.DOC.items():
        name = next(k for k, v in sb.NAMES.items() if v == ch)
        f = FOLDER(ch)
        rig = rigs.get(ch)
        static = sorted(os.path.basename(x)[len(f) + 9:-4] for x in glob.glob(os.path.join(STATIC_FOLDER, f, f'{f}_default_*.png')))
        ref = 'approved' if os.path.exists(os.path.join(ROOT, 'docs/art/references/approved', f'{f}.png')) else (
            'pending_review' if os.path.exists(os.path.join(ROOT, 'docs/art/references/pending_review', f'{f}.png')) else ('static' if static else 'none'))
        if rig:
            state = 'modular'
        elif static:
            state = 'static'
        elif ref == 'pending_review':
            state = 'reference_pending'
        elif ref == 'approved':
            state = 'reference_approved'
        else:
            state = 'none'
        style = gest['characters'].get(ch, {}).get('style', {})
        g = gest['characters'].get(ch, {}).get('gestures', {})
        uses = lambda emo: sum(v for (k, e, p, _), v in demand[ch].items() if k == 'portrait' and e == emo)
        have_faces = set(rig['atlases'][next(iter(rig['atlases']))]['frames']) if rig else set()
        have_poses = set(rig['poses']) if rig else set()

        universal = []
        for e in BASE:
            universal.append({'id': f'face.{e}', 'what': f'лицо {e}', 'type': 'face', 'status': 'есть' if e in have_faces else ('из цельного → модуль' if e in static else 'нарисовать'), 'uses': uses(e)})
        universal.append({'id': 'pose.idle', 'what': 'стойка (как утверждённый портрет-эталон)', 'type': 'pose', 'status': 'есть' if 'idle' in have_poses else ('из цельного → модуль' if static else 'по эталону')})
        lid = style.get('listen')
        ldesc = g.get(lid, {}).get('desc', '')
        mapped = rig and lid in (rig.get('gesturePoses') or {})
        universal.append({'id': f'pose.listen ({lid})', 'what': f'поза слушания: {ldesc}', 'type': 'pose', 'status': 'есть' if mapped else 'нарисовать', 'priority': 'P1'})
        universal.append({'id': 'face.blink', 'what': 'закрытые глаза для neutral и happy (остальные эмоции — P3)', 'type': 'face', 'status': 'нарисовать', 'priority': 'P2'})
        universal.append({'id': 'face.talk', 'what': 'рот: полуоткрыт / открыт для neutral и happy', 'type': 'face', 'status': 'нарисовать', 'priority': 'P3'})

        sid = style.get('sig')
        individual = [{'id': f'pose.sig ({sid})', 'what': f'фирменный жест: {g.get(sid, {}).get("desc", "")}', 'type': 'pose', 'status': 'нарисовать', 'priority': 'P2'}]
        for key, kind, desc in sb.CURATED.get(ch, []):
            dec = DECISIONS.get(ch, {}).get(key, ('face' if kind == 'emotion' else 'pose', desc, 'P2'))
            covered = dec[0] in ('alias', 'sprite') or (rig and (key in (rig.get('emotionAliases') or {}) and dec[0] == 'alias'))
            individual.append({'id': key, 'what': desc, 'type': dec[0], 'decision': dec[1], 'priority': dec[2],
                               'status': 'закрыто без новой картинки' if covered else ('особый кадр (CG)' if dec[0] == 'cg' else 'нарисовать'),
                               'uses': sum(v for (k, e, p, _), v in demand[ch].items() if e == key or p == key)})
        body_only = sorted(k for k in g if k not in (lid, sid))
        people.append({'character': ch, 'name': name, 'folder': f, 'doc': f'docs/game_text/residents/{doc}.md', 'state': state, 'reference': ref,
                       'static_emotions': static, 'universal': universal, 'individual': individual, 'body_only_gestures': body_only})

    summary = defaultdict(int)
    for p in people:
        for it in p['universal'] + p['individual']:
            if it['status'] in ('нарисовать', 'по эталону'):
                summary[it['type']] += 1
            elif it['status'] == 'из цельного → модуль':
                summary['cut_from_static'] += 1
            elif it['status'] == 'закрыто без новой картинки':
                summary['covered'] += 1
            elif it['status'] == 'особый кадр (CG)':
                summary['cg'] += 1
    out = {'version': 1, 'generated': str(date.today()), 'generator': 'tools/art/build_portrait_registry.py', 'summary': dict(summary), 'people': people}
    json.dump(out, open(OUT_J, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    STATE = {'modular': '✅ модульный', 'static': '🧩 цельные портреты → нарезать (P02)', 'reference_pending': '⏳ эталон ждёт автора (B00)', 'reference_approved': '🎨 эталон утверждён → модули с первого рисунка (P04)', 'none': '⬜ нет эталона'}
    L = ['# Реестр модульных портретов по жителям', '',
         '> Сгенерировано `tools/art/build_portrait_registry.py` из сценариев, текстов жителей, `gestures.json` и готовых модулей. Правки — в генераторе (DECISIONS), не здесь.', '',
         '**Правило без дублей.** Сначала проверяем, закрывает ли потребность уже нарисованный модуль: эмоция + поза, лицо из атласа, предмет слоем. Новая картинка — только если нет. Жесты тела в мире (113 у 11 жителей) портрет **не меняют**, кроме позы слушания и фирменного жеста: остальное — пиксельные клипы B-пакетов.', '',
         f'Итого: нарисовать лиц — **{summary["face"]}**, поз — **{summary["pose"]}**, предметов слоем — **{summary["prop"]}**, аксессуаров — **{summary["acc"]}**, нарядов — **{summary["outfit"]}**; нарезать из готовых цельных — **{summary["cut_from_static"]}**; закрыто без новой картинки — **{summary["covered"]}**; особых кадров (CG) — **{summary["cg"]}**.', '',
         '| Житель | Портрет сейчас | Эталон |', '|---|---|---|']
    for p in people:
        L.append(f'| {p["name"]} | {STATE[p["state"]]} | {p["reference"]} |')
    for p in people:
        L += ['', f'## {p["name"]} (`{p["character"]}`)', '', f'Документ: `{p["doc"]}`. Сейчас: {STATE[p["state"]]}.', '', '**Универсальное** (одни и те же id у всех жителей):', '', '| id | что | статус | приоритет | в сценах |', '|---|---|---|---|---|']
        for it in p['universal']:
            L.append(f'| `{it["id"]}` | {it["what"]} | {it["status"]} | {it.get("priority", "P1")} | {it.get("uses", "")} |')
        L += ['', '**Индивидуальное:**', '', '| id | что | решение | тип | статус | приоритет |', '|---|---|---|---|---|---|']
        for it in p['individual']:
            L.append(f'| `{it["id"]}` | {it["what"]} | {it.get("decision", "")} | {it["type"]} | {it["status"]} | {it.get("priority", "")} |')
        L += ['', f'Жесты только тела в мире (портрет не меняется): {", ".join(f"`{x}`" for x in p["body_only_gestures"]) or "—"}.']
    open(OUT_M, 'w', encoding='utf-8').write('\n'.join(L) + '\n')
    print(json.dumps(out['summary'], ensure_ascii=False))


if __name__ == '__main__':
    main()
