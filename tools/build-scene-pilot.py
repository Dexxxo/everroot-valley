#!/usr/bin/env python3
"""Пилотная сцена режиссуры: Сандра, первая встреча в кофейне (FIRST_DAYS.md §1.5 + FIRST_MEETINGS.md §2.1).

Каналы: текст, эмоция портрета, поза портрета, жест тела в мире, взгляд, предмет, реакция героя.
Стандарт — docs/art/SCENE_DIRECTION.md. Повторяемо: python3 tools/build-scene-pilot.py
"""
import json
import os

S = 'npc.sandra'
steps = []


def add(*xs):
    steps.extend(xs)


def say(text, emo=None, who=S):
    d = {'op': 'say', 'character': who, 'text': text}
    if emo:
        d['emotion'] = emo
    return d


def act(gesture, who=S, **kw):
    d = {'op': 'act', 'character': who, 'gesture': gesture}
    d.update(kw)
    return d


def emo(e, who=S):
    return {'op': 'emotion', 'character': who, 'emotion': e}


def rel(stat, delta):
    return {'relationship': {'to': S, 'stat': stat, 'delta': delta}}


def L(n):
    return {'op': 'label', 'name': n}


def G(n):
    return {'op': 'goto', 'label': n}


add(
    # Вход: Сандра уже ждёт — руки в боки. Портрет — подкол, тело — поза слушания с вызовом.
    {'op': 'show', 'character': S, 'slot': 'right', 'emotion': 'tease'},
    {'op': 'show', 'character': 'player', 'slot': 'left', 'emotion': 'neutral'},
    {'op': 'look', 'character': S, 'at': 'player'},
    act('sandra.listen_hips', loop=True),
    say('Так. Стоп. Стоять. Это ты. Ты мне вчера не {g:помахал|помахала}.'),
    act('sandra.towel_point', target='player'),
    say('Я кричала через всю площадь. Таня видела. Лекс видел. Даже Ольден слышал, а он глухой на всё, что не по делу. А ты {g:сидел|сидела} в повозке, как мешок с картошкой.'),
    {'op': 'emotion', 'character': 'player', 'emotion': 'embarrassed'},
    {'op': 'choice', 'prompt': 'Ответить Сандре', 'options': [
        {'text': 'Я {g:растерялся|растерялась}. Мне никто никогда не кричал «солнце» через площадь.', 'goto': 'a_honest', 'effects': [rel('trust', 2)]},
        {'text': 'Я {g:махал|махала}. Внутренне.', 'goto': 'a_joke', 'effects': [rel('affection', 2)]},
        {'text': 'Простите. И спасибо за пирог. Он был ещё тёплый.', 'goto': 'a_soft', 'effects': [rel('trust', 1), rel('affection', 1)]},
        {'text': 'А вы всем так кричите?', 'goto': 'a_bold', 'effects': [rel('respect', 1)]},
    ]},
    # Честно: руки опускаются — тело уходит из позы слушания в обычный жест, портрет мягчеет.
    L('a_honest'),
    act('talk_small'),
    say('Ох. Ну ладно. Ну тогда да. Тогда прощаю. Садись.', 'sweet'),
    G('pie'),
    L('a_joke'),
    {'op': 'parallel', 'steps': [act('sandra.laugh_head_back'), emo('happy'), emo('happy', 'player')]},
    say('Внутренне! Солнце, я тебя обожаю. Внутренне — это засчитывается. Только в первый раз.'),
    G('pie'),
    # Мягко: она сразу садится напротив — меняется поза портрета (seated), тело садится.
    L('a_soft'),
    {'op': 'pose', 'character': S, 'pose': 'seated'},
    act('sit', loop=True),
    say('Тёплый?! Я бежала! Через весь город! В тапках! Тильда видела меня в тапках, теперь неделю будет рассказывать.', 'surprised'),
    G('pie'),
    L('a_bold'),
    act('sandra.towel_point', target='player'),
    say('Всем, кого хочу видеть у себя завтра. Ты {g:пришёл|пришла}. Значит, сработало. Не хами, солнце.', 'tease'),
    L('pie'),
    {'op': 'pose', 'character': S, 'pose': 'default'},
    {'op': 'emotion', 'character': 'player', 'emotion': 'neutral'},
    act('sandra.towel_point', facing='left'),
    say('Пирог {g:съел|съела}? Не отвечай. {g:Съел|Съела}, по лицу видно. Ладно. Садись. Нет, не туда. Туда — там свет лучше для разговора.', 'happy'),
    {'op': 'look', 'character': S, 'at': 'player'},
    say('{g:Новенький|Новенькая}. Я Сандра. Что пьёшь? Не знаешь? Плохо. Я принесу, что тебе надо, а ты потом скажешь, что {g:сам выбрал|сама выбрала}.', 'neutral'),
    # Кофе: чашка появляется на стойке ДО того, как Сандра начинает лить, и остаётся до конца сцены.
    {'op': 'prop', 'id': 'prop.cafe.cup', 'state': 'empty'},
    {'op': 'parallel', 'steps': [act('sandra.pour', facing='up', wait=True), {'op': 'sfx', 'asset': 'sfx.ui_click'}]},
    {'op': 'prop', 'id': 'prop.cafe.cup', 'state': 'foam'},
    {'op': 'narrate', 'text': 'Она ставит перед тобой чашку и смотрит на пенку дольше, чем на тебя.'},
    {'op': 'look', 'character': S, 'at': 'player'},
    act('talk_still'),
    say('Пенка говорит: сегодня тебе кто-то соврёт. Не обижайся на него. Он сам не знает, что врёт.', 'thoughtful'),
    {'op': 'choice', 'options': [
        {'text': 'Я не люблю кофе.', 'goto': 'b1', 'effects': [rel('affection', 1)]},
        {'text': 'А мне пенка про любовь ничего не говорит?', 'goto': 'b2', 'effects': [rel('affection', 2)]},
        {'text': 'У вас очень уютно.', 'goto': 'b3', 'effects': [rel('trust', 2)]},
        {'text': 'Гадания — ерунда.', 'goto': 'b4', 'effects': [rel('respect', 1), rel('affection', -1)]},
    ]},
    L('b1'), act('sandra.towel_slap', target='player'), say('Это потому что тебе варили не я.', 'tease'), G('free'),
    L('b2'), act('sandra.laugh_head_back'), say('Говорит: ешь сначала. Любовь потом.', 'happy'), G('free'),
    L('b3'), act('sandra.sun'), say('Ещё бы. Я тут каждый гвоздь сама уговаривала.', 'happy'), G('free'),
    L('b4'), act('sandra.cup_bang'), say('Солнце, не хами. Завтра посмотрим, кто прав.', 'verdict'),
    L('free'),
    act('sandra.wipe_cup', loop=True),
    say('Первый кофе — бесплатно, как обещала. Второй — уже нет. Третий — посмотрим, как будешь себя вести.', 'neutral'),
    {'op': 'look', 'character': S, 'at': 'player'},
    say('И слушай, солнце. Тут все тебя будут спрашивать, откуда ты и зачем. Ты всем говори одно и то же. А мне — правду. Я всё равно узнаю, а так быстрее.', 'thoughtful'),
    {'op': 'if', 'condition': {'flag': 'path.main', 'equals': 'people'}, 'goto': 'people', 'else': 'done'},
    L('people'),
    act('talk_big'),
    say('Ольден сказал, ты «к людям». Он мне сам сказал. Он никогда мне ничего сам не говорит. Значит, ты ему {g:понравился|понравилась}. Не говори ему, что я сказала. Он покраснеет, и это будет некрасиво, у него нет навыка.', 'tease'),
    L('done'),
    {'op': 'effects', 'effects': [{'set': 'npc.sandra.met', 'value': True}, {'set': 'sandra.d1.cafe', 'value': True}]},
    {'op': 'end'},
)

script = {'id': 'dialogue.pilot.sandra_cafe', 'mode': 'dialogue', 'title': 'Пилот режиссуры: Сандра, первая встреча в кофейне', 'steps': steps}
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(root, 'public', 'data', 'dialogues', 'scene_pilot.json')
json.dump({'version': 1, 'scripts': [script]}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('scene_pilot.json:', len(steps), 'шагов')
