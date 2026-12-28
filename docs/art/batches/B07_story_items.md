# B07 · Сюжетные предметы и иконки (P1)

**Зачем.** Сюжет держится на вещах: фотография, часы Матиаса, письма, тетради Эльмы, ключ от чердака. Им нужны иконки в сумке и в журнале, двум — крупный вид для сцен.

Источники:
- `docs/MAIN_STORY.md` §1;
- `docs/game_text/hero/FIRST_DAYS.md` §7;
- `docs/game_text/story/LINE_A.md` §12;
- `docs/JEALOUSY_ERRANDS.md`.

## Иконки — один атлас

- **Файл:** `public/assets/items/story/atlas_story.png`, 192×16. 12 иконок по 16×16 слева направо в порядке таблицы.
- **Стиль** — `docs/art/MINIMAL_ICONS.md`: плоский силуэт, контур 1 px `#2a2233`, 1–3 цвета, предмет занимает 12–14 px. Эталон — `docs/art/minimal_icons_preview.png`.
- Claude режет атлас на файлы `item/story/<id>.png`.

| # | ID | Предмет |
|---|---|---|
| 1 | `item.story.photo_porch` | фотография с загнутым углом |
| 2 | `item.story.watch_matias` | серебряные карманные часы на цепочке |
| 3 | `item.story.letter_olden` | письмо из ратуши, сухая печать |
| 4 | `item.story.note_sandra` | записка, сложенная вчетверо |
| 5 | `item.story.key_attic` | ключ с биркой «Чердак» |
| 6 | `item.story.seeds_white_pea` | пакетик «Горох белый, поздний» |
| 7 | `item.story.letter_mom` | лист в клетку |
| 8 | `item.story.notebook_elma` | огородная тетрадь в клеёнке |
| 9 | `item.story.diary_elma` | дневник в тканевой обложке |
| 10 | `item.story.will_olden` | конверт «Вскрыть после меня» |
| 11 | `item.story.envelope_pelya` | конверт с вензелем и фиалкой |
| 12 | `item.story.coins_pouch` | мешочек монет |

## Крупные виды для сцен

| ID | Файл | Размер | Что |
|---|---|---|---|
| `cutscene.item.photo_porch.closeup` | `public/assets/cutscenes/items/photo_porch_closeup.png` | 1024×768 | крыльцо, синяя дверь, кадка с цветами; на краю обрезанная женская рука в рукаве с вышивкой **колосками** (не рябина). P1 |
| `cutscene.item.watch_matias.closeup` | `…/watch_matias_closeup.png` | 1024×1024 | открытая задняя крышка, гравировка мелким курсивом. P2, только по линии A — 🔒 текст гравировки не показывать раньше сюжета |

## Проверка

1. Иконки в сумке и журнале на ПК и телефоне различаются при 16 px.
2. Крупные виды — в сценах пролога и линии A.
