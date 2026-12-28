import type { Game } from '../Game';
import { AssetManager } from '../core/AssetManager';
import { t } from '../core/i18n';
import { TEXT_SPEED_CPS } from '../core/Settings';
import type { Emotion, ScriptDefinition, SlotPosition, Transition } from '../data/types';
import { interpolate, type ChoiceView, type ScriptPresenter } from '../systems/CutsceneSystem';
import type { ActOptions, DialogueStage } from '../systems/SceneDirection';
import { h, nextFrame, sleep } from './dom';
import { ModularPortraitView } from './ModularPortrait';
import type { PortraitRig } from '../systems/PortraitRig';

interface ShownEntry {
  el: HTMLElement;
  emotion: Emotion;
  outfit?: string;
  /** Модульный портрет (иначе — цельная картинка). */
  view?: ModularPortraitView;
  rig?: PortraitRig;
  /** Поза из сценария (pose / outfit / show). */
  scriptPose?: string;
  /** Поза от жеста тела: auto — выбрана сама по характеру, держится до следующей реплики. */
  gesturePose?: { pose: string; auto: boolean };
}

interface CastView {
  name: string;
  nameColor?: string;
  /** strict — только этот набор и эта эмоция, без замены (замены делает applyPortrait). */
  portrait(emotion: Emotion, outfit?: string, strict?: boolean): string | undefined;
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
  private readonly shown = new Map<string, ShownEntry>();
  private advance: (() => void) | null = null;
  private skipping = false;

  private scriptId = '';
  /** Кто уже получил указание режиссёра (act) с прошлой реплики: им автожест не нужен. */
  private readonly directed = new Set<string>();

  constructor(
    private readonly game: Game,
    private readonly mode: 'cutscene' | 'dialogue',
    private readonly vars: Record<string, unknown>,
    private readonly stage?: DialogueStage,
  ) {}

  private readonly onKey = (e: KeyboardEvent) => {
    if (['Space', 'Enter', 'KeyE', 'KeyX', 'NumpadEnter'].includes(e.code) && !this.choicesEl.childElementCount) {
      e.preventDefault();
      e.stopPropagation();
      this.advance?.();
    }
  };

