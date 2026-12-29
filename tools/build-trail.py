"""0.7.14: задание Ольдена «Тропа к мельнице» (TOWN_GROWTH.md §1, YASNA.md Я1).
Повторяемо: python3 tools/build-trail.py → public/data/dialogues/trail.json
Голос Ольдена — OLDEN.md: пункты, канцелярит с юмором, без «!» и без многоточий.
"""
import json, os
O = "npc.village_head"
def say(c, t, e=None):
    d = {"op": "say", "character": c, "text": t}
    if e: d["emotion"] = e
    return d
def nar(t): return {"op": "narrate", "text": t}
def think(t): return say("hero.thought", t)
def show(c, e="neutral"): return {"op": "show", "character": c, "slot": "right", "emotion": e}
def label(n): return {"op": "label", "name": n}
def goto(n): return {"op": "goto", "label": n}
def IF(c, g, e=None):
    d = {"op": "if", "condition": c, "goto": g}
    if e: d["else"] = e
    return d
def eff(*e): return {"op": "effects", "effects": list(e)}
def setf(k, v=True): return {"set": k, "value": v}
def rel(stat, d): return {"relationship": {"to": O, "stat": stat, "delta": d}}
def act(a, **args): return {"action": a, "args": args}
def choice(*opts): return {"op": "choice", "options": list(opts)}
def opt(t, g): return {"text": t, "goto": g}
def memory(summary, tags, importance=0.6, valence=0.5):
    return {"memory": {"owner": O, "type": "shared_work", "summary": summary, "importance": importance, "valence": valence, "tags": tags}}

WORK = eff(act("work", energy=25, minutes=120))
scripts = []

# ---------- Ольден приходит с топором (встреча на ферме) ----------
scripts.append({"id": "dialogue.trail.start", "mode": "dialogue", "steps": [
    nar("Утром у калитки стоит Ольден. В одной руке книга, в другой почему-то топор."),
    show(O, "happy"),
    say(O, "Доброе утро. Не пугайтесь топора, он для дела, а не для разговора.", "happy"),
    say(O, "Пункт первый: на северной окраине деревни есть старая лесная тропа к мельнице. Одиннадцать лет её никто не расчищал, и теперь там бурелом выше моего роста."),
    say(O, "Пункт второй: одному мне не справиться, я староста, а не лесоруб. Нужны тридцать брёвен на настил через топкое место и три утра работы вдвоём."),
    choice(opt("Конечно, помогу.", "yes"), opt("А что там, у мельницы?", "mill"), opt("Три утра с топором? Звучит как свидание.", "joke")),
    label("mill"),
    say(O, "Мельница. Когда-то в ней мололи муку на всю долину, а теперь там живут совы и мои воспоминания. Совы, впрочем, гораздо громче.", "thoughtful"),
    goto("yes"),
    label("joke"),
    say(O, "Запишу как рабочую встречу. В книге свиданий нет графы, и я не собираюсь её заводить из-за бурелома.", "happy"),
    eff(rel("affection", 2)),
    label("yes"),
    say(O, "Древесину складывайте у калитки северной тропы, возле старого пня. А потом приходите туда по утрам, до двух часов дня, я буду ждать с топорами."),
    eff(setf("trail.started"), rel("trust", 2), memory("{player.name} согласил{g:ся|ась} расчистить со мной тропу к мельнице.", ["trail", "town_growth"])),
    nar("Новое задание — «Тропа к мельнице»: сложить 30 древесины у калитки северной тропы и три утра расчищать её с Ольденом."),
]})

