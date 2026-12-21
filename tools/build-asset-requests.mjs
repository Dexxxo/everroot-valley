#!/usr/bin/env node
/**
 * Генерирует docs/ASSET_REQUESTS.md — технические задания на ОТСУТСТВУЮЩИЕ ассеты
 * (протокол, раздел 3). Источник истины — данные игры:
 *   public/data/assets.json, furniture.json, entities.json, layouts (раскладки анимаций).
 * Готовый файл (PNG лежит по пути) из заданий исчезает автоматически.
 *
 *   npm run manifest   (пересобирает ASSET_MANIFEST.md и ASSET_REQUESTS.md)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const manifest = read('public/data/assets.json');
const furniture = read('public/data/furniture.json');
const entities = read('public/data/entities.json').entities;
const layouts = Object.fromEntries(manifest.layouts.map((l) => [l.id, l]));

const exists = (e) => existsSync(resolve(root, 'public', e.path));
const missing = manifest.assets.filter((a) => !exists(a));
const PRIORITY_ORDER = ['P0', 'P1', 'P2', 'P3'];
missing.sort((a, b) => PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority) || a.id.localeCompare(b.id));

// --- Связи ассета с игровыми данными -------------------------------------------------------
const furnitureBySprite = new Map();
for (const f of [...furniture.furniture, ...(furniture.decor ?? [])]) {
  for (const [dir, o] of Object.entries(f.orientations ?? {})) furnitureBySprite.set(o.sprite, { f, dir, o });
  if (f.sprite) furnitureBySprite.set(f.sprite, { f, dir: null, o: f });
}
const entityBySprite = new Map(entities.filter((e) => e.sprite).map((e) => [e.sprite, e]));

const SEASONAL = /по сезонам|сезон/i;
const isPixel = (e) => e.filter === 'nearest';

const name = (e) => {
  const fu = furnitureBySprite.get(e.id);
  if (fu) return fu.dir ? `${fu.f.name} (${fu.dir})` : fu.f.name;
  const en = entityBySprite.get(e.id);
  if (en) return en.name;
  return e.purpose.split(/[.:;]/)[0].trim();
};

const directions = (e) => {
  if (e.layout) return 'вниз, влево, вправо, вверх (строки листа, см. ANIMATION_SPEC.md)';
  const fu = furnitureBySprite.get(e.id);
  if (fu?.dir) return `${fu.dir} — отдельный рисунок, не поворот пикселей`;
  return 'одна (вид 3/4 сверху, как на эталоне)';
};

const anchor = (e) => {
  if (e.layout) {
    const l = layouts[e.layout];
    return `ноги, пиксель (${l.pivot.join(', ')}) каждого кадра`;
  }
  const [ax, ay] = e.anchor;
  const px = `(${Math.round(ax * e.frameWidth)}, ${Math.round(ay * e.frameHeight)})`;
  if (ax === 0 && ay === 0) return `левый верх ${px}`;
  if (ax === 0.5 && ay === 1) return `низ по центру ${px}`;
  if (ax === 0.5 && ay === 0.5) return `центр ${px}`;
  return px;
};

const scale = (e) => {
  if (e.category === 'menu' || e.id.startsWith('light.vignette') || e.id.startsWith('light.sun_rays'))
    return 'экран 640×360 логических px, целочисленное увеличение';
  if (isPixel(e)) return '1 px рисунка = 1 игровой px; тайл 16×16; целочисленное увеличение, фильтр nearest';
  return 'рисованная графика, фильтр linear; можно рисовать крупнее с сохранением пропорций';
};

const cells = (e) => {
  const fu = furnitureBySprite.get(e.id);
  if (fu?.o?.footprint) return `${fu.o.footprint.w}×${fu.o.footprint.h} тайла`;
  if (e.id === 'building.house_old') return '5×6 тайлов (80×96)';
  const en = entityBySprite.get(e.id);
  if (en?.collider) return `≈${Math.ceil(en.collider.w / 16)}×${Math.ceil(en.collider.h / 16)} тайла основания`;
  if (e.category === 'tiles') return 'сетка 16×16';
  return '—';
};

const collision = (e) => {
  const fu = furnitureBySprite.get(e.id);
  if (fu?.o?.collider) {
    const c = fu.o.collider;
    return `прямоугольник x ${c.x}, y ${c.y}, ${c.w}×${c.h} px от левого верха площади (задаётся данными, рисунок не обязан совпадать по пикселям)`;
  }
  const en = entityBySprite.get(e.id);
  if (en?.collider) {
    const c = en.collider;
    return `основание x ${c.x}, y ${c.y}, ${c.w}×${c.h} px от точки привязки; верх рисунка проходим (персонаж заходит «за» объект)`;
  }
  if (e.layout) return 'у персонажа — овал у ног 10×6 px (данные), рисунок не влияет';
  if (e.category === 'tiles') return 'по свойству тайла `collides` (таблица раскладки в ASSET_MANIFEST)';
  return 'нет';
};

const layer = (e) => {
  if (e.category === 'menu') return 'главное меню, слои параллакса по глубине';
  if (e.category === 'ui' || e.id.includes('.portrait.hud')) return 'интерфейс (DOM/HUD), поверх мира';
  if (e.category === 'portraits' || e.category === 'emotions') return e.id.startsWith('ui.emote') ? 'над персонажем в мире' : 'окно диалога (визуальная новелла)';
  if (e.category === 'cutscenes') return 'кат-сцена, полный экран';
  if (e.category === 'tiles') return e.id.startsWith('wall.') ? 'стены комнаты (RoomRenderer)' : 'земля/пол, ниже всех объектов';
  if (e.layout) return e.id.includes('.overlay') || e.id.includes('.layer.') ? 'слой поверх базы персонажа, та же раскладка' : 'персонажи, сортировка по Y (по точке у ног)';
  if (e.category === 'lighting') return e.id.startsWith('fx.shadow') ? 'тени, сразу над землёй' : 'свет, аддитивное смешивание поверх мира';
  if (e.category === 'weather') return 'эффекты/частицы поверх мира';
  if (e.id.startsWith('fx.')) return 'эффекты, сортировка по Y';
  if (e.id.startsWith('decor.')) return 'на поверхности мебели, над ней';
  if (e.category === 'tools' || e.category === 'items') return 'иконка в интерфейсе (инвентарь, панель)';
  return 'объекты мира, сортировка по Y (по точке привязки)';
};

const interaction = (e) => {
  const fu = furnitureBySprite.get(e.id);
  if (fu?.o) {
    const parts = [];
    for (const s of fu.o.slots ?? []) {
      const pos = s.position ? `персонаж в (${s.position.join(', ')}), ` : '';
      const from = s.approaches?.length ? `, точки подхода: ${s.approaches.map((a) => `(${a.join(', ')})`).join(' ')}` : '';
      parts.push(`«${s.action}»: ${pos}взгляд ${s.facing}, анимация \`${s.animation}\`${from}`);
    }
    for (const s of fu.o.surfaces ?? []) parts.push(`поверхность «${s.id}» для декора`);
    if (fu.f.function?.type && !parts.length) parts.push(`функция «${fu.f.function.type}»`);
    return parts.join('; ') || '—';
  }
  const en = entityBySprite.get(e.id);
  if (en?.interaction) {
    const i = en.interaction;
    return `«${i.prompt}», радиус ${i.range} px${i.offset ? `, смещение (${i.offset.join(', ')})` : ''}`;
  }
  return '—';
};

const seasons = (e) => (SEASONAL.test(e.purpose) && e.frames === 4 ? '4 кадра: весна, лето, осень, зима (кадр выбирается по календарю)' : 'нет');

const frameLayout = (e) => {
  if (e.layout) {
    const l = layouts[e.layout];
    return `сетка ${l.columns} столбцов × ${l.rows} строк; строки и кадры — ANIMATION_SPEC.md`;
  }
  if (e.frames <= 1) return 'один кадр';
  const cols = Math.round(e.width / e.frameWidth);
  const rows = Math.round(e.height / e.frameHeight);
  if (rows > 1 && cols > 1) return `сетка ${cols}×${rows}, слева направо, сверху вниз`;
  return rows > 1 ? 'по вертикали, сверху вниз' : 'в ряд слева направо';
};

const card = (e) => {
  const file = e.path.split('/').pop();
  const lines = [
    `### \`${e.id}\` — ${name(e)}`,
    '',
    e.purpose,
    '',
    '| Поле | Значение |',
    '|---|---|',
    `| ID | \`${e.id}\` |`,
    `| Название | ${name(e)} |`,
    `| Путь к файлу | \`public/${e.path}\` (${file}) |`,
    `| Размер изображения | ${e.width}×${e.height} px |`,
    `| Размер кадра | ${e.frameWidth}×${e.frameHeight} px |`,
    `| Количество кадров | ${e.frames} |`,
    `| Расположение кадров | ${frameLayout(e)} |`,
    `| Направления | ${directions(e)} |`,
    `| Точка привязки | ${anchor(e)} |`,
    `| Масштаб | ${scale(e)} |`,
    `| Прозрачность | ${e.transparent ? 'да, альфа-канал без ореолов' : 'нет, сплошной фон'} |`,
    `| Занимаемые клетки | ${cells(e)} |`,
    `| Коллизии | ${collision(e)} |`,
    `| Слой отображения | ${layer(e)} |`,
    `| Точки взаимодействия | ${interaction(e)} |`,
    `| Сезонные варианты | ${seasons(e)} |`,
    `| Приоритет | ${e.priority} (этап ${e.stage}) |`,
  ];
  if (e.layout) lines.push(`| Анимации | раскладка \`${e.layout}\`; последовательности кадров, длительности, позы и события — ANIMATION_SPEC.md |`);
  return lines.join('\n') + '\n\n';
};

const count = (p) => missing.filter((a) => a.priority === p).length;
let md = `# ASSET_REQUESTS — технические задания на отсутствующие ассеты

> Сгенерировано \`npm run manifest\` из данных игры. Не правьте вручную.
> Готовые файлы (PNG лежит по пути) из списка исчезают сами.

Всего отсутствует: **${missing.length}** из ${manifest.assets.length}. P0 — ${count('P0')}, P1 — ${count('P1')}, P2 — ${count('P2')}, P3 — ${count('P3')}.

Все ассеты рисуются в ChatGPT по визуальному эталону (\`docs/art/reference_gameplay.png\`, \`docs/art/reference_concept.png\`), см. PROTOCOL.md и ART_BIBLE.md.
Если генератор не попадает точно в сетку, присылайте картинку крупнее на однотонном фоне: нарезка, уменьшение без размытия и выравнивание по точке привязки — на стороне Claude.

Пока файла нет, игра показывает техническую заглушку правильного размера и с правильной точкой привязки (штриховка, пурпурная метка, «ЗАГЛУШКА»). Это не готовая графика.

## Порядок подготовки

Короткий список того, что сильнее всего меняет картинку, — ART_FIRST_BATCH.md.

`;

for (const p of PRIORITY_ORDER) {
  const list = missing.filter((a) => a.priority === p);
  if (!list.length) continue;
  md += `## Приоритет ${p}\n\n`;
  for (const e of list) md += card(e);
}

writeFileSync(resolve(root, 'docs/ASSET_REQUESTS.md'), md);
console.log(`docs/ASSET_REQUESTS.md: ${missing.length} заданий`);