  async begin(script: ScriptDefinition): Promise<void> {
    this.scriptId = script.id;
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
    this.stage?.end();
    window.removeEventListener('keydown', this.onKey, true);
    for (const e of this.shown.values()) e.view?.destroy();
    this.shown.clear();
    this.root.remove();
    // Картинки уже сняты с экрана; следующая сцена загрузит их заново (из кеша браузера).
    this.game.assets.release(this.scoped.filter((id) => !this.game.portraits.inUse(id)));
    this.scoped = [];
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
      const rig = this.modularRig(character);
      if (rig) {
        const v = new ModularPortraitView({
          rig,
          cache: this.game.portraits,
          assets: this.game.assets,
          name: view.name,
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          onGaps: (gaps) => {
            for (const g of gaps) this.game.artGaps.note({ kind: g.kind, character, wanted: g.wanted, shown: g.shown, where: this.scriptId });
          },
        });
        entry = { el: v.el, emotion, outfit, view: v, rig, scriptPose: outfit };
      } else {
        entry = { el: h('img', { class: 'vn-char', alt: view.name, 'data-slot': slot }), emotion, outfit };
      }
      this.cast.append(entry.el);
      this.shown.set(character, entry);
    }
    entry.el.dataset.slot = slot;
    entry.emotion = emotion;
    entry.outfit = outfit ?? entry.outfit;
    if (outfit && entry.view) entry.scriptPose = outfit;
    if (entry.view) await this.applyModular(entry, 0);
    else this.applyPortrait(character, entry);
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
    if (entry.view) entry.view.destroy();
    else entry.el.remove();
  }

  emotion(character: string, emotion: Emotion): void {
    const entry = this.shown.get(character);
    if (!entry) return;
    entry.emotion = emotion;
    if (entry.view) void this.applyModular(entry);
    else this.applyPortrait(character, entry);
  }

  /** Житель с модульным портретом, у которого модули позы по умолчанию на месте. */
  private modularRig(character: string): PortraitRig | undefined {
    const rig = this.game.content.portraitRig(character);
    if (!rig) return undefined;
    const { assets } = this.game;
    const ok = rig.assetsOf(rig.data.defaults.pose).every((id) => assets.has(id) && assets.status(id) !== 'placeholder');
    return ok ? rig : undefined;
  }

  /**
   * Поза модульного портрета: поза от жеста (если она той же семьи, что поза сценария:
   * стоя / сидя) → поза сценария → по умолчанию. Имя из сценария может быть и нарядом.
   */
  private applyModular(entry: ShownEntry, transitionMs = 220): Promise<void> {
    const rig = entry.rig!;
    const patch: { pose?: string; outfit?: string; emotion: string } = { emotion: entry.emotion };
    const sp = entry.scriptPose;
    let base = rig.data.defaults.pose;
    if (sp && rig.poseId(sp)) base = rig.poseId(sp)!;
    else if (sp && rig.data.outfits?.[sp]) patch.outfit = sp;
    else if (sp) base = sp; // неизвестная поза: rig.resolve покажет допустимую и запишет пробел
    const g = entry.gesturePose?.pose;
    patch.pose = g && rig.poseId(base) && rig.family(g) === rig.family(rig.poseId(base)!) ? g : base;
    return entry.view!.set(patch, this.skipping ? 0 : transitionMs);
  }

  /** Жест тела меняет позу портрета, если у жителя есть такая поза; жест головой — не меняет. */
  private gestureToPortrait(character: string, gesture: string, auto: boolean): void {
    const entry = this.shown.get(character);
    if (!entry?.view || !entry.rig) return;
    if (auto && entry.gesturePose && !entry.gesturePose.auto) return;
    const lib = this.game.content.gestures;
    const norm = lib.normalize(character, gesture);
    const mapped = entry.rig.gesturePose(norm) ?? entry.rig.gesturePose(gesture);
    const before = entry.gesturePose?.pose;
    if (mapped) entry.gesturePose = { pose: mapped, auto };
    else if (!lib.headOnly(character, norm)) entry.gesturePose = undefined;
    if (entry.gesturePose?.pose !== before) void this.applyModular(entry);
  }

  /**
   * Портрет с безопасной заменой: эмоция → нейтральный этой позы → та же эмоция в основной
   * позе → нейтральный основной. Заглушку вместо портрета не показываем: без файла остаётся
   * только табличка с именем. Каждая замена записывается в реестр пробелов.
   */
  private applyPortrait(character: string, entry: ShownEntry): void {
    const view = this.castView(character);
    const tries: [Emotion, string | undefined][] = [
      [entry.emotion, entry.outfit],
      ['neutral', entry.outfit],
      [entry.emotion, undefined],
      ['neutral', undefined],
    ];
    let url: string | undefined;
    let used = -1;
    for (let i = 0; i < tries.length && !url; i++) {
      url = view.portrait(tries[i][0], tries[i][1], true);
      if (url) used = i;
    }
    if (used !== 0) {
      const pose = entry.outfit ?? view.outfit;
      this.game.artGaps.note({
        kind: used === 2 || used === 3 ? (entry.outfit && entry.outfit !== view.outfit ? 'pose' : 'portrait') : 'portrait',
        character,
        wanted: `${pose}.${entry.emotion}`,
        shown: used < 0 ? 'только имя' : `${tries[used][1] ?? view.outfit}.${tries[used][0]}`,
        where: this.scriptId,
      });
    }
    const img = entry.el as HTMLImageElement;
    img.classList.toggle('no-portrait', !url);
    if (url) img.src = url;
    else img.removeAttribute('src');
  }

  // ---------- Режиссура: тело в мире, взгляд, поза портрета, предметы ----------

  async act(character: string, opts: ActOptions): Promise<void> {
    this.directed.add(character);
    this.gestureToPortrait(character, opts.gesture, false);
    await this.stage?.act(character, opts, this.scriptId);
  }

  look(character: string, at: string | undefined, facing: string | undefined): void {
    this.stage?.look(character, at, facing as never);
  }

  pose(character: string, pose: string): void {
    this.outfit(character, pose);
  }

  prop(id: string, state: string | null): void {
    this.stage?.prop(id, state, this.scriptId);
  }

  outfit(character: string, outfit: string): void {
    const entry = this.shown.get(character);
    if (!entry) return;
    entry.outfit = outfit;
    if (entry.view) {
      entry.scriptPose = outfit;
      // Поза из сценария важнее позы от жеста.
      entry.gesturePose = undefined;
      void this.applyModular(entry);
      return;
    }
    this.emotion(character, entry.emotion);
  }

  async say(speaker: string | null, text: string): Promise<void> {
    this.box.hidden = false;
    const style = speaker ? this.game.content.castMember(speaker)?.style : undefined;
    // Мысль героя — в тёмной рамке рассказчика, но курсивом.
    this.box.classList.toggle('narration', speaker === null || style === 'thought');
    for (const s of ['thought', 'letter', 'note', 'voice'] as const) this.box.classList.toggle(`vn-${s}`, style === s);
    if (speaker && style === undefined && !this.directed.has(speaker)) {
      this.stage?.autoTalk(speaker, text, this.scriptId);
      this.portraitAutoTalk(speaker, text);
    }
    this.directed.clear();
    const talking = speaker ? this.shown.get(speaker)?.view : undefined;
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
      talking?.talk(Number.isFinite(cps));
      const finishTyping = () => {
        done = true;
        talking?.talk(false);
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

  /**
   * Живой обычный разговор у портретов: говорящий — по своему жесту реплики, слушатели —
   * по своей позе слушания. Те же смысловые id, что у тела в мире (DialogueStage.autoTalk).
   */
  private portraitAutoTalk(speaker: string, text: string): void {
    const lib = this.game.content.gestures;
    const g = lib.autoTalk(speaker, text);
    if (g) this.gestureToPortrait(speaker, g, true);
    for (const [id, e] of this.shown) {
      if (id === speaker || !e.view) continue;
      const listen = lib.style(id).listen;
      if (listen) this.gestureToPortrait(id, listen, true);
    }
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
        portrait: (emotion, outfit, strict) => {
          const o = hero.outfits.find((x) => x.id === (outfit ?? session.profile.outfit)) ?? hero.outfits[0];
          const id = strict ? o.portraits[emotion] : (o.portraits[emotion] ?? o.portraits.neutral);
          return id && assets.has(id) && assets.status(id) !== 'placeholder' ? assets.url(id) : undefined;
        },
      };
    }
    const member = content.castMember(id);
    if (!member) return { name: id, outfit: 'default', portrait: () => undefined };
    return {
      name: member.name,
      nameColor: member.nameColor,
      outfit: member.defaultOutfit,
      portrait: (emotion, outfit, strict) => {
        const set = strict ? member.portraits[outfit ?? member.defaultOutfit] : (member.portraits[outfit ?? member.defaultOutfit] ?? member.portraits[member.defaultOutfit]);
        const id = strict ? set?.[emotion] : (set?.[emotion] ?? set?.neutral);
        return id && assets.has(id) && assets.status(id) !== 'placeholder' ? assets.url(id) : undefined;
      },
    };
  }

  /** Заранее загрузить фоны, иллюстрации и портреты участников сцены. */
  private async preload(script: ScriptDefinition): Promise<void> {
    const ids = new Set<string>();
    const chars = new Set<string>();
    const all = script.steps.flatMap((s) => (s.op === 'parallel' ? s.steps : [s]));
    for (const s of all) {
      if (s.op === 'background' || s.op === 'illustration') ids.add(interpolate(s.asset, this.vars));
      if (s.op === 'show' || s.op === 'say') chars.add(s.character);
    }
    const { content, session } = this.game;
    for (const c of chars) {
      if (c === 'player' && session) {
        const hero = content.hero(session.profile.hero);
        for (const o of hero.outfits) Object.values(o.portraits).forEach((p) => p && ids.add(p));
      } else if (this.modularRig(c)) {
        // Модульный портрет: сжатые модули всех поз (небольшие); распаковываются по мере показа.
        const rig = this.modularRig(c)!;
        for (const p of Object.keys(rig.data.poses)) rig.assetsOf(p).forEach((a) => ids.add(a));
      } else {
        const m = content.castMember(c);
        if (m) Object.values(m.portraits).forEach((set) => Object.values(set).forEach((p) => p && ids.add(p)));
      }
    }
    const list = [...ids].filter((id) => this.game.assets.has(id));
    // Что загрузили только ради этой сцены — освобождаем после неё (портреты, кадры сцен).
    this.scoped = list.filter((id) => !this.game.assets.isLoaded(id) && AssetManager.isDomOnly(this.game.assets.entry(id)));
    await this.game.assets.load(list);
  }

  private scoped: string[] = [];
}

