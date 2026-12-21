"""Business logic service for system health and readiness checks."""

from __future__ import annotations

from datetime import datetime, timezone

from app.core.config import Settings
from app.repositories.health_repository import HealthRepository
from app.schemas.health import HealthResponse, ReadinessCheckItem, ReadinessResponse


class HealthService:
    """Builds typed health and readiness payloads."""

    def __init__(self, settings: Settings, repository: HealthRepository) -> None:
        self._settings = settings
        self._repository = repository

    def get_health(self) -> HealthResponse:
        return HealthResponse(
            status="ok",
            service="knowledgegraphor-api",
            version=self._settings.app_version,
            timestamp=datetime.now(timezone.utc),
        )

    def get_readiness(self) -> ReadinessResponse:
        db_ok, db_detail = self._repository.check_database()
        storage_ok = self._settings.file_storage_dir.exists() or self._try_check_parent()
        storage_detail = (
            f"Directory ready: {self._settings.file_storage_dir}"
            if storage_ok
            else f"Directory unavailable: {self._settings.file_storage_dir}"
        )

        checks = {
            "database": ReadinessCheckItem(status="ok" if db_ok else "unavailable", detail=db_detail),
            "fileStorage": ReadinessCheckItem(
                status="ok" if storage_ok else "unavailable", detail=storage_detail
            ),
        }

        is_ready = db_ok and storage_ok
        return ReadinessResponse(
            status="ready" if is_ready else "not_ready",
            service="knowledgegraphor-api",
            runtime="fastapi-postgresql",
            checks=checks,
            timestamp=datetime.now(timezone.utc),
        )

    def _try_check_parent(self) -> bool:
        try:
            self._settings.file_storage_dir.mkdir(parents=True, exist_ok=True)
            return True
        except OSError:
            return False
