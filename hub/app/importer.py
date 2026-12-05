"""Импорт локальных манифестов плагинов в реестр."""

import argparse
import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator, ValidationError  # type: ignore[import-untyped]
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Plugin, PluginType, PluginVersion

logger = logging.getLogger(__name__)
SCHEMA_PATH = Path(__file__).resolve().parent.parent / "manifest.schema.json"


@lru_cache(maxsize=1)
def _manifest_validator() -> Draft202012Validator:
    with SCHEMA_PATH.open(encoding="utf-8") as schema_file:
        schema = json.load(schema_file)
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def _format_validation_detail(error: ValidationError) -> str:
    location = ".".join(str(part) for part in error.absolute_path)
    if error.validator == "required":
        missing = error.message.split("'")[1] if "'" in error.message else error.message
        field = f"{location}.{missing}" if location else missing
        return f"отсутствует обязательное поле '{field}'"
    if error.validator == "additionalProperties":
        extra = error.message.split("'")[1] if "'" in error.message else error.message
        field = f"{location}.{extra}" if location else extra
        return f"неизвестное поле '{field}'"
    field = location or "<root>"
    return f"некорректное значение поля '{field}': {error.message}"


def parse_manifest(path: Path) -> dict[str, Any]:
    try:
        with path.open(encoding="utf-8") as manifest_file:
            manifest = json.load(manifest_file)
    except json.JSONDecodeError as exc:
        raise ValueError(f"{path}: некорректный JSON: {exc}") from exc

    if not isinstance(manifest, dict):
        raise TypeError(f"{path}: манифест должен быть JSON-объектом")

    errors = sorted(
        _manifest_validator().iter_errors(manifest),
        key=lambda err: [str(part) for part in err.absolute_path],
    )
    if errors:
        details = "; ".join(_format_validation_detail(error) for error in errors)
        raise ValueError(f"{path}: {details}")

    return manifest


def _manifest_paths(plugins_dir: Path) -> list[Path]:
    if not plugins_dir.is_dir():
        raise ValueError(f"Каталог плагинов не найден: {plugins_dir}")

    paths: list[Path] = []
    for child in sorted(plugins_dir.iterdir()):
        if not child.is_dir():
            continue
        direct_manifest = child / "manifest.json"
        if direct_manifest.is_file():
            paths.append(direct_manifest)
            continue
        for plugin_dir in sorted(child.iterdir()):
            nested_manifest = plugin_dir / "manifest.json"
            if plugin_dir.is_dir() and nested_manifest.is_file():
                paths.append(nested_manifest)
    return paths


def import_plugins(db: Session, plugins_dir: Path) -> int:
    imported_versions = 0
    try:
        for manifest_path in _manifest_paths(plugins_dir):
            manifest = parse_manifest(manifest_path)
            name = manifest["name"]
            plugin = db.scalar(select(Plugin).where(Plugin.name == name))
            if plugin is None:
                plugin = Plugin(name=name)
                db.add(plugin)

            plugin.display_name = manifest.get("display_name", "")
            plugin.description = manifest.get("description", "")
            plugin.plugin_type = PluginType(manifest.get("type", PluginType.SERVICE))
            plugin.author = manifest.get("author")
            plugin.homepage = manifest.get("homepage")
            plugin.license = manifest.get("license")
            plugin.permissions = manifest.get("permissions", [])
            plugin.auto_start = manifest.get("auto_start", False)
            plugin.idle_timeout_sec = manifest.get("idle_timeout_sec", 300)
            db.flush()

            version = db.scalar(
                select(PluginVersion).where(
                    PluginVersion.plugin_id == plugin.id,
                    PluginVersion.version == manifest["version"],
                )
            )
            if version is None:
                version = PluginVersion(
                    plugin_id=plugin.id,
                    version=manifest["version"],
                    entrypoint=manifest["entrypoint"],
                    python=manifest.get("python", ""),
                    ui_schema=manifest.get("ui_schema"),
                    manifest_raw=manifest,
                )
                db.add(version)
                imported_versions += 1
            else:
                version.entrypoint = manifest["entrypoint"]
                version.python = manifest.get("python", "")
                version.ui_schema = manifest.get("ui_schema")
                version.manifest_raw = manifest

        db.commit()
    except Exception:
        db.rollback()
        raise

    return imported_versions


def main() -> None:
    parser = argparse.ArgumentParser(description="Импорт манифестов плагинов Omni")
    parser.add_argument("--plugins-dir", type=Path, required=True)
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    with SessionLocal() as db:
        count = import_plugins(db, args.plugins_dir)
    logger.info("Импортировано новых версий плагинов: %s", count)


if __name__ == "__main__":
    main()

