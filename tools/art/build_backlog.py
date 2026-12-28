#!/usr/bin/env python3
"""Генеральный реестр графики: docs/art/GPT_ART_BACKLOG.json.

Источники — только реальные данные проекта:
  * public/data/assets.json + файлы в public/assets  → что есть в игре;
  * файлы в public/assets без записи в assets.json   → готово, но не встроено;
  * PLANNED ниже — то, что требует написанный сюжет и механики (ссылка на документ в source).

Повторяемо: python3 tools/art/build_backlog.py
Статусы (4 категории аудита + архив):
  approved             — готово, встроено в игру, принято автором;
  ready_not_integrated — файл есть, в игре не используется (работа Claude: нарезка/регистрация);
  placeholder          — в игре есть место, но вместо графики техническая заглушка;
  missing              — нужно по сюжету/механике, в данных ещё не зарегистрировано;
  standard_only        — только стандарт: механики ещё нет, ChatGPT пока не рисует;
  archived             — заменено другой версией, не используется.
"""
import json
import os
import re
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PUB = os.path.join(ROOT, 'public')
OUT = os.path.join(ROOT, 'docs', 'art', 'GPT_ART_BACKLOG.json')

REF_GAME = 'docs/art/reference_gameplay.png'
REF_CONCEPT = 'docs/art/reference_concept.png'
REF_PORTRAIT = 'public/assets/portraits/npc/village_head/village_head_default_neutral.png'
REF_SPRITE = 'public/assets/characters/npc/thomas/thomas_base.png'
REF_BUILDING = 'docs/art/everwood_core_buildings_scale_preview.png'
REF_ICONS = 'docs/art/minimal_icons_preview.png'
REF_INTERIOR = 'docs/art/everwood_interior_preview.png'

# Файлы, сделанные Claude по прямому указанию автора (не ChatGPT). Учитываются как принятые.
CLAUDE_MADE = {
    'ui.icon.effects', 'ui.icon.weather', 'ui.icon.season', 'ui.icon.stat', 'ui.icon.interact', 'ui.icon.coin',
    'ui.quest.check', 'ui.quality', 'ui.build.toolbar_icons', 'ui.hud.menu_buttons', 'ui.emote_bubbles', 'ui.icon.markers',
}
NOT_WIRED = {'ui.icon.markers': 'лист зарегистрирован, но код его ещё не показывает'}
# Заглушки, которые лучше не рисовать: окна собираются из общих 9-slice частей.
RETIRE = {
    'ui.panel.trade': 'не рисовать: окно торговли собирается из ui.panel.parchment + ui.frame.wood_bronze (9-slice)',
    'ui.panel.shipping_report': 'не рисовать: отчёт продаж собирается из ui.panel.parchment + ui.frame.wood_bronze (9-slice)',
    'hero.male.layer.farmwear': 'проверку сменной одежды заменяет пилот Сандры (B01); слой героя — позже, P3',
    'hero.female.layer.farmwear': 'проверку сменной одежды заменяет пилот Сандры (B01); слой героя — позже, P3',
}
CLAUDE_TASK = {
    'hero.male.farm_actions': 'исходник есть: docs/art/hero_male_farm_actions_source.png — нарезка Claude (HERO_FARM_ACTIONS_SOURCE.md)',
    'hero.female.farm_actions': 'исходник есть: docs/art/hero_female_farm_actions_source.png — нарезка Claude (HERO_FARM_ACTIONS_SOURCE.md)',
}
ARCHIVED_FILES = {
    'public/assets/vegetation/seasons/tree_lifecycle.png': 'заменён tree_lifecycle_native.png (veg.tree_lifecycle)',
    'public/assets/buildings/everwood_townhall.png': 'ранняя цельная ратуша; в игре — buildings/seasonal/everwood_townhall.png (building.townhall.seasonal)',
}

# ---------------------------------------------------------------- шаблоны семейств
FAM = {
    'portrait': dict(image=[1024, 1536], frame=[1024, 1536], frames={'count': 1, 'layout': 'один кадр'}, anchor='низ по центру (512, 1536)',
                     camera='фронтальный полуреалистичный портрет по пояс/в рост, свет тёплый сверху-слева', scale='как портреты Ольдена и Томаса: тот же масштаб головы и линия низа',
                     place='окно диалога, слоты left/right', transparency='прозрачный фон, мягкий край без ореола, фильтр linear',
                     reference=[REF_PORTRAIT, 'docs/art/olden_emotions_preview.jpg', 'docs/art/thomas_emotions_preview.jpg']),
    'cg': dict(image=[1920, 1080], frame=[1920, 1080], frames={'count': 1, 'layout': 'один кадр'}, anchor='левый верх (0,0)',
               camera='кинематографический кадр 16:9, безопасная зона для текста — нижняя треть', scale='персонажи узнаваемы по портретам',
               place='сцены (VNPresenter, режим cutscene)', transparency='без прозрачности, фильтр linear',
               reference=['public/assets/cutscenes/intro/cg_arrival_female.png', REF_CONCEPT]),
    'icon16': dict(image=[16, 16], frame=[16, 16], frames={'count': 1, 'layout': 'один кадр'}, anchor='центр (8,8)',
                   camera='предмет фронтально, лёгкий 3/4', scale='занимает 12–14 px из 16', place='инвентарь, панель инструментов, награды',
                   transparency='альфа 0/255, контур 1 px #2a2233, 1–3 цвета (MINIMAL_ICONS.md); можно прислать атлас — Claude нарежет',
                   reference=[REF_ICONS, 'docs/art/MINIMAL_ICONS.md']),
    'layer': dict(image=[256, 1632], frame=[32, 48], frames={'count': 272, 'layout': 'humanoid_32x48: 8×34, строки — ANIMATION_SPEC.md §2'}, anchor='ноги (16,44) в каждом кадре',
                  camera='3/4 сверху, как игровой экран', scale='видимое тело ≈16×32 px; тайл 16×16', place='жители в мире',
                  transparency='альфа 0/255, без ореола; слой содержит только свои пиксели (MODULAR_CHARACTERS.md)',
                  reference=[REF_SPRITE, 'docs/art/references/layout_humanoid_32x48.png', 'docs/MODULAR_CHARACTERS.md']),
    'work': dict(image=[256, 192], frame=[32, 48], frames={'count': 24, 'layout': 'humanoid_work_32x48: 8×4, 6 кадров на направление, столбцы 6–7 пусты'}, anchor='ноги (16,44)',
                 camera='3/4 сверху', scale='как основной лист', place='работа жителя на месте', transparency='альфа 0/255',
                 reference=['public/assets/characters/npc/thomas/thomas_work.png', 'docs/art/thomas_animation_preview.gif']),
    'building': dict(camera='3/4 сверху, как дома Эвервуда; дверь по центру нижнего края', place='карта поселения',
                     transparency='альфа 0/255, фильтр nearest; 4 сезона — кадры слева направо (весна, лето, осень, зима), меняются растения и снег',
                     reference=[REF_BUILDING, 'docs/art/everwood_townhall_seasonal_preview.png', 'docs/EVERWOOD_CORE_BUILDINGS_ART.md']),
    'furniture': dict(camera='3/4 сверху; каждая ориентация — отдельный рисунок, без поворота пикселей', place='интерьеры',
                      transparency='альфа 0/255, фильтр nearest; кадры = состояния', reference=[REF_INTERIOR, 'public/data/furniture.json']),
    'quadruped': dict(frame=[32, 24], anchor='лапы (16,22)', camera='3/4 сверху', place='город и ферма',
                      transparency='альфа 0/255', reference=['docs/art/references/layout_quadruped_32x24.png', 'docs/ANIMALS.md']),
    'fx': dict(camera='3/4 сверху', place='мир', transparency='альфа; без постоянного шума частиц (ART_BIBLE §5)', reference=['docs/ART_BIBLE.md']),
}

