"""Opt-in PostgreSQL smoke for the migrated Hub importer and REST query path."""

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.db import SessionLocal, engine
from app.importer import import_plugins
from app.main import create_app

pytestmark = pytest.mark.skipif(
    os.getenv("HUB_POSTGRES_SMOKE") != "1",
    reason="set HUB_POSTGRES_SMOKE=1 after applying PostgreSQL migrations",
)


def test_postgres_import_is_visible_through_hub_api(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    if engine.dialect.name != "postgresql":
        pytest.fail("PostgreSQL smoke requires a PostgreSQL DATABASE_URL")

    monkeypatch.setattr(settings, "mcp_allowed_hosts", "localhost:8000")
    monkeypatch.setattr(settings, "mcp_allowed_origins", "https://mcp.example")
    monkeypatch.setattr(settings, "hub_cors_origins", "https://rest.example")
    monkeypatch.setattr(settings, "port", 8000)

    repository_plugins = Path(__file__).resolve().parents[2] / "plugins"
    with SessionLocal() as db:
        import_plugins(db, repository_plugins)

    with TestClient(create_app(), base_url="http://localhost:8000") as client:
        response = client.get("/api/plugins/hello_world")

    assert response.status_code == 200
    plugin = response.json()
    assert plugin["name"] == "hello_world"
    assert any(version["version"] == "0.1.0" for version in plugin["versions"])
