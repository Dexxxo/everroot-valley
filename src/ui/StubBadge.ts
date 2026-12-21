import type { AssetManager } from '../core/AssetManager';
import { t } from '../core/i18n';
import { h } from './dom';

/**
 * Честная пометка технической сборки: сколько ассетов заменено заглушками.
 * F2 — список отсутствующих файлов с путями, куда их положить.
 */
export class StubBadge {
  readonly el: HTMLElement;
  private readonly badge: HTMLButtonElement;
  private readonly panel: HTMLElement;

  constructor(private readonly assets: AssetManager) {
    this.badge = h('button', { class: 'stub-badge', type: 'button', onclick: () => this.toggle() });
    this.panel = h('div', { class: 'stub-panel panel', hidden: true });
    this.el = h('div', { class: 'stub-root' }, this.badge, this.panel);
    assets.onChange(() => this.refresh());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F2') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  refresh(): void {
    const missing = this.assets.missing();
    const total = this.assets.loadedCount;
    this.badge.hidden = missing.length === 0;
    this.badge.textContent = t('stub.badge', { missing: missing.length, total });
    if (!this.panel.hidden) this.renderPanel();
  }

  toggle(): void {
    this.panel.hidden = !this.panel.hidden;
    if (!this.panel.hidden) this.renderPanel();
  }

  private renderPanel(): void {
    const rows = this.assets
      .missing()
      .sort((a, b) => a.priority.localeCompare(b.priority) || a.id.localeCompare(b.id))
      .map((e) =>
        h('tr', {}, h('td', { text: e.priority }), h('td', { text: e.id }), h('td', { text: `public/${e.path}` }), h('td', { text: `${e.width}×${e.height}` })),
      );
    this.panel.replaceChildren(
      h('h3', { text: t('stub.panel.title') }),
      h('p', { class: 'hint', text: t('stub.panel.hint') }),
      h('div', { class: 'stub-table-wrap' }, h('table', {}, h('tbody', {}, ...rows))),
    );
  }
}