PLANNED = []


def plan(id, title, purpose, path, family, batch, priority, source, **kw):
    e = {'id': id, 'title': title, 'purpose': purpose, 'path': path, 'family': family, 'batch': batch, 'priority': priority, 'source': source}
    base = dict(FAM.get(family, {}))
    base.update(kw)
    e.update(base)
    e.setdefault('status', 'missing')
    PLANNED.append(e)


EMO = ['neutral', 'happy', 'sad', 'surprised', 'angry', 'thoughtful', 'embarrassed']


def portraits(npc, folder, name, batch, prio, source, extra=()):
    for emo in EMO:
        plan(f'npc.{npc}.portrait.default.{emo}', f'{name}: портрет «{emo}»', f'Диалоги: {name}, эмоция {emo}.',
             f'public/assets/portraits/npc/{folder}/{folder}_default_{emo}.png', 'portrait', batch, prio, source,
             depends=[f'npc.{npc}.portrait.default.neutral'] if emo != 'neutral' else [])
    for key, desc in extra:
        plan(f'npc.{npc}.portrait.default.{key}', f'{name}: особый портрет «{key}»', desc,
             f'public/assets/portraits/npc/{folder}/{folder}_default_{key}.png', 'portrait', batch, 'P2', source,
             depends=[f'npc.{npc}.portrait.default.neutral'])


def resident(npc, folder, name, body, work, batch, source, outfits=('main',), extra=()):
    plan(f'char.head.{npc}', f'{name}: голова', 'Голова-лицо под шаблон тела, по утверждённому портрету.',
         f'public/assets/characters/parts/head/{folder}.png', 'layer', batch, 'P1', source, depends=[f'char.body.{body}'],
         states='все клипы шаблона; лицо и пропорции — как на портрете')
    plan(f'char.hair.{npc}', f'{name}: причёска', 'Причёска отдельным слоем (цвет — в этом же файле).',
         f'public/assets/characters/parts/hair/{folder}.png', 'layer', batch, 'P1', source, depends=[f'char.body.{body}'])
    for o in outfits:
        plan(f'char.outfit.{npc}_{o}', f'{name}: одежда «{o}»', 'Одежда с обувью, слой поверх тела.',
             f'public/assets/characters/parts/outfit/{folder}_{o}.png', 'layer', batch, 'P1', source, depends=[f'char.body.{body}'])
    for part, pid, kind, stem in (('голова', f'char.head.{npc}', 'head', folder), ('причёска', f'char.hair.{npc}', 'hair', folder),
                                  ('одежда', f'char.outfit.{npc}_{outfits[0]}', 'outfit', f'{folder}_{outfits[0]}')):
        plan(f'{pid}.work_{work}', f'{name}: {part}, рабочая поза «{work}»', f'Вариант слоя для рабочего листа char.body.{body}.work_{work}.',
             f'public/assets/characters/parts/{kind}/{stem}_work_{work}.png', 'work', batch, 'P1', source, depends=[pid, f'char.body.{body}.work_{work}'])
    portraits(npc, folder, name, batch, 'P1', source, extra)


# ---------------------------------------------------------------- B01 · Сандра — пилот модульных жителей (P0)
SRC_MOD = 'docs/MODULAR_CHARACTERS.md; docs/game_text/CAST_ART_STATUS.md; docs/game_text/residents/SANDRA.md'
plan('char.body.adult_f', 'Тело-шаблон: взрослая женщина', 'Общее тело для жительниц: все клипы humanoid_32x48, базовая нижняя одежда.',
     'public/assets/characters/parts/body/adult_f.png', 'layer', 'B01', 'P0', SRC_MOD,
     states='минимум для пилота: idle, walk, interact, sit (строки 0–7, 12–15, 24–27); остальное можно позже')
plan('char.body.adult_f.work_pour', 'Тело adult_f: рабочая поза «наливает»', 'Сандра у кофейника; потом — любая жительница за стойкой.',
     'public/assets/characters/parts/body/adult_f_work_pour.png', 'work', 'B01', 'P0', SRC_MOD, depends=['char.body.adult_f'])
