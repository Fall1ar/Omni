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
Он живёт в отдельном репозитории [Fall1ar/Omni-Hub](https://github.com/Fall1ar/Omni-Hub), где есть инструкции
по установке, запуску и деплою: клонируйте его и выполните
`pip install -e ".[dev]"`, `alembic upgrade head`, `uvicorn app.main:app --reload`.

Хуб развёрнут на [Fly.io](https://fly.io); адрес публикуется в [README Omni-Hub](https://github.com/Fall1ar/Omni-Hub) после первого деплоя, и на нём же работают REST API
(`/api/*`) и конечная точка MCP (`/mcp`). База данных — PostgreSQL (бесплатный тариф Neon).

Docker-образ применяет миграции при старте, слушает `$PORT` и работает с любым размещённым PostgreSQL.
Пошаговые инструкции по развёртыванию (Fly.io рекомендуется, также Neon/Render/Hugging Face/Railway): [Omni Hub DEPLOY.md](https://github.com/Fall1ar/Omni-Hub/blob/main/DEPLOY.md).

Hub поддерживает Model Context Protocol поверх Streamable HTTP по адресу `/mcp`, поэтому любой MCP-клиент может искать записи реестра и читать карточки плагинов:

```bash
claude mcp add --transport http omni-hub https://<домен-omni-hub-on-fly>/mcp
```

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
