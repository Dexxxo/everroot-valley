"""Полная ревизия: съёмка из работающей сборки (vite preview на :4173).

python3 tools/audit/capture.py <группа> <папка>
Группы: menus, maps, spots, farm, characters, ui, weather.

Каждый кадр детерминирован: новая игра, имя «Аудит», карта/точка/сезон/время/погода заданы в
скрипте и записываются в shots.jsonl рядом с PNG. Погода ставится подменой sys.weather.at на время
съёмки (в обычной игре её выбирает сид). Заглушки и пустые места не дорисовываются.
"""
import asyncio
import json
import os
import sys

from PIL import Image
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
GROUP = sys.argv[1] if len(sys.argv) > 1 else ''
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp'
os.makedirs(OUT, exist_ok=True)
LOG = open(os.path.join(OUT, f'shots_{GROUP}.jsonl'), 'a', encoding='utf-8') if __name__ == '__main__' else open(os.devnull, 'w')
SEASONS = ['spring', 'summer', 'autumn', 'winter']
VN = "(()=>({c:[...document.querySelectorAll('.vn-choices button')].length,vn:!!document.querySelector('.vn'),skip:!!document.querySelector('.vn-skip'),sum:!!document.querySelector('.summary')}))()"


async def drain(pg, rounds=10):
    idle = 0
    while idle < rounds:
        st = await pg.evaluate(VN)
        if st['vn']:
            idle = 0
            if st['c']:
                await pg.locator('.vn-choices button').first.click()
            elif st['skip']:
                await pg.locator('.vn-skip').click()
            else:
                await pg.keyboard.press('Space')
        elif st['sum']:
            await pg.locator('.summary button').last.click()
            idle = 0
        else:
            idle += 1
        await pg.wait_for_timeout(150)


async def boot(p, hero='hero.male', vw=1280, vh=720, mobile=False):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={'width': vw, 'height': vh}, has_touch=mobile, is_mobile=mobile, device_scale_factor=1)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL)
    await pg.wait_for_timeout(2500)
    await pg.get_by_text('Новая игра').click()
    await pg.wait_for_timeout(900)
    await pg.locator(f'[data-hero="{hero}"]').click()
    await pg.locator('#hero-name').fill('Аудит')
    await pg.get_by_text('В дорогу').click()
    await pg.wait_for_timeout(2500)
    await drain(pg)
    await pg.evaluate("(()=>{const g=window.everroot; g.currentScene.runDialogue=async()=>{}; return 1})()")
    return b, pg, errs


async def place(pg, mp, spawn=None, x=None, y=None, season=1, minute=720, weather='sunny', flags=None, day=3):
    flags = flags or {}
    for _ in range(60):   # ждём мировую сцену (после пролога может идти заставка)
        if await pg.evaluate("(()=>!!(window.everroot.currentScene&&window.everroot.currentScene.map))()"):
            break
        await drain(pg, 2)
        await pg.wait_for_timeout(300)
    js = f"""(async()=>{{const g=window.everroot,s=g.session,sc=g.currentScene;
      s.calendar.seasonIndex={season}; s.clock.setMinute({minute});
      sc.sys.weather.at=()=>'{weather}'; sc.sys.weather.day=()=>({{morning:'{weather}'}});
      s.world.setFlag('prologue.eve',false);
      for (const [k,v] of Object.entries({json.dumps(flags)})) s.world.setFlag(k,v);
      if (sc.map.id!=='{mp}' || {str(bool(spawn)).lower()}) sc.transition('{mp}', {json.dumps(spawn) if spawn else 'undefined'});
      return 1}})()"""
    await pg.evaluate(js)
    await pg.wait_for_timeout(3200)
    await drain(pg, 4)
    if x is not None:
        await pg.evaluate(f"(()=>{{const sc=window.everroot.currentScene; sc.player.motor.teleport({x},{y}); sc.camera.centerOn({x},{y}); return 1}})()")
        await pg.wait_for_timeout(900)


