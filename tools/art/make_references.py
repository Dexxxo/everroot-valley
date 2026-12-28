#!/usr/bin/env python3
"""Схемы и эталоны для ChatGPT: docs/art/references/*.png.

Все картинки собираются из настоящих данных и уже принятой графики проекта:
  * layout_humanoid_32x48.png — сетка 8×34 из public/data/assets.json (клипы и строки) поверх листа Томаса;
  * layout_quadruped_32x24.png — новая раскладка животных (MODULAR_ART_MASTER_PLAN.md §2);
  * layout_work_32x48.png — рабочий лист 8×4;
  * layer_stack_example.png — порядок слоёв жителя на кадре Томаса;
  * style_board.png — эталоны: экран, портрет, спрайт, здания, интерьер, иконки;
  * palette.png — палитра ART_BIBLE §2.
Повторяемо: python3 tools/art/make_references.py
"""
import json
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'docs', 'art', 'references')
os.makedirs(OUT, exist_ok=True)


def font(size):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf'):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


F = font(13)
FB = font(16)
INK = (74, 42, 32)
GRID = (189, 110, 56)
BG = (249, 220, 187)


def assets():
    return json.load(open(os.path.join(ROOT, 'public', 'data', 'assets.json'), encoding='utf-8'))


def humanoid():
    d = assets()
    lay = next(l for l in d['layouts'] if l['id'] == 'humanoid_32x48')
    rows = {}
    for clip, a in lay['animations'].items():
        for dirn, r in a['rows'].items():
            rows[r] = (clip, dirn, len(a['frames']))
    sheet = Image.open(os.path.join(ROOT, 'public', 'assets', 'characters', 'npc', 'thomas', 'thomas_base.png')).convert('RGBA')
    S = 2
    W, H = 256 * S, 1632 * S
    img = Image.new('RGBA', (W + 330, H + 60), BG + (255,))
    d2 = ImageDraw.Draw(img)
    d2.text((10, 10), 'humanoid_32x48 — лист 256×1632, кадр 32×48, ноги (16,44). Пример: Томас. Масштаб ×2', fill=INK, font=FB)
    img.alpha_composite(sheet.resize((W, H), Image.NEAREST), (10, 40))
    for r in range(35):
        y = 40 + r * 48 * S
        d2.line([(10, y), (10 + W, y)], fill=GRID, width=1)
    for c in range(9):
        x = 10 + c * 32 * S
        d2.line([(x, 40), (x, 40 + H)], fill=GRID, width=1)
    for r in range(34):
        clip, dirn, n = rows.get(r, ('—', '', 0))
        y = 40 + r * 48 * S
        for c in range(8):
            px, py = 10 + c * 32 * S + 16 * S, y + 44 * S
            d2.ellipse([px - 2, py - 2, px + 2, py + 2], outline=(200, 40, 60))
            if c >= n:
                d2.line([(10 + c * 64 + 4, y + 4), (10 + c * 64 + 60, y + 92)], fill=(200, 160, 140))
        d2.text((W + 22, y + 34), f'строка {r:2d}: {clip} · {dirn} · {n} кадр.', fill=INK, font=F)
    img.save(os.path.join(OUT, 'layout_humanoid_32x48.png'))


def work():
    sheet = Image.open(os.path.join(ROOT, 'public', 'assets', 'characters', 'npc', 'thomas', 'thomas_work.png')).convert('RGBA')
    S = 3
    W, H = 256 * S, 192 * S
    img = Image.new('RGBA', (W + 260, H + 60), BG + (255,))
    d2 = ImageDraw.Draw(img)
    d2.text((10, 10), 'humanoid_work_32x48 — лист 256×192: 4 строки (вниз, влево, вправо, вверх) × 6 кадров; столбцы 6–7 пусты', fill=INK, font=FB)
    img.alpha_composite(sheet.resize((W, H), Image.NEAREST), (10, 40))
    for r in range(5):
        d2.line([(10, 40 + r * 48 * S), (10 + W, 40 + r * 48 * S)], fill=GRID)
    for c in range(9):
        d2.line([(10 + c * 32 * S, 40), (10 + c * 32 * S, 40 + H)], fill=GRID)
    for r, n in enumerate(['вниз', 'влево', 'вправо', 'вверх']):
        d2.text((W + 22, 40 + r * 48 * S + 60), f'строка {r}: work · {n} · 6 кадров', fill=INK, font=F)
    img.save(os.path.join(OUT, 'layout_work_32x48.png'))


