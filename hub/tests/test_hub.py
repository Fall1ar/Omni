"""Интеграционные тесты HTTP API и импортёра."""

import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app import importer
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
    if manifest["entrypoint"] == "main.py":
        (directory / "main.py").write_text("# test entrypoint\n", encoding="utf-8")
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


def test_import_accepts_explicitly_symlinked_plugins_root(
    db_session: Session, tmp_path: Path
) -> None:
    real_root = tmp_path / "actual_plugins"
    _write_manifest(real_root / "sample_plugin")
    selected_root = tmp_path / "selected_plugins"
    selected_root.symlink_to(real_root, target_is_directory=True)

    assert import_plugins(db_session, selected_root) == 1
    assert db_session.scalar(select(Plugin).where(Plugin.name == "sample_plugin")) is not None


@pytest.mark.parametrize("layout", ["direct_plugin", "collection", "nested_plugin"])
def test_import_rejects_symlinked_descendant_directories_transactionally(
    db_session: Session, tmp_path: Path, layout: str
) -> None:
    plugin_root = tmp_path / "plugins"
    external_plugin = tmp_path / "outside" / "sample_plugin"
    _write_manifest(external_plugin)
    _write_manifest(plugin_root / "00_valid_plugin", name="not_imported")

    if layout == "direct_plugin":
        link = plugin_root / "linked_plugin"
    elif layout == "collection":
        link = plugin_root / "linked_collection"
    else:
        link = plugin_root / "collection" / "linked_plugin"
    link.parent.mkdir(parents=True, exist_ok=True)
    link.symlink_to(external_plugin if layout != "collection" else external_plugin.parent,
                    target_is_directory=True)

    existing = Plugin(
        name="existing",
        display_name="Original",
        description="Original metadata",
    )
    db_session.add(existing)
    db_session.commit()

    with pytest.raises(ValueError, match="символические ссылки на каталоги"):
        import_plugins(db_session, plugin_root)

    assert db_session.scalar(select(Plugin).where(Plugin.name == "not_imported")) is None
    preserved = db_session.scalar(select(Plugin).where(Plugin.name == "existing"))
    assert preserved is not None
    assert preserved.display_name == "Original"
    assert preserved.description == "Original metadata"


def test_import_rejects_symlinked_manifest_to_external_file_transactionally(
    db_session: Session, tmp_path: Path
) -> None:
    plugin_root = tmp_path / "plugins"
    external_manifest = _write_manifest(tmp_path / "outside" / "external_plugin")
    _write_manifest(plugin_root / "00_valid_plugin", name="not_imported")
    linked_dir = plugin_root / "linked_plugin"
    linked_dir.mkdir(parents=True)
    (linked_dir / "manifest.json").symlink_to(external_manifest)

    with pytest.raises(ValueError, match="символические ссылки на манифесты"):
        import_plugins(db_session, plugin_root)

    assert db_session.scalar(select(Plugin)) is None
    with pytest.raises(ValueError, match="символические ссылки на манифесты"):
        parse_manifest(linked_dir / "manifest.json")


@pytest.mark.parametrize("missing_feature", ["O_NOFOLLOW", "dir_fd"])
def test_trusted_manifest_open_fails_closed_without_safe_primitives(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, missing_feature: str
) -> None:
    plugins_root = tmp_path / "plugins"
    manifest_path = _write_manifest(plugins_root / "sample_plugin")

    def unexpected_read(*_args: object, **_kwargs: object) -> None:
        pytest.fail("manifest content must not be read without safe open primitives")

    monkeypatch.setattr(importer.json, "load", unexpected_read)
    if missing_feature == "O_NOFOLLOW":
        monkeypatch.delattr(importer.os, "O_NOFOLLOW")
        expected_error = "O_NOFOLLOW"
    else:
        monkeypatch.setattr(importer.os, "supports_dir_fd", set())
        expected_error = "dir_fd"

    with pytest.raises(ValueError, match=expected_error):
        parse_manifest(manifest_path, trusted_root=plugins_root)


