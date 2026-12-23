"""Импорт локальных манифестов плагинов в реестр."""

import argparse
import json
import logging
import os
import stat
from functools import lru_cache
from pathlib import Path
from typing import Any, TextIO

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


def _resolve_plugins_root(plugins_dir: Path) -> Path:
    try:
        root = plugins_dir.resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise ValueError(f"Каталог плагинов не найден: {plugins_dir}") from exc
    if not root.is_dir():
        raise ValueError(f"Каталог плагинов не найден: {plugins_dir}")
    return root


def _resolve_within(path: Path, root: Path) -> tuple[Path, Path]:
    try:
        resolved = path.resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise ValueError(f"{path}: путь не существует или не может быть разрешён") from exc
    try:
        relative = resolved.relative_to(root)
    except ValueError as exc:
        raise ValueError(f"{path}: путь выходит за пределы каталога плагинов {root}") from exc
    return resolved, relative


def _open_trusted_manifest(path: Path, plugins_root: Path) -> TextIO:
    plugins_root = _resolve_plugins_root(plugins_root)
    if path.is_symlink():
        raise ValueError(f"{path}: символические ссылки на манифесты запрещены")
    _, relative = _resolve_within(path, plugins_root)
    if not relative.parts:
        raise ValueError(f"{path}: ожидался файл манифеста внутри каталога плагинов")
    no_follow = getattr(os, "O_NOFOLLOW", None)
    directory_only = getattr(os, "O_DIRECTORY", None)
    if (
        not no_follow
        or not directory_only
        or os.open not in getattr(os, "supports_dir_fd", set())
    ):
        raise ValueError(
            f"{path}: безопасное открытие манифеста требует O_NOFOLLOW, O_DIRECTORY "
            "и поддержки dir_fd для os.open"
        )
    descriptor = -1

    try:
        directory_fd = os.open(
            plugins_root,
            os.O_RDONLY | directory_only | no_follow,
        )
        try:
            for component in relative.parts[:-1]:
                next_fd = os.open(
                    component,
                    os.O_RDONLY | directory_only | no_follow,
                    dir_fd=directory_fd,
                )
                os.close(directory_fd)
                directory_fd = next_fd
            descriptor = os.open(
                relative.parts[-1],
                os.O_RDONLY | no_follow | getattr(os, "O_NONBLOCK", 0),
                dir_fd=directory_fd,
            )
        finally:
            os.close(directory_fd)

        if not stat.S_ISREG(os.fstat(descriptor).st_mode):
            raise ValueError(f"{path}: манифест должен быть обычным файлом")
        manifest_file = os.fdopen(descriptor, "r", encoding="utf-8")
        descriptor = -1
        return manifest_file
    except OSError as exc:
        raise ValueError(f"{path}: не удалось безопасно открыть манифест") from exc
    finally:
        if descriptor >= 0:
            os.close(descriptor)


def _open_manifest_file(path: Path) -> TextIO:
    if path.is_symlink():
        raise ValueError(f"{path}: символические ссылки на манифесты запрещены")
    no_follow = getattr(os, "O_NOFOLLOW", None)
    if not no_follow:
        raise ValueError(f"{path}: безопасное открытие манифеста требует O_NOFOLLOW")
    descriptor = -1
    try:
        descriptor = os.open(
            path,
            os.O_RDONLY | no_follow | getattr(os, "O_NONBLOCK", 0),
        )
        if not stat.S_ISREG(os.fstat(descriptor).st_mode):
            raise ValueError(f"{path}: манифест должен быть обычным файлом")
        manifest_file = os.fdopen(descriptor, "r", encoding="utf-8")
        descriptor = -1
        return manifest_file
    except OSError as exc:
        raise ValueError(f"{path}: не удалось безопасно открыть манифест") from exc
    finally:
        if descriptor >= 0:
            os.close(descriptor)


