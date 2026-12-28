#!/usr/bin/env python3
"""Проверка модульного персонажа перед приёмкой (MODULAR_ART_MASTER_PLAN.md §0.7).

Собирает слои в том порядке, в каком их рисует игра (CharacterView: первый слой — тело,
дальше по списку), и проверяет каждый кадр раскладки:
  * альфа только 0/255 (без полупрозрачного ореола);
  * ноги в точке раскладки (16,44): нижний непрозрачный пиксель тела на строке 44±1, центр по X 16±3;
  * у каждого слоя пиксели есть только там, где у тела есть кадр (нет «пустого» тела под одеждой);
  * нет оторванных частей: пиксели слоя не дальше 1 px от силуэта остальных слоёв;
  * дрожание: в клипах idle/walk/run верх головы (первая непрозрачная строка) прыгает не больше 2 px между соседними кадрами.
Выход: отчёт в консоль (код 1 при ошибках) и превью:
  <out>/<name>_sheet.png — все клипы, ×3; <out>/<name>_<clip>.gif — анимации по направлениям.

Пример: python3 tools/art/check_character.py --name thomas_hoe \\
  public/assets/characters/npc/thomas/thomas_base.png public/assets/tools/overlay/hoe_overlay.png
"""
import argparse
import json
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def layout(name):
    d = json.load(open(os.path.join(ROOT, 'public', 'data', 'assets.json'), encoding='utf-8'))
    return next(l for l in d['layouts'] if l['id'] == name)


def frames_of(lay):
    out = []
    for clip, a in lay['animations'].items():
        for dirn, r in a['rows'].items():
            out.append((clip, dirn, r, list(a['frames']), a.get('fps', 8)))
    return out


def opaque(img):
    return img.getchannel('A').point(lambda a: 255 if a else 0)


def dilate(mask, n=1):
    from PIL import ImageFilter
    for _ in range(n):
        mask = mask.filter(ImageFilter.MaxFilter(3))
    return mask


def detached(mask, near):
    """Пиксели связных областей слоя, ни одна точка которых не касается силуэта под ним."""
    w, h = mask.size
    mp, np_ = mask.load(), near.load()
    seen = set()
    total = 0
    for y in range(h):
        for x in range(w):
            if not mp[x, y] or (x, y) in seen:
                continue
            stack, comp, touches = [(x, y)], 0, False
            seen.add((x, y))
            while stack:
                cx, cy = stack.pop()
                comp += 1
                touches = touches or bool(np_[cx, cy])
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < w and 0 <= ny < h and mp[nx, ny] and (nx, ny) not in seen:
                        seen.add((nx, ny))
                        stack.append((nx, ny))
            if not touches:
                total += comp
    return total


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('layers', nargs='+', help='PNG слоёв снизу вверх; первый — тело')
    ap.add_argument('--layout', default='humanoid_32x48')
    ap.add_argument('--name', default='character')
    ap.add_argument('--out', default=os.path.join(ROOT, 'docs', 'art', 'references', 'qa'))
    ap.add_argument('--clips', default='', help='через запятую; пусто — все')
    ap.add_argument('--legacy-base', action='store_true', help='тело — старый цельный лист: полупрозрачность в нём — предупреждение, не ошибка')
    a = ap.parse_args()
    lay = layout(a.layout)
    fw, fh = lay['frameWidth'], lay['frameHeight']
    px, py = lay['pivot']
    sheets = [Image.open(p).convert('RGBA') for p in a.layers]
    names = [os.path.basename(p) for p in a.layers]
    errors, warns = [], []
    for i, (s, n) in enumerate(zip(sheets, names)):
        if s.size != sheets[0].size:
            errors.append(f'{n}: размер {s.size} не совпадает с телом {sheets[0].size}')
        alpha = s.getchannel('A')
        semi = sum(1 for v in alpha.getdata() if 0 < v < 255)
        if semi:
            (warns if i == 0 and a.legacy_base else errors).append(f'{n}: {semi} полупрозрачных пикселей (для слоёв нужна альфа 0/255, иначе ореол на стыках)')
    clips = set(c for c in a.clips.split(',') if c)
    os.makedirs(a.out, exist_ok=True)
    rows_out = []
    for clip, dirn, r, fr, fps in frames_of(lay):
        if clips and clip not in clips:
            continue
        tops = []
        comp_frames = []
        for c in fr:
            box = (c * fw, r * fh, (c + 1) * fw, (r + 1) * fh)
            parts = [s.crop(box) for s in sheets]
            base = parts[0]
            bm = opaque(base)
            where = f'{clip}/{dirn} кадр {c}'
            if bm.getbbox() is None:
                errors.append(f'{where}: у тела пустой кадр')
                comp_frames.append(Image.new('RGBA', (fw, fh)))
                continue
            l, t, rr, b = bm.getbbox()
            if clip not in ('sleep', 'sit') and abs((b - 1) - py) > 1:
                errors.append(f'{where}: ноги на строке {b - 1}, нужна {py}±1')
            cx = (l + rr - 1) / 2
            if clip not in ('sleep',) and abs(cx - px) > 3:
                warns.append(f'{where}: центр силуэта по X {cx:.1f}, точка {px}')
            comp = Image.new('RGBA', (fw, fh))
            union = Image.new('L', (fw, fh))
            for i, (p, n) in enumerate(zip(parts, names)):
                m = opaque(p)
                if i > 0 and m.getbbox() is not None:
                    stray = detached(m, dilate(union, 1))
                    if stray > 2:
                        errors.append(f'{where}: {n} — {stray} px в частях, не касающихся остальных слоёв (зазор/висящая деталь)')
                comp.alpha_composite(p)
                union = Image.composite(Image.new('L', (fw, fh), 255), union, m)
            top = opaque(comp).getbbox()[1]
            tops.append(top)
            comp_frames.append(comp)
        if clip in ('idle', 'walk', 'run'):
            for i in range(1, len(tops)):
                if abs(tops[i] - tops[i - 1]) > 2:
                    warns.append(f'{clip}/{dirn}: верх головы прыгает {tops[i - 1]}→{tops[i]} между кадрами {i - 1} и {i}')
        rows_out.append((clip, dirn, comp_frames, fps))
        if comp_frames:
            gif = [f.resize((fw * 4, fh * 4), Image.NEAREST) for f in comp_frames]
            bgf = []
            for g in gif:
                bg = Image.new('RGBA', g.size, (249, 220, 187, 255))
                bg.alpha_composite(g)
                bgf.append(bg.convert('P', palette=Image.ADAPTIVE))
            bgf[0].save(os.path.join(a.out, f'{a.name}_{clip}_{dirn}.gif'), save_all=True, append_images=bgf[1:], duration=int(1000 / max(1, fps)), loop=0, disposal=2)
    S = 3
    sheet = Image.new('RGBA', (8 * fw * S, len(rows_out) * fh * S), (249, 220, 187, 255))
    for ri, (_, _, frs, _) in enumerate(rows_out):
        for ci, f in enumerate(frs):
            sheet.alpha_composite(f.resize((fw * S, fh * S), Image.NEAREST), (ci * fw * S, ri * fh * S))
    sheet.save(os.path.join(a.out, f'{a.name}_sheet.png'))
    print(f'{a.name}: слоёв {len(sheets)}, клипов-строк {len(rows_out)}, ошибок {len(errors)}, предупреждений {len(warns)}')
    for e in errors[:40]:
        print('  ОШИБКА', e)
    for w in warns[:20]:
        print('  внимание', w)
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
