#!/usr/bin/env python3
"""0.7.20: интерфейсный набор ГПТ Q37 (с правками r2) → отдельные PNG по состояниям.

CSS border-image не умеет брать кадр из листа, поэтому листы режутся на файлы без изменения
пикселей (кадрирование 1:1). Источник — docs/art/candidates/Q37*/ (r2 важнее первой версии).
Повторяемо: python3 tools/art/build_ui_kit.py
"""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
C = lambda *a: os.path.join(ROOT, 'docs/art/candidates', *a)
OUT = os.path.join(ROOT, 'public/assets/ui/kit')
os.makedirs(OUT, exist_ok=True)


def src(name, group):
    r2 = C(f'{group}-r2', name)
    return Image.open(r2 if os.path.exists(r2) else C(group, name)).convert('RGBA')


def cut(img, box, out):
    part = img.crop(box)
    part.save(os.path.join(OUT, out))
    return out


made = []
b = src('ui_button.png', 'Q37b')
for i, s in enumerate(['normal', 'hover', 'pressed', 'disabled']):
    made.append(cut(b, (0, i * 32, 96, i * 32 + 32), f'button_{s}.png'))
r = src('ui_button_round.png', 'Q37b')
for i, s in enumerate(['normal', 'hover', 'pressed', 'disabled']):
    made.append(cut(r, (0, i * 24, 24, i * 24 + 24), f'button_round_{s}.png'))
t = src('ui_tab.png', 'Q37b')
for i, s in enumerate(['normal', 'hover', 'selected']):
    made.append(cut(t, (0, i * 24, 64, i * 24 + 24), f'tab_{s}.png'))
c = src('ui_checkbox.png', 'Q37b')
for i, s in enumerate(['empty', 'hover', 'checked', 'disabled']):
    made.append(cut(c, (0, i * 16, 16, i * 16 + 16), f'checkbox_{s}.png'))
sl = src('ui_slider.png', 'Q37b')
made += [cut(sl, (0, 0, 64, 8), 'slider_track.png'), cut(sl, (0, 8, 12, 20), 'slider_thumb.png'), cut(sl, (0, 20, 12, 32), 'slider_thumb_active.png')]
sc = src('ui_scroll.png', 'Q37b')
made += [cut(sc, (0, 0, 8, 32), 'scroll_track.png'), cut(sc, (0, 32, 8, 48), 'scroll_thumb.png')]
so = src('ui_slot.png', 'Q37c')
for i, s in enumerate(['empty', 'hover', 'selected', 'locked', 'quest']):
    made.append(cut(so, (0, i * 24, 24, i * 24 + 24), f'slot_{s}.png'))
ba = src('ui_bar.png', 'Q37c')
for i, s in enumerate(['energy', 'health', 'mana', 'xp']):
    made.append(cut(ba, (0, i * 8, 64, i * 8 + 8), f'bar_{s}.png'))
for name, group in [('ui_tooltip.png', 'Q37a'), ('ui_window_header.png', 'Q37a'), ('ui_thought.png', 'Q37a'), ('ui_window.png', 'Q37a'), ('ui_price_tag.png', 'Q37c')]:
    img = src(name, group)
    out = name.replace('ui_', '')
    img.save(os.path.join(OUT, out))
    made.append(out)
print(len(made), 'файлов в public/assets/ui/kit')
