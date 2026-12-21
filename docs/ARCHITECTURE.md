# ARCHITECTURE — устройство Everroot Valley

## Технологии

TypeScript (strict) · PixiJS 8 (WebGL) · Vite · Vitest · IndexedDB · JSON-данные · Web Audio API · GitHub Pages.
Без серверов и платных API. Шрифты подключены через @fontsource и собираются в бандл, поэтому игра работает офлайн после первой загрузки.

## Принципы

1. **Данные отдельно от логики.** Весь контент лежит в `public/data/*.json` и картах Tiled (`.tmj/.tsj`): персонажи, предметы, мебель, сценарии, эффекты, заклинания, открытия, задания, освещение, звуки, строки интерфейса. Новый контент добавляется без изменения кода.
2. **Постоянные уникальные идентификаторы.** Для определений — `категория.имя` (`entity.tree_oak`, `furniture.chair_wood`, `spell.household.glow`). Для экземпляров — `карта:имя` (`farm:tree_007`, `farmhouse:furniture_3`). После выхода сохранений id не меняются.
3. **Ассеты только по id.** Код не знает путей к файлам. AssetManager подставляет помеченную техническую заглушку, если файла нет, поэтому замена графики не трогает логику.
4. **Симуляция отдельно от отрисовки.** Фиксированный шаг 1/60 с, не больше 5 шагов за кадр (остаток отбрасывается, а не «догоняется»). Отрисовка интерполирует положение между шагами. Скорость не зависит от FPS. При скрытой вкладке симуляция стоит, ввод сбрасывается, шаги не копятся.
5. **Чистая логика тестируется без графики.** Мотор, анимации, коллизии, навигация, строительство, характеристики, магия и сценарии — обычные классы без PixiJS.
6. **Пиксели без размытия.** Масштаб мира целочисленный: короткая сторона экрана вмещает около 360 px мира. Камера стоит на целых пикселях, рендер — в физических пикселях устройства, текстуры — nearest.

## Каталоги

```
public/data/            контент (JSON, карты Tiled, локализация)
public/assets/          оригинальная графика (появляется по ASSET_MANIFEST)
src/Game.ts             приложение: PixiJS, цикл с фиксированным шагом, сцены, затемнение, настройки
src/core/               ядро: события, время, календарь, состояние мира, ассеты, ввод, сущности, контент, сессия
src/systems/            игровые системы (в основном чистая логика)
src/world/              мир: карты, отрисовка, персонаж, мотор, состояния, строительство, слои
src/scenes/             экраны: главное меню, создание персонажа, сюжетная сцена, мир
src/ui/                 DOM-интерфейс поверх холста: HUD, панели, диалоги, сенсорное управление
tools/                  генераторы карт, проверка данных, генератор ASSET_MANIFEST
tests/                  Vitest
docs/                   документация и эталоны стиля
```

Интерфейс сделан на DOM поверх WebGL-холста. Так кириллица и поля ввода работают нативно (мобильная клавиатура, доступность), а рамки подключаются из 9-slice-ассетов через `border-image`. Мир, персонажи и эффекты рисует PixiJS.

## Модули (требование ТЗ → файл)

