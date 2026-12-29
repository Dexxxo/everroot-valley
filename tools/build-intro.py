#!/usr/bin/env python3
"""Собирает public/data/cutscenes/intro.json из текста пролога (docs/game_text/hero/PROLOGUE.md).

Повторяемо: python3 tools/build-intro.py
Голоса и тайны — по docs/game_text/world/PAIR_BACKGROUND.md §0 (у Ольдена нет «!» и «не знаю»).
"""
import json
import os

OLDEN = 'npc.village_head'
THOMAS = 'npc.thomas'
DRIVER = 'cutscene.driver'
THOUGHT = 'hero.thought'
LETTER = 'cutscene.letter'
NOTE = 'cutscene.note_sandra'

steps = []


def add(*xs):
    steps.extend(xs)


def clean(text):
    # Ремарки «*(пауза)*» из сценария показываем просто в скобках.
    return text.replace('*(', '(').replace(')*', ')')


def N(text):
    return {'op': 'narrate', 'text': clean(text)}


def S(ch, text, emo=None):
    s = {'op': 'say', 'character': ch, 'text': clean(text)}
    if emo:
        s['emotion'] = emo
    return s


def T(text):
    return {'op': 'say', 'character': THOUGHT, 'text': clean(text)}


def L(name):
    return {'op': 'label', 'name': name}


def G(label):
    return {'op': 'goto', 'label': label}


def IF(cond, goto, els=None):
    s = {'op': 'if', 'condition': cond, 'goto': goto}
    if els:
        s['else'] = els
    return s


def flag(k, v=True):
    return {'set': k, 'value': v}


def rel(stat, d, to=OLDEN):
    return {'relationship': {'to': to, 'stat': stat, 'delta': d}}


def mem(summary, tags, owner=OLDEN, importance=0.6, valence=0.4):
    return {'memory': {'owner': owner, 'type': 'first_impression', 'summary': summary, 'importance': importance, 'valence': valence, 'tags': tags}}


def EFF(*effects):
    return {'op': 'effects', 'effects': list(effects)}


def opt(text, goto=None, effects=None, cond=None):
    o = {'text': text}
    if effects:
        o['effects'] = effects
    if goto:
        o['goto'] = goto
    if cond:
        o['condition'] = cond
    return o


def CH(prompt, *options):
    c = {'op': 'choice', 'options': list(options)}
    if prompt:
        c['prompt'] = prompt
    return c


def F(k, **kw):
    c = {'flag': k}
    c.update(kw)
    return c


def NOT(c):
    return {'not': c}


def ACT(a):
    return {'var': 'player.favoriteActivity', 'equals': a}


