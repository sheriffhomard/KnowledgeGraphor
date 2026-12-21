"""Configuration validation tests."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_default_settings_valid() -> None:
    settings = Settings()
    assert settings.api_v1_prefix == "/api/v1"
    assert settings.environment == "development"
    assert "http://localhost:3000" in settings.cors_origin_list


def test_prefix_must_start_with_slash() -> None:
    with pytest.raises(ValidationError):
        Settings(api_v1_prefix="api/v1")


def test_database_url_validation() -> None:
    with pytest.raises(ValidationError):
        Settings(database_url="mysql://user:pass@localhost/db")

    pg = Settings(database_url="postgresql+psycopg://user:pass@localhost:5432/kg")
    assert pg.database_url.startswith("postgresql+psycopg://")
