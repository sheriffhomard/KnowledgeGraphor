"""CLI reconciliation command: python -m app.graph.reconcile"""

from __future__ import annotations

import logging

from app.db.session import SessionLocal
from app.graph.connection import Neo4jConnectionManager
from app.graph.cypher_repository import Neo4jGraphRepository
from app.graph.migrations.runner import run_graph_migrations
from app.graph.outbox_sync import GraphOutboxSynchronizer

logger = logging.getLogger(__name__)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    conn = Neo4jConnectionManager()
    try:
        applied = run_graph_migrations(conn)
        if applied:
            logger.info("Applied Neo4j migrations: %s", applied)
        graph_repo = Neo4jGraphRepository(conn)
        with SessionLocal() as db:
            sync = GraphOutboxSynchronizer(db, graph_repo)
            outbox_res = sync.process_pending()
            reconcile_res = sync.reconcile()
            logger.info("Outbox sync: %s | Reconciliation: %s", outbox_res, reconcile_res)
    finally:
        conn.close()


if __name__ == "__main__":
    main()
