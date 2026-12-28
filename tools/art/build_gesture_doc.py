#!/usr/bin/env python3
"""docs/art/CHARACTER_GESTURES.md из public/data/gestures.json и SCENE_ART_BACKLOG.json. Повторяемо."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
G = json.load(open(os.path.join(ROOT, 'public/data/gestures.json'), encoding='utf-8'))
B = json.load(open(os.path.join(ROOT, 'docs/art/SCENE_ART_BACKLOG.json'), encoding='utf-8'))
NAMES = {i['character']: i['name'] for i in B['items']}
have = {i['id'] for i in B['items'] if i['status'] == 'approved'}
text_uses = {}
for i in B['items']:
    if i['kind'] == 'gesture_universal':
        text_uses.setdefault(i['clip'], {})[i['name']] = i['text_uses']
o = ['# Жесты жителей — общие и индивидуальные', '',
     'Версия 1, 28.12.2026. Сгенерировано `tools/art/build_gesture_doc.py` из `public/data/gestures.json` — это и есть данные игры. Как жесты ставятся в сцены — [SCENE_DIRECTION.md](SCENE_DIRECTION.md).', '',
     '## Как устроено', '',
     '- **Жест — строка клипа в листе персонажа** (кадр 32×48, ноги 16,44, 4 направления; ANIMATION_SPEC.md). Новые клипы добавляются строками в конце листа, старые строки не сдвигаются.',
     '- **Три уровня:**', '  1. **Общие** — одинаковая поза у всех жителей тела-шаблона;', '  2. **Манера жителя** — тот же общий жест, но в его амплитуде и характере;', '  3. **Индивидуальные** — фирменные и профессиональные, только у него.',
     '- **Гибрид** (MODULAR_ART_MASTER_PLAN.md §0.5): повседневные жесты собираются из частей на шаблоне тела. Сложные и сюжетные — срыв Сандры, паника Тианы, хромота Удачи — рисуются **цельным листом на всего жителя**. Качество важнее модульности.',
     '- **Нет клипа** — запасной жест по цепочке, потом стойка. Пробел попадает в реестр (`SCENE_ART_BACKLOG.json`).',
     '- **Метки текста** → жесты: ' + ', '.join(f'`‹{k}›`→`{v}`' for k, v in G['tags'].items()) + '; `‹sig›` → фирменный жест жителя.', '',
     '## Общая библиотека', '', '| id | клип | кадров | петля | запасной | что | сколько раз в текстах (по жителям) |', '|---|---|---|---|---|---|---|']
for gid, g in G['universal'].items():
    uses = text_uses.get(g['clip'], {})
    u = ', '.join(f'{k} {v}' for k, v in sorted(uses.items(), key=lambda x: -x[1])[:5]) or '—'
    o.append(f"| `{gid}` | `{g['clip']}` | {g.get('frames','')} | {'да' if g.get('loop') else ''} | {', '.join(g.get('fallback', [])) or '—'} | {g['desc']} | {u} |")
o += ['', 'Уже есть в листах: `idle`, `walk`, `run`, `interact` (= `give`), `sit`, `sleep` + рабочий `work` у Ольдена, Томаса, Фариса, Селин и Ирвина. Остальные общие клипы — новые строки для каждого листа.', '']
o += ['## Манера и индивидуальные жесты', '']
for ch, d in G['characters'].items():
    st = d['style']
    o += [f"### {NAMES.get(ch, ch)} (`{ch}`)", '', f"Руки при речи: **{st['hands']}**, размах **{st['amplitude']}**, фирменный: `{st.get('sig')}`, слушает: `{st.get('listen')}`.", '',
          '| id | клип | кадров | петля | если нет — | что | статус |', '|---|---|---|---|---|---|---|']
    for gid, g in d.get('gestures', {}).items():
        ok = '✅' if f'gesture.{gid}' in have else '⬜'
        o.append(f"| `{gid}` | `{g['clip']}` | {g.get('frames','')} | {'да' if g.get('loop') else ''} | {', '.join(g.get('fallback', [])) or 'стойка'} | {g['desc']} | {ok} |")
    o.append('')
o += ['## Порядок производства', '',
      '1. **Сандра (B01, после образца ходьбы):** `listen_hips`, `towel_point`, `wipe_cup`, `sun`, `laugh_head_back`, `pour` (рабочий лист), `sit`. На них построен пилот сцены.',
      '2. Общие `talk_still`, `talk_small`, `talk_big`, `nod`, `laugh`, `listen` — на шаблонах `adult_f` и `adult_m`: один раз для всех новых жителей.',
      '3. Фирменный `sig` и `listen` каждого нового жителя (B03).',
      '4. Профессиональные и сюжетные — по мере сцен, по счётчику `scene_uses` в реестре.',
      '5. У готовых жителей (Ольден, Томас, Фарис, Селин, Ирвин) листы цельные: новые жесты дорисовываются строками в их листах, а не частями.', '',
      '## Как добавить жест', '', '1. Запись в `gestures.json`: id, клип, кадры, запасные, описание.', '2. Строка клипа в листе жителя (или в листе шаблона тела, если жест общий).',
      '3. Жест в сценарии — шаг `act`. Валидатор проверит, что жест описан.', '4. `python3 tools/art/build_scene_backlog.py && python3 tools/art/build_gesture_doc.py`.']
open(os.path.join(ROOT, 'docs/art/CHARACTER_GESTURES.md'), 'w', encoding='utf-8').write('\n'.join(o) + '\n')
print('ok')
