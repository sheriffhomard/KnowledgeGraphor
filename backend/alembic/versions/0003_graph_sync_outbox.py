"""Graph synchronization log table and outbox retry metadata.

Revision ID: 0003_graph_sync_outbox
Revises: 0002_document_management
Create Date: 2026-12-21
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0003_graph_sync_outbox"
down_revision = "0002_document_management"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "outbox_events",
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="5"),
    )
    op.add_column(
        "outbox_events",
        sa.Column("next_retry_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "graph_sync_logs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("outbox_event_id", sa.String(length=36), nullable=True),
        sa.Column("operation", sa.String(length=64), nullable=False),
        sa.Column("level", sa.String(length=16), nullable=False, server_default="INFO"),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_graph_sync_logs_level_ts", "graph_sync_logs", ["level", "timestamp"])
    op.create_index("ix_graph_sync_logs_event", "graph_sync_logs", ["outbox_event_id"])


def downgrade() -> None:
    op.drop_index("ix_graph_sync_logs_event", table_name="graph_sync_logs")
    op.drop_index("ix_graph_sync_logs_level_ts", table_name="graph_sync_logs")
    op.drop_table("graph_sync_logs")
    op.drop_column("outbox_events", "next_retry_at")
    op.drop_column("outbox_events", "max_attempts")
