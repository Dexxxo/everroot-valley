#!/usr/bin/env python3
"""Схема генплана с номерами и легендой: docs/maps/town_plan_legend.png.
Вход: снимок карты 1536×1152 (аргумент) и docs/maps/town_plan_lots.json."""
import json, sys, textwrap
from PIL import Image, ImageDraw, ImageFont
FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
FR = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
im = Image.open(sys.argv[1]).convert('RGBA')
T = 16
F, F3, F15 = ImageFont.truetype(FB, 20), ImageFont.truetype(FB, 17), ImageFont.truetype(FR, 15)
data = json.load(open('docs/maps/town_plan_lots.json'))
ov = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
COL = [(80, 140, 220), (120, 180, 90), (200, 140, 60), (150, 100, 200), (90, 170, 170)]
for i, e in enumerate(data['expansion']):
    x0, y0, x1, y1 = e['rect']; c = COL[i % 5]
    d.rectangle((x0 * T, y0 * T, (x1 + 1) * T, (y1 + 1) * T), fill=c + (46,), outline=c + (220,), width=3)
im = Image.alpha_composite(im, ov); d = ImageDraw.Draw(im)
for i, e in enumerate(data['expansion']):
    x0, y0, x1, y1 = e['rect']; c = COL[i % 5]; t = 'Рост: ' + e['title']
    tw = d.textlength(t, font=F3); bx, by = x0 * T + 8, y0 * T + 8
    if e['id'] == 'south_district':
        bx, by = (x0 + 30) * T, (y0 + 5) * T
    bx = min(bx, im.width - tw - 10)
    d.rectangle((bx - 4, by - 2, bx + tw + 4, by + 22), fill=(255, 255, 255, 225)); d.text((bx, by), t, fill=c + (255,), font=F3)
def dashed(x0, y0, x1, y1, col):
    for x in range(int(x0), int(x1), 12):
        d.line((x, y0, min(x + 7, x1), y0), fill=col, width=3); d.line((x, y1, min(x + 7, x1), y1), fill=col, width=3)
    for y in range(int(y0), int(y1), 12):
        d.line((x0, y, x0, min(y + 7, y1)), fill=col, width=3); d.line((x1, y, x1, min(y + 7, y1)), fill=col, width=3)
B = [('Ратуша и архив Ольдена: колокол, вход с площади, общественный сад', 51, 23),
     ('Семенная лавка Томаса у въезда на площадь', 38.5, 28),
     ('Дом Томаса, его пробные грядки и яблоня', 29.5, 28),
     ('Мастерская и дом Арденов у южного моста, окна на площадь', 59, 47),
     ('Дома «12»: два пустых дома в переулке, забор — одна линия', 28, 43),
     ('Площадь: фонтан, скамейки смотрят на фонтан, мольберт Селин, доска объявлений у въезда', 51, 35),
     ('Скамейка Томаса: с 18 до 19 смотрит на дорогу к станции', 59.2, 31.4),
     ('Набережная: скамейки смотрят на реку, аллея для тени', 40, 50.5),
     ('«Сад, который ждал»: общинный сад рядами и колодец', 8, 52),
     ('Главный мост (работает)', 76.5, 34.5),
     ('Южный мост: опоры подмыло, закрыт', 52.5, 56),
     ('Северная тропа к мельнице (заросла), калитка', 14.9, 19)]
items = [(i + 1, t, x, y, False) for i, (t, x, y) in enumerate(B)]
for L in data['lots']:
    x0, y0, x1, y1 = L['rect']; dashed(x0 * T, y0 * T, (x1 + 1) * T, (y1 + 1) * T, (200, 40, 40))
    items.append((len(items) + 1, L['name'] + ' — ' + L['why'], (x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, True))
for num, t, x, y, lot in items:
    cx, cy = x * T, y * T
    d.ellipse((cx - 16, cy - 16, cx + 16, cy + 16), fill=(200, 40, 40) if lot else (40, 90, 170), outline='white', width=2)
    s = str(num); w = d.textlength(s, font=F); d.text((cx - w / 2, cy - 12), s, fill='white', font=F)
leg = Image.new('RGB', (760, im.height), (245, 240, 228)); dl = ImageDraw.Draw(leg)
dl.text((16, 12), 'Генплан Эвервуда по сюжету', fill=(40, 30, 20), font=F)
dl.text((16, 40), 'синие — уже нарисованы и стоят; красные (пунктир) — участок, здание ждёт рисунка ГПТ', fill=(90, 70, 50), font=ImageFont.truetype(FR, 14))
yy = 68
for num, t, _, _, lot in items:
    dl.ellipse((16, yy, 40, yy + 24), fill=(200, 40, 40) if lot else (40, 90, 170)); s = str(num)
    w = dl.textlength(s, font=F15); dl.text((28 - w / 2, yy + 3), s, fill='white', font=F15)
    ls = textwrap.wrap(t, 64)
    for i, l in enumerate(ls): dl.text((50, yy + 2 + i * 20), l, fill=(40, 30, 20), font=F15)
    yy += max(1, len(ls)) * 20 + 8
out = Image.new('RGB', (im.width + leg.width, im.height)); out.paste(im.convert('RGB'), (0, 0)); out.paste(leg, (im.width, 0))
out.save('docs/maps/town_plan_legend.png')
print('docs/maps/town_plan_legend.png', out.size)
