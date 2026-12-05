import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic.config import Config

from alembic import command
from app.config import settings


def test_plugin_type_migration(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    database = tmp_path / "registry.db"
    monkeypatch.setattr(settings, "database_url", f"sqlite:///{database}")
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "0001_init")
    with closing(sqlite3.connect(database)) as db:
        for kind in ("worker", "daemon"):
            db.execute(
                "INSERT INTO plugins (name, display_name, description, plugin_type, permissions,"
                " auto_start, idle_timeout_sec) VALUES (?, '', '', ?, '[]', 0, 300)",
                (kind, kind),
            )
        db.execute(
            "INSERT INTO plugin_versions (plugin_id, version, entrypoint, python, manifest_raw)"
            " SELECT id, '1.0', 'main.py', '', '{}' FROM plugins"
        )
        db.execute("INSERT INTO collections (name, description) VALUES ('featured', '')")
        db.execute(
            "INSERT INTO collection_items (collection_id, plugin_id)"
            " SELECT collections.id, plugins.id FROM collections CROSS JOIN plugins"
        )
        relationships = (
            "SELECT p.name, v.id, v.version, c.name, i.id FROM plugins p"
            " JOIN plugin_versions v ON v.plugin_id = p.id"
            " JOIN collection_items i ON i.plugin_id = p.id"
            " JOIN collections c ON c.id = i.collection_id ORDER BY p.id"
        )
        original = db.execute(relationships).fetchall()
        assert len(original) == 2
        db.commit()
        command.upgrade(config, "head")
        assert db.execute(relationships).fetchall() == original
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
        assert dict(db.execute("SELECT name, plugin_type FROM plugins")) == {
            "worker": "service",
            "daemon": "daemon",
        }
        with pytest.raises(sqlite3.IntegrityError, match="ck_plugins_plugin_type"):
            db.execute("UPDATE plugins SET plugin_type = 'worker'")
        db.rollback()
        command.downgrade(config, "0001_init")
        assert db.execute(relationships).fetchall() == original
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
        db.execute("UPDATE plugins SET plugin_type = 'worker'")
