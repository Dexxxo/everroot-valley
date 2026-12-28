import type { Game } from '../Game';
import { t } from '../core/i18n';
import { TEXT_SPEED_CPS } from '../core/Settings';
import type { Emotion, ScriptDefinition, SlotPosition, Transition } from '../data/types';
import { interpolate, type ChoiceView, type ScriptPresenter } from '../systems/CutsceneSystem';
import { h, nextFrame, sleep } from './dom';

interface CastView {
  name: string;
  nameColor?: string;
  portrait(emotion: Emotion, outfit?: string): string | undefined;
  outfit: string;
}

/**
 * Отображение сценариев в стиле визуальной новеллы (DOM поверх холста).
 * mode = cutscene — полноэкранная сцена с фоном; dialogue — окно диалога поверх мира.
 * Управление: клик/тап по окну, Пробел, Enter, E — далее; цифры — выбор варианта.
 */
export class VNPresenter implements ScriptPresenter {
  private root!: HTMLElement;
  private bgLayers: HTMLElement[] = [];
  private bgIndex = 0;
  private cgLayer!: HTMLElement;
  private cast!: HTMLElement;
  private fadeEl!: HTMLElement;
  private box!: HTMLElement;
  private nameEl!: HTMLElement;
  private textEl!: HTMLElement;
  private advanceEl!: HTMLElement;
  private choicesEl!: HTMLElement;
  private readonly shown = new Map<string, { el: HTMLImageElement; emotion: Emotion; outfit?: string }>();
  private advance: (() => void) | null = null;
  private skipping = false;

  constructor(
    private readonly game: Game,
    private readonly mode: 'cutscene' | 'dialogue',
    private readonly vars: Record<string, unknown>,
  ) {}

  private readonly onKey = (e: KeyboardEvent) => {
    if (['Space', 'Enter', 'KeyE', 'KeyX', 'NumpadEnter'].includes(e.code) && !this.choicesEl.childElementCount) {
      e.preventDefault();
      e.stopPropagation();
      this.advance?.();
    }
  };

  async begin(script: ScriptDefinition): Promise<void> {
    await this.preload(script);
    this.bgLayers = [h('div', { class: 'vn-bg-layer' }), h('div', { class: 'vn-bg-layer' })];
    this.cgLayer = h('div', { class: 'vn-cg-layer' });
    this.cast = h('div', { class: 'vn-cast' });
    this.fadeEl = h('div', { class: 'vn-fade' });
    this.nameEl = h('div', { class: 'vn-name', hidden: true });
    this.textEl = h('div', { class: 'vn-text', 'aria-live': 'polite' });
    this.advanceEl = h('div', { class: 'vn-advance' });
    this.box = h('div', { class: 'vn-box panel', hidden: true, onclick: () => this.advance?.() }, this.nameEl, this.textEl, this.advanceEl);
    this.choicesEl = h('div', { class: 'vn-choices' });
    const skip =
      this.mode === 'cutscene'
        ? h('button', { class: 'btn small light vn-skip', type: 'button', text: t('dialogue.skip'), onclick: () => this.skip() })
        : null;
    const draft = script.draft && this.mode === 'cutscene' ? h('div', { class: 'vn-draft', text: 'Черновой текст сценария' }) : null;
    this.root = h(
      'div',
      { class: 'vn', 'data-mode': this.mode },
      this.mode === 'cutscene' ? h('div', { class: 'vn-bg' }, ...this.bgLayers) : null,
      this.cast,
      h('div', { class: 'vn-cg' }, this.cgLayer),
      // Затемнение — под текстом: письмо и мысли читаются на чёрном экране.
      this.fadeEl,
      this.box,
      this.choicesEl,
      skip,
      draft,
    );
    if (this.mode === 'cutscene') this.root.style.background = '#000';
    this.game.ui.append(this.root);
    window.addEventListener('keydown', this.onKey, true);
  }

  async end(): Promise<void> {
    window.removeEventListener('keydown', this.onKey, true);
    this.root.remove();
  }

