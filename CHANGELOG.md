# Changelog

All notable changes to KnowledgeGraphor will be documented in this file.

## [0.5.0] - 2026-12-21

### Added (Prompt 4 — Graph-First User Interface)
- **Modular Cytoscape.js Architecture (`src/components/graph/`)**:
  - Replaced monolithic `Neo4jGraphCanvas.tsx` with decoupled modules: `graphStyles.ts`, `GraphCanvasView.tsx`, `GraphToolbar.tsx`, `GraphFilterRail.tsx`, `NodeContextPanel.tsx`, and `KnowledgeGraphWorkspace.tsx`.
  - Added safe plain-text hover tooltips, double-click progressive neighborhood expansion, topology-diff position preservation, zoom/pan/fit/PNG export, explicit API error alert with Retry/Reset actions, and empty/filtered-empty states.
- **7 Specialized Graph Views & Saved Views (`shared/graphViews.ts`, `server/graph/savedViewsRepository.ts`)**:
  - Unified `GRAPH_VIEW_REGISTRY` supporting `global`, `document`, `author`, `organization`, `document-type`, `concept`, and `provenance` over the same underlying graph model.
  - Added atomic `SavedGraphViewsRepository` (`data/saved-graph-views.json`, starts empty with zero invented presets) with create/load/delete and duplicate-name conflict protection.
- **Server-Side Filtering, Facets, Pagination & Node Details (`server/graph/graphRepository.ts`, `server/graph/graphService.ts`, `server.ts`)**:
  - Extended `GET /api/v1/kg/graph` with `viewMode`, `authorId`, `documentTypeId`, `focusNodeId`, `depth` (`1..4`), `limit` (`1..500`), and `offset`, returning `totalMatchingNodes` and `truncated`.
  - Added `GET /api/v1/kg/facets`, `GET /api/v1/kg/views`, `POST /api/v1/kg/views`, `DELETE /api/v1/kg/views/:id`, and `GET /api/v1/kg/nodes/:id/details`.
- **Contextual Panels (`NodeContextPanel.tsx`)**:
  - Role-specific views for `Document` (real plain-text preview, format, size, version, language, processing status, authors, type, collections, concepts, related docs, sources, evidence), `Concept` (description, related concepts, mentioning documents, evidence, related entities), and `Person` (organizations, authored documents, expertise, related concepts).
  - One-click navigation from selected nodes into their recommended specialized graph view, plus expand/collapse neighborhood, shortest-path finder, relationship CRUD, provenance status updates, and safe delete.
- **Accessibility & Hardening (`GraphToolbar.tsx`, `GraphFilterRail.tsx`, `GraphCanvasView.tsx`)**:
  - Added `role="tablist"`, `role="tab"`, and `aria-selected` semantics to the 7 specialized graph view tabs.
  - Guarded edge count lookups (`counts?.edgesByStatus`, `counts?.edgesByType`) against partial payloads and fixed strict Cytoscape `.nodes().toArray().some(...)` typing.
- **Tests & Documentation**:
  - Added `tests/graphExplorerApi.test.ts` (empty state, 7 specialized views, server-side author/type filtering & facets, 66-node progressive depth & pagination, contextual node details with Document preview, saved views CRUD, and invalid filter validation).
  - Added `src/components/graph/KnowledgeGraphWorkspace.test.tsx` (empty state, all 7 view tabs & view switching, API error alert + Retry recovery, and filtered-empty state).
  - Added `CONTEXT.md`; updated `docs/GRAPH_SCHEMA.md`, `docs/ARCHITECTURE.md` (ADR-007), `README.md`, and `CHANGELOG.md`.
- **Branding, French README & First Debian Release (`.deb`)**:
  - Generated the official KnowledgeGraphor logo (`src/assets/images/knowledgegraphor_logo_1798368803023.jpg` & `docs/assets/logo.jpg`) and integrated it into `AppShell.tsx`, `index.html`, and the Debian launcher icon.
  - Added a crisp vector UI capture (`docs/assets/screenshot-graph-explorer.svg`) matching real `KG_NODE_LABEL_REGISTRY` colors and shapes.
  - Translated and expanded `README.md` in French with badges, icons, Mermaid architecture diagram, detailed feature tables, and `.deb` / Docker installation guides.
  - Updated `package.json` to `knowledgegraphor@0.5.0`, added reproducible packaging script `deploy/build-deb.sh`, and generated `releases/v0.5.0/knowledgegraphor_0.5.0_all.deb`, `SHA256SUMS`, and `RELEASE_NOTES.md`.

## [0.4.0] - 2026-12-21

### Added (Prompt 3 — Neo4j Knowledge Graph)
- **Neo4j Community Edition Infrastructure (`docker-compose.yml`, `docs/NEO4J_BACKUP.md`)**:
  - Activated `neo4j:5-community` with persistent volumes (`kg_neo4j_data`, `kg_neo4j_logs`, `kg_neo4j_backups`), env-based credentials, health checks, usage telemetry disabled, and `127.0.0.1`-bound ports for secure local access.
  - Added `neo4j>=5.25.0,<6.0.0` to `backend/requirements.txt` and documented dump/load backup, restore, and reconciliation procedures.
- **Centralized Graph Model (`shared/graphSchema.ts`, `backend/app/graph/schema.py`)**:
  - All 9 canonical node labels (`Document`, `Person`, `Organization`, `DocumentType`, `Concept`, `Entity`, `Source`, `Collection`, `Evidence`) with stable UUID identifiers.
  - All 22 unique canonical relationship types across `Person`, `Document`, and `Knowledge` categories (`RELATED_TO` shared) with centralized domain/range validation.
  - Mandatory relationship provenance properties: `id`, `origin` (`MANUAL`, `METADATA`, `RULE`, `AI`), `confidence`, `status` (`PROPOSED`, `VALIDATED`, `REJECTED`), timestamps, and `evidenceIds`.
