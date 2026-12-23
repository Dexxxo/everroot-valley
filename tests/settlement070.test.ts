/** 07.0, этапы D–E: участки, заселение только по готовому пакету, закрытые пути. */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentDatabase } from '../src/core/Content';
import { GameSession } from '../src/core/Session';
import { WorldState } from '../src/core/WorldState';
import { SettlementSystem, type EverwoodConfig } from '../src/systems/SettlementSystem';
import { ROOT } from './helpers';

let content: ContentDatabase;
const profile = { name: 'Тест', farmName: 'Ручей', hero: 'hero.male', favoriteActivity: 'farming' } as never;
beforeAll(async () => {
  globalThis.fetch = (async (url: string) => {
    const rel = String(url).replace(/^.*?data\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(resolve(ROOT, 'public/data', rel), 'utf8')) };
  }) as never;
  content = new ContentDatabase('/');
  await content.load();
});
const reload = (s: GameSession) => GameSession.fromSave(content, JSON.parse(JSON.stringify({ ...s.toSave('t'), version: 3, savedAt: 0 })));

describe('Эвервуд: участки и пути', () => {
  it('новая игра: стартовые дома заселены, A и B пустуют, все три пути закрыты; флаги для диалогов', () => {
    const s = GameSession.newGame(content, profile);
    const st = s.systems.settlement!;
    expect(['plot.thomas', 'plot.arden', 'plot.townhall'].map((p) => st.plotStage(p))).toEqual(['OCCUPIED', 'OCCUPIED', 'OCCUPIED']);
    expect(st.plotStage('plot.house_a')).toBe('VACANT_HERITAGE');
    expect(['route.east_road', 'route.south_bridge', 'route.north_trail'].some((r) => st.routeOpen(r))).toBe(false);
    expect(s.world.getFlag('everwood.route.route.south_bridge')).toBe('CLOSED_REPAIR');
  });

  it('без пакетов прибытия за целый год никто не переезжает и пути не открываются', async () => {
    let s = GameSession.newGame(content, profile);
    for (let d = 0; d < 112; d++) await s.systems.endDay('sleep');
    s = reload(s);
    expect(s.systems.settlement!.plotStage('plot.house_b')).toBe('VACANT_HERITAGE');
    expect(s.systems.settlement!.routeOpen('route.south_bridge')).toBe(false);
  });

  it('южный лес: калитка закрыта, пока не сделаны первые грядки; утром после этого путь открыт', async () => {
    const s = GameSession.newGame(content, profile);
    const st = s.systems.settlement!;
    expect(st.routeOpen('route.south_forest')).toBe(false);
    await s.systems.endDay('sleep');
    expect(st.routeOpen('route.south_forest')).toBe(false);
    s.world.setFlag('quest.done.quest.first_field', true);
    const r = await s.systems.endDay('sleep');
    expect(st.routeOpen('route.south_forest')).toBe(true);
    expect(s.world.getFlag('everwood.route.route.south_forest.open')).toBe(true);
    expect(r!.events.some((e) => /южный лес/.test(e))).toBe(true);
    expect(st.routeForBarrier('farm:route_south_forest')?.id).toBe('route.south_forest');
    const back = reload(s);
    expect(back.systems.settlement!.routeOpen('route.south_forest')).toBe(true);
  });

  it('с готовым пакетом: по одной стадии за утро, с интервалами, только одна стройка', () => {
    const cfg: EverwoodConfig = {
      version: 1,
      plots: [
        { id: 'p1', map: 'm', stage: 'VACANT_HERITAGE' },
        { id: 'p2', map: 'm', stage: 'RESERVED' },
      ],
      routes: [{ id: 'r', map: 'm', barrier: 'b', state: 'READY_TO_OPEN', destination: { map: 'map.x', spawn: 's', returnSpawn: 'r' }, reason: '' }],
      arrivals: [
        { id: 'a1', plot: 'p1', npc: 'npc.x', days: { ANNOUNCED: 1, SURVEYED: 2, UNDER_CONSTRUCTION: 3, READY: 1 }, stageAssets: {}, interiorMap: 'map.x' },
        { id: 'a2', plot: 'p2', npc: 'npc.y', days: { ANNOUNCED: 1, SURVEYED: 1, UNDER_CONSTRUCTION: 1, READY: 1 }, stageAssets: {}, interiorMap: 'map.y' },
      ],
    };
    const w = new WorldState();
    let mapsReady = false;
    const sys = new SettlementSystem(cfg, w, { packageReady: () => true, mapReady: () => mapsReady, flag: () => undefined });
    const seen: string[] = [];
    for (let day = 1; day <= 12; day++) seen.push(...sys.morning(day));
    expect(seen.filter((c) => c.startsWith('p1:'))).toEqual(['p1:ANNOUNCED', 'p1:SURVEYED', 'p1:UNDER_CONSTRUCTION', 'p1:READY', 'p1:OCCUPIED']);
    // p2 начинается только после заселения p1.
    expect(seen.indexOf('p2:ANNOUNCED')).toBeGreaterThan(seen.indexOf('p1:OCCUPIED'));
    // Путь не открывается, пока нет карты назначения.
    expect(sys.routeOpen('r')).toBe(false);
    mapsReady = true;
    sys.morning(13);
    expect(sys.routeOpen('r')).toBe(true);
  });

  it('неготовый пакет не двигает участок', () => {
    const cfg: EverwoodConfig = { version: 1, plots: [{ id: 'p', map: 'm', stage: 'RESERVED' }], routes: [], arrivals: [{ id: 'a', plot: 'p', npc: 'npc.none', days: { ANNOUNCED: 1, SURVEYED: 1, UNDER_CONSTRUCTION: 1, READY: 1 }, stageAssets: {}, interiorMap: 'map.none' }] };
    const sys = new SettlementSystem(cfg, new WorldState(), { packageReady: () => false, mapReady: () => false, flag: () => undefined });
    for (let d = 1; d < 30; d++) sys.morning(d);
    expect(sys.plotStage('p')).toBe('RESERVED');
  });
});
