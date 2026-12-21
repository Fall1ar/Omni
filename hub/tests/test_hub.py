"""Интеграционные тесты HTTP API и импортёра."""

import json
import re
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.importer import import_plugins, parse_manifest
from app.models import Collection, Plugin, PluginType, PluginVersion


def _write_manifest(directory: Path, **overrides: object) -> Path:
    manifest = {
        "name": "sample_plugin",
        "display_name": "Sample Plugin",
        "version": "1.0.0",
        "description": "Plugin for registry tests",
        "type": "service",
        "entrypoint": "main.py",
        "python": ">=3.11",
        "permissions": ["fs:read"],
        "auto_start": False,
        "idle_timeout_sec": 300,
    }
    manifest.update(overrides)
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / "manifest.json"
    path.write_text(json.dumps(manifest), encoding="utf-8")
    return path


def _create_plugin(db_session: Session, name: str, plugin_type: str = "service") -> None:
    db_session.add(
        Plugin(
            name=name,
            display_name=name.title(),
            description=f"Description for {name}",
            plugin_type=plugin_type,
            permissions=[],
            auto_start=False,
            idle_timeout_sec=300,
        )
    )
    db_session.commit()


def _create_sort_test_plugins(db_session: Session) -> None:
    db_session.add_all(
        [
            Plugin(
                name="zebra_tool",
                display_name="Alpha display",
                description="Match this plugin",
                plugin_type="app",
                created_at=datetime(2024, 1, 3, tzinfo=UTC),
            ),
            Plugin(
                name="bravo_tool",
                display_name="Charlie display",
                description="Match this plugin",
                plugin_type="app",
                created_at=datetime(2024, 1, 1, tzinfo=UTC),
            ),
            Plugin(
                name="alpha_tool",
                display_name="Bravo display",
                description="Other description",
                plugin_type="app",
                created_at=datetime(2024, 1, 2, tzinfo=UTC),
            ),
            Plugin(
                name="delta_tool",
                display_name="Delta display",
                description="Match this plugin",
                plugin_type="service",
                created_at=datetime(2024, 1, 4, tzinfo=UTC),
            ),
        ]
    )
    db_session.commit()


def test_health_ok(client_with_db: TestClient) -> None:
    response = client_with_db.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_ready_ok(client_with_db: TestClient) -> None:
    response = client_with_db.get("/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_ready_database_unavailable(
    client_with_db: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail_execute(_statement: object) -> None:
        raise SQLAlchemyError("database is unavailable")

    monkeypatch.setattr(db_session, "execute", fail_execute)

    response = client_with_db.get("/ready")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}


def test_list_plugins_empty(client_with_db: TestClient) -> None:
    assert client_with_db.get("/api/plugins").json() == []


def test_create_and_get_plugin(client_with_db: TestClient, db_session: Session) -> None:
    _create_plugin(db_session, "sample_plugin")
    response = client_with_db.get("/api/plugins/sample_plugin")
    assert response.status_code == 200
    assert response.json()["name"] == "sample_plugin"
    assert response.json()["versions"] == []


def test_get_plugin_not_found(client_with_db: TestClient) -> None:
    response = client_with_db.get("/api/plugins/unknown")
    assert response.status_code == 404
    assert "detail" in response.json()


def test_filter_by_type(client_with_db: TestClient, db_session: Session) -> None:
    _create_plugin(db_session, "daemon_one", "daemon")
    _create_plugin(db_session, "app_one", "app")
    response = client_with_db.get("/api/plugins", params={"type": "daemon"})
    assert [plugin["name"] for plugin in response.json()] == ["daemon_one"]


def test_search_by_name(client_with_db: TestClient, db_session: Session) -> None:
    _create_plugin(db_session, "manga_viewer")
    _create_plugin(db_session, "hello_world")
    response = client_with_db.get("/api/plugins", params={"q": "MANGA"})
    assert [plugin["name"] for plugin in response.json()] == ["manga_viewer"]


def test_search_by_description(client_with_db: TestClient, db_session: Session) -> None:
    db_session.add(
        Plugin(
            name="described",
            display_name="Described",
            description="Downloads public media",
            plugin_type="service",
            permissions=[],
            auto_start=False,
            idle_timeout_sec=300,
        )
    )
    db_session.commit()
    response = client_with_db.get("/api/plugins", params={"q": "PUBLIC MEDIA"})
    assert [plugin["name"] for plugin in response.json()] == ["described"]


def test_limit_and_offset(client_with_db: TestClient, db_session: Session) -> None:
    for name in ("charlie", "alpha", "bravo"):
        _create_plugin(db_session, name)
    response = client_with_db.get("/api/plugins", params={"limit": 1, "offset": 1})
    assert [plugin["name"] for plugin in response.json()] == ["bravo"]


