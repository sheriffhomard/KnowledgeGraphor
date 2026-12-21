"""Database engine, session factory, and connectivity check."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


def _build_engine() -> Engine:
    settings = get_settings()
    kwargs: dict[str, Any] = {"echo": settings.db_echo, "pool_pre_ping": True}
    if not settings.database_url.startswith("sqlite"):
        kwargs["pool_size"] = settings.db_pool_size
        kwargs["max_overflow"] = settings.db_max_overflow
    return create_engine(settings.database_url, **kwargs)


engine: Engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_connection(db: Session) -> tuple[bool, str]:
    """Verify database connectivity using a lightweight SELECT 1 query."""
    try:
        db.execute(text("SELECT 1"))
        return True, "PostgreSQL reachable" if not str(db.bind.url).startswith("sqlite") else "SQLite reachable"
    except Exception as exc:  # pragma: no cover - surfaced in readiness check
        return False, f"Database unreachable: {exc.__class__.__name__}"