# ---------------------------------------------------------------- 0.7.14: пролог v2 — коротко, живо, без чёрного экрана
# Автор, 29.12: «пролог длится три года, Ольден скучный и мрачный, точки и паузы убивают, чёрный экран».
# Полный старый текст — docs/game_text/hero/PROLOGUE.md (остаётся как библия: детали уходят в первые дни).
add(
    {'op': 'background', 'asset': 'cutscene.intro.bg.road', 'transition': 'cut'},
    {'op': 'music', 'asset': 'music.intro', 'fade': 2500},
    {'op': 'sfx', 'asset': 'sfx.cart'},
    N('Месяц назад не стало бабушки Эльмы. А через две недели пришло письмо из долины, о которой она почти никогда не рассказывала.'),
    S(LETTER, '{player.name}, западный участок в долине Эвервуд записан за Эльмой, и по её воле теперь он ваш. Дом цел, крыша держит, колодец чистый. Земля заросла, но это поправимо.\n\nКлюч под серым камнем с белой полосой, у крыльца.\n\nЗемля ждёт.\nОльден, староста Эвервуда'),
    N('Мама сказала: «Продай». А ты {g:купил|купила} билет до Валемонта и {g:сел|села} в почтовую повозку.'),
    EFF(flag('letter.olden_inheritance.read')),
    S(DRIVER, 'Проснул{g:ся|ась}? Вовремя! Сейчас перевал, а с перевала видно всю долину. Я всегда бужу тех, кто едет впервые, такое проспать просто нечестно.', 'happy'),
    CH('Что ответить?',
       opt('Спасибо, что разбудили!', 'cart_a1', [flag('intro.driver_tone', 'soft')]),
       opt('Я везу бабушкин половник. Это пока всё моё хозяйство.', 'cart_a2', [flag('intro.driver_tone', 'joke')]),
       opt('Расскажите про долину.', 'cart_a3', [flag('intro.driver_tone', 'honest'), flag('topic.valley')])),
    L('cart_a1'), S(DRIVER, 'Вот и правильно! Один у меня проспал, проснулся у ворот и спрашивает: «А где горы?» А горы сзади. Они всегда сзади, если проспать.'), G('pass'),
    L('cart_a2'), S(DRIVER, 'Половник — это серьёзно! Без половника в деревню даже не пускают, так что ты {g:готов|готова} лучше многих.', 'happy'), G('pass'),
    L('cart_a3'), S(DRIVER, 'Маленькая и тёплая. Кофе и пироги у Сандры, семена у Томаса, а за всем следит староста Ольден. Он сухой, как бумага, но ты не пугайся: человек он хороший.'),
    L('pass'),
    {'op': 'illustration', 'asset': 'cutscene.intro.cg.arrival.{player.heroKey}', 'transition': 'dissolve', 'duration': 1200},
    N('Внизу лежала долина, круглая, как ладонь, в которую налили вечернего света. Разноцветные крыши, дым из труб, блестящий ручей, а на западном краю заросший участок с серой крышей. Твой.'),
    IF(ACT('farming'), 'pv_farm'), IF(ACT('fishing'), 'pv_fish'), IF(ACT('crafting'), 'pv_craft'),
    IF(ACT('cooking'), 'pv_cook'), IF(ACT('exploring'), 'pv_expl'),
    T('Сколько там людей? Двадцать, тридцать? Я выучу всех.'), G('pv_end'),
    L('pv_farm'), T('Земля там тёмная, жирная. Кажется, на ней вырастет что угодно.'), G('pv_end'),
    L('pv_fish'), T('Ручей, а у дома, кажется, ещё и пруд. Блестит!'), G('pv_end'),
    L('pv_craft'), T('Крыша серая, но целая. Для начала уже неплохо.'), G('pv_end'),
    L('pv_cook'), T('Из одной трубы дым гуще всех. Там пекут, я это чувствую даже отсюда.'), G('pv_end'),
    L('pv_expl'), T('Лес на юге, мельница на севере, а дальше горы. Хочу побывать везде.'),
    L('pv_end'),
    S(DRIVER, 'Эвервуд! Держись крепче, сейчас покатимся вниз.', 'happy'),
    {'op': 'hideIllustration', 'transition': 'dissolve', 'duration': 900},
    N('Повозка катится через площадь. Женщина в фартуке на крыльце кофейни замечает тебя и машет полотенцем.'),
    S('voice.cafe', 'Солнце! Ты на ферму? Завтра заходи, первый кофе за мой счёт!'),
    S(DRIVER, 'Это Сандра. Всё, теперь ты для неё «солнце». Обычно на это уходит неделя, а у тебя минута.', 'happy'),
    N('У лавки семян мужчина в фартуке вскакивает со скамейки на стук колёс, долго смотрит на повозку и медленно садится обратно.'),
    T('Он ждал кого-то другого. Интересно, кого.'),
    EFF(flag('sandra.saw_arrival'), flag('overheard.thomas_wheels')),
)

