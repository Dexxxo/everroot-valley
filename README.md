# Everroot Valley

Уютная фермерская RPG с открытым миром: «Жизнь. Отношения. Выбор.»
TypeScript + PixiJS + Vite. Работает в браузере без серверов, публикуется на GitHub Pages.

> **Техническая сборка.** Оригинальная графика ещё не подключена: вместо неё видны помеченные заглушки
> (штриховка, пурпурная метка, плашка вверху экрана). Список нужных файлов — в [docs/ASSET_MANIFEST.md](docs/ASSET_MANIFEST.md).

## Запуск

```bash
npm install
npm run dev        # разработка: http://localhost:5173
npm test           # 79 автотестов
npm run build      # проверка данных + типов + сборка в dist/
npm run preview    # проверить собранную версию
```

Node.js 20+.

## Публикация на GitHub Pages

1. Загрузите проект в репозиторий на GitHub (ветка `main`).
2. Settings → Pages → Source: **GitHub Actions**.
3. Workflow `.github/workflows/deploy.yml` сам запустит тесты, соберёт игру и опубликует её.

Сборка использует относительные пути (`base: './'`), поэтому работает из любого подкаталога.

## Как подключить графику

1. Откройте [docs/ASSET_MANIFEST.md](docs/ASSET_MANIFEST.md): там id, имя файла, путь, размер, кадры, точка привязки, ориентации и приоритет каждого ассета.
2. Сохраните PNG точно по пути из колонки «Путь» (например, `public/assets/characters/heroes/female/female_base.png`).
3. Перезапустите игру: заглушка заменится автоматически. По F2 виден список ещё недостающих файлов.

Стандарт стиля — [docs/ART_BIBLE.md](docs/ART_BIBLE.md) и эталоны в `docs/art/`.

## Управление

ПК: WASD/стрелки — движение, Shift — бег, E — взаимодействие, Пробел/ЛКМ — применить предмет, 1–0 — ячейки, щелчок по объекту — подойти и использовать, B — строительство, I — сумка, J — дневник, M — карта, Esc — меню, F9 — режим отладки, F3 — коллизии, F2 — недостающие ассеты.
Телефон: джойстик, кнопки «Действие» и «Инструмент», касание объекта или точки на земле.

## Документация

- [PROTOCOL.md](docs/PROTOCOL.md) — постоянный протокол разработки и графики (приоритет над требованиями этапов)
- [GAME_DESIGN.md](docs/GAME_DESIGN.md) — концепция и правила
- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — устройство кода и данных
- [ART_BIBLE.md](docs/ART_BIBLE.md) — художественный стандарт
- [ASSET_MANIFEST.md](docs/ASSET_MANIFEST.md) — реестр ассетов (генерируется: `npm run manifest`)
- [ASSET_REQUESTS.md](docs/ASSET_REQUESTS.md) — технические задания на отсутствующие ассеты (генерируется: `npm run manifest`)
- [ANIMATION_SPEC.md](docs/ANIMATION_SPEC.md) — стандарты анимаций: кадры, позы, события
- [ROADMAP.md](docs/ROADMAP.md) — этапы
- [CHANGELOG.md](docs/CHANGELOG.md) — история изменений

## Лицензии сторонних компонентов

PixiJS (MIT), Vite (MIT), шрифты Cormorant Garamond и Alegreya Sans (SIL Open Font License).
