import type { Game } from '../Game';
import { t } from '../core/i18n';
import type { Settings, TextSpeed } from '../core/Settings';
import { h } from './dom';

/** Модальное окно поверх текущего экрана. Закрывается по Escape и кнопке «Назад». */
export function openModal(game: Game, build: (close: () => void) => HTMLElement, onClose?: () => void): () => void {
  const layer = h('div', { class: 'modal-layer' });
  const close = () => {
    layer.remove();
    window.removeEventListener('keydown', onKey, true);
    onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      close();
    }
  };
  layer.addEventListener('pointerdown', (e) => {
    if (e.target === layer) close();
  });
  layer.append(build(close));
  game.ui.append(layer);
  window.addEventListener('keydown', onKey, true);
  (layer.querySelector('button, input, select') as HTMLElement | null)?.focus();
  return close;
}

function segmented<T extends string | number>(
  options: { value: T; label: string }[],
  current: T,
  onPick: (v: T) => void,
): HTMLElement {
  const wrap = h('div', { class: 'segmented', role: 'group' });
  const render = (value: T) => {
    wrap.replaceChildren(
      ...options.map((o) =>
        h('button', {
          type: 'button',
          'aria-pressed': String(o.value === value),
          text: o.label,
          onclick: () => {
            onPick(o.value);
            render(o.value);
          },
        }),
      ),
    );
  };
  render(current);
  return wrap;
}

export function settingsPanel(game: Game, close: () => void): HTMLElement {
  const s = game.settings;
  const update = (patch: Partial<Settings>) => void game.updateSettings(patch);
  const range = (value: number, onInput: (v: number) => void) =>
    h('input', {
      type: 'range',
      min: 0,
      max: 100,
      value: Math.round(value * 100),
      oninput: (e: Event) => onInput(Number((e.target as HTMLInputElement).value) / 100),
    });
  const speeds: TextSpeed[] = ['slow', 'normal', 'fast', 'instant'];
  return h(
    'div',
    { class: 'panel ornate modal', role: 'dialog', 'aria-label': t('settings.title') },
    h('h2', { text: t('settings.title') }),
    h('div', { class: 'setting-row' }, h('label', { text: t('settings.music') }), range(s.musicVolume, (v) => update({ musicVolume: v }))),
    h('div', { class: 'setting-row' }, h('label', { text: t('settings.sfx') }), range(s.sfxVolume, (v) => update({ sfxVolume: v }))),
    h(
      'div',
      { class: 'setting-row' },
      h('label', { text: t('settings.textSpeed') }),
      segmented(speeds.map((v) => ({ value: v, label: t(`settings.textSpeed.${v}`) })), s.textSpeed, (v) => update({ textSpeed: v })),
    ),
    h(
      'div',
      { class: 'setting-row' },
      h('label', { text: t('settings.pixelScale') }),
      segmented(
        [0, 2, 3, 4, 5, 6].map((v) => ({ value: v, label: v === 0 ? t('settings.pixelScale.auto') : `×${v}` })),
        s.pixelScale,
        (v) => update({ pixelScale: v }),
      ),
    ),
    h(
      'div',
      { class: 'setting-row' },
      h('label', { text: t('settings.touch') }),
      segmented(
        (['auto', 'on', 'off'] as const).map((v) => ({ value: v, label: t(`settings.touch.${v}`) })),
        s.touchControls,
        (v) => update({ touchControls: v }),
      ),
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', {
        class: 'btn light small',
        type: 'button',
        text: t('settings.fullscreen'),
        onclick: () => {
          if (document.fullscreenElement) void document.exitFullscreen();
          else void document.documentElement.requestFullscreen?.().catch(() => {});
        },
      }),
      h('button', { class: 'btn small', type: 'button', text: t('menu.back'), onclick: close }),
    ),
  );
}

export function creditsPanel(game: Game, close: () => void): HTMLElement {
  return h(
    'div',
    { class: 'panel ornate modal', role: 'dialog', 'aria-label': t('credits.title') },
    h('h2', { text: t('credits.title') }),
    ...game.content.credits.sections.map((s) =>
      h('div', { class: 'credits-section' }, h('h4', { text: s.title }), ...s.lines.map((l) => h('p', { text: l }))),
    ),
    h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: t('menu.back'), onclick: close })),
  );
}

export function galleryPanel(game: Game, close: () => void, onPlay: (scriptId: string) => void): HTMLElement {
  const unlocked = new Set(game.session?.world.galleryEntries ?? []);
  const entries = game.content.scripts.all().filter((s) => s.gallery);
  const grid = h('div', { class: 'gallery-grid' });
  for (const s of entries) {
    const open = unlocked.has(s.id);
    grid.append(
      h(
        'button',
        {
          class: 'btn light small',
          type: 'button',
          disabled: !open,
          title: open ? s.gallery!.title : t('gallery.locked'),
          onclick: () => {
            close();
            onPlay(s.id);
          },
        },
        open ? s.gallery!.title : '???',
      ),
    );
  }
  return h(
    'div',
    { class: 'panel ornate modal', role: 'dialog' },
    h('h2', { text: t('gallery.title') }),
    entries.length ? grid : h('p', { text: t('gallery.empty') }),
    h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', text: t('menu.back'), onclick: close })),
  );
}
