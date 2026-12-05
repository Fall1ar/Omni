"""HTTP API реестра плагинов Omni."""

from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query
from sqlalchemy import func, or_, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.db import get_db
from app.models import Collection, Plugin, PluginVersion
from app.schemas import CollectionOut, PluginOut, PluginVersionOut

app = FastAPI(
    title="Omni Hub",
    version="0.1.0",
    description="HTTP-реестр плагинов Omni для поиска, просмотра манифестов и версий.",
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/ready")
def ready(db: Annotated[Session, Depends(get_db)]) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    return {"status": "ready"}

@app.get("/api/stats")
def get_stats(
    db: Annotated[Session, Depends(get_db)],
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

@app.get("/api/plugins", response_model=list[PluginOut])
def list_plugins(
    db: Annotated[Session, Depends(get_db)],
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


@app.get("/api/plugins/{name}", response_model=PluginOut)
def get_plugin(name: str, db: Annotated[Session, Depends(get_db)]) -> Plugin:
    plugin = db.scalar(
        select(Plugin)
        .options(selectinload(Plugin.versions))
        .where(Plugin.name == name)
    )
    if plugin is None:
        raise HTTPException(status_code=404, detail=f"Плагин '{name}' не найден")
    return plugin


@app.get("/api/plugins/{name}/versions", response_model=list[PluginVersionOut])
def list_plugin_versions(name: str, db: Annotated[Session, Depends(get_db)]) -> list[PluginVersion]:
    plugin = db.scalar(select(Plugin.id).where(Plugin.name == name))
    if plugin is None:
        raise HTTPException(status_code=404, detail=f"Плагин '{name}' не найден")
    statement = (
        select(PluginVersion)
        .where(PluginVersion.plugin_id == plugin)
        .order_by(PluginVersion.id)
    )
    return list(db.scalars(statement).all())


@app.get("/api/collections", response_model=list[CollectionOut])
def list_collections(db: Annotated[Session, Depends(get_db)]) -> list[Collection]:
    return list(db.scalars(select(Collection).order_by(Collection.name)).all())

