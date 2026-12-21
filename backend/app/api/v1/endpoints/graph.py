"""FastAPI knowledge graph endpoints (strictly Cypher-free API contract)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.graph.connection import Neo4jConnectionManager
from app.graph.cypher_repository import Neo4jGraphRepository
from app.graph.schema import EDGE_STATUSES, NODE_LABELS, ORIGINS, RELATIONSHIP_RULES, RELATIONSHIP_TYPES

router = APIRouter(prefix="/kg", tags=["knowledge-graph"])


class NodeUpsertPayload(BaseModel):
    id: str = Field(..., min_length=36, max_length=36)
    label: str
    displayName: str = Field(..., min_length=1, max_length=240)
    properties: dict = Field(default_factory=dict)


class RelationshipUpsertPayload(BaseModel):
    id: str = Field(..., min_length=36, max_length=36)
    type: str
    sourceLabel: str
    sourceId: str = Field(..., min_length=36, max_length=36)
    targetLabel: str
    targetId: str = Field(..., min_length=36, max_length=36)
    origin: str = "MANUAL"
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    status: str = "VALIDATED"
    evidenceIds: list[str] = Field(default_factory=list)
    notes: str = Field(default="", max_length=2000)


@router.get("/schema")
def get_graph_schema() -> dict:
    return {
        "nodeLabels": list(NODE_LABELS),
        "relationshipTypes": list(RELATIONSHIP_TYPES),
        "origins": list(ORIGINS),
        "statuses": list(EDGE_STATUSES),
        "rules": {
            k: {
                "categories": list(v.categories),
                "allowedSources": sorted(v.allowed_sources),
                "allowedTargets": sorted(v.allowed_targets),
            }
            for k, v in RELATIONSHIP_RULES.items()
        },
    }


@router.get("/status")
def get_neo4j_status() -> dict:
    conn = Neo4jConnectionManager()
    ok, detail = conn.verify_connectivity()
    conn.close()
    return {"configured": conn.is_configured, "connected": ok, "detail": detail}


@router.post("/nodes")
def upsert_node(payload: NodeUpsertPayload) -> dict:
    conn = Neo4jConnectionManager()
    try:
        repo = Neo4jGraphRepository(conn)
        return repo.upsert_node(
            node_id=payload.id,
            label=payload.label,
            display_name=payload.displayName,
            properties=payload.properties,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/relationships")
def upsert_relationship(payload: RelationshipUpsertPayload) -> dict:
    conn = Neo4jConnectionManager()
    try:
        repo = Neo4jGraphRepository(conn)
        return repo.upsert_relationship(
            rel_id=payload.id,
            rel_type=payload.type,
            source_label=payload.sourceLabel,
            source_id=payload.sourceId,
            target_label=payload.targetLabel,
            target_id=payload.targetId,
            origin=payload.origin,
            confidence=payload.confidence,
            status=payload.status,
            evidence_ids=payload.evidenceIds,
            notes=payload.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    finally:
        conn.close()


@router.get("/nodes/{node_id}/neighborhood")
def get_neighborhood(
    node_id: str,
    depth: int = Query(default=1, ge=1, le=4),
    direction: str = Query(default="both", pattern="^(in|out|both)$"),
    min_confidence: float = Query(default=0.0, ge=0.0, le=1.0),
) -> dict:
    conn = Neo4jConnectionManager()
    try:
        repo = Neo4jGraphRepository(conn)
        return repo.query_neighborhood(
            center_node_id=node_id,
            depth=depth,
            direction=direction,
            min_confidence=min_confidence,
        )
    finally:
        conn.close()


@router.get("/paths")
def get_paths(
    source_id: str = Query(...),
    target_id: str = Query(...),
    max_depth: int = Query(default=4, ge=1, le=6),
) -> dict:
    conn = Neo4jConnectionManager()
    try:
        repo = Neo4jGraphRepository(conn)
        paths = repo.query_shortest_paths(
            source_id=source_id, target_id=target_id, max_depth=max_depth
        )
        return {"sourceId": source_id, "targetId": target_id, "found": bool(paths), "paths": paths}
    finally:
        conn.close()
