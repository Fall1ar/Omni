"""Отказоустойчивость: недоступная база — это 503, а не 500."""

from collections.abc import Generator

from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import create_app


class _BrokenSession:
    """Сессия, которая рвётся на первом же запросе к базе."""

    def execute(self, *_args: object, **_kwargs: object) -> object:
        raise SQLAlchemyError("connection is closed")


def test_api_returns_503_when_database_is_down() -> None:
    application = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        yield _BrokenSession()  # type: ignore[misc]

    application.dependency_overrides[get_db] = override_get_db
    with TestClient(application) as client:
        response = client.get("/api/stats")
    assert response.status_code == 503
    assert response.json()["detail"] == "Database unavailable"


def test_ready_returns_503_when_database_is_down() -> None:
    application = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        yield _BrokenSession()  # type: ignore[misc]

    application.dependency_overrides[get_db] = override_get_db
    with TestClient(application) as client:
        response = client.get("/ready")
    assert response.status_code == 503
