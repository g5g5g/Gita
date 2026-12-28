# Gita v2.0 — Отчёт об обновлении

Крупное обновление **Gita v2.0** (ранее CoverFlow) собрано, протестировано и проверено в реальном Electron-окне (с живым подключением к работающему `REAPER + coverflow_bridge.lua` на `127.0.0.1:8080`). Вся существующая база (Songsterr-парсинг, `yt-dlp`, хранилище проектов, цикл одного чистого дубля `STOP / RESTART / ГОТОВО`) сохранена и аккуратно расширена.

---

## 1. Визуальный редизайн (Hardware Audio Hub)

- **Дизайн-токены и поверхности** ([`src/index.css`](src/index.css), [`tailwind.config.js`](tailwind.config.js)): глубокий матовый графит (`#0D1016` / `#10141C` / `#151B26`), полупрозрачные стеклянные карточки с чёткой границей `1px solid rgba(255,255,255,0.08)`, циан-синее свечение на активных элементах (`#25A6F5`), чистый зелёный для статуса/тюнера (`#24C97A`), кораллово-красный для записи (`#EF4D5E`).
- **Сайдбар** ([`src/components/Sidebar.tsx`](src/components/Sidebar.tsx)): логотип с подсветкой, чистая навигация (`Проекты`, `Настройки`) без дублирующих кнопок. Внизу два hardware-виджета:
  - `REAPER ENGINE` (статус + адрес `host:port`, клик открывает поповер выбора режима `Auto / Mock / Live` и кнопку проверки связи).
  - `AUDIO INTERFACE` (`Input 2 (Guitar DI)` + компактная шкала уровня).
- **Главный экран «Каверы и сессии»** ([`src/pages/ProjectsPage.tsx`](src/pages/ProjectsPage.tsx)):
  - Счётчики с корректными русскими склонениями (`2 проекта · 1 в процессе · 2 дубля`), поиск, кнопка `+ Новый кавер`, переключатель **Карточки / Таблица**.
  - Крупная карточка **«Продолжить сессию»**: обложка трека (подтягивается с YouTube либо процедурная заглушка [`CoverArt.tsx`](src/components/CoverArt.tsx)), строй/BPM, кольцевой индикатор [`ProgressRing.tsx`](src/components/ProgressRing.tsx), мини-волна [`MiniWaveform.tsx`](src/components/MiniWaveform.tsx) с выделенным диапазоном и кнопка `Открыть студию →`.
  - Сетка **«Мои каверы»** (3 колонки на десктопе) с бейджами строя/BPM, прогресс-кольцом, мини-волной, удалением с подтверждением и табличным режимом.
- **Модалка «Новый кавер»** ([`src/pages/NewProjectModal.tsx`](src/pages/NewProjectModal.tsx)): после проверки ссылки Songsterr отображается карточка-превью с обложкой YouTube, BPM, строем и выпадающим списком выбора дорожки до создания проекта.
- **Настройки студии** ([`src/pages/SettingsPage.tsx`](src/pages/SettingsPage.tsx)): единый стеклянный стиль, **автосворачиваемая инструкция из 3 шагов** (когда REAPER уже подключён) и новый блок **FX-цепочек (`.RfxChain`)**.
- **Рабочая вкладка «Studio»** ([`src/pages/StudioPage.tsx`](src/pages/StudioPage.tsx)):
  - Компактная верхняя панель: `← Проекты`, название, бейджи `BPM` и кликабельный строй (открывает тюнер), выбор дорожки, `Sync: ±ms`, `Скорость: 50%–100%`, быстрый `FX`-пресет, тема холста, история дублей, статус `REAPER LIVE · Input 2` + иконка настроек.
  - **Тёмный холст табулатур** ([`src/components/TabRenderer.tsx`](src/components/TabRenderer.tsx)) по умолчанию (с сохранением тёплой бумаги `#EAE7E0`): разная толщина 6 струн (`0.75px`..`2.2px`), контрастные цифры ладов с подложкой в цвет фона, аккорды, бейджи секций, цветные мини-теги заметок на тактах и светящийся циан-синий курсор.
  - **Count-in HUD** ([`src/components/CountdownOverlay.tsx`](src/components/CountdownOverlay.tsx)): полупрозрачная стеклянная карточка в центре холста с крупной цифрой удара, светящимися точками долей и подписью (`Старт с такта X · Секция`).
  - **Волна и транспорт** ([`src/components/TrimTimeline.tsx`](src/components/TrimTimeline.tsx), [`src/components/TransportDeck.tsx`](src/components/TransportDeck.tsx)): реальная звуковая волна (декод через `ffmpeg` с дисковым кэшем в `<userData>/waveform-cache/` и graceful-fallback для демо), кликабельные названия секций над волной (мгновенно обрезают диапазон), светящиеся перетаскиваемые ручки обрезки, поля тактов без обрезающих стрелок, переключатель `Репетиция | ЗАПИСЬ`, тактильные `STOP` / `ЗАПИСЬ / RESTART` / `ГОТОВО`, `3 | 5 | Pre-roll` и сегментный горизонтальный VU-метр ([`VuMeter.tsx`](src/components/VuMeter.tsx)).