@pytest.mark.parametrize(
    ("sort", "expected_names"),
    [
        ("name", ["alpha_tool", "bravo_tool", "delta_tool", "zebra_tool"]),
        (None, ["alpha_tool", "bravo_tool", "delta_tool", "zebra_tool"]),
        ("display_name", ["zebra_tool", "alpha_tool", "bravo_tool", "delta_tool"]),
        ("created_at", ["bravo_tool", "alpha_tool", "zebra_tool", "delta_tool"]),
    ],
)
def test_list_plugins_sorting(
    client_with_db: TestClient,
    db_session: Session,
    sort: str | None,
    expected_names: list[str],
) -> None:
    _create_sort_test_plugins(db_session)

    params = {} if sort is None else {"sort": sort}
    response = client_with_db.get("/api/plugins", params=params)

    assert response.status_code == 200
    assert [plugin["name"] for plugin in response.json()] == expected_names


def test_list_plugins_invalid_sort_returns_422(client_with_db: TestClient) -> None:
    response = client_with_db.get("/api/plugins", params={"sort": "updated_at"})

    assert response.status_code == 422


def test_list_plugins_sort_with_filters_and_pagination(
    client_with_db: TestClient, db_session: Session
) -> None:
    _create_sort_test_plugins(db_session)

    response = client_with_db.get(
        "/api/plugins",
        params={"sort": "display_name", "q": "MATCH", "type": "app", "limit": 1, "offset": 1},
    )

    assert response.status_code == 200
    assert [plugin["name"] for plugin in response.json()] == ["bravo_tool"]


def test_import_manifest_creates_plugin_and_version(db_session: Session, tmp_path: Path) -> None:
    _write_manifest(tmp_path / "sample_plugin")
    assert import_plugins(db_session, tmp_path) == 1
    plugin = db_session.scalar(select(Plugin).where(Plugin.name == "sample_plugin"))
    assert plugin is not None
    assert plugin.plugin_type == "service"
    assert len(plugin.versions) == 1


def test_import_manifest_twice_is_idempotent(db_session: Session, tmp_path: Path) -> None:
    _write_manifest(tmp_path / "sample_plugin")
    assert import_plugins(db_session, tmp_path) == 1
    assert import_plugins(db_session, tmp_path) == 0
    assert len(list(db_session.scalars(select(PluginVersion)))) == 1


def test_import_manifest_missing_field_raises(tmp_path: Path) -> None:
    manifest_path = tmp_path / "manifest.json"
    manifest_path.write_text('{"name": "incomplete"}', encoding="utf-8")
    with pytest.raises(ValueError, match="manifest.json.*version"):
        parse_manifest(manifest_path)


@pytest.mark.parametrize(
    ("overrides", "expected_field"),
    [
        ({"type": "worker"}, "type"),
        ({"idle_timeout_sec": -1}, "idle_timeout_sec"),
        ({"permissions": [123]}, "permissions.0"),
        ({"auto_start": "yes"}, "auto_start"),
        ({"name": ""}, "name"),
        ({"unexpected_field": True}, "unexpected_field"),
    ],
)
def test_import_manifest_invalid_field_raises(
    tmp_path: Path, overrides: dict[str, object], expected_field: str
) -> None:
    manifest_path = _write_manifest(tmp_path / "broken_plugin", **overrides)
    with pytest.raises(ValueError, match=rf"manifest\.json.*{re.escape(expected_field)}"):
        parse_manifest(manifest_path)


def test_import_repo_plugins_succeeds(db_session: Session) -> None:
    repo_plugins_dir = Path(__file__).resolve().parents[2] / "plugins"
    assert import_plugins(db_session, repo_plugins_dir) >= 5


def test_import_collects_nested_plugin(db_session: Session, tmp_path: Path) -> None:
    _write_manifest(tmp_path / "collection_one" / "sample_plugin")
    assert import_plugins(db_session, tmp_path) == 1
    assert db_session.scalar(select(Plugin).where(Plugin.name == "sample_plugin")) is not None


def test_permissions_are_stored(db_session: Session, tmp_path: Path) -> None:
    _write_manifest(tmp_path / "sample_plugin", permissions=["net:download", "fs:write"])
    import_plugins(db_session, tmp_path)
    plugin = db_session.scalar(select(Plugin).where(Plugin.name == "sample_plugin"))
    assert plugin is not None
    assert plugin.permissions == ["net:download", "fs:write"]


def test_author_is_preserved(db_session: Session, tmp_path: Path) -> None:
    _write_manifest(tmp_path / "sample_plugin", author="Portfolio Author")
    import_plugins(db_session, tmp_path)
    plugin = db_session.scalar(select(Plugin).where(Plugin.name == "sample_plugin"))
    assert plugin is not None
    assert plugin.author == "Portfolio Author"


