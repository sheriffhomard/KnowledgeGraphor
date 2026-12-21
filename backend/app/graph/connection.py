"""Managed Neo4j driver connection lifecycle and readiness probes."""

from __future__ import annotations

import logging
from typing import Any

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class Neo4jConnectionManager:
    """Lazy, pooled Neo4j Bolt driver manager with explicit verification and shutdown."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._driver: Any | None = None

    @property
    def is_configured(self) -> bool:
        return bool(
            self._settings.neo4j_uri
            and self._settings.neo4j_user
            and self._settings.neo4j_password
        )

    def get_driver(self) -> Any:
        if not self.is_configured:
            raise RuntimeError("Neo4j credentials (NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD) are not configured")
        if self._driver is None:
            from neo4j import GraphDatabase

            self._driver = GraphDatabase.driver(
                self._settings.neo4j_uri,
                auth=(self._settings.neo4j_user, self._settings.neo4j_password),
                max_connection_pool_size=20,
                connection_timeout=10.0,
            )
            logger.info("Initialized Neo4j driver for %s", self._settings.neo4j_uri)
        return self._driver

    def verify_connectivity(self) -> tuple[bool, str]:
        if not self.is_configured:
            return False, "Neo4j environment variables not configured"
        try:
            driver = self.get_driver()
            driver.verify_connectivity()
            return True, f"Connected to {self._settings.neo4j_uri}"
        except Exception as exc:  # noqa: BLE001
            logger.warning("Neo4j connectivity check failed: %s", exc)
            return False, str(exc)

    def close(self) -> None:
        if self._driver is not None:
            self._driver.close()
            self._driver = None
            logger.info("Closed Neo4j driver")
