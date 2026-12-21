import { z } from 'zod';

/**
 * Centralized KnowledgeGraphor Neo4j Knowledge Graph Schema (Prompt 3).
 *
 * Single source of truth for node labels, relationship catalogue, domain/range
 * validation rules, provenance properties, and Cypher-free REST API payloads.
 *
 * IMPORTANT: The frontend never sees or constructs Cypher queries.
 */

export const KG_NODE_LABELS = [
  'Document',
  'Person',
  'Organization',
  'DocumentType',
  'Concept',
  'Entity',
  'Source',
  'Collection',
  'Evidence',
] as const;

export type KgNodeLabel = (typeof KG_NODE_LABELS)[number];

export interface KgNodeLabelDefinition {
  label: KgNodeLabel;
  pluralLabel: string;
  description: string;
  uniqueProperties: readonly string[];
  indexedProperties: readonly string[];
  color: string;
  surfaceTint: string;
  shape: 'round-rectangle' | 'ellipse' | 'round-hexagon' | 'cut-rectangle' | 'diamond' | 'tag';
}

export const KG_NODE_LABEL_REGISTRY: Record<KgNodeLabel, KgNodeLabelDefinition> = {
  Document: {
    label: 'Document',
    pluralLabel: 'Documents',
    description: 'Managed knowledge artifact synchronized from PostgreSQL operational records.',
    uniqueProperties: ['id'],
    indexedProperties: ['title', 'sha256', 'format', 'processingStatus'],
    color: '#1d4ed8',
    surfaceTint: '#eff6ff',
    shape: 'round-rectangle',
  },
  Person: {
    label: 'Person',
    pluralLabel: 'People',
    description: 'Individual authoring, reviewing, approving, or linked to knowledge.',
    uniqueProperties: ['id'],
    indexedProperties: ['name', 'normalizedName'],
    color: '#0f766e',
    surfaceTint: '#f0fdfa',
    shape: 'ellipse',
  },
  Organization: {
    label: 'Organization',
    pluralLabel: 'Organizations',
    description: 'Company, team, department, or external institution.',
    uniqueProperties: ['id'],
    indexedProperties: ['name', 'normalizedName'],
    color: '#3730a3',
    surfaceTint: '#eef2ff',
    shape: 'round-hexagon',
  },
  DocumentType: {
    label: 'DocumentType',
    pluralLabel: 'Document Types',
    description: 'Controlled classification taxonomy for documents.',
    uniqueProperties: ['id', 'name'],
    indexedProperties: ['name'],
    color: '#92400e',
    surfaceTint: '#fffbeb',
    shape: 'cut-rectangle',
  },
  Concept: {
    label: 'Concept',
    pluralLabel: 'Concepts',
    description: 'Abstract topic, domain term, standard, or methodology.',
    uniqueProperties: ['id'],
    indexedProperties: ['name', 'normalizedName'],
    color: '#6d28d9',
    surfaceTint: '#f5f3ff',
    shape: 'diamond',
  },
  Entity: {
    label: 'Entity',
    pluralLabel: 'Entities',
    description: 'Named domain entity such as a product, regulation, system, or asset.',
    uniqueProperties: ['id'],
    indexedProperties: ['name', 'entityKind'],
    color: '#0369a1',
    surfaceTint: '#f0f9ff',
    shape: 'round-rectangle',
  },
  Source: {
    label: 'Source',
    pluralLabel: 'Sources',
    description: 'Origin channel or ingestion source from which documents are imported.',
    uniqueProperties: ['id', 'sourceKey'],
    indexedProperties: ['name', 'sourceKey'],
    color: '#475569',
    surfaceTint: '#f1f5f9',
    shape: 'tag',
  },
  Collection: {
    label: 'Collection',
    pluralLabel: 'Collections',
    description: 'Curated logical grouping organizing documents across the workspace.',
    uniqueProperties: ['id', 'name'],
    indexedProperties: ['name'],
    color: '#0e7490',
    surfaceTint: '#ecfeff',
    shape: 'round-rectangle',
  },
  Evidence: {
    label: 'Evidence',
    pluralLabel: 'Evidence',
    description: 'Verifiable document chunk, page, or section snippet backing a claim or edge.',
    uniqueProperties: ['id'],
    indexedProperties: ['documentId', 'versionId', 'referenceLabel'],
    color: '#64748b',
    surfaceTint: '#f8fafc',
    shape: 'cut-rectangle',
  },
};