for pid, t, p in (('char.head.sandra', 'голова', 'head/sandra.png'), ('char.hair.sandra', 'причёска (тёмные кудри под косынкой)', 'hair/sandra.png'),
                  ('char.outfit.sandra_cafe', 'одежда «кофейня» (закатанные рукава, фартук, полотенце на плече)', 'outfit/sandra_cafe.png')):
    plan(pid, f'Сандра: {t}', 'Слой пилота модульных жителей.', f'public/assets/characters/parts/{p}', 'layer', 'B01', 'P0', SRC_MOD, depends=['char.body.adult_f'])
    plan(f'{pid}.work_pour', f'Сандра: {t}, поза «наливает»', 'Вариант слоя на рабочем листе.',
         f'public/assets/characters/parts/{p[:-4]}_work_pour.png', 'work', 'B01', 'P0', SRC_MOD, depends=[pid, 'char.body.adult_f.work_pour'])
plan('char.hair.sandra.back', 'Сандра: кудри за спиной (задняя часть)', 'Слой под телом: волосы за спиной и плечами (MODULAR_ART_MASTER_PLAN.md §0.2).',
     'public/assets/characters/parts/hair/sandra_back.png', 'layer', 'B01', 'P0', SRC_MOD, depends=['char.body.adult_f'])
plan('char.outfit.sandra_evening', 'Сандра: одежда «вечер/праздник»', 'Проверка смены одежды без перерисовки жителя.',
     'public/assets/characters/parts/outfit/sandra_evening.png', 'layer', 'B01', 'P1', SRC_MOD, depends=['char.body.adult_f'])
portraits('sandra', 'sandra', 'Сандра', 'B01', 'P0', 'docs/game_text/residents/SANDRA.md §17',
          extra=(('tease', '«Подкол»: полуулыбка, полотенце-указка.'), ('verdict', '«Приговор»: холодный прямой взгляд.'),
                 ('sweet', '«Милаха»: мягкая улыбка.')))

# ---------------------------------------------------------------- B02 · Пролог и первый вечер (P0)
SRC_PRO = 'docs/game_text/hero/PROLOGUE.md §10; docs/game_text/AUDIT_PROLOGUE_076.md §5'
plan('npc.driver.portrait.default.neutral', 'Возница: портрет', 'Безымянный возница пролога: шляпа, трубка, лица почти не видно. Одна эмоция.',
     'public/assets/portraits/npc/driver/driver_default_neutral.png', 'portrait', 'B02', 'P0', SRC_PRO)
plan('cutscene.intro.bg.house_evening', 'Дом в первый вечер', 'Интерьер дома героя вечером: пусто, кровать под простынёй, мебель у стены под простынями, светлый прямоугольник на обоях, фонарь Ольдена.',
     'public/assets/cutscenes/intro/intro_bg_house_evening.png', 'cg', 'B02', 'P0', SRC_PRO,
     reference=['public/assets/cutscenes/common/bg_bedroom_morning.png', REF_CONCEPT],
     note='сейчас вместо него утренняя спальня, которая не совпадает с домом в игре (в игре — одна кровать)')
plan('cutscene.intro.cg.hearth', 'Очаг загорается', 'Главный кадр пролога: тёмная комната, огонь в очаге, чуть слишком ровный. Без рун, искр и магии.',
     'public/assets/cutscenes/intro/intro_cg_hearth.png', 'cg', 'B02', 'P0', SRC_PRO)
plan('furniture.hearth_stone.down', 'Каменный очаг дома героя', 'Очаг у стены фермерского дома: состояния «холодный», «горит». Очаг есть в сюжете, в доме его пока нет.',
     'public/assets/furniture/hearth_stone_down.png', 'furniture', 'B02', 'P0', SRC_PRO,
     image=[96, 48], frame=[48, 48], frames={'count': 2, 'layout': 'кадр 0 — холодный, кадр 1 — горит (без языков пламени: их рисует fx.hearth_fire)'},
     anchor='низ по центру занимаемой площади', scale='3×2 клетки, на высоте стены 3 тайла', states='down; огонь — отдельный эффект',
     depends=['fx.hearth_fire'])
plan('fx.hearth_fire', 'Огонь очага', 'Язычки пламени поверх очага, цикл.', 'public/assets/fx/hearth_fire.png', 'fx', 'B02', 'P0', SRC_PRO,
     image=[128, 32], frame=[32, 32], frames={'count': 4, 'layout': '4 кадра цикла слева направо'}, anchor='низ по центру (16,32)',
     scale='вписан в топку furniture.hearth_stone', states='цикл 6 fps', note='тот же огонь — для камина Арденов и горна кузни')
for iid, t, d in (('item.olden_lantern', 'Фонарь Ольдена', 'латунный ратушный фонарь'), ('item.food_sandra_pie', 'Пирог Сандры', 'пирог с решёткой на клетчатом полотенце'),
                  ('item.food_goat_milk', 'Козье молоко', 'бутылка с пробкой'), ('item.food_goat_cheese', 'Козий сыр', 'кусок сыра в бумаге')):
    pass  # уже зарегистрированы как заглушки — статус берётся из assets.json
plan('decor.sheeted_furniture', 'Мебель под простынями', 'Стоит в доме в первый вечер: текст говорит о мебели у стены, а в игре пустой пол.',
     'public/assets/decor/sheeted_furniture.png', 'furniture', 'B02', 'P0', SRC_PRO, image=[48, 32], frame=[48, 32], frames={'count': 1, 'layout': 'один кадр'},
     anchor='низ по центру', scale='3×1 клетки, высота 2 клетки', reference=['docs/art/references/game_farmhouse_evening.png', REF_INTERIOR])
plan('decor.wall_mark', 'След на обоях / фотография', 'Кадр 0 — светлый прямоугольник и гвоздь; кадр 1 — фотография в простой раме (после выбора «Повесить»).',
     'public/assets/decor/wall_mark.png', 'furniture', 'B02', 'P0', SRC_PRO, image=[32, 16], frame=[16, 16], frames={'count': 2, 'layout': 'состояния слева направо'},
     anchor='центр', scale='1 клетка на стене', reference=['docs/art/references/game_farmhouse_evening.png'])
plan('cutscene.intro.cg.town_from_cart', 'Город из повозки', 'Панорама на закате: собаки за повозкой, Сандра на крыльце, занавеска салона, Селин у мольберта и Фарис в окне, Виола у ставен, Лекс с лютней, Томас встаёт, Дамиан с поднятой ладонью.',
     'public/assets/cutscenes/intro/intro_cg_town_from_cart.png', 'cg', 'B02', 'P1', SRC_PRO, depends=['B03'])

