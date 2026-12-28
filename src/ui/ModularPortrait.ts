import type { AssetManager } from '../core/AssetManager';
import type { DrawOp, PortraitGap, PortraitRig, PortraitState, Rect, ResolvedPortrait } from '../systems/PortraitRig';

/**
 * Распакованные модули портретов. Модуль распаковывается, только пока его показывает хотя бы
 * один портрет на экране, и освобождается сразу, как его перестали показывать. Сжатые
 * файлы (blob) держит AssetManager. После сцены VNPresenter отпускает и их.
 */
export class PortraitModuleCache {
  private readonly imgs = new Map<string, { img: HTMLImageElement; refs: number; bytes: number }>();
  private readonly pending = new Map<string, Promise<void>>();
  /** Холсты портретов на экране (для замера памяти). */
  liveCanvases = 0;

  constructor(private readonly assets: AssetManager) {}

  async acquire(ids: string[]): Promise<void> {
    const need = ids.filter((id) => this.assets.has(id));
    await this.assets.load(need.filter((id) => !this.assets.isLoaded(id)));
    await Promise.all(
      need.map(async (id) => {
        const have = this.imgs.get(id);
        if (have) {
          have.refs++;
          return;
        }
        let p = this.pending.get(id);
        if (!p) {
          p = (async () => {
            const img = new Image();
            img.decoding = 'async';
            img.src = this.assets.url(id);
            await img.decode();
            const e = this.assets.entry(id);
            this.imgs.set(id, { img, refs: 0, bytes: e.width * e.height * 4 });
          })();
          this.pending.set(id, p);
        }
        try {
          await p;
        } finally {
          this.pending.delete(id);
        }
        const got = this.imgs.get(id);
        if (got) got.refs++;
      }),
    );
  }

  get(id: string): HTMLImageElement | undefined {
    return this.imgs.get(id)?.img;
  }

  release(ids: Iterable<string>): void {
    for (const id of ids) {
      const e = this.imgs.get(id);
      if (!e) continue;
      if (--e.refs <= 0) {
        e.img.src = '';
        this.imgs.delete(id);
      }
    }
  }

  inUse(id: string): boolean {
    return (this.imgs.get(id)?.refs ?? 0) > 0;
  }

  stats(canvasBytes = 1024 * 1536 * 4): { modules: number; decodedMB: number; canvases: number; canvasMB: number } {
    let bytes = 0;
    for (const e of this.imgs.values()) bytes += e.bytes;
    return {
      modules: this.imgs.size,
      decodedMB: Math.round((bytes / 1048576) * 10) / 10,
      canvases: this.liveCanvases,
      canvasMB: Math.round(((this.liveCanvases * canvasBytes) / 1048576) * 10) / 10,
    };
  }
}

export interface ModularViewOptions {
  rig: PortraitRig;
  cache: PortraitModuleCache;
  assets: AssetManager;
  name: string;
  reducedMotion: boolean;
  onGaps: (gaps: PortraitGap[], resolved: ResolvedPortrait) => void;
}

/**
 * Портрет на экране: один холст в исходном размере, собранный из модулей 1:1
 * (без сглаживания при сборке). На экран холст масштабируется плавно, как прежние цельные
 * портреты. Смена эмоции перерисовывает только область лица. Смена позы — плавная смена
 * холстов: голова и лицо в позах одинаковы до пикселя, поэтому меняется только тело.
 */
export class ModularPortraitView {
  readonly el: HTMLDivElement;
  private readonly breath: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private resolved?: ResolvedPortrait;
  private held: string[] = [];
  private want: PortraitState;
  private seq = 0;
  private blinkTimer = 0;
  private talkTimer = 0;
  private destroyed = false;
  /** Последний собранный кадр: для проверки и отчётов. */
  frameKey = '';

  constructor(private readonly o: ModularViewOptions) {
    this.want = o.rig.defaultState();
    this.canvas = this.makeCanvas();
    this.breath = document.createElement('div');
    this.breath.className = 'vn-breath';
    const idle = o.rig.data.idle ?? {};
    if (!o.reducedMotion && (idle.breathPx ?? 0) > 0) {
      this.breath.style.setProperty('--breath-px', `${idle.breathPx}px`);
      this.breath.style.setProperty('--breath-ms', `${idle.breathMs ?? 4800}ms`);
      this.breath.classList.add('on');
    }
    this.breath.append(this.canvas);
    this.el = document.createElement('div');
    this.el.className = 'vn-char vn-modular';
    this.el.setAttribute('role', 'img');
    this.el.setAttribute('aria-label', o.name);
    const [w, h] = o.rig.data.canvas;
    this.el.style.aspectRatio = `${w} / ${h}`;
    this.el.append(this.breath);
  }

  get state(): PortraitState {
    return this.resolved?.state ?? this.want;
  }

  get pose(): string {
    return this.state.pose;
  }

