import type { AnimationClip, FacingDirection, FrameLayout } from '../data/types';

/**
 * AnimationController — универсальный проигрыватель клипов по данным (FrameLayout из манифеста).
 *
 * - Клипы, кадры, скорость и события описываются в public/data/assets.json, а не в коде персонажа.
 * - Ходьба и бег синхронизированы с пройденным расстоянием (distancePerCycle): упёрся в стену —
 *   ноги перестают двигаться.
 * - Повторный play() того же клипа не перезапускает анимацию.
 * - При смене направления фаза шага сохраняется.
 * - События (footstep_left, tool_impact, water_release, spell_release, action_complete…)
 *   срабатывают ровно один раз за проход кадра.
 *
 * Контроллер не знает о рендере: он выдаёт (столбец, строка) текущего кадра.
 */
export type AnimationEventHandler = (event: string, clip: string) => void;

/**
 * Слить базовую раскладку с раскладками дополнительных листов: клипы дополнительного листа
 * получают поле sheet = ID его ассета. Имена клипов базового листа не перекрываются.
 */
export function mergeLayouts(base: FrameLayout, extras: { asset: string; layout: FrameLayout }[]): FrameLayout {
  const animations = { ...base.animations };
  for (const x of extras) for (const [name, clip] of Object.entries(x.layout.animations)) if (!(name in animations)) animations[name] = { ...clip, sheet: x.asset };
  return { ...base, animations };
}

export class AnimationController {
  private clipName = '';
  private clip: AnimationClip | null = null;
  private direction: FacingDirection = 'down';
  /** Фаза 0..1 для зацикленных клипов; для одноразовых — прогресс. */
  private phase = 0;
  private lastFrameIndex = 0;
  private finishedFlag = false;
  private readonly handlers = new Set<AnimationEventHandler>();

  constructor(private readonly layout: FrameLayout) {}

  get current(): string {
    return this.clipName;
  }

  get facing(): FacingDirection {
    return this.direction;
  }

  get finished(): boolean {
    return this.finishedFlag;
  }

  /** Дополнительный лист текущего клипа (undefined — базовый лист). */
  get sheet(): string | undefined {
    return this.clip?.sheet;
  }

  get interruptible(): boolean {
    return this.clip?.interruptible ?? true;
  }

  has(name: string): boolean {
    return name in this.layout.animations;
  }

  onEvent(handler: AnimationEventHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  /**
   * Запустить клип. Если он уже играет — ничего не делать (кроме смены направления).
   * keepPhase: при переходе ходьба ↔ бег сохранить фазу шага.
   */
  play(name: string, direction: FacingDirection = this.direction, opts: { restart?: boolean; keepPhase?: boolean } = {}): void {
    const clip = this.layout.animations[name];
    if (!clip) throw new Error(`Анимация "${name}" отсутствует в раскладке ${this.layout.id}`);
    this.direction = direction;
    if (this.clipName === name && !opts.restart) return;
    const keep = opts.keepPhase && this.clip?.loop && clip.loop;
    this.clipName = name;
    this.clip = clip;
    this.finishedFlag = false;
    if (!keep) {
      this.phase = 0;
      this.enterFrame(0); // события нулевого кадра срабатывают при старте клипа
    } else {
      this.lastFrameIndex = this.frameIndexFor(this.phase);
    }
  }

  setDirection(direction: FacingDirection): void {
    this.direction = direction;
  }

  /** Продвинуть по времени (секунды) — для клипов с fps. */
  update(dt: number): void {
    const clip = this.clip;
    if (!clip || clip.distancePerCycle || this.finishedFlag) return;
    const duration = clip.frames.length / (clip.fps ?? 8);
    this.advance(dt / duration);
  }

  /** Продвинуть на пройденное расстояние (пиксели) — для ходьбы и бега. */
  advanceDistance(pixels: number): void {
    const clip = this.clip;
    if (!clip?.distancePerCycle || pixels <= 0) return;
    this.advance(pixels / clip.distancePerCycle);
  }

  /** Текущий кадр в листе. */
  get frame(): { column: number; row: number; mirror?: boolean } {
    const clip = this.clip;
    if (!clip) return { column: 0, row: 0 };
    const rows = clip.rows as Record<string, number | undefined>;
    // Раскладка животных (quadruped_32x24): «вбок» = вправо; влево — та же строка зеркалом.
    const own = rows[this.direction];
    const side = this.direction === 'left' || this.direction === 'right' ? rows.side : undefined;
    const row = own ?? side ?? rows.all ?? rows.down ?? 0;
    return { column: clip.frames[this.lastFrameIndex], row, mirror: own === undefined && side !== undefined && this.direction === 'left' };
  }

  private advance(deltaPhase: number): void {
    const clip = this.clip!;
    const count = clip.frames.length;
    let remaining = deltaPhase;
    // Идём по границам кадров, чтобы не пропустить события при больших шагах.
    while (remaining > 0 && !this.finishedFlag) {
      const nextBoundary = (Math.floor(this.phase * count + 1e-9) + 1) / count;
      const step = Math.min(remaining, nextBoundary - this.phase);
      this.phase += step;
      remaining -= step;
      if (this.phase >= 1 - 1e-9) {
        if (clip.loop) {
          this.phase = 0;
          this.enterFrame(0);
        } else {
          this.phase = 1;
          this.finishedFlag = true;
          this.fireEventsUpTo(count - 1);
        }
      } else {
        const idx = this.frameIndexFor(this.phase);
        if (idx !== this.lastFrameIndex) this.enterFrame(idx);
      }
    }
  }

  private enterFrame(idx: number): void {
    this.lastFrameIndex = idx;
    for (const ev of this.clip?.events ?? []) if (ev.frame === idx) this.emit(ev.name);
  }

  /** Для одноразовых клипов: гарантировать события до последнего кадра включительно. */
  private fireEventsUpTo(lastIdx: number): void {
    if (this.lastFrameIndex < lastIdx) {
      for (let i = this.lastFrameIndex + 1; i <= lastIdx; i++) this.enterFrame(i);
    }
    this.lastFrameIndex = lastIdx;
  }

  private frameIndexFor(phase: number): number {
    const count = this.clip?.frames.length ?? 1;
    return Math.min(count - 1, Math.floor(phase * count + 1e-9));
  }

  private emit(event: string): void {
    for (const h of [...this.handlers]) h(event, this.clipName);
  }
}