- **Parameterized Cypher, Migrations & Reconciliation (`server/graph/`, `backend/app/graph/`)**:
  - Strictly parameterized Cypher builders (`cypherQueries.ts`, `cypher_repository.py`) with allowlist validation blocking label/type injection.
  - Versioned Neo4j schema migrations (`0001_initial_constraints_and_indexes.cypher`, `0002_provenance_and_query_indexes.cypher`) and runner (`runner.py`) + Alembic migration `0003_graph_sync_outbox.py` (`graph_sync_logs` and outbox retry columns).
  - Transactional outbox synchronizer linking `DocumentService`/`DocumentJobWorker` mutations into the knowledge graph with deterministic UUIDv5 keys, idempotency, retries with backoff, structured error logging, and `reconcile()` CLI (`python -m app.graph.reconcile`).
- **Cypher-Free API & Explorer UI (`server.ts`, `src/lib/kgApi.ts`, `src/components/graph/`)**:
  - Added `/api/v1/kg/*` endpoints for schema, status, filtered graph, node/relationship CRUD, safe delete, neighborhood queries, shortest path search, outbox inspection/retry, and reconciliation.
  - Wired `KnowledgeGraphWorkspace` (powered by Cytoscape.js) as the default live view on `/graph`.
- **Tests & Documentation**:
  - Added `tests/knowledgeGraph.test.ts` testing migrations, uniqueness constraints, all 9 labels / 22 relationships, provenance, Cypher safety, neighborhood & path traversal, document outbox sync, idempotency, retries/error logs, reconciliation, and safe cascading delete.
  - Added `docs/GRAPH_SCHEMA.md` and `docs/NEO4J_BACKUP.md`; updated `docs/ARCHITECTURE.md` (ADR-006) and `README.md`.

## [0.3.0] - 2026-12-21

### Added (Prompt 2 — Document Management & Ingestion)
- **Supported Formats & Modular Extraction Pipeline (`server/extraction/`)**:
  - Format-specific adapters for **PDF** (`unpdf` with per-page references and scanned-PDF OCR detection), **DOCX** (`jszip` + `fast-xml-parser` paragraphs/headings/tables/core props), **PPTX** (slide-by-slide extraction), **XLSX** (sheet names, shared strings, row counts), **CSV** (RFC 4180 parser with header and row-range chunks), **HTML** (`node-html-parser` stripping scripts/styles and reading meta tags), **Markdown** (heading hierarchy and section chunks), and **TXT** (UTF-8 chunking).
  - Offline stopword-based language detection (EN, FR, ES, DE, IT, PT, NL) with confidence scores.
  - Safe ZIP/XML parsing with decompression bomb limits and disabled external entity expansion.
  - Stable UUIDs assigned to every extracted chunk and section reference.
- **Document Persistence, Deduplication & Async Worker (`server/`)**:
  - Atomic `DocumentRepository` owning `documents`, `versions`, `chunks`, `collections`, `documentTypes`, and `jobs` (`data/documents-store.json`).
  - SHA-256 duplicate detection across imports (with explicit override flag).
  - Document versioning preserving original files for every version under path-confined `data/files`.
  - 3-layer metadata separation: `extractedMetadata`, `userMetadata` (editable), and `aiMetadata` (`NOT_RUN`).
  - Explicit processing states (`UPLOADED`, `QUEUED`, `PROCESSING`, `EXTRACTED`, `COMPLETED`, `FAILED`) processed by a retryable, idempotent background worker (`DocumentJobWorker`).
  - Full REST API under `/api/v1/library/*` (single & batch import, detail, metadata edit, new versions, original download, reprocessing, job progress & retry, collections CRUD, document types CRUD).
- **Document Library Frontend (`src/pages/DocumentsPage.tsx`, `src/components/documents/`)**:
  - Left collections rail with live status counts and collection/type manager modal.
  - Drag-and-drop single & multi-file upload modal with OCR flag, duplicate toggle, and batch result summary.
  - Search and filtering by query, format, status, and collection, plus automatic progress polling.
  - Contextual `DocumentDetailPanel` with safe plain-text preview, structure outline, chunk inspector, 3-layer metadata editor, version history + new version upload, and processing job retry/reprocess controls.
- **Backend / Infrastructure Scaffold (`backend/`, `docker-compose.yml`)**:
  - Added SQLAlchemy ORM models (`backend/app/models/documents.py`) and Alembic migration `0002_document_management.py`.
  - Added Redis + RQ worker module (`backend/app/workers/document_worker.py`) and `redis`/`rq` dependencies.
  - Activated `redis` and `worker` services in `docker-compose.yml` while keeping `neo4j` behind its `graph` profile.
- **Tests**:
  - Added `tests/documentManagement.test.ts` testing all 8 supported formats, invalid extensions, SHA-256 duplicate detection, failed extraction + retry, versioning, idempotency, collections, 3-layer metadata, download, and deletion.
  - Added `src/pages/DocumentsPage.test.tsx` verifying genuine empty state rendering.

## [0.2.0] - 2026-12-21

### Added (Prompt 1 — Project Foundation)
- React Router 6-page workspace, TanStack Query, Zustand, strict TypeScript, ESLint/Prettier config, Vitest, FastAPI foundation scaffold, Alembic `0001_initial_foundation`, Docker Compose, ADRs, and README/CONTRIBUTING.

## [0.1.0] - 2026-12-21

### Added
- Initial Cytoscape.js graph-first explorer, centralized schema (`shared/schema.ts`), path-confined local file storage, transactional outbox, and isolated demo fixtures.
