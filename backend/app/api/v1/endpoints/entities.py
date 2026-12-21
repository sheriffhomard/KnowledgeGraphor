"""Read-only entities foundation endpoint (mutation endpoints deferred to next phase)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.repositories.entity_repository import EntityRepository
from app.schemas.knowledge import EntityListResponse, EntityRead

router = APIRouter(prefix="/entities", tags=["entities"])


@router.get("", response_model=EntityListResponse)
def list_entities(
    include_demo: bool = Query(default=True, alias="includeDemo"),
    db: Session = Depends(get_db),
) -> EntityListResponse:
    """List persisted operational entities."""
    repo = EntityRepository(db)
    records = repo.list_entities(include_demo=include_demo)
    items = [
        EntityRead(
            id=record.id,
            type=record.type,
            title=record.title,
            description=record.description,
            metadata=record.metadata_json or {},
            is_demo=record.is_demo,
            created_at=record.created_at,
            updated_at=record.updated_at,
        )
        for record in records
    ]
    return EntityListResponse(entities=items)