def test_manifest_raw_is_kept(db_session: Session, tmp_path: Path) -> None:
    manifest_path = _write_manifest(tmp_path / "sample_plugin", author="Raw Author")
    expected = json.loads(manifest_path.read_text(encoding="utf-8"))
    import_plugins(db_session, tmp_path)
    version = db_session.scalar(select(PluginVersion))
    assert version is not None
    assert version.manifest_raw == expected


def test_invalid_limit_returns_422(client_with_db: TestClient) -> None:
    assert client_with_db.get("/api/plugins", params={"limit": 0}).status_code == 422


def test_limit_above_maximum_returns_422(client_with_db: TestClient) -> None:
    assert client_with_db.get("/api/plugins", params={"limit": 201}).status_code == 422


def test_openapi_schema_available(client_with_db: TestClient) -> None:
    response = client_with_db.get("/openapi.json")
    assert response.status_code == 200
    assert response.json()["info"]["title"] == "Omni Hub"


def test_versions_endpoint_returns_imported_version(
    client_with_db: TestClient, db_session: Session, tmp_path: Path
) -> None:
    _write_manifest(tmp_path / "sample_plugin")
    import_plugins(db_session, tmp_path)
    response = client_with_db.get("/api/plugins/sample_plugin/versions")
    assert response.status_code == 200
    assert response.json()[0]["version"] == "1.0.0"


def test_versions_endpoint_returns_404_for_unknown(client_with_db: TestClient) -> None:
    assert client_with_db.get("/api/plugins/unknown/versions").status_code == 404


def test_collections_endpoint_is_empty(client_with_db: TestClient) -> None:
    assert client_with_db.get("/api/collections").json() == []


def test_stats_empty(client_with_db: TestClient) -> None:
    response = client_with_db.get("/api/stats")

    assert response.status_code == 200
    assert response.json() == {
        "plugins": 0,
        "versions": 0,
        "collections": 0,
        "by_type": {},
    }


def test_stats_with_imported_plugins(
    client_with_db: TestClient, db_session: Session, tmp_path: Path
) -> None:
    _write_manifest(tmp_path / "sample_plugin")
    assert import_plugins(db_session, tmp_path) == 1

    response = client_with_db.get("/api/stats")

    assert response.status_code == 200
    assert response.json() == {
        "plugins": 1,
        "versions": 1,
        "collections": 0,
        "by_type": {"service": 1},
    }


def test_stats_multiple_types_and_collections(
    client_with_db: TestClient, db_session: Session
) -> None:
    _create_plugin(db_session, "plugin_one", "service")
    _create_plugin(db_session, "plugin_two", "service")
    _create_plugin(db_session, "plugin_three", "daemon")

    db_session.add(Collection(name="Test Collection"))
    db_session.commit()

    response = client_with_db.get("/api/stats")

    assert response.status_code == 200
    assert response.json() == {
        "plugins": 3,
        "versions": 0,
        "collections": 1,
        "by_type": {"service": 2, "daemon": 1},
    }


def test_stats_multiple_versions(
    client_with_db: TestClient, db_session: Session, tmp_path: Path
) -> None:
    plugin_dir = tmp_path / "sample_plugin"

    _write_manifest(plugin_dir, version="1.0.0")
    assert import_plugins(db_session, tmp_path) == 1

    _write_manifest(plugin_dir, version="2.0.0")
    assert import_plugins(db_session, tmp_path) == 1

    response = client_with_db.get("/api/stats")

    assert response.status_code == 200
    assert response.json() == {
        "plugins": 1,
        "versions": 2,
        "collections": 0,
        "by_type": {"service": 1},
    }


@pytest.mark.parametrize("kind", [*PluginType, None])
def test_import_plugin_type(db_session: Session, tmp_path: Path, kind: PluginType | None) -> None:
    path = _write_manifest(tmp_path / "plugin")
    manifest = json.loads(path.read_text())
    if kind is None:
        del manifest["type"]
    else:
        manifest["type"] = kind.value
    path.write_text(json.dumps(manifest))
    import_plugins(db_session, tmp_path)
    assert db_session.scalar(select(Plugin.plugin_type)) is (kind or PluginType.SERVICE)


def test_model_default(db_session: Session) -> None:
    db_session.add(Plugin(name="default"))
    db_session.commit()
    assert db_session.scalar(select(Plugin.plugin_type)) is PluginType.SERVICE


def test_import_unknown_type(db_session: Session, tmp_path: Path) -> None:
    _write_manifest(tmp_path / "broken", type="worker")
    with pytest.raises(ValueError, match=r"manifest\.json.*'type'.*'worker'.*'service'"):
        import_plugins(db_session, tmp_path)
