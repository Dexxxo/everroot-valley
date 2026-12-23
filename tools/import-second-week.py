"""
0.7.2: подключение сюжетного пакета второй недели «Две стороны леса»
(docs/design/second_week_*_candidate.json). Повторяемо. Запуск: python3 tools/import-second-week.py
"""
import json, copy
D = 'public/data/'
cand = {s['id']: s for s in json.load(open('docs/design/second_week_dialogues_candidate.json'))['scripts']}
def dump(p, d):
    json.dump(d, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
def prefixed(script, prefix, tag='_w2'):
    out = []
    for x in copy.deepcopy(cand[script])['steps']:
        if x['op'] == 'label': x['name'] = prefix + x['name']
        if x['op'] == 'goto': x['label'] = prefix + x['label']
        if x['op'] == 'if':
            x['goto'] = prefix + x['goto']
            if x.get('else'): x['else'] = prefix + x['else']
        if x['op'] == 'choice':
            for o in x['options']:
                if 'goto' in o: o['goto'] = prefix + o['goto']
        x[tag] = True
        out.append(x)
    return out
def inline(talk_id, files, entries, before_goto):
    """entries: [(option_text, cond, label, steps)]"""
    for f in files:
        bundle = json.load(open(D + f))
        talk = next((s for s in bundle['scripts'] if s['id'] == talk_id), None)
        if not talk: continue
        steps = talk['steps']
        steps[:] = [x for x in steps if not x.get('_w2')]
        menu = next(x for x in steps if x['op'] == 'choice' and any(o.get('goto') == before_goto for o in x['options']))
        menu['options'] = [o for o in menu['options'] if not o.get('_w2')]
        i = next(k for k, o in enumerate(menu['options']) if o.get('goto') == before_goto)
        for text, cond, label, body in entries:
            menu['options'].insert(i, {'text': text, 'goto': label, 'condition': cond, '_w2': True}); i += 1
            steps.extend([{'op': 'label', 'name': label, '_w2': True}] + body)
        dump(D + f, bundle)
        return
    raise SystemExit(f'нет {talk_id}')

# 1. Осмотры и встреча на площади — отдельным пакетом.
dump(D + 'dialogues/second_week.json', {'version': 1, 'scripts': [copy.deepcopy(cand[k]) for k in ['dialogue.w2.survey_west', 'dialogue.w2.survey_east', 'dialogue.w2.square_debate']]})

# 2. Ольден: предложение, где искать, сдача.
ret = prefixed('dialogue.w2.survey_return', 'w2r_')
for x in ret:
    if x['op'] == 'effects' and any(e.get('set') == 'story.w2.survey.done' for e in x['effects']):
        x['effects'].append({'setDay': 'story.w2.survey.done_day'})
offer_cond = {'all': [{'minDay': 8}, {'flag': 'olden.walk.done'}, {'flag': 'everwood.route.route.south_forest.open'}, {'not': {'flag': 'story.w2.survey.accepted'}}, {'not': {'flag': 'story.w2.survey.done'}}]}
inline('dialogue.village_head.talk', ['dialogues/settlement.json'], [
    ('Как дела с описью леса?', offer_cond, 'w2_offer', prefixed('dialogue.w2.survey_offer', 'w2o_')),
    ('Я осмотрел{g:|а} обе стороны леса.', {'all': [{'flag': 'story.w2.survey.west'}, {'flag': 'story.w2.survey.east'}, {'not': {'flag': 'story.w2.survey.done'}}]}, 'w2_return', ret),
    ('Где именно смотреть в лесу?', {'all': [{'flag': 'story.w2.survey.accepted'}, {'not': {'all': [{'flag': 'story.w2.survey.west'}, {'flag': 'story.w2.survey.east'}]}}, {'not': {'flag': 'story.w2.survey.done'}}]}, 'w2_where',
     [{'op': 'say', 'character': 'npc.village_head', 'text': 'Тропа от поляны расходится: налево — к дубам, направо — к камням. В конце каждой ветки остановитесь и осмотритесь.', '_w2': True},
      {'op': 'goto', 'label': 'o_menu', '_w2': True}]),
], 'o_bye')

# 3. Томас (у прилавка) и Селин — ручные беседы после обследования.
inline('dialogue.thomas.talk', ['dialogues/settlement.json'], [
    ('Я побывал{g:|а} в южном лесу.', {'all': [{'flag': 'story.w2.survey.done'}, {'flag': 'npc.thomas.met'}, {'var': 'npc.atCounter'}, {'not': {'flag': 'story.w2.thomas.seen'}}]}, 'w2_thomas', prefixed('dialogue.w2.thomas_forest', 'w2t_')),
], 'bye')
inline('dialogue.selin.talk', ['dialogues/faris_selin.json', 'dialogues/settlement.json'], [
    ('Я побывал{g:|а} в южном лесу.', {'all': [{'flag': 'story.w2.survey.done'}, {'flag': 'npc.selin.met'}, {'chapter': 'fs.ch1'}, {'not': {'flag': 'story.w2.selin.seen'}}]}, 'w2_selin', prefixed('dialogue.w2.selin_map', 'w2s_')),
], 's_bye')

# 4. Задание.
q = json.load(open(D + 'quests.json'))
newq = json.load(open('docs/design/second_week_quest_candidate.json'))['quests']
ids = {x['id'] for x in newq}
q['quests'] = [x for x in q['quests'] if x['id'] not in ids] + newq
dump(D + 'quests.json', q)

# 5. Встреча на площади — не раньше следующего дня после сдачи, оба реально на месте.
ev = json.load(open(D + 'events.json'))
ev['encounters'] = [x for x in ev['encounters'] if not x['id'].startswith('enc.w2.')]
ev['encounters'].append({'id': 'enc.w2.square_debate', 'title': 'Указатель или маршрут', 'map': 'map.settlement', 'from': '18:08', 'to': '18:45', 'story': True,
    'availableWhen': {'all': [{'flag': 'story.w2.survey.done'}, {'daysSince': {'flag': 'story.w2.survey.done_day', 'gte': 1}}, {'flag': 'npc.faris.met'}, {'flag': 'npc.village_head.met'}, {'not': {'flag': 'story.w2.debate.seen'}}, {'not': {'festival': 'festival.spring_harvest'}}, {'not': {'festival': 'festival.summer_lanterns'}}]},
    'present': [{'npc': 'npc.village_head', 'nodes': ['square'], 'near': 170}, {'npc': 'npc.faris', 'nodes': ['square'], 'near': 170}], 'noWeather': ['rain', 'storm', 'snow'], 'script': 'dialogue.w2.square_debate'})
dump(D + 'events.json', ev)

c = json.load(open(D + 'content.json'))
if 'dialogues/second_week.json' not in c['scripts']: c['scripts'].append('dialogues/second_week.json')
dump(D + 'content.json', c)
print('ok')
