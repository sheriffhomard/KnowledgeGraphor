"""Versioned health and readiness API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.repositories.health_repository import HealthRepository
from app.schemas.health import HealthResponse, ReadinessResponse
from app.services.health_service import HealthService

router = APIRouter(tags=["health"])


def _service(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> HealthService:
    return HealthService(settings=settings, repository=HealthRepository(db))


@router.get("/health", response_model=HealthResponse)
def health_check(service: HealthService = Depends(_service)) -> HealthResponse:
    """Liveness check confirming the FastAPI process is serving requests."""
    return service.get_health()


@router.get("/ready", response_model=ReadinessResponse)
def readiness_check(
    response: Response,
    service: HealthService = Depends(_service),
) -> ReadinessResponse:
    """Readiness check verifying PostgreSQL and local storage availability."""
    readiness = service.get_readiness()
    if readiness.status != "ready":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return readiness
