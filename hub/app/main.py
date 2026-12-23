"""HTTP API реестра плагинов Omni."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query
from fastapi.responses import HTMLResponse
from sqlalchemy import func, or_, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload
from starlette.middleware.cors import CORSMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from app.config import parse_origin_allowlist, settings
from app.db import get_db
from app.mcp_server import build_server, transport_security
from app.models import Collection, Plugin, PluginVersion
from app.schemas import CollectionOut, PluginOut, PluginVersionOut

router = APIRouter()

HUB_DIR = Path(__file__).resolve().parent.parent
# Посадочная страница лежит рядом с сервисом: в образе — /app/site/index.html,
# в репозитории — site/index.html на уровень выше каталога hub.
LANDING_CANDIDATES = (
    HUB_DIR / "site" / "index.html",
    HUB_DIR.parent / "site" / "index.html",
)


class RestCorsMiddleware:
    """Apply configured CORS policy to REST API routes without wrapping MCP."""

    def __init__(self, app: ASGIApp, allowed_origins: list[str]) -> None:
        self.app = app
        self.cors_app = CORSMiddleware(
            app,
            allow_origins=allowed_origins,
            allow_methods=["GET"],
            allow_headers=["Accept", "Content-Type"],
            allow_credentials=False,
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        if scope["type"] == "http" and (path == "/api" or path.startswith("/api/")):
            await self.cors_app(scope, receive, send)
        else:
            await self.app(scope, receive, send)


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
    q: str | None = None,
    plugin_type: Annotated[str | None, Query(alias="type")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[Plugin]:
    statement = select(Plugin).options(selectinload(Plugin.versions))
    if q:
        pattern = f"%{q}%"
        statement = statement.where(
            or_(Plugin.name.ilike(pattern), Plugin.description.ilike(pattern))
        )
    if plugin_type is not None:
        statement = statement.where(Plugin.plugin_type == plugin_type)
    statement = statement.order_by(Plugin.name).offset(offset).limit(limit)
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


@router.get("/api/collections", response_model=list[CollectionOut])
def list_collections(db: Annotated[Session, Depends(db_session_or_503)]) -> list[Collection]:
    return list(db.scalars(select(Collection).order_by(Collection.name)).all())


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
    application.add_middleware(
        RestCorsMiddleware,
        allowed_origins=parse_origin_allowlist(settings.hub_cors_origins, "HUB_CORS_ORIGINS"),
    )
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