# ---------------------------------------------------------------- Ворота, Ольден
add(
    {'op': 'background', 'asset': 'cutscene.intro.bg.farm_gate', 'transition': 'fade', 'duration': 900},
    N('У ворот фермы, под фонарём, стоит высокий человек с толстой книгой под мышкой.'),
    S(DRIVER, 'Приехали! А вот и староста, похоже, давно тебя ждёт. Удачи на новом месте!', 'happy'),
    {'op': 'show', 'character': OLDEN, 'slot': 'right', 'emotion': 'happy'},
    S(OLDEN, '{player.name}? Я Ольден, староста, это я вам писал. Рад, что вы добрались. Дорога от Валемонта длинная, я и сам её не люблю.', 'happy'),
    {'op': 'show', 'character': 'player', 'slot': 'left', 'emotion': 'neutral'},
    CH('Ответить старосте',
       opt('{g:Добрался|Добралась}. Честно говоря, немного страшно.', 'o1a', [rel('trust', 4), flag('intro.olden_tone', 'honest')]),
       opt('Вы давно тут стоите с фонарём?', 'o1b', [rel('affection', 3), flag('intro.olden_tone', 'joke')]),
       opt('Спасибо, что встретили!', 'o1c', [rel('trust', 2), rel('affection', 2), flag('intro.olden_tone', 'soft')]),
       opt('Ну что, показывайте моё хозяйство!', 'o1d', [rel('respect', 3), flag('intro.olden_tone', 'bold')])),
    L('o1a'), S(OLDEN, 'Страшно — это нормально. Земля заросла, дом старый, а соседи очень разговорчивые. Последнее страшнее всего, но к соседям привыкают быстрее, чем к сорнякам.', 'happy'), G('o1_end'),
    L('o1b'), S(OLDEN, 'С обеда. Я записал, что повозка придёт в четыре, а повозка решила по-своему. Мы с ней спорим уже двадцать лет, и пока она выигрывает.', 'happy'), G('o1_end'),
    L('o1c'), S(OLDEN, 'Встречать новосёлов — обязанность старосты. В уставе такого пункта, правда, нет, но я давно считаю, что он там должен быть.', 'thoughtful'), G('o1_end'),
    L('o1d'), S(OLDEN, 'Темп одобряю. Хозяйство такое: ворота, забор, а за забором очень много работы. Начнём завтра, сегодня вы гость.', 'happy'),
    L('o1_end'),
    N('Из сумки выскальзывает старая фотография: крыльцо с синей дверью и край рукава, расшитого колосками. Ольден поднимает её первым и вдруг замирает.'),
    {'op': 'emotion', 'character': OLDEN, 'emotion': 'sad'},
    S(OLDEN, 'Хорошая фотография, старая. Уберите её, ладно? От ручья к ночи тянет сыростью.', 'sad'),
    T('Он смотрел на это крыльцо так, будто помнит его лучше, чем я.'),
    EFF(flag('topic.photo')),
    N('Ты сверяешь время по дедовым часам. Ольден смотрит не на циферблат, а на сами часы.'),
    S(OLDEN, 'Хорошие часы. Ходят? Вот и славно, остальное в часах не так уж важно.', 'thoughtful'),
    T('Крышку сзади так никто и не открыл. Даже дед.'),
    EFF(flag('topic.watch_back')),
    {'op': 'emotion', 'character': OLDEN, 'emotion': 'neutral'},
    S(OLDEN, 'А теперь один вопрос для книги. Там есть графа «Зачем приехал», и пустой я её оставить не могу, совесть не позволит.'),
    S(OLDEN, 'Зачем вы приехали в Эвервуд, {player.name}?'),
    N('Твой ответ — главный путь. От него зависит, кто первым придёт к тебе в гости. Сменить путь можно и потом.'),
    CH('Зачем ты {g:приехал|приехала}?',
       opt('Я давно {g:мечтал|мечтала} о своей земле, которую вскопаю сам{g:|а}.', 'p_earth',
           [flag('intro.motivation', 'dream'), flag('path.main', 'earth'), rel('trust', 4),
            mem('{player.name} {g:приехал|приехала} ради своей земли. Сказал{g:|а} — вскопает сам{g:|а}.', ['intro', 'motivation', 'path.earth'])]),
       opt('Хочу начать всё заново, там, где можно никуда не спешить.', 'p_forest',
           [flag('intro.motivation', 'fresh_start'), flag('path.main', 'forest'), rel('trust', 4),
            mem('{player.name} {g:приехал|приехала}, чтобы начать заново. Ответ честный.', ['intro', 'motivation', 'path.forest'], valence=0.3)]),
       opt('Хочу строить и чинить своими руками. Дом старый, работы хватит.', 'p_craft',
           [flag('intro.motivation', 'builder'), flag('path.main', 'craft'), rel('respect', 4),
            mem('{player.name} — «руки». Так и записано.', ['intro', 'motivation', 'path.craft'])]),
       opt('Хочу познакомиться со всеми, кто здесь живёт. Место — это люди.', 'p_people',
           [flag('intro.motivation', 'community'), flag('path.main', 'people'), rel('respect', 4), {'reputation': {'community': 'evervud', 'delta': 2}},
            mem('{player.name} {g:приехал|приехала} «к людям». Второй раз за тридцать лет так отвечают.', ['intro', 'motivation', 'path.people'], importance=0.8, valence=0.6)])),
    L('p_earth'),
    S(OLDEN, 'Записываю: «Земля». Хороший ответ. Земля тут упрямая, одиннадцать лет без хозяина, но если не сдаваться, отдаёт щедро. Семена у Томаса, его лавка первая по дороге в город.', 'happy'), G('p_end'),
    L('p_forest'),
    S(OLDEN, 'Записываю: «Начать заново». Тогда вам прямая дорога в лес, он сразу за фермой, через ручей. Туда ходят подумать и за грибами, а иногда и то и другое сразу.', 'thoughtful'), G('p_end'),
    L('p_craft'),
    S(OLDEN, 'Записываю: «Руки». Камня на участке больше, чем хотелось бы, зато из него можно строить. Ювелир Фарис скажет, что камни бывают необычные. Иногда он даже прав.', 'happy'), G('p_end'),
    L('p_people'),
    S(OLDEN, 'Записываю: «Люди». Я тридцать лет староста, и так мне отвечают второй раз в жизни. Завтра покажу вам, кто где живёт, а сегодня пора отдыхать.', 'thoughtful'),
    L('p_end'),
    IF(ACT('fishing'), 'fish_joke', 'book'),
    L('fish_joke'),
    S(OLDEN, 'И ещё: пруд за домом лучший в долине. Только не говорите об этом нашему рыбаку. Рыбака у нас, правда, нет, но вдруг появится.', 'happy'),
    N('Уголок его рта дрогнул. Кажется, это была улыбка.'),
    EFF(flag('intro.fish_joke_told')),
    L('book'),
    {'op': 'emotion', 'character': OLDEN, 'emotion': 'neutral'},
    IF(F('farm.name_default'), 'fn_default'),
    IF(F('farm.name_elma'), 'fn_elma'),
    S(OLDEN, 'Участок «{player.farmName}», хозяин {player.name}. Готово, вы в книге. Это надёжнее любого ключа: ключ можно потерять, а из книги вас уже никто не потеряет.', 'happy'), G('fn_end'),
    L('fn_default'), S(OLDEN, 'Названия у участка пока нет, впишу «Западный». Придумаете своё — переименуем. Готово, вы в книге. Из неё вас уже никто не потеряет.', 'happy'), G('fn_end'),
    L('fn_elma'), N('Он долго смотрит на страницу, прежде чем вывести название.'), S(OLDEN, '«{player.farmName}». Хорошее имя для этой земли. Готово, вы в книге.', 'sad'),
    L('fn_end'),
    EFF(flag('farm.registered')),
    S(OLDEN, 'Коротко о главном: ключ под камнем у крыльца, ящик для продажи у дома. Я забираю из него каждое утро и считаю честно. Город на востоке, а если меня нет в ратуше, значит, я на обходе.'),
    N('Ольден делает пару шагов к дороге, потом возвращается и вешает фонарь на столб рядом с тобой.'),
    S(OLDEN, 'Возьмите. В доме нет масла для лампы, купите завтра у Томаса. А я эту дорогу знаю на ощупь, каждую яму.'),
    CH(None,
       opt('Спасибо! Верну завтра.', 'l1', [rel('trust', 2), rel('affection', 2)]),
       opt('А вы как же без света?', 'l2', [rel('affection', 3)])),
    L('l1'), S(OLDEN, 'Можно и не завтра. В ратуше два фонаря, а второй всё равно никто не берёт. Пусть этот поживёт у вас.', 'happy'), G('l_end'),
    L('l2'), S(OLDEN, 'Ям на этой дороге три. Две я записал в книгу, а третью просто помню. Дойду.', 'happy'),
    L('l_end'),
    EFF({'giveItem': {'item': 'item.olden_lantern', 'qty': 1}}, flag('item.olden_lantern')),
    S(OLDEN, 'Доброй ночи, {player.name}. Добро пожаловать домой.', 'happy'),
    {'op': 'hide', 'character': OLDEN},
    {'op': 'hide', 'character': 'player'},
    N('Он уходит в сумерки ровным шагом и ни разу не оглядывается.'),
    T('Сухой, как его письмо. И тёплый, как последняя строчка в нём.'),
)