| Модуль | Файл | Состояние |
|---|---|---|
| GameClock | `core/GameClock.ts` | реализован: 10 мин = 7 с, 06:00–02:00, причины паузы, без накопления ошибок |
| CalendarSystem | `core/CalendarSystem.ts` | реализован: 28 дней × 4 сезона, неделя |
| WorldState | `core/WorldState.ts` | реализован: флаги, изменения объектов, просмотренные сцены, галерея |
| EventBus | `core/EventBus.ts` | реализован |
| AssetManager | `core/AssetManager.ts` + `PlaceholderFactory.ts` | реализован: загрузка по манифесту, кадры, заглушки, URL для DOM |
| InputManager | `core/InputManager.ts` + `ui/TouchControls.ts` | реализован: действия вместо клавиш, джойстик, мультитач, без автоповтора |
| EntityManager | `core/EntityManager.ts` | реализован |
| CameraController | `systems/CameraController.ts` | реализован: плавно, в границах, целые пиксели, масштаб |
| CollisionSystem | `systems/CollisionSystem.ts` | реализован: тайлы и пространственный хеш, скольжение, огибание углов, проверка прямой видимости |
| AnimationSystem → AnimationController | `systems/AnimationSystem.ts` | реализован: клипы из данных, фаза от пройденного пути, события кадров |
| CharacterMotor | `world/CharacterMotor.ts` | реализован: 8 направлений, 64 px/с, режим Shift, модификаторы скорости, интерполяция |
| CharacterStateMachine | `world/CharacterStateMachine.ts` | реализован: правила состояний, запреты, ActionBuffer |
| Character | `world/Character.ts` | общий класс для игрока и NPC |
| MapLoader / TileMapSystem | `world/TileMap.ts`, `world/TileMapRenderer.ts` | реализован: формат Tiled, стандартные слои, запекание в текстуры |
| WorldManager | `scenes/WorldScene.ts` (`loadMap`, `transition`) | реализован: переходы с затемнением и безопасной позицией |
| WorldObjectSystem | `WorldScene` + `entities.json` | реализован: сущности карт, изменения сохраняются в WorldState |
| NavigationSystem | `systems/NavigationSystem.ts` | реализован: A*, 8 направлений без срезания углов, сглаживание, запас 1 px, PathFollower |
| InteractionSystem | `WorldScene.collectInteractables/findTarget/approach` | реализован: ручное и автоматическое взаимодействие, не через стены |
| BuildingSystem | `systems/BuildingSystem.ts` + `world/BuildMode.ts` | реализован: Build Mode, команды, отмена и повтор, атомарность, проверка выхода |
| InteriorSystem | карты интерьеров + зоны `room`/`buildable`, `RoomRenderer` | реализован: полы и обои по комнатам |
| ReservationSystem | `systems/ReservationSystem.ts` | реализован (не сохраняется) |
| LightingSystem | `systems/LightingSystem.ts` + `world/WorldLayers.ts` (`LightLayer`) | реализован: суточный цикл, окна, светильники, свет заклинаний |
| SurfaceSystem / EnvironmentalReactionSystem | `systems/EnvironmentSystem.ts`, `surfaces.json` | реализован: звук шага, частицы по поверхности, листья, блики |
| Stats (Health/Energy/Mana) | `systems/CharacterStats.ts` (`StatsSystem`) | реализован |
| StatusEffectSystem | `systems/CharacterStats.ts` | реализован: 4 правила суммирования, регенерация |
| SkillSystem / UnlockSystem | `systems/ProgressionSystem.ts` | реализован |
| MagicSystem / SpellRegistry / ManaSystem / SpellUnlockSystem | `systems/MagicSystem.ts` (+ мана в Stats, открытие через UnlockSystem) | реализован, одно тестовое заклинание |
| InventorySystem | `systems/InventorySystem.ts` + `ui/WorldPanels.ts` | реализован |
| DialogueSystem / CutsceneSystem | `systems/CutsceneSystem.ts` + `ui/VNPresenter.ts` | реализован: один движок, два режима |
| SaveSystem | `systems/SaveSystem.ts` | реализован: IndexedDB, версия 2, миграции |
| QuestSystem | `systems/QuestSystem.ts` | трекер заданий по флагам; полная модель — этап 3 |
| NPCSystem, RelationshipSystem, ReputationSystem, MemorySystem | `systems/*` | модели данных и точки интеграции |
| FarmingSystem, EconomySystem, WeatherSystem | `systems/*` | модели данных (этап 3) |

## Игровой цикл

```
requestAnimationFrame
  frameDt = min(0.25, now − last)
  accumulator += frameDt
  while accumulator ≥ 1/60 и шагов < 5:
      scene.fixedUpdate(1/60)        — ввод, мотор, анимации, время, зоны, взаимодействие
      input.endFrame()
  если 5 шагов — accumulator = 0       (без лавины догоняющих шагов)
  scene.render(accumulator / step)     — интерполяция, камера, освещение, HUD
```

## Персонаж

`Character` = `CharacterMotor` (дробные координаты ног, коллайдер 10×6, скольжение) + `AnimationController` (клипы из `assets.json`) + `CharacterStateMachine` (что можно делать сейчас) + `CharacterView` (слои: база, одежда, инструмент).

- Ходьба и бег: фаза шага привязана к пройденному расстоянию. Упёрся — стоишь. При смене направления фаза сохраняется, повторный `play()` клип не перезапускает.
- Действия (`playAction`) играют клип, и эффект применяется **на событии кадра**: `tool_impact`, `water_release`, `item_attach`, `spell_release`. Обработчики защищены от повторного применения.
- `ActionBuffer` хранит до 2 нажатий за 350 мс. Ручное движение отменяет прерываемые состояния (сидение, автоматический маршрут) и снимает резервации через `onExit`.

## Карты и слои

