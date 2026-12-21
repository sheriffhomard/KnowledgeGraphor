import { z } from 'zod';
import {
  KG_EDGE_STATUSES,
  KG_NODE_LABELS,
  KG_ORIGINS,
  KG_RELATIONSHIP_TYPES,
  KgUuidSchema,
  type KgEdgeStatus,
  type KgNodeLabel,
  type KgNodeRecord,
  type KgOrigin,
  type KgRelationshipRecord,
  type KgRelationshipType,
} from './graphSchema.ts';

/**
 * Graph-First UI Specialized Views, Filter Facets, Saved Views & Node Details
 * contracts (Prompt 4). Completely independent of Neo4j / Cypher internals.
 */

export const GRAPH_VIEW_MODES = [
  'global',
  'document',
  'author',
  'organization',
  'document-type',
  'concept',
  'provenance',
] as const;

export type GraphViewMode = (typeof GRAPH_VIEW_MODES)[number];

export interface GraphViewDefinition {
  mode: GraphViewMode;
  label: string;
  shortLabel: string;
  description: string;
  defaultLabels: readonly KgNodeLabel[];
  defaultRelationshipTypes: readonly KgRelationshipType[];
  defaultLayout: 'cose' | 'concentric' | 'breadthfirst' | 'grid' | 'circle';
  focusLabels: readonly KgNodeLabel[];
}

export const GRAPH_VIEW_REGISTRY: Record<GraphViewMode, GraphViewDefinition> = {
  global: {
    mode: 'global',
    label: 'Global Graph',
    shortLabel: 'Global',
    description: 'Unified view across all knowledge labels and relationships.',
    defaultLabels: KG_NODE_LABELS,
    defaultRelationshipTypes: KG_RELATIONSHIP_TYPES,
    defaultLayout: 'cose',
    focusLabels: KG_NODE_LABELS,
  },
  document: {
    mode: 'document',
    label: 'Document Graph',
    shortLabel: 'Documents',
    description:
      'Documents connected to authors, types, collections, concepts, sources, and duplicates.',
    defaultLabels: [
      'Document',
      'Person',
      'DocumentType',
      'Concept',
      'Source',
      'Collection',
      'Evidence',
    ],
    defaultRelationshipTypes: [
      'AUTHORED',
      'REVIEWED',
      'APPROVED',
      'HAS_TYPE',
      'MENTIONS',
      'DEFINES',
      'REFERENCES',
      'DERIVED_FROM',
      'VERSION_OF',
      'REPLACES',
      'DUPLICATE_OF',
      'IN_COLLECTION',
      'IMPORTED_FROM',
      'HAS_EVIDENCE',
      'RELATED_TO',
    ],
    defaultLayout: 'cose',
    focusLabels: ['Document'],
  },
  author: {
    mode: 'author',
    label: 'Author Graph',
    shortLabel: 'Authors',
    description: 'People, authorship, reviews, approvals, organizations, and areas of expertise.',
    defaultLabels: ['Person', 'Organization', 'Document', 'Concept', 'Entity'],
    defaultRelationshipTypes: [
      'AUTHORED',
      'REVIEWED',
      'APPROVED',
      'MEMBER_OF',
      'EXPERT_IN',
      'MENTIONS',
      'RELATED_TO',
    ],
    defaultLayout: 'concentric',
    focusLabels: ['Person'],
  },
  organization: {
    mode: 'organization',
    label: 'Organization Graph',
    shortLabel: 'Organizations',
    description: 'Organizations, members, linked documents, concepts, and entities.',
    defaultLabels: ['Organization', 'Person', 'Document', 'Concept', 'Entity'],
    defaultRelationshipTypes: [
      'MEMBER_OF',
      'AUTHORED',
      'PART_OF',
      'DEPENDS_ON',
      'MENTIONS',
      'RELATED_TO',
      'SAME_AS',
    ],
    defaultLayout: 'cose',
    focusLabels: ['Organization'],
  },
  'document-type': {
    mode: 'document-type',
    label: 'Document Type Graph',
    shortLabel: 'Doc Types',
    description: 'Classification taxonomy linking document types to documents and collections.',
    defaultLabels: ['DocumentType', 'Document', 'Collection', 'Person'],
    defaultRelationshipTypes: ['HAS_TYPE', 'IN_COLLECTION', 'AUTHORED', 'REPLACES', 'VERSION_OF'],
    defaultLayout: 'breadthfirst',
    focusLabels: ['DocumentType'],
  },
  concept: {
    mode: 'concept',
    label: 'Concept Graph',
    shortLabel: 'Concepts',
    description: 'Concepts, domain entities, supporting evidence, definitions, and experts.',
    defaultLabels: ['Concept', 'Entity', 'Document', 'Evidence', 'Person'],
    defaultRelationshipTypes: [
      'DEFINES',
      'MENTIONS',
      'SUPPORTS',
      'PART_OF',
      'DEPENDS_ON',
      'SAME_AS',
      'IDENTIFIES',
      'EXPERT_IN',
      'RELATED_TO',
    ],
    defaultLayout: 'cose',
    focusLabels: ['Concept', 'Entity'],
  },
  provenance: {
    mode: 'provenance',
    label: 'Source & Provenance Graph',
    shortLabel: 'Provenance',
    description:
      'Ingestion sources, lineage, derived artifacts, versions, duplicates, and evidence.',
    defaultLabels: ['Source', 'Document', 'Evidence', 'Collection', 'DocumentType'],
    defaultRelationshipTypes: [
      'IMPORTED_FROM',
      'DERIVED_FROM',
      'HAS_EVIDENCE',
      'REFERENCES',
      'VERSION_OF',
      'REPLACES',
      'DUPLICATE_OF',
      'SUPPORTS',
      'IDENTIFIES',
    ],
    defaultLayout: 'breadthfirst',
    focusLabels: ['Source', 'Evidence'],
  },
};

