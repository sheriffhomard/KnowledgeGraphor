# KnowledgeGraphor

A graph-first Intelligent Knowledge Management platform built as a modular monolith with progressive infrastructure adoption.

## Current Status (Prompt 4 — Graph-First User Interface)

- **Frontend**: React 19, TypeScript (strict mode), Vite, Tailwind CSS, React Router, TanStack Query, Zustand, Cytoscape.js, ESLint, Prettier, Vitest.
  - Routes: `/` (Dashboard), `/graph` (Modular Graph-First Explorer with 7 specialized views, server-side author/type/provenance filtering, progressive depth & pagination, saved views, safe tooltips, shortest path finder, and contextual Document/Concept/Author panels), `/documents` (Document Management library), `/ai` (Knowledge AI — planned), `/relations` (Relations), `/settings` (Settings, Health/Readiness, Outbox, Architecture Matrix).
- **Knowledge Graph (`shared/graphSchema.ts`, `shared/graphViews.ts`, `server/graph/`, `backend/app/graph/`)**:
  - 9 canonical node labels (`Document`, `Person`, `Organization`, `DocumentType`, `Concept`, `Entity`, `Source`, `Collection`, `Evidence`) and 22 centralized relationship types across `Person`, `Document`, and `Knowledge` categories.
  - 7 specialized graph views (`global`, `document`, `author`, `organization`, `document-type`, `concept`, `provenance`) over the same underlying graph model, plus user-saved views (`data/saved-graph-views.json`).
  - Mandatory relationship provenance (`id`, `origin`, `confidence`, `status`, timestamps, `evidenceIds`).
  - Strictly parameterized Cypher queries (zero Cypher exposed to the frontend).
  - Versioned Neo4j migrations (`0001_initial_constraints_and_indexes.cypher`, `0002_provenance_and_query_indexes.cypher`), PostgreSQL outbox sync model + Alembic `0003_graph_sync_outbox.py`, and reconciliation CLI (`python -m app.graph.reconcile`).
- **Document Ingestion & Extraction (`server/extraction/`, `shared/documents.ts`)**:
  - Supported formats: **PDF, DOCX, TXT, Markdown, HTML, XLSX, CSV, PPTX** (25 MB cap, up to 12 files per batch), SHA-256 duplicate detection, immutable original version storage, and automatic outbox sync to the knowledge graph.
- **Preview Runtime Adapter (AI Studio)**: Express + TypeScript modular monolith (`server.ts`, `server/`) running full interactive `/api/v1/library/*` and `/api/v1/kg/*` endpoints backed by atomic JSON stores (`data/documents-store.json`, `data/knowledge-graph.json`, `data/graph-outbox.json`, `data/saved-graph-views.json`) and path-confined document storage (`data/files`).
- **Infrastructure**: Docker Compose (`docker-compose.yml`) with active `postgres`, `redis`, `neo4j` (`neo4j:5-community`, bound to `127.0.0.1`), `worker`, `backend`, and `frontend` services, persistent volumes, and health checks.

## Running with Docker Compose (Debian Linux / Local)

```bash
cp .env.docker.example .env
# Edit .env with local credentials before starting
docker compose up --build
```

Run Alembic migrations against PostgreSQL:

```bash
docker compose exec backend alembic upgrade head
```

Open:
- Frontend: `http://localhost:3000`
- Backend OpenAPI Docs: `http://localhost:8000/api/v1/docs`
- Health Check: `http://localhost:8000/api/v1/health`
- Readiness Check: `http://localhost:8000/api/v1/ready`

## Running Frontend & Preview Server Locally (Node.js)

```bash
npm install
npm run dev
```

## Verification Commands

```bash
# Frontend & Preview Server
npm run lint           # TypeScript strict check
npm run lint:eslint    # ESLint
npm run format:check   # Prettier check
npm run test:backend   # Node/tsx service & storage tests
npm run test:frontend  # Vitest React component tests
npm run build          # Vite + server bundle build

# FastAPI Backend (requires Python 3.11+ with dependencies installed)
cd backend
pip install -r requirements-dev.txt
pytest
ruff check .
```

## Architecture, Context & Decisions

- `CONTEXT.md` (current state, runtime distinction, latest verification results, and known limitations)
- `CHANGELOG.md`
- `docs/ARCHITECTURE.md` (ADR-001 through ADR-007)
- `docs/GRAPH_SCHEMA.md`
- `docs/NEO4J_BACKUP.md`
- `docs/adr/0001-modular-monolith-and-progressive-stack.md`
- `docs/adr/0002-centralized-schema-and-cypher-independence.md`
- `docs/adr/0003-transactional-outbox-and-demo-isolation.md`

## Known Limitations

- The AI Studio sandbox runs the Express + atomic JSON preview adapter without Docker, PostgreSQL, Redis, Neo4j, `pip`, `pytest`, or `ruff`.
- `npm run lint:eslint` is blocked upstream because `typescript-eslint` does not yet support TypeScript `7.0.2`.
