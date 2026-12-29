import { GamepadController } from './core/GamepadController';
import { ArtGaps } from './systems/SceneDirection';
import { Application, Container, TextureStyle } from 'pixi.js';
import { AssetManager } from './core/AssetManager';
import { ContentDatabase } from './core/Content';
import { InputManager } from './core/InputManager';
import { DEFAULT_SETTINGS, type Settings } from './core/Settings';
import { loadLocale, t } from './core/i18n';
import type { GameSession } from './core/Session';
import { AudioManager } from './audio/AudioManager';
import { SaveSystem, createDefaultStorage } from './systems/SaveSystem';
import { computeIntegerScale } from './systems/CameraController';
import { h, sleep } from './ui/dom';
import { StubBadge } from './ui/StubBadge';
import { PortraitModuleCache } from './ui/ModularPortrait';

/**
 * Сцена — экран игры (меню, создание персонажа, сюжетная сцена, мир).
 * Pixi-часть живёт в root, DOM-интерфейс — в ui (game.ui).
 */
export interface Scene {
  readonly root: Container;
  enter(): Promise<void> | void;
  exit(): void;
  /** Шаг симуляции фиксированной длины (секунды). */
  fixedUpdate?(dt: number): void;
  /** Отрисовка: alpha — доля между шагами симуляции для интерполяции. */
  render?(alpha: number, frameDt: number): void;
  resize?(deviceWidth: number, deviceHeight: number): void;
}

export class Game {
  readonly base = import.meta.env.BASE_URL;
  readonly app = new Application();
  readonly content = new ContentDatabase(this.base);
  readonly assets = new AssetManager(this.base);
  readonly audio = new AudioManager(this.base);
  readonly saves = new SaveSystem(createDefaultStorage());
  /** Пробелы сюжетной графики, замеченные при показе сцен (отладка, отчёты). */
  readonly artGaps = new ArtGaps();
  /** Распакованные модули портретов: только то, что сейчас на экране. */
  readonly portraits = new PortraitModuleCache(this.assets);
  readonly input = new InputManager(window);
  /** 0.7.15: геймпад — в мире и в окнах. */
  readonly gamepad = new GamepadController(this.input);
  settings: Settings = { ...DEFAULT_SETTINGS };
  session: GameSession | null = null;

  readonly ui: HTMLElement;
  private readonly fadeEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly ambientEl: HTMLElement;
  private stubBadge!: StubBadge;
  private scene: Scene | null = null;
  private switching = false;

  deviceWidth = 1;
  deviceHeight = 1;
  dpr = 1;

  // Игровой цикл
  private fixedStep = 1 / 60;
  private maxSteps = 5;
  private accumulator = 0;
  private lastTime = 0;
  private hidden = false;
  /** Счётчик кадров для отладочной панели. */
  fps = 0;
  private fpsFrames = 0;
  private fpsTime = 0;

  private portraitQuery: MediaQueryList | null = null;

  constructor(private readonly mount: HTMLElement) {
    this.ui = h('div', { class: 'ui-root', id: 'ui' });
    this.fadeEl = h('div', { class: 'screen-fade' });
    this.toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    this.ambientEl = h('div', { class: 'ambient-talk', 'aria-live': 'polite' });
  }

