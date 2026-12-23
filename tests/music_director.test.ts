import { describe, expect, it } from 'vitest';
import { MusicDirector, dayPart, pickAmbience, pickMusic, type MusicContext } from '../src/systems/MusicDirector';

const ctx = (o: Partial<MusicContext> = {}): MusicContext => ({ mapId: 'map.farm', season: 'spring', minute: 10 * 60, weather: 'sunny', ...o });

class FakeAudio {
  musicId: string | null = null;
  files = new Set<string>();
  calls: string[][] = [];
  stops = 0;
  async playMusicFirst(ids: string[]): Promise<string | null> {
    this.calls.push(ids);
    const id = ids.find((x) => this.files.has(x)) ?? null;
    if (id) this.musicId = id;
    return id;
  }
  stopMusic(): void {
    this.musicId = null;
    this.stops++;
  }
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('выбор музыки', () => {
  it('время суток', () => {
    expect(dayPart(6 * 60)).toBe('day');
    expect(dayPart(18 * 60)).toBe('evening');
    expect(dayPart(22 * 60)).toBe('night');
    expect(dayPart(25 * 60)).toBe('night');
  });

  it('ферма по сезону, вечер, дождь, ночь', () => {
    expect(pickMusic(ctx({ season: 'autumn' }))[0]).toBe('music.farm_autumn_day');
    expect(pickMusic(ctx({ minute: 19 * 60 }))[0]).toBe('music.farm_evening');
    expect(pickMusic(ctx({ weather: 'rain' }))[0]).toBe('music.town_rain');
    expect(pickMusic(ctx({ minute: 23 * 60 }))).toEqual(['music.farm_night']);
  });

  it('город: зима с запасным треком, ночью тишина, праздник важнее всего', () => {
    expect(pickMusic(ctx({ mapId: 'map.settlement', season: 'winter' }))).toEqual(['music.town_day_winter', 'music.town_day']);
    expect(pickMusic(ctx({ mapId: 'map.settlement', minute: 23 * 60 }))).toEqual([]);
    expect(pickMusic(ctx({ mapId: 'map.settlement', festival: 'festival.spring_harvest' }))[0]).toBe('music.festival_spring_harvest');
  });

  it('помещения и эмбиент', () => {
    expect(pickMusic(ctx({ mapId: 'map.farmhouse' }))).toEqual(['music.home']);
    expect(pickMusic(ctx({ mapId: 'map.shop' }))[0]).toBe('music.shop_thomas');
    expect(pickAmbience(ctx({ mapId: 'map.shop' })).base).toBeNull();
    expect(pickAmbience(ctx()).base).toBe('ambience.farm_day');
    expect(pickAmbience(ctx({ minute: 23 * 60 })).base).toBe('ambience.night_wind');
    expect(pickAmbience(ctx({ weather: 'rain' })).base).toBe('ambience.grey_wind');
  });
});

describe('MusicDirector', () => {
  it('трек → пауза → трек', async () => {
    const a = new FakeAudio();
    a.files.add('music.farm_spring_day');
    const d = new MusicDirector(a, [30, 30], () => 0);
    d.update(0, ctx(), true);
    await flush();
    expect(a.musicId).toBe('music.farm_spring_day');
    a.musicId = null;
    d.ended();
    d.update(10, ctx());
    await flush();
    expect(a.calls.length).toBe(1);
    d.update(25, ctx());
    await flush();
    expect(a.calls.length).toBe(2);
    expect(a.musicId).toBe('music.farm_spring_day');
  });

  it('нет файла — не стучится каждую секунду', async () => {
    const a = new FakeAudio();
    const d = new MusicDirector(a, [30, 30], () => 0);
    d.update(0, ctx(), true);
    await flush();
    for (let i = 0; i < 20; i++) {
      d.update(1, ctx());
      await flush();
    }
    expect(a.calls.length).toBe(1);
  });

  it('вечер не обрывает трек, а ночь и смена карты — да', async () => {
    const a = new FakeAudio();
    for (const f of ['music.farm_spring_day', 'music.farm_evening', 'music.town_day']) a.files.add(f);
    const d = new MusicDirector(a, [30, 30], () => 0);
    d.update(0, ctx(), true);
    await flush();
    d.update(1, ctx({ minute: 18 * 60 + 5 }));
    await flush();
    expect(a.musicId).toBe('music.farm_spring_day');
    d.update(1, ctx({ mapId: 'map.settlement', minute: 18 * 60 + 5 }));
    await flush();
    expect(a.calls.at(-1)).toEqual(['music.town_evening']);
    a.musicId = 'music.town_day';
    d.update(1, ctx({ mapId: 'map.settlement', minute: 22 * 60 }));
    expect(a.stops).toBe(1);
  });

  it('сцена держит свою музыку', async () => {
    const a = new FakeAudio();
    a.files.add('music.farm_spring_day');
    const d = new MusicDirector(a);
    d.hold(true);
    d.update(0, ctx(), true);
    await flush();
    expect(a.calls.length).toBe(0);
    d.hold(false);
    d.update(0, ctx(), true);
    await flush();
    expect(a.musicId).toBe('music.farm_spring_day');
  });
});
