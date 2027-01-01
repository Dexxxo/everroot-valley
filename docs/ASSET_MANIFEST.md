# ASSET_MANIFEST — графические материалы Everroot Valley

> Файл сгенерирован скриптом `npm run manifest` из `public/data/assets.json`. Не правьте вручную — правьте JSON.

**Готово файлов: 481 из 483.** Отсутствуют: P0 — 0, P1 — 0, P2 — 2, P3 — 0.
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
- Эталоны стиля: `docs/art/reference_concept.png` и `docs/art/reference_gameplay.png`. Подробно — в ART_BIBLE.md.

## Главное меню

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `menu.layer.sky` | menu_sky.png | `public/assets/menu/menu_sky.png` | 640×360 | PNG (nearest) | нет | 1 | 640×360 | левый верх (0, 0) | — | Небо главного меню: золотистый закат, задний план параллакса (глубина 0). | P0 | 1 | готово |
| `menu.layer.clouds` | menu_clouds.png | `public/assets/menu/menu_clouds.png` | 1280×360 | PNG (nearest) | да | 1 | 1280×360 | левый верх (0, 0) | — | Облака; бесшовные по горизонтали (ширина ×2) для медленного дрейфа. | P0 | 1 | готово |
| `menu.layer.mountains` | menu_mountains.png | `public/assets/menu/menu_mountains.png` | 640×360 | PNG (nearest) | да | 1 | 640×360 | левый верх (0, 0) | — | Дальние горы и холмы в дымке. | P0 | 1 | готово |
| `menu.layer.forest_far` | menu_forest_far.png | `public/assets/menu/menu_forest_far.png` | 640×360 | PNG (nearest) | да | 1 | 640×360 | левый верх (0, 0) | — | Дальний лес и цветущие кроны на склонах. | P0 | 1 | готово |
| `menu.layer.valley` | menu_valley.png | `public/assets/menu/menu_valley.png` | 640×360 | PNG (nearest) | да | 1 | 640×360 | левый верх (0, 0) | — | Долина: деревянные дома поселения, поля, каменные дорожки. | P0 | 1 | готово |
| `menu.layer.water` | menu_water.png | `public/assets/menu/menu_water.png` | 640×360 | PNG (nearest) | да | 1 | 640×360 | левый верх (0, 0) | — | Река/пруд с бликами (отдельный слой для анимации воды). | P0 | 1 | готово |
| `menu.layer.foliage_front` | menu_foliage_front.png | `public/assets/menu/menu_foliage_front.png` | 640×360 | PNG (nearest) | да | 1 | 640×360 | левый верх (0, 0) | — | Передний план: ветви цветущего дерева и трава по краям кадра (покачивание). | P0 | 1 | готово |
| `menu.particle.petal` | particle_petal.png | `public/assets/menu/particle_petal.png` | 32×8 | PNG (nearest) | да | 4 | 8×8 | центр (4, 4) | — | Лепесток для частиц: 4 кадра вращения 8×8. | P1 | 1 | готово |
| `menu.particle.leaf` | particle_leaf.png | `public/assets/menu/particle_leaf.png` | 32×8 | PNG (nearest) | да | 4 | 8×8 | центр (4, 4) | — | Листок для частиц: 4 кадра 8×8. | P2 | 1 | готово |
| `menu.logo` | logo_everroot_valley.png | `public/assets/menu/logo_everroot_valley.png` | 1200×360 | PNG (linear) | да | 1 | 1200×360 | центр (600, 180) | — | Логотип «Everroot Valley» (рисованный, с растительным орнаментом). Пока отсутствует, используется текстовый заголовок. | P1 | 1 | готово |

## Интерфейс

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `ui.panel.parchment` | panel_parchment.png | `public/assets/ui/panel_parchment.png` | 96×96 | PNG (linear) | да | 1 | 96×96 | левый верх (0, 0) | — | Пергаментная панель, 9-slice (поля 32 px). Фон всех окон. | P0 | 1 | готово |
| `ui.frame.wood_bronze` | frame_wood_bronze.png | `public/assets/ui/frame_wood_bronze.png` | 96×96 | PNG (linear) | да | 1 | 96×96 | левый верх (0, 0) | — | Деревянная рамка с бронзовыми уголками, 9-slice (поля 32 px). Обрамление панелей. | P0 | 1 | готово |
| `ui.button.wood` | button_wood.png | `public/assets/ui/button_wood.png` | 192×144 | PNG (linear) | да | 3 | 192×48 | левый верх (0, 0) | — | Кнопка меню: 3 кадра по вертикали (обычная, наведение, нажатие) 192×48, 3-slice по горизонтали (поля 24 px). | P0 | 1 | готово |
| `ui.dialogue.box` | dialogue_box.png | `public/assets/ui/dialogue_box.png` | 1200×260 | PNG (linear) | да | 1 | 1200×260 | левый верх (0, 0) | — | Окно диалога: пергамент в деревянной рамке с бронзой и лозой, 9-slice (поля 48 px). | P0 | 1 | готово |
| `ui.dialogue.nameplate` | dialogue_nameplate.png | `public/assets/ui/dialogue_nameplate.png` | 320×64 | PNG (linear) | да | 1 | 320×64 | левый верх (0, 0) | — | Табличка с именем говорящего, 3-slice (поля 32 px). | P0 | 1 | готово |
| `ui.dialogue.advance` | dialogue_advance.png | `public/assets/ui/dialogue_advance.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | центр (8, 8) | — | Индикатор «далее»: 4 кадра 16×16 (покачивание). | P1 | 1 | готово |
| `ui.choice.button` | choice_button.png | `public/assets/ui/choice_button.png` | 640×144 | PNG (linear) | да | 3 | 640×48 | левый верх (0, 0) | — | Вариант ответа: 3 кадра 640×48 (обычный, наведение, нажатие). | P1 | 1 | готово |
| `ui.hud.clock_panel` | hud_clock_panel.png | `public/assets/ui/hud_clock_panel.png` | 240×120 | PNG (linear) | да | 1 | 240×120 | (240, 0) | — | Панель даты и времени в правом верхнем углу (дерево, бронза, циферблат). | P0 | 1 | готово |
| `ui.hud.slot` | hud_slot.png | `public/assets/ui/hud_slot.png` | 48×96 | PNG (linear) | да | 2 | 48×48 | левый верх (0, 0) | — | Ячейка панели быстрого доступа: 2 кадра 48×48 (обычная, выбранная). | P0 | 1 | готово |
| `ui.icon.season` | icon_season.png | `public/assets/ui/icon_season.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | центр (8, 8) | — | Иконки сезонов: 4 кадра 16×16 (весна, лето, осень, зима). | P0 | 1 | готово |
| `ui.icon.weather` | icon_weather.png | `public/assets/ui/icon_weather.png` | 112×16 | PNG (nearest) | да | 7 | 16×16 | центр (8, 8) | — | Иконки погоды: 7 кадров 16×16 (ясно, облачно, дождь, гроза, ветер, снег, цветение). | P1 | 1 | готово |
| `ui.icon.coin` | icon_coin.png | `public/assets/ui/icon_coin.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка монет. | P1 | 1 | готово |
| `ui.icon.interact` | icon_interact.png | `public/assets/ui/icon_interact.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | низ по центру (8, 16) | — | Подсказка взаимодействия над объектом: 4 кадра 16×16. | P1 | 1 | готово |
| `ui.ornament.divider` | ornament_divider.png | `public/assets/ui/ornament_divider.png` | 512×48 | PNG (linear) | да | 1 | 512×48 | центр (256, 24) | — | Растительный орнамент-разделитель для меню и заголовков. | P1 | 1 | готово |
| `ui.ornament.corner` | ornament_corner.png | `public/assets/ui/ornament_corner.png` | 128×128 | PNG (linear) | да | 1 | 128×128 | левый верх (0, 0) | — | Угловой орнамент (лоза с листьями и цветами) для крупных панелей; отражается для других углов. | P2 | 1 | готово |
| `ui.touch.joystick_base` | touch_joystick_base.png | `public/assets/ui/touch_joystick_base.png` | 160×160 | PNG (linear) | да | 1 | 160×160 | центр (80, 80) | — | Основание экранного джойстика. | P2 | 1 | готово |
| `ui.touch.joystick_knob` | touch_joystick_knob.png | `public/assets/ui/touch_joystick_knob.png` | 72×72 | PNG (linear) | да | 1 | 72×72 | центр (36, 36) | — | Ручка экранного джойстика. | P2 | 1 | готово |
| `ui.touch.button` | touch_button.png | `public/assets/ui/touch_button.png` | 192×96 | PNG (linear) | да | 2 | 96×96 | центр (48, 48) | — | Экранная кнопка действия: 2 кадра 96×96 (обычная, нажатая). | P2 | 1 | готово |
| `ui.loading.background` | loading_background.png | `public/assets/ui/loading_background.png` | 1920×1080 | PNG (linear) | нет | 1 | 1920×1080 | левый верх (0, 0) | — | Фон экрана загрузки. | P3 | 1 | готово |
| `ui.hud.portrait_frame` | hud_portrait_frame.png | `public/assets/ui/hud_portrait_frame.png` | 112×112 | PNG (linear) | да | 1 | 112×112 | левый верх (0, 0) | — | Круглая бронзовая рамка портрета героя (слева внизу на ПК, слева вверху на телефоне). | P0 | 2 | готово |
| `ui.hud.stat_bar` | hud_stat_bar.png | `public/assets/ui/hud_stat_bar.png` | 220×28 | PNG (linear) | да | 1 | 220×28 | левый верх (0, 0) | — | Рамка шкалы характеристики (дерево, бронза), 3-slice по горизонтали. | P0 | 2 | готово |
| `ui.icon.stat` | icon_stat.png | `public/assets/ui/icon_stat.png` | 48×16 | PNG (nearest) | да | 3 | 16×16 | левый верх (0, 0) | — | Иконки характеристик 16×16: сердце (здоровье), молния (энергия), кристалл (мана). | P0 | 2 | готово |
| `ui.hud.menu_buttons` | hud_menu_buttons.png | `public/assets/ui/hud_menu_buttons.png` | 240×48 | PNG (linear) | да | 5 | 48×48 | левый верх (0, 0) | — | Кнопки правой колонки 48×48: сумка, дневник, карта, строительство, настройки. | P0 | 2 | готово |
| `ui.hud.minimap_frame` | hud_minimap_frame.png | `public/assets/ui/hud_minimap_frame.png` | 192×192 | PNG (linear) | да | 1 | 192×192 | левый верх (0, 0) | — | Резная рамка миникарты (справа внизу). | P1 | 2 | готово |
| `ui.hud.logo_small` | hud_logo_small.png | `public/assets/ui/hud_logo_small.png` | 240×80 | PNG (linear) | да | 1 | 240×80 | левый верх (0, 0) | — | Малый логотип на игровом экране (слева вверху). | P1 | 2 | готово |
| `ui.quest.check` | quest_check.png | `public/assets/ui/quest_check.png` | 32×16 | PNG (nearest) | да | 2 | 16×16 | левый верх (0, 0) | — | Отметка задания: пусто / выполнено (16×16). | P1 | 2 | готово |
| `ui.icon.effects` | icon_effects.png | `public/assets/ui/icon_effects.png` | 144×16 | PNG (nearest) | да | 9 | 16×16 | левый верх (0, 0) | — | Иконки временных эффектов 16×16: скорость, удача, инструменты, экономия энергии, защита, здоровье, мана, магическая сила, качество. | P1 | 2 | готово |
| `ui.icon.markers` | icon_markers.png | `public/assets/ui/icon_markers.png` | 352×16 | PNG (nearest) | да | 22 | 16×16 | низ по центру (8, 16) | — | Минималистичные значки над жителями и в меню, 16×16: advice, deal, anecdote, note, listen, waits, hurt, quest, new, inspect, gift, guest, path_earth, path_forest, path_craft, path_people, path_trade, magic_grow, magic_remember, magic_keep, magic_hear, bond. | P1 | 7 | готово |
| `ui.build.cell` | build_cell.png | `public/assets/ui/build_cell.png` | 32×16 | PNG (nearest) | да | 2 | 16×16 | левый верх (0, 0) | — | Клетка строительной сетки 16×16: можно (зелёная), нельзя (красная). | P1 | 2 | готово |
| `ui.build.toolbar_icons` | build_toolbar_icons.png | `public/assets/ui/build_toolbar_icons.png` | 192×32 | PNG (linear) | да | 6 | 32×32 | левый верх (0, 0) | — | Иконки режима строительства 32×32: разместить, переместить, повернуть, убрать, пол, обои. | P1 | 2 | готово |
| `ui.quality` | quality_marks.png | `public/assets/ui/quality_marks.png` | 32×8 | PNG (nearest) | да | 4 | 8×8 | центр (4, 4) | — | Метка качества в углу иконки предмета: 4 кадра 8×8 — обычное (пусто/прозрачно), хорошее (серебряная звезда), отличное (золотая), исключительное (фиолетовая сияющая). | P1 | 3 | готово |
| `ui.keys` | keys.png | `public/assets/ui/keys.png` | 256×48 | PNG (nearest) | да | 48 | 16×16 | левый верх (0, 0) | — | Клавиши 16×16 (ChatGPT Q37d): ряд 0 — W A S D E F Q R I J M B C X Z Tab; ряд 1 — 1–0 - = стрелки; ряд 2 — мышь левая, правая, колесо, касание, удержание. | P1 | 13 | готово |
| `ui.keys_wide` | keys_wide.png | `public/assets/ui/keys_wide.png` | 192×16 | PNG (nearest) | да | 6 | 32×16 | левый верх (0, 0) | — | Широкие клавиши 32×16 (ChatGPT Q37d): Esc, Enter, Space, Shift, Ctrl, Backspace. | P1 | 13 | готово |
| `ui.hearts` | ui_hearts.png | `public/assets/ui/ui_hearts.png` | 60×9 | PNG (nearest) | да | 6 | 10×9 | левый верх (0, 0) | — | Сердечки дружбы (ChatGPT Q37c): пустое, половина, полное, розовое (встречаемся), разбитое, замок. 10×9. | P1 | 13 | готово |
| `ui.toast` | ui_toast.png | `public/assets/ui/ui_toast.png` | 64×32 | PNG (nearest) | да | 1 | 64×32 | левый верх (0, 0) | — | Всплывающее сообщение (ChatGPT Q37a): деревянная табличка, 9-slice, поля 12. | P1 | 13 | готово |
| `ui.letter` | ui_letter.png | `public/assets/ui/ui_letter.png` | 96×96 | PNG (nearest) | да | 1 | 96×96 | левый верх (0, 0) | — | Письмо (ChatGPT Q37a): бумага в клетку со сгибом, 9-slice, поля 32. | P1 | 13 | готово |
| `ui.note` | ui_note.png | `public/assets/ui/ui_note.png` | 64×64 | PNG (nearest) | да | 1 | 64×64 | левый верх (0, 0) | — | Записка (ChatGPT Q37a): сложенный листок, 9-slice, поля 20. | P1 | 13 | готово |
| `ui.subpanel` | ui_subpanel.png | `public/assets/ui/ui_subpanel.png` | 48×48 | PNG (nearest) | да | 1 | 48×48 | левый верх (0, 0) | — | Вложенная панель (ChatGPT Q37a): светлый пергамент, 9-slice, поля 16. | P1 | 13 | готово |
| `ui.compass.dial` | ui_compass_dial.png | `public/assets/ui/ui_compass_dial.png` | 128×128 | PNG (nearest) | да | 1 | 128×128 | левый верх (0, 0) | — | Компас Дамиана (ГПТ Q49): корпус и циферблат без стрелки; в HUD на месте аватарки и у края экрана. | P1 | 17 | готово |
| `ui.compass.needle` | ui_compass_needle.png | `public/assets/ui/ui_compass_needle.png` | 128×128 | PNG (nearest) | да | 1 | 128×128 | левый верх (0, 0) | — | Компас Дамиана (ГПТ Q49): стрелка остриём вверх, центр вращения — центр холста. | P1 | 17 | готово |
| `ui.compass.pin` | ui_compass_pin.png | `public/assets/ui/ui_compass_pin.png` | 24×32 | PNG (nearest) | да | 1 | 24×32 | левый верх (0, 0) | — | Компас Дамиана (ГПТ Q49): метка над целью на экране. | P1 | 17 | готово |
| `ui.kit.bar_energy` | bar_energy.png | `public/assets/ui/kit/bar_energy.png` | 64×8 | PNG (nearest) | да | 1 | 64×8 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): bar_energy. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.bar_health` | bar_health.png | `public/assets/ui/kit/bar_health.png` | 64×8 | PNG (nearest) | да | 1 | 64×8 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): bar_health. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.bar_mana` | bar_mana.png | `public/assets/ui/kit/bar_mana.png` | 64×8 | PNG (nearest) | да | 1 | 64×8 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): bar_mana. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.bar_xp` | bar_xp.png | `public/assets/ui/kit/bar_xp.png` | 64×8 | PNG (nearest) | да | 1 | 64×8 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): bar_xp. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.button_disabled` | button_disabled.png | `public/assets/ui/kit/button_disabled.png` | 96×32 | PNG (nearest) | да | 1 | 96×32 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): button_disabled. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.button_hover` | button_hover.png | `public/assets/ui/kit/button_hover.png` | 96×32 | PNG (nearest) | да | 1 | 96×32 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): button_hover. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.button_normal` | button_normal.png | `public/assets/ui/kit/button_normal.png` | 96×32 | PNG (nearest) | да | 1 | 96×32 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): button_normal. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.button_pressed` | button_pressed.png | `public/assets/ui/kit/button_pressed.png` | 96×32 | PNG (nearest) | да | 1 | 96×32 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): button_pressed. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.button_round_disabled` | button_round_disabled.png | `public/assets/ui/kit/button_round_disabled.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): button_round_disabled. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.button_round_hover` | button_round_hover.png | `public/assets/ui/kit/button_round_hover.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): button_round_hover. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.button_round_normal` | button_round_normal.png | `public/assets/ui/kit/button_round_normal.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): button_round_normal. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.button_round_pressed` | button_round_pressed.png | `public/assets/ui/kit/button_round_pressed.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): button_round_pressed. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.checkbox_checked` | checkbox_checked.png | `public/assets/ui/kit/checkbox_checked.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): checkbox_checked. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.checkbox_disabled` | checkbox_disabled.png | `public/assets/ui/kit/checkbox_disabled.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): checkbox_disabled. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.checkbox_empty` | checkbox_empty.png | `public/assets/ui/kit/checkbox_empty.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): checkbox_empty. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.checkbox_hover` | checkbox_hover.png | `public/assets/ui/kit/checkbox_hover.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): checkbox_hover. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.price_tag` | price_tag.png | `public/assets/ui/kit/price_tag.png` | 32×12 | PNG (nearest) | да | 1 | 32×12 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): price_tag. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.scroll_thumb` | scroll_thumb.png | `public/assets/ui/kit/scroll_thumb.png` | 8×16 | PNG (nearest) | да | 1 | 8×16 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): scroll_thumb. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.scroll_track` | scroll_track.png | `public/assets/ui/kit/scroll_track.png` | 8×32 | PNG (nearest) | да | 1 | 8×32 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): scroll_track. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.slider_thumb` | slider_thumb.png | `public/assets/ui/kit/slider_thumb.png` | 12×12 | PNG (nearest) | да | 1 | 12×12 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): slider_thumb. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.slider_thumb_active` | slider_thumb_active.png | `public/assets/ui/kit/slider_thumb_active.png` | 12×12 | PNG (nearest) | да | 1 | 12×12 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): slider_thumb_active. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.slider_track` | slider_track.png | `public/assets/ui/kit/slider_track.png` | 64×8 | PNG (nearest) | да | 1 | 64×8 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): slider_track. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.slot_empty` | slot_empty.png | `public/assets/ui/kit/slot_empty.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): slot_empty. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.slot_hover` | slot_hover.png | `public/assets/ui/kit/slot_hover.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): slot_hover. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.slot_locked` | slot_locked.png | `public/assets/ui/kit/slot_locked.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): slot_locked. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.slot_quest` | slot_quest.png | `public/assets/ui/kit/slot_quest.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): slot_quest. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.slot_selected` | slot_selected.png | `public/assets/ui/kit/slot_selected.png` | 24×24 | PNG (nearest) | да | 1 | 24×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): slot_selected. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.tab_hover` | tab_hover.png | `public/assets/ui/kit/tab_hover.png` | 64×24 | PNG (nearest) | да | 1 | 64×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): tab_hover. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.tab_normal` | tab_normal.png | `public/assets/ui/kit/tab_normal.png` | 64×24 | PNG (nearest) | да | 1 | 64×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): tab_normal. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.tab_selected` | tab_selected.png | `public/assets/ui/kit/tab_selected.png` | 64×24 | PNG (nearest) | да | 1 | 64×24 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): tab_selected. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.thought` | thought.png | `public/assets/ui/kit/thought.png` | 64×48 | PNG (nearest) | да | 1 | 64×48 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): thought. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.tooltip` | tooltip.png | `public/assets/ui/kit/tooltip.png` | 48×48 | PNG (nearest) | да | 1 | 48×48 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): tooltip. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.window` | window.png | `public/assets/ui/kit/window.png` | 96×96 | PNG (nearest) | да | 1 | 96×96 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): window. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |
| `ui.kit.window_header` | window_header.png | `public/assets/ui/kit/window_header.png` | 96×40 | PNG (nearest) | да | 1 | 96×40 | левый верх (0, 0) | — | Интерфейсный набор ГПТ Q37 (r2): window_header. Вырезано из листа tools/art/build_ui_kit.py без изменения пикселей. | P1 | 20 | готово |