def test_standalone_manifest_open_fails_closed_without_o_nofollow(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    manifest_path = _write_manifest(tmp_path / "sample_plugin")

    def unexpected_read(*_args: object, **_kwargs: object) -> None:
        pytest.fail("manifest content must not be read without O_NOFOLLOW")

    monkeypatch.setattr(importer.json, "load", unexpected_read)
    monkeypatch.delattr(importer.os, "O_NOFOLLOW")

    with pytest.raises(ValueError, match="O_NOFOLLOW"):
        parse_manifest(manifest_path)


@pytest.mark.parametrize(
    "name",
    [
        "../outside",
        "nested/name",
        "sample.plugin",
        "with space",
        "naïve",
        "CON",
        "con",
        "PRN",
        "AUX",
        "NUL",
        "COM1",
        "com9",
        "LPT1",
        "lpt9",
        "plugin\n",
    ],
)
def test_manifest_rejects_unsafe_plugin_names(tmp_path: Path, name: str) -> None:
    manifest_path = _write_manifest(tmp_path / "plugin", name=name)

    with pytest.raises(ValueError, match=r"manifest\.json.*name"):
        parse_manifest(manifest_path)


@pytest.mark.parametrize(
    "entrypoint",
    [
        "",
        "../outside.py",
        "src/../../outside.py",
        "/absolute/main.py",
        "C:/main.py",
        "C:\\main.py",
        "src\\main.py",
        "src//main.py",
        "./main.py",
        "src/.",
        "main.py\n",
    ],
)
def test_manifest_rejects_unsafe_entrypoint_syntax(
    tmp_path: Path, entrypoint: str
) -> None:
    manifest_path = _write_manifest(tmp_path / "plugin", entrypoint=entrypoint)

    with pytest.raises(ValueError, match=r"manifest\.json.*entrypoint"):
        parse_manifest(manifest_path)


@pytest.mark.parametrize(
    "ui_schema",
    [None, {}, [], "text", 3, 1.5, True, {"nested": [1, "two", None]}],
)
def test_manifest_accepts_arbitrary_json_ui_schema(
    db_session: Session, tmp_path: Path, ui_schema: object
) -> None:
    _write_manifest(tmp_path / "plugin", ui_schema=ui_schema)

    assert import_plugins(db_session, tmp_path) == 1
    version = db_session.scalar(select(PluginVersion))
    assert version is not None
    assert version.ui_schema == ui_schema


def test_manifest_parsing_does_not_require_entrypoint_file(
    tmp_path: Path,
) -> None:
    manifest_path = _write_manifest(
        tmp_path / "manifest_only",
        entrypoint="generated/by-a-remote-builder.py",
    )

    assert parse_manifest(manifest_path)["entrypoint"] == "generated/by-a-remote-builder.py"


def test_local_import_accepts_existing_nested_entrypoint(
    db_session: Session, tmp_path: Path
) -> None:
    plugin_dir = tmp_path / "plugins" / "sample_plugin"
    (plugin_dir / "src").mkdir(parents=True)
    (plugin_dir / "src" / "main.py").write_text("# nested entrypoint\n", encoding="utf-8")
    _write_manifest(plugin_dir, entrypoint="src/main.py")

    assert import_plugins(db_session, tmp_path / "plugins") == 1
    version = db_session.scalar(select(PluginVersion))
    assert version is not None
    assert version.entrypoint == "src/main.py"


@pytest.mark.parametrize("kind", ["missing", "external_symlink"])
def test_local_import_rejects_missing_or_outside_entrypoint(
    db_session: Session, tmp_path: Path, kind: str
) -> None:
    plugin_dir = tmp_path / "plugins" / "sample_plugin"
    if kind == "missing":
        entrypoint = "missing.py"
    else:
        entrypoint = "outside.py"
        external_file = tmp_path / "outside.py"
        external_file.write_text("# outside the plugin\n", encoding="utf-8")
        (plugin_dir).mkdir(parents=True)
        (plugin_dir / entrypoint).symlink_to(external_file)
    _write_manifest(plugin_dir, entrypoint=entrypoint)

    with pytest.raises(ValueError, match="entrypoint"):
        import_plugins(db_session, tmp_path / "plugins")
    assert db_session.scalar(select(Plugin)) is None


@pytest.mark.parametrize(
    ("layout", "second_version"),
    [
        ("root_and_collection", "1.0.0"),
        ("root_and_collection", "2.0.0"),
        ("two_collections", "1.0.0"),
        ("two_collections", "2.0.0"),
    ],
)
def test_duplicate_import_rolls_back_fresh_database(
    db_session: Session, tmp_path: Path, layout: str, second_version: str
) -> None:
    _write_manifest(tmp_path / "00_valid_plugin", name="unrelated")
    if layout == "root_and_collection":
        first_path = _write_manifest(tmp_path / "a_duplicate")
        second_path = _write_manifest(
            tmp_path / "z_collection" / "duplicate", version=second_version
        )
    else:
        first_path = _write_manifest(tmp_path / "a_collection" / "duplicate")
        second_path = _write_manifest(
            tmp_path / "b_collection" / "duplicate", version=second_version
        )

    with pytest.raises(ValueError) as error:
        import_plugins(db_session, tmp_path)

    message = str(error.value)
    assert str(first_path) in message
    assert str(second_path) in message
    assert "sample_plugin" in message
    assert db_session.scalar(select(Plugin)) is None
    assert db_session.scalar(select(PluginVersion)) is None


@pytest.mark.parametrize("second_version", ["1.0.0", "2.0.0"])
def test_duplicate_import_preserves_preexisting_rows(
    db_session: Session, tmp_path: Path, second_version: str
) -> None:
    existing = Plugin(
        name="sample_plugin",
        display_name="Original",
        description="Original description",
        plugin_type=PluginType.TOOL,
        author="Original author",
        homepage="https://original.example",
        license="Original-License",
        permissions=["original:permission"],
        auto_start=True,
        idle_timeout_sec=45,
    )
    existing.versions.append(
        PluginVersion(
            version="1.0.0",
            entrypoint="original.py",
            python="==3.11",
            ui_schema={"original": True},
            manifest_raw={"original": True},
        )
    )
    db_session.add(existing)
    db_session.commit()

    _write_manifest(tmp_path / "00_valid_plugin", name="unrelated")
    first_path = _write_manifest(tmp_path / "a_sample_plugin", display_name="Changed")
    second_path = _write_manifest(
        tmp_path / "z_collection" / "sample_plugin",
        version=second_version,
        display_name="Also changed",
    )

    with pytest.raises(ValueError) as error:
        import_plugins(db_session, tmp_path)

    assert str(first_path) in str(error.value)
    assert str(second_path) in str(error.value)
    plugin = db_session.scalar(select(Plugin).where(Plugin.name == "sample_plugin"))
    assert plugin is not None
    assert plugin.display_name == "Original"
    assert plugin.description == "Original description"
    assert plugin.plugin_type == PluginType.TOOL
    assert plugin.author == "Original author"
    assert plugin.homepage == "https://original.example"
    assert plugin.license == "Original-License"
    assert plugin.permissions == ["original:permission"]
    assert plugin.auto_start is True
    assert plugin.idle_timeout_sec == 45
    assert [
        (
            version.version,
            version.entrypoint,
            version.python,
            version.ui_schema,
            version.manifest_raw,
        )
        for version in plugin.versions
    ] == [("1.0.0", "original.py", "==3.11", {"original": True}, {"original": True})]
    assert db_session.scalar(select(Plugin).where(Plugin.name == "unrelated")) is None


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
