/**
 * Звук на Web Audio API: отдельные шины музыки и эффектов с громкостью из настроек.
 * Треки описаны в public/data/audio.json. Если файла нет — звук молча пропускается
 * (один раз пишется предупреждение), игра продолжает работать.
 * Браузеры разрешают звук только после жеста пользователя — вызывайте unlock() по клику.
 */
export interface AudioTrack {
  id: string;
  path: string;
  kind: 'music' | 'sfx' | 'ambience';
  loop?: boolean;
  volume?: number;
  /** Варианты того же звука (шаги, удары): каждый раз случайный, без повтора подряд. */
  variants?: string[];
  /** Разброс высоты тона ±доля (0.06 — ±6 %), чтобы повторы не звучали одинаково. */
  pitch?: number;
  purpose: string;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private music!: GainNode;
  private sfx!: GainNode;
  private readonly tracks = new Map<string, AudioTrack>();
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly warned = new Set<string>();
  private currentMusic: { id: string; source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private volumes = { music: 0.7, sfx: 0.8 };

  constructor(private readonly baseUrl: string) {}

  async init(path = 'data/audio.json'): Promise<void> {
    try {
      const res = await fetch(this.baseUrl + path);
      const data = (await res.json()) as { tracks: AudioTrack[] };
      for (const t of data.tracks) this.tracks.set(t.id, t);
    } catch {
      console.warn('[Audio] нет audio.json — звук отключён');
    }
  }

  /** Создать/возобновить AudioContext после жеста пользователя. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.music = this.ctx.createGain();
      this.sfx = this.ctx.createGain();
      this.music.connect(this.ctx.destination);
      this.sfx.connect(this.ctx.destination);
      this.applyVolumes();
      const wanted = this.wantedMusic;
      this.wantedMusic = null;
      if (wanted) void this.playMusic(wanted.id, wanted.fadeMs);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(music: number, sfx: number): void {
    this.volumes = { music, sfx };
    this.applyVolumes();
  }

  /** Последний запрос музыки: защищает от гонки двух асинхронных playMusic. */
  private musicToken = 0;
  /** Вызывается, когда трек без петли доиграл до конца (для пауз между треками). */
  onMusicEnded: ((id: string) => void) | null = null;
  private wantedMusic: { id: string; fadeMs: number } | null = null;
  /** Музыку сейчас ведёт сцена (VN-диалог), а не фоновый выбор по месту. */
  sceneMusic = false;

  /** Сейчас играет (или затухает к) этот трек. */
  get musicId(): string | null {
    return this.currentMusic?.id ?? null;
  }

  /** Есть ли трек в audio.json. */
  hasTrack(id: string): boolean {
    return this.tracks.has(id);
  }

  /** Включить музыку. Возвращает false, если трека или файла нет — тогда можно взять запасной. */
  async playMusic(id: string | null, fadeMs = 1000): Promise<boolean> {
    if (id && this.currentMusic?.id === id) return true;
    const token = ++this.musicToken;
    this.stopMusic(fadeMs);
    // До первого жеста звук запрещён: запомнить, что просили, и включить после unlock().
    this.wantedMusic = this.ctx ? null : id ? { id, fadeMs } : null;
    if (!id || !this.ctx) return false;
    const buffer = await this.buffer(id);
    if (token !== this.musicToken) return false;
    if (!buffer || !this.ctx) return false;
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    source.loop = this.tracks.get(id)?.loop ?? true;
    source.connect(gain).connect(this.music);
    const now = this.ctx.currentTime;
    const target = this.tracks.get(id)?.volume ?? 1;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(target, now + fadeMs / 1000);
    source.start();
    const entry = { id, source, gain };
    this.currentMusic = entry;
    source.onended = () => {
      if (this.currentMusic !== entry) return;
      this.currentMusic = null;
      this.onMusicEnded?.(id);
    };
    return true;
  }

  /** Первый трек из списка, у которого есть файл (например, «зима в городе» → «город днём»). */
  async playMusicFirst(ids: string[], fadeMs = 1000): Promise<string | null> {
    if (this.currentMusic && ids.includes(this.currentMusic.id)) return this.currentMusic.id;
    for (const id of ids) {
      if (!this.tracks.has(id)) continue;
      const before = this.musicToken;
      if (await this.playMusic(id, fadeMs)) return id;
      if (this.musicToken !== before + 1) return null; // пока грузили, попросили другое
    }
    return null;
  }

  // ---------- Эмбиент: несколько бесконечных слоёв (птицы, ветер, вода) ----------

  private ambience = new Map<string, { id: string; source: AudioBufferSourceNode; gain: GainNode; level: number }>();

  /** Слой эмбиента: id трека или null — выключить. level 0..1 умножается на громкость трека. */
  async setAmbience(slot: string, id: string | null, level = 1, fadeMs = 1500): Promise<void> {
    const cur = this.ambience.get(slot);
    if (cur && cur.id === id) {
      this.ambienceLevel(slot, level, fadeMs);
      return;
    }
    if (cur && this.ctx) {
      const now = this.ctx.currentTime;
      cur.gain.gain.cancelScheduledValues(now);
      cur.gain.gain.setValueAtTime(cur.gain.gain.value, now);
      cur.gain.gain.linearRampToValueAtTime(0, now + fadeMs / 1000);
      cur.source.stop(now + fadeMs / 1000 + 0.05);
      this.ambience.delete(slot);
    }
    if (!id || !this.ctx) return;
    const marker = { id, source: null as unknown as AudioBufferSourceNode, gain: null as unknown as GainNode, level };
    this.ambience.set(slot, marker);
    const buffer = await this.buffer(id);
    if (this.ambience.get(slot) !== marker || !buffer || !this.ctx) {
      if (this.ambience.get(slot) === marker) this.ambience.delete(slot);
      return;
    }
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain).connect(this.sfx);
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime((this.tracks.get(id)?.volume ?? 1) * marker.level, now + fadeMs / 1000);
    // Случайная точка старта — при каждом входе на карту эмбиент звучит по-новому.
    source.start(0, Math.random() * buffer.duration);
    marker.source = source;
    marker.gain = gain;
  }

