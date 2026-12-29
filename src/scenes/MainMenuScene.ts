import { Container, Sprite, TilingSprite, type Texture } from 'pixi.js';
import type { Game, Scene } from '../Game';
import { formatClock } from '../core/GameClock';
import { t } from '../core/i18n';
import { GameSession } from '../core/Session';
import { h } from '../ui/dom';
import { creditsPanel, openModal, settingsPanel } from '../ui/panels';
import { CharacterCreationScene } from './CharacterCreationScene';
import { WorldScene } from './WorldScene';

interface LayerView {
  node: Sprite | TilingSprite;
  depth: number;
  drift: number;
  sway: number;
  shimmer: boolean;
  baseX: number;
  baseY: number;
}

interface Petal {
  sprite: Sprite;
  vx: number;
  vy: number;
  spin: number;
  phase: number;
}

/**
 * Главное меню. Фон собирается из отдельных слоёв (menu.json): параллакс от курсора,
 * дрейф облаков, покачивание листвы, блики воды и лепестки. Все слои — ассеты из манифеста.
 */
export class MainMenuScene implements Scene {
  readonly root = new Container();
  private readonly world = new Container();
  private layers: LayerView[] = [];
  private petals: Petal[] = [];
  private petalFrames: Texture[] = [];
  private dom!: HTMLElement;
  private time = 0;
  private pointer = { x: 0, y: 0 };
  private scale = 1;
  private readonly onPointer = (e: PointerEvent) => {
    this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  };

  constructor(private readonly game: Game) {
    this.root.addChild(this.world);
  }

  async enter(): Promise<void> {
    const cfg = this.game.content.menu;
    const ids = [...cfg.layers.map((l) => l.asset), ...(cfg.particles ? [cfg.particles.asset] : []), 'menu.logo'];
    await this.game.assets.load(ids);

    for (const l of cfg.layers) {
      const tex = this.game.assets.texture(l.asset);
      const node = l.wrap
        ? new TilingSprite({ texture: tex, width: cfg.designWidth, height: cfg.designHeight })
        : new Sprite(tex);
      if (!l.wrap) {
        node.width = cfg.designWidth;
        node.height = cfg.designHeight;
      } else {
        // Заглушка крупного слоя может быть уменьшена — подгоняем масштаб плитки к размеру дизайна.
        const e = this.game.assets.entry(l.asset);
        (node as TilingSprite).tileScale.set(e.width / tex.width, e.height / tex.height);
      }
      this.world.addChild(node);
      this.layers.push({ node, depth: l.depth, drift: l.drift ?? 0, sway: l.sway ?? 0, shimmer: !!l.shimmer, baseX: 0, baseY: 0 });
    }
    if (cfg.particles) {
      this.petalFrames = this.game.assets.frames(cfg.particles.asset);
      for (let i = 0; i < cfg.particles.count; i++) this.petals.push(this.spawnPetal(true));
    }

    window.addEventListener('pointermove', this.onPointer);
    this.dom = this.buildDom();
    this.game.ui.append(this.dom);
    void this.game.audio.playMusic(cfg.music ?? null);
    await this.refreshContinue();
  }

  exit(): void {
    window.removeEventListener('pointermove', this.onPointer);
    this.dom.remove();
    this.root.destroy({ children: true });
  }

  resize(w: number, hgt: number): void {
    const cfg = this.game.content.menu;
    // Целочисленный масштаб «с запасом»: фон заполняет экран без размытия пикселей.
    this.scale = Math.max(1, Math.ceil(Math.max(w / cfg.designWidth, hgt / cfg.designHeight)));
    this.world.scale.set(this.scale);
    this.world.x = Math.round((w - cfg.designWidth * this.scale) / 2);
    this.world.y = Math.round((hgt - cfg.designHeight * this.scale) / 2);
  }

