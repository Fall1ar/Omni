"""Интеграционные тесты HTTP API и импортёра."""

import json
import re
from datetime import UTC, datetime
from io import BytesIO
from pathlib import Path
from typing import Self
from urllib.parse import quote
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.importer import import_plugins, parse_manifest
from app.models import Collection, CollectionItem, Plugin, PluginType, PluginVersion
from app.schemas import PluginVersionOut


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
    response = client_with_db.get("/api/plugins")
    assert response.json() == []
    assert response.headers["X-Total-Count"] == "0"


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

    first_page = client_with_db.get("/api/plugins", params={"limit": 1, "offset": 0})
    second_page = client_with_db.get("/api/plugins", params={"limit": 1, "offset": 1})
    beyond_last_page = client_with_db.get("/api/plugins", params={"limit": 1, "offset": 3})

    assert first_page.headers["X-Total-Count"] == "3"
    assert second_page.headers["X-Total-Count"] == "3"
    assert beyond_last_page.headers["X-Total-Count"] == "3"
    assert [plugin["name"] for plugin in first_page.json()] == ["alpha"]
    assert [plugin["name"] for plugin in second_page.json()] == ["bravo"]
    assert beyond_last_page.json() == []
    assert isinstance(first_page.json(), list)
    assert set(first_page.json()[0]) == {
        "id",
        "name",
        "display_name",
        "description",
        "plugin_type",
        "author",
        "homepage",
        "license",
        "permissions",
        "auto_start",
        "idle_timeout_sec",
        "created_at",
        "updated_at",
        "versions",
    }


def test_list_plugins_total_count_uses_search_and_type_filters(
    client_with_db: TestClient, db_session: Session
) -> None:
    _create_plugin(db_session, "needle_daemon_one", "daemon")
    _create_plugin(db_session, "needle_daemon_two", "daemon")
    _create_plugin(db_session, "needle_service", "service")
    _create_plugin(db_session, "other_daemon", "daemon")

    first_page = client_with_db.get(
        "/api/plugins", params={"q": "needle", "type": "daemon", "limit": 1}
    )
    second_page = client_with_db.get(
        "/api/plugins", params={"q": "needle", "type": "daemon", "limit": 1, "offset": 1}
    )

    assert first_page.headers["X-Total-Count"] == "2"
    assert second_page.headers["X-Total-Count"] == "2"
    assert [plugin["name"] for plugin in first_page.json()] == ["needle_daemon_one"]
    assert [plugin["name"] for plugin in second_page.json()] == ["needle_daemon_two"]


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


def test_get_plugin_version_returns_exact_plugin_and_version(
    client_with_db: TestClient, db_session: Session, tmp_path: Path
) -> None:
    manifests = (
        ("set_alpha_v1", "alpha_plugin", "1.0.0"),
        ("set_alpha_v2", "alpha_plugin", "2.0.0"),
        ("set_beta_v1", "beta_plugin", "1.0.0"),
        ("set_beta_v2", "beta_plugin", "2.0.0"),
    )
    for directory, name, version in manifests:
        _write_manifest(
            tmp_path / directory / name,
            name=name,
            version=version,
            entrypoint=f"{name}_{version}.py",
        )
    assert import_plugins(db_session, tmp_path) == 4

    expected = db_session.scalar(
        select(PluginVersion)
        .join(Plugin)
        .where(Plugin.name == "alpha_plugin", PluginVersion.version == "2.0.0")
    )
    assert expected is not None
    expected_beta = db_session.scalar(
        select(PluginVersion)
        .join(Plugin)
        .where(Plugin.name == "beta_plugin", PluginVersion.version == "2.0.0")
    )
    assert expected_beta is not None

    response = client_with_db.get("/api/plugins/alpha_plugin/versions/2.0.0")

    assert response.status_code == 200
    assert response.json() == PluginVersionOut.model_validate(expected).model_dump(mode="json")

    beta_response = client_with_db.get("/api/plugins/beta_plugin/versions/2.0.0")

    assert beta_response.status_code == 200
    assert beta_response.json() == PluginVersionOut.model_validate(expected_beta).model_dump(
        mode="json"
    )


def test_get_plugin_version_returns_404_for_unknown_plugin(
    client_with_db: TestClient,
) -> None:
    response = client_with_db.get("/api/plugins/unknown/versions/1.0.0")

    assert response.status_code == 404
    assert response.json() == {"detail": "Плагин 'unknown' не найден"}


def test_get_plugin_version_returns_404_for_unknown_version(
    client_with_db: TestClient, db_session: Session
) -> None:
    _create_plugin(db_session, "sample_plugin")

    response = client_with_db.get("/api/plugins/sample_plugin/versions/9.9.9")

    assert response.status_code == 404
    assert response.json() == {
        "detail": "Версия '9.9.9' плагина 'sample_plugin' не найдена"
    }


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


