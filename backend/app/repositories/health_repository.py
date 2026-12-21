"""Data access repository for system readiness checks."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.db.session import check_database_connection


class HealthRepository:
    """Checks operational subsystem connectivity."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def check_database(self) -> tuple[bool, str]:
        return check_database_connection(self._db)
