# KnowledgeGraphor — Architecture Decisions

This document records the architectural decisions and current implementation status of **KnowledgeGraphor**, distinguishing between what is **implemented in the current sandbox runtime** and what is **planned for the target production stack**.

## ADR-001: Modular Monolith with Layered Boundaries

KnowledgeGraphor is structured as a modular monolith with strict separation of responsibilities:

- `shared/schema.ts`: Centralized graph schema, entity types, allowed relationship matrix, Zod validation contracts, and honest architecture status registry.
- `server/storage/localFileStorage.ts`: Filesystem abstraction owning original documents with path-confinement checks, extension allowlisting (PDF, DOCX, TXT, Markdown, HTML, XLSX, CSV, PPTX; 25 MB limit), filename sanitization, and SHA-256 integrity hashes.
- `server/extraction/`: Modular format-specific extraction pipeline (`pipeline.ts`, `languageDetector.ts`, `zipUtils.ts`, and 8 adapters under `adapters/` for PDF, DOCX, TXT, Markdown, HTML, XLSX, CSV, PPTX) with ZIP/XML bomb guards and disabled external entity processing.
- `server/repositories/documentRepository.ts`: Operational document metadata persistence (`data/documents-store.json` with atomic write-and-rename) owning documents, versions, extracted chunks, processing jobs, collections, and document types.
- `server/services/documentJobWorker.ts`: Retryable, idempotent background processing worker advancing explicit states (`UPLOADED → QUEUED → PROCESSING → EXTRACTED → COMPLETED | FAILED`).
- `server/services/documentService.ts`: Document Management business logic enforcing single/batch import, SHA-256 duplicate detection, 3-layer metadata separation (extracted, user-provided, AI-generated), versioning, reprocessing, preview/download, collections CRUD, and cascading delete.
- `server/repositories/operationalRepository.ts`: Operational persistence owning graph entities, relationships, metadata, and the transactional outbox queue (`data/operational.json` with atomic write-and-rename and versioned schema migration metadata).
- `server/repositories/graphProjectionRepository.ts`: Graph projection owning read-optimized node/edge structures synchronized exclusively through idempotent outbox event processing (`data/graph-projection.json`).
- `server/services/knowledgeService.ts`: Business logic layer enforcing centralized schema rules, relationship matrix constraints, stable UUIDs, demo fixture isolation, and transactional outbox emission.
- `server/services/outboxProcessor.ts`: Idempotent event consumer tracking `idempotencyKey` values so replaying events never duplicates nodes or edges.
- `server/fixtures/demoFixtures.ts`: Isolated optional demo fixture loader (`isDemo: true`). Never auto-loaded into production state.
- `server.ts`: Express API layer mounting `/api/v1/library/*` (Prompt 2) and graph endpoints + Vite middleware (dev) / static `dist/` serving (production).
- `backend/`: Production FastAPI + SQLAlchemy 2.0 + Alembic (`0001_initial_foundation.py`, `0002_document_management.py`) + Redis/RQ worker scaffold (`app/workers/document_worker.py`).
- `src/`: React + TypeScript + Tailwind CSS frontend completely independent of Cypher.

## ADR-002: Progressive Infrastructure Adoption

The current sandbox runs Node.js v22 and Python 3.11 without Docker, PostgreSQL, Neo4j, Redis, or Qdrant services installed. Per the Master Instructions ("Introduce technologies progressively. Do not install future-stage infrastructure prematurely"):

- **Implemented now**:
  - Graph-first React + TypeScript + Vite + Tailwind CSS + Cytoscape.js workspace (Prompt 1 foundation preserved).
  - Document Management & Ingestion system (Prompt 2): all 8 formats (PDF, DOCX, TXT, Markdown, HTML, XLSX, CSV, PPTX), single & batch drag-and-drop upload, SHA-256 duplicate detection, version history, 3-layer metadata editing, collections & document types, safe plain-text preview, original file download, and retryable async job queue.
  - FastAPI/SQLAlchemy/Alembic migration `0002_document_management.py` and Redis + RQ worker scaffold (`backend/app/workers/document_worker.py`), with `redis` and `worker` activated in `docker-compose.yml`.
  - Centralized graph schema and relationship validation (`shared/schema.ts`) and document schemas (`shared/documents.ts`).
  - Stable UUID v4 identifiers (`crypto.randomUUID()`) across documents, versions, chunks, jobs, collections, entities, relationships, files, and outbox events.
  - Local filesystem storage abstraction (`data/files`) with strict path traversal protection.
  - Transactional outbox pattern and idempotent event replay.
  - Isolated demo fixtures kept cleanly separated via `isDemo` flags and removable in one action.
- **Target Production Stack (Partially scaffolded / Planned)**:
  - Live execution of FastAPI + PostgreSQL + Alembic + Redis/RQ worker via Docker Compose on Debian Linux (scaffolded; not runnable in this Node-only sandbox).
  - Optional OCR processing for scanned PDFs (kept as an explicit `ocrRequired` / opt-in flag; no OCR engine installed yet).
  - Neo4j Community Edition graph adapter (`neo4j` service remains inactive under `profiles: ["graph"]`).
  - Qdrant vector database for semantic chunk search.
  - Provider-independent AI enrichment adapter (Ollama / external APIs).

## ADR-003: Zero-Cypher Frontend & Centralized Schema

