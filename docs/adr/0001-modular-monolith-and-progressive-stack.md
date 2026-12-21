# ADR-0001: Modular Monolith & Progressive Infrastructure

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

KnowledgeGraphor targets individuals and small businesses initially while preparing for enterprise scale. Prematurely introducing microservices, Redis workers, Neo4j, Qdrant, and AI pipelines adds operational overhead before core domain workflows are proven.

## Decision

Adopt a modular monolith architecture with strict internal layers:
- Frontend (`src/`): React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Zustand, Cytoscape.js.
- Backend (`backend/`): Python, FastAPI, Pydantic v2, SQLAlchemy 2.0, PostgreSQL, Alembic.
- Preview Runtime (`server.ts`, `server/`): Express + TypeScript adapter implementing the same `/api/v1` contract inside Node-only sandbox environments.

Infrastructure services are introduced via Docker Compose profiles:
- Active in Phase 1: `postgres`, `backend`, `frontend`.
- Deferred behind profiles: `redis` (`async`), `neo4j` (`graph`).

## Consequences

- Clean local startup with fewer moving parts.
- Repository boundaries enable swapping storage and graph engines without rewriting the UI.
- Preview environments stay honest about running the local adapter rather than PostgreSQL/Neo4j.