# ---------------------------------------------------------------- B03 · Новые жители на шаблонах (P1)
SRC_CAST = 'docs/game_text/CAST_ART_STATUS.md; docs/game_text/residents/*.md'
plan('char.body.adult_m', 'Тело-шаблон: взрослый мужчина', 'Общее тело для жителей: все клипы humanoid_32x48.',
     'public/assets/characters/parts/body/adult_m.png', 'layer', 'B03', 'P1', SRC_MOD, depends=['B01'])
for body, pose, who in (('adult_m', 'hammer', 'Дамиан у наковальни'), ('adult_m', 'show', 'Ренар показывает товар'), ('adult_m', 'gesture', 'Лекс объявляет'),
                        ('adult_f', 'write', 'Виола пишет'), ('adult_f', 'brush', 'Тиана работает щёткой и ножницами')):
    plan(f'char.body.{body}.work_{pose}', f'Тело {body}: поза «{pose}»', f'Общая рабочая поза ({who}); подходит и другим жителям.',
         f'public/assets/characters/parts/body/{body}_work_{pose}.png', 'work', 'B03', 'P1', SRC_MOD, depends=[f'char.body.{body}'])
resident('tiana', 'tiana', 'Тиана', 'adult_f', 'brush', 'B03', SRC_CAST + '; TIANA.md',
         extra=(('floor', '«В пол»: взгляд вниз.'), ('mirror', '«В зеркало».'), ('eyes', '«В глаза» (редкий).'), ('panic', '«Паника».')))
resident('damian', 'damian', 'Дамиан', 'adult_m', 'hammer', 'B03', SRC_CAST + '; DAMIAN.md', extra=(('fire', '«У огня»: свет снизу, не щурится. 🔒 отблеск огня в глазах — очень слабо.'),))
resident('lex', 'lex', 'Лекс', 'adult_m', 'gesture', 'B03', SRC_CAST + '; LEX.md', extra=(('quiet', '«Тихий»: без улыбки.'),))
resident('viola', 'viola', 'Виола', 'adult_f', 'write', 'B03', SRC_CAST + '; VIOLA.md', extra=(('no_glasses', '«Без очков» (редкий).'), ('folder', '«Папка у лица».')))
resident('renar', 'renar', 'Ренар', 'adult_m', 'show', 'B03', SRC_CAST + '; RENAR.md', extra=(('dog', '«С собакой»: мягкое лицо.'),))
for acc, t in (('glasses_thin', 'очки в тонкой оправе (Виола)'), ('pencil_ear', 'красный карандаш за ухом (Виола)'), ('scissors_belt', 'ножницы на поясе (Тиана)'),
               ('scarf_lex', 'шарф (Лекс)'), ('gloves_renar', 'перчатки и кольцо с совой (Ренар)'), ('towel_shoulder', 'полотенце на плече (Сандра)')):
    plan(f'char.acc.{acc}', f'Аксессуар: {t}', 'Необязательный слой поверх причёски; переиспользуется другими жителями.',
         f'public/assets/characters/parts/acc/{acc}.png', 'layer', 'B03', 'P2', SRC_MOD)

# ---------------------------------------------------------------- B04 · Животные — шаблон и пилот (P1)
SRC_ANI = 'docs/ANIMALS.md; docs/game_text/CAST_ART_STATUS.md; docs/game_text/world/SMALL_EVENTS.md'
QUAD = dict(image=[256, 408], frames={'count': 'по раскладке', 'layout': 'quadruped_32x24: 8 столбцов × 17 строк — схема docs/art/references/layout_quadruped_32x24.png'},
            scale='собака средняя ≈ 20×14 px (по колено герою), большая ≈ 24×16, маленькая ≈ 16×11; коза ≈ 22×16',
            states='idle, walk, run, sit, lie, sleep, eat, drink, react; влево — зеркало вправо, если окрас симметричен')
plan('animal.dog.body_large', 'Собака, крупная (Дебет)', 'Большой лохматый серый пёс Ренара.', 'public/assets/characters/animals/dog/dog_large_debet.png', 'quadruped', 'B04', 'P1', SRC_ANI, **QUAD)
plan('animal.dog.body_medium', 'Собака, средняя (Кредит)', 'Рыжая собака Ренара — эталон семейства собак.', 'public/assets/characters/animals/dog/dog_medium_kredit.png', 'quadruped', 'B04', 'P1', SRC_ANI, **QUAD)
plan('animal.dog.body_small', 'Собака, маленькая (Удача)', 'Маленькая вредная, хромает: свой силуэт, строка walk с хромотой.', 'public/assets/characters/animals/dog/dog_small_udacha.png', 'quadruped', 'B04', 'P1', SRC_ANI, **QUAD)
plan('animal.dog.collar_note', 'Ошейник с запиской', 'Слой поверх собаки любого размера (3 строки размеров в одном листе).', 'public/assets/characters/animals/dog/dog_collar_note.png', 'quadruped', 'B04', 'P1', SRC_ANI,
     image=[256, 408], frames={'count': 'по раскладке', 'layout': 'как у тела; три варианта размера — три файла _large/_medium/_small, если ошейник смещается'})
plan('animal.goat.body', 'Коза Указ', 'Белая коза Тильды с рыжим пятном, одна нога короче; строка eat = «жуёт объявление».', 'public/assets/characters/animals/goat/goat_ukaz.png', 'quadruped', 'B04', 'P1', SRC_ANI, **QUAD)
for bid, t, size, n in (('sparrow', 'Воробей', [8, 8], 3), ('gull', 'Чайка (силуэт в небе)', [12, 8], 2), ('kingfisher', 'Зимородок', [12, 8], 4)):
    plan(f'fx.bird.{bid}', t, 'Птица-эффект, не житель (ANIMALS.md §2).', f'public/assets/fx/bird_{bid}.png', 'fx', 'B04', 'P1' if bid != 'gull' else 'P2', SRC_ANI,
         image=[size[0] * n, size[1]], frame=size, frames={'count': n, 'layout': 'кадры слева направо'}, anchor='центр', scale=f'{size[0]}×{size[1]} px', states='сидит/клюёт/взлёт или полёт/нырок')

