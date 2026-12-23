/**
 * Фоновая музыка и эмбиент по месту, сезону, времени суток, погоде и празднику
 * (ТЗ: docs/MUSIC_BRIEF.md).
 *
 * Правила:
 * - трек играет один раз, затем пауза 30–90 с только с эмбиентом, затем следующий;
 * - с 22:00 до 06:00 на улице музыка стихает (ночью — только тихий трек фермы, если он есть);
 * - смена карты переключает музыку сразу, смена времени/погоды — после текущего трека
 *   (кроме наступления ночи: тогда музыка плавно уходит);
 * - каждому id есть запасные: если файла ещё нет, берётся следующий в списке, а если
 *   нет ни одного — просто тишина с эмбиентом;
 * - сцена со своей музыкой (VN-диалог) перекрывает выбор, пока не закончится.
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type DayPart = 'day' | 'evening' | 'night';

export interface MusicContext {
  mapId: string;
  season: Season;
  /** Минуты от полуночи. */
  minute: number;
  weather: string;
  /** Праздник, идущий прямо сейчас на этой карте. */
  festival?: string | null;
  /** Карта — помещение. */
  indoor?: boolean;
}

export interface AmbiencePick {
  base: string | null;
  /** Вода рядом (уровень по расстоянию считает сцена). */
  water: boolean;
}

export function dayPart(minute: number): DayPart {
  const h = Math.floor(minute / 60) % 24;
  if (h >= 22 || h < 6) return 'night';
  if (h >= 18) return 'evening';
  return 'day';
}

const FESTIVAL_MUSIC: Record<string, string> = {
  'festival.spring_harvest': 'music.festival_spring_harvest',
  'festival.summer_lanterns': 'music.festival_summer_lanterns',
  'exhibition.selin_summer': 'music.exhibition_selin',
};

const INDOOR_MUSIC: Record<string, string[]> = {
  'map.farmhouse': ['music.home'],
  'map.shop': ['music.shop_thomas', 'music.town_day'],
  'map.arden_house': ['music.arden_house', 'music.home'],
  'map.townhall': ['music.townhall', 'music.town_day'],
};

/** Кандидаты в порядке предпочтения; пустой список — тишина. */
export function pickMusic(c: MusicContext): string[] {
  const part = dayPart(c.minute);
  const rain = c.weather === 'rain';
  if (c.festival && FESTIVAL_MUSIC[c.festival]) return [FESTIVAL_MUSIC[c.festival], 'music.town_day'];
  const indoor = INDOOR_MUSIC[c.mapId];
  if (indoor) return part === 'night' && c.mapId === 'map.farmhouse' ? ['music.farm_night'] : indoor;
  if (c.indoor) return part === 'night' ? [] : ['music.home'];
  if (c.mapId === 'map.farm') {
    if (part === 'night') return ['music.farm_night'];
    if (rain) return ['music.town_rain', 'music.farm_evening'];
    if (part === 'evening') return ['music.farm_evening', 'music.town_evening'];
    return [`music.farm_${c.season}_day`, 'music.farm_spring_day'];
  }
  if (c.mapId === 'map.settlement') {
    if (part === 'night') return [];
    if (rain) return ['music.town_rain', 'music.town_evening'];
    if (part === 'evening') return ['music.town_evening'];
    return c.season === 'winter' ? ['music.town_day_winter', 'music.town_day'] : ['music.town_day'];
  }
  if (c.mapId.includes('forest') || c.mapId.includes('everwood')) return part === 'night' ? [] : ['music.everwood_forest'];
  return part === 'night' ? [] : ['music.town_day'];
}

/** Эмбиент улицы: птицы днём, ветер ночью и в серую погоду, вода у реки. */
export function pickAmbience(c: MusicContext): AmbiencePick {
  if (c.indoor || INDOOR_MUSIC[c.mapId]) return { base: null, water: false };
  const part = dayPart(c.minute);
  const grey = c.weather === 'rain' || c.season === 'winter';
  let base: string;
  if (part === 'night') base = 'ambience.night_wind';
  else if (grey) base = 'ambience.grey_wind';
  else base = 'ambience.farm_day';
  return { base, water: true };
}

export interface MusicPlayer {
  playMusicFirst(ids: string[], fadeMs?: number): Promise<string | null>;
  stopMusic(fadeMs?: number): void;
  readonly musicId: string | null;
}

/** Состояние паузы между треками и реакция на смену контекста. */
export class MusicDirector {
  /** Пока > 0 — тишина между треками (секунды). */
  private gap = 0;
  private lastKey = '';
  private lastMap = '';
  private lastPart: DayPart | null = null;
  /** Сцена держит свою музыку. */
  private held = false;
  private pending = false;

  constructor(
    private readonly audio: MusicPlayer,
    private readonly gapRange: [number, number] = [30, 90],
    private readonly rand: () => number = Math.random,
  ) {}

  /** Трек доиграл: начать паузу. */
  ended(): void {
    this.lastKey = '';
    this.gap = this.gapRange[0] + this.rand() * (this.gapRange[1] - this.gapRange[0]);
  }

  /** Сцена взяла музыку себе / отпустила. */
  hold(on: boolean): void {
    this.held = on;
    if (!on) this.lastKey = '';
  }

  get silent(): boolean {
    return this.gap > 0;
  }

  /** Вызывать раз в секунду (dt — секунды) и при смене карты (force). */
  update(dt: number, c: MusicContext, force = false): void {
    if (this.held || this.pending) return;
    const part = dayPart(c.minute);
    const ids = pickMusic(c);
    const key = ids.join('|');
    const mapChanged = c.mapId !== this.lastMap;
    const nightFell = this.lastPart !== null && this.lastPart !== 'night' && part === 'night';
    this.lastMap = c.mapId;
    this.lastPart = part;
    if (force || mapChanged) this.gap = 0;
    if (this.gap > 0) {
      this.gap -= dt;
      if (this.gap > 0) return;
    }
    const playing = this.audio.musicId;
    if (playing && ids.includes(playing) && !force) {
      this.lastKey = key;
      return;
    }
    // Другой трек уже идёт: при смене карты, наступлении ночи или празднике — сразу;
    // иначе (вечер наступил, пошёл дождь) — дать доиграть.
    if (playing && !force && !mapChanged && !nightFell && !c.festival) return;
    if (!ids.length) {
      if (playing) this.audio.stopMusic(nightFell ? 10000 : 1200);
      this.lastKey = key;
      return;
    }
    if (key === this.lastKey && !playing && !force && !mapChanged) {
      // Тот же выбор, файла нет — не стучаться каждую секунду: подождать как паузу.
      this.ended();
      return;
    }
    this.lastKey = key;
    this.pending = true;
    void this.audio.playMusicFirst(ids, mapChanged ? 1000 : 2500).finally(() => {
      this.pending = false;
    });
  }
}
