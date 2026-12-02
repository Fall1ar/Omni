"""Конфигурация сервиса."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite:///./omni_hub.db"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()