  async background(asset: string, transition: Transition, duration: number): Promise<void> {
    const next = this.bgLayers[1 - this.bgIndex];
    const prev = this.bgLayers[this.bgIndex];
    next.style.backgroundImage = `url("${this.game.assets.url(asset)}")`;
    const ms = this.ms(transition === 'cut' ? 0 : duration);
    next.style.transitionDuration = prev.style.transitionDuration = `${ms}ms`;
    await nextFrame();
    next.classList.add('on');
    prev.classList.remove('on');
    this.bgIndex = 1 - this.bgIndex;
    await sleep(ms);
  }

  async illustration(asset: string | null, transition: Transition, duration: number): Promise<void> {
    const ms = this.ms(transition === 'cut' ? 0 : duration);
    this.cgLayer.style.transitionDuration = `${ms}ms`;
    if (asset) {
      this.cgLayer.style.backgroundImage = `url("${this.game.assets.url(asset)}")`;
      await nextFrame();
      this.cgLayer.classList.add('on');
    } else {
      this.cgLayer.classList.remove('on');
    }
    await sleep(ms);
  }

  async show(character: string, slot: SlotPosition, emotion: Emotion, outfit: string | undefined): Promise<void> {
    const view = this.castView(character);
    let entry = this.shown.get(character);
    if (!entry) {
      const el = h('img', { class: 'vn-char', alt: view.name, 'data-slot': slot }) as HTMLImageElement;
      this.cast.append(el);
      entry = { el, emotion, outfit };
      this.shown.set(character, entry);
    }
    entry.el.dataset.slot = slot;
    entry.emotion = emotion;
    entry.outfit = outfit ?? entry.outfit;
    entry.el.src = view.portrait(emotion, entry.outfit) ?? '';
    await nextFrame();
    entry.el.classList.add('on');
    await sleep(this.ms(380));
  }

  async hide(character: string): Promise<void> {
    const entry = this.shown.get(character);
    if (!entry) return;
    entry.el.classList.remove('on');
    this.shown.delete(character);
    await sleep(this.ms(380));
    entry.el.remove();
  }

  emotion(character: string, emotion: Emotion): void {
    const entry = this.shown.get(character);
    if (!entry) return;
    entry.emotion = emotion;
    const url = this.castView(character).portrait(emotion, entry.outfit);
    if (url) entry.el.src = url;
  }

  outfit(character: string, outfit: string): void {
    const entry = this.shown.get(character);
    if (!entry) return;
    entry.outfit = outfit;
    this.emotion(character, entry.emotion);
  }

  async say(speaker: string | null, text: string): Promise<void> {
    this.box.hidden = false;
    const style = speaker ? this.game.content.castMember(speaker)?.style : undefined;
    // Мысль героя — в тёмной рамке рассказчика, но курсивом.
    this.box.classList.toggle('narration', speaker === null || style === 'thought');
    for (const s of ['thought', 'letter', 'note', 'voice'] as const) this.box.classList.toggle(`vn-${s}`, style === s);
    if (speaker) {
      const view = this.castView(speaker);
      this.nameEl.hidden = style === 'thought';
      this.nameEl.textContent = view.name;
      for (const [id, s] of this.shown) s.el.classList.toggle('dim', id !== speaker);
    } else {
      this.nameEl.hidden = true;
      for (const s of this.shown.values()) s.el.classList.remove('dim');
    }
    this.advanceEl.classList.remove('on');
    const cps = this.skipping ? Infinity : TEXT_SPEED_CPS[this.game.settings.textSpeed];
    await new Promise<void>((resolve) => {
      let shownChars = 0;
      let done = false;
      let raf = 0;
      let last = performance.now();
      const finishTyping = () => {
        done = true;
        cancelAnimationFrame(raf);
        this.textEl.textContent = text;
        this.advanceEl.classList.add('on');
      };
      const tick = (now: number) => {
        shownChars += ((now - last) / 1000) * cps;
        last = now;
        if (shownChars >= text.length) finishTyping();
        else {
          this.textEl.textContent = text.slice(0, Math.floor(shownChars));
          raf = requestAnimationFrame(tick);
        }
      };
      this.advance = () => {
        if (!done) finishTyping();
        else {
          this.advance = null;
          void this.game.audio.playSfx('sfx.text_advance');
          resolve();
        }
      };
      if (!Number.isFinite(cps)) finishTyping();
      else raf = requestAnimationFrame(tick);
      if (this.skipping) this.advance();
    });
  }