def _is_descendant_directory(path: Path, plugins_root: Path) -> bool:
    if path.is_symlink():
        if path.is_dir():
            raise ValueError(f"{path}: символические ссылки на каталоги плагинов запрещены")
        return False
    if not path.is_dir():
        return False
    _resolve_within(path, plugins_root)
    return True


def _is_manifest_file(path: Path, plugins_root: Path) -> bool:
    if path.is_symlink():
        raise ValueError(f"{path}: символические ссылки на манифесты запрещены")
    if not path.is_file():
        return False
    _resolve_within(path, plugins_root)
    return True


def _validate_local_entrypoint(plugin_dir: Path, entrypoint: str) -> None:
    components = entrypoint.split("/")
    if (
        not entrypoint
        or entrypoint.startswith("/")
        or "\\" in entrypoint
        or ":" in entrypoint
        or any(component in {"", ".", ".."} for component in components)
    ):
        raise ValueError(f"{plugin_dir / 'manifest.json'}: небезопасный entrypoint '{entrypoint}'")

    try:
        plugin_root = plugin_dir.resolve(strict=True)
        resolved_entrypoint = plugin_root.joinpath(*components).resolve(strict=True)
    except (OSError, RuntimeError, ValueError) as exc:
        raise ValueError(
            f"{plugin_dir / 'manifest.json'}: entrypoint '{entrypoint}' не найден"
        ) from exc

    try:
        resolved_entrypoint.relative_to(plugin_root)
    except ValueError as exc:
        raise ValueError(
            f"{plugin_dir / 'manifest.json'}: entrypoint '{entrypoint}' выходит за пределы плагина"
        ) from exc
    if not resolved_entrypoint.is_file():
        raise ValueError(
            f"{plugin_dir / 'manifest.json'}: entrypoint '{entrypoint}' должен быть обычным файлом"
        )


def parse_manifest(path: Path, *, trusted_root: Path | None = None) -> dict[str, Any]:
    try:
        manifest_stream = (
            _open_trusted_manifest(path, trusted_root)
            if trusted_root is not None
            else _open_manifest_file(path)
        )
        with manifest_stream as manifest_file:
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
    plugins_root = _resolve_plugins_root(plugins_dir)
    paths: list[Path] = []
    for child in sorted(plugins_root.iterdir()):
        if not _is_descendant_directory(child, plugins_root):
            continue
        child_entries = sorted(child.iterdir())
        for entry in child_entries:
            if entry.is_symlink() and entry.is_dir():
                raise ValueError(f"{entry}: символические ссылки на каталоги плагинов запрещены")

        direct_manifest = child / "manifest.json"
        if _is_manifest_file(direct_manifest, plugins_root):
            paths.append(direct_manifest)
            continue
        for plugin_dir in child_entries:
            if not _is_descendant_directory(plugin_dir, plugins_root):
                continue
            nested_manifest = plugin_dir / "manifest.json"
            if _is_manifest_file(nested_manifest, plugins_root):
                paths.append(nested_manifest)
    return paths


def import_plugins(db: Session, plugins_dir: Path) -> int:
    imported_versions = 0
    try:
        plugins_root = _resolve_plugins_root(plugins_dir)
        manifests: list[tuple[Path, dict[str, Any]]] = []
        seen_names: dict[str, Path] = {}
        for manifest_path in _manifest_paths(plugins_root):
            manifest = parse_manifest(manifest_path, trusted_root=plugins_root)
            name = manifest["name"]
            previous_path = seen_names.get(name)
            if previous_path is not None:
                raise ValueError(
                    f"Дублирующееся имя плагина '{name}' в манифестах: "
                    f"{previous_path} и {manifest_path}"
                )
            seen_names[name] = manifest_path
            manifests.append((manifest_path, manifest))

        for manifest_path, manifest in manifests:
            _validate_local_entrypoint(manifest_path.parent, manifest["entrypoint"])

        for _, manifest in manifests:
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