## Главные герои

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `hero.male.base` | male_base.png | `public/assets/characters/heroes/male/male_base.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Главный герой, мужской образ: лист анимаций, кадр 32×48, видимое тело ≈16×32, ноги в точке (16, 44). Одежда по умолчанию. Раскладка humanoid_32x48 (строки — см. таблицу раскладки). | P0 | 1 | готово |
| `hero.male.layer.farmwear` | male_layer_farmwear.png | `public/assets/characters/heroes/male/male_layer_farmwear.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Пример сменного слоя одежды (мужской образ): рабочий комбинезон поверх базы, та же раскладка. Проверка системы смены одежды. | P2 | 2 | заглушка |
| `hero.female.base` | female_base.png | `public/assets/characters/heroes/female/female_base.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Главный герой, женский образ: лист анимаций, кадр 32×48, видимое тело ≈16×32, ноги в точке (16, 44). Одежда по умолчанию. Раскладка humanoid_32x48 (строки — см. таблицу раскладки). | P0 | 1 | готово |
| `hero.female.layer.farmwear` | female_layer_farmwear.png | `public/assets/characters/heroes/female/female_layer_farmwear.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Пример сменного слоя одежды (женский образ): рабочий комбинезон поверх базы, та же раскладка. Проверка системы смены одежды. | P2 | 2 | заглушка |
| `hero.male.farm_actions` | male_farm_actions.png | `public/assets/characters/heroes/male/male_farm_actions.png` | 256×384 | PNG (nearest) | да | 64 | 32×48 | (16, 44) | — | Фермерские действия (герой): лист 256×384, 8 строк × 8 столбцов, кадр 32×48, ноги в (16,44). Строки 0–3 — посадка (вниз, влево, вправо, вверх), 4–7 — сбор урожая. По 6 кадров, позы — ANIMATION_SPEC.md, раздел 4. Пока листа нет, игра использует клип interact. | P2 | 3 | готово |
| `hero.female.farm_actions` | female_farm_actions.png | `public/assets/characters/heroes/female/female_farm_actions.png` | 256×384 | PNG (nearest) | да | 64 | 32×48 | (16, 44) | — | Фермерские действия (героиня): лист 256×384, 8 строк × 8 столбцов, кадр 32×48, ноги в (16,44). Строки 0–3 — посадка (вниз, влево, вправо, вверх), 4–7 — сбор урожая. По 6 кадров, позы — ANIMATION_SPEC.md, раздел 4. Пока листа нет, игра использует клип interact. | P2 | 3 | готово |

## NPC

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `npc.village_head.base` | village_head_base.png | `public/assets/characters/npc/village_head/village_head_base.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Староста поселения (черновое имя Ольден): лист анимаций 32×48, раскладка humanoid_32x48 — общий стандарт с героями. | P1 | 3 | готово |
| `npc.village_head.work_archive` | village_head_work.png | `public/assets/characters/npc/village_head/village_head_work.png` | 256×192 | PNG (nearest) | да | 32 | 32×48 | (16, 44) | — | Ольден ведёт записи: книга и перо, 6 кадров на направление. Раскладка humanoid_work_32x48. | P1 | 5 | готово |
| `npc.thomas.base` | thomas_base.png | `public/assets/characters/npc/thomas/thomas_base.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Томас, владелец семенной лавки (43 года, практичный и спокойный): лист анимаций 32×48, раскладка humanoid_32x48. Короткие тёмные волосы с проседью, аккуратная борода, фартук лавочника поверх рубашки, закатанные рукава. Нужны строки idle и walk (0–7), interact (12–15). | P0 | 3 | готово |
| `npc.thomas.work_seeds` | thomas_work.png | `public/assets/characters/npc/thomas/thomas_work.png` | 256×192 | PNG (nearest) | да | 32 | 32×48 | (16, 44) | — | Томас сортирует пакетик семян: цикл 6 кадров на направление. Раскладка humanoid_work_32x48. | P1 | 5 | готово |
| `npc.faris.base` | faris_base.png | `public/assets/characters/npc/faris/faris_base.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Фарис, ювелир (46 лет): смуглый, коротко стриженная тёмная борода с сединой, кожаный фартук с инструментами, закатанные рукава, увеличительная лупа на лбу. Лист анимаций 32×48, раскладка humanoid_32x48; сначала строки 0–7 (ожидание и ходьба). | P0 | 4 | готово |
| `npc.faris.work_jewelry` | faris_work.png | `public/assets/characters/npc/faris/faris_work.png` | 256×192 | PNG (nearest) | да | 32 | 32×48 | (16, 44) | — | Фарис за работой ювелира: цикл 6 кадров на направление — рассматривает камень, лупа, шлифовка. Раскладка humanoid_work_32x48. | P1 | 4 | готово |
| `npc.selin.base` | selin_base.png | `public/assets/characters/npc/selin/selin_base.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Селин, художница (41 год): длинные каштановые волосы, собранные карандашом, свободная льняная рубаха в пятнах краски, шарф, кисть за ухом. Лист анимаций 32×48, раскладка humanoid_32x48; сначала строки 0–7 (ожидание и ходьба). | P0 | 4 | готово |
| `npc.selin.work_painting` | selin_work.png | `public/assets/characters/npc/selin/selin_work.png` | 256×192 | PNG (nearest) | да | 32 | 32×48 | (16, 44) | — | Селин пишет картину: цикл 6 кадров на направление — палитра, мазки кистью. Раскладка humanoid_work_32x48. | P1 | 4 | готово |
| `npc.irvin.base` | irvin_base.png | `public/assets/characters/npc/irvin/irvin_base.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Ирвин Ленц, галерист из Валемонта (44): сине-серый дорожный плащ с золотистой вышивкой, бордовый платок, седина на висках, усы, кожаная папка. Раскладка humanoid_32x48: idle, walk, interact (жест с папкой). | P1 | 4 | готово |
| `npc.irvin.work_review` | irvin_work.png | `public/assets/characters/npc/irvin/irvin_work.png` | 256×192 | PNG (nearest) | да | 32 | 32×48 | (16, 44) | — | Ирвин просматривает эскизы в папке: цикл 6 кадров на направление. Раскладка humanoid_work_32x48. | P1 | 4 | готово |

## Портреты

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `hero.male.portrait.default.neutral` | male_default_neutral.png | `public/assets/portraits/heroes/male/male_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (мужской образ), одежда по умолчанию, эмоция: neutral. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P0 | 1 | готово |
| `hero.female.portrait.default.neutral` | female_default_neutral.png | `public/assets/portraits/heroes/female/female_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (женский образ), одежда по умолчанию, эмоция: neutral. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P0 | 1 | готово |
| `npc.village_head.portrait.default.neutral` | village_head_default_neutral.png | `public/assets/portraits/npc/village_head/village_head_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет старосты, эмоция: neutral. Нужен во вступительной сцене. | P0 | 1 | готово |
| `npc.village_head.portrait.default.sad` | village_head_default_sad.png | `public/assets/portraits/npc/village_head/village_head_default_sad.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Ольден, портрет: sad. Готовая графика ChatGPT (OLDEN_CHARACTER_AND_ART.md). | P1 | 5 | готово |
| `npc.village_head.portrait.default.angry` | village_head_default_angry.png | `public/assets/portraits/npc/village_head/village_head_default_angry.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Ольден, портрет: angry. Готовая графика ChatGPT (OLDEN_CHARACTER_AND_ART.md). | P1 | 5 | готово |
| `hero.male.portrait.hud` | male_hud.png | `public/assets/portraits/heroes/male/male_hud.png` | 128×128 | PNG (linear) | да | 1 | 128×128 | центр (64, 64) | — | Портрет героя для HUD (голова и плечи) в круглой рамке. Пока отсутствует — используется обрезка полноразмерного портрета. | P1 | 2 | готово |
| `hero.female.portrait.hud` | female_hud.png | `public/assets/portraits/heroes/female/female_hud.png` | 128×128 | PNG (linear) | да | 1 | 128×128 | центр (64, 64) | — | Портрет героя для HUD (голова и плечи) в круглой рамке. Пока отсутствует — используется обрезка полноразмерного портрета. | P1 | 2 | готово |
| `npc.thomas.portrait.default.neutral` | thomas_default_neutral.png | `public/assets/portraits/npc/thomas/thomas_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет Томаса для диалогов: спокойное. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P0 | 3 | готово |
| `npc.thomas.portrait.default.sad` | thomas_default_sad.png | `public/assets/portraits/npc/thomas/thomas_default_sad.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Томас, портрет: sad. Готовая графика ChatGPT (THOMAS_ART.md). | P1 | 5 | готово |
| `npc.thomas.portrait.default.angry` | thomas_default_angry.png | `public/assets/portraits/npc/thomas/thomas_default_angry.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Томас, портрет: angry. Готовая графика ChatGPT (THOMAS_ART.md). | P1 | 5 | готово |
| `npc.faris.portrait.default.neutral` | faris_default_neutral.png | `public/assets/portraits/npc/faris/faris_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Фарис, ювелир 46 лет. Эмоция: спокойное. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P0 | 4 | готово |
| `npc.faris.portrait.default.happy` | faris_default_happy.png | `public/assets/portraits/npc/faris/faris_default_happy.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Фарис, ювелир 46 лет. Эмоция: радость, тёплая улыбка. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.faris.portrait.default.sad` | faris_default_sad.png | `public/assets/portraits/npc/faris/faris_default_sad.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Фарис, ювелир 46 лет. Эмоция: грусть. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.faris.portrait.default.angry` | faris_default_angry.png | `public/assets/portraits/npc/faris/faris_default_angry.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Фарис, ювелир 46 лет. Эмоция: гнев, сдвинутые брови. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.faris.portrait.default.surprised` | faris_default_surprised.png | `public/assets/portraits/npc/faris/faris_default_surprised.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Фарис, ювелир 46 лет. Эмоция: удивление. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.faris.portrait.default.thoughtful` | faris_default_thoughtful.png | `public/assets/portraits/npc/faris/faris_default_thoughtful.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Фарис, ювелир 46 лет. Эмоция: задумчивость. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.selin.portrait.default.neutral` | selin_default_neutral.png | `public/assets/portraits/npc/selin/selin_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Селин, художница 41 года. Эмоция: спокойное. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P0 | 4 | готово |
| `npc.selin.portrait.default.happy` | selin_default_happy.png | `public/assets/portraits/npc/selin/selin_default_happy.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Селин, художница 41 года. Эмоция: радость, тёплая улыбка. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.selin.portrait.default.sad` | selin_default_sad.png | `public/assets/portraits/npc/selin/selin_default_sad.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Селин, художница 41 года. Эмоция: грусть. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.selin.portrait.default.angry` | selin_default_angry.png | `public/assets/portraits/npc/selin/selin_default_angry.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Селин, художница 41 года. Эмоция: гнев, сдвинутые брови. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.selin.portrait.default.surprised` | selin_default_surprised.png | `public/assets/portraits/npc/selin/selin_default_surprised.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Селин, художница 41 года. Эмоция: удивление. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.selin.portrait.default.thoughtful` | selin_default_thoughtful.png | `public/assets/portraits/npc/selin/selin_default_thoughtful.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Селин, художница 41 года. Эмоция: задумчивость. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.irvin.portrait.default.neutral` | irvin_default_neutral.png | `public/assets/portraits/npc/irvin/irvin_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Ирвин Ленц, галерист 44 лет из города Валемонт: элегантный дорожный плащ, шейный платок, аккуратные усы, внимательный взгляд. Эмоция: спокойное. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P0 | 4 | готово |
| `npc.irvin.portrait.default.happy` | irvin_default_happy.png | `public/assets/portraits/npc/irvin/irvin_default_happy.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Ирвин Ленц, галерист 44 лет из города Валемонт: элегантный дорожный плащ, шейный платок, аккуратные усы, внимательный взгляд. Эмоция: радость, тёплая улыбка. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.irvin.portrait.default.sad` | irvin_default_sad.png | `public/assets/portraits/npc/irvin/irvin_default_sad.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Ирвин Ленц, галерист 44 лет из города Валемонт: элегантный дорожный плащ, шейный платок, аккуратные усы, внимательный взгляд. Эмоция: грусть. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.irvin.portrait.default.angry` | irvin_default_angry.png | `public/assets/portraits/npc/irvin/irvin_default_angry.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Ирвин Ленц, галерист 44 лет из города Валемонт: элегантный дорожный плащ, шейный платок, аккуратные усы, внимательный взгляд. Эмоция: гнев, сдвинутые брови. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.irvin.portrait.default.surprised` | irvin_default_surprised.png | `public/assets/portraits/npc/irvin/irvin_default_surprised.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Ирвин Ленц, галерист 44 лет из города Валемонт: элегантный дорожный плащ, шейный платок, аккуратные усы, внимательный взгляд. Эмоция: удивление. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.irvin.portrait.default.thoughtful` | irvin_default_thoughtful.png | `public/assets/portraits/npc/irvin/irvin_default_thoughtful.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет для диалогов и дневника: Ирвин Ленц, галерист 44 лет из города Валемонт: элегантный дорожный плащ, шейный платок, аккуратные усы, внимательный взгляд. Эмоция: задумчивость. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 4 | готово |
| `npc.sandra.pm.body.idle.cafe` | body_cafe_static.png | `public/assets/portraits/modular/sandra/idle/body_cafe_static.png` | 1024×1296 | PNG (linear) | да | 1 | 1024×1296 | левый верх (0, 0) | — | Модуль портрета Сандры (P01, ChatGPT): тело, наряд «кофейня» и руки утверждённой стойки. Холст 1024×1536, позиция (0,240). Схема — public/data/portraits/sandra.json. | P0 | 9 | готово |
| `npc.sandra.pm.body.hand_on_hip.cafe` | body_cafe_hand_on_hip.png | `public/assets/portraits/modular/sandra/hand_on_hip/body_cafe_hand_on_hip.png` | 1024×1296 | PNG (linear) | да | 1 | 1024×1296 | левый верх (0, 0) | — | Модуль портрета Сандры (P01b, ChatGPT): тело и наряд «кофейня», поза «рука на бедре». Позиция (0,240). Утверждена автором 29.12.2026. | P0 | 9 | готово |
| `npc.sandra.pm.head.front.bun` | head_hair_static.png | `public/assets/portraits/modular/sandra/idle/head_hair_static.png` | 1024×300 | PNG (linear) | да | 1 | 1024×300 | левый верх (0, 0) | — | Модуль портрета Сандры (P01): голова, шея и собранные волосы, без области лица. Позиция (0,0). Общий для всех поз этого ракурса. | P0 | 9 | готово |
| `npc.sandra.pm.face.front` | expressions_atlas.png | `public/assets/portraits/modular/sandra/idle/expressions_atlas.png` | 528×392 | PNG (linear) | да | 1 | 528×392 | левый верх (0, 0) | — | Атлас лиц Сандры (P01): 7 эмоций по 128×192, отступ 2 px. Кадр ставится в (416,48). Утверждённое лицо, не перерисовывать. | P0 | 9 | готово |
| `npc.sandra.portrait.default.neutral` | sandra_default_neutral.png | `public/assets/portraits/npc/sandra/sandra_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет Сандры: спокойное (ГПТ D8, утверждённый эталон 1024×1536). Других эмоций пока нет. | P0 | 25 | готово |
| `npc.damian.portrait.default.neutral` | damian_default_neutral.png | `public/assets/portraits/npc/damian/damian_default_neutral.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет Дамиана: спокойное (ГПТ D8, утверждённый эталон 1024×1536). Других эмоций пока нет. | P0 | 25 | готово |

## Эмоции

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `hero.male.portrait.default.happy` | male_default_happy.png | `public/assets/portraits/heroes/male/male_default_happy.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (мужской образ), одежда по умолчанию, эмоция: happy. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P0 | 1 | готово |
| `hero.male.portrait.default.sad` | male_default_sad.png | `public/assets/portraits/heroes/male/male_default_sad.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (мужской образ), одежда по умолчанию, эмоция: sad. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P1 | 1 | готово |
| `hero.male.portrait.default.surprised` | male_default_surprised.png | `public/assets/portraits/heroes/male/male_default_surprised.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (мужской образ), одежда по умолчанию, эмоция: surprised. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P0 | 1 | готово |
| `hero.male.portrait.default.angry` | male_default_angry.png | `public/assets/portraits/heroes/male/male_default_angry.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (мужской образ), одежда по умолчанию, эмоция: angry. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P1 | 1 | готово |
| `hero.male.portrait.default.thoughtful` | male_default_thoughtful.png | `public/assets/portraits/heroes/male/male_default_thoughtful.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (мужской образ), одежда по умолчанию, эмоция: thoughtful. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P0 | 1 | готово |
| `hero.male.portrait.default.embarrassed` | male_default_embarrassed.png | `public/assets/portraits/heroes/male/male_default_embarrassed.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (мужской образ), одежда по умолчанию, эмоция: embarrassed. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P1 | 1 | готово |
| `hero.female.portrait.default.happy` | female_default_happy.png | `public/assets/portraits/heroes/female/female_default_happy.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (женский образ), одежда по умолчанию, эмоция: happy. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P0 | 1 | готово |
| `hero.female.portrait.default.sad` | female_default_sad.png | `public/assets/portraits/heroes/female/female_default_sad.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (женский образ), одежда по умолчанию, эмоция: sad. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P1 | 1 | готово |
| `hero.female.portrait.default.surprised` | female_default_surprised.png | `public/assets/portraits/heroes/female/female_default_surprised.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (женский образ), одежда по умолчанию, эмоция: surprised. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P0 | 1 | готово |
| `hero.female.portrait.default.angry` | female_default_angry.png | `public/assets/portraits/heroes/female/female_default_angry.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (женский образ), одежда по умолчанию, эмоция: angry. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P1 | 1 | готово |
| `hero.female.portrait.default.thoughtful` | female_default_thoughtful.png | `public/assets/portraits/heroes/female/female_default_thoughtful.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (женский образ), одежда по умолчанию, эмоция: thoughtful. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P0 | 1 | готово |
| `hero.female.portrait.default.embarrassed` | female_default_embarrassed.png | `public/assets/portraits/heroes/female/female_default_embarrassed.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Полноразмерный рисованный портрет героя (женский образ), одежда по умолчанию, эмоция: embarrassed. Полуреалистичный стиль, по пояс или в полный рост, прозрачный фон. | P1 | 1 | готово |
| `npc.village_head.portrait.default.happy` | village_head_default_happy.png | `public/assets/portraits/npc/village_head/village_head_default_happy.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет старосты, эмоция: happy. Нужен во вступительной сцене. | P0 | 1 | готово |
| `npc.village_head.portrait.default.thoughtful` | village_head_default_thoughtful.png | `public/assets/portraits/npc/village_head/village_head_default_thoughtful.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет старосты, эмоция: thoughtful. Нужен во вступительной сцене. | P0 | 1 | готово |
| `npc.village_head.portrait.default.surprised` | village_head_default_surprised.png | `public/assets/portraits/npc/village_head/village_head_default_surprised.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет старосты, эмоция: surprised. Нужен во вступительной сцене. | P0 | 1 | готово |
| `ui.emote_bubbles` | emote_bubbles.png | `public/assets/emotions/emote_bubbles.png` | 128×16 | PNG (nearest) | да | 8 | 16×16 | низ по центру (8, 16) | — | Пузыри эмоций над персонажами в мире: 8 кадров 16×16 (радость, сердце, удивление, вопрос, злость, грусть, многоточие, нота). | P1 | 1 | готово |
| `npc.thomas.portrait.default.happy` | thomas_default_happy.png | `public/assets/portraits/npc/thomas/thomas_default_happy.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет Томаса для диалогов: доброжелательная улыбка. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 3 | готово |
| `npc.thomas.portrait.default.thoughtful` | thomas_default_thoughtful.png | `public/assets/portraits/npc/thomas/thomas_default_thoughtful.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет Томаса для диалогов: задумчивое, рука у бороды. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 3 | готово |
| `npc.thomas.portrait.default.surprised` | thomas_default_surprised.png | `public/assets/portraits/npc/thomas/thomas_default_surprised.png` | 1024×1536 | PNG (linear) | да | 1 | 1024×1536 | низ по центру (512, 1536) | — | Портрет Томаса для диалогов: удивлённое. 1024×1536, прозрачный фон, масштаб и нижняя точка как у портретов Ольдена. | P1 | 3 | готово |

