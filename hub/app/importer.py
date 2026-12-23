"""Импорт локальных и удалённых манифестов плагинов в реестр."""

import argparse
import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from jsonschema import Draft202012Validator, ValidationError  # type: ignore[import-untyped]
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Plugin, PluginType, PluginVersion

logger = logging.getLogger(__name__)
SCHEMA_PATH = Path(__file__).resolve().parent.parent / "manifest.schema.json"
DEFAULT_REQUEST_TIMEOUT_SECONDS = 10.0
DEFAULT_MAX_MANIFEST_BYTES = 1_048_576


class _NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(
        self,
        req: Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> Request | None:
        """Reject redirects so a URL cannot silently redirect the importer elsewhere."""
        return None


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


def _parse_manifest_payload(payload: bytes, source: str) -> dict[str, Any]:
    try:
        text = payload.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ValueError(f"{source}: manifest должен быть в UTF-8") from exc

    try:
        manifest = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValueError(f"{source}: некорректный JSON: {exc}") from exc

    if not isinstance(manifest, dict):
        raise TypeError(f"{source}: манифест должен быть JSON-объектом")

    errors = sorted(
        _manifest_validator().iter_errors(manifest),
        key=lambda err: [str(part) for part in err.absolute_path],
    )
    if errors:
        details = "; ".join(_format_validation_detail(error) for error in errors)
        raise ValueError(f"{source}: {details}")

    return manifest


def parse_manifest(path: Path) -> dict[str, Any]:
    return _parse_manifest_payload(path.read_bytes(), str(path))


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


def _store_manifest(db: Session, manifest: dict[str, Any]) -> int:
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
        db.add(
            PluginVersion(
                plugin_id=plugin.id,
                version=manifest["version"],
                entrypoint=manifest["entrypoint"],
                python=manifest.get("python", ""),
                ui_schema=manifest.get("ui_schema"),
                manifest_raw=manifest,
            )
        )
        return 1

    version.entrypoint = manifest["entrypoint"]
    version.python = manifest.get("python", "")
    version.ui_schema = manifest.get("ui_schema")
    version.manifest_raw = manifest
    return 0


def import_plugins(db: Session, plugins_dir: Path) -> int:
    imported_versions = 0
    try:
        for manifest_path in _manifest_paths(plugins_dir):
            imported_versions += _store_manifest(db, parse_manifest(manifest_path))
        db.commit()
    except Exception:
        db.rollback()
        raise

    return imported_versions


def _validate_manifest_url(url: str) -> None:
    parsed = urlsplit(url)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.hostname:
        raise ValueError("URL манифеста должен использовать http:// или https://")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("Не указывайте логин или пароль в URL манифеста")


def _open_manifest_url(url: str, timeout: float) -> Any:
    opener = build_opener(_NoRedirectHandler)
    request = Request(url, headers={"Accept": "application/json"})
    return opener.open(request, timeout=timeout)


def _download_manifest(
    url: str,
    timeout: float = DEFAULT_REQUEST_TIMEOUT_SECONDS,
    max_bytes: int = DEFAULT_MAX_MANIFEST_BYTES,
) -> bytes:
    _validate_manifest_url(url)
    if timeout <= 0:
        raise ValueError("Timeout должен быть больше нуля")
    if max_bytes <= 0:
        raise ValueError("Лимит размера manifest должен быть больше нуля")

    try:
        with _open_manifest_url(url, timeout) as response:
            _validate_manifest_url(response.geturl())
            content_length = response.headers.get("Content-Length")
            if content_length is not None:
                try:
                    declared_size = int(content_length)
                except ValueError as exc:
                    raise ValueError("Сервер вернул некорректный Content-Length") from exc
                if declared_size < 0:
                    raise ValueError("Сервер вернул некорректный Content-Length")
                if declared_size > max_bytes:
                    raise ValueError(f"Manifest превышает лимит {max_bytes} байт")

            payload = response.read(max_bytes + 1)
    except (URLError, TimeoutError, OSError) as exc:
        raise ValueError(f"Не удалось скачать manifest: {exc}") from exc

    if len(payload) > max_bytes:
        raise ValueError(f"Manifest превышает лимит {max_bytes} байт")
    return payload


def import_manifest_url(
    db: Session,
    url: str,
    timeout: float = DEFAULT_REQUEST_TIMEOUT_SECONDS,
    max_bytes: int = DEFAULT_MAX_MANIFEST_BYTES,
) -> int:
    manifest = _parse_manifest_payload(_download_manifest(url, timeout, max_bytes), url)
    try:
        imported_versions = _store_manifest(db, manifest)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return imported_versions


def main() -> None:
    parser = argparse.ArgumentParser(description="Импорт манифестов плагинов Omni")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--plugins-dir", type=Path)
    source.add_argument("--manifest-url")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    with SessionLocal() as db:
        if args.manifest_url is not None:
            count = import_manifest_url(db, args.manifest_url)
        else:
            count = import_plugins(db, args.plugins_dir)
    logger.info("Импортировано новых версий плагинов: %s", count)


if __name__ == "__main__":
    main()
