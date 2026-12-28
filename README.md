<div align="center">

<img src="docs/assets/banner.svg" alt="Gita — десктопная студия для записи гитарных каверов" width="100%" />

<br />

[![Release](https://img.shields.io/badge/release-rel%201.0%20(v1.0.0)-24C97A?style=flat-square)](https://github.com/g5g5g/Gita/releases/tag/v1.0.0)
[![Electron](https://img.shields.io/badge/Electron-35-25A6F5?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-38BDF8?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![REAPER](https://img.shields.io/badge/REAPER-Lua%20Bridge%20v2.0-F5A623?style=flat-square)](scripts/coverflow_bridge.lua)
[![Tests](https://img.shields.io/badge/Vitest-30%2F30%20passed-24C97A?style=flat-square)](tests/)

**Gita** — десктопная студия для гитаристов для разбора и записи каверов с локальным векторным рендером табулатур и прямой интеграцией **REAPER** (HTTP Web Interface + чистый Lua ReaScript без сторонних зависимостей).

[Возможности](#-возможности) · [Скриншоты](#-скриншоты) · [Архитектура](#-архитектура) · [Быстрый старт](#-быстрый-старт) · [Подключение REAPER](#-подключение-reaper) · [Горячие клавиши](#-горячие-клавиши) · [Релиз](#-релиз-rel-10)

</div>

---

## ✨ Возможности

| Область | Что умеет Gita |
| :--- | :--- |
| **Локальные табулатуры (без iframe)** | Собственный векторный **SVG-рендерер**: тёмный холст (`#0F131B`) и тёплая бумага (`#EAE7E0`), разная толщина струн от басовой к первой, цифры ладов с подложкой (струна не перечёркивает цифру), аккорды, секции, штили/рёбра, приёмы (`h`, `p`, `b`, `/`, `~`, `PM`, `<>`, `x`) и плавный 60fps-курсор. |
| **Импорт Songsterr, `yt-dlp` и оффлайн** | Парсинг ссылок **Songsterr** (превью с обложкой YouTube, BPM, строем и выбором дорожки до создания проекта), автоматическое скачивание минусовки через **`yt-dlp` + `ffmpeg`**, импорт `.gp / .gp3–.gp8 / .gpx / .musicxml / .atex / .txt / .json`. |
| **REAPER-интеграция + Lua-мост v2.0** | Атомарный цикл **одного чистого дубля** (`STOP / RESTART / ГОТОВО`) без модальных окон REAPER и без затрагивания дорожки минуса. Встроенный **Mock REAPER Mode** позволяет репетировать и тестировать всё без запущенной DAW. |
| **Репетиция, скорость и Pre-roll** | Переключатель **`Репетиция (Loop)` / `ЗАПИСЬ`**, контроль скорости **`50%–100%`** с сохранением строя (`Preserve pitch`), музыкальный предзаезд **`Pre-roll / Auto-punch time selection`** на 1–2 такта до выбранной границы. |
| **Волна, обрезка и заметки** | Декодирование реальной звуковой волны через `ffmpeg` с кэшированием на диске, отдельная линейка номеров тактов без наложения на пики, кликабельные названия секций для мгновенной обрезки, микросдвиг **`Sync ±ms`** и цветные заметки на тактах по правому клику. |
| **Тюнер, VU-метр и FX-цепочки** | Хроматический тюнер по клику на бейдж строя (Web Audio автокорреляция питча, шкала `-50..0..+50 ct`, целевые струны), сегментный VU-метр входа и быстрое переключение **`.RfxChain`** пресетов мониторинга при записи в чистый DI (`I_RECMODE = 0`). |
| **Кастомизация карточек** | Загрузка собственной аватарки (`PNG / JPG / WebP / GIF` с автосжатием до `360px` в `<userData>/covers/`), **20 встроенных иконок**, **8 цветовых градиентов**, редактирование названия, исполнителя, BPM, строя и статуса. |

---

## 📸 Скриншоты

### Живые скриншоты библиотеки и студии

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/user-hub-cards.jpg" alt="Gita — главный экран (сетка карточек с реальными обложками)" /><br />
      <sub><b>Карточки проектов</b> — реальные скачанные обложки треков, встроенные иконки, прогресс-кольца и мини-волны</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/user-hub-table.jpg" alt="Gita — главный экран (табличный режим с REAPER LIVE)" /><br />
      <sub><b>Табличный режим</b> — реальная библиотека с обложками, статусами, дублями и живым подключением <code>REAPER LIVE</code></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/user-studio-paper.png" alt="Gita — студия (тёплая бумага и реальная WAV-волна)" /><br />
      <sub><b>Студия (тёплая бумага <code>#EAE7E0</code>)</b> — реальная декодированная <code>WAV</code>-волна, кликабельные секции и <code>REAPER LIVE</code></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/user-settings.jpg" alt="Gita — настройки и подключение REAPER" /><br />
      <sub><b>Настройки и REAPER</b> — автосвёрнутая инструкция (<code>Выполнено</code>), аудиовходы, <code>.RfxChain</code> и горячие клавиши</sub>
    </td>
  </tr>
</table>

### Дополнительные экраны студии

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/studio-dark.png" alt="Gita — студия (тёмная тема табов)" /><br />
      <sub><b>Тёмный холст табов</b> — разная толщина струн, цветные заметки на тактах, светящийся курсор и спокойная синяя волна</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/studio-tuner.png" alt="Gita — хроматический тюнер" /><br />
      <sub><b>Хроматический тюнер</b> — открывается кликом по бейджу строя (<code>-50..0..+50 ct</code>, целевые струны, выбор входа)</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/studio-countdown.png" alt="Gita — Count-in HUD" /><br />
      <sub><b>Count-in HUD</b> — полупрозрачная стеклянная карточка отсчёта поверх табов перед стартом записи</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/edit-card.png" alt="Gita — редактирование карточки и 20 иконок" /><br />
      <sub><b>Редактор карточки</b> — загрузка своего фото, 20 встроенных иконок, 8 градиентов, BPM, строй и статус</sub>
    </td>
  </tr>
</table>

> <sub>На двух более ранних кадрах студии и настроек в заголовке окна ещё видно прежнее рабочее название <code>CoverFlow</code> — в текущей сборке приложение уже называется <b>Gita</b>.</sub>

---

## 🏗 Архитектура

```mermaid
flowchart LR
  subgraph UI["Electron Renderer (React 19 + Tailwind)"]
    Hub["Каверы и сессии\n(ProjectsPage / EditProjectModal)"]
    Studio["Studio\n(TabRenderer / TrimTimeline / TransportDeck)"]
    Audio["Web Audio API\n(Тюнер / VU / Метроном)"]
  end

  subgraph Main["Electron Main Process (TypeScript)"]
    Store["CoverFlowStore\n(JSON + /projects + /covers)"]
    Songsterr["Songsterr Parser\n+ Tab Importer (alphaTab)"]
    Media["AudioDownloader (yt-dlp)\n+ WaveformService (ffmpeg)"]
    Bridge["ReaperBridge\n+ MockReaperSimulator"]
  end

  subgraph DAW["REAPER DAW"]
    HTTP["Web Browser Interface\n(127.0.0.1:8080)"]
    Lua["coverflow_bridge.lua v2.0\n(ExtState defer loop)"]
  end

  Hub <-->|IPC / preload| Store
  Studio <-->|IPC / preload| Bridge
  Studio <--> Audio
  Store <--> Songsterr
  Store <--> Media
  Bridge <-->|HTTP /_/TRANSPORT & ExtState| HTTP
  HTTP <--> Lua
```

<details>
<summary><b>Структура проекта</b></summary>

```text
Gita/
├── assets/                   # Иконка приложения (.ico)
├── docs/
│   ├── assets/banner.svg     # Баннер репозитория
│   └── screenshots/          # Скриншоты интерфейса для README
├── electron/
│   ├── main.ts               # Окно, IPC, глобальные хоткеи, миграция userData
│   ├── preload.ts            # Безопасный contextBridge API
│   └── services/
│       ├── audioDownloader.ts # yt-dlp / ffmpeg загрузка и кэш минусов
│       ├── fxScanner.ts      # Сканирование %APPDATA%/REAPER/FXChains
│       ├── reaperBridge.ts   # HTTP + Lua мост и MockReaperSimulator
│       ├── songsterr.ts      # Загрузка метаданных, табов и syncPoints
│       ├── store.ts          # Атомарное хранилище проектов и обложек
│       ├── tabImporter.ts    # Импорт .gp/.gpx/.musicxml/.txt/.json
│       └── waveform.ts       # Извлечение реальных пиков волны (ffmpeg)
├── scripts/
│   ├── coverflow_bridge.lua  # Чистый ReaScript-мост v2.0 для REAPER
│   └── dev.mjs               # Запуск Vite + Electron в dev-режиме
├── shared/
│   ├── covers.ts             # 20 встроенных иконок и 8 градиентов
│   ├── demoTabs.ts           # Встроенные демо-композиции
│   ├── music.ts              # Строи, автокорреляция питча, секции, склонения
│   ├── songsterrParser.ts    # Парсер URL/JSON Songsterr
│   ├── sync.ts               # Синхронизация тактов и обрезка
│   ├── tabParsers.ts         # Парсеры ASCII и JSON табулатур
│   ├── transportMachine.ts   # Конечный автомат цикла чистого дубля
│   └── types.ts              # Общие TypeScript-типы
├── src/                      # React-интерфейс (страницы и компоненты)
└── tests/                    # Модульные тесты Vitest (6 файлов, 30 тестов)
```

</details>

---

## 🛠 Технологии

- **Языки:** TypeScript, Lua, HTML, CSS, JavaScript
- **Frontend:** React 19, Tailwind CSS 3, `@phosphor-icons/react`, SVG
- **Desktop / Backend:** Electron 35, Node.js, `@coderline/alphatab`
- **Сборка и тесты:** Vite 6, TypeScript (`tsc`), Vitest 3
- **Внешние утилиты (опционально):** REAPER, `yt-dlp`, `ffmpeg`

---

## 🚀 Быстрый старт

```bash
# 1. Клонировать репозиторий
git clone https://github.com/g5g5g/Gita.git
cd Gita

# 2. Установить зависимости
npm install

# 3. Собрать и запустить
npm run build
npm run launch
```

Режим разработки с hot-reload:

```bash
npm run dev
```

Проверка типов, тесты и сборка:

```bash
npm run typecheck
npm test
npm run build
```

---

## 🎛 Подключение REAPER

> Без REAPER приложение автоматически запускается в **Mock Mode** — доступны табы, таймлайн, отсчёт, симуляция дублей и демо-звук.

1. Откройте **REAPER** → `Options → Preferences → Control/OSC/web → Add → Web browser interface`.
   - Укажите порт **`8080`** и включите HTTP-сервер.
2. В **Gita** перейдите в **«Настройки»** и нажмите **«Установить Lua-мост v2.0»**.
   - Скрипт автоматически установится в `%APPDATA%\REAPER\Scripts\CoverFlow\coverflow_bridge.lua`, а тихий автозапуск пропишется в `__startup.lua`.
3. Перезапустите **REAPER** один раз — индикатор в сайдбаре станет зелёным: **`LIVE / CONNECTED`**.

> **Важно:** при переключении пресетов `.RfxChain` запись гитарной дорожки всегда остаётся в чистый DI (`I_RECMODE = 0`), а эффекты применяются только для мониторинга.

---

## ⌨️ Горячие клавиши

Все клавиши переназначаются в **Настройках** (с проверкой конфликтов).

| Действие | В окне Gita | Глобально (поверх REAPER) |
| :--- | :---: | :---: |
| **STOP** — остановить транспорт | `Space` | `F8` |
| **RESTART** — стереть неудачный дубль и заново | `R` | `F9` |
| **ГОТОВО** — сохранить удачный дубль | `Ctrl+Enter` | `F10` |
| Сбросить обрезку (весь трек) | `Shift+T` | — |
| Вкл./выкл. метроном отсчёта | `M` | — |

---

## 📦 Релиз `rel 1.0`

- **Тег:** [`v1.0.0`](https://github.com/g5g5g/Gita/releases/tag/v1.0.0) (версия сборки в `package.json`: `2.0.0`)
- **Проверки:** `npm run typecheck` (0 ошибок), `npm test` (6 файлов, **30/30 тестов**), `npm run build` (успешно)
- Подробные технические отчёты: [UPDATE_V2_REPORT.md](UPDATE_V2_REPORT.md) и [MORNING_REPORT.md](MORNING_REPORT.md)

<div align="center">
  <sub>Сделано для комфортной записи гитарных каверов · <b>Gita</b></sub>
</div>