## Кат-сцены

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `cutscene.intro.bg.road` | bg_road_to_valley.png | `public/assets/cutscenes/intro/bg_road_to_valley.png` | 1920×1080 | PNG (linear) | нет | 1 | 1920×1080 | левый верх (0, 0) | — | Фон вступления: дорога через холмы, вид на долину в золотистом вечернем свете. | P0 | 1 | готово |
| `cutscene.intro.bg.farm_gate` | bg_farm_gate.png | `public/assets/cutscenes/intro/bg_farm_gate.png` | 1920×1080 | PNG (linear) | нет | 1 | 1920×1080 | левый верх (0, 0) | — | Фон вступления: заросшие ворота старой фермы, деревянный дом вдали, закат. | P0 | 1 | готово |
| `cutscene.intro.cg.arrival.male` | cg_arrival_male.png | `public/assets/cutscenes/intro/cg_arrival_male.png` | 1920×1080 | PNG (linear) | нет | 1 | 1920×1080 | левый верх (0, 0) | — | Полноэкранная иллюстрация: герой (мужской образ) впервые видит долину с холма. Кинематографический кадр. | P0 | 1 | готово |
| `cutscene.intro.cg.arrival.female` | cg_arrival_female.png | `public/assets/cutscenes/intro/cg_arrival_female.png` | 1920×1080 | PNG (linear) | нет | 1 | 1920×1080 | левый верх (0, 0) | — | Полноэкранная иллюстрация: герой (женский образ) впервые видит долину с холма. Кинематографический кадр. | P0 | 1 | готово |
| `cutscene.intro.thumb` | thumb_intro.png | `public/assets/cutscenes/intro/thumb_intro.png` | 320×180 | PNG (linear) | нет | 1 | 320×180 | левый верх (0, 0) | — | Миниатюра вступления для галереи кат-сцен. | P2 | 1 | готово |
| `cutscene.morning.bg.bedroom` | bg_bedroom_morning.png | `public/assets/cutscenes/common/bg_bedroom_morning.png` | 1920×1080 | PNG (linear) | нет | 1 | 1920×1080 | левый верх (0, 0) | — | Фон «утро в доме»: интерьер старого дома, утренний свет из окна (для экрана нового дня). | P2 | 2 | готово |

## Тайлы, полы и стены

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `tiles.farm` | farm_tileset.png | `public/assets/tiles/farm_tileset.png` | 256×128 | PNG (nearest) | да | 128 | 16×16 | левый верх (0, 0) | — | Тайлсет фермы 16×16: 16 столбцов × 8 строк. Назначение каждого тайла — в таблице раскладки ниже (номер = позиция в сетке). | P0 | 1 | готово |
| `tiles.water_anim` | water_anim.png | `public/assets/tiles/water_anim.png` | 64×32 | PNG (nearest) | да | 8 | 16×16 | левый верх (0, 0) | — | Анимация воды: 4 кадра для глубокой (строка 0) и мелкой (строка 1) воды, 16×16. | P2 | 2 | готово |
| `tiles.interior` | interior_tileset.png | `public/assets/tiles/interior_tileset.png` | 256×64 | PNG (nearest) | да | 64 | 16×16 | левый верх (0, 0) | — | Тайлсет интерьера 16×16: стены, плинтус, проёмы, пустота за стенами (см. таблицу раскладки). | P0 | 2 | готово |
| `floor.wood_oak` | floor_wood_oak.png | `public/assets/tiles/floors/floor_wood_oak.png` | 32×32 | PNG (nearest) | да | 1 | 32×32 | левый верх (0, 0) | — | Напольное покрытие «Дубовые доски»: бесшовная плитка 32×32 (повторяется по комнате). | P0 | 2 | готово |
| `floor.stone_slate` | floor_stone_slate.png | `public/assets/tiles/floors/floor_stone_slate.png` | 32×32 | PNG (nearest) | да | 1 | 32×32 | левый верх (0, 0) | — | Напольное покрытие «Каменная плитка»: бесшовная плитка 32×32 (повторяется по комнате). | P1 | 2 | готово |
| `floor.woven_rug` | floor_woven_rug.png | `public/assets/tiles/floors/floor_woven_rug.png` | 32×32 | PNG (nearest) | да | 1 | 32×32 | левый верх (0, 0) | — | Напольное покрытие «Плетёный пол»: бесшовная плитка 32×32 (повторяется по комнате). | P1 | 2 | готово |
| `wall.plaster_cream` | wall_plaster_cream.png | `public/assets/tiles/walls/wall_plaster_cream.png` | 32×48 | PNG (nearest) | да | 1 | 32×48 | левый верх (0, 0) | — | Обои «Светлая штукатурка»: полоса стены 32×48 (3 тайла высотой), повторяется по горизонтали. | P0 | 2 | готово |
| `wall.wood_panel` | wall_wood_panel.png | `public/assets/tiles/walls/wall_wood_panel.png` | 32×48 | PNG (nearest) | да | 1 | 32×48 | левый верх (0, 0) | — | Обои «Деревянные панели»: полоса стены 32×48 (3 тайла высотой), повторяется по горизонтали. | P1 | 2 | готово |
| `wall.floral` | wall_floral.png | `public/assets/tiles/walls/wall_floral.png` | 32×48 | PNG (nearest) | да | 1 | 32×48 | левый верх (0, 0) | — | Обои «Обои с цветами»: полоса стены 32×48 (3 тайла высотой), повторяется по горизонтали. | P1 | 2 | готово |
| `tiles.soil` | soil_autotile.png | `public/assets/tiles/soil_autotile.png` | 128×64 | PNG (nearest) | да | 32 | 16×16 | левый верх (0, 0) | — | Вспаханная земля, автотайлы: две сетки 4×4 по 16×16. Столбцы 0–3 — сухая земля, столбцы 4–7 — политая (темнее, влажный блеск). Номер варианта = маска соседей N=1, E=2, S=4, W=8; столбец = маска % 4, строка = маска ÷ 4. Вариант 0 — одиночная клетка со всех сторон закруглена, 15 — середина сплошной грядки без краёв. Край — там, где нет соседа: мягкий бортик земли к траве. Рисуется поверх травы, поэтому края прозрачные. | P0 | 3 | готово |
| `tiles.farm.spring` | farm_spring.png | `public/assets/tiles/seasons/farm_spring.png` | 256×128 | PNG (nearest) | да | 128 | 16×16 | левый верх (0, 0) | — | Сезонный вариант тайлсета фермы и города: spring. Индексы 0–127 совпадают с tiles.farm. | P2 | 1 | готово |
| `tiles.farm.summer` | farm_summer.png | `public/assets/tiles/seasons/farm_summer.png` | 256×128 | PNG (nearest) | да | 128 | 16×16 | левый верх (0, 0) | — | Сезонный вариант тайлсета фермы и города: summer. Индексы 0–127 совпадают с tiles.farm. | P2 | 1 | готово |
| `tiles.farm.autumn` | farm_autumn.png | `public/assets/tiles/seasons/farm_autumn.png` | 256×128 | PNG (nearest) | да | 128 | 16×16 | левый верх (0, 0) | — | Сезонный вариант тайлсета фермы и города: autumn. Индексы 0–127 совпадают с tiles.farm. | P2 | 1 | готово |
| `tiles.farm.winter` | farm_winter.png | `public/assets/tiles/seasons/farm_winter.png` | 256×128 | PNG (nearest) | да | 128 | 16×16 | левый верх (0, 0) | — | Сезонный вариант тайлсета фермы и города: winter. Индексы 0–127 совпадают с tiles.farm. | P2 | 1 | готово |
| `tiles.water_v2` | water_v2.png | `public/assets/tiles/water_v2.png` | 256×96 | PNG (nearest) | да | 96 | 16×16 | левый верх (0, 0) | — | 🎨 ГПТ (Q6, эскиз E11 ✅): вода — 6 рядов по 16 тайлов: 0 глубина ×4 и мелководье ×4; 1 край глубины к мелководью (16 масок); 2 мелководье с песчаным берегом (16 масок); 3 с травяным берегом (16 масок); 4 внутренние углы (песок ×4, трава ×4); 5 блики, прозрачные: 4 кадра для глубины, 4 для мелководья. Раскладка — public/data/water.json. | P0 | 13 | готово |
| `tiles.town` | town_tileset.png | `public/assets/tiles/town_tileset.png` | 256×384 | PNG (nearest) | да | 384 | 16×16 | левый верх (0, 0) | — | Тайлсет Эвервуда: индексы 0–127 = тайлсет фермы, 128–239 = земля E1 (ГПТ Q44), 240–271 = декор воды (ГПТ Q6). Собирается tools/maps/apply_e1_terrain.py. 272–335 = контакт с землёй (ГПТ Q50). | P0 | 19 | готово |
| `tiles.town.spring` | town_spring.png | `public/assets/tiles/seasons/town_spring.png` | 256×384 | PNG (nearest) | да | 384 | 16×16 | левый верх (0, 0) | — | Сезонный тайлсет Эвервуда (spring): ферма этого сезона + летняя земля E1 (других сезонов E1 пока нет). 272–335 = контакт с землёй (ГПТ Q50). | P0 | 19 | готово |
| `tiles.town.summer` | town_summer.png | `public/assets/tiles/seasons/town_summer.png` | 256×384 | PNG (nearest) | да | 384 | 16×16 | левый верх (0, 0) | — | Сезонный тайлсет Эвервуда (summer): ферма этого сезона + летняя земля E1 (других сезонов E1 пока нет). 272–335 = контакт с землёй (ГПТ Q50). | P0 | 19 | готово |
| `tiles.town.autumn` | town_autumn.png | `public/assets/tiles/seasons/town_autumn.png` | 256×384 | PNG (nearest) | да | 384 | 16×16 | левый верх (0, 0) | — | Сезонный тайлсет Эвервуда (autumn): ферма этого сезона + летняя земля E1 (других сезонов E1 пока нет). 272–335 = контакт с землёй (ГПТ Q50). | P0 | 19 | готово |
| `tiles.town.winter` | town_winter.png | `public/assets/tiles/seasons/town_winter.png` | 256×384 | PNG (nearest) | да | 384 | 16×16 | левый верх (0, 0) | — | Сезонный тайлсет Эвервуда (winter): ферма этого сезона + летняя земля E1 (других сезонов E1 пока нет). 272–335 = контакт с землёй (ГПТ Q50). | P0 | 19 | готово |
| `tiles.water_v2.winter` | water_v2_winter.png | `public/assets/tiles/water_v2_winter.png` | 256×96 | PNG (nearest) | да | 96 | 16×16 | левый верх (0, 0) | — | Вода зимой (ГПТ Q6 winter): та же раскладка, ряды 0–1 и 5 как летом, берега со льдом и снегом. | P0 | 25 | готово |

