"""Pydantic schemas for health and readiness endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str
    timestamp: datetime


class ReadinessCheckItem(BaseModel):
    status: Literal["ok", "degraded", "unavailable"]
    detail: str


class ReadinessResponse(BaseModel):
    status: Literal["ready", "not_ready"]
    service: str
    runtime: str
    checks: dict[str, ReadinessCheckItem]
    timestamp: datetime