async def view(pg, hud=True, player=True, scale=None):
    await pg.evaluate(f"""(()=>{{const g=window.everroot,sc=g.currentScene;
      {'g.settings.pixelScale=' + str(scale) + '; sc.resize(g.app.renderer.width,g.app.renderer.height);' if scale else ''}
      g.ui.style.visibility='{'visible' if hud else 'hidden'}'; sc.player.view.visible={str(player).lower()}; sc.shadow.visible={str(player).lower()}; return 1}})()""")
    await pg.wait_for_timeout(500)


async def shot(pg, name, meta, x2=False, clip=None):
    path = os.path.join(OUT, name + '.png')
    await pg.screenshot(path=path, clip=clip)
    if x2:
        im = Image.open(path)
        im.resize((im.width * 2, im.height * 2), Image.NEAREST).save(os.path.join(OUT, name + '_x2.png'))
    LOG.write(json.dumps({'file': name + '.png', **meta}, ensure_ascii=False) + '\n')
    LOG.flush()


async def panorama(pg, name, mp, meta):
    """Вся карта ×1 без интерфейса и героя; большие карты — кусками не больше 1536×1152."""
    size = await pg.evaluate("(()=>{const m=window.everroot.currentScene.map;return [m.width*m.tileSize,m.height*m.tileSize]})()")
    W, H = size
    await pg.evaluate("(()=>{const g=window.everroot,sc=g.currentScene; g.settings.pixelScale=1; g.ui.style.visibility='hidden'; sc.player.view.visible=false; sc.shadow.visible=false; sc.debugNoOcclusion=true; return 1})()")
    await pg.set_viewport_size({'width': min(W, 1536), 'height': min(H, 1152)})
    await pg.wait_for_timeout(500)
    tiles = []
    for cy in range(0, H, 1152):
        for cx in range(0, W, 1536):
            w, h = min(1536, W - cx), min(1152, H - cy)
            await pg.set_viewport_size({'width': w, 'height': h})
            await pg.evaluate(f"(()=>{{const g=window.everroot,sc=g.currentScene; sc.resize(g.app.renderer.width,g.app.renderer.height); sc.player.motor.teleport({cx + w / 2},{cy + h / 2}); sc.camera.centerOn({cx + w / 2},{cy + h / 2}); return 1}})()")
            await pg.wait_for_timeout(1300)
            p = os.path.join(OUT, f'_tile_{name}_{cx}_{cy}.png')
            await pg.screenshot(path=p)
            tiles.append((cx, cy, p))
    full = Image.new('RGB', (W, H))
    for cx, cy, p in tiles:
        full.paste(Image.open(p).convert('RGB'), (cx, cy))
        os.remove(p)
    full.save(os.path.join(OUT, name + '.png'))
    LOG.write(json.dumps({'file': name + '.png', 'map': mp, 'panorama': True, 'size': [W, H], **meta}, ensure_ascii=False) + '\n')
    LOG.flush()
    await pg.set_viewport_size({'width': 1280, 'height': 720})
    await pg.evaluate("(()=>{const g=window.everroot,sc=g.currentScene; g.settings.pixelScale=3; sc.debugNoOcclusion=false; g.ui.style.visibility='visible'; sc.player.view.visible=true; sc.shadow.visible=true; sc.resize(g.app.renderer.width,g.app.renderer.height); return 1})()")
    await pg.wait_for_timeout(400)


OUTDOOR = [('map.farm', 'farm'), ('map.settlement', 'town'), ('map.south_forest', 'south_forest')]
INDOOR = [('map.farmhouse', 'farmhouse'), ('map.shop', 'shop'), ('map.arden_house', 'arden_house')]