  private makeCanvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    [c.width, c.height] = this.o.rig.data.canvas;
    c.className = 'vn-pc';
    this.o.cache.liveCanvases++;
    return c;
  }

  private freeCanvas(c: HTMLCanvasElement): void {
    c.remove();
    c.width = c.height = 0;
    this.o.cache.liveCanvases--;
  }

  private size = (asset: string): [number, number] | undefined => {
    if (!this.o.assets.has(asset)) return undefined;
    const e = this.o.assets.entry(asset);
    return [e.width, e.height];
  };

  /**
   * Новое состояние. transitionMs — плавность смены позы (эмоция меняется сразу, как в новелле).
   * Возвращается, когда новый кадр на экране.
   */
  async set(patch: Partial<PortraitState>, transitionMs = 220): Promise<void> {
    if (this.destroyed) return;
    this.want = { ...this.want, ...patch };
    const r = this.o.rig.resolve(this.want, this.size);
    const key = JSON.stringify(r.ops);
    if (r.gaps.length) this.o.onGaps(r.gaps, r);
    if (key === this.frameKey) {
      this.resolved = r;
      return;
    }
    const my = ++this.seq;
    const prev = this.resolved;
    const assets = [...new Set(r.ops.map((op) => op.asset))];
    const via = prev && prev.state.pose !== r.state.pose ? this.o.rig.transition(prev.state.pose, r.state.pose) : undefined;
    const viaRes = (via?.via ?? []).map((p) => this.o.rig.resolve({ ...this.want, pose: p }, this.size));
    const viaAssets = viaRes.flatMap((v) => v.ops.map((op) => op.asset));
    await this.o.cache.acquire([...assets, ...viaAssets]);
    if (my !== this.seq || this.destroyed) {
      this.o.cache.release([...assets, ...viaAssets]);
      return;
    }
    const poseChanged = !!prev && prev.state.pose !== r.state.pose;
    for (const v of viaRes) {
      this.draw(this.canvas, v.ops);
      await new Promise((res) => setTimeout(res, via!.frameMs));
    }
    if (poseChanged && transitionMs > 0 && !viaRes.length) {
      const next = this.makeCanvas();
      this.draw(next, r.ops);
      next.style.opacity = '0';
      next.style.transition = `opacity ${transitionMs}ms ease`;
      this.breath.append(next);
      await new Promise((res) => requestAnimationFrame(() => res(null)));
      next.style.opacity = '1';
      await new Promise((res) => setTimeout(res, transitionMs));
      const old = this.canvas;
      this.canvas = next;
      next.style.transition = '';
      this.freeCanvas(old);
    } else {
      this.draw(this.canvas, r.ops);
    }
    this.o.cache.release(viaAssets);
    this.o.cache.release(this.held);
    this.held = assets;
    this.resolved = r;
    this.frameKey = key;
    this.el.dataset.pose = r.state.pose;
    this.el.dataset.emotion = r.state.emotion;
    this.el.dataset.status = r.status;
    this.scheduleBlink();
  }

  private draw(canvas: HTMLCanvasElement, ops: DrawOp[], clip?: Rect, faceOverride?: Rect): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Сборка 1:1 на исходной сетке: без сглаживания и без масштаба.
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(clip[0], clip[1], clip[2], clip[3]);
      ctx.clip();
      ctx.clearRect(clip[0], clip[1], clip[2], clip[3]);
    } else ctx.clearRect(0, 0, canvas.width, canvas.height);
    const faceSlot = this.resolved?.face?.slot;
    for (const op of ops) {
      const img = this.o.cache.get(op.asset);
      if (!img) continue;
      if (faceOverride && op.slot === faceSlot) {
        ctx.drawImage(img, faceOverride[0], faceOverride[1], faceOverride[2], faceOverride[3], op.dx, op.dy, faceOverride[2], faceOverride[3]);
      } else ctx.drawImage(img, op.sx, op.sy, op.w, op.h, op.dx, op.dy, op.w, op.h);
    }
    ctx.restore();
  }

  /** Перерисовать только лицо другим кадром того же атласа (моргание, рот). */
  private drawFace(frame: Rect | undefined): void {
    const r = this.resolved;
    if (!r?.face) return;
    this.draw(this.canvas, r.ops, r.face.rect, frame);
  }

  private scheduleBlink(): void {
    clearTimeout(this.blinkTimer);
    const frame = this.o.rig.blinkFrame(this.resolved?.face);
    if (!frame || this.o.reducedMotion) return;
    const idle = this.o.rig.data.idle ?? {};
    const [a, b] = idle.blinkEveryMs ?? [2600, 5600];
    this.blinkTimer = window.setTimeout(() => {
      if (this.destroyed || this.talkTimer) return this.scheduleBlink();
      this.drawFace(frame);
      this.blinkTimer = window.setTimeout(() => {
        this.drawFace(undefined);
        this.scheduleBlink();
      }, idle.blinkMs ?? 130);
    }, a + Math.random() * (b - a));
  }

  /** Речь: варианты рта по очереди, пока печатается реплика (если нарисованы). */
  talk(on: boolean): void {
    clearInterval(this.talkTimer);
    this.talkTimer = 0;
    const frames = this.o.rig.talkFrames(this.resolved?.face);
    if (!on || !frames.length) {
      if (frames.length) this.drawFace(undefined);
      return;
    }
    let i = 0;
    this.talkTimer = window.setInterval(() => {
      i = (i + 1) % (frames.length + 1);
      this.drawFace(i === frames.length ? undefined : frames[i]);
    }, this.o.rig.data.idle?.talkFrameMs ?? 110);
  }

  /** Текущий кадр (для проверки сборки). */
  snapshot(): string {
    return this.canvas.toDataURL('image/png');
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.seq++;
    clearTimeout(this.blinkTimer);
    clearInterval(this.talkTimer);
    for (const c of [...this.breath.querySelectorAll('canvas')]) this.freeCanvas(c as HTMLCanvasElement);
    this.el.remove();
    this.o.cache.release(this.held);
    this.held = [];
  }
}
