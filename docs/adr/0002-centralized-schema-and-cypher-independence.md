# ADR-0002: Centralized Graph Schema & Cypher Independence

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

Coupling frontend components directly to Neo4j or Cypher queries makes testing, schema evolution, and multi-adapter development brittle.

## Decision

- Maintain entity types, allowed relationship rules, and validation schemas centrally in `shared/schema.ts` and mirror them in `backend/app/schemas/knowledge.py`.
- Frontend communicates exclusively with versioned REST endpoints (`/api/v1/*`).
- Zero Cypher appears anywhere in frontend code.

## Consequences

- Both the frontend inspector and backend validation enforce the exact same relationship matrix.
- Introducing Neo4j Community Edition later only requires implementing a backend graph repository adapter.
