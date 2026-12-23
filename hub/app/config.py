"""Конфигурация сервиса."""

import ipaddress
import re
from pathlib import Path
from urllib.parse import urlsplit

from pydantic_settings import BaseSettings, SettingsConfigDict

HUB_DIR = Path(__file__).resolve().parent.parent


def _validate_host_authority(authority: str, setting_name: str) -> None:
    if not authority or "*" in authority or any(char.isspace() for char in authority):
        raise ValueError(f"{setting_name} entries must be exact hosts without wildcards")

    if authority.startswith("["):
        closing_bracket = authority.find("]")
        if closing_bracket < 0:
            raise ValueError(f"{setting_name} contains an invalid IPv6 host: {authority!r}")
        hostname = authority[1:closing_bracket]
        suffix = authority[closing_bracket + 1 :]
        try:
            ipaddress.IPv6Address(hostname)
        except ipaddress.AddressValueError as exc:
            raise ValueError(f"{setting_name} contains an invalid IPv6 host: {authority!r}") from exc
        if suffix and not re.fullmatch(r":\d+", suffix):
            raise ValueError(f"{setting_name} contains an invalid port: {authority!r}")
        port = suffix[1:] if suffix else None
    else:
        if authority.count(":") > 1:
            raise ValueError(f"{setting_name} IPv6 hosts must be enclosed in brackets")
        hostname, separator, port_value = authority.partition(":")
        port = port_value if separator else None
        if not hostname:
            raise ValueError(f"{setting_name} contains an invalid host: {authority!r}")
        try:
            ipaddress.IPv4Address(hostname)
        except ipaddress.AddressValueError:
            dns_name = hostname.removesuffix(".")
            labels = dns_name.split(".")
            valid_hostname = (
                len(hostname) <= 253
                and bool(dns_name)
                and all(
                    re.fullmatch(r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?", label)
                    for label in labels
                )
                and not all(label.isdigit() for label in labels)
            )
            if not valid_hostname:
                raise ValueError(f"{setting_name} contains an invalid host: {authority!r}")

    if port is not None and (
        not port.isascii()
        or not port.isdigit()
        or len(port) > 5
        or not 1 <= int(port) <= 65535
    ):
        raise ValueError(f"{setting_name} contains an invalid port: {authority!r}")


def parse_host_allowlist(value: str) -> list[str]:
    hosts = [entry.strip() for entry in value.split(",") if entry.strip()]
    for host in hosts:
        _validate_host_authority(host, "MCP_ALLOWED_HOSTS")
    return hosts


def parse_origin_allowlist(value: str, setting_name: str) -> list[str]:
    origins = [entry.strip() for entry in value.split(",") if entry.strip()]
    for origin in origins:
        if (
            any(char.isspace() for char in origin)
            or "*" in origin
            or origin == "null"
            or "?" in origin
            or "#" in origin
        ):
            raise ValueError(f"{setting_name} entries must be exact origins without wildcards")
        parsed = urlsplit(origin)
        if (
            parsed.scheme.lower() not in {"http", "https"}
            or not parsed.netloc
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError(f"{setting_name} contains an invalid origin: {origin!r}")
        _validate_host_authority(parsed.netloc, setting_name)
    return origins


class Settings(BaseSettings):
    database_url: str = "sqlite:///./omni_hub.db"
    port: int = 8000
    mcp_allowed_hosts: str = ""
    mcp_allowed_origins: str = ""
    hub_cors_origins: str = ""

    model_config = SettingsConfigDict(
        env_file=(HUB_DIR / ".env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()

