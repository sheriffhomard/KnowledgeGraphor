"""Parameterized Neo4j Cypher repository (zero Cypher exposed to API callers)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.graph.connection import Neo4jConnectionManager
from app.graph.schema import (
    assert_valid_label,
    assert_valid_relationship_type,
    is_relationship_allowed,
)


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Neo4jGraphRepository:
    """Executes strictly parameterized Cypher statements against Neo4j."""

    def __init__(self, connection: Neo4jConnectionManager) -> None:
        self._conn = connection

    def upsert_node(
        self,
        *,
        node_id: str,
        label: str,
        display_name: str,
        properties: dict[str, Any] | None = None,
        managed_by_sync: bool = False,
        external_ref_id: str | None = None,
    ) -> dict[str, Any]:
        safe_label = assert_valid_label(label)
        now = _utcnow_iso()
        query = (
            f"MERGE (n:{safe_label} {{id: $id}}) "
            "ON CREATE SET n.createdAt = $now "
            "SET n.displayName = $display_name, "
            "    n.managedBySync = $managed_by_sync, "
            "    n.externalRefId = $external_ref_id, "
            "    n.updatedAt = $now, "
            "    n += $props "
            "RETURN n, labels(n) AS labels"
        )
        driver = self._conn.get_driver()
        with driver.session() as session:
            record = session.run(
                query,
                id=node_id,
                display_name=display_name,
                managed_by_sync=managed_by_sync,
                external_ref_id=external_ref_id,
                now=now,
                props=properties or {},
            ).single()
            return self._serialize_node(record["n"], record["labels"])

    def upsert_relationship(
        self,
        *,
        rel_id: str,
        rel_type: str,
        source_label: str,
        source_id: str,
        target_label: str,
        target_id: str,
        origin: str = "MANUAL",
        confidence: float = 1.0,
        status: str = "VALIDATED",
        evidence_ids: list[str] | None = None,
        notes: str = "",
        managed_by_sync: bool = False,
    ) -> dict[str, Any]:
        safe_type = assert_valid_relationship_type(rel_type)
        safe_src = assert_valid_label(source_label)
        safe_dst = assert_valid_label(target_label)
        if source_id == target_id:
            raise ValueError("Self-referential relationships are not permitted")
        if not is_relationship_allowed(safe_type, safe_src, safe_dst):
            raise ValueError(f"Relationship {safe_type} is not allowed from {safe_src} to {safe_dst}")
        if not (0.0 <= confidence <= 1.0):
            raise ValueError("confidence must be between 0.0 and 1.0")

        now = _utcnow_iso()
        query = (
            f"MATCH (a:{safe_src} {{id: $source_id}}), (b:{safe_dst} {{id: $target_id}}) "
            f"MERGE (a)-[r:{safe_type} {{id: $rel_id}}]->(b) "
            "ON CREATE SET r.createdAt = $now "
            "SET r.origin = $origin, "
            "    r.confidence = $confidence, "
            "    r.status = $status, "
            "    r.evidenceIds = $evidence_ids, "
            "    r.notes = $notes, "
            "    r.managedBySync = $managed_by_sync, "
            "    r.updatedAt = $now "
            "RETURN r, type(r) AS rel_type, a.id AS source_id, b.id AS target_id"
        )
        driver = self._conn.get_driver()
        with driver.session() as session:
            record = session.run(
                query,
                source_id=source_id,
                target_id=target_id,
                rel_id=rel_id,
                origin=origin,
                confidence=confidence,
                status=status,
                evidence_ids=list(dict.fromkeys(evidence_ids or [])),
                notes=notes,
                managed_by_sync=managed_by_sync,
                now=now,
            ).single()
            if record is None:
                raise LookupError(f"Source ({source_id}) or target ({target_id}) node not found")
            return self._serialize_edge(
                record["r"], record["rel_type"], record["source_id"], record["target_id"]
            )

    def delete_node(self, node_id: str, *, force: bool = False) -> bool:
        query = (
            "MATCH (n {id: $node_id}) DETACH DELETE n RETURN count(n) AS removed"
            if force
            else "MATCH (n {id: $node_id}) WHERE NOT (n)--() DELETE n RETURN count(n) AS removed"
        )
        driver = self._conn.get_driver()
        with driver.session() as session:
            record = session.run(query, node_id=node_id).single()
            return bool(record and record["removed"] > 0)

    def delete_relationship(self, rel_id: str) -> bool:
        driver = self._conn.get_driver()
        with driver.session() as session:
            record = session.run(
                "MATCH ()-[r {id: $rel_id}]->() DELETE r RETURN count(r) AS removed",
                rel_id=rel_id,
            ).single()
            return bool(record and record["removed"] > 0)

    def query_neighborhood(
        self,
        *,
        center_node_id: str,
        depth: int = 1,
        direction: str = "both",
        rel_types: list[str] | None = None,
        min_confidence: float = 0.0,
    ) -> dict[str, Any]:
        safe_depth = max(1, min(4, int(depth)))
        rel_clause = (
            ":" + "|".join(assert_valid_relationship_type(rt) for rt in rel_types)
            if rel_types
            else ""
        )
        if direction == "out":
            pattern = f"(c {{id: $center_id}})-[r{rel_clause}*1..{safe_depth}]->(n)"
        elif direction == "in":
            pattern = f"(c {{id: $center_id}})<-[r{rel_clause}*1..{safe_depth}]-(n)"
        else:
            pattern = f"(c {{id: $center_id}})-[r{rel_clause}*1..{safe_depth}]-(n)"

        query = (
            f"MATCH p = {pattern} "
            "WHERE ALL(rel IN relationships(p) WHERE coalesce(rel.confidence, 1.0) >= $min_confidence) "
            "RETURN p LIMIT 250"
        )
        driver = self._conn.get_driver()
        with driver.session() as session:
            records = list(session.run(query, center_id=center_node_id, min_confidence=min_confidence))
            return self._serialize_paths_as_subgraph(center_node_id, safe_depth, direction, records)

    def query_shortest_paths(
        self,
        *,
        source_id: str,
        target_id: str,
        max_depth: int = 4,
        rel_types: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        safe_depth = max(1, min(6, int(max_depth)))
        rel_clause = (
            ":" + "|".join(assert_valid_relationship_type(rt) for rt in rel_types)
            if rel_types
            else ""
        )
        query = (
            "MATCH (a {id: $source_id}), (b {id: $target_id}), "
            f"p = allShortestPaths((a)-[{rel_clause}*..{safe_depth}]-(b)) "
            "RETURN p LIMIT 10"
        )
        driver = self._conn.get_driver()
        with driver.session() as session:
            records = list(session.run(query, source_id=source_id, target_id=target_id))
            paths: list[dict[str, Any]] = []
            for rec in records:
                path_obj = rec["p"]
                nodes = [self._serialize_node(n, list(n.labels)) for n in path_obj.nodes]
                edges = [
                    self._serialize_edge(r, r.type, r.start_node["id"], r.end_node["id"])
                    for r in path_obj.relationships
                ]
                paths.append({"nodes": nodes, "edges": edges, "length": len(edges)})
            return paths

    @staticmethod
    def _serialize_node(node: Any, labels: list[str]) -> dict[str, Any]:
        props = dict(node)
        primary_label = next((lbl for lbl in labels if lbl != "_SchemaMigration"), labels[0] if labels else "Entity")
        return {
            "id": props.pop("id", ""),
            "label": primary_label,
            "displayName": props.pop("displayName", props.get("title", props.get("name", ""))),
            "managedBySync": bool(props.pop("managedBySync", False)),
            "externalRefId": props.pop("externalRefId", None),
            "createdAt": props.pop("createdAt", ""),
            "updatedAt": props.pop("updatedAt", ""),
            "properties": props,
        }

    @staticmethod
    def _serialize_edge(edge: Any, rel_type: str, source_id: str, target_id: str) -> dict[str, Any]:
        props = dict(edge)
        return {
            "id": props.get("id", ""),
            "type": rel_type,
            "sourceId": source_id,
            "targetId": target_id,
            "origin": props.get("origin", "MANUAL"),
            "confidence": float(props.get("confidence", 1.0)),
            "status": props.get("status", "VALIDATED"),
            "evidenceIds": list(props.get("evidenceIds", [])),
            "notes": props.get("notes", ""),
            "managedBySync": bool(props.get("managedBySync", False)),
            "createdAt": props.get("createdAt", ""),
            "updatedAt": props.get("updatedAt", ""),
        }

    def _serialize_paths_as_subgraph(
        self, center_id: str, depth: int, direction: str, records: list[Any]
    ) -> dict[str, Any]:
        nodes: dict[str, dict[str, Any]] = {}
        edges: dict[str, dict[str, Any]] = {}
        for rec in records:
            p = rec["p"]
            for n in p.nodes:
                nid = n.get("id")
                if nid and nid not in nodes:
                    nodes[nid] = self._serialize_node(n, list(n.labels))
            for r in p.relationships:
                rid = r.get("id")
                if rid and rid not in edges:
                    edges[rid] = self._serialize_edge(r, r.type, r.start_node["id"], r.end_node["id"])
        return {
            "centerNodeId": center_id,
            "depth": depth,
            "direction": direction,
            "nodes": list(nodes.values()),
            "edges": list(edges.values()),
        }