# ---------------------------------------------------------------- Конец сцены: дальше вечер играется
add(
    EFF(flag('prologue.eve'), flag('intro.completed')),
    {'op': 'unlockGallery'},
    {'op': 'music', 'asset': None, 'fade': 1500},
    {'op': 'fade', 'to': 'black', 'duration': 900},
    {'op': 'end'},
)

scripts = [{
    'id': 'cutscene.intro',
    'mode': 'cutscene',
    'title': 'Земля ждёт',
    'gallery': {'thumbnail': 'cutscene.intro.thumb', 'title': 'Земля ждёт'},
    'steps': steps,
}]


def script(sid, mode, *body, **extra):
    d = {'id': sid, 'mode': mode, 'steps': list(body)}
    d.update(extra)
    scripts.append(d)


# ---------------------------------------------------------------- §6 Первый вечер — играется на ферме
script('dialogue.eve.arrive', 'dialogue',
       N('Колёса затихли. У ворот пахнет ручьём и мокрой травой. Фонарь Ольдена тёплый, ручка ещё помнит его ладонь.'),
       T('Дом там, за полем. Серая крыша. Ключ под камнем у крыльца.'),
       EFF(flag('prologue.eve.arrived')))

script('dialogue.eve.key', 'dialogue',
       N('Камень с белой полосой и правда не спутать. Ты сдвигаешь его носком ботинка. Под ним — ключ, завёрнутый в промасленную тряпку, чтобы не ржавел.'),
       T('Кто-то очень аккуратный положил его сюда. И завернул. И, кажется, не один раз перезаворачивал.'),
       EFF(flag('prologue.key_found')))

