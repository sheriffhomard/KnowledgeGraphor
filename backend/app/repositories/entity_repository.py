"""Repository layer for operational entity persistence."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.knowledge import EntityModel


class EntityRepository:
    """Encapsulates SQLAlchemy queries for entities."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_entities(self, include_demo: bool = True) -> list[EntityModel]:
        stmt = select(EntityModel).order_by(EntityModel.updated_at.desc())
        if not include_demo:
            stmt = stmt.where(EntityModel.is_demo.is_(False))
        return list(self._db.scalars(stmt).all())

    def get_by_id(self, entity_id: str) -> EntityModel | None:
        return self._db.get(EntityModel, entity_id)