async def g_maps(p):
    b, pg, errs = await boot(p)
    for mp, n in OUTDOOR:
        for si, se in enumerate(SEASONS):
            await place(pg, mp, season=si, minute=720, weather='sunny' if si != 3 else 'cloudy')
            await panorama(pg, f'map_{n}_{se}_1200', mp, {'season': se, 'time': '12:00', 'weather': 'sunny' if si != 3 else 'cloudy'})
        await place(pg, mp, season=1, minute=1320)
        await panorama(pg, f'map_{n}_summer_2200', mp, {'season': 'summer', 'time': '22:00', 'weather': 'sunny'})
    for mp, n in INDOOR + [('map.town_sample', 'town_sample')]:
        await place(pg, mp, season=1, minute=720)
        await panorama(pg, f'map_{n}_1200', mp, {'season': 'summer', 'time': '12:00'})
        await place(pg, mp, season=1, minute=1320)
        await panorama(pg, f'map_{n}_2200', mp, {'season': 'summer', 'time': '22:00'})
    print('errors', errs[:5])
    await b.close()


async def g_weather(p):
    b, pg, errs = await boot(p)
    for mp, n, pt in (('map.farm', 'farm', (480, 360)), ('map.settlement', 'town', (800, 560)), ('map.south_forest', 'south_forest', (384, 288))):
        for w, si in (('rain', 1), ('storm', 1), ('windy', 2), ('snow', 3), ('blossom', 0), ('cloudy', 2)):
            await place(pg, mp, season=si, minute=780, weather=w, x=pt[0], y=pt[1])
            await view(pg, hud=True)
            await pg.wait_for_timeout(1200)
            await shot(pg, f'weather_{n}_{w}', {'map': mp, 'season': SEASONS[si], 'time': '13:00', 'weather': w, 'camera': pt, 'hud': True, 'viewport': '1280x720'})
    print('errors', errs[:5])
    await b.close()


# точки камеры: карта, имя, x, y (px мира), что смотрим
SPOTS = [
    ('map.farm', 'farm_house_yard', 300, 250, 'дом героя, двор, ящик отгрузки'),
    ('map.farm', 'farm_fields', 560, 420, 'поле под грядки'),
    ('map.farm', 'farm_exit_town', 930, 330, 'выход в город'),
    ('map.farm', 'farm_exit_forest', 480, 690, 'выход в южный лес'),
    ('map.settlement', 'town_entry', 80, 560, 'въезд с фермы, развилка, указатель'),
    ('map.settlement', 'town_quarter', 540, 500, 'квартал Томаса: дом, лавка, грядки'),
    ('map.settlement', 'town_plaza', 820, 580, 'площадь, фонтан, ратуша, доска'),
    ('map.settlement', 'town_cafe_bridge', 1130, 560, 'кофейня, главный мост'),
    ('map.settlement', 'town_jeweler_bar', 1000, 760, 'ювелирная, бар'),
    ('map.settlement', 'town_embankment', 650, 820, 'набережная, салон, южный мост'),
    ('map.settlement', 'town_west', 200, 660, 'кузня, дом Ольдена, переулок A/B'),
    ('map.settlement', 'town_renar', 1440, 480, 'двор Ренара, стадия 0'),
    ('map.settlement', 'town_north', 700, 250, 'северный луг, тропа к Виоле, мельничная тропа'),
    ('map.south_forest', 'forest_entry', 384, 80, 'вход в южный лес'),
    ('map.south_forest', 'forest_mid', 384, 300, 'середина леса'),
    ('map.shop', 'shop_inside', 112, 90, 'лавка Томаса внутри'),
    ('map.farmhouse', 'farmhouse_inside', 128, 100, 'дом героя внутри'),
    ('map.arden_house', 'arden_inside', 128, 90, 'дом Арденов внутри'),
]