script('dialogue.eve.locked', 'dialogue',
       N('Дверь заперта. Замок старый, но смазанный.'),
       T('Ключ. Под серым камнем у крыльца. Ольден же сказал — пункт первый.'))

script('dialogue.eve.house', 'dialogue',
       {'op': 'sfx', 'asset': 'sfx.door'},
       N('Дом меньше, чем казался снаружи. Пусто и чисто. Кровать у стены застелена свежей простынёй, а на подушке лежит засушенная веточка лаванды. Она ещё пахнет.'),
       N('У правой стены сдвинута в кучу мебель: стол, два стула, сундук и лампа. Всё ждёт, когда хозяин решит, что куда.'),
       T('Кто стелет свежую простыню в пустом доме?'),
       EFF(flag('prologue.eve.house_seen')))

script('dialogue.eve.pile', 'dialogue',
       N('Два стула: у одного сиденье протёрто до светлого дерева, у другого как новое, будто на нём никто никогда не сидел.'),
       T('Разберу эту кучу и расставлю всё по-своему. Хотя бы пойму, где у меня окно на восток.'),
       EFF({'giveItem': {'item': 'item.furniture.table_small', 'qty': 1}},
           {'giveItem': {'item': 'item.furniture.chair_wood', 'qty': 2}},
           {'giveItem': {'item': 'item.furniture.chest_wood', 'qty': 1}},
           {'giveItem': {'item': 'item.furniture.lamp_floor', 'qty': 1}},
           flag('house.pile.taken'), flag('prologue.eve.pile_seen')),
       N('Мебель теперь в сумке. Поставить её можно в режиме строительства: кнопка «Стройка», клавиша B или кнопка Y на геймпаде.'))