export const KG_RELATIONSHIP_CATEGORIES = ['Person', 'Document', 'Knowledge'] as const;
export type KgRelationshipCategory = (typeof KG_RELATIONSHIP_CATEGORIES)[number];

/**
 * Canonical deduplicated relationship types covering Person, Document, and Knowledge catalogues.
 */
export const KG_RELATIONSHIP_TYPES = [
  // Person
  'AUTHORED',
  'REVIEWED',
  'APPROVED',
  'MEMBER_OF',
  'EXPERT_IN',
  // Document
  'HAS_TYPE',
  'MENTIONS',
  'DEFINES',
  'REFERENCES',
  'DERIVED_FROM',
  'VERSION_OF',
  'REPLACES',
  'DUPLICATE_OF',
  'RELATED_TO',
  'IMPORTED_FROM',
  'IN_COLLECTION',
  'HAS_EVIDENCE',
  // Knowledge
  'PART_OF',
  'DEPENDS_ON',
  'SAME_AS',
  'SUPPORTS',
  'IDENTIFIES',
] as const;

export type KgRelationshipType = (typeof KG_RELATIONSHIP_TYPES)[number];

export interface KgRelationshipTypeDefinition {
  type: KgRelationshipType;
  categories: readonly KgRelationshipCategory[];
  label: string;
  description: string;
  allowedSources: readonly KgNodeLabel[];
  allowedTargets: readonly KgNodeLabel[];
  color: string;
  lineStyle: 'solid' | 'dashed' | 'dotted';
}