async def g_spots(p):
    b, pg, errs = await boot(p)
    for mp, n, x, y, what in SPOTS:
        for minute, tag in ((720, '1200'), (1290, '2130')):
            await place(pg, mp, season=1, minute=minute, x=x, y=y)
            await view(pg, hud=True)
            await shot(pg, f'spot_{n}_{tag}_hud', {'map': mp, 'camera': [x, y], 'what': what, 'season': 'summer', 'time': tag, 'hud': True, 'viewport': '1280x720', 'pixelScale': 'default'})
            if tag == '1200':
                await view(pg, hud=False)
                await shot(pg, f'spot_{n}_{tag}', {'map': mp, 'camera': [x, y], 'what': what, 'season': 'summer', 'time': tag, 'hud': False, 'viewport': '1280x720'}, x2=False)
                await view(pg, hud=True)
    # зимой те же уличные точки
    for mp, n, x, y, what in SPOTS[:14]:
        await place(pg, mp, season=3, minute=720, weather='cloudy', x=x, y=y)
        await view(pg, hud=False)
        await shot(pg, f'spot_{n}_winter_1200', {'map': mp, 'camera': [x, y], 'what': what, 'season': 'winter', 'time': '12:00', 'hud': False})
        await view(pg, hud=True)
    print('errors', errs[:5])
    await b.close()


FARM_JS = """(()=>{const g=window.everroot,sc=g.currentScene,f=sc.sys.farming,M='map.farm',P={tillable:()=>true,blocked:()=>false},c=g.session.calendar;
  const out=[]; const X0=%d,Y0=%d;
  // ряд 0: вскопано; ряд 1: вскопано и полито; ряд 2..: посадки разного возраста; последний — спелые
  for(let i=0;i<8;i++){ f.till(M,X0+i,Y0,P); f.till(M,X0+i,Y0+1,P); f.water(M,X0+i,Y0+1); }
  const seeds=['item.seeds_turnip','item.seeds_radish','item.seeds_peas'];
  for(let r=0;r<3;r++) for(let i=0;i<8;i++){ f.till(M,X0+i,Y0+2+r,P); out.push(f.plant(M,X0+i,Y0+2+r,seeds[r],c.season,c.totalDays).ok); }
  return out.filter(Boolean).length})()"""


async def g_farm(p):
    b, pg, errs = await boot(p)
    await place(pg, 'map.farm', season=0, minute=600, x=560, y=430)
    n = await pg.evaluate(FARM_JS % (30, 24))
    await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.farmLayer.rebuild('map.farm'); return 1})()")
    await pg.wait_for_timeout(800)
    await view(pg, hud=True)
    await shot(pg, 'farm_day0_tilled_watered_planted', {'map': 'map.farm', 'season': 'spring', 'planted': n, 'rows': 'вскопано / полито / репа / редис / горох'})
    for d in (2, 3, 3):
        await pg.evaluate(f"(()=>{{const sc=window.everroot.currentScene,f=sc.sys.farming; for(let i=0;i<{d};i++){{ f.cellsOn('map.farm').forEach(c=>{{ if(c.cell.crop) f.water('map.farm',c.x,c.y); }}); f.growDay(); }} sc.farmLayer.rebuild('map.farm'); return 1}})()")
        await pg.wait_for_timeout(800)
        await shot(pg, f'farm_growth_plus{d}', {'map': 'map.farm', 'season': 'spring', 'grow_days_added': d})
    await view(pg, hud=False, scale=4)
    await shot(pg, 'farm_growth_closeup_x4', {'map': 'map.farm', 'pixelScale': 4})
    await view(pg, hud=True, scale=3)
    await pg.evaluate("(()=>{const sc=window.everroot.currentScene,f=sc.sys.farming; f.applySeason('summer'); window.everroot.session.calendar.seasonIndex=1; sc.farmLayer.rebuild('map.farm'); return 1})()")
    await pg.wait_for_timeout(1500)
    await shot(pg, 'farm_season_change_withered', {'map': 'map.farm', 'season': 'summer', 'note': 'applySeason: весенние культуры увяли'})
    print('errors', errs[:5])
    await b.close()