# ---------------------------------------------------------------- B05 · Здания центра Эвервуда (P1)
SRC_TOWN = 'docs/EVERWOOD_TOWN_AND_STORY_PLAN.md; docs/game_text/world/CAFE_UPGRADES.md; docs/game_text/residents/*.md'
for bid, t, w, h, who in (
        ('cafe_sun', 'Кофейня «Солнце» (Сандра)', 112, 112, 'синяя вывеска, большое окно, столики у входа, пар из трубы; тёплая, шумная'),
        ('salon', 'Салон Тианы', 80, 96, 'узкий, занавеска на окне, зеркальная вывеска; прячется в переулке'),
        ('bar_bell', 'Бар «Колокольчик» (Лекс)', 112, 112, 'колокольчик над дверью, афиши, ступеньки, маленькая сцена у стены'),
        ('forge', 'Кузня Дамиана у развилки', 112, 96, 'каменная, открытый навес, горн, наковальня под навесом, квадратные гвозди'),
        ('renar_yard', 'Торговый двор Ренара', 160, 128, 'двор с воротами, склад, мешки, телега, будка собак; новое дерево среди старого'),
        ('station', 'Станция дилижанса', 128, 80, 'навес, скамейка, доска расписания с закрашенной строкой'),
        ('house_tilda', 'Дом Тильды', 80, 80, 'маленький, кресло-качалка на крыльце, огород, загон козы'),
        ('house_olden', 'Дом Ольдена', 80, 96, 'строгий, ровный забор, нет ни одного лишнего предмета')):
    plan(f'building.{bid}.seasonal', t, f'{who}. Уникальный силуэт и материалы; общие только технические части (окна-свет, вывеска-якорь, празднич. якоря).',
         f'public/assets/buildings/{bid}_seasonal.png', 'building', 'B05', 'P1', SRC_TOWN,
         image=[w * 4, h], frame=[w, h], frames={'count': 4, 'layout': 'весна, лето, осень, зима слева направо'}, anchor='низ по центру (дверь по центру нижнего края)',
         scale=f'{w // 16}×{h // 16} тайлов', states='4 сезона; ночью свет окон — light.window_glow по точкам в данных')
    plan(f'building.{bid}.unlit', f'{t}: окна без света', 'Тот же рисунок с тёмными окнами (как house_thomas.unlit).',
         f'public/assets/buildings/{bid}_unlit.png', 'building', 'B05', 'P2', SRC_TOWN, image=[w * 4, h], frame=[w, h],
         frames={'count': 4, 'layout': 'как .seasonal'}, anchor='как .seasonal', scale=f'{w // 16}×{h // 16} тайлов', depends=[f'building.{bid}.seasonal'])
plan('building.kit.construction', 'Стройка: общие стадии', 'Наложение «подготовка — фундамент — материалы — стены — крыша без черепицы» для участков 80, 112, 160 px.',
     'public/assets/buildings/kit_construction.png', 'building', 'B05', 'P2', 'docs/game_text/world/CAFE_UPGRADES.md; SettlementSystem (стадии участков)',
     image=[352, 640], frame=[352, 128], frames={'count': 5, 'layout': '5 строк стадий; в строке три размера участка 80/112/160 px'}, anchor='низ по центру', scale='по участку')
plan('building.kit.parts', 'Детали фасадов', 'Сменные детали поверх уникальных зданий: вывески (пустые), ящики для цветов, навесы 3 цвета, фонари на кронштейне, ставни открыто/закрыто, дымоход с дымом.',
     'public/assets/buildings/kit_parts.png', 'building', 'B05', 'P2', 'запрос автора: модульная архитектура зданий', image=[256, 128], frame=[16, 16],
     frames={'count': 'атлас', 'layout': 'сетка 16×16, детали 1–3 клетки; таблица — batches/B05_town_buildings.md'}, anchor='по детали')

# ---------------------------------------------------------------- B06 · Интерьеры и мебель (P1)
SRC_INT = 'docs/game_text/world/CAFE_UPGRADES.md; docs/game_text/world/HOME_LIFE.md; public/data/furniture.json'
plan('tiles.interior.v2', 'Интерьер: стены и проёмы, расширение', 'Кирпич, камень, брус, плинтусы, дверные и оконные проёмы, лестница вверх/вниз. Номера старых тайлов не меняются: новые — в новых строках.',
     'public/assets/tiles/interior_v2.png', 'furniture', 'B06', 'P1', SRC_INT, image=[256, 128], frame=[16, 16], frames={'count': 128, 'layout': 'сетка 16×8; строки 0–3 = tiles.interior без изменений'},
     anchor='левый верх тайла', scale='тайл 16×16, стена 3 тайла')
for fid, t, w, h, st in (
        ('floor.tile_terracotta', 'Пол: терракотовая плитка (кофейня)', 32, 32, 'бесшовно'), ('floor.stone_rough', 'Пол: грубый камень (кузня)', 32, 32, 'бесшовно'),
        ('wall.brick_warm', 'Стена: кирпич (кофейня, бар)', 32, 48, 'полоса'), ('wall.stone_forge', 'Стена: закопчённый камень (кузня)', 32, 48, 'полоса'),
        ('wall.paper_stripe', 'Стена: полосатые обои (салон)', 32, 48, 'полоса')):
    plan(fid, t, 'Покрытие для зон type=room (WorldLayers).', f'public/assets/tiles/{fid.replace(".", "_")}.png', 'furniture', 'B06', 'P1', SRC_INT,
         image=[w, h], frame=[w, h], frames={'count': 1, 'layout': st}, anchor='левый верх', scale='повторяется по комнате')