script('dialogue.eve.wall', 'dialogue',
       N('На стене светлый прямоугольник на обоях и гвоздь. Здесь что-то висело. Небольшое. Размером… с фотографию.'),
       CH(None,
          opt('Повесить фотографию на гвоздь', 'hang', [flag('hero.photo_on_wall')]),
          opt('Не сейчас', 'keep')),
       L('hang'), T('Висит ровно. Крыльцо на фото — за этой дверью. Странно смотреть на одно и то же с двух сторон.'), G('end'),
       L('keep'), T('Потом. Сначала надо понять, где я.'),
       L('end'), EFF(flag('prologue.eve.wall_seen')))

script('dialogue.eve.knock', 'dialogue',
       {'op': 'sfx', 'asset': 'sfx.knock'},
       N('Короткий стук в дверь, два раза.'),
       N('Пока ты открываешь, на крыльце уже никого. Только топот по дороге к городу и голос издалека: «Не провожай! Ешь, пока горячий!»'),
       T('На ступеньке корзина. Под полотенцем в клетку.'),
       EFF(flag('sandra.basket_arrived')))

script('dialogue.eve.basket_outside', 'dialogue',
       N('По дороге к городу быстро уходит женщина в фартуке. Оборачивается, машет полотенцем и почти бежит дальше.'),
       S('voice.cafe', 'Это тебе! На крыльце! Не провожай! Ешь, пока горячий!'),
       T('На ступеньке крыльца корзина. Когда она успела?'),
       EFF(flag('sandra.basket_arrived'), flag('sandra.basket_seen_running')))

script('dialogue.eve.basket', 'dialogue',
       N('В корзине — пирог, ещё тёплый. Бутылка молока, кусок сыра, свёрток соли, три свечи и записка.'),
       S(NOTE, 'Солнце!\nЭто тебе на первый вечер. В пустом доме ничего нет, я знаю, я сама когда-то въезжала в пустой. Пирог с яблоками. Молоко от Тильдиной козы — не бойся, коза злая, а молоко доброе. Соль — потому что в новый дом без соли нельзя, примета.'),
       S(NOTE, 'Свечи — потому что Ольден наверняка отдал тебе свой фонарь, он всем отдаёт, а масла у тебя нет.\nКофе завтра у меня. Первый — бесплатно. Ты не {g:помахал|помахала} мне с повозки, я это запомнила, но я незлопамятная. Почти.\nДобро пожаловать домой.\nС. (кофейня на площади, синяя вывеска, не перепутаешь)'),
       IF(ACT('cooking'), 'cook', 'after'),
       L('cook'),
       S(NOTE, 'P.S. Слышала, ты готовишь. Не слышала, но ты так {g:держал|держала} сумку, как держат кастрюлю. Приходи, поменяемся рецептами. Мой пирог — не поменяю, он семейный.'),
       L('after'),
       IF(F('prologue.eve'), 'eve_thought', 'morning_thought'),
       L('eve_thought'),
       T('Она прибежала в темноте через весь город, поставила корзину и убежала. Чтобы я не {g:успел|успела} сказать спасибо. Здесь все так делают? «Не благодарить», «не провожай»…'),
       G('give'),
       L('morning_thought'),
       T('Пирог за ночь остыл, но пахнет так, будто его только что вынули. Сандра. Кофейня, синяя вывеска.'),
       L('give'),
       EFF({'giveItem': {'item': 'item.food_sandra_pie', 'qty': 1}},
           {'giveItem': {'item': 'item.food_goat_milk', 'qty': 1}},
           {'giveItem': {'item': 'item.food_goat_cheese', 'qty': 1}},
           {'giveItem': {'item': 'item.decor.candle', 'qty': 3}},
           flag('sandra.basket_given'), flag('letter.sandra_basket.read'),
           {'memory': {'owner': 'npc.sandra', 'type': 'gift_given', 'summary': 'Принесла {player.name} корзину в первый вечер. {g:Он|Она} не {g:успел|успела} сказать спасибо — так и надо.', 'importance': 0.5, 'valence': 0.6, 'tags': ['intro', 'basket']}}))

