# KnowledgeGraphor — Graph Schema Documentation (Prompt 3)

KnowledgeGraphor centralizes its Neo4j knowledge graph schema across:
- `shared/graphSchema.ts` (TypeScript contract + Zod validation)
- `backend/app/graph/schema.py` (Python/FastAPI allowlists & domain/range rules)
- `backend/app/graph/migrations/*.cypher` (versioned Neo4j constraints and indexes)

The frontend never constructs, reads, or submits Cypher queries.

## Node Labels (9)

| Label | Unique Properties | Indexed Properties | Role |
|---|---|---|---|
| `Document` | `id` (UUID) | `title`, `sha256`, `format`, `processingStatus` | Managed knowledge artifact synced from PostgreSQL |
| `Person` | `id` (UUID) | `name`, `normalizedName` | Author, reviewer, approver, or expert |
| `Organization` | `id` (UUID) | `name`, `normalizedName` | Company, team, department, or institution |
| `DocumentType` | `id` (UUID), `name` | `name` | Controlled classification taxonomy |
| `Concept` | `id` (UUID) | `name`, `normalizedName` | Domain topic, standard, or methodology |
| `Entity` | `id` (UUID) | `name`, `entityKind` | Named domain entity |
| `Source` | `id` (UUID), `sourceKey` | `name`, `sourceKey` | Ingestion channel |
| `Collection` | `id` (UUID), `name` | `name` | Curated document grouping |
| `Evidence` | `id` (UUID) | `documentId`, `versionId`, `referenceLabel` | Verifiable extracted chunk snippet |

## Relationship Catalogue (22 Canonical Types)

Every relationship carries mandatory provenance properties:
- `id` (UUID v4)
- `origin`: `MANUAL` | `METADATA` | `RULE` | `AI`
- `confidence`: float `0.0` – `1.0`
- `status`: `PROPOSED` | `VALIDATED` | `REJECTED`
- `createdAt`, `updatedAt` (ISO-8601 UTC timestamps)
- `evidenceIds`: array of `Evidence` node UUIDs
- `notes`: optional text

### Person
- `AUTHORED` (`Person → Document`)
- `REVIEWED` (`Person → Document`)
- `APPROVED` (`Person → Document`)
- `MEMBER_OF` (`Person → Organization`)
- `EXPERT_IN` (`Person → Concept | Entity`)

### Document
- `HAS_TYPE` (`Document → DocumentType`)
- `MENTIONS` (`Document | Evidence → Person | Organization | Concept | Entity | Document`)
- `DEFINES` (`Document | Evidence → Concept | Entity`)
- `REFERENCES` (`Document | Evidence → Document | Source`)
- `DERIVED_FROM` (`Document | Evidence | Concept | Entity → Document | Source | Evidence`)
- `VERSION_OF` (`Document → Document`)
- `REPLACES` (`Document → Document`)
- `DUPLICATE_OF` (`Document → Document`)
- `RELATED_TO` (shared with Knowledge; any label → any label)
- `IMPORTED_FROM` (`Document → Source`)
- `IN_COLLECTION` (`Document → Collection`)
- `HAS_EVIDENCE` (`Document → Evidence`)

### Knowledge
- `RELATED_TO` (shared with Document)
- `PART_OF` (`Concept | Entity | Organization | Evidence | Collection | Document → Concept | Entity | Organization | Document | Collection`)
- `DEPENDS_ON` (`Document | Concept | Entity | Organization → Document | Concept | Entity | Organization | Source`)
- `SAME_AS` (`Person | Organization | Concept | Entity | DocumentType | Source` symmetric)
- `SUPPORTS` (`Evidence | Document | Concept | Entity → Concept | Entity | Document`)
- `IDENTIFIES` (`Evidence | Document | Source → Person | Organization | Concept | Entity`)

## Graph Schema Migrations

Migrations are versioned and tracked via `(:_SchemaMigration {version, name, appliedAt})` nodes:
- `0001_initial_constraints_and_indexes.cypher`: uniqueness constraints for all 9 labels (`id`), `DocumentType.name`, `Collection.name`, `Source.sourceKey`, plus core property indexes.
- `0002_provenance_and_query_indexes.cypher`: composite `(format, processingStatus)` index on `Document`, `versionId` index on `Evidence`, and migration index.

Run in Docker Compose:
```bash
docker compose exec backend python -m app.graph.migrations.runner
```

## Synchronization & Reconciliation

Document mutations emit transactional outbox events (`DOCUMENT_UPSERTED`, `DOCUMENT_EXTRACTED`, `DOCUMENT_METADATA_UPDATED`, `DOCUMENT_VERSION_CREATED`, `DOCUMENT_DUPLICATE_LINKED`, `DOCUMENT_DELETED`, `COLLECTION_*`, `DOCUMENT_TYPE_*`) with idempotency keys and exponential backoff retries.

Run full reconciliation against Neo4j:
```bash
docker compose exec backend python -m app.graph.reconcile
```

Or trigger reconciliation via the Cypher-free REST endpoint `POST /api/v1/kg/reconcile` or the **Reconcile Sync** button inside **Graph Explorer**.

## Specialized Graph Views (Prompt 4)

All 7 specialized graph views are defined in `shared/graphViews.ts` (`GRAPH_VIEW_REGISTRY`) and operate over the same underlying node/relationship model without introducing separate stores:

| `viewMode` | Default Focus | Default Layout |
|---|---|---|
| `global` | All 9 node labels & 22 relationship types | `cose` |
| `document` | `Document`, `Person`, `DocumentType`, `Concept`, `Source`, `Collection`, `Evidence` | `cose` |
| `author` | `Person`, `Organization`, `Document`, `Concept`, `Entity` | `concentric` |
| `organization` | `Organization`, `Person`, `Document`, `Concept`, `Entity` | `cose` |
| `document-type` | `DocumentType`, `Document`, `Collection`, `Person` | `breadthfirst` |
| `concept` | `Concept`, `Entity`, `Document`, `Evidence`, `Person` | `cose` |
| `provenance` | `Source`, `Document`, `Evidence`, `Collection`, `DocumentType` | `breadthfirst` |

## Saved Graph Views & Server-Side Pagination

- `GET /api/v1/kg/facets`: real author and document type facets with linked document counts.
- `GET /api/v1/kg/nodes/:id/details`: grouped connected objects (`authors`, `documentTypes`, `collections`, `concepts`, `entities`, `sources`, `evidence`, `organizations`, `authoredDocuments`, `expertise`, `relatedDocuments`), `recommendedView`, and real document preview metadata for `Document` nodes.
- `GET /api/v1/kg/views`, `POST /api/v1/kg/views`, `DELETE /api/v1/kg/views/:id`: user-saved graph filter and layout presets (`data/saved-graph-views.json`). Starts empty with zero invented presets.
- `GET /api/v1/kg/graph`: supports server-side filtering (`viewMode`, `labels`, `relationshipTypes`, `origins`, `statuses`, `minConfidence`, `authorId`, `documentTypeId`, `focusNodeId`, `depth`, `q`) and pagination (`limit`, `offset`, returning `totalMatchingNodes` and `truncated`).