  /** Плавно поменять громкость слоя (вода ближе/дальше). */
  ambienceLevel(slot: string, level: number, fadeMs = 400): void {
    const cur = this.ambience.get(slot);
    if (!cur) return;
    cur.level = level;
    if (!this.ctx || !cur.gain) return;
    const now = this.ctx.currentTime;
    cur.gain.gain.cancelScheduledValues(now);
    cur.gain.gain.setValueAtTime(cur.gain.gain.value, now);
    cur.gain.gain.linearRampToValueAtTime((this.tracks.get(cur.id)?.volume ?? 1) * level, now + fadeMs / 1000);
  }

  /** Что сейчас в слоях (для отладки и тестов). */
  ambienceState(): Record<string, { id: string; level: number; playing: boolean }> {
    const out: Record<string, { id: string; level: number; playing: boolean }> = {};
    for (const [k, v] of this.ambience) out[k] = { id: v.id, level: v.level, playing: !!v.source };
    return out;
  }

  stopMusic(fadeMs = 800): void {
    if (!this.currentMusic || !this.ctx) return;
    const { source, gain } = this.currentMusic;
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + fadeMs / 1000);
    source.stop(now + fadeMs / 1000 + 0.05);
    this.currentMusic = null;
  }

  private lastVariant = new Map<string, number>();

  async playSfx(id: string): Promise<void> {
    if (!this.ctx) return;
    const track = this.tracks.get(id);
    let key = id;
    if (track?.variants?.length) {
      const n = track.variants.length;
      let i = Math.floor(Math.random() * n);
      if (n > 1 && i === this.lastVariant.get(id)) i = (i + 1) % n;
      this.lastVariant.set(id, i);
      key = `${id}#${i}`;
    }
    const buffer = await this.buffer(key);
    if (!buffer || !this.ctx) return;
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    gain.gain.value = track?.volume ?? 1;
    source.buffer = buffer;
    if (track?.pitch) source.playbackRate.value = 1 + (Math.random() * 2 - 1) * track.pitch;
    source.connect(gain).connect(this.sfx);
    source.start();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    this.music.gain.value = this.volumes.music;
    this.sfx.gain.value = this.volumes.sfx;
  }

  private buffer(id: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(id);
    if (!p) {
      p = this.decode(id);
      this.buffers.set(id, p);
    }
    return p;
  }

  private async decode(key: string): Promise<AudioBuffer | null> {
    const [id, vi] = key.split('#');
    const track = this.tracks.get(id);
    if (!track || !this.ctx) return this.warn(id, 'не описан в audio.json');
    const path = vi !== undefined && track.variants ? track.variants[Number(vi)] : track.path;
    try {
      const res = await fetch(this.baseUrl + path);
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || type.startsWith('text/')) return this.warn(id, 'файл отсутствует');
      return await this.ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      return this.warn(id, 'не удалось декодировать');
    }
  }

  private warn(id: string, reason: string): null {
    if (!this.warned.has(id)) {
      this.warned.add(id);
      console.info(`[Audio] ${id}: ${reason} — звук пропущен`);
    }
    return null;
  }
}