export const KG_RELATIONSHIP_CATALOGUE: Record<KgRelationshipType, KgRelationshipTypeDefinition> = {
  // Person relationships
  AUTHORED: {
    type: 'AUTHORED',
    categories: ['Person'],
    label: 'Authored',
    description: 'Credits a person as an author of a document.',
    allowedSources: ['Person'],
    allowedTargets: ['Document'],
    color: '#0f766e',
    lineStyle: 'solid',
  },
  REVIEWED: {
    type: 'REVIEWED',
    categories: ['Person'],
    label: 'Reviewed',
    description: 'Records that a person reviewed a document.',
    allowedSources: ['Person'],
    allowedTargets: ['Document'],
    color: '#0d9488',
    lineStyle: 'dashed',
  },
  APPROVED: {
    type: 'APPROVED',
    categories: ['Person'],
    label: 'Approved',
    description: 'Records formal approval of a document by a person.',
    allowedSources: ['Person'],
    allowedTargets: ['Document'],
    color: '#047857',
    lineStyle: 'solid',
  },
  MEMBER_OF: {
    type: 'MEMBER_OF',
    categories: ['Person'],
    label: 'Member of',
    description: 'Links a person to an organization they belong to.',
    allowedSources: ['Person'],
    allowedTargets: ['Organization'],
    color: '#3730a3',
    lineStyle: 'solid',
  },
  EXPERT_IN: {
    type: 'EXPERT_IN',
    categories: ['Person'],
    label: 'Expert in',
    description: 'Connects a person to a concept or domain entity of expertise.',
    allowedSources: ['Person'],
    allowedTargets: ['Concept', 'Entity'],
    color: '#6d28d9',
    lineStyle: 'dotted',
  },

  // Document relationships
  HAS_TYPE: {
    type: 'HAS_TYPE',
    categories: ['Document'],
    label: 'Has type',
    description: 'Classifies a document with a canonical DocumentType.',
    allowedSources: ['Document'],
    allowedTargets: ['DocumentType'],
    color: '#92400e',
    lineStyle: 'solid',
  },
  MENTIONS: {
    type: 'MENTIONS',
    categories: ['Document'],
    label: 'Mentions',
    description: 'Indicates that a document mentions a person, organization, concept, or entity.',
    allowedSources: ['Document', 'Evidence'],
    allowedTargets: ['Person', 'Organization', 'Concept', 'Entity', 'Document'],
    color: '#6d28d9',
    lineStyle: 'dashed',
  },
  DEFINES: {
    type: 'DEFINES',
    categories: ['Document'],
    label: 'Defines',
    description: 'Indicates that a document formally defines a concept or entity.',
    allowedSources: ['Document', 'Evidence'],
    allowedTargets: ['Concept', 'Entity'],
    color: '#4f46e5',
    lineStyle: 'solid',
  },
  REFERENCES: {
    type: 'REFERENCES',
    categories: ['Document'],
    label: 'References',
    description: 'Links a document citing another document or external source.',
    allowedSources: ['Document', 'Evidence'],
    allowedTargets: ['Document', 'Source'],
    color: '#1d4ed8',
    lineStyle: 'solid',
  },
  DERIVED_FROM: {
    type: 'DERIVED_FROM',
    categories: ['Document'],
    label: 'Derived from',
    description: 'Records lineage from a source document or upstream artifact.',
    allowedSources: ['Document', 'Evidence', 'Concept', 'Entity'],
    allowedTargets: ['Document', 'Source', 'Evidence'],
    color: '#0369a1',
    lineStyle: 'solid',
  },
  VERSION_OF: {
    type: 'VERSION_OF',
    categories: ['Document'],
    label: 'Version of',
    description: 'Links a document version snapshot or revision to its parent document.',
    allowedSources: ['Document'],
    allowedTargets: ['Document'],
    color: '#2563eb',
    lineStyle: 'dashed',
  },
  REPLACES: {
    type: 'REPLACES',
    categories: ['Document'],
    label: 'Replaces',
    description: 'Indicates a newer document supersedes an earlier one.',
    allowedSources: ['Document'],
    allowedTargets: ['Document'],
    color: '#b45309',
    lineStyle: 'solid',
  },
  DUPLICATE_OF: {
    type: 'DUPLICATE_OF',
    categories: ['Document'],
    label: 'Duplicate of',
    description: 'Flags an exact or confirmed duplicate document.',
    allowedSources: ['Document'],
    allowedTargets: ['Document'],
    color: '#dc2626',
    lineStyle: 'dotted',
  },
  RELATED_TO: {
    type: 'RELATED_TO',
    categories: ['Document', 'Knowledge'],
    label: 'Related to',
    description: 'General typed association across documents and knowledge nodes.',
    allowedSources: KG_NODE_LABELS,
    allowedTargets: KG_NODE_LABELS,
    color: '#64748b',
    lineStyle: 'dashed',
  },
  IMPORTED_FROM: {
    type: 'IMPORTED_FROM',
    categories: ['Document'],
    label: 'Imported from',
    description: 'Tracks the ingestion source channel for a document.',
    allowedSources: ['Document'],
    allowedTargets: ['Source'],
    color: '#475569',
    lineStyle: 'dotted',
  },
  IN_COLLECTION: {
    type: 'IN_COLLECTION',
    categories: ['Document'],
    label: 'In collection',
    description: 'Assigns a document to a curated Collection.',
    allowedSources: ['Document'],
    allowedTargets: ['Collection'],
    color: '#0e7490',
    lineStyle: 'solid',
  },
  HAS_EVIDENCE: {
    type: 'HAS_EVIDENCE',
    categories: ['Document'],
    label: 'Has evidence',
    description: 'Connects a document to its extracted Evidence chunk nodes.',
    allowedSources: ['Document'],
    allowedTargets: ['Evidence'],
    color: '#64748b',
    lineStyle: 'solid',
  },

  // Knowledge relationships
  PART_OF: {
    type: 'PART_OF',
    categories: ['Knowledge'],
    label: 'Part of',
    description: 'Expresses hierarchical composition or containment.',
    allowedSources: ['Concept', 'Entity', 'Organization', 'Evidence', 'Collection', 'Document'],
    allowedTargets: ['Concept', 'Entity', 'Organization', 'Document', 'Collection'],
    color: '#3730a3',
    lineStyle: 'solid',
  },
  DEPENDS_ON: {
    type: 'DEPENDS_ON',
    categories: ['Knowledge'],
    label: 'Depends on',
    description: 'Records a structural, policy, or technical dependency.',
    allowedSources: ['Document', 'Concept', 'Entity', 'Organization'],
    allowedTargets: ['Document', 'Concept', 'Entity', 'Organization', 'Source'],
    color: '#b45309',
    lineStyle: 'dashed',
  },
  SAME_AS: {
    type: 'SAME_AS',
    categories: ['Knowledge'],
    label: 'Same as',
    description: 'Equivalence link between two deduplicated knowledge nodes.',
    allowedSources: ['Person', 'Organization', 'Concept', 'Entity', 'DocumentType', 'Source'],
    allowedTargets: ['Person', 'Organization', 'Concept', 'Entity', 'DocumentType', 'Source'],
    color: '#0284c7',
    lineStyle: 'dotted',
  },
  SUPPORTS: {
    type: 'SUPPORTS',
    categories: ['Knowledge'],
    label: 'Supports',
    description: 'Connects evidence or documents supporting a concept, entity, or claim.',
    allowedSources: ['Evidence', 'Document', 'Concept', 'Entity'],
    allowedTargets: ['Concept', 'Entity', 'Document'],
    color: '#059669',
    lineStyle: 'solid',
  },
  IDENTIFIES: {
    type: 'IDENTIFIES',
    categories: ['Knowledge'],
    label: 'Identifies',
    description: 'Links evidence or sources that pinpoint a specific entity or person.',
    allowedSources: ['Evidence', 'Document', 'Source'],
    allowedTargets: ['Person', 'Organization', 'Concept', 'Entity'],
    color: '#0369a1',
    lineStyle: 'dashed',
  },
};

