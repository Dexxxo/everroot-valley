# Эталоны и схемы для ChatGPT

Схемы собираются скриптом `python3 tools/art/make_references.py` из данных игры и уже принятой графики. Они не устаревают вместе с раскладками.

## Эталоны стиля (утверждены)

| Что | Файл |
|---|---|
| Доска эталонов одним листом | [style_board.png](style_board.png) |
| Игровой экран | [../reference_gameplay.png](../reference_gameplay.png) |
| Концепт: мир, диалоги, портреты, панели, сцены | [../reference_concept.png](../reference_concept.png) |
| Портрет | `public/assets/portraits/npc/village_head/village_head_default_neutral.png`, [../olden_emotions_preview.jpg](../olden_emotions_preview.jpg) |
| Спрайт жителя | `public/assets/characters/npc/thomas/thomas_base.png`, [../thomas_animation_preview.gif](../thomas_animation_preview.gif) |
| Здания и масштаб | [../everwood_core_buildings_scale_preview.png](../everwood_core_buildings_scale_preview.png), [../everwood_townhall_seasonal_preview.png](../everwood_townhall_seasonal_preview.png) |
| Интерьер и мебель | [../everwood_interior_preview.png](../everwood_interior_preview.png), [game_farmhouse_evening.png](game_farmhouse_evening.png) — дом героя в игре |
| Природа по сезонам | [../seasonal_vegetation_preview.png](../seasonal_vegetation_preview.png), [../seasonal_terrain_preview.png](../seasonal_terrain_preview.png) |
| Интерфейс и иконки | [../minimal_icons_preview.png](../minimal_icons_preview.png), [../MINIMAL_ICONS.md](../MINIMAL_ICONS.md) |
| Палитра | [palette.png](palette.png) (ART_BIBLE §2) |

## Схемы кадров и слоёв

| Что | Файл |
|---|---|
| Основной лист персонажа `humanoid_32x48` (8×34, ноги 16,44; строки подписаны) | [layout_humanoid_32x48.png](layout_humanoid_32x48.png) |
| Рабочий лист `humanoid_work_32x48` (8×4) | [layout_work_32x48.png](layout_work_32x48.png) |
| Животные `quadruped_32x24` (8×17, лапы 16,22) | [layout_quadruped_32x24.png](layout_quadruped_32x24.png) |
| Порядок слоёв жителя | [layer_stack_example.png](layer_stack_example.png) |
| Пример проверки: герой с мотыгой, все кадры удара | [qa/hero_male_tools_sheet.png](qa/hero_male_tools_sheet.png) и GIF в [qa/](qa/) |

## Утверждённые образы, которых ещё нет в репозитории

Автор передаёт, Claude кладёт сюда, в `approved/`:
- `approved/sandra.png` — Сандра в прежнем утверждённом образе (нужен для B01);
- `approved/<житель>.png` — ранние модели Тианы, Дамиана, Лекса, Виолы, Ренара (B03): силуэт, костюм, палитра.
