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
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(music: number, sfx: number): void {
    this.volumes = { music, sfx };
    this.applyVolumes();
  }

  async playMusic(id: string | null, fadeMs = 1000): Promise<void> {
    if (this.currentMusic?.id === id) return;
    this.stopMusic(fadeMs);
    if (!id || !this.ctx) return;
    const buffer = await this.buffer(id);
    if (!buffer || !this.ctx) return;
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
    this.currentMusic = { id, source, gain };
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
