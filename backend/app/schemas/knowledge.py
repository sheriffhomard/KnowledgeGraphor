"""Pydantic schemas aligned with shared/schema.ts centralized graph contract."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

EntityType = Literal[
    "DOCUMENT",
    "PERSON",
    "AUTHOR",
    "ORGANIZATION",
    "DOCUMENT_TYPE",
    "CONCEPT",
]

RelationshipType = Literal[
    "AUTHORED_BY",
    "BELONGS_TO",
    "OF_TYPE",
    "MENTIONS",
    "AFFILIATED_WITH",
    "REFERENCES",
    "WRITTEN_FOR",
    "RELATED_TO",
]


class EntityBase(BaseModel):
    type: EntityType
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    metadata: dict[str, str] = Field(default_factory=dict)


class EntityCreate(EntityBase):
    """Input schema for creating an operational entity."""


class EntityRead(EntityBase):
    """Output schema for a persisted entity."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    is_demo: bool = False
    created_at: datetime
    updated_at: datetime


class EntityListResponse(BaseModel):
    entities: list[EntityRead]