---

## 2. Новые функции v2.0

1. **Режим «Репетиция (Loop)» vs «ЗАПИСЬ»:** в режиме `Репетиция` вызывается `start_practice` (зацикленное воспроизведение диапазона тактов через `GetSetRepeat(1)` + `1007 Play` без создания файлов и дублей).
2. **Микросдвиг синхронизации (`Sync Offset ± ms`):** кнопки `−` / `+` (шаг `10ms`, `Shift+клик` = `25ms`, клик по значению сбрасывает в `0ms`) прямо в шапке студии; значение сохраняется индивидуально для каждого проекта (`syncOffsetMs`).
3. **Контроль скорости (`50% – 100%`):** слайдер и пресеты (`50%`, `65%`, `75%`, `85%`, `90%`, `100%`) с передачей `set_playrate` в REAPER (`CSurf_OnPlayRateChange`) и включённым сохранением строя (`action 40671`).
4. **Музыкальный предзаезд (`Pre-roll / Auto-punch`):** опция `Pre-roll` рядом с `3 | 5` (`Выкл / 1 такт / 2 такта`). В REAPER включает режим `Auto-punch time selection` (`action 40076`), стартует за 1–2 такта до начала диапазона и автоматически включает запись ровно на границе выбранного такта (в Mock-режиме поведение также полностью симулируется).
5. **Хроматический тюнер и живой VU-метр** ([`src/components/TunerPopover.tsx`](src/components/TunerPopover.tsx), [`src/lib/audioInput.ts`](src/lib/audioInput.ts), [`shared/music.ts`](shared/music.ts)): открывается по клику на бейдж строя (`Drop D`, `E Standard` и т.д.). Шкала `-50..0..+50 ct`, крупная нота, статус `В ТОНЕ` / `НИЖЕ` / `ВЫШЕ`, кружки целевых струн текущего строя, Web Audio автокорреляция + выбор устройства входа.
6. **Быстрые FX-цепочки (`.RfxChain`):** автосканирование `%APPDATA%\REAPER\FXChains` ([`electron/services/fxScanner.ts`](electron/services/fxScanner.ts)) + ручное добавление файлов в Настройках и быстрое переключение в шапке студии. Lua-мост заменяет только `<FXCHAIN>` в track chunk с сохранением `I_RECMODE = 0` (запись всегда идёт в чистый DI).
7. **Заметки на тактах:** правый клик на любой такт открывает поповер для ввода короткого ярлыка (например, «перегруз», «флажолет», «нек») и выбора одного из 5 цветов; теги сохраняются в проекте (`barNotes`) и отображаются над тактом.

---

## 3. Обновлённые ключевые файлы