Формат Tiled. Имена слоёв без учёта регистра:

| Слой | Тип | Назначение |
|---|---|---|
| Ground, Floor, Terrain, Water, Paths, Decorations, Vegetation, Walls | тайлы | под персонажами |
| Windows, Doors | тайлы | поверх пола и обоев комнаты |
| Overlays | тайлы | поверх персонажей (кроны, навесы) |
| Collision | тайлы | любой тайл непроходим, не рисуется |
| Navigation | тайлы | запрет автомаршрута, не рисуется (заготовка) |
| Entities / Objects / Vegetation | объекты | сущности (`entity` = id определения, `name` = постоянный id) |
| Furniture | объекты | начальная мебель (`furniture`, `orientation`) |
| Zones | объекты | `spawn`, `exit` (`target`, `spawn`, `facing`, `condition`, `script`), `room` (`floor`, `wallpaper`), `buildable` (`where`, `exitCells`, `requires`) |
| Lighting | объекты | источники света (`asset`, `radius`, `when`, `color`) |

Тайлы несут свойства `collides`, `surface`, `stubColor/stubPattern` (для заглушек). Карты зарегистрированы в `content.json`. Генераторы (`npm run map:farm`, `tools/generate-interior-map.mjs`) нужны только для первого создания; дальше карты правятся в Tiled.

## Строительство

`BuildingSystem` — команды `place/move/rotate/remove/placeDecor/removeDecor/setStyle` с `apply/revert`. Каждая команда сначала полностью проверяет условия, потом меняет состояние. Проверки: ориентация, участок (`buildable`), права (`requires`), стены и вода, пересечения, клетка игрока, **связность всех свободных клеток с выходом**, наличие предмета, место в сумке. История отмены живёт в пределах сеанса строительства и не сохраняется. Мебель на карте становится частью сохранения после первого посещения (`seedFromMap`).

## Сохранения

`SaveData` версии 2: профиль, позиция и карта, время, календарь, мир, инвентарь, отношения, память, репутация и `ext` — состояние систем этапа 02 через `SaveHook` (`stats`, `effects`, `skills`, `unlocks`, `magic`, `building` — мебель, хранилища, полы, обои, состояние светильников; `quests`). Миграция `1 → 2` добавляет значения по умолчанию. Не сохраняются ввод, резервации, история строительства и активные анимации.

## Сценарии

Один интерпретатор (`ScriptRunner`) для кат-сцен и диалогов. Шаги: фон, иллюстрация, персонажи и слоты, эмоции, одежда, реплики, выбор с условиями и последствиями, метки и переходы, эффекты (флаги, отношения, память NPC, репутация, игровые действия), музыка, звуки, затемнение, галерея. Подстановки `{player.name}`, род `{g:пришёл|пришла}`, переменные в id ассетов.

## Добавить контент без кода

- **Предмет:** запись в `items.json` (+ иконка в `assets.json`).
- **Мебель:** запись в `furniture.json` (ориентации, площадь, коллайдеры, точки взаимодействия, поверхности) + предмет + спрайты. Новый тип функции — обработчик в `WorldScene.runFurniture`.
- **Эффект:** `status_effects.json`.
- **Заклинание:** `spells.json`. Новый вид результата — `registry.registerHandler()` в `SessionSystems`.
- **Открытие:** `unlocks.json`.
- **Карта:** `.tmj` в Tiled + строка в `content.json`.
- **Диалог или сцена:** файл в `cutscenes/` или `dialogues/` + путь в `content.json`.

## Проверка качества

- `npm test` — 79 тестов: время, календарь, освещение, коллизии, камера, мотор (30/60/144 FPS), анимации и события, машина состояний, навигация, строительство (размещение, поворот, выход, отмена, имущество, отсутствие дублирования), резервации, характеристики, эффекты, навыки, открытия, магия, окружение, задания, сценарии, сохранения и миграция, данные и карты, актуальность ASSET_MANIFEST.
- `npm run validate` — целостность ссылок между данными (входит в `npm run build`).
- `npm run build` — валидация, проверка типов, сборка в `dist/` с `base: './'` для GitHub Pages.

## Известный технический долг

- `WorldScene.ts` крупный (~1400 строк). На этапе 03 вынести `PlayerController`, `InteractionController` и `WorldManager` в отдельные модули.
- Навигация строит путь синхронно; для больших карт этапа 03 понадобится кеш и ограничение по времени.
- Миникарта снимается с тайловых слоёв при загрузке карты: объекты на ней не отображаются.