for fid, t, w, h, frames, dirs in (
        ('cafe_counter', 'Стойка кофейни', 64, 32, 'пусто / с чашками', 'down'), ('coffee_machine', 'Кофейный аппарат (медь)', 32, 32, 'выкл / пар ×2', 'down'),
        ('cafe_display', 'Витрина с выпечкой', 48, 32, 'полная / пустая', 'down'), ('cafe_table_round', 'Столик кофейни', 32, 32, '1', 'down'),
        ('cafe_chair', 'Стул кофейни', 16, 32, '1', 'down,up,left,right'), ('forge_anvil', 'Наковальня', 32, 32, '1', 'down,left'),
        ('forge_furnace', 'Горн', 48, 48, 'холодный / горит (огонь — fx.hearth_fire)', 'down'), ('forge_rack', 'Стойка с инструментом', 32, 48, '1', 'down'),
        ('salon_chair', 'Кресло салона', 32, 32, '1', 'down,left,right'), ('salon_mirror', 'Зеркало салона (на стене)', 32, 48, 'обычное / лицом к стене', 'down'),
        ('archive_shelf', 'Архивный шкаф ратуши', 48, 48, 'закрыт / открыт', 'down'), ('desk_clerk', 'Стол писаря', 48, 32, 'пустой / с книгой', 'down,left'),
        ('crate_stack', 'Ящики и мешки (склад)', 32, 32, '3 варианта', 'down'), ('scales', 'Весы', 16, 32, '1', 'down'),
        ('stage_small', 'Маленькая сцена бара', 64, 32, '1', 'down'), ('bar_counter', 'Стойка бара', 64, 32, 'пусто / с кружками', 'down')):
    plan(f'furniture.{fid}', t, 'Мебель-семейство: переиспользуется в нескольких зданиях.', f'public/assets/furniture/{fid}_<dir>.png', 'furniture', 'B06', 'P1', SRC_INT,
         image=[w * (2 if '/' in frames else 1), h], frame=[w, h], frames={'count': frames, 'layout': 'кадры = состояния слева направо'},
         anchor='низ по центру занимаемой площади', scale=f'{w // 16}×{max(1, (h - 16) // 16)} клетки', states=f'ориентации: {dirs}')

# ---------------------------------------------------------------- B07 · Сюжетные предметы и иконки (P1)
SRC_ITEMS = 'docs/MAIN_STORY.md §1; docs/game_text/hero/FIRST_DAYS.md §7; docs/game_text/story/LINE_A.md'
for iid, t in (('photo_porch', 'Фотография крыльца (рука в рукаве с колосками)'), ('watch_matias', 'Часы деда Матиаса'), ('letter_olden', 'Письмо Ольдена'),
               ('note_sandra', 'Записка Сандры'), ('key_attic', 'Ключ с биркой «Чердак»'), ('seeds_white_pea', 'Пакетик «Горох белый, поздний»'),
               ('letter_mom', 'Письмо мамы (лист в клетку)'), ('notebook_elma', 'Огородная тетрадь Эльмы'), ('diary_elma', 'Дневник Эльмы'),
               ('will_olden', 'Конверт «Вскрыть после меня»'), ('envelope_pelya', 'Конверт Пельи с печатью и фиалкой'), ('coins_pouch', 'Мешочек монет из ящика продажи')):
    plan(f'item.story.{iid}', t, 'Иконка сюжетного предмета (атлас — Claude нарежет).', f'public/assets/items/story/{iid}.png', 'icon16', 'B07', 'P1', SRC_ITEMS)
plan('cutscene.item.watch_matias.closeup', 'Часы Матиаса крупно', 'Открытая крышка, гравировка «Ждать — тоже дело» (только по сюжету линии A).',
     'public/assets/cutscenes/items/watch_matias_closeup.png', 'cg', 'B07', 'P2', 'docs/MAIN_STORY.md §1; LINE_A.md 🎨 6', image=[1024, 1024], frame=[1024, 1024])
plan('cutscene.item.photo_porch.closeup', 'Фотография крупно', 'Крыльцо, синяя дверь, на краю обрезанная рука в рукаве с колосками.',
     'public/assets/cutscenes/items/photo_porch_closeup.png', 'cg', 'B07', 'P1', SRC_ITEMS, image=[1024, 768], frame=[1024, 768])

# ---------------------------------------------------------------- B08 · Иллюстрации линий A и B (P2)
for n, t in enumerate(['Архив: стул, свеча, обложка с корнем, Виола у полки', 'Вечер фонарей: Ольден у ручья с фонарём', 'Тильда в кресле-качалке, часы на стене',
                       'Книга участков с голубой руной', 'Люк и погреб Эльмы, тетрадь', 'Лупа Фариса над крышкой часов', 'Стол у очага: фото, часы, тетрадь',
                       'Ночь в архиве: Ольден при свече, конверт', 'Площадь в тумане, жители с фонарями у опушки', 'Уступ ночью, дождь, фонарь у корня',
                       'Страница Эльмы с карандашной правкой', 'Тихие проводы у ратуши', 'Тихий день: закрытые ставни, Удача у ратуши', 'Обряд: девять камней, четыре света',
                       'Ольден у ворот на рассвете («Вернуть»)', 'Ольден у ворот с пером и чернильницей (kept)'], 1):
    plan(f'cutscene.lineA.{n:02d}', f'Линия A · {t}', 'Ключевой кадр — рисуется индивидуально.', f'public/assets/cutscenes/line_a/line_a_{n:02d}.png', 'cg', 'B08', 'P2', 'docs/game_text/story/LINE_A.md §12')
plan('npc.village_head.portrait.default.gaze', 'Ольден: «долгий взгляд»', 'Очки сняты, долгий взгляд (LINE_A 🎨 8).', 'public/assets/portraits/npc/village_head/village_head_default_gaze.png', 'portrait', 'B08', 'P2', 'docs/game_text/story/LINE_A.md §12')
for n, t in enumerate(['Площадь утром: Селин у мольберта, Фарис замер с ящиком', 'Фарис за деревом, Селин «рисует забор»', 'Мастерская вечером: письмо с вензелем «Л»',
                       'Альбом: шаржи и ныряющая синяя птица', 'Письмо из столичной мастерской', 'Салфетка с птицей в рамке', 'Выставка на площади и в галерее «Ленц»',
                       'Мольберт под мешковиной', 'Станция: дилижанс, Фарис на ступеньке', 'Мастерская у западной дороги', 'Клятвы зимой на площади', 'Клеймо «Ф.»/«С.»'], 1):
    plan(f'cutscene.lineB.{n:02d}', f'Линия B · {t}', 'Ключевой кадр — рисуется индивидуально.', f'public/assets/cutscenes/line_b/line_b_{n:02d}.png', 'cg', 'B08', 'P2', 'docs/game_text/story/LINE_B.md §14')