## Здания и мебель

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `building.house_old` | house_old.png | `public/assets/buildings/house_old.png` | 80×96 | PNG (nearest) | да | 1 | 80×96 | низ по центру (40, 96) | — | Старый деревянный дом игрока: 5×6 тайлов, крыльцо с дверью внизу по центру. Точка привязки — низ по центру. | P0 | 1 | готово |
| `building.shipping_bin` | shipping_bin.png | `public/assets/buildings/shipping_bin.png` | 64×32 | PNG (nearest) | да | 2 | 32×32 | низ по центру (16, 32) | — | Ящик продажи продукции: 2 кадра 32×32 (закрыт, открыт). | P0 | 1 | готово |
| `building.mailbox` | mailbox.png | `public/assets/buildings/mailbox.png` | 32×32 | PNG (nearest) | да | 2 | 16×32 | низ по центру (8, 32) | — | Почтовый ящик на столбике: 2 кадра 16×32 (пусто, есть письмо — флажок поднят). | P0 | 1 | готово |
| `building.signpost` | signpost.png | `public/assets/buildings/signpost.png` | 16×32 | PNG (nearest) | да | 1 | 16×32 | низ по центру (8, 32) | — | Деревянный указатель у выхода в поселение. | P0 | 1 | готово |
| `furniture.bed_simple.down` | bed_simple_down.png | `public/assets/furniture/bed_simple_down.png` | 32×48 | PNG (nearest) | да | 1 | 32×48 | низ по центру (16, 48) | down | Мебель «Простая кровать», ориентация down: изголовье сверху, вид спереди. Кадр 32×48, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.bed_simple.left` | bed_simple_left.png | `public/assets/furniture/bed_simple_left.png` | 48×32 | PNG (nearest) | да | 1 | 48×32 | низ по центру (24, 32) | left | Мебель «Простая кровать», ориентация left: изголовье справа, вид сбоку. Кадр 48×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.bed_simple.right` | bed_simple_right.png | `public/assets/furniture/bed_simple_right.png` | 48×32 | PNG (nearest) | да | 1 | 48×32 | низ по центру (24, 32) | right | Мебель «Простая кровать», ориентация right: изголовье слева, вид сбоку. Кадр 48×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.chair_wood.down` | chair_wood_down.png | `public/assets/furniture/chair_wood_down.png` | 16×32 | PNG (nearest) | да | 1 | 16×32 | низ по центру (8, 32) | down | Мебель «Деревянный стул», ориентация down: спинкой к стене, сиденье к камере. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.chair_wood.up` | chair_wood_up.png | `public/assets/furniture/chair_wood_up.png` | 16×32 | PNG (nearest) | да | 1 | 16×32 | низ по центру (8, 32) | up | Мебель «Деревянный стул», ориентация up: спинкой к камере. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.chair_wood.left` | chair_wood_left.png | `public/assets/furniture/chair_wood_left.png` | 16×32 | PNG (nearest) | да | 1 | 16×32 | низ по центру (8, 32) | left | Мебель «Деревянный стул», ориентация left: смотрит влево. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.chair_wood.right` | chair_wood_right.png | `public/assets/furniture/chair_wood_right.png` | 16×32 | PNG (nearest) | да | 1 | 16×32 | низ по центру (8, 32) | right | Мебель «Деревянный стул», ориентация right: смотрит вправо. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.table_small.down` | table_small_down.png | `public/assets/furniture/table_small_down.png` | 32×32 | PNG (nearest) | да | 1 | 32×32 | низ по центру (16, 32) | down | Мебель «Небольшой стол», ориентация down: длинной стороной к камере. Кадр 32×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.table_small.right` | table_small_right.png | `public/assets/furniture/table_small_right.png` | 32×32 | PNG (nearest) | да | 1 | 32×32 | низ по центру (16, 32) | right | Мебель «Небольшой стол», ориентация right: повёрнут на 90°: отдельный рисунок, не поворот пикселей. Кадр 32×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.chest_wood.down` | chest_wood_down.png | `public/assets/furniture/chest_wood_down.png` | 32×32 | PNG (nearest) | да | 2 | 16×32 | низ по центру (8, 32) | down | Мебель «Деревянный сундук», ориентация down: кадры: закрыт, открыт. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.chest_wood.left` | chest_wood_left.png | `public/assets/furniture/chest_wood_left.png` | 32×32 | PNG (nearest) | да | 2 | 16×32 | низ по центру (8, 32) | left | Мебель «Деревянный сундук», ориентация left: боком, кадры: закрыт, открыт. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.chest_wood.right` | chest_wood_right.png | `public/assets/furniture/chest_wood_right.png` | 32×32 | PNG (nearest) | да | 2 | 16×32 | низ по центру (8, 32) | right | Мебель «Деревянный сундук», ориентация right: боком, кадры: закрыт, открыт. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.lamp_floor.down` | lamp_floor_down.png | `public/assets/furniture/lamp_floor_down.png` | 32×32 | PNG (nearest) | да | 2 | 16×32 | низ по центру (8, 32) | down | Мебель «Напольный светильник», ориентация down: кадры: выключен, включён. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.door_wood.down` | door_wood_down.png | `public/assets/furniture/door_wood_down.png` | 32×32 | PNG (nearest) | да | 2 | 16×32 | низ по центру (8, 32) | down | Мебель «Деревянная дверь», ориентация down: в стене, вид спереди; кадры: закрыта, открыта. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.door_wood.left` | door_wood_left.png | `public/assets/furniture/door_wood_left.png` | 32×32 | PNG (nearest) | да | 2 | 16×32 | низ по центру (8, 32) | left | Мебель «Деревянная дверь», ориентация left: в боковой стене; кадры: закрыта, открыта. Кадр 16×32, точка привязки — низ по центру занимаемой площади. | P0 | 2 | готово |
| `furniture.sofa_two.down` | sofa_two_down.png | `public/assets/furniture/sofa_two_down.png` | 48×32 | PNG (nearest) | да | 1 | 48×32 | низ по центру (24, 32) | down | Мебель «Диван на двоих (модель данных, этап 3)», ориентация down: два независимых места. Кадр 48×32, точка привязки — низ по центру занимаемой площади. | P2 | 2 | готово |
| `building.shop` | shop_seeds.png | `public/assets/buildings/shop_seeds.png` | 96×96 | PNG (nearest) | да | 1 | 96×96 | низ по центру (48, 96) | — | Семенная лавка Томаса в Эвервуде: одноэтажный дом с витриной, вывеской с ростком и навесом над дверью, ящики с рассадой у входа. Дверь по центру нижнего края. Основание 6×3 тайла, крыша выше. | P0 | 3 | готово |
| `building.house_thomas` | house_thomas.png | `public/assets/buildings/house_thomas.png` | 80×96 | PNG (nearest) | да | 1 | 80×96 | низ по центру (40, 96) | — | Дом Томаса в Эвервуде: аккуратный жилой дом, дверь по центру нижнего края. Стиль как у building.house_old, но ухоженный. | P1 | 3 | готово |
| `building.house_thomas.seasonal` | house_thomas.png | `public/assets/buildings/seasonal/house_thomas.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Дом Томаса, 4 сезона по горизонтали (весна, лето, осень, зима), одна модель: меняются только растения и снег. Дверь у x=56, якорь (56,112). Праздничный декор — отдельный слой. docs/THOMAS_SEASONAL_HOUSE_ART.md | P1 | 7 | готово |
| `building.house_village_a` | house_village_a.png | `public/assets/buildings/house_village_a.png` | 80×96 | PNG (nearest) | да | 1 | 80×96 | низ по центру (40, 96) | — | Пустующий дом поселения (будущий житель): заколоченные окна, табличка «Сдаётся». Дверь по центру нижнего края. | P2 | 3 | готово |
| `building.house_village_b` | house_village_b.png | `public/assets/buildings/house_village_b.png` | 96×80 | PNG (nearest) | да | 1 | 96×80 | низ по центру (48, 80) | — | Будущая постройка Эвервуда: строительные леса, доски, мешки — дом ещё строится. | P2 | 3 | готово |
| `building.jeweler` | arden_jewelry_studio.png | `public/assets/buildings/arden_jewelry_studio.png` | 112×112 | PNG (nearest) | да | 1 | 112×112 | низ по центру (56, 112) | — | Ювелирная лавка Фариса и студия Селин (дом Арденов) в Эвервуде: витрина с украшениями, вывеска с камнем, слева мастерская, справа студия с навесом и мольбертом. Дверь около x=58 нижнего края. | P0 | 4 | готово |
| `building.arden_manor` | arden_manor.png | `public/assets/buildings/arden_manor.png` | 160×144 | PNG (nearest) | да | 1 | 160×144 | низ по центру (80, 144) | — | Особняк Арденов для будущего богатого квартала Эвервуда. Вход около x=90 нижнего края. Пока не размещён на карте (квартал — следующий этап). | P2 | 4 | готово |
| `building.shop.seasonal` | shop_seeds.png | `public/assets/buildings/seasonal/shop_seeds.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Семенная лавка Томаса, 4 сезона. Дверь справа (+11 от якоря). Сезоны по горизонтали: весна, лето, осень, зима. docs/EVERWOOD_CORE_BUILDINGS_ART.md | P1 | 7 | готово |
| `building.jeweler.seasonal` | arden_jewelry_studio.png | `public/assets/buildings/seasonal/arden_jewelry_studio.png` | 640×144 | PNG (nearest) | да | 4 | 160×144 | низ по центру (80, 144) | — | Лавка и студия Арденов, 4 сезона. Дверь слева (−35 от якоря). Сезоны по горизонтали: весна, лето, осень, зима. | P1 | 7 | готово |
| `building.townhall.seasonal` | everwood_townhall.png | `public/assets/buildings/seasonal/everwood_townhall.png` | 576×144 | PNG (nearest) | да | 4 | 144×144 | низ по центру (72, 144) | — | Ратуша и архив Ольдена, 4 сезона. Дверь по центру. Сезоны по горизонтали: весна, лето, осень, зима. | P1 | 7 | готово |
| `building.house_village_a.seasonal` | house_village_a.png | `public/assets/buildings/seasonal/house_village_a.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Пустующий дом A, 4 сезона. docs/EVERWOOD_VACANT_HOUSES_ART.md | P1 | 7 | готово |
| `building.house_village_b.seasonal` | house_village_b.png | `public/assets/buildings/seasonal/house_village_b.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Пустующий дом B, 4 сезона. | P1 | 7 | готово |
| `building.house_thomas.unlit` | house_thomas_unlit.png | `public/assets/buildings/lighting/house_thomas_unlit.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Дом Томаса с погашенными стёклами и фонарями, 4 сезона (база для живого света). docs/THOMAS_LIGHTING_ART.md | P1 | 7 | готово |
| `building.house_thomas.home_lit` | house_thomas_home_lit.png | `public/assets/buildings/lighting/house_thomas_home_lit.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Патч группы thomas.home: стёкла и фонари, прозрачный холст по кадру, 4 сезона. docs/THOMAS_LIGHTING_ART.md | P1 | 7 | готово |
| `building.house_village_a.unlit` | house_village_a_unlit.png | `public/assets/buildings/lighting/house_village_a_unlit.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Пустующий дом A, тёмные окна, 4 сезона. docs/THOMAS_LIGHTING_ART.md | P1 | 7 | готово |
| `building.house_village_b.unlit` | house_village_b_unlit.png | `public/assets/buildings/lighting/house_village_b_unlit.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Пустующий дом B, тёмные окна, 4 сезона. docs/THOMAS_LIGHTING_ART.md | P1 | 7 | готово |
| `building.house_thomas.seasonal.shadow` | house_thomas_shadow.png | `public/assets/buildings/seasonal/house_thomas_shadow.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Падающая тень здания (ГПТ Q52), кадры как у building.house_thomas.seasonal; рисуется со смещением света shadowOffset, прозрачность 0.36 днём. | P1 | 24 | готово |
| `building.shop.seasonal.shadow` | shop_seeds_shadow.png | `public/assets/buildings/seasonal/shop_seeds_shadow.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Падающая тень здания (ГПТ Q52), кадры как у building.shop.seasonal; рисуется со смещением света shadowOffset, прозрачность 0.36 днём. | P1 | 24 | готово |
| `building.townhall.seasonal.shadow` | everwood_townhall_shadow.png | `public/assets/buildings/seasonal/everwood_townhall_shadow.png` | 576×144 | PNG (nearest) | да | 4 | 144×144 | низ по центру (72, 144) | — | Падающая тень здания (ГПТ Q52), кадры как у building.townhall.seasonal; рисуется со смещением света shadowOffset, прозрачность 0.36 днём. | P1 | 24 | готово |
| `building.jeweler.seasonal.shadow` | arden_jewelry_studio_shadow.png | `public/assets/buildings/seasonal/arden_jewelry_studio_shadow.png` | 640×144 | PNG (nearest) | да | 4 | 160×144 | низ по центру (80, 144) | — | Падающая тень здания (ГПТ Q52), кадры как у building.jeweler.seasonal; рисуется со смещением света shadowOffset, прозрачность 0.36 днём. | P1 | 24 | готово |
| `building.house_village_a.seasonal.shadow` | house_village_a_shadow.png | `public/assets/buildings/seasonal/house_village_a_shadow.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Падающая тень здания (ГПТ Q52), кадры как у building.house_village_a.seasonal; рисуется со смещением света shadowOffset, прозрачность 0.36 днём. | P1 | 24 | готово |
| `building.house_village_b.seasonal.shadow` | house_village_b_shadow.png | `public/assets/buildings/seasonal/house_village_b_shadow.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Падающая тень здания (ГПТ Q52), кадры как у building.house_village_b.seasonal; рисуется со смещением света shadowOffset, прозрачность 0.36 днём. | P1 | 24 | готово |
| `building.forge` | forge_summer.png | `public/assets/buildings/forge_summer.png` | 112×112 | PNG (nearest) | да | 1 | 112×112 | низ по центру (56, 112) | — | Кузня Дамиана — летний кандидат ГПТ (E1), примерка в игре 31.12; сезоны и тёмные окна после утверждения. | P1 | 24 | готово |
| `building.cafe_sun` | cafe_sun_summer.png | `public/assets/buildings/cafe_sun_summer.png` | 128×112 | PNG (nearest) | да | 1 | 128×112 | низ по центру (64, 112) | — | Кофейня Сандры «Солнце» — летний кандидат ГПТ (E1), примерка в игре 31.12; сезоны и тёмные окна после утверждения. | P1 | 24 | готово |
| `building.bar_bell` | bar_bell_summer.png | `public/assets/buildings/bar_bell_summer.png` | 128×112 | PNG (nearest) | да | 1 | 128×112 | низ по центру (64, 112) | — | Бар «Колокольчик» — летний кандидат ГПТ (E1), примерка в игре 31.12; сезоны и тёмные окна после утверждения. | P1 | 24 | готово |
| `building.house_olden` | house_olden_summer.png | `public/assets/buildings/house_olden_summer.png` | 96×96 | PNG (nearest) | да | 1 | 96×96 | низ по центру (48, 96) | — | Дом Ольдена — летний кандидат ГПТ (E1), примерка в игре 31.12; сезоны и тёмные окна после утверждения. | P1 | 24 | готово |
| `building.salon` | salon_summer.png | `public/assets/buildings/salon_summer.png` | 112×112 | PNG (nearest) | да | 1 | 112×112 | низ по центру (56, 112) | — | Салон Тианы — летний кандидат ГПТ (E1), примерка в игре 31.12; сезоны и тёмные окна после утверждения. | P1 | 24 | готово |
| `building.forge_cold` | forge_summer_cold.png | `public/assets/buildings/forge_summer_cold.png` | 112×112 | PNG (nearest) | да | 1 | 112×112 | низ по центру (56, 112) | — | Кузня Дамиана, горн холодный — кандидат ГПТ, примерка 31.12. | P1 | 24 | готово |
| `building.forge.seasonal` | forge.png | `public/assets/buildings/seasonal/forge.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Кузня Дамиана — 4 сезона (ГПТ, 31.12): весна, лето, осень, зима. | P1 | 24 | готово |
| `building.forge_cold.seasonal` | forge_cold.png | `public/assets/buildings/seasonal/forge_cold.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Кузня Дамиана, горн холодный — 4 сезона (ГПТ, 31.12): весна, лето, осень, зима. | P1 | 24 | готово |
| `building.cafe_sun.seasonal` | cafe_sun.png | `public/assets/buildings/seasonal/cafe_sun.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Кофейня Сандры «Солнце» — 4 сезона (ГПТ, 31.12): весна, лето, осень, зима. | P1 | 24 | готово |
| `building.salon.seasonal` | salon.png | `public/assets/buildings/seasonal/salon.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Салон Тианы — 4 сезона (ГПТ, 31.12): весна, лето, осень, зима. | P1 | 24 | готово |
| `building.bar_bell.seasonal` | bar_bell.png | `public/assets/buildings/seasonal/bar_bell.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Бар «Колокольчик» — 4 сезона (ГПТ, 31.12): весна, лето, осень, зима. | P1 | 24 | готово |
| `building.house_olden.seasonal` | house_olden.png | `public/assets/buildings/seasonal/house_olden.png` | 384×96 | PNG (nearest) | да | 4 | 96×96 | низ по центру (48, 96) | — | Дом Ольдена — 4 сезона (ГПТ, 31.12): весна, лето, осень, зима. | P1 | 24 | готово |
| `building.mailbox.seasonal` | mailbox.png | `public/assets/buildings/seasonal/mailbox.png` | 128×32 | PNG (nearest) | да | 8 | 16×32 | низ по центру (8, 32) | — | Почтовый ящик, 8 кадров (ГПТ Q57): весна/лето/осень/зима × пусто/письмо; кадр = сезон*2 + письмо. | P0 | 25 | готово |
| `building.forge.seasonal.shadow` | forge_shadow.png | `public/assets/buildings/seasonal/forge_shadow.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Падающая тень (ГПТ Q52 R3), 4 кадра, opacity 0.36. | P1 | 25 | готово |
| `building.forge.seasonal.unlit` | forge_unlit.png | `public/assets/buildings/lighting/forge_unlit.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Погашенные окна (ГПТ Q52 R3), 4 сезона; выбирается по графику и присутствию. | P1 | 25 | готово |
| `building.cafe_sun.seasonal.shadow` | cafe_sun_shadow.png | `public/assets/buildings/seasonal/cafe_sun_shadow.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Падающая тень (ГПТ Q52 R3), 4 кадра, opacity 0.36. | P1 | 25 | готово |
| `building.cafe_sun.seasonal.unlit` | cafe_sun_unlit.png | `public/assets/buildings/lighting/cafe_sun_unlit.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Погашенные окна (ГПТ Q52 R3), 4 сезона; выбирается по графику и присутствию. | P1 | 25 | готово |
| `building.bar_bell.seasonal.shadow` | bar_bell_shadow.png | `public/assets/buildings/seasonal/bar_bell_shadow.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Падающая тень (ГПТ Q52 R3), 4 кадра, opacity 0.36. | P1 | 25 | готово |
| `building.bar_bell.seasonal.unlit` | bar_bell_unlit.png | `public/assets/buildings/lighting/bar_bell_unlit.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Погашенные окна (ГПТ Q52 R3), 4 сезона; выбирается по графику и присутствию. | P1 | 25 | готово |
| `building.house_olden.seasonal.shadow` | house_olden_shadow.png | `public/assets/buildings/seasonal/house_olden_shadow.png` | 384×96 | PNG (nearest) | да | 4 | 96×96 | низ по центру (48, 96) | — | Падающая тень (ГПТ Q52 R3), 4 кадра, opacity 0.36. | P1 | 25 | готово |
| `building.house_olden.seasonal.unlit` | house_olden_unlit.png | `public/assets/buildings/lighting/house_olden_unlit.png` | 384×96 | PNG (nearest) | да | 4 | 96×96 | низ по центру (48, 96) | — | Погашенные окна (ГПТ Q52 R3), 4 сезона; выбирается по графику и присутствию. | P1 | 25 | готово |
| `building.salon.seasonal.shadow` | salon_shadow.png | `public/assets/buildings/seasonal/salon_shadow.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Падающая тень (ГПТ Q52 R3), 4 кадра, opacity 0.36. | P1 | 25 | готово |
| `building.salon.seasonal.unlit` | salon_unlit.png | `public/assets/buildings/lighting/salon_unlit.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Погашенные окна (ГПТ Q52 R3), 4 сезона; выбирается по графику и присутствию. | P1 | 25 | готово |
| `building.forge.seasonal.glow` | forge_glow.png | `public/assets/buildings/lighting/forge_glow.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Свечение окон ночью: разница листов ГПТ lit − unlit (Q52 R3), слой без ночного тона. Собрано tools/art/build_e1_glow.py. | P1 | 25 | готово |
| `building.forge_cold.seasonal.glow` | forge_cold_glow.png | `public/assets/buildings/lighting/forge_cold_glow.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Свечение окон ночью: разница листов ГПТ lit − unlit (Q52 R3), слой без ночного тона. Собрано tools/art/build_e1_glow.py. | P1 | 25 | готово |
| `building.cafe_sun.seasonal.glow` | cafe_sun_glow.png | `public/assets/buildings/lighting/cafe_sun_glow.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Свечение окон ночью: разница листов ГПТ lit − unlit (Q52 R3), слой без ночного тона. Собрано tools/art/build_e1_glow.py. | P1 | 25 | готово |
| `building.bar_bell.seasonal.glow` | bar_bell_glow.png | `public/assets/buildings/lighting/bar_bell_glow.png` | 512×112 | PNG (nearest) | да | 4 | 128×112 | низ по центру (64, 112) | — | Свечение окон ночью: разница листов ГПТ lit − unlit (Q52 R3), слой без ночного тона. Собрано tools/art/build_e1_glow.py. | P1 | 25 | готово |
| `building.house_olden.seasonal.glow` | house_olden_glow.png | `public/assets/buildings/lighting/house_olden_glow.png` | 384×96 | PNG (nearest) | да | 4 | 96×96 | низ по центру (48, 96) | — | Свечение окон ночью: разница листов ГПТ lit − unlit (Q52 R3), слой без ночного тона. Собрано tools/art/build_e1_glow.py. | P1 | 25 | готово |
| `building.salon.seasonal.glow` | salon_glow.png | `public/assets/buildings/lighting/salon_glow.png` | 448×112 | PNG (nearest) | да | 4 | 112×112 | низ по центру (56, 112) | — | Свечение окон ночью: разница листов ГПТ lit − unlit (Q52 R3), слой без ночного тона. Собрано tools/art/build_e1_glow.py. | P1 | 25 | готово |

