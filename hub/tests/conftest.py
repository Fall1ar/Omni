"""Фикстуры тестовой базы данных и HTTP-клиента."""

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.db import get_db
from app.main import create_app
from app.models import Base


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    testing_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with testing_session() as session:
        yield session
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture
def client_with_db(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> Generator[TestClient, None, None]:
    monkeypatch.setattr(settings, "mcp_allowed_hosts", "localhost:8000")
    monkeypatch.setattr(settings, "mcp_allowed_origins", "https://mcp.example")
    monkeypatch.setattr(settings, "hub_cors_origins", "https://rest.example")
    monkeypatch.setattr(settings, "port", 8000)

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    application = create_app()
    application.dependency_overrides[get_db] = override_get_db
    with TestClient(application, base_url="http://localhost:8000") as client:
        yield client
    application.dependency_overrides.clear()

