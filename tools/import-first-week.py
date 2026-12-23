"""
0.7.1: подключение сюжетного пакета первой недели (docs/design/first_week_*_candidate.json).
Повторяемо: пересобирает dialogues/first_week.json, встраивает предложение и сдачу задания
Ольдена в его разговор, добавляет задание и встречи. Запуск: python3 tools/import-first-week.py
"""
import json, copy
D = 'public/data/'
cand = {s['id']: s for s in json.load(open('docs/design/first_week_dialogues_candidate.json'))['scripts']}
def dump(p, d):
    json.dump(d, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')

# 1. Отдельный файл сцен первой недели (встречи и осмотры).
bundle = {'version': 1, 'scripts': [copy.deepcopy(cand[k]) for k in ['dialogue.w1.first_sale', 'dialogue.w1.selin_bench', 'dialogue.w1.plaza_evening', 'dialogue.w1.registry_house_a', 'dialogue.w1.registry_house_b']]}
# Двери пустующих домов: метка — только при принятом задании и ещё не осмотренной; иначе прежний текст
# (копия прежнего сценария двери с префиксом меток).
_st = {x['id']: x for x in json.load(open(D + 'dialogues/settlement.json'))['scripts']}
def relabel(steps, prefix):
    out = copy.deepcopy(steps)
    for x in out:
        if x['op'] == 'label': x['name'] = prefix + x['name']
        if x['op'] == 'goto': x['label'] = prefix + x['label']
        if x['op'] == 'if':
            x['goto'] = prefix + x['goto']
            if x.get('else'): x['else'] = prefix + x['else']
        if x['op'] == 'choice':
            for o in x['options']:
                if 'goto' in o: o['goto'] = prefix + o['goto']
    return out
for house, fallback in [('a', 'dialogue.settlement.empty_house'), ('b', 'dialogue.settlement.empty_house_b')]:
    bundle['scripts'].append({'id': f'dialogue.w1.door_{house}', 'mode': 'dialogue', 'steps': [
        {'op': 'if', 'condition': {'all': [{'flag': 'story.w1.registry.accepted'}, {'not': {'flag': f'story.w1.registry.house_{house}'}}, {'not': {'flag': 'story.w1.registry.done'}}]}, 'goto': 'mark', 'else': 'plain'},
        {'op': 'label', 'name': 'plain'}] + relabel(_st[fallback]['steps'], 'p_') + [{'op': 'end'},
        {'op': 'label', 'name': 'mark'}] + copy.deepcopy(cand[f'dialogue.w1.registry_house_{house}'])['steps']})
dump(D + 'dialogues/first_week.json', bundle)

# 2. Разговор Ольдена: предложение и сдача — пункты его меню.
st = json.load(open(D + 'dialogues/settlement.json'))
talk = next(s for s in st['scripts'] if s['id'] == 'dialogue.village_head.talk')
steps = talk['steps']
# убрать прежнюю вставку (повторный запуск)
steps[:] = [x for x in steps if not x.get('_w1')]
menu = next(x for x in steps if x['op'] == 'choice' and any(o.get('goto') == 'o_news' for o in x['options']))
menu['options'] = [o for o in menu['options'] if not o.get('_w1')]
def prefixed(script, prefix):
    out = []
    for x in copy.deepcopy(cand[script])['steps']:
        if x['op'] == 'label': x['name'] = prefix + x['name']
        if x['op'] == 'goto': x['label'] = prefix + x['label']
        if x['op'] == 'choice':
            for o in x['options']:
                if 'goto' in o: o['goto'] = prefix + o['goto']
        x['_w1'] = True
        out.append(x)
    return out
offer = [{'op': 'label', 'name': 'w1_offer', '_w1': True}] + prefixed('dialogue.w1.registry_offer', 'w1o_')
ret = [{'op': 'label', 'name': 'w1_return', '_w1': True}] + prefixed('dialogue.w1.registry_return', 'w1r_')
ret = [x if x['op'] != 'end' else x for x in ret]
if ret[-1]['op'] != 'end': ret.append({'op': 'end', '_w1': True})
pend = [{'op': 'label', 'name': 'w1_pending', '_w1': True},
        {'op': 'say', 'character': 'npc.village_head', 'text': 'Метки у пустующих домов — под табличками у дверей. Осмотрите обе, потом расскажете.', '_w1': True},
        {'op': 'goto', 'label': 'o_menu', '_w1': True}]
steps.extend(offer + ret + pend)
opt = lambda text, goto, cond: {'text': text, 'goto': goto, 'condition': cond, '_w1': True}
i = next(k for k, o in enumerate(menu['options']) if o.get('goto') == 'o_bye')
menu['options'][i:i] = [
    opt('У вас была ко мне ещё просьба?', 'w1_offer', {'all': [{'flag': 'olden.walk.done'}, {'minDay': 5}, {'not': {'flag': 'story.w1.registry.accepted'}}, {'not': {'flag': 'story.w1.registry.done'}}]}),
    opt('Я осмотрел{g:|а} обе метки.', 'w1_return', {'all': [{'flag': 'story.w1.registry.house_a'}, {'flag': 'story.w1.registry.house_b'}, {'not': {'flag': 'story.w1.registry.done'}}]}),
    opt('Где искать метки?', 'w1_pending', {'all': [{'flag': 'story.w1.registry.accepted'}, {'not': {'all': [{'flag': 'story.w1.registry.house_a'}, {'flag': 'story.w1.registry.house_b'}]}}, {'not': {'flag': 'story.w1.registry.done'}}]}),
]
dump(D + 'dialogues/settlement.json', st)

# 3. Двери пустующих домов → обёртки.
ents = json.load(open(D + 'entities.json'))
for e in ents['entities']:
    if e['id'] == 'entity.house_village_a': e['interaction']['script'] = 'dialogue.w1.door_a'
    if e['id'] == 'entity.house_village_b': e['interaction']['script'] = 'dialogue.w1.door_b'
dump(D + 'entities.json', ents)

# 4. Задание.
q = json.load(open(D + 'quests.json'))
newq = json.load(open('docs/design/first_week_quest_candidate.json'))['quests']
ids = {x['id'] for x in newq}
q['quests'] = [x for x in q['quests'] if x['id'] not in ids] + newq
dump(D + 'quests.json', q)

# 5. Встречи (по условиям и присутствию, не по дню).
ev = json.load(open(D + 'events.json'))
ev['encounters'] = [x for x in ev['encounters'] if not x['id'].startswith('enc.w1.')]
ev['encounters'] += [
    {'id': 'enc.w1.first_sale', 'title': 'Первая выручка', 'map': 'map.shop', 'from': '09:00', 'to': '18:00', 'story': True,
     'availableWhen': {'all': [{'flag': 'economy.sold_any'}, {'flag': 'npc.thomas.met'}, {'flag': 'npc.thomas.saw_harvest'}, {'not': {'flag': 'story.w1.sale.seen'}}]},
     'present': [{'npc': 'npc.thomas', 'nodes': ['counter'], 'near': 160}], 'script': 'dialogue.w1.first_sale'},
    {'id': 'enc.w1.selin_bench', 'title': 'Старая скамейка', 'map': 'map.settlement', 'from': '13:00', 'to': '18:00', 'story': True,
     'availableWhen': {'all': [{'minDay': 4}, {'flag': 'olden.walk.done'}, {'flag': 'npc.selin.met'}, {'chapter': 'fs.ch1'}, {'not': {'flag': 'story.w1.bench.seen'}}]},
     'present': [{'npc': 'npc.selin', 'nodes': ['bench'], 'near': 120}], 'noWeather': ['rain', 'storm', 'snow'], 'script': 'dialogue.w1.selin_bench'},
    {'id': 'enc.w1.plaza_evening', 'title': 'Вечер на площади', 'map': 'map.settlement', 'from': '18:05', 'to': '18:45', 'story': True,
     'availableWhen': {'all': [{'minDay': 4}, {'flag': 'npc.thomas.met'}, {'flag': 'npc.faris.met'}, {'not': {'flag': 'story.w1.evening.seen'}}]},
     'present': [{'npc': 'npc.thomas', 'nodes': ['plaza'], 'near': 170}, {'npc': 'npc.faris', 'nodes': ['square'], 'near': 170}], 'noWeather': ['rain', 'storm', 'snow'], 'script': 'dialogue.w1.plaza_evening'},
]
dump(D + 'events.json', ev)

# 6. Пакет сценариев.
c = json.load(open(D + 'content.json'))
if 'dialogues/first_week.json' not in c['scripts']: c['scripts'].append('dialogues/first_week.json')
dump(D + 'content.json', c)
print('ok')
