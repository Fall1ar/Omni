"""Pydantic-схемы ответов API."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class PluginVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    plugin_id: int
    version: str
    entrypoint: str
    python: str
    ui_schema: dict | list | str | int | float | bool | None
    manifest_raw: dict
    created_at: datetime


class PluginOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    display_name: str
    description: str
    plugin_type: str
    author: str | None
    homepage: str | None
    license: str | None
    permissions: list[str]
    auto_start: bool
    idle_timeout_sec: int
    created_at: datetime
    updated_at: datetime
    versions: list[PluginVersionOut] = Field(default_factory=list)


class CollectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    created_at: datetime
    plugins: list[str]