# ---------------------------------------------------------------- B09 · Праздники (P2)
SRC_FEST = 'docs/game_text/world/FESTIVALS.md'
for fid, t in (('kingfisher_day', 'День зимородка: синие и белые флажки, камышовый манок, синие ленты'), ('harvest_fair', 'Ярмарка урожая: витрина 9 слотов, арка, медные ленты, серебряная тыква'),
               ('exhibition', 'Выставка: рамы и верёвки, белые навесы, афиша'), ('soup_day', 'День супа: большой котёл, ложка в рост Сандры, миски'),
               ('lanterns', 'Вечер фонарей: фонарь-взлёт, небо с огнями'), ('roots_night', 'Ночь корней: огоньки в лесу, амулеты, корона из листьев'),
               ('book_day', 'День книги общины: весы с камешками, торт'), ('winter_market', 'Зимний рынок: прилавки в снегу, сундуки Ирвина'),
               ('winter_bonfire', 'Зимний костёр: большой костёр в снегу, свёртки подарков')):
    plan(f'decor.festival.{fid}', t, 'Набор временного оформления поверх площади (EventSystem: decorations, якорь к зданию или точка).',
         f'public/assets/decor/festival/{fid}.png', 'fx', 'B09', 'P2', SRC_FEST, image=[256, 128], frame=[16, 16],
         frames={'count': 'атлас', 'layout': 'атлас деталей; общие гирлянды/флажки — в decor.festival_bunting'}, anchor='низ по центру детали',
         reference=['docs/art/everwood_festival_decor_preview.png', 'docs/EVERWOOD_FESTIVAL_ART.md'])

# ---------------------------------------------------------------- B10 · Домашняя жизнь (P2)
SRC_HOME = 'docs/game_text/world/HOME_LIFE.md §15'
for pid, t in (('thomas', 'весы и ящик опытов'), ('sandra', 'кофеварка и подсолнух'), ('damian', 'кованая полка и кочерга'), ('irvin', 'мольберт и сундук с совой'),
               ('renar', 'три миски и синяя вывеска'), ('viola', 'шкаф с папками и красный карандаш'), ('lex', 'лютня, барабан, колокольчик'),
               ('tiana', 'ножницы с синей ниткой, зеркало лицом к стене')):
    plan(f'furniture.home.{pid}', f'Вещи партнёра в доме: {t}', 'Переезд партнёра в дом героя: 3–4 предмета мебели/декора.',
         f'public/assets/furniture/home/{pid}_set.png', 'furniture', 'B10', 'P2', SRC_HOME, image=[192, 48], frame=[48, 48],
         frames={'count': 4, 'layout': 'до 4 предметов, каждый — отдельный объект мебели с ориентацией down'}, anchor='низ по центру')
    plan(f'npc.{pid}.portrait.default.home_morning', f'Портрет «утро дома»: {pid}', 'Мягкий, растрёпанный — одна новая эмоция партнёра.',
         f'public/assets/portraits/npc/{pid}/{pid}_default_home_morning.png', 'portrait', 'B10', 'P2', SRC_HOME, depends=[f'npc.{pid}.portrait.default.neutral'])

# ---------------------------------------------------------------- B11 · Второстепенные и прошлое (P2)
SRC_SEC = 'docs/game_text/CAST_ART_STATUS.md'
plan('char.body.elder', 'Тело-шаблон: пожилой человек', 'Сутулость, медленная ходьба — Тильда и будущие старики.', 'public/assets/characters/parts/body/elder.png', 'layer', 'B11', 'P2', SRC_SEC, depends=['B01'])
plan('char.body.child', 'Тело-шаблон: ребёнок', 'Тим и будущие дети героя (HOME_LIFE, дети ⬜).', 'public/assets/characters/parts/body/child.png', 'layer', 'B11', 'P2', SRC_SEC,
     image=[256, 1632], frame=[32, 48], anchor='ноги (16,44)', scale='видимое тело ≈12×22 px', depends=['B01'])
plan('char.body.elder.work_stir', 'Тело elder: поза «мешает суп»', 'Тильда у котла; общая поза для пожилых жителей.',
     'public/assets/characters/parts/body/elder_work_stir.png', 'work', 'B11', 'P2', SRC_SEC, depends=['char.body.elder'])
resident('tilda', 'tilda', 'Тильда', 'elder', 'stir', 'B11', SRC_SEC + '; SMALL_EVENTS.md')
plan('char.head.tim', 'Тим: голова', 'Веснушки.', 'public/assets/characters/parts/head/tim.png', 'layer', 'B11', 'P2', SRC_SEC, depends=['char.body.child'])
plan('char.outfit.tim_main', 'Тим: одежда', 'Коленки в земле.', 'public/assets/characters/parts/outfit/tim_main.png', 'layer', 'B11', 'P2', SRC_SEC, depends=['char.body.child'])
plan('npc.elma_young.portrait.default.neutral', 'Эльма в молодости', 'Для финальных сцен линии A, в стиле больших портретов.', 'public/assets/portraits/npc/elma/elma_young_default_neutral.png', 'portrait', 'B11', 'P2', 'docs/MAIN_STORY.md §1')
plan('cutscene.memory.matias', 'Воспоминание: Матиас за столом с часами', 'Усы, лупа, стол часовщика.', 'public/assets/cutscenes/memory/matias.png', 'cg', 'B11', 'P2', SRC_SEC)
plan('npc.marta.portrait.default.neutral', 'Марта (жена Томаса)', 'Появляется только по линии C.', 'public/assets/portraits/npc/marta/marta_default_neutral.png', 'portrait', 'B11', 'P3', SRC_SEC, status='standard_only')

