"""Подключение к базе данных и сессии SQLAlchemy."""

from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings

connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(
    settings.database_url,
    connect_args=connect_args,
    # Neon (пулер) рвёт простаивающие соединения, а бесплатный инстанс засыпает.
    # pool_pre_ping проверяет соединение перед использованием и пересоздаёт битое,
    # pool_recycle не даёт простахнуть соединениям за время простоя.
    pool_pre_ping=True,
    pool_recycle=300,
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