The frontend never constructs, embeds, or depends on Cypher queries. All graph data flows through typed REST payloads (`/api/graph`, `/api/entities`, `/api/relationships`, `/api/outbox`) governed by `shared/schema.ts`, and document management flows through `/api/v1/library/*` governed by `shared/documents.ts`. Swapping the projection store for Neo4j Community Edition later requires changing only the backend graph repository adapter.

## ADR-004: Strict Integrity & Demo Isolation

- On fresh start, the workspace contains **zero production records** (zero documents, zero collections, zero entities) and presents an actionable empty state.
- Optional sample fixtures are isolated via `isDemo: true`, visibly marked in the UI, excluded from user-only counts, and cleanly removable without touching user-created documents or entities.
- Every operational mutation records a deterministic `idempotencyKey` in `outbox_events`. Replaying processed events is a safe no-op.

## ADR-005: Document Management, Extraction & 3-Layer Metadata

- **Original preservation**: Every imported document version stores its unmodified original bytes under a UUID storage key (`data/files`) with SHA-256 checksum verification.
- **Duplicate detection**: Exact binary duplicates are detected by SHA-256 hash and blocked by default unless the user explicitly overrides with `allowDuplicate: true`.
- **3-layer metadata separation**:
  - `extracted`: Produced deterministically by format-specific adapters (title, author, language, page/section/slide/sheet count, structure outline, word/character counts, OCR indicator).
  - `userProvided`: Editable title, summary, authors, tags, document type, and collection membership preserved across reprocessing.
  - `aiGenerated`: Reserved structure (`NOT_RUN`) for future AI enrichment phases without fabricating values.
- **Explicit processing lifecycle**: Every ingestion and reprocessing job transitions deterministically through `UPLOADED → QUEUED → PROCESSING → EXTRACTED → COMPLETED | FAILED` with attempt counters, error details, idempotent chunk replacement, and explicit retry support.
- **Safe parsing & preview**: OOXML adapters enforce ZIP entry/size limits and disable XML entity expansion (`processEntities: false`). HTML extraction strips active/embedded tags (`script`, `style`, `noscript`, `svg`, `template`), and the frontend renders extracted chunks purely as plain text (no `dangerouslySetInnerHTML`).

## ADR-006: Neo4j Knowledge Graph & Transactional Outbox Synchronization

- **Active graph database**: Neo4j 5 Community Edition is active in `docker-compose.yml` with persistent volumes (`kg_neo4j_data`, `kg_neo4j_logs`, `kg_neo4j_backups`), localhost-only port bindings (`127.0.0.1:7474`, `127.0.0.1:7687`), environment-variable credentials, usage telemetry disabled, health checks, and backup procedures documented in `docs/NEO4J_BACKUP.md`.
- **Parameterized Cypher & zero frontend exposure**: Both `server/graph/cypherQueries.ts` and `backend/app/graph/cypher_repository.py` validate every node label and relationship type against strict centralized allowlists (`shared/graphSchema.ts` / `backend/app/graph/schema.py`) and pass all values strictly via query parameters. The frontend consumes only typed JSON payloads from `/api/v1/kg/*`.
- **Versioned graph migrations**: Schema constraints (`id` unique across all 9 labels, plus `DocumentType.name`, `Collection.name`, `Source.sourceKey`) and indexes are managed by `0001_initial_constraints_and_indexes.cypher` and `0002_provenance_and_query_indexes.cypher` via `backend/app/graph/migrations/runner.py`.
- **Idempotent sync & reconciliation**: Document Management mutations emit transactional outbox events (`GraphSyncService` / `GraphOutboxSynchronizer`) using deterministic UUIDv5 identifiers for derived nodes (`Person`, `Source`) and managed relationships so replays never duplicate records. Failures log structured error records (`graph_sync_logs` / `data/graph-outbox.json`) with exponential backoff retries. `reconcile()` repairs drift between operational records and the graph store.

## ADR-007: Graph-First Modular UI & Server-Side Filtering (Prompt 4)

- **Decoupled Cytoscape architecture**: Graph rendering lives in dedicated modules under `src/components/graph/`:
  - `graphStyles.ts`: stylesheet, element mapper, and layout option factory independent of backend database schemas.
  - `GraphCanvasView.tsx`: memoized Cytoscape canvas with topology-diff position preservation, safe plain-text hover tooltips (no HTML injection), double-click neighborhood expansion, explicit API error state with retry, and PNG export.
  - `GraphToolbar.tsx`: 7 specialized view tabs, search input, layout picker, saved views popover, sync trigger, and node creation trigger.
  - `GraphFilterRail.tsx`: collapsible left rail with real author/document-type facets, depth (`1..4`), result limits (`25..500`), pagination (`offset`/`totalMatchingNodes`/`truncated`), and provenance filters (`status`, `origin`, `minConfidence`).
  - `NodeContextPanel.tsx`: role-specific contextual inspector for `Document` (including real plain-text preview and processing metadata), `Concept`, and `Person` nodes, specialized view navigation, shortest-path finder, relationship CRUD, and safe delete.
  - `KnowledgeGraphWorkspace.tsx`: TanStack Query orchestration shell connecting the modular components to `/api/v1/kg/*`.
- **Single underlying model & server-side filtering**: All 7 specialized views (`global`, `document`, `author`, `organization`, `document-type`, `concept`, `provenance`) share `shared/graphViews.ts` and execute filtering, depth scoping, and pagination server-side in `GraphRepository.queryGraph()` while keeping zero Cypher in the frontend.
- **No invented presets or metrics**: Saved graph views (`SavedGraphViewsRepository`) start empty; facets and counts reflect only persisted graph records.