export function isKgNodeLabel(value: string): value is KgNodeLabel {
  return (KG_NODE_LABELS as readonly string[]).includes(value);
}

export function isKgRelationshipType(value: string): value is KgRelationshipType {
  return (KG_RELATIONSHIP_TYPES as readonly string[]).includes(value);
}

export function isKgRelationshipAllowed(
  relationshipType: KgRelationshipType,
  sourceLabel: KgNodeLabel,
  targetLabel: KgNodeLabel,
): boolean {
  const def = KG_RELATIONSHIP_CATALOGUE[relationshipType];
  return def.allowedSources.includes(sourceLabel) && def.allowedTargets.includes(targetLabel);
}

export function getAllowedKgRelationships(
  sourceLabel: KgNodeLabel,
  targetLabel?: KgNodeLabel,
): KgRelationshipTypeDefinition[] {
  return KG_RELATIONSHIP_TYPES.map((type) => KG_RELATIONSHIP_CATALOGUE[type]).filter((def) => {
    const sourceOk = def.allowedSources.includes(sourceLabel);
    if (!targetLabel) return sourceOk;
    return sourceOk && def.allowedTargets.includes(targetLabel);
  });
}

// Provenance enums
export const KG_ORIGINS = ['MANUAL', 'METADATA', 'RULE', 'AI'] as const;
export type KgOrigin = (typeof KG_ORIGINS)[number];

export const KG_EDGE_STATUSES = ['PROPOSED', 'VALIDATED', 'REJECTED'] as const;
export type KgEdgeStatus = (typeof KG_EDGE_STATUSES)[number];

