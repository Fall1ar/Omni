"""HTTP API реестра плагинов Omni."""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import quote
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Response
from fastapi.responses import HTMLResponse, StreamingResponse
from sqlalchemy import func, or_, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.sql.elements import ColumnElement

from app.db import get_db
from app.mcp_server import build_server, transport_security
from app.models import Collection, CollectionItem, Plugin, PluginVersion
from app.schemas import CollectionOut, PluginOut, PluginVersionOut

router = APIRouter()
MAX_DOWNLOAD_FILENAME_LENGTH = 100

HUB_DIR = Path(__file__).resolve().parent.parent
# Посадочная страница лежит рядом с сервисом: в образе — /app/site/index.html,
# в репозитории — site/index.html на уровень выше каталога hub.
LANDING_CANDIDATES = (
    HUB_DIR / "site" / "index.html",
    HUB_DIR.parent / "site" / "index.html",
)


def _landing_page() -> str | None:
    for candidate in LANDING_CANDIDATES:
        if candidate.is_file():
            return candidate.read_text(encoding="utf-8")
    return None


@router.get("/", response_class=HTMLResponse, include_in_schema=False)
def landing() -> HTMLResponse:
    """Отдаёт посадочную страницу проекта, если она есть рядом с сервисом."""
    page = _landing_page()
    if page is None:
        return HTMLResponse(
            "<!doctype html><meta charset=\"utf-8\"><title>Omni Hub</title>"
            "<p>Omni Hub работает. API: <a href=\"/docs\">/docs</a>, "
            "MCP: <code>/mcp</code>.</p>"
        )
    return HTMLResponse(page)


def db_session_or_503(db: Annotated[Session, Depends(get_db)]) -> Session:
    """Отдаёт сессию базы, если база отвечает.

    Пулер Neon и засыпающий инстанс умеют рвать соединения — тогда клиенту
    честнее получить 503 (попробуй ещё раз), а не 500.
    """
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    return db


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready")
def ready(db: Annotated[Session, Depends(db_session_or_503)]) -> dict[str, str]:
    """Готовность сервиса: база отвечает (иначе 503)."""
    return {"status": "ready"}


@router.get("/api/stats")
def get_stats(
    db: Annotated[Session, Depends(db_session_or_503)],
) -> dict[str, int | dict[str, int]]:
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


