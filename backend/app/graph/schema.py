"""Centralized Neo4j graph schema, relationship catalogue, and validation rules."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

NodeLabel = Literal[
    "Document",
    "Person",
    "Organization",
    "DocumentType",
    "Concept",
    "Entity",
    "Source",
    "Collection",
    "Evidence",
]

NODE_LABELS: tuple[NodeLabel, ...] = (
    "Document",
    "Person",
    "Organization",
    "DocumentType",
    "Concept",
    "Entity",
    "Source",
    "Collection",
    "Evidence",
)

NODE_LABEL_SET: frozenset[str] = frozenset(NODE_LABELS)

RelationshipType = Literal[
    "AUTHORED",
    "REVIEWED",
    "APPROVED",
    "MEMBER_OF",
    "EXPERT_IN",
    "HAS_TYPE",
    "MENTIONS",
    "DEFINES",
    "REFERENCES",
    "DERIVED_FROM",
    "VERSION_OF",
    "REPLACES",
    "DUPLICATE_OF",
    "RELATED_TO",
    "IMPORTED_FROM",
    "IN_COLLECTION",
    "HAS_EVIDENCE",
    "PART_OF",
    "DEPENDS_ON",
    "SAME_AS",
    "SUPPORTS",
    "IDENTIFIES",
]

RELATIONSHIP_TYPES: tuple[RelationshipType, ...] = (
    "AUTHORED",
    "REVIEWED",
    "APPROVED",
    "MEMBER_OF",
    "EXPERT_IN",
    "HAS_TYPE",
    "MENTIONS",
    "DEFINES",
    "REFERENCES",
    "DERIVED_FROM",
    "VERSION_OF",
    "REPLACES",
    "DUPLICATE_OF",
    "RELATED_TO",
    "IMPORTED_FROM",
    "IN_COLLECTION",
    "HAS_EVIDENCE",
    "PART_OF",
    "DEPENDS_ON",
    "SAME_AS",
    "SUPPORTS",
    "IDENTIFIES",
)

RELATIONSHIP_TYPE_SET: frozenset[str] = frozenset(RELATIONSHIP_TYPES)

OriginType = Literal["MANUAL", "METADATA", "RULE", "AI"]
ORIGINS: tuple[OriginType, ...] = ("MANUAL", "METADATA", "RULE", "AI")

EdgeStatusType = Literal["PROPOSED", "VALIDATED", "REJECTED"]
EDGE_STATUSES: tuple[EdgeStatusType, ...] = ("PROPOSED", "VALIDATED", "REJECTED")


@dataclass(frozen=True)
class RelationshipRule:
    categories: tuple[str, ...]
    allowed_sources: frozenset[str]
    allowed_targets: frozenset[str]


RELATIONSHIP_RULES: dict[str, RelationshipRule] = {
    "AUTHORED": RelationshipRule(("Person",), frozenset({"Person"}), frozenset({"Document"})),
    "REVIEWED": RelationshipRule(("Person",), frozenset({"Person"}), frozenset({"Document"})),
    "APPROVED": RelationshipRule(("Person",), frozenset({"Person"}), frozenset({"Document"})),
    "MEMBER_OF": RelationshipRule(("Person",), frozenset({"Person"}), frozenset({"Organization"})),
    "EXPERT_IN": RelationshipRule(
        ("Person",), frozenset({"Person"}), frozenset({"Concept", "Entity"})
    ),
    "HAS_TYPE": RelationshipRule(("Document",), frozenset({"Document"}), frozenset({"DocumentType"})),
    "MENTIONS": RelationshipRule(
        ("Document",),
        frozenset({"Document", "Evidence"}),
        frozenset({"Person", "Organization", "Concept", "Entity", "Document"}),
    ),
    "DEFINES": RelationshipRule(
        ("Document",), frozenset({"Document", "Evidence"}), frozenset({"Concept", "Entity"})
    ),
    "REFERENCES": RelationshipRule(
        ("Document",), frozenset({"Document", "Evidence"}), frozenset({"Document", "Source"})
    ),
    "DERIVED_FROM": RelationshipRule(
        ("Document",),
        frozenset({"Document", "Evidence", "Concept", "Entity"}),
        frozenset({"Document", "Source", "Evidence"}),
    ),
    "VERSION_OF": RelationshipRule(("Document",), frozenset({"Document"}), frozenset({"Document"})),
    "REPLACES": RelationshipRule(("Document",), frozenset({"Document"}), frozenset({"Document"})),
    "DUPLICATE_OF": RelationshipRule(
        ("Document",), frozenset({"Document"}), frozenset({"Document"})
    ),
    "RELATED_TO": RelationshipRule(("Document", "Knowledge"), NODE_LABEL_SET, NODE_LABEL_SET),
    "IMPORTED_FROM": RelationshipRule(
        ("Document",), frozenset({"Document"}), frozenset({"Source"})
    ),
    "IN_COLLECTION": RelationshipRule(
        ("Document",), frozenset({"Document"}), frozenset({"Collection"})
    ),
    "HAS_EVIDENCE": RelationshipRule(
        ("Document",), frozenset({"Document"}), frozenset({"Evidence"})
    ),
    "PART_OF": RelationshipRule(
        ("Knowledge",),
        frozenset({"Concept", "Entity", "Organization", "Evidence", "Collection", "Document"}),
        frozenset({"Concept", "Entity", "Organization", "Document", "Collection"}),
    ),
    "DEPENDS_ON": RelationshipRule(
        ("Knowledge",),
        frozenset({"Document", "Concept", "Entity", "Organization"}),
        frozenset({"Document", "Concept", "Entity", "Organization", "Source"}),
    ),
    "SAME_AS": RelationshipRule(
        ("Knowledge",),
        frozenset({"Person", "Organization", "Concept", "Entity", "DocumentType", "Source"}),
        frozenset({"Person", "Organization", "Concept", "Entity", "DocumentType", "Source"}),
    ),
    "SUPPORTS": RelationshipRule(
        ("Knowledge",),
        frozenset({"Evidence", "Document", "Concept", "Entity"}),
        frozenset({"Concept", "Entity", "Document"}),
    ),
    "IDENTIFIES": RelationshipRule(
        ("Knowledge",),
        frozenset({"Evidence", "Document", "Source"}),
        frozenset({"Person", "Organization", "Concept", "Entity"}),
    ),
}


def assert_valid_label(label: str) -> str:
    if label not in NODE_LABEL_SET:
        raise ValueError(f"Unsupported graph node label: {label!r}")
    return label


def assert_valid_relationship_type(rel_type: str) -> str:
    if rel_type not in RELATIONSHIP_TYPE_SET:
        raise ValueError(f"Unsupported graph relationship type: {rel_type!r}")
    return rel_type


def is_relationship_allowed(rel_type: str, source_label: str, target_label: str) -> bool:
    rule = RELATIONSHIP_RULES.get(rel_type)
    if not rule:
        return False
    return source_label in rule.allowed_sources and target_label in rule.allowed_targets
