import { Container } from 'pixi.js';
import type { Game, Scene } from '../Game';
import { t } from '../core/i18n';
import { GameSession } from '../core/Session';
import type { HeroDefinition, HeroVariantId } from '../data/types';
import { h } from '../ui/dom';
import { CutsceneScene } from './CutsceneScene';
import { MainMenuScene } from './MainMenuScene';
import { WorldScene } from './WorldScene';

/** Очистка ввода: без управляющих символов и лишних пробелов, с ограничением длины. */
export function sanitizeName(value: string, max: number): string {
  return value
    .replace(/[\u0000-\u001f\u007f<>{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * Создание персонажа: выбор одного из двух взрослых образов (влияет только на внешность),
 * имя, название фермы и любимое занятие.
 */
export class CharacterCreationScene implements Scene {
  readonly root = new Container();
  private dom!: HTMLElement;
  private hero: HeroVariantId = 'hero.female';
  private timers: number[] = [];

  constructor(private readonly game: Game) {}

  async enter(): Promise<void> {
    const ids = this.game.content.heroes.flatMap((hd) => [hd.baseSprite, hd.outfits[0].portraits.neutral!]);
    await this.game.assets.load(ids);
    this.dom = this.build();
    this.game.ui.append(this.dom);
    (this.dom.querySelector('#hero-name') as HTMLInputElement)?.focus();
  }

  exit(): void {
    this.timers.forEach((id) => clearInterval(id));
    this.dom.remove();
    this.root.destroy({ children: true });
  }

  private build(): HTMLElement {
    const { content } = this.game;
    const cards = content.heroes.map((hd) => this.heroCard(hd));
    const syncCards = () => cards.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.hero === this.hero)));
    cards.forEach((c) =>
      c.addEventListener('click', () => {
        this.hero = c.dataset.hero as HeroVariantId;
        syncCards();
      }),
    );
    syncCards();

    const name = h('input', { id: 'hero-name', maxlength: content.limits.nameMaxLength, placeholder: t('create.namePlaceholder'), autocomplete: 'off' });
    const farm = h('input', { id: 'farm-name', maxlength: content.limits.farmNameMaxLength, placeholder: t('create.farmPlaceholder'), autocomplete: 'off' });
    const activity = h(
      'select',
      { id: 'activity' },
      ...content.activities.map((a) => h('option', { value: a.id, text: a.label, title: a.description })),
    );
    const nameErr = h('div', { class: 'error', 'aria-live': 'polite' });
    const farmErr = h('div', { class: 'error', 'aria-live': 'polite' });

    const submit = (e?: Event) => {
      e?.preventDefault();
      const n = sanitizeName(name.value, content.limits.nameMaxLength);
      const f = sanitizeName(farm.value, content.limits.farmNameMaxLength);
      nameErr.textContent = n ? '' : t('create.error.name');
      farmErr.textContent = f ? '' : t('create.error.farm');
      if (!n || !f) return;
      void this.start(n, f, activity.value);
    };

    return h(
      'div',
      { class: 'create-screen' },
      h(
        'form',
        { class: 'panel ornate create-panel', onsubmit: submit, novalidate: true },
        h('h2', { text: t('create.title') }),
        h('div', { class: 'hero-cards', role: 'group', 'aria-label': t('create.chooseHero') }, ...cards),
        h(
          'div',
          { class: 'create-fields' },
          h('div', { class: 'field' }, h('label', { for: 'hero-name', text: t('create.name') }), name, nameErr),
          h('div', { class: 'field' }, h('label', { for: 'farm-name', text: t('create.farmName') }), farm, farmErr),
          h('div', { class: 'field' }, h('label', { for: 'activity', text: t('create.activity') }), activity),
        ),
        h('p', { class: 'hint', text: t('create.note') }),
        h(
          'div',
          { class: 'create-actions' },
          h('button', { class: 'btn light', type: 'button', text: t('create.back'), onclick: () => void this.game.setScene(new MainMenuScene(this.game)) }),
          h('button', { class: 'btn', type: 'submit', text: t('create.start') }),
        ),
      ),
    );
  }

  private heroCard(hd: HeroDefinition): HTMLButtonElement {
    const assets = this.game.assets;
    const portrait = h('img', { class: 'hero-portrait', src: assets.url(hd.outfits[0].portraits.neutral!), alt: hd.label });
    const preview = h('div', { class: 'sprite-preview', role: 'img', 'aria-label': `${hd.label}: анимация ходьбы` });
    this.animatePreview(preview, hd.baseSprite);
    return h(
      'button',
      { class: 'hero-card', type: 'button', 'data-hero': hd.id, 'aria-pressed': 'false' },
      portrait,
      h('div', { class: 'hero-meta' }, h('strong', { text: hd.label }), preview, h('span', { class: 'hint', text: hd.description })),
    ) as HTMLButtonElement;
  }

  /** Превью спрайта: ходьба во всех направлениях по очереди, увеличение ×3 без размытия. */
  private animatePreview(el: HTMLElement, spriteId: string): void {
    const assets = this.game.assets;
    const layout = assets.layoutFor(spriteId)!;
    const entry = assets.entry(spriteId);
    const zoom = 3;
    el.style.backgroundImage = `url("${assets.url(spriteId)}")`;
    el.style.backgroundSize = `${entry.width * zoom}px ${entry.height * zoom}px`;
    const walk = layout.animations.walk;
    const dirs = ['down', 'right', 'up', 'left'] as const;
    let tick = 0;
    const draw = () => {
      const dir = dirs[Math.floor(tick / 12) % dirs.length];
      const col = walk.frames[tick % walk.frames.length];
      const row = walk.rows[dir] ?? 0;
      el.style.backgroundPosition = `${-col * layout.frameWidth * zoom}px ${-row * layout.frameHeight * zoom}px`;
      tick++;
    };
    draw();
    this.timers.push(window.setInterval(draw, 130));
  }

  private async start(name: string, farmName: string, favoriteActivity: string): Promise<void> {
    const hero = this.game.content.hero(this.hero);
    const session = GameSession.newGame(this.game.content, {
      name,
      farmName,
      favoriteActivity,
      hero: this.hero,
      outfit: hero.defaultOutfit,
    });
    this.game.session = session;
    const intro = this.game.content.index.newGame.introScript;
    await this.game.setScene(
      new CutsceneScene(this.game, intro, async () => {
        await this.game.setScene(new WorldScene(this.game, { autosaveOnEnter: true }), { fade: false });
      }),
    );
  }
}