@router.get("/api/plugins", response_model=list[PluginOut])
def list_plugins(
    db: Annotated[Session, Depends(db_session_or_503)],
    response: Response,
    q: str | None = None,
    plugin_type: Annotated[str | None, Query(alias="type")] = None,
    sort: Literal["name", "display_name", "created_at"] = "name",
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[Plugin]:
    filters: list[ColumnElement[bool]] = []
    if q:
        pattern = f"%{q}%"
        filters.append(
            or_(Plugin.name.ilike(pattern), Plugin.description.ilike(pattern))
        )
    if plugin_type is not None:
        filters.append(Plugin.plugin_type == plugin_type)

    filter_conditions = tuple(filters)
    total = db.scalar(select(func.count()).select_from(Plugin).where(*filter_conditions)) or 0
    response.headers["X-Total-Count"] = str(total)

    sort_column = {
        "name": Plugin.name,
        "display_name": Plugin.display_name,
        "created_at": Plugin.created_at,
    }[sort]
    statement = (
        select(Plugin)
        .options(selectinload(Plugin.versions))
        .where(*filter_conditions)
        .order_by(sort_column)
        .offset(offset)
        .limit(limit)
    )
    return list(db.scalars(statement).all())


@router.get("/api/plugins/{name}", response_model=PluginOut)
def get_plugin(name: str, db: Annotated[Session, Depends(db_session_or_503)]) -> Plugin:
    plugin = db.scalar(
        select(Plugin)
        .options(selectinload(Plugin.versions))
        .where(Plugin.name == name)
    )
    if plugin is None:
        raise HTTPException(status_code=404, detail=f"Плагин '{name}' не найден")
    return plugin


@router.get("/api/plugins/{name}/versions", response_model=list[PluginVersionOut])
def list_plugin_versions(name: str, db: Annotated[Session, Depends(db_session_or_503)]) -> list[PluginVersion]:
    plugin = db.scalar(select(Plugin.id).where(Plugin.name == name))
    if plugin is None:
        raise HTTPException(status_code=404, detail=f"Плагин '{name}' не найден")
    statement = (
        select(PluginVersion)
        .where(PluginVersion.plugin_id == plugin)
        .order_by(PluginVersion.id)
    )
    return list(db.scalars(statement).all())


@router.get("/api/plugins/{name}/versions/{version}", response_model=PluginVersionOut)
def get_plugin_version(
    name: str, version: str, db: Annotated[Session, Depends(db_session_or_503)]
) -> PluginVersion:
    plugin_id = db.scalar(select(Plugin.id).where(Plugin.name == name))
    if plugin_id is None:
        raise HTTPException(status_code=404, detail=f"Плагин '{name}' не найден")

    plugin_version = db.scalar(
        select(PluginVersion).where(
            PluginVersion.plugin_id == plugin_id,
            PluginVersion.version == version,
        )
    )
    if plugin_version is None:
        raise HTTPException(
            status_code=404, detail=f"Версия '{version}' плагина '{name}' не найдена"
        )
    return plugin_version


@router.get("/api/plugins/{name}/download")
def download_plugin(
    name: str, db: Annotated[Session, Depends(db_session_or_503)]
) -> StreamingResponse:
    """Download the last-added stored manifest as a small, manifest-only ZIP archive.

    The selected version is the row with the greatest ``PluginVersion.id``. This
    reflects insertion order in the database; it is not a semver or release-date
    comparison and does not promise the latest upstream release.
    """
    plugin = db.scalar(select(Plugin).where(Plugin.name == name))
    if plugin is None:
        raise HTTPException(status_code=404, detail=f"Плагин '{name}' не найден")

    version = db.scalar(
        select(PluginVersion)
        .where(PluginVersion.plugin_id == plugin.id)
        .order_by(PluginVersion.id.desc())
        .limit(1)
    )
    if version is None:
        raise HTTPException(status_code=404, detail=f"У плагина '{name}' нет версий")

    archive = BytesIO()
    with ZipFile(archive, mode="w", compression=ZIP_DEFLATED) as zip_file:
        zip_file.writestr(
            "manifest.json",
            json.dumps(version.manifest_raw, ensure_ascii=False, indent=2) + "\n",
        )
    archive.seek(0)

    # Keep the legacy filename ASCII and safe for all header values.
    safe_name = "".join(
        character if character.isascii() and (character.isalnum() or character in "._-") else "_"
        for character in name
    ).strip(".")[: MAX_DOWNLOAD_FILENAME_LENGTH - len(".zip")] or "plugin"
    filename = f"{safe_name}.zip"
    content_disposition = (
        f'attachment; filename="{filename}"; filename*=UTF-8\'\'{quote(filename, safe="")}'
    )
    return StreamingResponse(
        iter((archive.getvalue(),)),
        media_type="application/zip",
        headers={"Content-Disposition": content_disposition},
    )


@router.get("/api/collections", response_model=list[CollectionOut])
def list_collections(
    db: Annotated[Session, Depends(db_session_or_503)],
) -> list[CollectionOut]:
    collections = db.scalars(
        select(Collection)
        .options(selectinload(Collection.items).selectinload(CollectionItem.plugin))
        .order_by(Collection.name)
    ).all()
    return [
        CollectionOut(
            id=collection.id,
            name=collection.name,
            description=collection.description,
            created_at=collection.created_at,
            plugins=[item.plugin.name for item in collection.items],
        )
        for collection in collections
    ]


def create_app() -> FastAPI:
    """Собирает приложение вместе с MCP-сервером.

    MCP-сервер создаётся на каждый экземпляр приложения: менеджер сессий
    в SDK — синглтон, который нельзя запускать повторно.
    """
    server = build_server()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        async with server.session_manager.run():
            yield

    application = FastAPI(
        title="Omni Hub",
        version="0.1.0",
        description="HTTP-реестр плагинов Omni для поиска, просмотра манифестов и версий.",
        lifespan=lifespan,
    )
    application.include_router(router)
    # MCP-эндпоинт монтируется последним, чтобы REST-маршруты выше имели приоритет.
    application.mount(
        "/",
        server.streamable_http_app(
            streamable_http_path="/mcp",
            transport_security=transport_security(),
        ),
    )
    return application


app = create_app()