  async boot(): Promise<void> {
    // Пиксель-арт: ближайший сосед для всех текстур по умолчанию.
    TextureStyle.defaultOptions.scaleMode = 'nearest';
    await this.app.init({
      background: '#1d130d',
      antialias: false,
      resolution: 1,
      autoDensity: false,
      autoStart: false,
      roundPixels: true,
      preference: 'webgl',
      width: 2,
      height: 2,
    });
    this.app.ticker.stop();
    const canvas = this.app.canvas;
    canvas.classList.add('game-canvas');
    this.mount.append(canvas, this.ui, this.fadeEl, this.toastEl, this.ambientEl);

    await Promise.all([loadLocale(this.base), this.content.load(), this.assets.init(), this.audio.init()]);
    this.fixedStep = this.content.character.loop.fixedStep;
    this.maxSteps = this.content.character.loop.maxStepsPerFrame;
    this.settings = await this.saves.loadSettings(DEFAULT_SETTINGS);
    this.applySettings();

    this.stubBadge = new StubBadge(this.assets);
    this.mount.append(this.stubBadge.el);
    // Телефон — только горизонтально: в портрете экран-подсказка, игровое время стоит.
    this.mount.append(
      h('div', { class: 'rotate-hint', role: 'alert' }, h('span', { class: 'rotate-icon', text: '📱' }), h('p', { text: 'Поверните телефон горизонтально' })),
    );
    this.portraitQuery = matchMedia('(orientation: portrait)');

    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.onVisibility());
    // Телефон: первое касание разворачивает игру во весь экран и фиксирует горизонталь
    // (браузеры разрешают это только по жесту). Если браузер не умеет — играем как есть.
    const goFull = () => {
      if (!document.body.classList.contains('touch') || document.fullscreenElement) return;
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
      const req = el.requestFullscreen?.({ navigationUI: 'hide' }) ?? (el.webkitRequestFullscreen?.(), undefined);
      void Promise.resolve(req)
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape'))
        .catch(() => {});
    };
    window.addEventListener('click', goFull, { once: true, capture: true });
    // Звук разрешается только после жеста пользователя.
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    this.resize();
    this.lastTime = performance.now();
    requestAnimationFrame(this.frame);
  }

  get currentScene(): Scene | null {
    return this.scene;
  }

  /**
   * Сменить сцену. Запросы выстраиваются в очередь: нажатие во время затемнения
   * предыдущего перехода не теряется.
   */
  setScene(next: Scene, opts: { fade?: boolean } = {}): Promise<void> {
    const run = this.sceneQueue.then(() => this.switchTo(next, opts));
    this.sceneQueue = run.catch((err) => console.error('[Game] ошибка смены сцены', err));
    return run;
  }

  private sceneQueue: Promise<void> = Promise.resolve();

  private async switchTo(next: Scene, opts: { fade?: boolean }): Promise<void> {
    this.switching = true;
    try {
      if (opts.fade !== false && this.scene) await this.fade('black', 350);
      this.scene?.exit();
      this.app.stage.removeChildren();
      this.input.reset();
      this.scene = next;
      this.app.stage.addChild(next.root);
      await next.enter();
      next.resize?.(this.deviceWidth, this.deviceHeight);
      this.stubBadge.refresh();
      this.accumulator = 0;
    } finally {
      this.switching = false;
    }
    if (opts.fade !== false) await this.fade('clear', 450);
  }

  /** Затемнение экрана (DOM-слой поверх всего). */
  async fade(to: 'black' | 'clear' | 'white', ms = 400): Promise<void> {
    this.fadeEl.style.transitionDuration = `${ms}ms`;
    this.fadeEl.dataset.color = to === 'white' ? 'white' : 'black';
    this.fadeEl.classList.toggle('on', to !== 'clear');
    await sleep(ms + 20);
  }

  /** Реплика жителей рядом (этап 06.3): подпись внизу экрана, время не останавливается. */
  ambient(speaker: string, text: string, ms = 2600): void {
    const el = this.ambientEl;
    el.replaceChildren();
    const b = document.createElement('b');
    b.textContent = `${speaker}: `;
    el.append(b, document.createTextNode(text));
    el.classList.add('on');
    window.clearTimeout((el as any)._t);
    (el as any)._t = window.setTimeout(() => el.classList.remove('on'), ms);
  }

  toast(text: string, ms = 2200): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('on');
    window.clearTimeout((this.toastEl as any)._t);
    (this.toastEl as any)._t = window.setTimeout(() => this.toastEl.classList.remove('on'), ms);
  }

  /** Целочисленный масштаб пикселей мира для текущего экрана. */
  get pixelScale(): number {
    return computeIntegerScale(
      this.deviceWidth,
      this.deviceHeight,
      this.content.character?.camera.targetShortSide ?? 270,
      this.settings.pixelScale,
      this.content.character?.camera.targetLongSide ?? 0,
    );
  }

  applySettings(): void {
    this.audio.setVolumes(this.settings.musicVolume, this.settings.sfxVolume);
    const touch =
      this.settings.touchControls === 'on' ||
      (this.settings.touchControls === 'auto' && matchMedia('(pointer: coarse)').matches);
    document.body.classList.toggle('touch', touch);
    this.resize();
  }

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    this.settings = { ...this.settings, ...patch };
    this.applySettings();
    await this.saves.saveSettings(this.settings);
  }

  resize(): void {
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    this.deviceWidth = Math.max(1, Math.round(cssW * this.dpr));
    this.deviceHeight = Math.max(1, Math.round(cssH * this.dpr));
    if (!this.app.renderer) return;
    this.app.renderer.resize(this.deviceWidth, this.deviceHeight);
    const canvas = this.app.canvas;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    this.scene?.resize?.(this.deviceWidth, this.deviceHeight);
  }

  private onVisibility(): void {
    if (document.hidden) {
      // Вкладка скрыта: останавливаем симуляцию, сбрасываем ввод, не копим шаги.
      this.hidden = true;
      this.input.reset();
      this.accumulator = 0;
    } else {
      this.hidden = false;
      this.lastTime = performance.now();
      this.accumulator = 0;
    }
  }

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    if (this.hidden) {
      this.lastTime = now;
      return;
    }
    // Длинная пауза (отладчик, сон устройства) не превращается в лавину шагов.
    const frameDt = Math.min(0.25, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.fpsFrames++;
    this.fpsTime += frameDt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }

    const scene = this.scene;
    const paused = document.body.classList.contains('touch') && !!this.portraitQuery?.matches;
    if (paused) this.accumulator = 0;
    if (scene && !this.switching && !paused) {
      this.accumulator += frameDt;
      let steps = 0;
      while (this.accumulator >= this.fixedStep && steps < this.maxSteps) {
        scene.fixedUpdate?.(this.fixedStep);
        this.input.endFrame();
        this.accumulator -= this.fixedStep;
        steps++;
      }
      // Не успеваем — отбрасываем остаток вместо «догоняющей» телепортации.
      if (steps >= this.maxSteps) this.accumulator = 0;
      scene.render?.(this.accumulator / this.fixedStep, frameDt);
    }
    this.app.render();
  };

  fatal(err: unknown): void {
    console.error(err);
    this.ui.replaceChildren(h('div', { class: 'fatal panel' }, h('p', { text: t('error.load') }), h('pre', { text: String(err) })));
  }
}