  async choice(prompt: string | undefined, options: ChoiceView[]): Promise<number> {
    // Выбор всегда делает игрок; после него пропуск продолжается.
    this.advanceEl.classList.remove('on');
    return new Promise((resolve) => {
      const pick = (index: number) => {
        window.removeEventListener('keydown', onDigit, true);
        this.choicesEl.replaceChildren();
        void this.game.audio.playSfx('sfx.ui_click');
        resolve(index);
      };
      const onDigit = (e: KeyboardEvent) => {
        const n = Number(e.key);
        if (n >= 1 && n <= options.length) {
          e.preventDefault();
          e.stopPropagation();
          pick(options[n - 1].index);
        }
      };
      window.addEventListener('keydown', onDigit, true);
      const buttons = options.map((o, i) =>
        h('button', { class: 'btn vn-choice', type: 'button', title: `${i + 1}`, text: o.text, onclick: () => pick(o.index) }),
      );
      this.choicesEl.replaceChildren(...(prompt ? [h('div', { class: 'prompt', text: prompt })] : []), ...buttons);
      buttons[0]?.focus();
    });
  }

  music(asset: string | null, fade: number): void {
    // Сцена со своей музыкой держит её до конца диалога (фоновая не перебивает).
    this.game.audio.sceneMusic = asset !== null;
    void this.game.audio.playMusic(asset, fade);
  }

  sfx(asset: string): void {
    if (!this.skipping) void this.game.audio.playSfx(asset);
  }

  async wait(ms: number): Promise<void> {
    await sleep(this.ms(ms));
  }

  async fade(to: 'black' | 'clear' | 'white', duration: number): Promise<void> {
    const ms = this.ms(duration);
    this.fadeEl.style.transitionDuration = `${ms}ms`;
    this.fadeEl.style.background = to === 'white' ? '#fff6e8' : '#000';
    this.fadeEl.classList.toggle('on', to !== 'clear');
    await sleep(ms);
  }

  /** Пропуск: реплики пролистываются, переходы мгновенные; выборы игрок всё равно делает сам. */
  private skip(): void {
    this.skipping = true;
    this.advance?.();
  }

  private ms(value: number): number {
    return this.skipping ? 0 : value;
  }

  private castView(id: string): CastView {
    const { content, assets, session } = this.game;
    if (id === 'player' && session) {
      const hero = content.hero(session.profile.hero);
      return {
        name: session.profile.name,
        outfit: session.profile.outfit,
        portrait: (emotion, outfit) => {
          const o = hero.outfits.find((x) => x.id === (outfit ?? session.profile.outfit)) ?? hero.outfits[0];
          const id = o.portraits[emotion] ?? o.portraits.neutral;
          return id && assets.has(id) ? assets.url(id) : undefined;
        },
      };
    }
    const member = content.castMember(id);
    if (!member) return { name: id, outfit: 'default', portrait: () => undefined };
    return {
      name: member.name,
      nameColor: member.nameColor,
      outfit: member.defaultOutfit,
      portrait: (emotion, outfit) => {
        const set = member.portraits[outfit ?? member.defaultOutfit] ?? member.portraits[member.defaultOutfit];
        const id = set?.[emotion] ?? set?.neutral;
        return id && assets.has(id) ? assets.url(id) : undefined;
      },
    };
  }

  /** Заранее загрузить фоны, иллюстрации и портреты участников сцены. */
  private async preload(script: ScriptDefinition): Promise<void> {
    const ids = new Set<string>();
    const chars = new Set<string>();
    for (const s of script.steps) {
      if (s.op === 'background' || s.op === 'illustration') ids.add(interpolate(s.asset, this.vars));
      if (s.op === 'show' || s.op === 'say') chars.add(s.character);
    }
    const { content, session } = this.game;
    for (const c of chars) {
      if (c === 'player' && session) {
        const hero = content.hero(session.profile.hero);
        for (const o of hero.outfits) Object.values(o.portraits).forEach((p) => p && ids.add(p));
      } else {
        const m = content.castMember(c);
        if (m) Object.values(m.portraits).forEach((set) => Object.values(set).forEach((p) => p && ids.add(p)));
      }
    }
    await this.game.assets.load([...ids].filter((id) => this.game.assets.has(id)));
  }
}