export interface KgNodeRecord {
  id: string;
  label: KgNodeLabel;
  displayName: string;
  properties: Record<string, string | number | boolean | null | string[]>;
  managedBySync: boolean;
  externalRefId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KgRelationshipRecord {
  id: string;
  type: KgRelationshipType;
  sourceId: string;
  targetId: string;
  origin: KgOrigin;
  confidence: number;
  status: KgEdgeStatus;
  evidenceIds: string[];
  notes: string;
  managedBySync: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface KgMigrationRecord {
  version: number;
  name: string;
  appliedAt: string;
}

export interface KgGraphResponse {
  nodes: KgNodeRecord[];
  edges: KgRelationshipRecord[];
  counts: {
    nodesByLabel: Record<KgNodeLabel, number>;
    edgesByType: Record<KgRelationshipType, number>;
    edgesByOrigin: Record<KgOrigin, number>;
    edgesByStatus: Record<KgEdgeStatus, number>;
    totalNodes: number;
    totalEdges: number;
  };
  schemaVersion: number;
  truncated: boolean;
  totalMatchingNodes?: number;
  offset?: number;
}

export interface KgNeighborhoodResponse {
  centerNodeId: string;
  depth: number;
  direction: 'in' | 'out' | 'both';
  nodes: KgNodeRecord[];
  edges: KgRelationshipRecord[];
}

export interface KgPathResult {
  nodes: KgNodeRecord[];
  edges: KgRelationshipRecord[];
  length: number;
}

export interface KgPathResponse {
  sourceId: string;
  targetId: string;
  found: boolean;
  paths: KgPathResult[];
}

export const KG_SYNC_EVENT_TYPES = [
  'DOCUMENT_UPSERTED',
  'DOCUMENT_EXTRACTED',
  'DOCUMENT_METADATA_UPDATED',
  'DOCUMENT_VERSION_CREATED',
  'DOCUMENT_DUPLICATE_LINKED',
  'DOCUMENT_DELETED',
  'COLLECTION_UPSERTED',
  'COLLECTION_DELETED',
  'DOCUMENT_TYPE_UPSERTED',
  'DOCUMENT_TYPE_DELETED',
] as const;

export type KgSyncEventType = (typeof KG_SYNC_EVENT_TYPES)[number];

export const KG_SYNC_STATUSES = ['PENDING', 'PROCESSED', 'FAILED'] as const;
export type KgSyncStatus = (typeof KG_SYNC_STATUSES)[number];

export interface KgOutboxEventRecord {
  id: string;
  eventType: KgSyncEventType;
  aggregateType: 'DOCUMENT' | 'COLLECTION' | 'DOCUMENT_TYPE';
  aggregateId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: KgSyncStatus;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  nextRetryAt: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface KgSyncLogRecord {
  id: string;
  eventId: string | null;
  operation: string;
  level: 'INFO' | 'WARNING' | 'ERROR';
  message: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface KgReconciliationReport {
  startedAt: string;
  completedAt: string;
  checkedDocuments: number;
  checkedCollections: number;
  checkedDocumentTypes: number;
  upsertedNodes: number;
  removedOrphanNodes: number;
  upsertedEdges: number;
  removedOrphanEdges: number;
  driftDetected: boolean;
  issues: string[];
}

export interface KgStatusResponse {
  backend: 'neo4j' | 'embedded-preview-graph';
  schemaVersion: number;
  appliedMigrations: KgMigrationRecord[];
  constraintsCount: number;
  indexesCount: number;
  nodeCount: number;
  edgeCount: number;
  outbox: {
    pending: number;
    processed: number;
    failed: number;
  };
  recentErrors: KgSyncLogRecord[];
}

// Zod validation schemas
export const KgUuidSchema = z.string().uuid('Must be a valid UUID');

export const KgPropertyValueSchema = z.union([
  z.string().max(4000),
  z.number().finite(),
  z.boolean(),
  z.null(),
  z.array(z.string().max(200)).max(64),
]);

export const KgPropertiesSchema = z
  .record(z.string().trim().min(1).max(64), KgPropertyValueSchema)
  .default({})
  .refine((obj) => Object.keys(obj).length <= 48, {
    message: 'Maximum of 48 node properties allowed',
  });

export const CreateKgNodeSchema = z.object({
  id: KgUuidSchema.optional(),
  label: z.enum(KG_NODE_LABELS),
  displayName: z.string().trim().min(1, 'Display name is required').max(240),
  properties: KgPropertiesSchema.optional().default({}),
});

export type CreateKgNodeInput = z.infer<typeof CreateKgNodeSchema>;

export const UpdateKgNodeSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Display name cannot be empty').max(240).optional(),
    properties: KgPropertiesSchema.optional(),
  })
  .refine((v) => v.displayName !== undefined || v.properties !== undefined, {
    message: 'At least one field must be provided to update',
  });

export type UpdateKgNodeInput = z.infer<typeof UpdateKgNodeSchema>;

export const CreateKgRelationshipSchema = z
  .object({
    id: KgUuidSchema.optional(),
    type: z.enum(KG_RELATIONSHIP_TYPES),
    sourceId: KgUuidSchema,
    targetId: KgUuidSchema,
    origin: z.enum(KG_ORIGINS).default('MANUAL'),
    confidence: z.number().min(0).max(1).default(1),
    status: z.enum(KG_EDGE_STATUSES).default('VALIDATED'),
    evidenceIds: z.array(KgUuidSchema).max(32).default([]),
    notes: z.string().trim().max(2000).default(''),
  })
  .refine((d) => d.sourceId !== d.targetId, {
    message: 'Self-referential relationships are not permitted',
  });

export type CreateKgRelationshipInput = z.infer<typeof CreateKgRelationshipSchema>;

export const UpdateKgRelationshipSchema = z
  .object({
    origin: z.enum(KG_ORIGINS).optional(),
    confidence: z.number().min(0).max(1).optional(),
    status: z.enum(KG_EDGE_STATUSES).optional(),
    evidenceIds: z.array(KgUuidSchema).max(32).optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine(
    (v) =>
      v.origin !== undefined ||
      v.confidence !== undefined ||
      v.status !== undefined ||
      v.evidenceIds !== undefined ||
      v.notes !== undefined,
    { message: 'At least one provenance field must be provided to update' },
  );

export type UpdateKgRelationshipInput = z.infer<typeof UpdateKgRelationshipSchema>;

export const KG_SCHEMA_VERSION = 2;
