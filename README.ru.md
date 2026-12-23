[![CI](https://github.com/Fall1ar/Omni/actions/workflows/ci.yml/badge.svg)](https://github.com/Fall1ar/Omni/actions/workflows/ci.yml)

[English](README.md) | [Русский](README.ru.md)

# Omni

Omni — это локальный менеджер плагинов для настольных компьютеров на базе Tauri v2, Rust, vanilla HTML/CSS/JS и Python-плагинов-воркеров.

Ядро приложения обнаруживает плагины в `plugins/`, запускает их как дочерние процессы Python, обменивается с ними сообщениями в формате JSON Lines через stdin/stdout и показывает их состояние в интерфейсе.

## Что входит в проект

- Plugin Hub: импорт и экспорт, коллекции, представление установленных плагинов в стиле маркетплейса и экспорт шаблонов плагинов.
- Task Manager: таблица процессов со статусом, PID, типом, временем работы, путём, поиском, сортировкой, запуском, завершением задач и перезапуском.
- Темы: переключение между макетами Classic, Workbench и Studio; выбор сохраняется между запусками, а полные темы можно импортировать и экспортировать в виде проверенных JSON-файлов. У каждого макета есть собственные HTML, CSS и JavaScript в `src/themes/`; общие операции с плагинами остаются в ядре приложения.
- Плагин Script Runner: запускает один выбранный файл `.py` и сохраняет недавние файлы для повторного использования.
- Python SDK: `shared/omni_sdk/bridge.py` предоставляет плагинам простой мост для запросов и ответов.

## Требования

- Windows
- Node.js 18+
- Rust stable
- Python 3.10+; команда `python` должна быть доступна в PATH

## Установка

```powershell
npm install
```

## Запуск

```powershell
npm run dev
```

Запуск напрямую через Tauri:

```powershell
npm run tauri -- dev
```

## Проверка

Из корневой папки проекта:

```powershell
npm run check
```

Или напрямую:

```powershell
cargo check --manifest-path src-tauri\Cargo.toml
```

Не запускайте обычный `cargo check` из корневой папки: файл `Cargo.toml` находится в `src-tauri/`.

## Сборка

```powershell
npm run build
```

## Структура проекта

```text
Omni/
  src/                    Frontend entry point and shared application core
    themes/               Independent Classic, Workbench, and Studio layouts
  src-tauri/              Rust/Tauri core
  plugins/                Local plugins
  shared/omni_sdk/        Python SDK for plugins
```

## Omni Hub (сервис)

Omni Hub — это отдельный HTTP-реестр только для чтения, предназначенный для поиска плагинов и их версий для Omni.
Он дополняет настольное приложение и не меняет локальный менеджер плагинов.
Сервис использует FastAPI, SQLAlchemy 2.0, Alembic и PostgreSQL; для локальной разработки можно использовать SQLite.
Установите зависимости командой `python -m pip install -e "hub[dev]"`, затем инициализируйте базу данных командой
`alembic -c hub/alembic.ini upgrade head` и запустите сервис командой
`uvicorn app.main:app --app-dir hub --reload`.
Импортируйте пять плагинов из репозитория командой `python -m app.importer --plugins-dir plugins`.
Также можно выполнить `cd hub && docker compose up --build`, чтобы запустить API и PostgreSQL.
Интерактивная документация API доступна по адресам `/docs` и `/redoc`.

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness check |
| GET | `/api/plugins` | List/search plugins; filter by `type`, paginate with `limit` and `offset` |
| GET | `/api/stats` | Get total plugins, versions, collections, and plugin counts by type |
| GET | `/api/plugins/{name}` | Plugin details and versions |
| GET | `/api/plugins/{name}/versions` | Plugin versions |
| GET | `/api/collections` | Collections |

Данные о плагинах добавляет импортёр; в текущем этапе эндпоинты для записи не предусмотрены.

### Публичное развёртывание

Hub доступен по адресу **https://omni-hub-hpn4.onrender.com** — на том же домене работают целевая страница,
REST API (`/api/*`) и конечная точка MCP (`/mcp`). База данных размещена в Neon, сервис — на бесплатном тарифе Render.

Hub готов к запуску в облаке: при старте Docker-образ применяет миграции, слушает `$PORT` и работает с любым размещённым PostgreSQL.
Пошаговые инструкции для Neon + Render (или Hugging Face Spaces, Railway, Fly.io) приведены в [hub/DEPLOY.md](hub/DEPLOY.md).

### Конечная точка MCP

Тот же Hub поддерживает Model Context Protocol поверх Streamable HTTP по адресу `/mcp`, поэтому любой MCP-клиент может искать записи реестра и читать карточки плагинов:

```bash
claude mcp add --transport http omni-hub https://omni-hub-hpn4.onrender.com/mcp
```

| Инструмент | Назначение |
|---|---|
| `search_plugins` | Поиск в реестре по названию или описанию с фильтром по типу |
| `get_plugin` | Полная карточка плагина: автор, лицензия, разрешения, версии и точки входа |
| `hub_stats` | Счётчики плагинов, версий и коллекций |
| `list_collections` | Подборки плагинов |

### Целевая страница

[site/index.html](site/index.html) — целевая страница в одном файле, выполненная в той же визуальной стилистике,
что и остальная часть проекта. Укажите адрес развёрнутого Hub в `HUB_URL` в начале файла
и опубликуйте страницу как статический сайт.

## Структура плагина

Каждый плагин — это папка с файлом `manifest.json` и точкой входа на Python:

```text
plugins/my_plugin/
  manifest.json
  main.py
```

Минимальный манифест:

```json
{
  "name": "my_plugin",
  "display_name": "My Plugin",
  "version": "0.1.0",
  "description": "Short plugin description",
  "type": "service",
  "entrypoint": "main.py"
}
```

Минимальный плагин на Python:

```python
from omni_sdk import OmniBridge


class Plugin(OmniBridge):
    def on_request(self, method, params):
        if method == "ping":
            return {"message": "pong"}
        raise ValueError(f"Unknown method: {method}")


if __name__ == "__main__":
    Plugin().run()
```

## Примечания о среде выполнения

- Сгенерированные папки, например `node_modules/`, `src-tauri/target/`, `__pycache__/`, папки `downloads/` плагинов и папки `data/` плагинов, игнорируются Git.
- Код плагинов следует хранить внутри папок плагинов. Ядро Rust запускает и останавливает их, отслеживает состояние, импортирует и экспортирует плагины, а также маршрутизирует сообщения.
- Plugin Hub может создать архив-шаблон плагина в папке Downloads.

## Участие в разработке

Omni открыт для тех, кто впервые вносит вклад в проект. В репозитории собраны небольшие реальные задачи, с которыми может справиться любой желающий,
даже если он ещё ни разу не открывал pull request.

- [Задачи для новых участников](docs/JUNIOR_TASKS.md) — 23 задачи: от глоссария до нового API-эндпоинта.
- [Руководство по участию в проекте](CONTRIBUTING.md) — полный процесс: локальная настройка, ветка, pull request и ревью.
- [Глоссарий проекта](docs/GLOSSARY.md) — простые определения терминов Omni.
- [Issue «Начните здесь»](https://github.com/Fall1ar/Omni/issues/2) — если вы не знаете, какую задачу выбрать.

Задачи удобно искать по меткам: `good first issue`, `junior`, `difficulty: easy|medium|hard` и `area: docs|hub|core|frontend`.

Issues, комментарии и описания pull request можно писать на русском, казахском или английском — ответ придёт на том же языке.

Некоторые руководства (для плагинов, протокола и архитектурная схема) уже создаются новыми участниками — они тоже есть в списке задач.
