"""Centralized configuration for the KnowledgeGraphor backend."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = Field(default="KnowledgeGraphor API")
    app_version: str = Field(default="0.2.0")
    environment: Literal["development", "test", "staging", "production"] = Field(
        default="development"
    )
    api_v1_prefix: str = Field(default="/api/v1")
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = Field(default="INFO")

    # Operational database (PostgreSQL in production/Docker Compose)
    database_url: str = Field(
        default="postgresql+psycopg://knowledgegraphor:change_me_local_only@postgres:5432/knowledgegraphor"
    )
    db_pool_size: int = Field(default=5, ge=1, le=50)
    db_max_overflow: int = Field(default=10, ge=0, le=50)
    db_echo: bool = Field(default=False)

    # Local filesystem document storage abstraction
    file_storage_dir: Path = Field(default=Path("/data/files"))
    max_upload_bytes: int = Field(default=10 * 1024 * 1024, ge=1024)

    # CORS configuration (comma-separated origins)
    cors_origins: str = Field(default="http://localhost:3000,http://localhost:5173")

    # Planned future services (disabled by default during Phase 1 Foundation)
    redis_url: str | None = Field(default=None)
    neo4j_uri: str | None = Field(default=None)
    neo4j_user: str | None = Field(default=None)
    neo4j_password: str | None = Field(default=None)

    @field_validator("api_v1_prefix")
    @classmethod
    def validate_prefix(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned.startswith("/"):
            raise ValueError("api_v1_prefix must start with '/'")
        return cleaned.rstrip("/") or "/api/v1"

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        allowed_prefixes = ("postgresql://", "postgresql+psycopg://", "sqlite://")
        if not value.startswith(allowed_prefixes):
            raise ValueError(
                f"database_url must start with one of: {', '.join(allowed_prefixes)}"
            )
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