DIALOGUES = [('npc.thomas', 'dialogue.thomas.talk'), ('npc.village_head', 'dialogue.village_head.talk'), ('npc.faris', 'dialogue.faris.talk'),
             ('npc.selin', 'dialogue.selin.talk'), ('npc.irvin', 'dialogue.irvin.talk'), ('npc.sandra', 'dialogue.pilot.sandra_cafe')]


async def g_characters(p):
    for hero in ('hero.male', 'hero.female'):
        for vw, vh, tag in ((1280, 720, 'pc'), (844, 390, 'phone')):
            b, pg, errs = await boot(p, hero=hero, vw=vw, vh=vh, mobile=tag == 'phone')
            await place(pg, 'map.settlement', season=1, minute=720, x=820, y=600)
            for d in ('down', 'left', 'right', 'up'):
                await pg.evaluate(f"(()=>{{const sc=window.everroot.currentScene; sc.player.facing='{d}'; sc.player.motor&&(sc.player.motor.facing='{d}'); return 1}})()")
                await pg.wait_for_timeout(300)
            if tag == 'pc':
                await view(pg, hud=False, scale=4)
                for d, key in (('down', 'ArrowDown'), ('left', 'ArrowLeft'), ('right', 'ArrowRight'), ('up', 'ArrowUp')):
                    await pg.keyboard.down(key)
                    await pg.wait_for_timeout(350)
                    await shot(pg, f'char_{hero.split(".")[1]}_walk_{d}', {'hero': hero, 'dir': d, 'pixelScale': 4, 'note': 'кадр во время ходьбы'})
                    await pg.keyboard.up(key)
                    await pg.wait_for_timeout(500)
                    await shot(pg, f'char_{hero.split(".")[1]}_idle_{d}', {'hero': hero, 'dir': d, 'pixelScale': 4})
                await view(pg, hud=True, scale=3)
            # портреты жителей в диалоге: реальные сценарии, первый экран
            if hero == 'hero.male':
                await pg.evaluate("(()=>{const g=window.everroot; delete g.currentScene.runDialogue; return 1})()")
                for npc, sid in DIALOGUES:
                    ok = await pg.evaluate(f"(()=>{{const g=window.everroot; if(!g.content.scripts?.find && !g.content) return 0; const sc=g.currentScene; try{{ sc.runDialogue('{sid}'); return 1 }}catch(e){{ return String(e) }} }})()")
                    await pg.wait_for_timeout(1600)
                    for step in range(2):
                        await shot(pg, f'dialogue_{tag}_{npc.split(".")[1]}_{step}', {'npc': npc, 'script': sid, 'viewport': f'{vw}x{vh}', 'step': step, 'ok': ok})
                        st = await pg.evaluate(VN)
                        if not st['vn']:
                            break
                        if st['c']:
                            break
                        await pg.keyboard.press('Space')
                        await pg.wait_for_timeout(700)
                    await drain(pg, 4)
                    await pg.keyboard.press('Escape')
                    await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.closeModal&&sc.closeModal(); sc.pendingAction=null; return 1})()")
                    await pg.wait_for_timeout(500)
                    await pg.keyboard.press('Escape')
                    await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.closeModal&&sc.closeModal(); return 1})()")
                    await pg.wait_for_timeout(300)
            print(hero, tag, 'errors', errs[:5])
            await b.close()


VIEWPORTS = [(1280, 720, 'pc720', False), ] if os.environ.get('ONLY720') else [(360, 800, 'ph360', True), (390, 844, 'ph390', True), (844, 390, 'land844', True)]


