import type { AssetManager } from '../core/AssetManager';

/**
 * Оригинальные рамки интерфейса (9-slice PNG) подключаются через CSS border-image.
 * Пока файлов нет, интерфейс рисуется CSS-приближением палитры эталона (см. ART_BIBLE.md).
 */
const UI_ART: Record<string, { cssVar: string; slice: number }> = {
  'ui.panel.parchment': { cssVar: '--art-panel', slice: 32 },
  'ui.frame.wood_bronze': { cssVar: '--art-frame', slice: 32 },
  'ui.dialogue.box': { cssVar: '--art-dialogue', slice: 48 },
  'ui.dialogue.nameplate': { cssVar: '--art-nameplate', slice: 32 },
  'ui.button.wood': { cssVar: '--art-button', slice: 24 },
  'ui.hud.clock_panel': { cssVar: '--art-clock', slice: 24 },
  // 0.7.13: ChatGPT Q37a.
  'ui.toast': { cssVar: '--art-toast', slice: 12 },
  'ui.letter': { cssVar: '--art-letter', slice: 32 },
  // 0.7.17: компас Дамиана (ГПТ Q49): кольцо, стрелка, метка над целью.
  'ui.compass.dial': { cssVar: '--art-compass-dial', slice: 0 },
  'ui.compass.needle': { cssVar: '--art-compass-needle', slice: 0 },
  'ui.compass.pin': { cssVar: '--art-compass-pin', slice: 0 },
};

export async function applyUiArt(assets: AssetManager): Promise<void> {
  const ids = Object.keys(UI_ART).filter((id) => assets.has(id));
  await assets.load(ids);
  const root = document.documentElement;
  for (const id of ids) {
    if (!assets.isFinal(id)) continue;
    const { cssVar, slice } = UI_ART[id];
    root.style.setProperty(cssVar, `url("${assets.url(id)}")`);
    root.style.setProperty(`${cssVar}-slice`, String(slice));
    root.classList.add(`has${cssVar}`);
  }
  // 0.7.20: интерфейсный набор Q37 — кнопки, вкладки, флажки, ползунки, прокрутка, слоты, полоски.
  // Каждое состояние — свой файл ui.kit.<имя>; CSS берёт его из --kit-<имя>. Набор включается целиком.
  const kit = assets.idsWhere((e) => e.id.startsWith('ui.kit.'));
  await assets.load(kit);
  if (kit.length && kit.every((id) => assets.isFinal(id))) {
    for (const id of kit) root.style.setProperty(`--kit-${id.slice(7)}`, `url("${assets.url(id)}")`);
    root.classList.add('has-kit');
  }
}