QUAD_ROWS = [('idle', 'вниз', 4), ('idle', 'вбок (вправо)', 4), ('idle', 'вверх', 4),
             ('walk', 'вниз', 6), ('walk', 'вбок', 6), ('walk', 'вверх', 6),
             ('run', 'вниз', 6), ('run', 'вбок', 6), ('run', 'вверх', 6),
             ('sit', 'вниз', 2), ('sit', 'вбок', 2), ('sit', 'вверх', 2),
             ('lie', 'вбок', 2), ('sleep', 'вбок', 2), ('eat', 'вбок', 4), ('drink', 'вбок', 4), ('react', 'вниз', 4)]


def quadruped():
    S = 3
    W, H = 256 * S, 24 * len(QUAD_ROWS) * S
    img = Image.new('RGBA', (W + 330, H + 90), BG + (255,))
    d2 = ImageDraw.Draw(img)
    d2.text((10, 10), 'quadruped_32x24 — лист 256×408: 8 столбцов × 17 строк, кадр 32×24, лапы (16,22). Масштаб ×3', fill=INK, font=FB)
    d2.text((10, 32), 'Влево = зеркало «вбок» в коде, если окрас симметричен. Хромота Удачи — своя строка walk в её листе, не код.', fill=INK, font=F)
    top = 60
    for r, (clip, dirn, n) in enumerate(QUAD_ROWS):
        y = top + r * 24 * S
        for c in range(8):
            x = 10 + c * 32 * S
            fillc = (240, 205, 170) if c < n else (230, 215, 200)
            d2.rectangle([x, y, x + 32 * S - 1, y + 24 * S - 1], fill=fillc, outline=GRID)
            if c < n:
                d2.line([(x + 4 * S, y + 22 * S), (x + 28 * S, y + 22 * S)], fill=(120, 80, 60))
                d2.ellipse([x + 16 * S - 3, y + 22 * S - 3, x + 16 * S + 3, y + 22 * S + 3], outline=(200, 40, 60), width=2)
        d2.text((W + 22, y + 26), f'строка {r:2d}: {clip} · {dirn} · {n} кадр.', fill=INK, font=F)
    # силуэты масштаба
    sx = 10
    y = top + H + 6
    d2.text((sx, y), 'Масштаб к герою: видимое тело героя ≈16×32 px', fill=INK, font=F)
    img.save(os.path.join(OUT, 'layout_quadruped_32x24.png'))


def layer_stack():
    sheet = Image.open(os.path.join(ROOT, 'public', 'assets', 'characters', 'npc', 'thomas', 'thomas_base.png')).convert('RGBA')
    frame = sheet.crop((0, 0, 32, 48)).resize((32 * 6, 48 * 6), Image.NEAREST)
    names = ['0 · char.body.<шаблон>\nтело, кожа, анимация', '1 · char.head.<житель>\nлицо по портрету', '2 · char.outfit.<id>\nодежда и обувь',
             '3 · char.hair.<стиль>\nпричёска (цвет — в файле)', '4 · char.acc.<id>\nочки, шарф, ножницы', '= житель в игре\n(зоны слоёв — примерные)']
    img = Image.new('RGBA', (6 * 210 + 20, 48 * 6 + 120), BG + (255,))
    d2 = ImageDraw.Draw(img)
    d2.text((10, 10), 'Порядок слоёв жителя (снизу вверх). Кадр 32×48, общий для всех слоёв. Каждый слой — только свои пиксели', fill=INK, font=FB)
    for i, n in enumerate(names):
        x = 10 + i * 210
        d2.rectangle([x, 40, x + 192, 40 + 288], outline=GRID, width=2)
        ghost = frame.copy()
        ghost.putalpha(ghost.getchannel('A').point(lambda a: 50 if a else 0))
        img.alpha_composite(ghost, (x, 40))
        # Примерная зона слоя на кадре (в строках пикселей 32×48), остальное — силуэт-подсказка.
        band = {0: (0, 48), 1: (6, 19), 2: (17, 47), 3: (2, 11), 4: (16, 21), 5: (0, 48)}[i]
        part = frame.crop((0, band[0] * 6, frame.width, band[1] * 6))
        img.alpha_composite(part, (x, 40 + band[0] * 6))
        d2.multiline_text((x, 40 + 296), n, fill=INK, font=F)
    img.save(os.path.join(OUT, 'layer_stack_example.png'))


