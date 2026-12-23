from pathlib import Path

import pytest

from app.config import Settings, parse_host_allowlist, parse_origin_allowlist
from app.mcp_server import transport_security


def test_local_mcp_defaults_cover_loopbacks_and_configured_port() -> None:
    security = transport_security(Settings(port=9123))

    assert security.enable_dns_rebinding_protection is True
    assert security.allowed_hosts == [
        "localhost",
        "localhost:9123",
        "127.0.0.1",
        "127.0.0.1:9123",
        "[::1]",
        "[::1]:9123",
    ]
    assert security.allowed_origins == []
    assert parse_origin_allowlist("", "HUB_CORS_ORIGINS") == []


def test_settings_read_comma_separated_security_values_from_env_and_dotenv(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for key in ("MCP_ALLOWED_HOSTS", "MCP_ALLOWED_ORIGINS", "HUB_CORS_ORIGINS", "PORT"):
        monkeypatch.delenv(key, raising=False)
    env_file = tmp_path / ".env"
    env_file.write_text(
        "MCP_ALLOWED_HOSTS=from-file.example:8000\n"
        "MCP_ALLOWED_ORIGINS=https://mcp.example\n"
        "HUB_CORS_ORIGINS=https://rest.example\n"
        "PORT=8123\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("MCP_ALLOWED_HOSTS", "hub.example:8443, [::1]:8000")

    config = Settings(_env_file=env_file)
    security = transport_security(config)

    assert security.allowed_hosts == ["hub.example:8443", "[::1]:8000"]
    assert security.allowed_origins == ["https://mcp.example"]
    assert parse_origin_allowlist(config.hub_cors_origins, "HUB_CORS_ORIGINS") == [
        "https://rest.example"
    ]
    assert config.port == 8123


@pytest.mark.parametrize(
    "value",
    [
        "*",
        "example.com:*",
        "https://example.com",
        "example.com/path",
        "::1",
        "example.com:65536",
    ],
)
def test_host_allowlist_rejects_wildcards_and_invalid_entries(value: str) -> None:
    with pytest.raises(ValueError, match="MCP_ALLOWED_HOSTS"):
        parse_host_allowlist(value)


@pytest.mark.parametrize(
    "value",
    [
        "*",
        "https://*",
        "moz-extension://*",
        "https://example.com/path",
        "https://example.com?",
        "null",
    ],
)
def test_origin_allowlist_requires_exact_web_origins(value: str) -> None:
    with pytest.raises(ValueError, match="exact origins|invalid origin"):
        parse_origin_allowlist(value, "MCP_ALLOWED_ORIGINS")


def test_exact_host_and_origin_csv_values_are_preserved() -> None:
    assert parse_host_allowlist("hub.example:8443, [::1]:8000") == [
        "hub.example:8443",
        "[::1]:8000",
    ]
    assert parse_origin_allowlist(
        "https://client.example, http://localhost:3000", "MCP_ALLOWED_ORIGINS"
    ) == ["https://client.example", "http://localhost:3000"]