# ---------------------------------------------------------------- B12 · Стандарты будущих систем (P3, ChatGPT пока не рисует)
for sid, t, why in (
        ('std.fishing', 'Рыбалка: удочки ×3, поплавок, наживки, атлас рыб 16×16, клип `fish` (заброс, ожидание, подсечка), леска, круги и всплеск', 'механики рыбалки ещё нет'),
        ('std.magic_vfx', 'Магия: свечение, частицы, круги, ауры, защита — модули поверх fx.spell.*; школы — по цвету (ART_BIBLE §5)', 'школы и заклинания кроме бытовых не утверждены'),
        ('std.combat', 'Бой: клипы attack, guard, dodge, hit (без травм), иконки экипировки, интерфейс боя', 'боевой системы ещё нет'),
        ('std.dungeon', 'Подземелье (LINE_G, 666 этажей): тайлы пола/стен, арки, руины, кристаллы, механизмы', 'линия G не написана живым текстом'),
        ('std.creatures', 'Существа: Страж (босс), Дамиан истинный — только по сюжету', '🔒 тайна, нельзя показывать раньше времени'),
        ('std.livestock', 'Скот: коровы, овцы, свиньи, куры, утки, кролики, лошади — шаблоны large_48x32 и small_16x16', 'животноводства ещё нет'),
        ('std.cat', 'Кошка (small_16x16)', 'в сюжете кошек пока нет')):
    plan(sid, t, f'Только стандарт в MODULAR_ART_MASTER_PLAN.md. Не заказывать: {why}.', '—', 'standard', 'B12', 'P3', 'docs/GAME_EVOLUTION_ARCHITECTURE.md', status='standard_only')


# ---------------------------------------------------------------- сборка
def load_registered():
    data = json.load(open(os.path.join(PUB, 'data', 'assets.json'), encoding='utf-8'))
    out = []
    for a in data['assets']:
        exists = os.path.exists(os.path.join(PUB, a['path']))
        e = {
            'id': a['id'], 'title': a['purpose'].split('.')[0][:90], 'purpose': a['purpose'], 'path': 'public/' + a['path'], 'family': a['category'],
            'image': [a['width'], a['height']], 'frame': [a['frameWidth'], a['frameHeight']],
            'frames': {'count': a['frames'], 'layout': a.get('layout', 'лента слева направо, затем вниз')},
            'anchor': a['anchor'], 'priority': a['priority'], 'seasonal': bool(a.get('seasonal')), 'filter': a['filter'],
            'source': 'public/data/assets.json',
        }
        if not exists:
            e['status'] = 'placeholder'
            m = re.search(r'\b(B\d\d)\b', a['purpose'])
            e['batch'] = m.group(1) if m else ('B02' if a['id'].startswith('item.') else ('—' if a['id'] in RETIRE else 'Claude'))
            if a['id'] in RETIRE:
                e['note'] = RETIRE[a['id']]
                e['priority'] = 'P3'
            if a['id'] in CLAUDE_TASK:
                e['note'] = CLAUDE_TASK[a['id']]
            if a['id'].startswith('item.'):
                e.update(FAM['icon16'])
                e['image'] = [a['width'], a['height']]
        else:
            e['status'] = 'approved'
            e['origin'] = 'claude (по указанию автора 25.12, MINIMAL_ICONS.md)' if a['id'] in CLAUDE_MADE else 'chatgpt'
            if a['id'] in NOT_WIRED:
                e['note'] = NOT_WIRED[a['id']]
        out.append(e)
    reg_paths = {os.path.normpath(os.path.join(PUB, a['path'])) for a in data['assets']}
    return out, reg_paths


def unregistered(reg_paths):
    out = []
    for r, _, fs in os.walk(os.path.join(PUB, 'assets')):
        for f in sorted(fs):
            p = os.path.normpath(os.path.join(r, f))
            if p in reg_paths:
                continue
            rel = os.path.relpath(p, ROOT)
            e = {'id': 'file:' + rel, 'path': rel, 'source': 'файл без записи в assets.json'}
            if rel in ARCHIVED_FILES:
                e.update(status='archived', note=ARCHIVED_FILES[rel])
            elif f.endswith('_detailed.png'):
                e.update(status='archived', note='детальный оригинал, заменён минималистичной версией 0.7.5 (сохранён для истории)')
            else:
                note = 'готово, не встроено: зарегистрировать в assets.json и подключить в данных (работа Claude)'
                if '/items/item_food_' in rel:
                    note = 'иконка блюда готова; блюда нет в items.json — добавить вместе с рецептами'
                elif '_2_overlay' in rel:
                    note = 'слой улучшенного инструмента в руках; иконки tool.*_2 есть — подключить к ToolUpgradeSystem'
                elif 'everwood_townhall.png' in rel:
                    note = 'цельная ратуша без сезонов; в игре используется building.townhall.seasonal — проверить и архивировать или использовать'
                e.update(status='ready_not_integrated', batch='Claude', note=note)
            out.append(e)
    return out


def main():
    reg, reg_paths = load_registered()
    files = unregistered(reg_paths)
    reg_ids = {e['id'] for e in reg}
    planned = [p for p in PLANNED if p['id'] not in reg_ids]
    items = reg + files + planned
    for e in items:
        e.setdefault('batch', '—')
    counts = {}
    for e in items:
        counts[e['status']] = counts.get(e['status'], 0) + 1
    by_batch = {}
    for e in items:
        if e['status'] in ('missing', 'placeholder') and e['batch'] not in ('—', 'Claude'):
            by_batch.setdefault(e['batch'], {'P0': 0, 'P1': 0, 'P2': 0, 'P3': 0})
            by_batch[e['batch']][e['priority']] += 1
    doc = {
        'version': 1,
        'generated': str(date.today()),
        'generator': 'tools/art/build_backlog.py',
        'statuses': {
            'approved': 'готово и утверждено, встроено в игру',
            'ready_not_integrated': 'файл есть, в игре не используется — работа Claude',
            'placeholder': 'место в игре есть, показывается техническая заглушка',
            'missing': 'нужно по сюжету или механике, ещё не зарегистрировано',
            'standard_only': 'только стандарт; механики нет — ChatGPT не рисует',
            'archived': 'заменено, не используется',
        },
        'fields': ['id', 'title', 'purpose', 'path', 'image', 'frame', 'frames', 'anchor', 'camera', 'scale', 'place', 'states', 'reference', 'transparency', 'priority', 'depends', 'batch', 'status', 'source'],
        'summary': {'total': len(items), 'by_status': counts, 'to_draw_by_batch': dict(sorted(by_batch.items()))},
        'assets': items,
    }
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(json.dumps(doc['summary'], ensure_ascii=False))


if __name__ == '__main__':
    main()
