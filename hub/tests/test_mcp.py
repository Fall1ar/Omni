"""Тесты MCP-эндпоинта Omni Hub."""

import json
from collections.abc import Generator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app import mcp_server
from app.config import settings
from app.db import get_db
from app.main import create_app
from app.models import Plugin, PluginVersion

HDR = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
INIT = {
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
        "protocolVersion": "2025-06-18",
        "capabilities": {},
        "clientInfo": {"name": "omni-tests", "version": "1"},
    },
}


def _payload(response: Any) -> dict[str, Any]:
    """Достаёт JSON из SSE-ответа MCP."""
    for line in response.text.splitlines():
        if line.startswith("data: "):
            return dict(json.loads(line[6:]))
    raise AssertionError("В ответе нет поля data: " + response.text[:200])


def _init(client: TestClient) -> str:
    response = client.post("/mcp", json=INIT, headers=HDR)
    assert response.status_code == 200, response.text
    session_id = response.headers.get("mcp-session-id")
    assert session_id
    return session_id


def _call(client: TestClient, session_id: str, tool: str, arguments: dict[str, Any]) -> Any:
    headers = dict(HDR)
    headers["mcp-session-id"] = session_id
    response = client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": tool, "arguments": arguments},
        },
        headers=headers,
    )
    assert response.status_code == 200, response.text
    result = _payload(response)["result"]
    assert result.get("isError") is False, result
    structured = result.get("structuredContent")
    if isinstance(structured, dict):
        return structured.get("result", structured)
    return json.loads(result["content"][0]["text"])


