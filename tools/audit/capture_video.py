"""Короткие ролики сценариев для ревизии (реальный ввод с клавиатуры, реальная сборка).

python3 tools/audit/capture_video.py <сценарий> <папка>
Сценарии: move_doors, tools, farm_day, npc_talk, village, mobile.
Запись идёт с момента загрузки; в ролик вырезается только сам сценарий (метки START/END).
"""
import asyncio
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capture import VN, drain, place  # noqa: E402
from playwright.async_api import async_playwright  # noqa: E402

URL = 'http://localhost:4173/'
NAME, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
TMP = f'/tmp/audit_vid_{NAME}'


async def hold(pg, key, ms):
    await pg.keyboard.down(key)
    await pg.wait_for_timeout(ms)
    await pg.keyboard.up(key)


async def press(pg, key, times=1, gap=450):
    for _ in range(times):
        await pg.keyboard.press(key)
        await pg.wait_for_timeout(gap)


async def run():
    async with async_playwright() as p:
        mobile = NAME == 'mobile'
        vw, vh = (844, 390) if mobile else (1280, 720)
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': vw, 'height': vh}, record_video_dir=TMP, record_video_size={'width': vw, 'height': vh}, has_touch=mobile, is_mobile=mobile)
        t0 = time.monotonic()
        pg = await ctx.new_page()
        notes = []
        await pg.goto(URL)
        await pg.wait_for_timeout(2500)
        await pg.get_by_text('Новая игра').click()
        await pg.wait_for_timeout(900)
        await pg.locator('#hero-name').fill('Аудит')
        await pg.get_by_text('В дорогу').click()
        await pg.wait_for_timeout(2500)
        await drain(pg)
        await pg.evaluate("(()=>{const g=window.everroot,s=g.session; for (const [id,n] of [['item.tool.hoe',1],['item.tool.watering_can',1],['item.seeds_turnip',10],['item.tool.axe',1],['item.tool.pickaxe',1],['item.tool.scythe',1]]) s.inventory.add(id,n); return 1})()")
        if NAME != 'npc_talk':
            await pg.evaluate("(()=>{window.everroot.currentScene.runDialogue=async()=>{}; return 1})()")
        start = None

        def mark(label):
            notes.append({'t': round(time.monotonic() - t0 - (start or 0), 1), 'what': label})

        if NAME == 'move_doors':
            await place(pg, 'map.farm', season=0, minute=600, x=300, y=300)
            start = time.monotonic() - t0
            mark('ферма: ходьба к дому (стрелки)')
            await hold(pg, 'ArrowUp', 900)
            await hold(pg, 'ArrowLeft', 700)
            mark('вход в дом (переход карты)')
            await pg.evaluate("(()=>{window.everroot.currentScene.transition('map.farmhouse'); return 1})()")
            await pg.wait_for_timeout(2500)
            await hold(pg, 'ArrowUp', 1200)
            await hold(pg, 'ArrowRight', 900)
            await hold(pg, 'ArrowDown', 1400)
            mark('выход к ферме, путь к городу')
            await pg.evaluate("(()=>{window.everroot.currentScene.transition('map.farm'); return 1})()")
            await pg.wait_for_timeout(2500)
            await hold(pg, 'ArrowRight', 1500)
            mark('город: въезд, заход в лавку через дверь')
            await pg.evaluate("(()=>{window.everroot.currentScene.transition('map.settlement','spawn.shop_door'); return 1})()")
            await pg.wait_for_timeout(2600)
            await hold(pg, 'ArrowUp', 600)
            await pg.evaluate("(()=>{window.everroot.currentScene.transition('map.shop'); return 1})()")
            await pg.wait_for_timeout(2500)
            await hold(pg, 'ArrowUp', 1200)
            await hold(pg, 'ArrowDown', 1500)
        elif NAME == 'tools':
            await place(pg, 'map.farm', season=0, minute=600, x=560, y=430)
            start = time.monotonic() - t0
            mark('мотыга: 3 клетки')
            await press(pg, 'Digit4')
            for _ in range(3):
                await press(pg, 'Space', 1, 700)
                await hold(pg, 'ArrowRight', 280)
            mark('семена репы')
            await hold(pg, 'ArrowLeft', 840)
            await press(pg, 'Digit6')
            for _ in range(3):
                await press(pg, 'Space', 1, 600)
                await hold(pg, 'ArrowRight', 280)
            mark('лейка')
            await hold(pg, 'ArrowLeft', 840)
            await press(pg, 'Digit5')
            for _ in range(3):
                await press(pg, 'Space', 1, 700)
                await hold(pg, 'ArrowRight', 280)
            mark('промах мотыгой по траве/дорожке, кирка по камню, топор по дереву (ближайшие)')
            await press(pg, 'Digit8')
            await hold(pg, 'ArrowDown', 500)
            await press(pg, 'Space', 3, 700)
            await press(pg, 'Digit7')
            await hold(pg, 'ArrowLeft', 900)
            await press(pg, 'Space', 4, 700)
            await press(pg, 'Digit9')
            await press(pg, 'Space', 3, 600)
        elif NAME == 'farm_day':
            await place(pg, 'map.farm', season=0, minute=1260, x=320, y=300)
            await pg.evaluate("""(()=>{const sc=window.everroot.currentScene,f=sc.sys.farming,P={tillable:()=>true,blocked:()=>false},c=window.everroot.session.calendar;
              for(let i=0;i<5;i++){f.till('map.farm',18+i,18,P); f.plant('map.farm',18+i,18,'item.seeds_turnip',c.season,c.totalDays); f.water('map.farm',18+i,18);} sc.farmLayer.rebuild('map.farm'); return 1})()""")
            await pg.wait_for_timeout(600)
            start = time.monotonic() - t0
            mark('вечер: грядки политы, отгрузка')
            await pg.evaluate("(()=>{window.everroot.currentScene.player.motor.teleport(300,300);return 1})()")
            await pg.wait_for_timeout(1500)
            mark('сон: конец дня, утренняя сводка')
            await pg.evaluate("(()=>{window.everroot.currentScene.endDay('sleep'); return 1})()")
            await pg.wait_for_timeout(5000)
            await pg.screenshot(path=os.path.join(OUT, 'video_farm_day_morning.png'))
            await drain(pg, 4)
            await pg.wait_for_timeout(1500)
            mark('утро: ростки выросли, сухие грядки')
            await pg.evaluate("(()=>{window.everroot.currentScene.player.motor.teleport(320,300);return 1})()")
            await hold(pg, 'ArrowDown', 900)
            await pg.wait_for_timeout(1500)
        elif NAME == 'npc_talk':
            await place(pg, 'map.shop', season=0, minute=660, x=112, y=110)
            start = time.monotonic() - t0
            mark('лавка: подход к Томасу, разговор (E)')
            await hold(pg, 'ArrowUp', 500)
            await press(pg, 'KeyE', 1, 1500)
            for _ in range(6):
                st = await pg.evaluate(VN)
                if not st['vn']:
                    break
                if st['c']:
                    await pg.wait_for_timeout(1200)
                    await pg.locator('.vn-choices button').first.click()
                else:
                    await press(pg, 'Space', 1, 1300)
            mark('после разговора: торговля / возвращение к работе')
            await pg.wait_for_timeout(2500)
            await pg.keyboard.press('Escape')
            await pg.wait_for_timeout(1500)
        elif NAME == 'village':
            await place(pg, 'map.settlement', 'spawn.from_farm', season=1, minute=1060)
            await pg.evaluate("(()=>{const g=window.everroot;g.session.clock.resume&&g.session.clock.resume('menu');return 1})()")
            start = time.monotonic() - t0
            mark('вечер 17:40: от въезда к площади и мосту, фонари, дым, вода')
            await hold(pg, 'ArrowRight', 9000)
            await hold(pg, 'ArrowDown', 900)
            await hold(pg, 'ArrowRight', 5000)
            mark('ночь: тот же мост 22:00')
            await pg.evaluate("(()=>{window.everroot.session.clock.setMinute(1320);return 1})()")
            await pg.wait_for_timeout(2500)
            await hold(pg, 'ArrowLeft', 4000)
        elif NAME == 'mobile':
            await place(pg, 'map.farm', season=0, minute=600, x=300, y=300)
            start = time.monotonic() - t0
            mark('телефон 844×390: виртуальный джойстик — ходьба')
            box = await pg.locator('.touch-stick, .touch-joystick, .joystick').first.bounding_box() if await pg.locator('.touch-stick, .touch-joystick, .joystick').count() else None
            if box:
                cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
                await pg.mouse.move(cx, cy)
                await pg.mouse.down()
                await pg.mouse.move(cx + 40, cy, steps=6)
                await pg.wait_for_timeout(1500)
                await pg.mouse.move(cx, cy - 40, steps=6)
                await pg.wait_for_timeout(1200)
                await pg.mouse.up()
            else:
                notes.append({'what': 'джойстик не найден по селектору — ходьба клавишами'})
                await hold(pg, 'ArrowRight', 1500)
            mark('сумка, дневник, карта — кнопки HUD касанием')
            for sel in ('Сумка', 'Дневник', 'Карта'):
                loc = pg.get_by_text(sel, exact=True)
                if await loc.count():
                    await loc.first.dispatch_event('click')
                    await pg.wait_for_timeout(1500)
                    await pg.keyboard.press('Escape')
                    await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.closeModal&&sc.closeModal(); return 1})()")
                    await pg.wait_for_timeout(700)
        end = time.monotonic() - t0
        await ctx.close()
        await b.close()
        webm = [os.path.join(TMP, f) for f in os.listdir(TMP) if f.endswith('.webm')][-1]
        mp4 = os.path.join(OUT, f'video_{NAME}.mp4')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', f'{start:.2f}', '-t', f'{end - start:.2f}', '-i', webm,
                        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-an', mp4], check=True)
        json.dump({'file': os.path.basename(mp4), 'viewport': f'{vw}x{vh}', 'duration_s': round(end - start, 1), 'timeline': notes},
                  open(os.path.join(OUT, f'video_{NAME}.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(NAME, 'ok', round(end - start, 1))

asyncio.run(run())
