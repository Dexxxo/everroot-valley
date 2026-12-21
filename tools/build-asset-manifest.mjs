#!/usr/bin/env node
/**
 * Генерирует docs/ASSET_MANIFEST.md из public/data/assets.json (+ таблицы раскладок тайлсетов,
 * мебели и анимаций). Источник истины — JSON; markdown всегда пересобирается этим скриптом.
 *
 *   npm run manifest
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const manifest = read('public/data/assets.json');
const furniture = read('public/data/furniture.json');
const audio = read('public/data/audio.json');

const CATEGORIES = [
  ['menu', 'Главное меню'],
  ['ui', 'Интерфейс'],
  ['heroes', 'Главные герои'],
  ['npc', 'NPC'],
  ['portraits', 'Портреты'],
  ['emotions', 'Эмоции'],
  ['cutscenes', 'Кат-сцены'],
  ['tiles', 'Тайлы, полы и стены'],
  ['buildings', 'Здания и мебель'],
  ['vegetation', 'Растительность и природные объекты'],
  ['tools', 'Инструменты'],
  ['items', 'Предметы и декор'],
  ['lighting', 'Освещение и магические эффекты'],
  ['weather', 'Погода и частицы окружения'],
];

const anchorText = (e) => {
  const [ax, ay] = e.anchor;
  const px = `(${Math.round(ax * e.frameWidth)}, ${Math.round(ay * e.frameHeight)})`;
  if (ax === 0 && ay === 0) return `левый верх ${px}`;
  if (ax === 0.5 && ay === 1) return `низ по центру ${px}`;
  if (ax === 0.5 && ay === 0.5) return `центр ${px}`;
  if (e.layout === 'humanoid_32x48') return `ноги ${px}`;
  return px;
};

const orientationsOf = (id) => {
  const m = /^furniture\.([a-z_]+)\.(down|up|left|right)$/.exec(id);
  return m ? m[2] : '—';
};

const exists = (e) => existsSync(resolve(root, 'public', e.path));
const total = manifest.assets.length;
const ready = manifest.assets.filter(exists).length;
const byPriority = (p) => manifest.assets.filter((a) => a.priority === p && !exists(a)).length;

let md = `# ASSET_MANIFEST — графические материалы Everroot Valley

> Файл сгенерирован скриптом \`npm run manifest\` из \`public/data/assets.json\`. Не правьте вручную — правьте JSON.

**Готово файлов: ${ready} из ${total}.** Отсутствуют: P0 — ${byPriority('P0')}, P1 — ${byPriority('P1')}, P2 — ${byPriority('P2')}, P3 — ${byPriority('P3')}.
Пока файла нет, игра показывает техническую заглушку (штриховка, пурпурная метка, подпись «ЗАГЛУШКА»).
Чтобы заменить заглушку, положите PNG по пути из колонки «Путь» — код и данные менять не нужно.

## Общие требования

- Формат PNG (8 бит на канал, sRGB). Прозрачность — альфа-канал, без «ореолов» по краям.
- Пиксель-арт (фильтр **nearest**): без сглаживания, без полупрозрачных пикселей по контуру, целые пиксели. Базовый тайл — **16×16**.
- Рисованные портреты и иллюстрации (фильтр **linear**): размеры как в таблице, можно рисовать крупнее с сохранением пропорций.
- **Персонажи (стандарт этапа 02):** кадр **32×48**, видимое тело ≈ **16×32**, точка привязки — **ноги, пиксель (16, 44)** каждого кадра. Одинаково для героев и NPC. Кадр может быть больше только у особых анимаций — с тем же масштабом и точкой у ног.
- Ленты кадров идут слева направо, затем сверху вниз. Размер кадра — в колонке «Кадр».
- Мебель: **отдельный рисунок на каждую ориентацию** (не поворот пикселей). Точка привязки — низ по центру занимаемой площади.
- Приоритет: P0 — нужен для текущей сборки, P1 — желательно в ближайшее время, P2 — следующий этап, P3 — позже.
- Эталоны стиля: \`docs/art/reference_concept.png\` и \`docs/art/reference_gameplay.png\`. Подробно — в ART_BIBLE.md.

`;

for (const [cat, title] of CATEGORIES) {
  const list = manifest.assets.filter((a) => a.category === cat);
  if (!list.length) continue;
  md += `## ${title}\n\n`;
  md += '| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |\n';
  md += '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n';
  for (const e of list) {
    const file = e.path.split('/').pop();
    md += `| \`${e.id}\` | ${file} | \`public/${e.path}\` | ${e.width}×${e.height} | ${e.format.toUpperCase()} (${e.filter}) | ${e.transparent ? 'да' : 'нет'} | ${e.frames} | ${e.frameWidth}×${e.frameHeight} | ${anchorText(e)} | ${orientationsOf(e.id)} | ${e.purpose.replace(/\|/g, '/')} | ${e.priority} | ${e.stage} | ${exists(e) ? 'готово' : 'заглушка'} |\n`;
  }
  md += '\n';
}

// Раскладка анимаций персонажа
for (const l of manifest.layouts) {
  md += `## Раскладка анимаций \`${l.id}\`\n\n${l.description}\n\nЛист ${l.columns * l.frameWidth}×${l.rows * l.frameHeight} px: ${l.columns} столбцов × ${l.rows} строк, кадр ${l.frameWidth}×${l.frameHeight}, точка у ног (${l.pivot.join(', ')}).\n\n`;
  md += '| Клип | Строки (вниз / влево / вправо / вверх) | Столбцы | Скорость | Повтор | События (кадр → событие) |\n|---|---|---|---|---|---|\n';
  for (const [name, c] of Object.entries(l.animations)) {
    const rows = c.rows.all !== undefined ? `${c.rows.all} (одна строка)` : ['down', 'left', 'right', 'up'].map((d) => c.rows[d] ?? '—').join(' / ');
    const speed = c.distancePerCycle ? `цикл на ${c.distancePerCycle} px пути` : `${c.fps} кадр/с`;
    const ev = (c.events ?? []).map((e) => `${e.frame} → \`${e.name}\``).join(', ') || '—';
    md += `| \`${name}\` | ${rows} | ${c.frames.join(', ')} | ${speed} | ${c.loop ? 'да' : 'нет'} | ${ev} |\n`;
  }
  if (l.planned?.length) md += `\nЗапланированы (строки добавятся вместе с механиками): ${l.planned.map((p) => `\`${p}\``).join(', ')}.\n`;
  md += '\n';
}

// Тайлсеты
for (const [file, title] of [
  ['public/data/tilesets/farm_tileset.tsj', 'Раскладка тайлсета фермы `tiles.farm`'],
  ['public/data/tilesets/interior_tileset.tsj', 'Раскладка тайлсета интерьера `tiles.interior`'],
]) {
  const ts = read(file);
  md += `## ${title}\n\nСетка ${ts.columns} столбцов, тайл ${ts.tilewidth}×${ts.tileheight}. Номер = позиция в сетке (слева направо, сверху вниз). Свободные номера — резерв для автотайлов воды/дорожек и сезонных вариантов.\n\n| № | Столбец, строка | Назначение | Непроходим | Поверхность |\n|---|---|---|---|---|\n`;
  for (const t of ts.tiles) {
    const prop = (n) => t.properties.find((p) => p.name === n)?.value;
    md += `| ${t.id} | ${t.id % ts.columns}, ${Math.floor(t.id / ts.columns)} | ${prop('name')} | ${prop('collides') ? 'да' : 'нет'} | ${prop('surface') ?? '—'} |\n`;
  }
  md += '\n';
}

// Мебель
md += '## Мебель: ориентации, площадь, точки взаимодействия\n\n| Мебель | Ориентация | Спрайт | Площадь (тайлы) | Коллайдер (px от левого верха площади) | Точки взаимодействия | Поверхности |\n|---|---|---|---|---|---|---|\n';
for (const f of furniture.furniture) {
  for (const [dir, o] of Object.entries(f.orientations)) {
    const col = o.collider ? `${o.collider.x},${o.collider.y} ${o.collider.w}×${o.collider.h}` : '—';
    const slots = (o.slots ?? []).map((s) => `${s.action} (${s.animation}, взгляд ${s.facing})`).join('; ') || '—';
    const surf = (o.surfaces ?? []).map((s) => s.id).join(', ') || '—';
    md += `| ${f.name} | ${dir} | \`${o.sprite}\` | ${o.footprint.w}×${o.footprint.h} | ${col} | ${slots} | ${surf} |\n`;
  }
}

md += '\n## Звук (необязательно, свободные лицензии)\n\nЗвуки не входят в зону ответственности художника; файлы можно подобрать из бесплатных библиотек (CC0) и положить по путям ниже. Без файлов игра работает молча.\n\n| ID | Путь | Тип | Назначение |\n|---|---|---|---|\n';
for (const t of audio.tracks) md += `| \`${t.id}\` | \`public/${t.path}\` | ${t.kind} | ${t.purpose} |\n`;

writeFileSync(resolve(root, 'docs/ASSET_MANIFEST.md'), md);
console.log(`docs/ASSET_MANIFEST.md: ${total} ассетов, готово ${ready}`);
