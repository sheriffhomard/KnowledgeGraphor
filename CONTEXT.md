# KnowledgeGraphor — Project Context

Last updated: **2026-12-21** (`v0.5.0` — Prompt 4 complete)

## Vision & Rules
- **Graph-first Intelligent Knowledge Management** modular monolith where documents, people, organizations, document types, concepts, entities, sources, collections, and evidence are visually explorable.
- AI enriches the graph; it never replaces it.
- Progressive infrastructure adoption: do not activate future-stage services prematurely.
- **Zero fake production data**: fresh workspaces start with zero documents, collections, entities, graph nodes, and saved views. Optional demo fixtures are isolated via `isDemo: true`.
- **Zero Cypher in frontend**: all graph operations go through typed REST endpoints (`/api/v1/kg/*`).
- Safe rendering: extracted document previews and hover tooltips render as plain React text (no HTML injection).

## Implemented Phases
1. **Prompt 1 — Project Foundation (`v0.2.0`)**: React 19 + TypeScript strict + Vite + Tailwind CSS + React Router + TanStack Query + Zustand, ESLint/Prettier/Vitest, FastAPI/SQLAlchemy/Alembic `0001_initial_foundation.py`, Docker Compose, ADRs.
2. **Prompt 2 — Document Management (`v0.3.0`)**: 8 formats (`PDF`, `DOCX`, `TXT`, `Markdown`, `HTML`, `XLSX`, `CSV`, `PPTX`), drag-and-drop single/batch upload, SHA-256 duplicate detection, immutable version storage (`data/files`), 3-layer metadata (`extracted`, `userProvided`, `aiGenerated`), collections/types CRUD, safe plain-text preview, retryable idempotent worker (`UPLOADED → QUEUED → PROCESSING → EXTRACTED → COMPLETED | FAILED`), Alembic `0002_document_management.py`, active `redis` + `worker` in `docker-compose.yml`.
3. **Prompt 3 — Neo4j Knowledge Graph (`v0.4.0`)**: Active `neo4j:5-community` in `docker-compose.yml` (`127.0.0.1` ports, persistent volumes, telemetry off, health check), backup guide (`docs/NEO4J_BACKUP.md`), 9 canonical node labels, 22 centralized relationship types with mandatory provenance (`id`, `origin`, `confidence`, `status`, timestamps, `evidenceIds`), strictly parameterized Cypher builders, versioned Cypher migrations (`0001`, `0002`), Alembic `0003_graph_sync_outbox.py`, transactional outbox sync with deterministic UUIDv5 keys, retry backoff, error logs, and `reconcile()`.
4. **Prompt 4 — Graph-First User Interface (`v0.5.0`)**: Modular Cytoscape.js architecture (`src/components/graph/`), 7 specialized graph views (`global`, `document`, `author`, `organization`, `document-type`, `concept`, `provenance`) over the same underlying model, server-side author/document-type/provenance filtering, progressive depth (`1..4`) & pagination (`limit`/`offset`/`totalMatchingNodes`/`truncated`), user-saved views (`data/saved-graph-views.json`), safe hover tooltips, double-click neighborhood expansion, shortest-path finder, ARIA `tablist`/`tab` view navigation, and contextual panels for `Document` (real preview & metadata), `Concept`, and `Person`.
5. **Release Packaging & Branding (`v0.5.0`)**: Generated KnowledgeGraphor logo (`src/assets/images/knowledgegraphor_logo_1798368803023.jpg` & `docs/assets/logo.jpg`) wired into `AppShell` and `index.html`, crisp vector UI screenshot (`docs/assets/screenshot-graph-explorer.svg`), comprehensive French `README.md` with badges/icons/Mermaid architecture diagram, reproducible Debian build script (`deploy/build-deb.sh`), and first release package `releases/v0.5.0/knowledgegraphor_0.5.0_all.deb` with `SHA256SUMS` and `RELEASE_NOTES.md`.

## Planned / Not Yet Implemented
- **Knowledge AI (`/ai`)**: Provider-independent AI enrichment adapter (Ollama / external APIs).
- **Qdrant Vector Database**: Semantic chunk search.
- **OCR Engine**: Optional scanned-PDF OCR pipeline (`ocrRequired` flag exists; no engine installed).

## Runtime Environment Distinction
- **Target Production Stack (Docker Compose on Debian Linux)**: `frontend` + `backend` (FastAPI) + `postgres` + `redis` + `worker` (RQ) + `neo4j:5-community`.
- **AI Studio Preview Runtime**: Express + TypeScript (`server.ts`, `server/`) on port `3000` with atomic JSON stores (`data/documents-store.json`, `data/knowledge-graph.json`, `data/graph-outbox.json`, `data/saved-graph-views.json`) and path-confined file storage (`data/files`).

## Key Paths
- Shared contracts: `shared/schema.ts`, `shared/documents.ts`, `shared/graphSchema.ts`, `shared/graphViews.ts`
- Preview server & services: `server.ts`, `server/extraction/`, `server/storage/`, `server/repositories/`, `server/services/`, `server/graph/`
- Frontend: `src/pages/`, `src/components/graph/`, `src/components/documents/`, `src/lib/kgApi.ts`, `src/lib/documentsApi.ts`, `src/store/useWorkspaceStore.ts`
- Production Python backend: `backend/app/` (FastAPI, SQLAlchemy, Alembic, Cypher migrations, reconciliation CLI)
- Tests: `tests/*.test.ts` (Node/tsx), `src/**/*.test.tsx` (Vitest)
- Docs: `docs/ARCHITECTURE.md` (ADR-001 through ADR-007), `docs/GRAPH_SCHEMA.md`, `docs/NEO4J_BACKUP.md`, `docs/adr/`

## Latest Verification (`v0.5.0`)
- Backend tests (`npm run test:backend`): **29/29 passed** (6 suites)
- Frontend tests (`npm run test:frontend`): **8/8 passed** (5 files)
- Type check (`npm run lint` / `tsc --noEmit`): **0 errors**
- Formatting (`npm run format:check`): **passed**
- Build (`npm run build`): **succeeded**

## Known Limitations
- This sandbox does not include Docker, PostgreSQL, Redis, Neo4j, `pip`, `pytest`, or `ruff`; the Python/FastAPI/Neo4j stack cannot be executed live here.
- `npm run lint:eslint` is blocked upstream because `typescript-eslint` does not yet support TypeScript `7.0.2` installed in this workspace.
