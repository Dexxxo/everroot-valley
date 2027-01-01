"""Свечение окон зданий E1 (0.7.25): пиксели, где лист ГПТ «горит» ярче погашенного (Q52 R3).
Рисунок не меняется — берутся только готовые пиксели стекла и фонарей из lit-листа.
python3 tools/art/build_e1_glow.py"""
import os
from PIL import Image
R = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'public/assets/buildings/')
PAIRS = [('forge', 'seasonal/forge.png', 'lighting/forge_unlit.png'), ('forge_cold', 'seasonal/forge_cold.png', 'lighting/forge_unlit.png')] + \
    [(n, f'seasonal/{n}.png', f'lighting/{n}_unlit.png') for n in ('cafe_sun', 'bar_bell', 'house_olden', 'salon')]
for n, lit, un in PAIRS:
    a, b = Image.open(R + lit).convert('RGBA'), Image.open(R + un).convert('RGBA')
    out = Image.new('RGBA', a.size, (0, 0, 0, 0))
    pa, pb, po = a.load(), b.load(), out.load()
    for y in range(a.height):
        for x in range(a.width):
            p, q = pa[x, y], pb[x, y]
            if p[3] and sum(abs(p[i] - q[i]) for i in range(3)) > 24 and sum(p[:3]) > sum(q[:3]):
                po[x, y] = p
    out.save(R + f'lighting/{n}_glow.png')
    print(n)