## Растительность и природные объекты

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `veg.tree_oak` | tree_oak.png | `public/assets/vegetation/tree_oak.png` | 192×64 | PNG (nearest) | да | 4 | 48×64 | низ по центру (24, 64) | — | Дуб: 4 кадра 48×64 по сезонам (весна, лето, осень, зима). Ствол внизу по центру. | P0 | 1 | готово |
| `veg.tree_blossom` | tree_blossom.png | `public/assets/vegetation/tree_blossom.png` | 192×64 | PNG (nearest) | да | 4 | 48×64 | низ по центру (24, 64) | — | Цветущее дерево (яблоня/вишня): 4 кадра 48×64 по сезонам; весной — в цвету. | P0 | 1 | готово |
| `veg.tree_pine` | tree_pine.png | `public/assets/vegetation/tree_pine.png` | 128×64 | PNG (nearest) | да | 4 | 32×64 | низ по центру (16, 64) | — | Сосна: 4 кадра 32×64 по сезонам. | P0 | 1 | готово |
| `veg.bush` | bush.png | `public/assets/vegetation/bush.png` | 128×32 | PNG (nearest) | да | 4 | 32×32 | низ по центру (16, 32) | — | Куст: 4 кадра 32×32 по сезонам. | P0 | 1 | готово |
| `veg.weeds` | weeds.png | `public/assets/vegetation/weeds.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | низ по центру (8, 16) | — | Сорняки на заросшем участке: 4 кадра 16×16 по сезонам. | P0 | 1 | готово |
| `veg.stump` | stump.png | `public/assets/vegetation/seasons/stump.png` | 128×32 | PNG (nearest) | да | 4 | 32×32 | низ по центру (16, 32) | — | Пень (1 кадр). 0.7.29: 4 сезона (ГПТ Q63), зимой снег на срезе. | P0 | 1 | готово |
| `nature.rock_small` | rock_small.png | `public/assets/vegetation/rock_small.png` | 32×16 | PNG (nearest) | да | 2 | 16×16 | низ по центру (8, 16) | — | Небольшой камень: 2 варианта 16×16. | P0 | 1 | готово |
| `nature.rock_large` | rock_large.png | `public/assets/vegetation/rock_large.png` | 32×32 | PNG (nearest) | да | 1 | 32×32 | низ по центру (16, 32) | — | Крупный валун 32×32. | P0 | 1 | готово |
| `nature.twig` | twig.png | `public/assets/vegetation/twig.png` | 32×16 | PNG (nearest) | да | 2 | 16×16 | низ по центру (8, 16) | — | Ветки: 2 варианта 16×16. | P0 | 1 | готово |
| `fx.grass_rustle` | grass_rustle.png | `public/assets/fx/grass_rustle.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | центр (8, 8) | — | Шевеление высокой травы, когда сквозь неё проходят. 4 кадр(ов) 16×16. | P1 | 2 | готово |
| `crop.parsnip` | parsnip.png | `public/assets/crops/parsnip.png` | 80×16 | PNG (nearest) | да | 5 | 16×16 | низ по центру (8, 16) | — | Пастернак: 5 кадров роста (семена, всход, молодое растение, развитое растение/цветение, зрелый урожай). Графика подготовлена для будущей реализации земледелия; игровой контент ещё не подключён. | P1 | 2 | готово |
| `crop.strawberry` | strawberry.png | `public/assets/crops/strawberry.png` | 80×16 | PNG (nearest) | да | 5 | 16×16 | низ по центру (8, 16) | — | Клубника: 5 кадров роста (семена, всход, молодое растение, развитое растение/цветение, зрелый урожай). Графика подготовлена для будущей реализации земледелия; игровой контент ещё не подключён. | P1 | 2 | готово |
| `crop.tomato` | tomato.png | `public/assets/crops/tomato.png` | 80×16 | PNG (nearest) | да | 5 | 16×16 | низ по центру (8, 16) | — | Томат: 5 кадров роста (семена, всход, молодое растение, развитое растение/цветение, зрелый урожай). Графика подготовлена для будущей реализации земледелия; игровой контент ещё не подключён. | P1 | 2 | готово |
| `crop.pumpkin` | pumpkin.png | `public/assets/crops/pumpkin.png` | 80×16 | PNG (nearest) | да | 5 | 16×16 | низ по центру (8, 16) | — | Тыква: 5 кадров роста (семена, всход, молодое растение, развитое растение/цветение, зрелый урожай). Графика подготовлена для будущей реализации земледелия; игровой контент ещё не подключён. | P1 | 2 | готово |
| `crop.turnip` | turnip.png | `public/assets/crops/turnip.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Репа: 6 кадров 16×16 в ряд — семена, всход, молодое растение, развитое растение, зрелый урожай (корнеплод виден над землёй), увядшее. Низ кадра = низ клетки грядки, растение по центру. | P0 | 3 | готово |
| `crop.radish` | radish.png | `public/assets/crops/radish.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Редис: 6 кадров 16×16 в ряд — семена, всход, молодое растение, развитое растение, зрелый урожай (красный корнеплод), увядшее. Формат как у crop.parsnip, плюс кадр увядания. | P0 | 3 | готово |
| `crop.peas` | peas.png | `public/assets/crops/peas.png` | 112×32 | PNG (nearest) | да | 7 | 16×32 | низ по центру (8, 32) | — | Горох на опоре-шпалере: 7 кадров 16×32 — семена, всход, молодое растение, развитое растение, цветение, зрелые стручки, увядшее. После сбора растение возвращается к кадру «молодое растение» и плодоносит снова. | P1 | 3 | готово |
| `crop.cucumber` | cucumber.png | `public/assets/crops/cucumber.png` | 112×16 | PNG (nearest) | да | 7 | 16×16 | низ по центру (8, 16) | — | Огурец: лежащее растение с усиками, жёлтые цветы, зелёные продолговатые плоды; кадры seed, sprout, young, grown, flower, ripe, withered. | P1 | 3 | готово |
| `crop.corn` | corn.png | `public/assets/crops/corn.png` | 112×32 | PNG (nearest) | да | 7 | 16×32 | низ по центру (8, 32) | — | Кукуруза: высокий стебель с жёлтыми початками в зелёной обёртке; кадры seed, sprout, young, grown, flower, ripe, withered. | P1 | 3 | готово |
| `crop.zucchini` | zucchini.png | `public/assets/crops/zucchini.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Кабачок: раскидистые широкие листья, продолговатый светло-зелёный плод; кадры seed, sprout, young, grown, ripe, withered. | P1 | 3 | готово |
| `crop.sunflower` | sunflower.png | `public/assets/crops/sunflower.png` | 96×32 | PNG (nearest) | да | 6 | 16×32 | низ по центру (8, 32) | — | Подсолнечник: высокий стебель с жёлтой головкой, семена в центре; кадры seed, sprout, young, grown, ripe, withered. | P1 | 3 | готово |
| `crop.carrot` | carrot.png | `public/assets/crops/carrot.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Морковь: ажурная ботва над оранжевым корнеплодом; кадры seed, sprout, young, grown, ripe, withered. | P1 | 3 | готово |
| `crop.beet` | beet.png | `public/assets/crops/beet.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Свёкла: бордовая верхушка корнеплода и широкие листья с пурпурными жилками; кадры seed, sprout, young, grown, ripe, withered. | P1 | 3 | готово |
| `crop.cabbage` | cabbage.png | `public/assets/crops/cabbage.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Капуста: круглая плотная зелёная розетка, светлый центр; кадры seed, sprout, young, grown, ripe, withered. | P1 | 3 | готово |
| `crop.buckwheat` | buckwheat.png | `public/assets/crops/buckwheat.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Гречиха: тонкие разветвлённые стебли с бело-розовыми цветами и бурыми зёрнами; кадры seed, sprout, young, grown, ripe, withered. | P1 | 3 | готово |
| `crop.leek` | leek.png | `public/assets/crops/leek.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Порей: морозостойкая зелень с толстым белым стеблем; кадры seed, sprout, young, grown, ripe, withered. | P1 | 3 | готово |
| `crop.frostroot` | frostroot.png | `public/assets/crops/frostroot.png` | 96×16 | PNG (nearest) | да | 6 | 16×16 | низ по центру (8, 16) | — | Снежный корень: вымышленный бело-голубой корнеплод с сизыми листьями, без магии; кадры seed, sprout, young, grown, ripe, withered. | P1 | 3 | готово |
| `veg.tree_lifecycle` | tree_lifecycle_native.png | `public/assets/vegetation/seasons/tree_lifecycle_native.png` | 256×256 | PNG (nearest) | да | 16 | 64×64 | низ по центру (32, 64) | — | Жизненный цикл дерева в родном масштабе деревьев: пень 12–14 px, ствол 30×10 / 10×28, дрова 11×8, зимние варианты; 4×4 кадра 64×64. docs/TREE_LIFECYCLE_NATIVE_ART.md | P0 | 1 | готово |
| `veg.seasonal.oak_broad` | oak_broad.png | `public/assets/vegetation/seasons/oak_broad.png` | 256×64 | PNG (nearest) | да | 4 | 64×64 | низ по центру (32, 64) | — | Раскидистый дуб (декор), 4 сезона. | P0 | 1 | готово |
| `veg.seasonal.orchard_apple` | orchard_apple.png | `public/assets/vegetation/seasons/orchard_apple.png` | 224×64 | PNG (nearest) | да | 4 | 56×64 | низ по центру (28, 64) | — | Яблоня (декор, без сбора), 4 сезона. | P0 | 1 | готово |
| `veg.seasonal.spruce_full` | spruce_full.png | `public/assets/vegetation/seasons/spruce_full.png` | 192×64 | PNG (nearest) | да | 4 | 48×64 | низ по центру (24, 64) | — | Густая ель (декор), 4 сезона. | P0 | 1 | готово |
| `veg.seasonal.berry_shrub` | berry_shrub.png | `public/assets/vegetation/seasons/berry_shrub.png` | 192×32 | PNG (nearest) | да | 4 | 48×32 | низ по центру (24, 32) | — | Ягодный куст (декор, без сбора), 4 сезона. | P0 | 1 | готово |
| `veg.rock_weed_lifecycle` | rock_weed_lifecycle.png | `public/assets/vegetation/lifecycle/rock_weed_lifecycle.png` | 128×128 | PNG (nearest) | да | 16 | 32×32 | низ по центру (16, 32) | — | Добыча: малый и большой камень (целый, трещина, глубокая трещина, осыпь), камень/кварц/волокно на земле, осколки, стерня сорняков по сезонам. 4×4 кадра 32×32. | P0 | 1 | готово |
| `veg.seasonal.forest_fern` | forest_fern.png | `public/assets/vegetation/seasons/forest_fern.png` | 128×32 | PNG (nearest) | да | 4 | 32×32 | низ по центру (16, 32) | — | Папоротник у кромки леса, 4 сезона. docs/FOREST_UNDERSTORY_ART.md | P1 | 7 | готово |
| `veg.seasonal.forest_moss` | forest_moss.png | `public/assets/vegetation/seasons/forest_moss.png` | 128×16 | PNG (nearest) | да | 4 | 32×16 | низ по центру (16, 16) | — | Плоский мох у камней и в тени, 4 сезона. docs/FOREST_UNDERSTORY_ART.md | P1 | 7 | готово |
| `veg.seasonal.forest_ledge` | forest_ledge.png | `public/assets/vegetation/seasons/forest_ledge.png` | 192×32 | PNG (nearest) | да | 4 | 48×32 | низ по центру (24, 32) | — | Каменный уступ у кромки (не добывается), 4 сезона. docs/FOREST_UNDERSTORY_ART.md | P1 | 7 | готово |
| `veg.seasonal.forest_roots` | forest_roots.png | `public/assets/vegetation/seasons/forest_roots.png` | 128×16 | PNG (nearest) | да | 4 | 32×16 | низ по центру (16, 16) | — | Корни у взрослых деревьев, 4 сезона. docs/FOREST_UNDERSTORY_ART.md | P1 | 7 | готово |
| `veg.house_shrub_small` | house_shrub_small.png | `public/assets/vegetation/house_shrub_small.png` | 128×48 | PNG (nearest) | да | 4 | 32×48 | низ по центру (16, 48) | — | Куст у дома (ГПТ Q51), 4 сезона: весна, лето, осень, зима. | P1 | 24 | готово |
| `veg.house_shrub_large` | house_shrub_large.png | `public/assets/vegetation/house_shrub_large.png` | 192×48 | PNG (nearest) | да | 4 | 48×48 | низ по центру (24, 48) | — | Большой куст у дома (ГПТ Q51), 4 сезона: весна, лето, осень, зима. | P1 | 24 | готово |
| `veg.house_flower_pot` | house_flower_pot.png | `public/assets/vegetation/house_flower_pot.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | низ по центру (8, 16) | — | Горшок с цветами (ГПТ Q51), 4 сезона: весна, лето, осень, зима. | P1 | 24 | готово |
| `veg.house_ivy` | house_ivy.png | `public/assets/vegetation/house_ivy.png` | 64×32 | PNG (nearest) | да | 4 | 16×32 | низ по центру (8, 32) | — | Вьюнок на стене (ГПТ Q51), 4 сезона: весна, лето, осень, зима. | P1 | 24 | готово |
| `veg.house_window_box` | house_window_box.png | `public/assets/vegetation/house_window_box.png` | 128×16 | PNG (nearest) | да | 4 | 32×16 | низ по центру (16, 16) | — | Ящик с цветами под окном (ГПТ Q51), 4 сезона: весна, лето, осень, зима. | P1 | 24 | готово |
| `veg.tree_birch` | tree_birch.png | `public/assets/vegetation/tree_birch.png` | 192×64 | PNG (nearest) | да | 4 | 48×64 | низ по центру (24, 64) | — | Берёза (ГПТ Q45), 4 сезона. | P1 | 25 | готово |
| `veg.tree_deciduous_small_a` | tree_deciduous_small_a.png | `public/assets/vegetation/tree_deciduous_small_a.png` | 128×48 | PNG (nearest) | да | 4 | 32×48 | низ по центру (16, 48) | — | Малое лиственное дерево A (ГПТ Q45), 4 сезона. | P1 | 25 | готово |
| `veg.tree_deciduous_small_b` | tree_deciduous_small_b.png | `public/assets/vegetation/tree_deciduous_small_b.png` | 128×48 | PNG (nearest) | да | 4 | 32×48 | низ по центру (16, 48) | — | Малое лиственное дерево B (цветёт весной) (ГПТ Q45), 4 сезона. | P1 | 25 | готово |

## Инструменты

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `tool.hoe` | tool_hoe.png | `public/assets/tools/tool_hoe.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка инструмента: мотыга. Анимация использования — отдельный лист на этапе 2. | P2 | 2 | готово |
| `tool.hoe_2` | tool_hoe_2.png | `public/assets/tools/tool_hoe_2.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка улучшенного инструмента: широкая мотыга. Тот же силуэт, что у базового, заметно лучше материал (06.8). | P1 | 6 | готово |
| `tool.watering_can` | tool_watering_can.png | `public/assets/tools/tool_watering_can.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка инструмента: лейка. Анимация использования — отдельный лист на этапе 2. | P2 | 2 | готово |
| `tool.watering_can_2` | tool_watering_can_2.png | `public/assets/tools/tool_watering_can_2.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка улучшенного инструмента: большая лейка. Тот же силуэт, что у базового, заметно лучше материал (06.8). | P1 | 6 | готово |
| `tool.axe` | tool_axe.png | `public/assets/tools/tool_axe.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка инструмента: топор. Анимация использования — отдельный лист на этапе 2. | P2 | 2 | готово |
| `tool.axe_2` | tool_axe_2.png | `public/assets/tools/tool_axe_2.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка улучшенного инструмента: острый топор. Тот же силуэт, что у базового, заметно лучше материал (06.8). | P1 | 6 | готово |
| `tool.pickaxe` | tool_pickaxe.png | `public/assets/tools/tool_pickaxe.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка инструмента: кирка. Анимация использования — отдельный лист на этапе 2. | P2 | 2 | готово |
| `tool.pickaxe_2` | tool_pickaxe_2.png | `public/assets/tools/tool_pickaxe_2.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка улучшенного инструмента: закалённая кирка. Тот же силуэт, что у базового, заметно лучше материал (06.8). | P1 | 6 | готово |
| `tool.scythe` | tool_scythe.png | `public/assets/tools/tool_scythe.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка инструмента: коса. Анимация использования — отдельный лист на этапе 2. | P2 | 2 | готово |
| `tool.axe.overlay` | axe_overlay.png | `public/assets/tools/overlay/axe_overlay.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Инструмент в руках (axe): слой поверх персонажа, раскладка humanoid_32x48 — заполнены строки клипов tool_swing, остальное прозрачно. | P1 | 2 | готово |
| `tool.pickaxe.overlay` | pickaxe_overlay.png | `public/assets/tools/overlay/pickaxe_overlay.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Инструмент в руках (pickaxe): слой поверх персонажа, раскладка humanoid_32x48 — заполнены строки клипов tool_swing, остальное прозрачно. | P1 | 2 | готово |
| `tool.scythe.overlay` | scythe_overlay.png | `public/assets/tools/overlay/scythe_overlay.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Инструмент в руках (scythe): слой поверх персонажа, раскладка humanoid_32x48 — заполнены строки клипов tool_swing, остальное прозрачно. | P1 | 2 | готово |
| `tool.hoe.overlay` | hoe_overlay.png | `public/assets/tools/overlay/hoe_overlay.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Инструмент в руках (hoe): слой поверх персонажа, раскладка humanoid_32x48 — заполнены строки клипов tool_swing, остальное прозрачно. | P1 | 2 | готово |
| `tool.watering_can.overlay` | watering_can_overlay.png | `public/assets/tools/overlay/watering_can_overlay.png` | 256×1632 | PNG (nearest) | да | 272 | 32×48 | ноги (16, 44) | — | Инструмент в руках (watering_can): слой поверх персонажа, раскладка humanoid_32x48 — заполнены строки клипов water, остальное прозрачно. | P1 | 2 | готово |

