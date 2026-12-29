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
/** {g:м|ж} по выбранному образу — для подсказок экрана создания. */
export function genderize(text: string, hero: HeroVariantId): string {
  return text.replace(/\{g:([^|}]*)\|([^}]*)\}/g, (_, m: string, f: string) => (hero === 'hero.female' ? f : m));
}

/** Флаги, по которым Ольден реагирует на название фермы в прологе. */
export function farmNameFlags(farmName: string, isDefault: boolean): string[] {
  if (isDefault) return ['farm.name_default'];
  const low = farmName.toLowerCase();
  if (low.includes('эльм') || low.includes('elma')) return ['farm.name_elma'];
  if (low.includes('корен') || low.includes('корн') || low.includes('root')) return ['farm.name_root'];
  if (farmName.length >= 16) return ['farm.name_long'];
  return [];
}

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
  private onHeroChange?: () => void;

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
        this.onHeroChange?.();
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
    const activityHint = h('div', { class: 'hint' });
    const thought = h('p', { class: 'create-thought', 'aria-live': 'polite' });
    const syncActivity = () => {
      const a = content.activities.find((x) => x.id === activity.value);
      activityHint.textContent = a ? genderize(a.description, this.hero) : '';
      thought.textContent = a?.thought ? genderize(a.thought, this.hero) : '';
    };
    this.onHeroChange = syncActivity;
    activity.addEventListener('change', syncActivity);
    syncActivity();

    const submit = (e?: Event) => {
      e?.preventDefault();
      const n = sanitizeName(name.value, content.limits.nameMaxLength);
      const typed = sanitizeName(farm.value, content.limits.farmNameMaxLength);
      nameErr.textContent = n ? '' : t('create.error.name');
      farmErr.textContent = '';
      if (!n) return;
      // Пустое поле — «Западный участок» (Ольден в прологе это заметит).
      const f = typed || t('create.farmDefault');
      void this.start(n, f, activity.value, farmNameFlags(f, !typed));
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
          h(
            'div',
            { class: 'field' },
            h('label', { for: 'hero-name', text: t('create.name') }),
            // 0.7.15: имя без клавиатуры (геймпад, телевизор) — кнопкой «Случайное».
            h('div', { class: 'name-row' }, name, h('button', { class: 'btn tiny', type: 'button', text: 'Случайное', title: 'Подобрать имя', onclick: () => {
              const pool = this.hero === 'hero.female' ? ['Алина', 'Мира', 'Леся', 'Ника', 'Вера', 'Злата', 'Ада', 'Ирма'] : ['Мирон', 'Лев', 'Тимур', 'Ярослав', 'Ян', 'Глеб', 'Арсений', 'Макар'];
              name.value = pool[Math.floor(Math.random() * pool.length)];
              nameErr.textContent = '';
            } })),
            h('div', { class: 'hint', text: t('create.nameHint') }),
            nameErr,
          ),
          h('div', { class: 'field' }, h('label', { for: 'farm-name', text: t('create.farmName') }), farm, h('div', { class: 'hint', text: t('create.farmHint') }), farmErr),
          h('div', { class: 'field' }, h('label', { for: 'activity', text: t('create.activity') }), activity, activityHint),
        ),
        thought,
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

  private async start(name: string, farmName: string, favoriteActivity: string, flags: string[] = []): Promise<void> {
    const hero = this.game.content.hero(this.hero);
    const session = GameSession.newGame(this.game.content, {
      name,
      farmName,
      favoriteActivity,
      hero: this.hero,
      outfit: hero.defaultOutfit,
    });
    for (const f of flags) session.world.setFlag(f, true);
    this.game.session = session;
    const intro = this.game.content.index.newGame.introScript;
    await this.game.setScene(
      new CutsceneScene(this.game, intro, async () => {
        // 0.7.7: после пролога — вечер у ворот фермы (19:30), а не утро.
        if (session.world.getFlag('prologue.eve')) {
          session.clock.setMinute(19 * 60 + 30);
          session.pendingSpawn = 'spawn.from_settlement';
        }
        await this.game.setScene(new WorldScene(this.game, { autosaveOnEnter: true }), { fade: false });
      }),
    );
  }
}