def style_board():
    tiles = [
        ('Игровой экран (эталон)', 'docs/art/reference_gameplay.png', (640, 360)),
        ('Концепт мира и интерфейса', 'docs/art/reference_concept.png', (640, 360)),
        ('Портрет (Ольден, neutral)', 'public/assets/portraits/npc/village_head/village_head_default_neutral.png', (240, 360)),
        ('Портреты-эмоции (Томас)', 'docs/art/thomas_emotions_preview.jpg', (400, 360)),
        ('Здания и масштаб', 'docs/art/everwood_core_buildings_scale_preview.png', (640, 360)),
        ('Интерьер', 'docs/art/everwood_interior_preview.png', (640, 360)),
        ('Природа по сезонам', 'docs/art/seasonal_vegetation_preview.png', (640, 360)),
        ('Минималистичные иконки', 'docs/art/minimal_icons_preview.png', (640, 360)),
    ]
    cols = 2
    cw, ch = 660, 400
    img = Image.new('RGB', (cols * cw + 20, ((len(tiles) + 1) // 2) * ch + 50), BG)
    d2 = ImageDraw.Draw(img)
    d2.text((10, 10), 'Everroot Valley — утверждённые эталоны стиля (собрано из файлов репозитория)', fill=INK, font=FB)
    for i, (t, p, box) in enumerate(tiles):
        x, y = 10 + (i % cols) * cw, 40 + (i // cols) * ch
        try:
            im = Image.open(os.path.join(ROOT, p)).convert('RGBA')
            im.thumbnail(box, Image.LANCZOS if 'portrait' in p or p.endswith('.jpg') else Image.NEAREST)
            bgc = Image.new('RGBA', im.size, BG + (255,))
            bgc.alpha_composite(im)
            img.paste(bgc.convert('RGB'), (x, y + 22))
        except Exception as e:  # noqa
            d2.text((x, y + 40), f'нет файла: {p}', fill=(160, 40, 40), font=F)
        d2.text((x, y), f'{t} — {p}', fill=INK, font=F)
    img.save(os.path.join(OUT, 'style_board.png'))


PALETTE = [('Пергамент светлый', '#f9dcbb'), ('Пергамент', '#f5d0ac'), ('Пергамент тёплый', '#f1c7a0'), ('Пергамент низ', '#e6b999'),
           ('Чернила', '#4a2a20'), ('Тёмное дерево', '#4d2c24'), ('Дерево', '#543127'), ('Дерево глубокое', '#331a14'),
           ('Бронза', '#bd6e38'), ('Бронза светлая', '#edae70'), ('Золото', '#f2ab5a'), ('Крем на дереве', '#f9ce97'),
           ('Лоза', '#6f8a3a'), ('Лоза тёмная', '#4f6a2a'), ('Здоровье', '#d8504a'), ('Энергия', '#a1da19'), ('Мана', '#9a68e0'),
           ('Подложка сцен', '#211d2e'), ('Контур иконок', '#2a2233')]


def palette():
    img = Image.new('RGB', (760, 40 + 36 * len(PALETTE)), BG)
    d2 = ImageDraw.Draw(img)
    d2.text((10, 10), 'Палитра Everroot Valley (ART_BIBLE §2 + контур иконок MINIMAL_ICONS.md)', fill=INK, font=FB)
    for i, (n, c) in enumerate(PALETTE):
        y = 40 + i * 36
        d2.rectangle([10, y, 90, y + 28], fill=c, outline=INK)
        d2.text((104, y + 6), f'{c}  {n}', fill=INK, font=F)
    img.save(os.path.join(OUT, 'palette.png'))


if __name__ == '__main__':
    humanoid()
    work()
    quadruped()
    layer_stack()
    style_board()
    palette()
    print('ok:', sorted(os.listdir(OUT)))
