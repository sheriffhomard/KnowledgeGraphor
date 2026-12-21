import { z } from 'zod';

/**
 * Centralized KnowledgeGraphor Graph Schema & Contract.
 * Single source of truth for entity types, relationship types,
 * validation rules, and frontend visualization semantics.
 *
 * The frontend remains completely independent of Cypher or Neo4j internals.
 */

export const ENTITY_TYPES = [
  'DOCUMENT',
  'PERSON',
  'AUTHOR',
  'ORGANIZATION',
  'DOCUMENT_TYPE',
  'CONCEPT',
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

export interface EntityTypeDefinition {
  type: EntityType;
  label: string;
  pluralLabel: string;
  description: string;
  shape: 'round-rectangle' | 'ellipse' | 'round-hexagon' | 'cut-rectangle' | 'diamond';
  color: string;
  surfaceTint: string;
  borderColor: string;
  shortCode: string;
}

export const ENTITY_TYPE_REGISTRY: Record<EntityType, EntityTypeDefinition> = {
  DOCUMENT: {
    type: 'DOCUMENT',
    label: 'Document',
    pluralLabel: 'Documents',
    description: 'Primary knowledge artifact backed by metadata and optional filesystem file.',
    shape: 'round-rectangle',
    color: '#1d4ed8',
    surfaceTint: '#eff6ff',
    borderColor: '#93c5fd',
    shortCode: 'DOC',
  },
  AUTHOR: {
    type: 'AUTHOR',
    label: 'Author',
    pluralLabel: 'Authors',
    description: 'Creator or primary contributor credited with authoring documents.',
    shape: 'ellipse',
    color: '#0f766e',
    surfaceTint: '#f0fdfa',
    borderColor: '#5eead4',
    shortCode: 'AUT',
  },
  PERSON: {
    type: 'PERSON',
    label: 'Person',
    pluralLabel: 'People',
    description: 'Individual referenced in, reviewing, or affiliated with knowledge assets.',
    shape: 'ellipse',
    color: '#0369a1',
    surfaceTint: '#f0f9ff',
    borderColor: '#7dd3fc',
    shortCode: 'PER',
  },
  ORGANIZATION: {
    type: 'ORGANIZATION',
    label: 'Organization',
    pluralLabel: 'Organizations',
    description: 'Company, department, institution, or team owning or referenced by documents.',
    shape: 'round-hexagon',
    color: '#3730a3',
    surfaceTint: '#eef2ff',
    borderColor: '#a5b4fc',
    shortCode: 'ORG',
  },
  DOCUMENT_TYPE: {
    type: 'DOCUMENT_TYPE',
    label: 'Document Type',
    pluralLabel: 'Document Types',
    description: 'Classification category such as Policy, Contract, Specification, or Report.',
    shape: 'cut-rectangle',
    color: '#92400e',
    surfaceTint: '#fffbeb',
    borderColor: '#fcd34d',
    shortCode: 'TYP',
  },
  CONCEPT: {
    type: 'CONCEPT',
    label: 'Concept',
    pluralLabel: 'Concepts',
    description: 'Domain topic, methodology, regulatory term, or recurring subject.',
    shape: 'diamond',
    color: '#6d28d9',
    surfaceTint: '#f5f3ff',
    borderColor: '#c4b5fd',
    shortCode: 'CON',
  },
};

export const RELATIONSHIP_TYPES = [
  'AUTHORED_BY',
  'BELONGS_TO',
  'OF_TYPE',
  'MENTIONS',
  'AFFILIATED_WITH',
  'REFERENCES',
  'WRITTEN_FOR',
  'RELATED_TO',
] as const;

export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

export interface RelationshipTypeDefinition {
  type: RelationshipType;
  label: string;
  description: string;
  allowedSources: readonly EntityType[];
  allowedTargets: readonly EntityType[];
  color: string;
  lineStyle: 'solid' | 'dashed' | 'dotted';
}

export const RELATIONSHIP_TYPE_REGISTRY: Record<RelationshipType, RelationshipTypeDefinition> = {
  AUTHORED_BY: {
    type: 'AUTHORED_BY',
    label: 'Authored by',
    description: 'Connects a document to its author or contributing person.',
    allowedSources: ['DOCUMENT'],
    allowedTargets: ['AUTHOR', 'PERSON'],
    color: '#0f766e',
    lineStyle: 'solid',
  },
  OF_TYPE: {
    type: 'OF_TYPE',
    label: 'Of type',
    description: 'Classifies a document under a structured document type.',
    allowedSources: ['DOCUMENT'],
    allowedTargets: ['DOCUMENT_TYPE'],
    color: '#92400e',
    lineStyle: 'solid',
  },
  BELONGS_TO: {
    type: 'BELONGS_TO',
    label: 'Belongs to',
    description: 'Assigns ownership or containment within an organization.',
    allowedSources: ['DOCUMENT', 'PERSON', 'AUTHOR', 'CONCEPT'],
    allowedTargets: ['ORGANIZATION'],
    color: '#3730a3',
    lineStyle: 'solid',
  },
  AFFILIATED_WITH: {
    type: 'AFFILIATED_WITH',
    label: 'Affiliated with',
    description: 'Links a person or author to an organization.',
    allowedSources: ['PERSON', 'AUTHOR'],
    allowedTargets: ['ORGANIZATION'],
    color: '#0369a1',
    lineStyle: 'dashed',
  },
  MENTIONS: {
    type: 'MENTIONS',
    label: 'Mentions',
    description: 'Records that a document references a concept, person, author, or organization.',
    allowedSources: ['DOCUMENT'],
    allowedTargets: ['CONCEPT', 'PERSON', 'AUTHOR', 'ORGANIZATION'],
    color: '#6d28d9',
    lineStyle: 'dashed',
  },
  REFERENCES: {
    type: 'REFERENCES',
    label: 'References',
    description: 'Links one document citing or depending on another document.',
    allowedSources: ['DOCUMENT'],
    allowedTargets: ['DOCUMENT'],
    color: '#1d4ed8',
    lineStyle: 'solid',
  },
  WRITTEN_FOR: {
    type: 'WRITTEN_FOR',
    label: 'Written for',
    description: 'Indicates target organization or domain concept of a document.',
    allowedSources: ['DOCUMENT'],
    allowedTargets: ['ORGANIZATION', 'CONCEPT'],
    color: '#475569',
    lineStyle: 'dotted',
  },
  RELATED_TO: {
    type: 'RELATED_TO',
    label: 'Related to',
    description: 'General semantic association between any two knowledge entities.',
    allowedSources: ENTITY_TYPES,
    allowedTargets: ENTITY_TYPES,
    color: '#64748b',
    lineStyle: 'dashed',
  },
};

export function isRelationshipAllowed(
  relationshipType: RelationshipType,
  sourceType: EntityType,
  targetType: EntityType,
): boolean {
  const def = RELATIONSHIP_TYPE_REGISTRY[relationshipType];
  return def.allowedSources.includes(sourceType) && def.allowedTargets.includes(targetType);
}

export function getAllowedRelationshipTypes(
  sourceType: EntityType,
  targetType?: EntityType,
): RelationshipTypeDefinition[] {
  return RELATIONSHIP_TYPES.map((type) => RELATIONSHIP_TYPE_REGISTRY[type]).filter((def) => {
    const sourceOk = def.allowedSources.includes(sourceType);
    if (!targetType) {
      return sourceOk;
    }
    return sourceOk && def.allowedTargets.includes(targetType);
  });
}

export const OUTBOX_EVENT_TYPES = [
  'ENTITY_CREATED',
  'ENTITY_UPDATED',
  'ENTITY_DELETED',
  'RELATIONSHIP_CREATED',
  'RELATIONSHIP_DELETED',
  'DOCUMENT_FILE_STORED',
  'DOCUMENT_FILE_DELETED',
  'DEMO_FIXTURES_LOADED',
  'DEMO_FIXTURES_CLEARED',
] as const;

export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[number];

export const OUTBOX_STATUSES = ['PENDING', 'PROCESSED', 'FAILED'] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

export interface DocumentFileMeta {
  storageKey: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedAt: string;
}

export interface EntityRecord {
  id: string;
  type: EntityType;
  title: string;
  description: string;
  metadata: Record<string, string>;
  file: DocumentFileMeta | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RelationshipRecord {
  id: string;
  type: RelationshipType;
  sourceId: string;
  targetId: string;
  label: string;
  notes: string;
  isDemo: boolean;
  createdAt: string;
}

export interface OutboxEventRecord {
  id: string;
  eventType: OutboxEventType;
  aggregateType: 'ENTITY' | 'RELATIONSHIP' | 'DOCUMENT_FILE' | 'WORKSPACE';
  aggregateId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface GraphProjectionState {
  nodes: Record<
    string,
    { id: string; type: EntityType; title: string; isDemo: boolean; version: number }
  >;
  edges: Record<
    string,
    { id: string; type: RelationshipType; sourceId: string; targetId: string; isDemo: boolean }
  >;
  appliedEventKeys: string[];
  lastSyncedAt: string | null;
}

export interface GraphPayload {
  nodes: EntityRecord[];
  edges: RelationshipRecord[];
  counts: {
    entitiesByType: Record<EntityType, number>;
    relationshipsByType: Record<RelationshipType, number>;
    totalEntities: number;
    totalRelationships: number;
    demoEntities: number;
    userEntities: number;
  };
  projection: {
    nodeCount: number;
    edgeCount: number;
    pendingOutboxEvents: number;
    processedOutboxEvents: number;
    failedOutboxEvents: number;
    lastSyncedAt: string | null;
  };
}

export interface WorkspaceArchitectureSummary {
  schemaVersion: string;
  activeRuntime: {
    apiServer: string;
    operationalStore: string;
    graphProjection: string;
    fileStorage: string;
    outboxProcessor: string;
  };
  metrics: {
    userEntities: number;
    demoEntities: number;
    relationships: number;
    storedFilesCount: number;
    storedFilesBytes: number;
    outboxPending: number;
    outboxProcessed: number;
    outboxFailed: number;
  };
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  timestamp: string;
}

export interface ReadinessCheckItem {
  status: 'ok' | 'degraded' | 'unavailable';
  detail: string;
}

export interface ReadinessResponse {
  status: 'ready' | 'not_ready';
  service: string;
  runtime: string;
  checks: Record<string, ReadinessCheckItem>;
  timestamp: string;
}

export interface ArchitectureComponentStatus {
  layer: string;
  component: string;
  currentState: 'Implemented' | 'Partially Implemented' | 'Planned';
  activeImplementation: string;
  targetStack: string;
  notes: string;
}

export const ARCHITECTURE_ROADMAP: readonly ArchitectureComponentStatus[] = [
  {
    layer: 'Frontend',
    component: 'Graph-first explorer UI',
    currentState: 'Implemented',
    activeImplementation: 'React 19, TypeScript, Vite, Tailwind CSS, Cytoscape.js',
    targetStack: 'React, TypeScript, Vite, Tailwind CSS, Cytoscape.js',
    notes: 'Decoupled from Cypher; consumes typed REST payloads via centralized schema.',
  },
  {
    layer: 'Schema',
    component: 'Centralized graph schema & validation',
    currentState: 'Implemented',
    activeImplementation: 'shared/schema.ts with Zod runtime contracts',
    targetStack: 'Shared OpenAPI contract + Pydantic models',
    notes: 'Single source of truth for entity types, allowed relationships, and UUID validation.',
  },
  {
    layer: 'API & Domain',
    component: 'Modular monolith service & repository layer',
    currentState: 'Partially Implemented',
    activeImplementation: 'Express + TypeScript modular services/repositories',
    targetStack: 'Python, FastAPI, Pydantic, SQLAlchemy',
    notes:
      'Clean repository boundaries established in Node.js preview environment prior to Python/FastAPI port.',
  },
  {
    layer: 'Operational DB',
    component: 'Operational persistence & migrations',
    currentState: 'Partially Implemented',
    activeImplementation:
      'Atomic versioned JSON store with schema migration runner (data/operational.json)',
    targetStack: 'PostgreSQL with Alembic migrations',
    notes:
      'Sandbox lacks PostgreSQL; store implements ACID-style temp-file rename writes and schema version v1.',
  },
  {
    layer: 'Graph DB',
    component: 'Knowledge graph projection',
    currentState: 'Partially Implemented',
    activeImplementation: 'Idempotent in-process graph projection (data/graph-projection.json)',
    targetStack: 'Neo4j Community Edition',
    notes:
      'Updated strictly through transactional outbox event consumption; ready for Neo4j repository swap.',
  },
  {
    layer: 'File Storage',
    component: 'Local filesystem document storage',
    currentState: 'Implemented',
    activeImplementation: 'Path-confined storage adapter (data/files) with SHA-256 checksums',
    targetStack: 'Local filesystem abstraction (swappable object storage)',
    notes:
      'Validates MIME types, size limits, sanitized filenames, and strict base-directory confinement.',
  },
  {
    layer: 'Sync & Messaging',
    component: 'Transactional outbox & idempotent consumer',
    currentState: 'Implemented',
    activeImplementation: 'Persisted outbox queue with idempotency keys & replay endpoint',
    targetStack: 'Transactional outbox + Redis with RQ or Dramatiq',
    notes: 'Every operational mutation writes an outbox event atomically before projection sync.',
  },
  {
    layer: 'Vector Search',
    component: 'Semantic chunk embeddings',
    currentState: 'Planned',
    activeImplementation: 'Not installed (deferred per progressive architecture)',
    targetStack: 'Qdrant vector database',
    notes: 'Will index extracted document chunks without replacing the graph model.',
  },
  {
    layer: 'AI Enrichment',
    component: 'Entity & relationship extraction pipeline',
    currentState: 'Planned',
    activeImplementation: 'Not installed (provider-independent interface planned)',
    targetStack: 'Ollama local models and external API adapters',
    notes: 'AI will propose graph enrichments for review rather than replacing user curation.',
  },
  {
    layer: 'Deployment',
    component: 'Containerized multi-service orchestration',
    currentState: 'Planned',
    activeImplementation: 'Single-process Vite + Express runtime (port 3000)',
    targetStack: 'Docker Compose on Debian Linux',
    notes: 'Target deployment manifest deferred until backend migration phase.',
  },
];

// Allowed upload extensions & max file size (25 MB)
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const ALLOWED_UPLOAD_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.txt',
  '.md',
  '.markdown',
  '.html',
  '.htm',
  '.xlsx',
  '.csv',
  '.pptx',
] as const;

// Zod Validation Schemas
export const UUIDSchema = z.string().uuid('Must be a valid UUID');

export const MetadataMapSchema = z
  .record(z.string().trim().min(1).max(64), z.string().max(1000))
  .default({})
  .refine((obj) => Object.keys(obj).length <= 32, {
    message: 'Maximum of 32 metadata attributes allowed',
  });

export const CreateEntitySchema = z.object({
  type: z.enum(ENTITY_TYPES),
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().max(4000).default(''),
  metadata: MetadataMapSchema.optional().default({}),
});

export type CreateEntityInput = z.infer<typeof CreateEntitySchema>;

export const UpdateEntitySchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty').max(200).optional(),
    description: z.string().trim().max(4000).optional(),
    metadata: MetadataMapSchema.optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined || value.description !== undefined || value.metadata !== undefined,
    { message: 'At least one field must be provided to update' },
  );

export type UpdateEntityInput = z.infer<typeof UpdateEntitySchema>;

export const CreateRelationshipSchema = z
  .object({
    type: z.enum(RELATIONSHIP_TYPES),
    sourceId: UUIDSchema,
    targetId: UUIDSchema,
    label: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(2000).default(''),
  })
  .refine((data) => data.sourceId !== data.targetId, {
    message: 'Self-referential relationships are not permitted',
  });

export type CreateRelationshipInput = z.infer<typeof CreateRelationshipSchema>;

export const UploadDocumentFileSchema = z.object({
  filename: z.string().trim().min(1, 'Filename is required').max(255),
  mimeType: z.string().trim().min(1).max(128).default('application/octet-stream'),
  contentBase64: z.string().min(1, 'File content is required'),
});

export type UploadDocumentFileInput = z.infer<typeof UploadDocumentFileSchema>;

export const SCHEMA_VERSION = '1.0.0';