## Предметы и декор

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `item.parsnip_seeds` | item_parsnip_seeds.png | `public/assets/items/item_parsnip_seeds.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: семена пастернака. | P2 | 2 | готово |
| `item.parsnip` | item_parsnip.png | `public/assets/items/item_parsnip.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: пастернак. | P2 | 2 | готово |
| `item.wood` | item_wood.png | `public/assets/items/item_wood.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: древесина. | P2 | 2 | готово |
| `item.stone` | item_stone.png | `public/assets/items/item_stone.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: камень. | P2 | 2 | готово |
| `item.fiber` | item_fiber.png | `public/assets/items/item_fiber.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: волокно. | P2 | 2 | готово |
| `decor.flower_vase` | flower_vase.png | `public/assets/decor/flower_vase.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | низ по центру (8, 16) | — | Декор для поверхностей мебели: Ваза с цветами. Ставится в слот поверхности, точка привязки — низ по центру. | P1 | 2 | готово |
| `decor.book_stack` | book_stack.png | `public/assets/decor/book_stack.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | низ по центру (8, 16) | — | Декор для поверхностей мебели: Стопка книг. Ставится в слот поверхности, точка привязки — низ по центру. | P1 | 2 | готово |
| `decor.candle` | candle.png | `public/assets/decor/candle.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | низ по центру (8, 16) | — | Декор для поверхностей мебели: Свеча. Ставится в слот поверхности, точка привязки — низ по центру. | P1 | 2 | готово |
| `fx.tool.impact` | tool_impact.png | `public/assets/fx/tool_impact.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | центр (8, 8) | — | Щепки/крошка камня при ударе инструментом. 4 кадр(ов) 16×16. | P1 | 2 | готово |
| `fx.water.pour` | water_pour.png | `public/assets/fx/water_pour.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | центр (8, 8) | — | Струя воды из лейки. 4 кадр(ов) 16×16. | P1 | 2 | готово |
| `item.food_berry_tea` | item_food_berry_tea.png | `public/assets/items/item_food_berry_tea.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: Ягодный чай. | P1 | 2 | готово |
| `item.blueprint` | item_blueprint.png | `public/assets/items/item_blueprint.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: Чертёж. | P1 | 2 | готово |
| `item.seeds_turnip` | item_seeds_turnip.png | `public/assets/items/item_seeds_turnip.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: семена репы (бумажный пакетик с рисунком репы). 16×16, контур как у остальных иконок. | P0 | 3 | готово |
| `item.turnip` | item_turnip.png | `public/assets/items/item_turnip.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: репа (бело-фиолетовый корнеплод с ботвой). 16×16, контур как у остальных иконок. | P0 | 3 | готово |
| `item.seeds_radish` | item_seeds_radish.png | `public/assets/items/item_seeds_radish.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: семена редиса (пакетик с рисунком редиса). 16×16, контур как у остальных иконок. | P0 | 3 | готово |
| `item.radish` | item_radish.png | `public/assets/items/item_radish.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: редис (красный корнеплод с ботвой). 16×16, контур как у остальных иконок. | P0 | 3 | готово |
| `item.seeds_peas` | item_seeds_peas.png | `public/assets/items/item_seeds_peas.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: семена гороха (пакетик с рисунком стручка). 16×16, контур как у остальных иконок. | P1 | 3 | готово |
| `item.peas` | item_peas.png | `public/assets/items/item_peas.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: горох (зелёные стручки). 16×16, контур как у остальных иконок. | P1 | 3 | готово |
| `item.fertilizer_basic` | item_fertilizer_basic.png | `public/assets/items/item_fertilizer_basic.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: простое удобрение (холщовый мешочек). 16×16, контур как у остальных иконок. | P2 | 3 | готово |
| `item.quartz` | item_quartz.png | `public/assets/items/item_quartz.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: кварц — прозрачный кристалл. 16×16. | P1 | 4 | готово |
| `item.ring_copper` | item_ring_copper.png | `public/assets/items/item_ring_copper.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: медное колечко. 16×16. | P1 | 4 | готово |
| `item.pendant_quartz` | item_pendant_quartz.png | `public/assets/items/item_pendant_quartz.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка предмета: кулон: кварц в серебре на цепочке. 16×16. | P1 | 4 | готово |
| `item.festival_brooch` | item_festival_brooch.png | `public/assets/items/item_festival_brooch.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка: брошь «Первоцвет» — медь и жёлтый камень. 16×16. | P1 | 5 | готово |
| `item.painting_spring_meadow` | item_painting_spring_meadow.png | `public/assets/items/item_painting_spring_meadow.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка: маленькая картина в раме — весенний луг. 16×16. | P1 | 5 | готово |
| `item.fertilizer_quality` | item_fertilizer_quality.png | `public/assets/items/item_fertilizer_quality.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка: мешочек хорошего удобрения (зелёная завязка). 16×16. | P1 | 5 | готово |
| `item.paper_lantern` | item_paper_lantern.png | `public/assets/items/item_paper_lantern.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Иконка: бумажный фонарик тёплого цвета. 16×16. | P1 | 5 | готово |
| `item.festival_ribbon` | item_festival_ribbon.png | `public/assets/items/item_festival_ribbon.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Готовая графика ChatGPT (EVERWOOD_FESTIVAL_ART.md). Иконка: розетка-лента призёра ярмарки (1–3 место). | P1 | 5 | готово |
| `item.seeds_strawberry` | item_seeds_strawberry.png | `public/assets/items/item_seeds_strawberry.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена клубники | P1 | 3 | готово |
| `item.strawberry` | item_strawberry.png | `public/assets/items/item_strawberry.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Клубника | P1 | 3 | готово |
| `item.seeds_tomato` | item_seeds_tomato.png | `public/assets/items/item_seeds_tomato.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена томата | P1 | 3 | готово |
| `item.tomato` | item_tomato.png | `public/assets/items/item_tomato.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Томат | P1 | 3 | готово |
| `item.seeds_cucumber` | item_seeds_cucumber.png | `public/assets/items/item_seeds_cucumber.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена огурца | P1 | 3 | готово |
| `item.cucumber` | item_cucumber.png | `public/assets/items/item_cucumber.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Огурец | P1 | 3 | готово |
| `item.seeds_corn` | item_seeds_corn.png | `public/assets/items/item_seeds_corn.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена кукурузы | P1 | 3 | готово |
| `item.corn` | item_corn.png | `public/assets/items/item_corn.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Кукуруза | P1 | 3 | готово |
| `item.seeds_zucchini` | item_seeds_zucchini.png | `public/assets/items/item_seeds_zucchini.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена кабачка | P1 | 3 | готово |
| `item.zucchini` | item_zucchini.png | `public/assets/items/item_zucchini.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Кабачок | P1 | 3 | готово |
| `item.seeds_sunflower` | item_seeds_sunflower.png | `public/assets/items/item_seeds_sunflower.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена подсолнечника | P1 | 3 | готово |
| `item.sunflower` | item_sunflower.png | `public/assets/items/item_sunflower.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Подсолнечник | P1 | 3 | готово |
| `item.seeds_carrot` | item_seeds_carrot.png | `public/assets/items/item_seeds_carrot.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена моркови | P1 | 3 | готово |
| `item.carrot` | item_carrot.png | `public/assets/items/item_carrot.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Морковь | P1 | 3 | готово |
| `item.seeds_beet` | item_seeds_beet.png | `public/assets/items/item_seeds_beet.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена свёклы | P1 | 3 | готово |
| `item.beet` | item_beet.png | `public/assets/items/item_beet.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Свёкла | P1 | 3 | готово |
| `item.seeds_pumpkin` | item_seeds_pumpkin.png | `public/assets/items/item_seeds_pumpkin.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена тыквы | P1 | 3 | готово |
| `item.pumpkin` | item_pumpkin.png | `public/assets/items/item_pumpkin.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Тыква | P1 | 3 | готово |
| `item.seeds_cabbage` | item_seeds_cabbage.png | `public/assets/items/item_seeds_cabbage.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена капусты | P1 | 3 | готово |
| `item.cabbage` | item_cabbage.png | `public/assets/items/item_cabbage.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Капуста | P1 | 3 | готово |
| `item.seeds_buckwheat` | item_seeds_buckwheat.png | `public/assets/items/item_seeds_buckwheat.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена гречихи | P1 | 3 | готово |
| `item.buckwheat` | item_buckwheat.png | `public/assets/items/item_buckwheat.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Гречиха | P1 | 3 | готово |
| `item.seeds_leek` | item_seeds_leek.png | `public/assets/items/item_seeds_leek.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена порея | P1 | 3 | готово |
| `item.leek` | item_leek.png | `public/assets/items/item_leek.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Порей | P1 | 3 | готово |
| `item.seeds_frostroot` | item_seeds_frostroot.png | `public/assets/items/item_seeds_frostroot.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Семена снежного корня | P1 | 3 | готово |
| `item.frostroot` | item_frostroot.png | `public/assets/items/item_frostroot.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Снежный корень | P1 | 3 | готово |
| `item.sapling_oak` | item_sapling_oak.png | `public/assets/items/item_sapling_oak.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Саженец дуба: отдельная иконка из собственного атласа растительности. | P1 | 6 | готово |
| `item.sapling_pine` | item_sapling_pine.png | `public/assets/items/item_sapling_pine.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | Саженец сосны: отдельная иконка из собственного атласа растительности. | P1 | 6 | готово |
| `item.olden_lantern` | item_olden_lantern.png | `public/assets/items/item_olden_lantern.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ: иконка предмета «Фонарь Ольдена» — латунный ратушный фонарь, пролог. Пока заглушка. | P1 | 7 | готово |
| `item.food_sandra_pie` | item_food_sandra_pie.png | `public/assets/items/item_food_sandra_pie.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ: иконка «Яблочный пирог Сандры» — пирог с решёткой на клетчатом полотенце. Пока заглушка. | P1 | 7 | готово |
| `item.food_goat_milk` | item_food_goat_milk.png | `public/assets/items/item_food_goat_milk.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ: иконка «Козье молоко» — стеклянная бутылка с пробкой. Пока заглушка. | P1 | 7 | готово |
| `item.food_goat_cheese` | item_food_goat_cheese.png | `public/assets/items/item_food_goat_cheese.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ: иконка «Козий сыр» — кусок сыра в бумаге. Пока заглушка. | P1 | 7 | готово |
| `item.forage.wild_garlic` | wild_garlic.png | `public/assets/items/forage/wild_garlic.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Черемша» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.primrose` | primrose.png | `public/assets/items/forage/primrose.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Первоцвет» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.morel` | morel.png | `public/assets/items/forage/morel.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Сморчок» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.sorrel` | sorrel.png | `public/assets/items/forage/sorrel.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Щавель» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.wild_strawberry` | wild_strawberry.png | `public/assets/items/forage/wild_strawberry.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Земляника» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.chamomile` | chamomile.png | `public/assets/items/forage/chamomile.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Ромашка» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.chanterelle` | chanterelle.png | `public/assets/items/forage/chanterelle.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Лисичка» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.raspberry` | raspberry.png | `public/assets/items/forage/raspberry.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Малина» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.porcini` | porcini.png | `public/assets/items/forage/porcini.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Белый гриб» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.rosehip` | rosehip.png | `public/assets/items/forage/rosehip.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Шиповник» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.hazelnut` | hazelnut.png | `public/assets/items/forage/hazelnut.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Лесной орех» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.blackberry` | blackberry.png | `public/assets/items/forage/blackberry.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Ежевика» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.pine_cone` | pine_cone.png | `public/assets/items/forage/pine_cone.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Еловая шишка» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.lingonberry` | lingonberry.png | `public/assets/items/forage/lingonberry.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Брусника» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.winter_mushroom` | winter_mushroom.png | `public/assets/items/forage/winter_mushroom.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Зимний опёнок» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.forage.birch_bark` | birch_bark.png | `public/assets/items/forage/birch_bark.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ (Q43): находка «Береста» — иконка 16×16 по MINIMAL_ICONS.md; та же иконка лежит на земле в лесу. | P1 | 13 | готово |
| `item.flour_buckwheat` | item_flour_buckwheat.png | `public/assets/items/item_flour_buckwheat.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ: иконка 16×16: Гречневая мука. 🎨 Q47 (ChatGPT). | P1 | 7 | готово |
| `item.cornmeal` | item_cornmeal.png | `public/assets/items/item_cornmeal.png` | 16×16 | PNG (nearest) | да | 1 | 16×16 | центр (8, 8) | — | 🎨 ГПТ: иконка 16×16: Кукурузная мука. 🎨 Q47 (ChatGPT). | P1 | 7 | готово |

## Освещение и магические эффекты

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `light.window_glow` | window_glow.png | `public/assets/lighting/window_glow.png` | 32×32 | PNG (nearest) | да | 1 | 32×32 | центр (16, 16) | — | Мягкий тёплый свет окна ночью (аддитивное смешивание). | P2 | 2 | готово |
| `light.lantern` | lantern_glow.png | `public/assets/lighting/lantern_glow.png` | 64×64 | PNG (nearest) | да | 1 | 64×64 | центр (32, 32) | — | Ореол фонаря/костра (аддитивный). | P2 | 2 | готово |
| `light.vignette` | vignette.png | `public/assets/lighting/vignette.png` | 640×360 | PNG (linear) | да | 1 | 640×360 | левый верх (0, 0) | — | Мягкая виньетка по краям экрана (вечер и ночь). | P3 | 2 | готово |
| `light.sun_rays` | sun_rays.png | `public/assets/lighting/sun_rays.png` | 640×360 | PNG (linear) | да | 1 | 640×360 | левый верх (0, 0) | — | Золотистые лучи утром и на закате (поверх мира, аддитивно). | P3 | 2 | готово |
| `fx.shadow` | shadow.png | `public/assets/fx/shadow.png` | 16×6 | PNG (nearest) | да | 1 | 16×6 | центр (8, 3) | — | Мягкая тень под персонажем/объектом (полупрозрачная). 1 кадр(ов) 16×6. | P1 | 2 | готово |
| `fx.spell.glow_orb` | spell_glow_orb.png | `public/assets/fx/spell_glow_orb.png` | 256×32 | PNG (nearest) | да | 8 | 32×32 | центр (16, 16) | — | Магия: светящаяся сфера «Светлячок» (бытовая магия). 8 кадр(ов) 32×32. | P1 | 2 | готово |
| `fx.spell.cast_ring` | spell_cast_ring.png | `public/assets/fx/spell_cast_ring.png` | 384×48 | PNG (nearest) | да | 8 | 48×48 | центр (24, 24) | — | Магия: кольцо сотворения у ног во время каста. 8 кадр(ов) 48×48. | P1 | 2 | готово |

## Погода и частицы окружения

| ID | Файл | Путь | Размер | Формат | Прозр. | Кадров | Кадр | Точка привязки | Ориентация | Назначение | Приоритет | Этап | Статус |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `weather.rain` | rain.png | `public/assets/weather/rain.png` | 256×64 | PNG (nearest) | да | 4 | 64×64 | левый верх (0, 0) | — | Капли дождя: 4 кадра 64×64 (повторяемая текстура). | P2 | 2 | готово |
| `weather.petals_wind` | petals_wind.png | `public/assets/weather/petals_wind.png` | 32×8 | PNG (nearest) | да | 4 | 8×8 | центр (4, 4) | — | Лепестки на ветру (погода «цветение»): 4 кадра 8×8. | P2 | 2 | готово |
| `weather.cloud_shadow` | cloud_shadow.png | `public/assets/weather/cloud_shadow.png` | 256×128 | PNG (linear) | да | 1 | 256×128 | левый верх (0, 0) | — | Тень облака, проплывающая по земле. | P3 | 2 | готово |
| `weather.snow` | snow.png | `public/assets/weather/snow.png` | 256×64 | PNG (nearest) | да | 4 | 64×64 | левый верх (0, 0) | — | Снег: 4 кадра 64×64. | P3 | 3 | готово |
| `fx.dust` | dust.png | `public/assets/fx/dust.png` | 32×8 | PNG (nearest) | да | 4 | 8×8 | центр (4, 4) | — | Пыль из-под ног на дорожках. 4 кадр(ов) 8×8. | P1 | 2 | готово |
| `fx.splash` | splash.png | `public/assets/fx/splash.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | центр (8, 8) | — | Брызги на влажной поверхности/мелкой воде. 4 кадр(ов) 16×16. | P1 | 2 | готово |
| `fx.leaf_fall` | leaf_fall.png | `public/assets/fx/leaf_fall.png` | 32×8 | PNG (nearest) | да | 4 | 8×8 | центр (4, 4) | — | Падающий лист (редкие частицы у деревьев). 4 кадр(ов) 8×8. | P1 | 2 | готово |
| `fx.footprint_snow` | footprint_snow.png | `public/assets/fx/footprint_snow.png` | 16×8 | PNG (nearest) | да | 2 | 8×8 | центр (4, 4) | — | След на снегу (левый, правый). 2 кадр(ов) 8×8. | P1 | 2 | готово |
| `fx.water_sparkle` | water_sparkle.png | `public/assets/fx/water_sparkle.png` | 32×8 | PNG (nearest) | да | 4 | 8×8 | центр (4, 4) | — | Блик на воде. 4 кадр(ов) 8×8. | P1 | 2 | готово |
| `fx.status.sparkle` | status_sparkle.png | `public/assets/fx/status_sparkle.png` | 64×16 | PNG (nearest) | да | 4 | 16×16 | центр (8, 8) | — | Искры при получении временного эффекта. 4 кадр(ов) 16×16. | P1 | 2 | готово |