- **Lua-мост и backend:** [`scripts/coverflow_bridge.lua`](scripts/coverflow_bridge.lua) (`v2.0.0`), [`electron/services/reaperBridge.ts`](electron/services/reaperBridge.ts), [`electron/services/store.ts`](electron/services/store.ts) (безопасная миграция v1 → v2), [`electron/services/waveform.ts`](electron/services/waveform.ts), [`electron/services/fxScanner.ts`](electron/services/fxScanner.ts), [`electron/main.ts`](electron/main.ts), [`electron/preload.ts`](electron/preload.ts), [`index.html`](index.html) (CSP для превью YouTube `i.ytimg.com`).
- **Общие модули и тесты:** [`shared/types.ts`](shared/types.ts), [`shared/music.ts`](shared/music.ts), [`tests/v2Features.test.ts`](tests/v2Features.test.ts).
- **UI:** [`src/index.css`](src/index.css), [`src/App.tsx`](src/App.tsx), [`src/components/Sidebar.tsx`](src/components/Sidebar.tsx), [`src/pages/ProjectsPage.tsx`](src/pages/ProjectsPage.tsx), [`src/pages/NewProjectModal.tsx`](src/pages/NewProjectModal.tsx), [`src/pages/SettingsPage.tsx`](src/pages/SettingsPage.tsx), [`src/pages/StudioPage.tsx`](src/pages/StudioPage.tsx), [`src/components/TabRenderer.tsx`](src/components/TabRenderer.tsx), [`src/components/TrimTimeline.tsx`](src/components/TrimTimeline.tsx), [`src/components/TransportDeck.tsx`](src/components/TransportDeck.tsx), [`src/components/CountdownOverlay.tsx`](src/components/CountdownOverlay.tsx), [`src/components/TunerPopover.tsx`](src/components/TunerPopover.tsx), [`src/components/VuMeter.tsx`](src/components/VuMeter.tsx), [`src/components/CoverArt.tsx`](src/components/CoverArt.tsx), [`src/components/ProgressRing.tsx`](src/components/ProgressRing.tsx), [`src/components/MiniWaveform.tsx`](src/components/MiniWaveform.tsx).

---

## 4. Результаты проверок

- **`npm run typecheck`** (`tsconfig.json` + `tsconfig.electron.json`): **0 ошибок**.
- **`npm test`** (Vitest): **6 тестовых файлов, 29/29 тестов пройдено** (включая 8 новых тестов v2.0: склонения, определение строя, автокорреляция питча, секции, loop/playrate/pre-roll/FX в `MockReaperSimulator`, миграция хранилища и сканер `.RfxChain`).
- **`npm run build`**: **успешно** (`dist/` и `dist-electron/` собраны; `vite` выдаёт стандартное информационное предупреждение о размере бандла >500 kB из-за `@phosphor-icons/react` / React 19).
- **Визуальный осмотр в Electron (`1420×860`, 8 экранов):** `ERRORS_COUNT: 0`. Проверены главный экран (карточки и таблица + поповер `REAPER ENGINE`), модалка «Новый кавер», Настройки (живой статус `REAPER + Lua подключён`, автосвёрнутая инструкция, секция FX-цепочек), Студия (тёмные табы, хроматический тюнер, `Count-in HUD`, тёплая бумага с обрезанной секцией `Chorus 13–16`).
- **Что исправлено по итогам визуального QA:**
  - Убраны нативные стрелки `input[type=number]` на таймлайне обрезки, чтобы числа `13 — 16` и `1 — 24` не обрезались.
  - Выровнен указатель поповера тюнера прямо под бейдж строя (`E Standard` / `Drop D`).
  - Увеличен верхний отступ табулатуры (`TOP_PADDING = 58`) для чистого зазора между аккордами и двузначными ладами на первой струне (`e`).
  - Выровнены кнопки `Сканировать` / `+ Добавить .RfxChain` в заголовке карточки FX-цепочек.
  - Скрыт временный баннер сессии во время отображения `Count-in HUD`.
  - Устранено дублирование IPC-обработчиков `dialog:pickRfxChain` / `fx:scanChains` / `waveform:get` в `electron/main.ts`.

---

## 5. Важно после обновления

1. **Обновите Lua-мост в REAPER один раз:** откройте `Настройки` → нажмите **`Установить Lua-мост v2.0`** → перезапустите REAPER. (Обратная совместимость со старым скриптом `v1.0.0` сохранена, но новые команды `start_practice`, `set_playrate`, `Pre-roll Auto-punch` и `apply_fx_chain` активируются именно после обновления скрипта до `v2.0.0`.)
2. **Ограничения проверки:** в этой среде не было системного интерпретатора `lua`/`luac` для отдельного статического прогона синтаксиса скрипта и не был подключён физический аудиовход (поэтому в тюнере проверено корректное русскоязычное сообщение об отсутствии устройства, а алгоритм автокорреляции подтверждён юнит-тестом на синусоиде `D3`).
3. **Запуск:** `npm start` (или `npm run launch`, так как свежая сборка уже готова).