def test_collections_include_plugins_without_n_plus_one(
    client_with_db: TestClient, db_session: Session
) -> None:
    first_plugin = Plugin(name="first_plugin")
    second_plugin = Plugin(name="second_plugin")
    third_plugin = Plugin(name="third_plugin")
    populated = Collection(
        name="Alpha",
        description="Two plugins",
        items=[
            CollectionItem(plugin=first_plugin),
            CollectionItem(plugin=second_plugin),
        ],
    )
    single_plugin = Collection(
        name="Beta",
        description="One plugin",
        items=[CollectionItem(plugin=third_plugin)],
    )
    empty = Collection(name="Empty", description="No plugins")
    db_session.add_all([populated, single_plugin, empty])
    db_session.commit()

    select_statements: list[str] = []

    def count_selects(
        _connection: object,
        _cursor: object,
        statement: str,
        _parameters: object,
        _context: object,
        _executemany: bool,
    ) -> None:
        if statement.lstrip().upper().startswith("SELECT"):
            select_statements.append(statement)

    bind = db_session.get_bind()
    event.listen(bind, "before_cursor_execute", count_selects)
    try:
        response = client_with_db.get("/api/collections")
    finally:
        event.remove(bind, "before_cursor_execute", count_selects)

    assert response.status_code == 200
    collections = response.json()
    assert [collection["name"] for collection in collections] == ["Alpha", "Beta", "Empty"]
    assert set(collections[0]) == {"id", "name", "description", "created_at", "plugins"}
    assert collections[0]["id"] == populated.id
    assert collections[0]["description"] == "Two plugins"
    assert set(collections[0]["plugins"]) == {"first_plugin", "second_plugin"}
    assert collections[1]["plugins"] == ["third_plugin"]
    assert collections[2]["plugins"] == []
    assert all("created_at" in collection for collection in collections)
    assert len(select_statements) == 4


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


class _FakeDownloadResponse:
    def __init__(
        self,
        payload: bytes,
        *,
        content_length: str | None = None,
        final_url: str = "https://example.test/manifest.json",
    ) -> None:
        self.payload = payload
        self.headers: dict[str, str] = {}
        if content_length is not None:
            self.headers["Content-Length"] = content_length
        self.final_url = final_url
        self.read_limit: int | None = None

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *args: object) -> None:
        return None

    def geturl(self) -> str:
        return self.final_url

    def read(self, limit: int) -> bytes:
        self.read_limit = limit
        return self.payload[:limit]