# §7 Первая ночь, очаг (🔒) — после «Лечь спать» в первый вечер
script('cutscene.first_night', 'cutscene',
       {'op': 'fade', 'to': 'black', 'duration': 0},
       {'op': 'background', 'asset': 'cutscene.morning.bg.bedroom', 'transition': 'cut'},
       N('Ты ложишься. В доме тихо. Тикают часы деда. Где-то далеко — лютня, потом и она стихает.'),
       {'op': 'wait', 'ms': 700},
       N('Тихий звук, как вздох. В очаге, где была холодная зола, загорается огонь. Маленький, потом ровный.'),
       {'op': 'fade', 'to': 'white', 'duration': 700},
       {'op': 'fade', 'to': 'clear', 'duration': 1600},
       N('Комната становится тёплой и рыжей. Свет на потолке, на банках, на железной спинке кровати.'),
       T('Огонь… Я {g:разжигал|разжигала}? Нет. Нечем было.'),
       T('Угли, наверное. Остались с какого-нибудь времени. Тяга хорошая, раздуло. Тепло. Ладно.'),
       N('Ты {g:уснул|уснула} раньше, чем {g:успел|успела} удивиться.'),
       EFF(flag('hearth.lit'), flag('hearth.lit_by_itself')),
       {'op': 'fade', 'to': 'black', 'duration': 1400},
       N('Наутро долина встретила тебя птичьим гомоном. Огонь в очаге догорал — ровно, будто его кто-то вёл всю ночь.'),
       IF(F('path.main', equals='earth'), 'm_earth'), IF(F('path.main', equals='forest'), 'm_forest'), IF(F('path.main', equals='craft'), 'm_craft'),
       N('А с дороги уже доносились голоса. Кто-то с кем-то спорил о погоде. Кто-то смеялся. Город просыпался раньше тебя.'), G('m_end'),
       L('m_earth'), N('А за окном лежало поле. Твоё. Под сорняком, под камнями, но твоё.'), G('m_end'),
       L('m_forest'), N('А за окном стоял лес. Тихий. Он, кажется, тоже только что проснулся.'), G('m_end'),
       L('m_craft'), N('А на подоконнике лежал камень с прожилкой. Ты не помнишь, чтобы его {g:клал|клала}. Наверное, был там всегда.'),
       EFF(flag('hero.stone_on_sill')),
       L('m_end'),
       IF(F('sandra.basket_given'), 'm_olden', 'm_basket'),
       L('m_basket'),
       T('Корзина. Она так и стоит на крыльце. Надо забрать, пока не забрали птицы.'),
       L('m_olden'),
       T('Ольден сказал — пункты. Наверное, он придёт к воротам ровно в восемь. Он похож на человека, который приходит ровно.'),
       {'op': 'fade', 'to': 'black', 'duration': 900},
       {'op': 'end'})

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(root, 'public', 'data', 'cutscenes', 'intro.json')
with open(out, 'w', encoding='utf-8') as f:
    json.dump({'version': 1, 'scripts': scripts}, f, ensure_ascii=False, indent=1)
    f.write('\n')
print(f'intro.json: {len(steps)} шагов в прологе, сценариев {len(scripts)}')
