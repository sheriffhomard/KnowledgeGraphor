"""Aggregated API v1 router."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.endpoints import entities, graph, health

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(entities.router)
api_router.include_router(graph.router)
