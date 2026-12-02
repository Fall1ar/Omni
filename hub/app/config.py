"""Конфигурация сервиса."""

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

HUB_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    database_url: str = "sqlite:///./omni_hub.db"

    model_config = SettingsConfigDict(
        env_file=(HUB_DIR / ".env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()