# ---------- Калитка северной тропы (замок route.north_trail) ----------
scripts.append({"id": "dialogue.route.north", "mode": "dialogue", "steps": [
    IF({"flag": "trail.cleared"}, "done"),
    IF({"not": {"flag": "trail.started"}}, "closed"),
    IF({"not": {"flag": "trail.wood_given"}}, "wood"),
    IF({"all": [{"flag": "trail.last", "exists": True}, {"not": {"daysSince": {"flag": "trail.last", "gte": 1}}}]}, "today_done"),
    IF({"var": "time.minute", "gte": 840}, "late"),
    IF({"var": "player.energy", "lt": 25}, "tired"),
    IF({"flag": "trail.days", "gte": 2}, "day3"),
    IF({"flag": "trail.days", "gte": 1}, "day2"),
    goto("day1"),

    label("closed"),
    nar("Калитка на лесную тропу заперта, за ней бурелом и тёмные ели. На столбе записка Ольдена: тропу ещё не расчистили, ходить по ней пока опасно."),
    {"op": "end"},

    label("wood"),
    IF({"var": "inv.item.wood", "gte": 30}, "wood_ok"),
    nar("У калитки табличка рукой Ольдена: «Древесина для настила складывается здесь. Нужно 30 штук». Пока у тебя меньше, придётся ещё порубить."),
    {"op": "end"},
    label("wood_ok"),
    choice(opt("Сложить 30 древесины у калитки", "wood_put"), opt("Не сейчас", "wood_later")),
    label("wood_later"), {"op": "end"},
    label("wood_put"),
    eff(act("takeItem", item="item.wood", qty=30), setf("trail.wood_given")),
    nar("Ты складываешь брёвна ровной поленницей. Через минуту на ней появляется бумажка: «Принято. 30 штук. Начинаем завтра утром. О.»"),
    think("Когда он успел? Я даже шагов не {g:слышал|слышала}."),
    {"op": "end"},

    label("today_done"),
    nar("На сегодня расчистка закончена. Ольден ушёл на обход, приходи завтра утром."),
    {"op": "end"},
    label("late"),
    nar("Ольден приходит к тропе по утрам, до двух часов дня. Сейчас его здесь нет, только топоры аккуратно прислонены к столбу."),
    {"op": "end"},
    label("tired"),
    think("Сил на расчистку сегодня уже не хватит. Лучше выспаться и прийти завтра пораньше."),
    {"op": "end"},

    label("day1"),
    nar("Ольден уже ждёт у калитки, рядом с ним два топора и термос."),
    show(O, "happy"),
    say(O, "Начнём с краю. Валежник налево, сучья направо, а мысли о жизни оставим на обед.", "happy"),
    WORK,
    nar("Два часа вы растаскиваете бурелом. Ольден работает медленно, но ни разу не останавливается."),
    say(O, "Для первого дня отлично. Я записал двенадцать шагов тропы, а завтра запишем больше.", "happy"),
    eff(setf("trail.days", 1), {"setDay": "trail.last"}, rel("trust", 2)),
    nar("Расчистка тропы: 1 из 3. Приходи завтра утром."),
    {"op": "end"},

    label("day2"),
    nar("Сегодня Ольден ждёт у самого топкого места."),
    show(O),
    say(O, "Вот тут ваши брёвна и пригодятся. Без настила здесь можно потерять сапог, а при желании и два."),
    WORK,
    nar("Вы укладываете брёвна поперёк топи и проверяете каждое ногой. Ольден что-то тихо считает вслух."),
    say(O, "Знаете, я думал, что эту тропу расчистят уже после меня. Хорошо, что я ошибся. Это первая ошибка в моей книге, которой я рад.", "thoughtful"),
    eff(setf("trail.days", 2), {"setDay": "trail.last"}, rel("affection", 3)),
    nar("Расчистка тропы: 2 из 3. Остался последний участок."),
    {"op": "end"},

    label("day3"),
    nar("Последнее утро. Ольден сегодня пришёл раньше и уже снял очки, будто собирается смотреть далеко."),
    show(O, "happy"),
    say(O, "Последний участок. Если я правильно помню, а помню я всегда правильно, за этим поворотом будет мельница."),
    WORK,
    nar("Последний ствол откатывается в сторону, и между елей открывается старая мельница: крылья замерли, на двери висит ржавый замок."),
    say(O, "Вот она. Крыша держит, колесо на месте, а замок я открою, когда найду ключ. Он где-то в архиве, между прошлым и позапрошлым годом.", "happy"),
    say(O, "Спасибо вам, {player.name}. Запишу так: «Тропа к мельнице расчищена, работали двое». Это самая короткая и самая приятная запись за много лет.", "happy"),
    eff(setf("trail.days", 3), setf("trail.cleared"), setf("expansion.north_mill.cleared"),
        rel("trust", 5), rel("affection", 4),
        {"deed": {"npc": O, "type": "promise_kept", "event": "trail.cleared"}},
        memory("Мы с {player.name} расчистили тропу к мельнице. Три утра, тридцать брёвен, ни одной жалобы.", ["trail", "town_growth"], importance=0.8, valence=0.8)),
    nar("Задание выполнено: тропа к мельнице расчищена. Сама мельница пока заперта — Ольден ищет ключ в архиве."),
    {"op": "end"},

    label("done"),
    IF({"flag": "mill.open"}, "mill"),
    nar("Тропа к мельнице расчищена, настил через топь держит крепко. В конце тропы стоит мельница, пока запертая: Ольден всё ещё ищет ключ в архиве."),
    {"op": "end"},
    label("mill"),
    nar("По расчищенной тропе слышно, как на мельнице поскрипывают жернова."),
    choice(opt("Пойти на мельницу", "mill_go"), opt("Не сейчас", "mill_no")),
    label("mill_go"),
    eff(act("openMill")),
    label("mill_no"),
]})

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(root, "public", "data", "dialogues", "trail.json")
with open(out, "w", encoding="utf-8") as f:
    json.dump({"version": 1, "scripts": scripts}, f, ensure_ascii=False, indent=1)
    f.write("\n")
print("trail.json:", len(scripts))
