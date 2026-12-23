"""MCP-сервер Omni Hub: реестр плагинов из любого MCP-клиента.

Транспорт — streamable HTTP, эндпоинт /mcp (тот же домен, что и REST API).
Инструменты читают ту же базу, что и HTTP-маршруты, поэтому MCP и REST
всегда показывают одинаковые данные.

Подключение к клиенту (Claude Code, Cursor, Continue, любой MCP-клиент):

    claude mcp add --transport http omni-hub https://<домен>/mcp

Проверка Host включена всегда. Без MCP_ALLOWED_HOSTS доступны только localhost
и loopback-адреса на настроенном PORT; удалённые развёртывания задают точный список.
"""

from __future__ import annotations

from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.config import Settings, parse_host_allowlist, parse_origin_allowlist, settings
from app.db import SessionLocal
from app.models import Collection, Plugin, PluginVersion

SEARCH_PLUGINS = (
    "Ищет плагины по имени и описанию. Args: query — подстрока для поиска (пусто — все плагины); "
    "plugin_type — service, app, tool или daemon (пусто — любые); "
    "limit — максимум результатов, от 1 до 100. "
    "Возвращает {plugins: [...], count: N} — список карточек и их количество."
)
GET_PLUGIN = (
    "Возвращает подробности плагина: описание, автор, лицензию, версии и точки входа. "
    "Args: name — имя плагина из реестра, например media_downloader."
)
HUB_STATS = (
    "Счётчики реестра: сколько плагинов, версий и подборок, и сколько плагинов каждого типа."
)
LIST_COLLECTIONS = "Возвращает готовые подборки плагинов и сколько плагинов в каждой."


def transport_security(config: Settings | None = None) -> TransportSecuritySettings:
    """Restrict MCP to local hosts by default; remote hosts require explicit configuration."""
    config = config or settings
    allowed = parse_host_allowlist(config.mcp_allowed_hosts)
    if not allowed:
        local_hosts = ("localhost", "127.0.0.1", "[::1]")
        allowed = [
            entry
            for host in local_hosts
            for entry in (host, f"{host}:{config.port}")
        ]
    origins = parse_origin_allowlist(config.mcp_allowed_origins, "MCP_ALLOWED_ORIGINS")
    return TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=allowed,
        allowed_origins=origins,
    )


def plugin_payload(plugin: Plugin) -> dict[str, Any]:
    """Плагин в виде простого словаря — так его удобно отдавать в MCP."""
    return {
        "name": plugin.name,
        "display_name": plugin.display_name or plugin.name,
        "description": plugin.description,
        "type": plugin.plugin_type.value,
        "author": plugin.author,
        "homepage": plugin.homepage,
        "license": plugin.license,
        "permissions": list(plugin.permissions or []),
        "auto_start": bool(plugin.auto_start),
        "idle_timeout_sec": plugin.idle_timeout_sec,
        "versions": [
            {
                "version": version.version,
                "entrypoint": version.entrypoint,
                "python": version.python,
                "created_at": version.created_at.isoformat() if version.created_at else None,
            }
            for version in plugin.versions
        ],
    }


def search_plugins(query: str = "", plugin_type: str = "", limit: int = 20) -> dict[str, Any]:
    """Ищет плагины по имени и описанию.

    Возвращает словарь, а не список: иначе MCP-клиент в текстовом ответе
    получает только первый элемент списка, а не все результаты.
    """
    safe_limit = max(1, min(int(limit), 100))
    with SessionLocal() as db:
        statement = select(Plugin).options(selectinload(Plugin.versions)).order_by(Plugin.name)
        if query:
            pattern = f"%{query}%"
            statement = statement.where(
                or_(Plugin.name.ilike(pattern), Plugin.description.ilike(pattern))
            )
        if plugin_type:
            statement = statement.where(Plugin.plugin_type == plugin_type)
        plugins = [plugin_payload(plugin) for plugin in db.scalars(statement.limit(safe_limit)).all()]
    return {"plugins": plugins, "count": len(plugins)}


def get_plugin(name: str) -> dict[str, Any]:
    """Отдаёт карточку плагина по имени."""
    with SessionLocal() as db:
        plugin = db.scalar(
            select(Plugin).options(selectinload(Plugin.versions)).where(Plugin.name == name)
        )
        if plugin is None:
            return {
                "found": False,
                "name": name,
                "hint": "Плагин не найден. Попробуй search_plugins без фильтров.",
            }
        payload = plugin_payload(plugin)
        payload["found"] = True
        return payload


def hub_stats() -> dict[str, Any]:
    """Считает плагины, версии и подборки в реестре."""
    with SessionLocal() as db:
        by_type = {
            plugin_type.value: count
            for plugin_type, count in db.execute(
                select(Plugin.plugin_type, func.count()).group_by(Plugin.plugin_type)
            )
        }
        return {
            "plugins": sum(by_type.values()),
            "versions": db.scalar(select(func.count()).select_from(PluginVersion)) or 0,
            "collections": db.scalar(select(func.count()).select_from(Collection)) or 0,
            "by_type": by_type,
        }


def list_collections() -> list[dict[str, Any]]:
    """Отдаёт список подборок реестра."""
    with SessionLocal() as db:
        collections = list(db.scalars(select(Collection).order_by(Collection.name)).all())
        return [
            {
                "name": collection.name,
                "description": collection.description,
                "plugins": len(collection.items),
            }
            for collection in collections
        ]


def build_server() -> MCPServer:
    """Создаёт MCP-сервер с инструментами реестра.

    Сервер создаётся на каждый экземпляр приложения: менеджер сессий в SDK
    — синглтон, который нельзя запускать повторно.
    """
    server = MCPServer(
        name="omni-hub",
        title="Omni Hub",
        description="Реестр плагинов Omni: поиск, карточки плагинов, версии, статистика.",
        instructions=(
            "Omni Hub — реестр плагинов Omni: десктопный менеджер плагинов на Tauri v2 + Rust, "
            "плагины — отдельные процессы на Python, общение через JSON-lines по stdin/stdout. "
            "Инструменты: search_plugins — поиск по имени и описанию, get_plugin — карточка "
            "плагина с версиями и точками входа, hub_stats — счётчики реестра, "
            "list_collections — готовые подборки плагинов."
        ),
        version="0.1.0",
    )
    server.add_tool(search_plugins, name="search_plugins", title="Поиск плагинов", description=SEARCH_PLUGINS)
    server.add_tool(get_plugin, name="get_plugin", title="Карточка плагина", description=GET_PLUGIN)
    server.add_tool(hub_stats, name="hub_stats", title="Статистика реестра", description=HUB_STATS)
    server.add_tool(list_collections, name="list_collections", title="Подборки плагинов", description=LIST_COLLECTIONS)
    return server
