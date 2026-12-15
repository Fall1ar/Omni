"""Тесты посадочной страницы, которую отдаёт сам Hub."""

from fastapi.testclient import TestClient


def test_landing_page_is_served(client_with_db: TestClient) -> None:
    response = client_with_db.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "Omni" in response.text


def test_api_still_answers_next_to_landing(client_with_db: TestClient) -> None:
    assert client_with_db.get("/health").json() == {"status": "ok"}