@pytest.fixture
def mcp_client(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    """Клиент с MCP-эндпоинтом, подключённым к тестовой базе."""
    monkeypatch.setattr(settings, "mcp_allowed_hosts", "localhost:8000")
    monkeypatch.setattr(settings, "mcp_allowed_origins", "https://mcp.example")
    monkeypatch.setattr(settings, "hub_cors_origins", "https://rest.example")
    monkeypatch.setattr(settings, "port", 8000)
    factory = sessionmaker(bind=db_session.get_bind(), autoflush=False, autocommit=False)
    monkeypatch.setattr(mcp_server, "SessionLocal", factory)

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    application = create_app()
    application.dependency_overrides[get_db] = override_get_db
    with TestClient(application, base_url="http://localhost:8000") as client:
        yield client
    application.dependency_overrides.clear()


def _add_plugin(db_session: Session, name: str, plugin_type: str = "tool") -> None:
    plugin = Plugin(
        name=name,
        display_name=name.replace("_", " ").title(),
        description=f"Plugin {name} for registry tests",
        plugin_type=plugin_type,
        permissions=[],
        auto_start=False,
        idle_timeout_sec=300,
    )
    plugin.versions.append(
        PluginVersion(version="1.0.0", entrypoint="main.py", python=">=3.11", manifest_raw={})
    )
    db_session.add(plugin)
    db_session.commit()


def test_mcp_initialize(mcp_client: TestClient) -> None:
    response = mcp_client.post("/mcp", json=INIT, headers=HDR)
    assert response.status_code == 200
    result = _payload(response)["result"]
    assert result["serverInfo"]["name"] == "omni-hub"
    assert "search_plugins" in (result.get("instructions") or "")


def test_mcp_host_and_origin_allowlists_are_enforced(mcp_client: TestClient) -> None:
    untrusted_host = mcp_client.post(
        "/mcp",
        json=INIT,
        headers={**HDR, "Host": "attacker.example", "Origin": "https://mcp.example"},
    )
    assert untrusted_host.status_code == 421

    untrusted_origin = mcp_client.post(
        "/mcp",
        json=INIT,
        headers={**HDR, "Host": "localhost:8000", "Origin": "https://attacker.example"},
    )
    assert untrusted_origin.status_code == 403

    trusted_request = mcp_client.post(
        "/mcp",
        json=INIT,
        headers={**HDR, "Host": "localhost:8000", "Origin": "https://mcp.example"},
    )
    assert trusted_request.status_code == 200
    assert "access-control-allow-origin" not in trusted_request.headers


def test_rest_cors_is_exact_and_does_not_apply_to_mcp_or_block_rest(
    mcp_client: TestClient,
) -> None:
    preflight = mcp_client.options(
        "/api/plugins",
        headers={
            "Origin": "https://rest.example",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "https://rest.example"
    assert "access-control-allow-credentials" not in preflight.headers

    denied_preflight = mcp_client.options(
        "/api/plugins",
        headers={
            "Origin": "https://attacker.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert denied_preflight.status_code == 400
    assert "access-control-allow-origin" not in denied_preflight.headers

    rest_response = mcp_client.get(
        "/api/stats",
        headers={"Host": "attacker.example", "Origin": "https://mcp.example"},
    )
    assert rest_response.status_code == 200
    assert "access-control-allow-origin" not in rest_response.headers


def test_mcp_lists_tools(mcp_client: TestClient) -> None:
    session_id = _init(mcp_client)
    headers = dict(HDR)
    headers["mcp-session-id"] = session_id
    response = mcp_client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}, headers=headers
    )
    assert response.status_code == 200
    names = {tool["name"] for tool in _payload(response)["result"]["tools"]}
    assert {"search_plugins", "get_plugin", "hub_stats", "list_collections"} <= names


def test_mcp_search_plugins(mcp_client: TestClient, db_session: Session) -> None:
    _add_plugin(db_session, "media_downloader")
    _add_plugin(db_session, "manga_viewer", "app")
    session_id = _init(mcp_client)
    found = _call(mcp_client, session_id, "search_plugins", {"query": "media"})
    assert [plugin["name"] for plugin in found["plugins"]] == ["media_downloader"]
    assert found["count"] == 1
    assert found["plugins"][0]["versions"][0]["entrypoint"] == "main.py"

    everything = _call(mcp_client, session_id, "search_plugins", {})
    assert {plugin["name"] for plugin in everything["plugins"]} == {"media_downloader", "manga_viewer"}
    assert everything["count"] == 2

    only_tools = _call(mcp_client, session_id, "search_plugins", {"plugin_type": "tool"})
    assert [plugin["name"] for plugin in only_tools["plugins"]] == ["media_downloader"]


def test_mcp_search_plugins_text_has_all_results(mcp_client: TestClient, db_session: Session) -> None:
    """Текстовый ответ MCP должен содержать все результаты, а не только первый.

    Регрессия: список в ответе попадал в content[0].text только первым элементом,
    и клиент, читающий текст, видел один плагин вместо всех.
    """
    _add_plugin(db_session, "alpha_tool")
    _add_plugin(db_session, "beta_tool")
    session_id = _init(mcp_client)
    headers = dict(HDR)
    headers["mcp-session-id"] = session_id
    response = mcp_client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "search_plugins", "arguments": {}},
        },
        headers=headers,
    )
    assert response.status_code == 200
    text = _payload(response)["result"]["content"][0]["text"]
    assert "alpha_tool" in text
    assert "beta_tool" in text


def test_mcp_get_plugin(mcp_client: TestClient, db_session: Session) -> None:
    _add_plugin(db_session, "omni_bomb", "daemon")
    session_id = _init(mcp_client)
    card = _call(mcp_client, session_id, "get_plugin", {"name": "omni_bomb"})
    assert card["found"] is True
    assert card["type"] == "daemon"
    assert card["versions"][0]["version"] == "1.0.0"

    missing = _call(mcp_client, session_id, "get_plugin", {"name": "nope"})
    assert missing["found"] is False


def test_mcp_hub_stats(mcp_client: TestClient, db_session: Session) -> None:
    _add_plugin(db_session, "script_runner")
    session_id = _init(mcp_client)
    stats = _call(mcp_client, session_id, "hub_stats", {})
    assert stats["plugins"] == 1
    assert stats["versions"] == 1
    assert stats["by_type"] == {"tool": 1}


def test_mcp_list_collections(mcp_client: TestClient) -> None:
    session_id = _init(mcp_client)
    assert _call(mcp_client, session_id, "list_collections", {}) == []


def test_rest_routes_still_work(mcp_client: TestClient) -> None:
    """Монтирование MCP не перехватывает REST-маршруты."""
    assert mcp_client.get("/health").status_code == 200
    assert mcp_client.get("/api/stats").status_code == 200
    assert mcp_client.get("/api/plugins").status_code == 200
    assert mcp_client.get("/openapi.json").status_code == 200