async def g_ui(p):
    for vw, vh, tag, mob in VIEWPORTS:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': vw, 'height': vh}, has_touch=mob, is_mobile=mob)
        pg = await ctx.new_page()
        await pg.goto(URL)
        await pg.wait_for_timeout(2800)
        await shot(pg, f'ui_{tag}_main_menu', {'screen': 'main_menu', 'viewport': f'{vw}x{vh}'})
        if await pg.locator('.rotate-hint').is_visible():
            LOG.write(json.dumps({'file': f'ui_{tag}_main_menu.png', 'note': 'книжная ориентация: игра просит повернуть телефон, меню недоступно'}, ensure_ascii=False) + '\n')
            await b.close()
            continue
        await pg.get_by_text('Новая игра').click()
        await pg.wait_for_timeout(1000)
        await shot(pg, f'ui_{tag}_create_empty', {'screen': 'character_creation', 'state': 'пусто', 'viewport': f'{vw}x{vh}'})
        await pg.locator('button[type=submit]').click()
        await pg.wait_for_timeout(400)
        await shot(pg, f'ui_{tag}_create_error', {'screen': 'character_creation', 'state': 'ошибка: без имени', 'viewport': f'{vw}x{vh}'})
        await pg.locator('#hero-name').fill('Аудит')
        await pg.get_by_text('В дорогу').click()
        await pg.wait_for_timeout(2200)
        st = await pg.evaluate(VN)
        if st['vn']:
            await shot(pg, f'ui_{tag}_intro_dialogue', {'screen': 'intro_dialogue', 'viewport': f'{vw}x{vh}'})
        await drain(pg)
        await place(pg, 'map.farm', season=0, minute=540, x=300, y=260)
        await shot(pg, f'ui_{tag}_hud_farm', {'screen': 'hud', 'map': 'map.farm', 'viewport': f'{vw}x{vh}'})
        for btn, nm in (('inventory', 'inventory_start'), ('journal', 'journal'), ('map', 'map'), ('menu', 'game_menu')):
            await pg.evaluate(f"(()=>{{window.everroot.currentScene.onHudButton('{btn}'); return 1}})()")
            await pg.wait_for_timeout(700)
            await shot(pg, f'ui_{tag}_{nm}', {'screen': nm, 'viewport': f'{vw}x{vh}'})
            await pg.keyboard.press('Escape')
            await pg.wait_for_timeout(500)
            await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.closeModal&&sc.closeModal(); return 1})()")
            await pg.wait_for_timeout(300)
        # заполненный инвентарь
        await pg.evaluate("(()=>{const s=window.everroot.session; for(const it of window.everroot.content.items.slice(0,40)) s.inventory.add(it.id, 7); return 1})()")
        await pg.evaluate("(()=>{window.everroot.currentScene.onHudButton('inventory'); return 1})()")
        await pg.wait_for_timeout(700)
        await shot(pg, f'ui_{tag}_inventory_full', {'screen': 'inventory', 'state': 'заполнен', 'viewport': f'{vw}x{vh}'})
        await pg.keyboard.press('Escape')
        await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.closeModal&&sc.closeModal(); return 1})()")
        await pg.wait_for_timeout(400)
        # отгрузка, лавка, строительство
        for js, nm in (("sc.openPanel((c)=>{return sc.constructor.__ship?null:null})", None),):
            pass
        await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.openShopPanel('shop.seeds'); return 1})()")
        await pg.wait_for_timeout(800)
        await shot(pg, f'ui_{tag}_shop', {'screen': 'shop', 'viewport': f'{vw}x{vh}'})
        await pg.keyboard.press('Escape')
        await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.closeModal&&sc.closeModal(); return 1})()")
        await pg.wait_for_timeout(400)
        await pg.evaluate("(()=>{window.everroot.currentScene.onHudButton('build'); return 1})()")
        await pg.wait_for_timeout(900)
        await shot(pg, f'ui_{tag}_build_mode', {'screen': 'build', 'viewport': f'{vw}x{vh}'})
        await pg.keyboard.press('Escape')
        await pg.wait_for_timeout(500)
        # письмо и утренняя сводка — через конец дня
        await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.endDay&&sc.endDay('sleep'); return 1})()")
        await pg.wait_for_timeout(4500)
        await shot(pg, f'ui_{tag}_morning', {'screen': 'morning_summary_or_letter', 'viewport': f'{vw}x{vh}'})
        await b.close()
        print(tag, 'done')


