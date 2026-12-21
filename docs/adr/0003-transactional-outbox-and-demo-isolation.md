# ADR-0003: Transactional Outbox & Demo Fixture Isolation

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

Operational records live in PostgreSQL while graph relationships will live in Neo4j. Dual writes without coordination risk silent divergence. In addition, sample data must never pollute production workspaces.

## Decision

- Record every operational mutation alongside an `outbox_events` row containing a deterministic `idempotency_key`.
- Downstream graph projections consume events idempotently, skipping already-applied keys safely.
- Tag optional demo fixtures with `isDemo: true` / `is_demo=True`, never auto-load them, and expose clean removal controls.

## Consequences

- Cross-database sync remains replayable and auditable.
- Production dashboards always reflect genuine user records (or clean empty states).
