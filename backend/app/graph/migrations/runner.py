"""Versioned, idempotent Neo4j graph schema migration runner."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from pathlib import Path

from app.graph.connection import Neo4jConnectionManager

logger = logging.getLogger(__name__)
MIGRATIONS_DIR = Path(__file__).parent


def _parse_statements(cypher_text: str) -> list[str]:
    lines = [
        line for line in cypher_text.splitlines() if line.strip() and not line.strip().startswith("//")
    ]
    joined = "\n".join(lines)
    return [stmt.strip() for stmt in joined.split(";") if stmt.strip()]


def run_graph_migrations(connection: Neo4jConnectionManager | None = None) -> list[str]:
    """Apply pending *.cypher migrations in version order and record :_SchemaMigration nodes."""
    conn = connection or Neo4jConnectionManager()
    driver = conn.get_driver()
    applied_now: list[str] = []

    migration_files = sorted(MIGRATIONS_DIR.glob("[0-9][0-9][0-9][0-9]_*.cypher"))
    with driver.session() as session:
        existing_records = session.run("MATCH (m:_SchemaMigration) RETURN m.version AS version")
        applied_versions = {int(rec["version"]) for rec in existing_records}

        for path in migration_files:
            version = int(path.name.split("_", 1)[0])
            if version in applied_versions:
                continue

            statements = _parse_statements(path.read_text(encoding="utf-8"))
            logger.info("Applying Neo4j migration %s (%d statements)", path.name, len(statements))
            for stmt in statements:
                session.run(stmt)

            session.run(
                "MERGE (m:_SchemaMigration {version: $version}) "
                "SET m.name = $name, m.appliedAt = $applied_at",
                version=version,
                name=path.stem,
                applied_at=datetime.now(timezone.utc).isoformat(),
            )
            applied_now.append(path.stem)

    if connection is None:
        conn.close()
    return applied_now


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    result = run_graph_migrations()
    logger.info("Applied %d Neo4j migration(s): %s", len(result), result)