## Раскладка анимаций `humanoid_32x48`

Общий стандарт персонажей (герои и NPC). Кадр 32×48, видимое тело ≈16×32, ноги в точке (16, 44) каждого кадра. Направления строк: вниз, влево, вправо, вверх. Все слои одежды используют ту же раскладку.

Лист 256×1632 px: 8 столбцов × 34 строк, кадр 32×48, точка у ног (16, 44).

| Клип | Строки (вниз / влево / вправо / вверх) | Столбцы | Скорость | Повтор | События (кадр → событие) |
|---|---|---|---|---|---|
| `idle` | 0 / 1 / 2 / 3 | 0, 1, 2, 3 | 4 кадр/с | да | — |
| `walk` | 4 / 5 / 6 / 7 | 0, 1, 2, 3, 4, 5 | цикл на 36 px пути | да | 1 → `footstep_left`, 4 → `footstep_right` |
| `run` | 8 / 9 / 10 / 11 | 0, 1, 2, 3, 4, 5 | цикл на 48 px пути | да | 1 → `footstep_left`, 4 → `footstep_right` |
| `interact` | 12 / 13 / 14 / 15 | 0, 1, 2, 3 | 12 кадр/с | нет | 2 → `item_attach`, 3 → `action_complete` |
| `tool_swing` | 16 / 17 / 18 / 19 | 0, 1, 2, 3, 4, 5 | 14 кадр/с | нет | 3 → `tool_impact`, 5 → `action_complete` |
| `water` | 20 / 21 / 22 / 23 | 0, 1, 2, 3, 4, 5 | 12 кадр/с | нет | 3 → `water_release`, 5 → `action_complete` |
| `sit` | 24 / 25 / 26 / 27 | 0, 1 | 1 кадр/с | да | — |
| `sleep` | 28 (одна строка) | 0, 1 | 1 кадр/с | да | — |
| `cast_magic` | 29 / 30 / 31 / 32 | 0, 1, 2, 3, 4, 5, 6, 7 | 12 кадр/с | нет | 5 → `spell_release`, 7 → `action_complete` |
| `receive_effect` | 33 (одна строка) | 0, 1, 2, 3 | 10 кадр/с | нет | 3 → `action_complete` |

Запланированы (строки добавятся вместе с механиками): `dig`, `plant`, `harvest`, `chop`, `mine`, `fish`, `carry`, `eat`, `read`, `cook`, `craft`, `wave`, `dance`.

## Раскладка анимаций `humanoid_farm_32x48`

Дополнительный лист фермерских действий (этап 03): посадка и сбор, тот же кадр 32×48 и точка (16,44). Подключается вместо клипа interact, когда готов.

Лист 256×384 px: 8 столбцов × 8 строк, кадр 32×48, точка у ног (16, 44).

| Клип | Строки (вниз / влево / вправо / вверх) | Столбцы | Скорость | Повтор | События (кадр → событие) |
|---|---|---|---|---|---|
| `plant` | 0 / 1 / 2 / 3 | 0, 1, 2, 3, 4, 5 | 12 кадр/с | нет | 3 → `item_attach`, 5 → `action_complete` |
| `harvest` | 4 / 5 / 6 / 7 | 0, 1, 2, 3, 4, 5 | 12 кадр/с | нет | 3 → `item_attach`, 5 → `action_complete` |

## Раскладка анимаций `humanoid_work_32x48`

Дополнительный лист рабочего цикла NPC (этап 04.3): клип work, 6 кадров на направление (строки: вниз, влево, вправо, вверх), столбцы 6–7 пусты. Тот же кадр 32×48 и точка ног (16,44), что у humanoid_32x48. Предметы в руках нарисованы в кадрах. Подключается к жителю через sheets в npcs.json; цикл не двигает NPC и не меняет коллизию.

Лист 256×192 px: 8 столбцов × 4 строк, кадр 32×48, точка у ног (16, 44).

| Клип | Строки (вниз / влево / вправо / вверх) | Столбцы | Скорость | Повтор | События (кадр → событие) |
|---|---|---|---|---|---|
| `work` | 0 / 1 / 2 / 3 | 0, 1, 2, 3, 4, 5 | 6 кадр/с | да | — |

## Раскладка анимаций `quadruped_32x24`

Стандарт четвероногих (собаки, коза): кадр 32×24, лапы (16,22). Направления: вниз, вбок (вправо), вверх; влево — зеркало «вбок», если окрас симметричен. Схема — docs/art/references/layout_quadruped_32x24.png. Движок животных — в работе (MODULAR_ART_MASTER_PLAN.md §2).

Лист 256×408 px: 8 столбцов × 17 строк, кадр 32×24, точка у ног (16, 22).

