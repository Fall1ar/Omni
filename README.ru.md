<div align="center">
  <img src="docs/media/omni-banner.svg" alt="Omni — локальное рабочее пространство для плагинов" width="100%" />

  <p><strong>Настольное приложение для плагинов.</strong><br />Находите, упорядочивайте и запускайте плагины в одном окне.</p>

  <p>
    <a href="https://github.com/Fall1ar/Omni/releases/tag/v0.2.1-beta"><img alt="Версия 0.2.1 beta" src="https://img.shields.io/badge/version-0.2.1--beta-f0b35c?style=flat-square" /></a>
    <a href="https://github.com/Fall1ar/Omni/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Fall1ar/Omni/ci.yml?branch=main&style=flat-square&label=CI" /></a>
    <a href="LICENSE"><img alt="Лицензия MIT" src="https://img.shields.io/badge/license-MIT-9296ff?style=flat-square" /></a>
    <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24c8d8?style=flat-square" />
    <img alt="Python 3.10+" src="https://img.shields.io/badge/Python-3.10%2B-3776ab?style=flat-square" />
  </p>

  <p><a href="README.md">English</a> · <a href="README.ru.md">Русский</a></p>
</div>

## Omni в действии

![Иллюстрированная анимация интерфейса Omni и раскрывающихся коллекций](docs/media/omni-demo.gif)

Omni — локальный менеджер плагинов для настольных компьютеров. Поиск и запуск плагинов происходят на вашем устройстве: ядро на Tauri 2 и Rust запускает плагины как отдельные процессы. Текущая среда запуска плагинов использует Python и протокол JSON Lines. Интерфейс написан на обычных HTML, CSS и JavaScript.

## Возможности

- **Упорядочивание плагинов** во вложенном дереве коллекций. Plugin Hub импортирует и экспортирует папки плагинов.
- **Запуск Python-воркеров** и просмотр состояния, версии, PID и времени работы в диспетчере задач.
- **Отправка запросов** работающим сервисным плагинам через созданные по схеме формы или JSON-параметры.
- **Script Runner** — отдельный плагин по умолчанию, который поставляется вместе с приложением. Он запускает выбранный Python-файл в своей вкладке и управляется как плагин, а не как часть встроенного интерфейса Omni.
- **Настройка интерфейса:** шесть языков и импортируемые темы.
- **Системный журнал** показывает события и сообщения плагинов.

Тип плагина описывает его назначение, но не включает отдельный механизм выполнения. Подробности — в [справочнике типов плагинов](docs/PLUGIN_TYPES.md).

## Скачать

Пакеты **0.2.1 beta** будут доступны на [странице релиза GitHub](https://github.com/Fall1ar/Omni/releases/tag/v0.2.1-beta):

| Платформа | Пакет |
| --- | --- |
| Windows x64 | Установщик MSI или NSIS |
| macOS Apple Silicon и Intel x64 | DMG и архив app bundle |
| Linux x64 | Debian-пакет, RPM и AppImage |

Это бета-версия. Пакеты собираются GitHub Actions; работа приложения зависит также от Python и системных библиотек на компьютере. Пока пакеты не подписаны цифровой подписью и не нотариально заверены.

## Сборка из исходников

### Требования

- Node.js 20 или новее и npm
- Rust stable
- Python 3.10 или новее: команда `python` на Windows и `python3` на macOS/Linux
- Инструменты сборки и системные зависимости для вашей ОС

Для Linux перед сборкой установите зависимости Tauri, WebKit и GTK:

```bash
sudo apt-get install build-essential curl wget file libssl-dev libxdo-dev \
  libayatana-appindicator3-dev librsvg2-dev libwebkit2gtk-4.1-dev
```

На macOS нужны Xcode Command Line Tools. На Windows — Visual Studio C++ Build Tools и WebView2 Runtime, если они ещё не установлены.

### Запуск и сборка

```bash
git clone https://github.com/Fall1ar/Omni.git
cd Omni
npm ci
npm run dev
```

Сборка пакета для текущей операционной системы:

```bash
npm run build
```

Проверка Rust-ядра и его целей сборки:

```bash
npm run check
```

## Создать плагин

Плагин — это папка с `manifest.json` и Python-файлом точки входа. Omni рекурсивно ищет плагины в `plugins/`; вложенные папки отображаются как коллекции.

```text
plugins/
└── утилиты/
    └── hello_omni/
        ├── manifest.json
        └── main.py
```

Начните с [руководства по первому плагину](docs/PLUGIN_GUIDE.md). В [справочнике типов](docs/PLUGIN_TYPES.md) описаны манифесты и поведение интерфейса, а [документация протокола JSON Lines](docs/PROTOCOL.md) — обмен данными с ядром.

## Структура проекта

```text
src/                 Точка входа фронтенда и общее ядро
src/default/         Встроенная тема интерфейса Omni
src-tauri/           Rust-менеджер процессов и команды Tauri
plugins/             Плагины по умолчанию и установленные пользователем
shared/omni_sdk/     Python-мост для плагинов
docs/                Архитектура и руководства
```

Устройство приложения описано в [обзоре архитектуры](docs/ARCHITECTURE.md). Omni Hub — отдельный проект и не требуется для запуска настольного приложения.

## Участие в проекте

Открыты сообщения об ошибках и небольшие pull request. Перед началом прочитайте [CONTRIBUTING.md](CONTRIBUTING.md), а по вопросам безопасности — [SECURITY.md](SECURITY.md).

## Лицензия

Omni распространяется по [лицензии MIT](LICENSE).
