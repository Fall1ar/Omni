"""Интеграционные тесты HTTP API и импортёра."""

import json
import re
from io import BytesIO
from pathlib import Path
from urllib.parse import quote
from zipfile import ZipFile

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


def test_unknown_manifest_field_is_imported(
    db_session: Session, tmp_path: Path, client_with_db: TestClient
) -> None:
    manifest_path = _write_manifest(tmp_path / "sample_plugin", future_field={"enabled": True})
    expected = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert import_plugins(db_session, tmp_path) == 1
    version = db_session.scalar(select(PluginVersion))
    assert version is not None
    assert version.manifest_raw == expected
    assert "future_field" in version.manifest_raw
    response = client_with_db.get("/api/plugins/sample_plugin/versions")
    assert response.status_code == 200
    assert response.json()[0]["manifest_raw"]["future_field"] == {"enabled": True}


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


@pytest.mark.parametrize("ui_schema", [[], "dynamic", 42, True, None])
def test_versions_endpoint_round_trips_non_object_ui_schema(
    ui_schema: object,
    client_with_db: TestClient,
    db_session: Session,
    tmp_path: Path,
) -> None:
    _write_manifest(tmp_path / "sample_plugin", ui_schema=ui_schema)
    import_plugins(db_session, tmp_path)
    response = client_with_db.get("/api/plugins/sample_plugin/versions")
    assert response.status_code == 200
    assert response.json()[0]["ui_schema"] == ui_schema


def test_versions_endpoint_returns_404_for_unknown(client_with_db: TestClient) -> None:
    assert client_with_db.get("/api/plugins/unknown/versions").status_code == 404


def test_download_returns_manifest_only_zip(
    client_with_db: TestClient, db_session: Session, tmp_path: Path
) -> None:
    manifest_path = _write_manifest(tmp_path / "sample_plugin", display_name="Архив")
    expected_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    import_plugins(db_session, tmp_path)

    response = client_with_db.get("/api/plugins/sample_plugin/download")

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    assert response.headers["content-disposition"] == (
        'attachment; filename="sample_plugin.zip"; filename*=UTF-8\'\'sample_plugin.zip'
    )
    with ZipFile(BytesIO(response.content)) as archive:
        assert archive.namelist() == ["manifest.json"]
        assert json.loads(archive.read("manifest.json")) == expected_manifest
        assert archive.testzip() is None


def test_download_uses_version_with_greatest_id_and_preserves_manifest_shape(
    client_with_db: TestClient, db_session: Session, tmp_path: Path
) -> None:
    plugin_dir = tmp_path / "sample_plugin"
    _write_manifest(plugin_dir, version="9.0.0", ui_schema={"fields": [{"name": "old"}]})
    assert import_plugins(db_session, tmp_path) == 1

    # A lower semver imported later must win: selection follows PluginVersion.id.
    _write_manifest(
        plugin_dir,
        version="1.0.0",
        ui_schema={"layout": {"tabs": [{"id": "main", "controls": ["run"]}]}},
    )
    latest_manifest = json.loads((plugin_dir / "manifest.json").read_text(encoding="utf-8"))
    assert import_plugins(db_session, tmp_path) == 1

    response = client_with_db.get("/api/plugins/sample_plugin/download")

    assert response.status_code == 200
    with ZipFile(BytesIO(response.content)) as archive:
        assert archive.testzip() is None
        downloaded = json.loads(archive.read("manifest.json"))
    assert downloaded == latest_manifest
    assert downloaded["ui_schema"] == {
        "layout": {"tabs": [{"id": "main", "controls": ["run"]}]}
    }
    assert "author" not in downloaded
    assert "homepage" not in downloaded
    assert "license" not in downloaded


def test_download_filename_is_safe_ascii_bounded_and_has_no_crlf(
    client_with_db: TestClient, db_session: Session, tmp_path: Path
) -> None:
    plugin_name = "bad name+?&=" + "x" * 200
    _write_manifest(tmp_path / "plugin", name=plugin_name)
    assert import_plugins(db_session, tmp_path) == 1

    response = client_with_db.get(
        "/api/plugins/" + quote(plugin_name, safe="") + "/download"
    )

    assert response.status_code == 200
    content_disposition = response.headers["content-disposition"]
    assert "\r" not in content_disposition
    assert "\n" not in content_disposition
    filename = content_disposition.split('filename="', 1)[1].split('"', 1)[0]
    assert filename.isascii()
    assert len(filename) <= 100
    assert all(character.isalnum() or character in "._-" for character in filename)


def test_download_returns_404_for_plugin_without_versions(
    client_with_db: TestClient, db_session: Session
) -> None:
    _create_plugin(db_session, "empty_plugin")

    response = client_with_db.get("/api/plugins/empty_plugin/download")

    assert response.status_code == 404
    assert response.json() == {"detail": "У плагина 'empty_plugin' нет версий"}


def test_download_returns_404_for_unknown_plugin(client_with_db: TestClient) -> None:
    response = client_with_db.get("/api/plugins/unknown/download")

    assert response.status_code == 404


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