| Клип | Строки (вниз / влево / вправо / вверх) | Столбцы | Скорость | Повтор | События (кадр → событие) |
|---|---|---|---|---|---|
| `idle` | 0 / — / — / 2 | 0, 1, 2, 3 | 4 кадр/с | да | — |
| `walk` | 3 / — / — / 5 | 0, 1, 2, 3, 4, 5 | 8 кадр/с | да | — |
| `run` | 6 / — / — / 8 | 0, 1, 2, 3, 4, 5 | 12 кадр/с | да | — |
| `sit` | 9 / — / — / 11 | 0, 1 | 2 кадр/с | да | — |
| `lie` | — / — / — / — | 0, 1 | 2 кадр/с | да | — |
| `sleep` | — / — / — / — | 0, 1 | 2 кадр/с | да | — |
| `eat` | — / — / — / — | 0, 1, 2, 3 | 6 кадр/с | да | — |
| `drink` | — / — / — / — | 0, 1, 2, 3 | 6 кадр/с | да | — |
| `react` | 16 / — / — / — | 0, 1, 2, 3 | 8 кадр/с | нет | — |

## Раскладка тайлсета фермы `tiles.farm`

Сетка 16 столбцов, тайл 16×16. Номер = позиция в сетке (слева направо, сверху вниз). Свободные номера — резерв для автотайлов воды/дорожек и сезонных вариантов.

| № | Столбец, строка | Назначение | Непроходим | Поверхность |
|---|---|---|---|---|
| 0 | 0, 0 | grass_a | нет | grass |
| 1 | 1, 0 | grass_b | нет | grass |
| 2 | 2, 0 | grass_c | нет | grass |
| 3 | 3, 0 | grass_overgrown | нет | grass |
| 4 | 4, 0 | dirt | нет | dirt |
| 5 | 5, 0 | grass_shadow | нет | grass |
| 6 | 6, 0 | stone_path_a | нет | stone |
| 7 | 7, 0 | stone_path_b | нет | stone |
| 8 | 8, 0 | water_deep | да | water |
| 9 | 9, 0 | water_shallow | да | water |
| 10 | 10, 0 | shore_sand | нет | sand |
| 11 | 11, 0 | tall_grass | нет | tall_grass |
| 12 | 12, 0 | clover | нет | grass |
| 13 | 13, 0 | flowers_yellow | нет | grass |
| 14 | 14, 0 | flowers_pink | нет | grass |
| 15 | 15, 0 | flowers_white | нет | grass |
| 16 | 0, 1 | fence_h | да | grass |
| 17 | 1, 1 | fence_v | да | grass |
| 18 | 2, 1 | fence_post | да | grass |
| 19 | 3, 1 | fence_broken | нет | grass |
| 20 | 4, 1 | forest_dense | да | grass |
| 21 | 5, 1 | forest_edge | да | grass |
| 22 | 6, 1 | cliff | да | grass |
| 23 | 7, 1 | wooden_bridge | нет | wood |
| 24 | 8, 1 | tilled_soil | нет | dirt |
| 25 | 9, 1 | tilled_watered | нет | mud |
| 26 | 10, 1 | flowers_blue | нет | grass |
| 27 | 11, 1 | pebbles | нет | stone |
| 28 | 12, 1 | lily_pads | да | grass |
| 29 | 13, 1 | reeds | да | grass |
| 30 | 14, 1 | dirt_road | нет | dirt |
| 31 | 15, 1 | path_edge_grass | нет | dirt |
| 32 | 0, 2 | stone_path_edge_0 | нет | stone |
| 33 | 1, 2 | stone_path_edge_1 | нет | stone |
| 34 | 2, 2 | stone_path_edge_2 | нет | stone |
| 35 | 3, 2 | stone_path_edge_3 | нет | stone |
| 36 | 4, 2 | stone_path_edge_4 | нет | stone |
| 37 | 5, 2 | stone_path_edge_5 | нет | stone |
| 38 | 6, 2 | stone_path_edge_6 | нет | stone |
| 39 | 7, 2 | stone_path_edge_7 | нет | stone |
| 40 | 8, 2 | stone_path_edge_8 | нет | stone |
| 41 | 9, 2 | stone_path_edge_9 | нет | stone |
| 42 | 10, 2 | stone_path_edge_10 | нет | stone |
| 43 | 11, 2 | stone_path_edge_11 | нет | stone |
| 44 | 12, 2 | stone_path_edge_12 | нет | stone |
| 45 | 13, 2 | stone_path_edge_13 | нет | stone |
| 46 | 14, 2 | stone_path_edge_14 | нет | stone |
| 47 | 15, 2 | stone_path_edge_15 | нет | stone |
| 48 | 0, 3 | dirt_path_edge_0 | нет | dirt |
| 49 | 1, 3 | dirt_path_edge_1 | нет | dirt |
| 50 | 2, 3 | dirt_path_edge_2 | нет | dirt |
| 51 | 3, 3 | dirt_path_edge_3 | нет | dirt |
| 52 | 4, 3 | dirt_path_edge_4 | нет | dirt |
| 53 | 5, 3 | dirt_path_edge_5 | нет | dirt |
| 54 | 6, 3 | dirt_path_edge_6 | нет | dirt |
| 55 | 7, 3 | dirt_path_edge_7 | нет | dirt |
| 56 | 8, 3 | dirt_path_edge_8 | нет | dirt |
| 57 | 9, 3 | dirt_path_edge_9 | нет | dirt |
| 58 | 10, 3 | dirt_path_edge_10 | нет | dirt |
| 59 | 11, 3 | dirt_path_edge_11 | нет | dirt |
| 60 | 12, 3 | dirt_path_edge_12 | нет | dirt |
| 61 | 13, 3 | dirt_path_edge_13 | нет | dirt |
| 62 | 14, 3 | dirt_path_edge_14 | нет | dirt |
| 63 | 15, 3 | dirt_path_edge_15 | нет | dirt |

## Раскладка тайлсета интерьера `tiles.interior`

Сетка 16 столбцов, тайл 16×16. Номер = позиция в сетке (слева направо, сверху вниз). Свободные номера — резерв для автотайлов воды/дорожек и сезонных вариантов.

| № | Столбец, строка | Назначение | Непроходим | Поверхность |
|---|---|---|---|---|
| 0 | 0, 0 | void | да | none |
| 1 | 1, 0 | wall_top | да | none |
| 2 | 2, 0 | wall_face | да | none |
| 3 | 3, 0 | floor_base | нет | wood |
| 4 | 4, 0 | door_mat | нет | wood |
| 5 | 5, 0 | window | да | none |
| 6 | 6, 0 | wall_side | да | none |
| 7 | 7, 0 | threshold | нет | wood |

## Мебель: ориентации, площадь, точки взаимодействия

| Мебель | Ориентация | Спрайт | Площадь (тайлы) | Коллайдер (px от левого верха площади) | Точки взаимодействия | Поверхности |
|---|---|---|---|---|---|---|
| Простая кровать | down | `furniture.bed_simple.down` | 2×3 | 1,6 30×41 | sleep (sleep, взгляд down) | — |
| Простая кровать | left | `furniture.bed_simple.left` | 3×2 | 1,4 46×27 | sleep (sleep, взгляд left) | — |
| Простая кровать | right | `furniture.bed_simple.right` | 3×2 | 1,4 46×27 | sleep (sleep, взгляд right) | — |
| Деревянный стул | down | `furniture.chair_wood.down` | 1×1 | 3,4 10×11 | sit (sit, взгляд down) | — |
| Деревянный стул | up | `furniture.chair_wood.up` | 1×1 | 3,4 10×11 | sit (sit, взгляд up) | — |
| Деревянный стул | left | `furniture.chair_wood.left` | 1×1 | 3,4 10×11 | sit (sit, взгляд left) | — |
| Деревянный стул | right | `furniture.chair_wood.right` | 1×1 | 3,4 10×11 | sit (sit, взгляд right) | — |
| Небольшой стол | down | `furniture.table_small.down` | 2×2 | 1,8 30×22 | inspect (interact, взгляд up) | left, right |
| Небольшой стол | right | `furniture.table_small.right` | 2×2 | 4,4 24×26 | inspect (interact, взгляд right) | top, bottom |
| Деревянный сундук | down | `furniture.chest_wood.down` | 1×1 | 1,3 14×12 | open_storage (interact, взгляд up) | — |
| Деревянный сундук | left | `furniture.chest_wood.left` | 1×1 | 2,3 12×12 | open_storage (interact, взгляд right) | — |
| Деревянный сундук | right | `furniture.chest_wood.right` | 1×1 | 2,3 12×12 | open_storage (interact, взгляд left) | — |
| Напольный светильник | down | `furniture.lamp_floor.down` | 1×1 | 4,6 8×9 | toggle_light (interact, взгляд up) | — |
| Деревянная дверь | down | `furniture.door_wood.down` | 1×1 | 0,8 16×8 | toggle_door (interact, взгляд up) | — |
| Деревянная дверь | left | `furniture.door_wood.left` | 1×1 | 4,0 8×16 | toggle_door (interact, взгляд right) | — |
| Диван на двоих | down | `furniture.sofa_two.down` | 3×1 | 1,3 46×12 | sit (sit, взгляд down); sit (sit, взгляд down) | — |
| Каменный очаг | down | `furniture.hearth_stone.down` | 3×2 | 2,20 44×27 | — | — |

## Звук (необязательно, свободные лицензии)

Звуки не входят в зону ответственности художника; файлы можно подобрать из бесплатных библиотек (CC0) и положить по путям ниже. Без файлов игра работает молча.

| ID | Путь | Тип | Назначение |
|---|---|---|---|
| `music.menu` | `public/audio/music/menu_theme.mp3` | music | Главное меню |
| `music.intro` | `public/audio/music/intro_arrival.mp3` | music | Вступление: повозка, приезд |
| `music.farm_spring_day` | `public/audio/music/farm_spring_day.mp3` | music | Ферма, весна, день |
| `music.farm_summer_day` | `public/audio/music/farm_summer_day.mp3` | music | Ферма, лето, день |
| `music.farm_autumn_day` | `public/audio/music/farm_autumn_day.mp3` | music | Ферма, осень, день |
| `music.farm_winter_day` | `public/audio/music/farm_winter_day.mp3` | music | Ферма, зима, день |
| `music.farm_evening` | `public/audio/music/farm_evening.mp3` | music | Ферма, вечер |
| `music.farm_night` | `public/audio/music/farm_night.mp3` | music | Ферма и дом ночью, очень тихо |
| `music.town_day` | `public/audio/music/town_day.mp3` | music | Город днём |
| `music.town_day_winter` | `public/audio/music/town_day_winter.mp3` | music | Город зимой днём |
| `music.town_evening` | `public/audio/music/town_evening.mp3` | music | Город вечером |
| `music.town_rain` | `public/audio/music/town_rain.mp3` | music | Дождь: город и ферма |
| `music.home` | `public/audio/music/home.mp3` | music | Дом героя |
| `music.shop_thomas` | `public/audio/music/shop_thomas.mp3` | music | Лавка Томаса |
| `music.arden_house` | `public/audio/music/arden_house.mp3` | music | Дом Арденов |
| `music.townhall` | `public/audio/music/townhall.mp3` | music | Ратуша |
| `music.everwood_forest` | `public/audio/music/everwood_forest.mp3` | music | Лес Эвервуд |
| `music.ancient_magic` | `public/audio/music/ancient_magic.mp3` | music | Древняя магия, Ольден (сцены) |
| `music.festival_spring_harvest` | `public/audio/music/festival_spring_harvest.mp3` | music | Весенний фестиваль урожая |
| `music.festival_summer_lanterns` | `public/audio/music/festival_summer_lanterns.mp3` | music | Летний фестиваль фонарей |
| `music.exhibition_selin` | `public/audio/music/exhibition_selin.mp3` | music | Выставка Селин |
| `music.scene_warm` | `public/audio/music/scene_warm.mp3` | music | Сцена: тепло, дружба |
| `music.scene_sad` | `public/audio/music/scene_sad.mp3` | music | Сцена: грусть |
| `music.scene_funny` | `public/audio/music/scene_funny.mp3` | music | Сцена: смешно |
| `music.scene_tense` | `public/audio/music/scene_tense.mp3` | music | Сцена: напряжение |
| `ambience.farm_day` | `public/audio/ambience/farm_day_birds.mp3` | ambience | Улица днём: ветер, птицы, листва |
| `ambience.night_wind` | `public/audio/ambience/night_wind.mp3` | ambience | Улица ночью: тихий ветер |
| `ambience.grey_wind` | `public/audio/ambience/grey_wind.mp3` | ambience | Дождь и зима: ветер, вороны вдали |
| `ambience.river` | `public/audio/ambience/river_water.mp3` | ambience | Вода рядом: громкость по расстоянию |
| `sfx.ui_click` | `public/audio/sfx/ui_click.mp3` | sfx | Нажатие кнопки интерфейса |
| `sfx.ui_hover` | `public/audio/sfx/ui_hover.mp3` | sfx | Наведение на кнопку |
| `sfx.text_advance` | `public/audio/sfx/text_advance.mp3` | sfx | Следующая реплика диалога |
| `sfx.cart` | `public/audio/sfx/cart.mp3` | sfx | Повозка во вступлении |
| `sfx.door` | `public/audio/sfx/door.mp3` | sfx | Деревянная дверь |
| `sfx.mailbox` | `public/audio/sfx/mailbox.mp3` | sfx | Почтовый ящик: письмо |
| `sfx.save` | `public/audio/sfx/save.mp3` | sfx | Сохранение |
| `sfx.footstep_grass` | `public/audio/sfx/footstep_grass_1.mp3` | sfx | Шаги по траве |
| `sfx.footstep_path` | `public/audio/sfx/footstep_path_1.mp3` | sfx | Шаги по камню |
| `sfx.footstep_dirt` | `public/audio/sfx/footstep_dirt_1.mp3` | sfx | Шаги по земле и грунтовой дороге |
| `sfx.footstep_wood` | `public/audio/sfx/footstep_wood_1.mp3` | sfx | Шаги по деревянному полу |
| `sfx.footstep_sand` | `public/audio/sfx/footstep_sand.mp3` | sfx | Шаги по песку |
| `sfx.tool_chop` | `public/audio/sfx/tool_chop_1.mp3` | sfx | Удар топора по дереву |
| `sfx.tool_mine` | `public/audio/sfx/tool_mine.mp3` | sfx | Удар кирки по камню |
| `sfx.tool_cut` | `public/audio/sfx/tool_cut.mp3` | sfx | Коса срезает траву |
| `sfx.water_pour` | `public/audio/sfx/water_pour.mp3` | sfx | Полив из лейки |
| `sfx.chest_open` | `public/audio/sfx/chest_open.mp3` | sfx | Сундук |
| `sfx.lamp_toggle` | `public/audio/sfx/lamp_toggle.mp3` | sfx | Лампа: зажечь/погасить |
| `sfx.build_place` | `public/audio/sfx/build_place.mp3` | sfx | Мебель поставлена |
| `sfx.build_error` | `public/audio/sfx/build_error.mp3` | sfx | Нельзя поставить |
| `sfx.spell_glow` | `public/audio/sfx/spell_glow.mp3` | sfx | Заклинание: свет |
| `sfx.spell_nature` | `public/audio/sfx/spell_nature.mp3` | sfx | Заклинание: природа |
| `sfx.spell_ancient` | `public/audio/sfx/spell_ancient.mp3` | sfx | Заклинание: древняя магия |
| `sfx.eat` | `public/audio/sfx/eat.mp3` | sfx | Еда и питьё |
| `sfx.effect_gain` | `public/audio/sfx/effect_gain.mp3` | sfx | Получен эффект |
| `sfx.hoe` | `public/audio/sfx/hoe_1.mp3` | sfx | Мотыга рыхлит землю |
| `sfx.plant` | `public/audio/sfx/plant.mp3` | sfx | Посадка семени |
| `sfx.harvest` | `public/audio/sfx/harvest.mp3` | sfx | Сбор урожая |
| `sfx.coins` | `public/audio/sfx/coins.mp3` | sfx | Покупка и продажа |
| `sfx.ui_cancel` | `public/audio/sfx/ui_cancel.mp3` | sfx | Закрыть окно / отмена |
| `sfx.knock` | `public/audio/sfx/knock.mp3` | sfx | Стук в чужую дверь |
| `sfx.sleep` | `public/audio/sfx/sleep.mp3` | sfx | Конец дня, сон |
| `sfx.rock_break` | `public/audio/sfx/rock_break.mp3` | sfx | Камень рассыпался |
| `sfx.tree_fall` | `public/audio/sfx/tree_fall.mp3` | sfx | Дерево упало |
| `sfx.tool_miss` | `public/audio/sfx/tool_miss.mp3` | sfx | Взмах мимо цели |
| `sfx.pickup` | `public/audio/sfx/pickup.mp3` | sfx | Подобрать предмет с земли |
| `sfx.quest_complete` | `public/audio/sfx/quest_complete.mp3` | sfx | Задание выполнено |
| `sfx.letter_new` | `public/audio/sfx/letter_new.mp3` | sfx | Пришло письмо |