export function getSpecializedViewForLabel(label: KgNodeLabel): GraphViewMode {
  switch (label) {
    case 'Document':
      return 'document';
    case 'Person':
      return 'author';
    case 'Organization':
      return 'organization';
    case 'DocumentType':
      return 'document-type';
    case 'Concept':
    case 'Entity':
      return 'concept';
    case 'Source':
    case 'Evidence':
      return 'provenance';
    case 'Collection':
      return 'document';
  }
}

export interface GraphFilterState {
  viewMode: GraphViewMode;
  labels: KgNodeLabel[];
  relationshipTypes: KgRelationshipType[];
  origins: KgOrigin[];
  statuses: KgEdgeStatus[];
  minConfidence: number;
  authorId: string | null;
  documentTypeId: string | null;
  query: string;
  depth: number;
  limit: number;
  offset: number;
  focusNodeId: string | null;
}

export interface SavedGraphViewRecord {
  id: string;
  name: string;
  description: string;
  layoutName: 'cose' | 'concentric' | 'breadthfirst' | 'grid' | 'circle';
  filters: GraphFilterState;
  createdAt: string;
  updatedAt: string;
}

export interface GraphFacetsResponse {
  authors: Array<{ id: string; name: string; documentCount: number }>;
  documentTypes: Array<{ id: string; name: string; documentCount: number }>;
}

export interface ConnectedNodeSummary {
  node: KgNodeRecord;
  edge: KgRelationshipRecord;
  direction: 'in' | 'out';
}

export interface NodeDetailsResponse {
  node: KgNodeRecord;
  recommendedView: GraphViewMode;
  totalConnections: number;
  connections: ConnectedNodeSummary[];
  grouped: {
    authors: ConnectedNodeSummary[];
    reviewers: ConnectedNodeSummary[];
    approvers: ConnectedNodeSummary[];
    organizations: ConnectedNodeSummary[];
    documentTypes: ConnectedNodeSummary[];
    collections: ConnectedNodeSummary[];
    sources: ConnectedNodeSummary[];
    concepts: ConnectedNodeSummary[];
    entities: ConnectedNodeSummary[];
    evidence: ConnectedNodeSummary[];
    relatedDocuments: ConnectedNodeSummary[];
    authoredDocuments: ConnectedNodeSummary[];
    expertise: ConnectedNodeSummary[];
    other: ConnectedNodeSummary[];
  };
  documentRecord: {
    id: string;
    originalFilename: string;
    format: string;
    sizeBytes: number;
    sha256: string;
    processingStatus: string;
    currentVersionNumber: number;
    detectedLanguage: string;
    extractedTextPreview: string;
    description: string;
    tags: string[];
    chunkCount: number;
    ocrRequired: boolean;
  } | null;
}

export const GraphFilterStateSchema = z.object({
  viewMode: z.enum(GRAPH_VIEW_MODES).default('global'),
  labels: z.array(z.enum(KG_NODE_LABELS)).default([...KG_NODE_LABELS]),
  relationshipTypes: z.array(z.enum(KG_RELATIONSHIP_TYPES)).default([...KG_RELATIONSHIP_TYPES]),
  origins: z.array(z.enum(KG_ORIGINS)).default([...KG_ORIGINS]),
  statuses: z.array(z.enum(KG_EDGE_STATUSES)).default([...KG_EDGE_STATUSES]),
  minConfidence: z.number().min(0).max(1).default(0),
  authorId: KgUuidSchema.nullable().default(null),
  documentTypeId: KgUuidSchema.nullable().default(null),
  query: z.string().max(200).default(''),
  depth: z.number().int().min(1).max(4).default(2),
  limit: z.number().int().min(1).max(500).default(100),
  offset: z.number().int().min(0).default(0),
  focusNodeId: KgUuidSchema.nullable().default(null),
});

export const CreateSavedGraphViewSchema = z.object({
  name: z.string().trim().min(1, 'View name is required').max(80),
  description: z.string().trim().max(300).default(''),
  layoutName: z.enum(['cose', 'concentric', 'breadthfirst', 'grid', 'circle']).default('cose'),
  filters: GraphFilterStateSchema,
});

export type CreateSavedGraphViewInput = z.infer<typeof CreateSavedGraphViewSchema>;