  render(_alpha: number, dt: number): void {
    this.time += dt;
    const cfg = this.game.content.menu;
    for (const l of this.layers) {
      const px = -this.pointer.x * l.depth * 10;
      const py = -this.pointer.y * l.depth * 5;
      if (l.node instanceof TilingSprite) {
        l.node.tilePosition.x = Math.round(this.time * l.drift + px);
      } else {
        const sway = l.sway ? Math.sin(this.time * 0.9) * l.sway : 0;
        l.node.x = Math.round(px + sway);
        l.node.y = Math.round(py);
      }
      if (l.shimmer) l.node.alpha = 0.92 + Math.sin(this.time * 2.2) * 0.08;
    }
    const p = cfg.particles;
    if (p) {
      for (const petal of this.petals) {
        petal.phase += dt;
        petal.sprite.x += (petal.vx + Math.sin(petal.phase * 1.7) * 6) * dt;
        petal.sprite.y += petal.vy * dt;
        const frame = Math.floor(petal.phase * petal.spin) % this.petalFrames.length;
        petal.sprite.texture = this.petalFrames[frame];
        if (petal.sprite.y > cfg.designHeight + 8 || petal.sprite.x < -8) Object.assign(petal, this.spawnPetal(false, petal.sprite));
      }
    }
  }

  private spawnPetal(initial: boolean, reuse?: Sprite): Petal {
    const cfg = this.game.content.menu;
    const p = cfg.particles!;
    const sprite = reuse ?? new Sprite(this.petalFrames[0]);
    if (!reuse) this.world.addChild(sprite);
    sprite.anchor.set(0.5);
    sprite.x = initial ? Math.random() * cfg.designWidth : cfg.designWidth * (0.3 + Math.random() * 0.8);
    sprite.y = initial ? Math.random() * cfg.designHeight : -8;
    sprite.alpha = 0.75 + Math.random() * 0.25;
    const rnd = (a: [number, number]) => a[0] + Math.random() * (a[1] - a[0]);
    return { sprite, vx: rnd(p.wind), vy: rnd(p.fall), spin: p.spin * (0.6 + Math.random() * 0.8), phase: Math.random() * 10 };
  }

  private continueBtn!: HTMLButtonElement;
  private saveHint!: HTMLElement;

  private buildDom(): HTMLElement {
    const btn = (text: string, onclick: () => void) => h('button', { class: 'btn', type: 'button', text, onclick });
    this.continueBtn = btn(t('menu.continue'), () => void this.continueGame()) as HTMLButtonElement;
    this.continueBtn.disabled = true;
    this.saveHint = h('div', { class: 'save-hint' });
    const logo = this.game.assets.isFinal('menu.logo')
      ? h('h1', { class: 'title-logo' }, h('img', { src: this.game.assets.url('menu.logo'), alt: t('game.title') }))
      : h('h1', { class: 'title-logo', text: t('game.title') });
    return h(
      'div',
      { class: 'menu-screen' },
      h(
        'div',
        { class: 'menu-left' },
        h('div', { class: 'title-block' }, logo, h('div', { class: 'title-sub', text: t('game.subtitle') })),
        h(
          'nav',
          { class: 'menu-buttons', 'aria-label': 'Главное меню' },
          btn(t('menu.newGame'), () => void this.game.setScene(new CharacterCreationScene(this.game))),
          this.continueBtn,
          this.saveHint,
          btn('Загрузить из файла', () => this.importSave()),
          btn(t('menu.settings'), () => openModal(this.game, (close) => settingsPanel(this.game, close))),
          btn(t('menu.credits'), () => openModal(this.game, (close) => creditsPanel(this.game, close))),
        ),
      ),
      h('div', { class: 'menu-version', text: `v${__APP_VERSION__} · техническая сборка` }),
    );
  }

  private async refreshContinue(): Promise<void> {
    try {
      const [latest] = await this.game.saves.list();
      this.continueBtn.disabled = !latest;
      this.saveHint.textContent = latest
        ? t('menu.lastSave', {
            farm: latest.farmName,
            season: t(`season.${latest.calendar.season}`),
            day: latest.calendar.day,
            time: formatClock(latest.minute),
          })
        : t('menu.noSave');
    } catch (err) {
      console.warn('[Menu] не удалось прочитать сохранения', err);
    }
  }

  /** 0.7.12: загрузить сохранение из файла (.json), например от другого тестера. */
  private importSave(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const data = await this.game.saves.importText(await file.text());
        this.game.session = GameSession.fromSave(this.game.content, data);
        await this.game.setScene(new WorldScene(this.game));
      } catch (err) {
        this.game.toast(`Не удалось загрузить: ${err instanceof Error ? err.message : String(err)}`, 4000);
      }
    };
    input.click();
  }

  private async continueGame(): Promise<void> {
    const data = await this.game.saves.latest();
    if (!data) return;
    this.game.session = GameSession.fromSave(this.game.content, data);
    await this.game.setScene(new WorldScene(this.game));
  }
}