def test_import_manifest_from_url_is_bounded_and_idempotent(
    db_session: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app import importer

    payload = _write_manifest(tmp_path / "remote_plugin").read_bytes()
    response = _FakeDownloadResponse(payload, content_length=str(len(payload)))
    requested: list[tuple[str, float]] = []

    def fake_open(url: str, timeout: float) -> _FakeDownloadResponse:
        requested.append((url, timeout))
        return response

    monkeypatch.setattr(importer, "_open_manifest_url", fake_open)

    assert importer.import_manifest_url(db_session, "https://example.test/manifest.json") == 1
    assert importer.import_manifest_url(db_session, "https://example.test/manifest.json") == 0
    plugin = db_session.scalar(select(Plugin).where(Plugin.name == "sample_plugin"))
    assert plugin is not None
    assert len(plugin.versions) == 1
    assert requested == [
        ("https://example.test/manifest.json", importer.DEFAULT_REQUEST_TIMEOUT_SECONDS),
        ("https://example.test/manifest.json", importer.DEFAULT_REQUEST_TIMEOUT_SECONDS),
    ]
    assert response.read_limit == importer.DEFAULT_MAX_MANIFEST_BYTES + 1


@pytest.mark.parametrize(
    ("url", "message"),
    [
        ("file:///tmp/manifest.json", "должен использовать"),
        ("ftp://example.test/manifest.json", "должен использовать"),
        ("https://user:password@example.test/manifest.json", "логин или пароль"),
        ("https:///manifest.json", "должен использовать"),
    ],
)
def test_manifest_url_rejects_unsafe_schemes_and_credentials(
    url: str, message: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app import importer

    def fail_if_opened(_url: str, _timeout: float) -> _FakeDownloadResponse:
        pytest.fail("Invalid URL must be rejected before any network request")

    monkeypatch.setattr(importer, "_open_manifest_url", fail_if_opened)
    with pytest.raises(ValueError, match=message):
        importer._download_manifest(url)


def test_download_manifest_rejects_oversized_content_length(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app import importer

    response = _FakeDownloadResponse(b"too large", content_length="9")
    monkeypatch.setattr(importer, "_open_manifest_url", lambda _url, _timeout: response)

    with pytest.raises(ValueError, match="превышает лимит 8 байт"):
        importer._download_manifest("https://example.test/manifest.json", max_bytes=8)
    assert response.read_limit is None


def test_download_manifest_enforces_limit_without_content_length(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app import importer

    response = _FakeDownloadResponse(b"a" * 20)
    monkeypatch.setattr(importer, "_open_manifest_url", lambda _url, _timeout: response)

    with pytest.raises(ValueError, match="превышает лимит 8 байт"):
        importer._download_manifest("https://example.test/manifest.json", max_bytes=8)
    assert response.read_limit == 9


def test_download_manifest_rejects_redirect_to_non_http_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app import importer

    response = _FakeDownloadResponse(b"{}", final_url="file:///etc/passwd")
    monkeypatch.setattr(importer, "_open_manifest_url", lambda _url, _timeout: response)

    with pytest.raises(ValueError, match="должен использовать"):
        importer._download_manifest("https://example.test/manifest.json")
    assert response.read_limit is None


def test_download_manifest_wraps_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    from app import importer

    def timeout(_url: str, _timeout: float) -> _FakeDownloadResponse:
        raise TimeoutError("request timed out")

    monkeypatch.setattr(importer, "_open_manifest_url", timeout)
    with pytest.raises(ValueError, match="Не удалось скачать manifest: request timed out"):
        importer._download_manifest("https://example.test/manifest.json")


def test_importer_cli_keeps_plugins_dir_flag(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import sys

    from app import importer

    class _SessionContext:
        def __enter__(self) -> object:
            return object()

        def __exit__(self, *args: object) -> None:
            return None

    imported_paths: list[Path] = []
    monkeypatch.setattr(sys, "argv", ["app.importer", "--plugins-dir", str(tmp_path)])
    monkeypatch.setattr(importer, "SessionLocal", _SessionContext)
    monkeypatch.setattr(
        importer,
        "import_plugins",
        lambda _db, plugins_dir: imported_paths.append(plugins_dir) or 1,
    )

    importer.main()

    assert imported_paths == [tmp_path]



def test_download_manifest_enforces_limit_with_false_content_length(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app import importer

    response = _FakeDownloadResponse(b"a" * 20, content_length="1")
    monkeypatch.setattr(importer, "_open_manifest_url", lambda _url, _timeout: response)

    with pytest.raises(ValueError, match="превышает лимит 8 байт"):
        importer._download_manifest("https://example.test/manifest.json", max_bytes=8)
    assert response.read_limit == 9


def test_redirect_handler_refuses_redirects() -> None:
    from urllib.request import Request

    from app import importer

    handler = importer._NoRedirectHandler()
    request = Request("https://example.test/manifest.json")

    assert handler.redirect_request(
        request,
        None,
        302,
        "Found",
        {},
        "https://other.test/manifest.json",
    ) is None


def test_importer_cli_rejects_both_sources(monkeypatch: pytest.MonkeyPatch) -> None:
    import sys

    from app import importer

    monkeypatch.setattr(
        sys,
        "argv",
        [
            "app.importer",
            "--plugins-dir",
            "plugins",
            "--manifest-url",
            "https://example.test/manifest.json",
        ],
    )

    with pytest.raises(SystemExit) as error:
        importer.main()
    assert error.value.code == 2


def test_open_manifest_url_wires_timeout_headers_and_redirect_policy(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from urllib.error import HTTPError
    from urllib.request import Request

    from app import importer

    url = "https://example.test/manifest.json"
    calls: list[tuple[str, float]] = []
    built_handlers: list[tuple[object, ...]] = []

    class _FakeOpener:
        def open(self, request: Request, timeout: float) -> _FakeDownloadResponse:
            calls.append((request.full_url, timeout))
            assert request.get_header("Accept") == "application/json"
            handler_type = built_handlers[0][0]
            assert handler_type is importer._NoRedirectHandler
            handler = handler_type()
            assert handler.redirect_request(
                request,
                None,
                302,
                "Found",
                {},
                "https://other.test/manifest.json",
            ) is None
            raise HTTPError(request.full_url, 302, "Found", {}, None)

    def fake_build_opener(*handlers: object) -> _FakeOpener:
        built_handlers.append(handlers)
        return _FakeOpener()

    monkeypatch.setattr(importer, "build_opener", fake_build_opener)

    with pytest.raises(ValueError, match="HTTP Error 302"):
        importer._download_manifest(url, timeout=2.5)

    assert built_handlers == [(importer._NoRedirectHandler,)]
    assert calls == [(url, 2.5)]


def test_importer_cli_rejects_empty_manifest_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import sys

    from app import importer

    class _SessionContext:
        def __enter__(self) -> object:
            return object()

        def __exit__(self, *args: object) -> None:
            return None

    monkeypatch.setattr(sys, "argv", ["app.importer", "--manifest-url", ""])
    monkeypatch.setattr(importer, "SessionLocal", _SessionContext)

    with pytest.raises(ValueError, match="должен использовать"):
        importer.main()