async def g_menus(p):
    """Книга общины и мельница (через их сценарии), доска объявлений, календарь событий."""
    b, pg, errs = await boot(p)
    await pg.evaluate("(()=>{const g=window.everroot,s=g.session; s.world.setFlag('community.book.open',true); s.world.setFlag('mill.open',true); delete g.currentScene.runDialogue; return 1})()")
    await place(pg, 'map.settlement', season=0, minute=720, x=820, y=480)
    for sid, nm in (('dialogue.townhall.door', 'community_book'), ('dialogue.settlement.notice_board', 'notice_board')):
        await pg.evaluate(f"(()=>{{window.everroot.currentScene.runDialogue('{sid}'); return 1}})()")
        await pg.wait_for_timeout(1400)
        for _ in range(10):
            st = await pg.evaluate(VN)
            if st['c']:
                await shot(pg, f'menu_{nm}_choice', {'screen': nm})
                await pg.locator('.vn-choices button').first.click()
                break
            if not st['vn']:
                break
            await pg.keyboard.press('Space')
            await pg.wait_for_timeout(500)
        await pg.wait_for_timeout(1200)
        await shot(pg, f'menu_{nm}', {'screen': nm})
        await pg.keyboard.press('Escape')
        await pg.evaluate("(()=>{const sc=window.everroot.currentScene; sc.closeModal&&sc.closeModal(); return 1})()")
        await drain(pg, 4)
    print('errors', errs[:5])
    await b.close()


async def g_dialogues(p):
    for vw, vh, tag, mob in ((1280, 720, 'pc', False), (844, 390, 'phone', True)):
        for npc, sid in DIALOGUES:
            b, pg, errs = await boot(p, vw=vw, vh=vh, mobile=mob)
            await place(pg, 'map.settlement', season=1, minute=720, x=820, y=600)
            await pg.evaluate("(()=>{const g=window.everroot; delete g.currentScene.runDialogue; return 1})()")
            await pg.evaluate(f"(()=>{{window.everroot.currentScene.runDialogue('{sid}'); return 1}})()")
            await pg.wait_for_timeout(2600)
            await shot(pg, f'dialogue_{tag}_{npc.split(".")[1]}_0', {'npc': npc, 'script': sid, 'viewport': f'{vw}x{vh}', 'step': 0})
            await pg.keyboard.press('Space')
            await pg.wait_for_timeout(2200)
            await shot(pg, f'dialogue_{tag}_{npc.split(".")[1]}_1', {'npc': npc, 'script': sid, 'viewport': f'{vw}x{vh}', 'step': 1})
            print(tag, npc, errs[:2])
            await b.close()


async def g_heroes(p):
    for hero in ('hero.male', 'hero.female'):
        b, pg, errs = await boot(p, hero=hero)
        await place(pg, 'map.settlement', season=1, minute=720, x=820, y=600)
        await view(pg, hud=False, scale=4)
        for d, key in (('down', 'ArrowDown'), ('left', 'ArrowLeft'), ('right', 'ArrowRight'), ('up', 'ArrowUp')):
            await pg.keyboard.down(key)
            await pg.wait_for_timeout(350)
            await shot(pg, f'char_{hero.split(".")[1]}_walk_{d}', {'hero': hero, 'dir': d, 'pixelScale': 4, 'note': 'кадр во время ходьбы'})
            await pg.keyboard.up(key)
            await pg.wait_for_timeout(500)
            await shot(pg, f'char_{hero.split(".")[1]}_idle_{d}', {'hero': hero, 'dir': d, 'pixelScale': 4})
        await b.close()


async def main():
    async with async_playwright() as p:
        await {'maps': g_maps, 'weather': g_weather, 'spots': g_spots, 'farm': g_farm, 'characters': g_characters, 'ui': g_ui, 'menus': g_menus, 'dialogues': g_dialogues, 'heroes': g_heroes}[GROUP](p)

if __name__ == '__main__':
    asyncio.run(main())
