"""Transactional PostgreSQL -> Neo4j outbox synchronization and reconciliation."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.graph.cypher_repository import Neo4jGraphRepository
from app.models.documents import (
    DocumentChunkModel,
    DocumentCollectionItemModel,
    DocumentCollectionModel,
    DocumentModel,
    DocumentTypeModel,
)
from app.models.graph_sync import GraphSyncLogModel
from app.models.knowledge import OutboxEventModel

logger = logging.getLogger(__name__)
KG_NAMESPACE = uuid.UUID("6ba7b810-9dad-11d1-80b4-00c04fd430c8")


def deterministic_uuid(key: str) -> str:
    return str(uuid.uuid5(KG_NAMESPACE, key))


class GraphOutboxSynchronizer:
    """Processes PostgreSQL outbox events into Neo4j with idempotency, retries, and error logs."""

    def __init__(self, db: Session, graph_repo: Neo4jGraphRepository) -> None:
        self._db = db
        self._graph = graph_repo

    def sync_document(self, doc: DocumentModel) -> dict[str, int]:
        user_meta = doc.user_metadata or {}
        extracted_meta = doc.extracted_metadata or {}
        title = user_meta.get("title") or doc.original_filename
        self._graph.upsert_node(
            node_id=doc.id,
            label="Document",
            display_name=title,
            managed_by_sync=True,
            external_ref_id=doc.id,
            properties={
                "title": title,
                "originalFilename": doc.original_filename,
                "format": doc.format,
                "sizeBytes": doc.size_bytes,
                "sha256": doc.sha256,
                "processingStatus": doc.processing_status,
                "currentVersionNumber": doc.current_version_number,
                "detectedLanguage": extracted_meta.get("detectedLanguage", "unknown"),
                "tags": user_meta.get("tags", []),
            },
        )
        upserted_nodes = 1
        upserted_edges = 0

        source_id = deterministic_uuid("Source:local-upload")
        self._graph.upsert_node(
            node_id=source_id,
            label="Source",
            display_name="Direct Upload",
            managed_by_sync=True,
            external_ref_id="local-upload",
            properties={"sourceKey": "local-upload", "name": "Direct Upload", "kind": "FILESYSTEM_UPLOAD"},
        )
        self._graph.upsert_relationship(
            rel_id=deterministic_uuid(f"rel:IMPORTED_FROM:{doc.id}:{source_id}"),
            rel_type="IMPORTED_FROM",
            source_label="Document",
            source_id=doc.id,
            target_label="Source",
            target_id=source_id,
            origin="RULE",
            confidence=1.0,
            status="VALIDATED",
            managed_by_sync=True,
        )
        upserted_edges += 1

        if doc.document_type_id:
            dt = self._db.get(DocumentTypeModel, doc.document_type_id)
            if dt:
                self._graph.upsert_node(
                    node_id=dt.id,
                    label="DocumentType",
                    display_name=dt.name,
                    managed_by_sync=True,
                    external_ref_id=dt.id,
                    properties={"name": dt.name, "description": dt.description, "isSystem": dt.is_system},
                )
                self._graph.upsert_relationship(
                    rel_id=deterministic_uuid(f"rel:HAS_TYPE:{doc.id}:{dt.id}"),
                    rel_type="HAS_TYPE",
                    source_label="Document",
                    source_id=doc.id,
                    target_label="DocumentType",
                    target_id=dt.id,
                    origin="METADATA",
                    confidence=1.0,
                    status="VALIDATED",
                    managed_by_sync=True,
                )
                upserted_edges += 1

        memberships = self._db.scalars(
            select(DocumentCollectionItemModel).where(DocumentCollectionItemModel.document_id == doc.id)
        ).all()
        for item in memberships:
            col = self._db.get(DocumentCollectionModel, item.collection_id)
            if col:
                self._graph.upsert_node(
                    node_id=col.id,
                    label="Collection",
                    display_name=col.name,
                    managed_by_sync=True,
                    external_ref_id=col.id,
                    properties={"name": col.name, "description": col.description},
                )
                self._graph.upsert_relationship(
                    rel_id=deterministic_uuid(f"rel:IN_COLLECTION:{doc.id}:{col.id}"),
                    rel_type="IN_COLLECTION",
                    source_label="Document",
                    source_id=doc.id,
                    target_label="Collection",
                    target_id=col.id,
                    origin="METADATA",
                    confidence=1.0,
                    status="VALIDATED",
                    managed_by_sync=True,
                )
                upserted_edges += 1

        authors = set(a.strip() for a in user_meta.get("authors", []) if isinstance(a, str) and a.strip())
        extracted_author = extracted_meta.get("author")
        if isinstance(extracted_author, str) and extracted_author.strip():
            authors.add(extracted_author.strip())
        for author_name in authors:
            norm = author_name.lower()
            person_id = deterministic_uuid(f"Person:{norm}")
            self._graph.upsert_node(
                node_id=person_id,
                label="Person",
                display_name=author_name,
                managed_by_sync=True,
                external_ref_id=norm,
                properties={"name": author_name, "normalizedName": norm},
            )
            self._graph.upsert_relationship(
                rel_id=deterministic_uuid(f"rel:AUTHORED:{person_id}:{doc.id}"),
                rel_type="AUTHORED",
                source_label="Person",
                source_id=person_id,
                target_label="Document",
                target_id=doc.id,
                origin="MANUAL" if author_name in user_meta.get("authors", []) else "METADATA",
                confidence=1.0,
                status="VALIDATED",
                managed_by_sync=True,
            )
            upserted_nodes += 1
            upserted_edges += 1

        if doc.current_version_id:
            chunks = self._db.scalars(
                select(DocumentChunkModel)
                .where(
                    DocumentChunkModel.document_id == doc.id,
                    DocumentChunkModel.version_id == doc.current_version_id,
                )
                .order_by(DocumentChunkModel.chunk_index)
                .limit(15)
            ).all()
            for chunk in chunks:
                self._graph.upsert_node(
                    node_id=chunk.id,
                    label="Evidence",
                    display_name=f"{title} · {chunk.reference_label}",
                    managed_by_sync=True,
                    external_ref_id=chunk.id,
                    properties={
                        "documentId": doc.id,
                        "versionId": chunk.version_id,
                        "referenceLabel": chunk.reference_label,
                        "excerpt": chunk.text[:320],
                    },
                )
                self._graph.upsert_relationship(
                    rel_id=deterministic_uuid(f"rel:HAS_EVIDENCE:{doc.id}:{chunk.id}"),
                    rel_type="HAS_EVIDENCE",
                    source_label="Document",
                    source_id=doc.id,
                    target_label="Evidence",
                    target_id=chunk.id,
                    origin="RULE",
                    confidence=1.0,
                    status="VALIDATED",
                    evidence_ids=[chunk.id],
                    managed_by_sync=True,
                )
                upserted_nodes += 1
                upserted_edges += 1

        return {"upserted_nodes": upserted_nodes, "upserted_edges": upserted_edges}

    def process_pending(self, limit: int = 50) -> dict[str, int]:
        now = datetime.now(timezone.utc)
        events = self._db.scalars(
            select(OutboxEventModel)
            .where(OutboxEventModel.status == "PENDING")
            .order_by(OutboxEventModel.created_at)
            .limit(limit)
        ).all()
        processed = 0
        failed = 0
        for ev in events:
            try:
                self._apply_event(ev)
                ev.attempts += 1
                ev.status = "PROCESSED"
                ev.last_error = None
                ev.processed_at = now
                self._db.add(
                    GraphSyncLogModel(
                        outbox_event_id=ev.id,
                        operation=ev.event_type,
                        level="INFO",
                        message=f"Synced {ev.event_type} ({ev.aggregate_id})",
                        details_json={"idempotencyKey": ev.idempotency_key},
                        attempts=ev.attempts,
                    )
                )
                processed += 1
            except Exception as exc:  # noqa: BLE001
                ev.attempts += 1
                ev.status = "FAILED"
                ev.last_error = str(exc)
                backoff_sec = min(300, 2 ** max(0, ev.attempts - 1))
                logger.warning("Outbox sync failed for %s: %s (retry in %ss)", ev.id, exc, backoff_sec)
                self._db.add(
                    GraphSyncLogModel(
                        outbox_event_id=ev.id,
                        operation=ev.event_type,
                        level="ERROR",
                        message=f"Failed to sync {ev.event_type}: {exc}",
                        details_json={
                            "aggregateId": ev.aggregate_id,
                            "nextRetryAt": (now + timedelta(seconds=backoff_sec)).isoformat(),
                        },
                        attempts=ev.attempts,
                    )
                )
                failed += 1
        self._db.commit()
        return {"processed": processed, "failed": failed}

    def _apply_event(self, ev: OutboxEventModel) -> None:
        if ev.event_type.startswith("DOCUMENT_") and ev.event_type != "DOCUMENT_DELETED":
            doc = self._db.get(DocumentModel, ev.aggregate_id)
            if doc:
                self.sync_document(doc)
        elif ev.event_type == "DOCUMENT_DELETED":
            self._graph.delete_node(ev.aggregate_id, force=True)

    def reconcile(self) -> dict[str, Any]:
        docs = self._db.scalars(select(DocumentModel)).all()
        total_nodes = 0
        total_edges = 0
        for doc in docs:
            res = self.sync_document(doc)
            total_nodes += res["upserted_nodes"]
            total_edges += res["upserted_edges"]
        self._db.add(
            GraphSyncLogModel(
                operation="RECONCILE",
                level="INFO",
                message=f"Reconciled {len(docs)} document(s) into Neo4j",
                details_json={"documents": len(docs), "nodes": total_nodes, "edges": total_edges},
            )
        )
        self._db.commit()
        return {"checkedDocuments": len(docs), "upsertedNodes": total_nodes, "upsertedEdges": total_edges}
