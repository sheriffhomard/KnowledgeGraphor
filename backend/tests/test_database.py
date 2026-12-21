"""Database connectivity and ORM schema smoke tests."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.db.session import check_database_connection
from app.models.knowledge import EntityModel


def test_database_connection_check(db_session: Session) -> None:
    ok, detail = check_database_connection(db_session)
    assert ok is True
    assert "reachable" in detail.lower()


def test_entity_model_roundtrip(db_session: Session) -> None:
    entity = EntityModel(
        type="DOCUMENT",
        title="Smoke Test Document",
        description="Verifies SQLAlchemy persistence.",
        metadata_json={"source": "test"},
        is_demo=False,
    )
    db_session.add(entity)
    db_session.commit()

    loaded = db_session.get(EntityModel, entity.id)
    assert loaded is not None
    assert loaded.title == "Smoke Test Document"
    assert loaded.metadata_json == {"source": "test"}
