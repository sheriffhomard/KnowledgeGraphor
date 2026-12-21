import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  KG_EDGE_STATUSES,
  KG_NODE_LABELS,
  KG_ORIGINS,
  KG_RELATIONSHIP_TYPES,
  KG_SCHEMA_VERSION,
  isKgRelationshipAllowed,
  type KgEdgeStatus,
  type KgGraphResponse,
  type KgMigrationRecord,
  type KgNeighborhoodResponse,
  type KgNodeLabel,
  type KgNodeRecord,
  type KgOrigin,
  type KgPathResponse,
  type KgPathResult,
  type KgRelationshipRecord,
  type KgRelationshipType,
} from '../../shared/graphSchema.ts';
import {
  getSpecializedViewForLabel,
  type ConnectedNodeSummary,
  type GraphFacetsResponse,
  type NodeDetailsResponse,
} from '../../shared/graphViews.ts';
import { ConflictError, NotFoundError, ValidationError } from '../errors.ts';

/**
 * Knowledge Graph Repository.
 *
 * Implements the exact Neo4j contract (9 labels, 22 relationship types,
 * uniqueness constraints, versioned graph migrations, provenance properties,
 * neighborhood & path traversal, safe deletion) with atomic disk persistence
 * for the Node.js preview runtime.
 */

export interface GraphConstraintMeta {
  name: string;
  label: KgNodeLabel;
  property: string;
  kind: 'UNIQUE';
}

export interface GraphIndexMeta {
  name: string;
  target: 'NODE' | 'RELATIONSHIP';
  labelOrType: string;
  properties: string[];
}

export interface PersistedGraphState {
  schemaVersion: number;
  appliedMigrations: KgMigrationRecord[];
  constraints: GraphConstraintMeta[];
  indexes: GraphIndexMeta[];
  nodes: KgNodeRecord[];
  edges: KgRelationshipRecord[];
}

const MIGRATION_0001_CONSTRAINTS: GraphConstraintMeta[] = [
  ...KG_NODE_LABELS.map((label) => ({
    name: `uq_${label.toLowerCase()}_id`,
    label,
    property: 'id',
    kind: 'UNIQUE' as const,
  })),
  { name: 'uq_documenttype_name', label: 'DocumentType', property: 'name', kind: 'UNIQUE' },
  { name: 'uq_collection_name', label: 'Collection', property: 'name', kind: 'UNIQUE' },
  { name: 'uq_source_source_key', label: 'Source', property: 'sourceKey', kind: 'UNIQUE' },
];

const MIGRATION_0001_INDEXES: GraphIndexMeta[] = [
  {
    name: 'ix_document_sha256',
    target: 'NODE',
    labelOrType: 'Document',
    properties: ['sha256'],
  },
  {
    name: 'ix_document_title',
    target: 'NODE',
    labelOrType: 'Document',
    properties: ['title'],
  },
  {
    name: 'ix_person_normalized_name',
    target: 'NODE',
    labelOrType: 'Person',
    properties: ['normalizedName'],
  },
  {
    name: 'ix_organization_normalized_name',
    target: 'NODE',
    labelOrType: 'Organization',
    properties: ['normalizedName'],
  },
  {
    name: 'ix_concept_normalized_name',
    target: 'NODE',
    labelOrType: 'Concept',
    properties: ['normalizedName'],
  },
  {
    name: 'ix_entity_name',
    target: 'NODE',
    labelOrType: 'Entity',
    properties: ['name'],
  },
  {
    name: 'ix_evidence_document_id',
    target: 'NODE',
    labelOrType: 'Evidence',
    properties: ['documentId'],
  },
];

const MIGRATION_0002_INDEXES: GraphIndexMeta[] = [
  {
    name: 'ix_document_format_status',
    target: 'NODE',
    labelOrType: 'Document',
    properties: ['format', 'processingStatus'],
  },
  {
    name: 'ix_rel_provenance_status',
    target: 'RELATIONSHIP',
    labelOrType: '*',
    properties: ['status', 'origin', 'confidence'],
  },
];

function createEmptyState(): PersistedGraphState {
  return runGraphMigrations({
    schemaVersion: 0,
    appliedMigrations: [],
    constraints: [],
    indexes: [],
    nodes: [],
    edges: [],
  });
}

export function runGraphMigrations(raw: Partial<PersistedGraphState>): PersistedGraphState {
  const state: PersistedGraphState = {
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0,
    appliedMigrations: Array.isArray(raw.appliedMigrations) ? [...raw.appliedMigrations] : [],
    constraints: Array.isArray(raw.constraints) ? [...raw.constraints] : [],
    indexes: Array.isArray(raw.indexes) ? [...raw.indexes] : [],
    nodes: Array.isArray(raw.nodes) ? [...raw.nodes] : [],
    edges: Array.isArray(raw.edges) ? [...raw.edges] : [],
  };

  const now = new Date().toISOString();

  if (state.schemaVersion < 1) {
    state.constraints = [...MIGRATION_0001_CONSTRAINTS];
    state.indexes = [...MIGRATION_0001_INDEXES];
    state.schemaVersion = 1;
    state.appliedMigrations.push({
      version: 1,
      name: '0001_initial_constraints_and_indexes',
      appliedAt: now,
    });
  }

  if (state.schemaVersion < 2) {
    const existingIndexNames = new Set(state.indexes.map((i) => i.name));
    for (const idx of MIGRATION_0002_INDEXES) {
      if (!existingIndexNames.has(idx.name)) {
        state.indexes.push({ ...idx });
      }
    }
    state.schemaVersion = KG_SCHEMA_VERSION;
    state.appliedMigrations.push({
      version: 2,
      name: '0002_provenance_and_query_indexes',
      appliedAt: now,
    });
  }

  return state;
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

export class GraphRepository {
  private readonly filePath: string;
  private state: PersistedGraphState;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    this.state = this.loadAndMigrate();
  }

  private loadAndMigrate(): PersistedGraphState {
    if (!fs.existsSync(this.filePath)) {
      const fresh = createEmptyState();
      this.persistAtomic(fresh);
      return fresh;
    }
    const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<PersistedGraphState>;
    const previous = raw.schemaVersion ?? 0;
    const migrated = runGraphMigrations(raw);
    if (previous !== migrated.schemaVersion) {
      this.persistAtomic(migrated);
    }
    return migrated;
  }

  private persistAtomic(next: PersistedGraphState): void {
    const dir = path.dirname(this.filePath);
    const tmp = path.join(dir, `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }

  public snapshot(): PersistedGraphState {
    return structuredClone(this.state);
  }

  public transact<T>(mutator: (draft: PersistedGraphState) => T): T {
    const working = this.snapshot();
    const result = mutator(working);
    this.persistAtomic(working);
    this.state = working;
    return result;
  }

  private enforceNodeConstraints(
    draft: PersistedGraphState,
    candidate: { id: string; label: KgNodeLabel; properties: Record<string, unknown> },
    ignoreId?: string,
  ): void {
    const idCollision = draft.nodes.find((n) => n.id === candidate.id && n.id !== ignoreId);
    if (idCollision) {
      throw new ConflictError(`Node uniqueness constraint violated on id "${candidate.id}"`);
    }

    for (const constraint of draft.constraints) {
      if (constraint.property === 'id' || constraint.label !== candidate.label) continue;
      const candidateVal = candidate.properties[constraint.property];
      if (candidateVal === undefined || candidateVal === null || candidateVal === '') continue;
      const normalized = normalizeText(candidateVal);
      const conflict = draft.nodes.find(
        (n) =>
          n.id !== ignoreId &&
          n.label === candidate.label &&
          normalizeText(n.properties[constraint.property]) === normalized,
      );
      if (conflict) {
        throw new ConflictError(
          `Constraint ${constraint.name} violated: ${candidate.label}.${constraint.property}="${String(candidateVal)}" already exists`,
        );
      }
    }
  }

  public createNode(input: {
    id?: string;
    label: KgNodeLabel;
    displayName: string;
    properties?: Record<string, string | number | boolean | null | string[]>;
    managedBySync?: boolean;
    externalRefId?: string | null;
  }): KgNodeRecord {
    return this.transact((draft) => {
      const id = input.id ?? crypto.randomUUID();
      const props = { ...(input.properties ?? {}) };
      this.enforceNodeConstraints(draft, { id, label: input.label, properties: props });

      const now = new Date().toISOString();
      const record: KgNodeRecord = {
        id,
        label: input.label,
        displayName: input.displayName.trim(),
        properties: props,
        managedBySync: Boolean(input.managedBySync),
        externalRefId: input.externalRefId ?? null,
        createdAt: now,
        updatedAt: now,
      };
      draft.nodes.push(record);
      return structuredClone(record);
    });
  }

  public upsertNode(input: {
    id: string;
    label: KgNodeLabel;
    displayName: string;
    properties?: Record<string, string | number | boolean | null | string[]>;
    managedBySync?: boolean;
    externalRefId?: string | null;
  }): { node: KgNodeRecord; created: boolean } {
    return this.transact((draft) => {
      const existing = draft.nodes.find((n) => n.id === input.id);
      const now = new Date().toISOString();
      const nextProps = {
        ...(existing?.properties ?? {}),
        ...(input.properties ?? {}),
      };
      this.enforceNodeConstraints(
        draft,
        { id: input.id, label: input.label, properties: nextProps },
        existing?.id,
      );

      if (existing) {
        if (existing.label !== input.label) {
          throw new ConflictError(
            `Cannot change node ${input.id} label from ${existing.label} to ${input.label}`,
          );
        }
        existing.displayName = input.displayName.trim();
        existing.properties = nextProps;
        if (input.managedBySync !== undefined) existing.managedBySync = input.managedBySync;
        if (input.externalRefId !== undefined) existing.externalRefId = input.externalRefId;
        existing.updatedAt = now;
        return { node: structuredClone(existing), created: false };
      }

      const created: KgNodeRecord = {
        id: input.id,
        label: input.label,
        displayName: input.displayName.trim(),
        properties: nextProps,
        managedBySync: Boolean(input.managedBySync),
        externalRefId: input.externalRefId ?? null,
        createdAt: now,
        updatedAt: now,
      };
      draft.nodes.push(created);
      return { node: structuredClone(created), created: true };
    });
  }

  public updateNode(
    id: string,
    patch: {
      displayName?: string;
      properties?: Record<string, string | number | boolean | null | string[]>;
    },
  ): KgNodeRecord {
    return this.transact((draft) => {
      const node = draft.nodes.find((n) => n.id === id);
      if (!node) throw new NotFoundError(`Graph node ${id} not found`);
      const nextProps = patch.properties
        ? { ...node.properties, ...patch.properties }
        : node.properties;
      this.enforceNodeConstraints(
        draft,
        { id: node.id, label: node.label, properties: nextProps },
        node.id,
      );
      if (patch.displayName !== undefined) node.displayName = patch.displayName.trim();
      if (patch.properties !== undefined) node.properties = nextProps;
      node.updatedAt = new Date().toISOString();
      return structuredClone(node);
    });
  }

  public getNodeById(id: string): KgNodeRecord {
    const node = this.state.nodes.find((n) => n.id === id);
    if (!node) throw new NotFoundError(`Graph node ${id} not found`);
    return structuredClone(node);
  }

  public deleteNode(
    id: string,
    options: { force?: boolean } = {},
  ): { deletedNodeId: string; deletedEdgeCount: number } {
    return this.transact((draft) => {
      const idx = draft.nodes.findIndex((n) => n.id === id);
      if (idx === -1) throw new NotFoundError(`Graph node ${id} not found`);
      const attached = draft.edges.filter((e) => e.sourceId === id || e.targetId === id);
      if (!options.force && attached.length > 0) {
        const hasManualValidated = attached.some(
          (e) => !e.managedBySync && e.status === 'VALIDATED',
        );
        if (hasManualValidated) {
          throw new ConflictError(
            `Node ${id} has ${attached.length} attached relationship(s) including validated manual links. Use force=true to detach and delete.`,
          );
        }
      }
      draft.nodes.splice(idx, 1);
      draft.edges = draft.edges.filter((e) => e.sourceId !== id && e.targetId !== id);
      return { deletedNodeId: id, deletedEdgeCount: attached.length };
    });
  }

  public createRelationship(input: {
    id?: string;
    type: KgRelationshipType;
    sourceId: string;
    targetId: string;
    origin?: KgOrigin;
    confidence?: number;
    status?: KgEdgeStatus;
    evidenceIds?: string[];
    notes?: string;
    managedBySync?: boolean;
  }): KgRelationshipRecord {
    return this.transact((draft) => {
      if (input.sourceId === input.targetId) {
        throw new ValidationError('Self-referential relationships are not permitted');
      }
      const source = draft.nodes.find((n) => n.id === input.sourceId);
      const target = draft.nodes.find((n) => n.id === input.targetId);
      if (!source) throw new NotFoundError(`Source node ${input.sourceId} not found`);
      if (!target) throw new NotFoundError(`Target node ${input.targetId} not found`);

      if (!isKgRelationshipAllowed(input.type, source.label, target.label)) {
        throw new ValidationError(
          `Relationship ${input.type} is not allowed from ${source.label} to ${target.label}`,
        );
      }

      const duplicate = draft.edges.find(
        (e) =>
          e.type === input.type && e.sourceId === input.sourceId && e.targetId === input.targetId,
      );
      if (duplicate) {
        throw new ConflictError(
          `Relationship ${input.type} between ${input.sourceId} and ${input.targetId} already exists`,
        );
      }

      const id = input.id ?? crypto.randomUUID();
      if (draft.edges.some((e) => e.id === id)) {
        throw new ConflictError(`Relationship id ${id} already exists`);
      }

      const now = new Date().toISOString();
      const record: KgRelationshipRecord = {
        id,
        type: input.type,
        sourceId: input.sourceId,
        targetId: input.targetId,
        origin: input.origin ?? 'MANUAL',
        confidence: input.confidence ?? 1,
        status: input.status ?? 'VALIDATED',
        evidenceIds: [...new Set(input.evidenceIds ?? [])],
        notes: input.notes?.trim() ?? '',
        managedBySync: Boolean(input.managedBySync),
        createdAt: now,
        updatedAt: now,
      };
      draft.edges.push(record);
      return structuredClone(record);
    });
  }

  public upsertRelationship(input: {
    id: string;
    type: KgRelationshipType;
    sourceId: string;
    targetId: string;
    origin: KgOrigin;
    confidence: number;
    status: KgEdgeStatus;
    evidenceIds?: string[];
    notes?: string;
    managedBySync?: boolean;
  }): { edge: KgRelationshipRecord; created: boolean } {
    return this.transact((draft) => {
      if (input.sourceId === input.targetId) {
        throw new ValidationError('Self-referential relationships are not permitted');
      }
      const source = draft.nodes.find((n) => n.id === input.sourceId);
      const target = draft.nodes.find((n) => n.id === input.targetId);
      if (!source) throw new NotFoundError(`Source node ${input.sourceId} not found`);
      if (!target) throw new NotFoundError(`Target node ${input.targetId} not found`);
      if (!isKgRelationshipAllowed(input.type, source.label, target.label)) {
        throw new ValidationError(
          `Relationship ${input.type} is not allowed from ${source.label} to ${target.label}`,
        );
      }

      const existing = draft.edges.find(
        (e) =>
          e.id === input.id ||
          (e.type === input.type && e.sourceId === input.sourceId && e.targetId === input.targetId),
      );
      const now = new Date().toISOString();
      if (existing) {
        existing.origin = input.origin;
        existing.confidence = input.confidence;
        // Preserve manual rejection/validation on human-curated edges
        if (existing.managedBySync) {
          existing.status = input.status;
        }
        if (input.evidenceIds !== undefined) {
          existing.evidenceIds = [...new Set([...existing.evidenceIds, ...input.evidenceIds])];
        }
        if (input.notes !== undefined) existing.notes = input.notes;
        if (input.managedBySync !== undefined) existing.managedBySync = input.managedBySync;
        existing.updatedAt = now;
        return { edge: structuredClone(existing), created: false };
      }

      const created: KgRelationshipRecord = {
        id: input.id,
        type: input.type,
        sourceId: input.sourceId,
        targetId: input.targetId,
        origin: input.origin,
        confidence: input.confidence,
        status: input.status,
        evidenceIds: [...new Set(input.evidenceIds ?? [])],
        notes: input.notes?.trim() ?? '',
        managedBySync: Boolean(input.managedBySync),
        createdAt: now,
        updatedAt: now,
      };
      draft.edges.push(created);
      return { edge: structuredClone(created), created: true };
    });
  }

  public updateRelationship(
    id: string,
    patch: {
      origin?: KgOrigin;
      confidence?: number;
      status?: KgEdgeStatus;
      evidenceIds?: string[];
      notes?: string;
    },
  ): KgRelationshipRecord {
    return this.transact((draft) => {
      const edge = draft.edges.find((e) => e.id === id);
      if (!edge) throw new NotFoundError(`Graph relationship ${id} not found`);
      if (patch.origin !== undefined) edge.origin = patch.origin;
      if (patch.confidence !== undefined) edge.confidence = patch.confidence;
      if (patch.status !== undefined) edge.status = patch.status;
      if (patch.evidenceIds !== undefined) edge.evidenceIds = [...new Set(patch.evidenceIds)];
      if (patch.notes !== undefined) edge.notes = patch.notes;
      edge.updatedAt = new Date().toISOString();
      return structuredClone(edge);
    });
  }

  public deleteRelationship(id: string): { deletedRelationshipId: string } {
    return this.transact((draft) => {
      const idx = draft.edges.findIndex((e) => e.id === id);
      if (idx === -1) throw new NotFoundError(`Graph relationship ${id} not found`);
      draft.edges.splice(idx, 1);
      return { deletedRelationshipId: id };
    });
  }

  public queryGraph(
    filter: {
      labels?: KgNodeLabel[];
      relationshipTypes?: KgRelationshipType[];
      origins?: KgOrigin[];
      statuses?: KgEdgeStatus[];
      minConfidence?: number;
      authorId?: string;
      documentTypeId?: string;
      focusNodeId?: string;
      depth?: number;
      query?: string;
      limit?: number;
      offset?: number;
    } = {},
  ): KgGraphResponse {
    const labelSet = filter.labels && filter.labels.length > 0 ? new Set(filter.labels) : null;
    const relSet =
      filter.relationshipTypes && filter.relationshipTypes.length > 0
        ? new Set(filter.relationshipTypes)
        : null;
    const originSet = filter.origins && filter.origins.length > 0 ? new Set(filter.origins) : null;
    const statusSet =
      filter.statuses && filter.statuses.length > 0 ? new Set(filter.statuses) : null;
    const minConfidence = filter.minConfidence ?? 0;
    const q = filter.query?.trim().toLowerCase() ?? '';
    const limit = Math.max(1, Math.min(500, filter.limit ?? 300));
    const offset = Math.max(0, Math.floor(filter.offset ?? 0));

    const nodesByLabel = KG_NODE_LABELS.reduce(
      (acc, lbl) => {
        acc[lbl] = 0;
        return acc;
      },
      {} as Record<KgNodeLabel, number>,
    );
    const edgesByType = KG_RELATIONSHIP_TYPES.reduce(
      (acc, t) => {
        acc[t] = 0;
        return acc;
      },
      {} as Record<KgRelationshipType, number>,
    );
    const edgesByOrigin = KG_ORIGINS.reduce(
      (acc, o) => {
        acc[o] = 0;
        return acc;
      },
      {} as Record<KgOrigin, number>,
    );
    const edgesByStatus = KG_EDGE_STATUSES.reduce(
      (acc, s) => {
        acc[s] = 0;
        return acc;
      },
      {} as Record<KgEdgeStatus, number>,
    );

    for (const node of this.state.nodes) {
      nodesByLabel[node.label] += 1;
    }
    for (const edge of this.state.edges) {
      edgesByType[edge.type] += 1;
      edgesByOrigin[edge.origin] += 1;
      edgesByStatus[edge.status] += 1;
    }

    // Optional scope constraints (focusNode neighborhood, authorId, documentTypeId)
    let scopedNodeIds: Set<string> | null = null;
    const intersectScope = (allowed: Set<string>) => {
      if (scopedNodeIds === null) {
        scopedNodeIds = allowed;
      } else {
        scopedNodeIds = new Set([...scopedNodeIds].filter((id) => allowed.has(id)));
      }
    };

    if (filter.focusNodeId) {
      const nb = this.queryNeighborhood({
        nodeId: filter.focusNodeId,
        depth: filter.depth ?? 2,
        direction: 'both',
        relationshipTypes: filter.relationshipTypes,
        statuses: filter.statuses,
        minConfidence,
      });
      intersectScope(new Set(nb.nodes.map((n) => n.id)));
    }

    if (filter.authorId) {
      const authorScope = new Set<string>([filter.authorId]);
      const authoredDocs = new Set<string>();
      for (const edge of this.state.edges) {
        if (
          edge.sourceId === filter.authorId &&
          (edge.type === 'AUTHORED' || edge.type === 'REVIEWED' || edge.type === 'APPROVED')
        ) {
          authoredDocs.add(edge.targetId);
          authorScope.add(edge.targetId);
        }
      }
      // Include 1-hop context around the author and their documents
      for (const edge of this.state.edges) {
        if (edge.sourceId === filter.authorId) authorScope.add(edge.targetId);
        if (edge.targetId === filter.authorId) authorScope.add(edge.sourceId);
        if (authoredDocs.has(edge.sourceId)) authorScope.add(edge.targetId);
        if (authoredDocs.has(edge.targetId)) authorScope.add(edge.sourceId);
      }
      intersectScope(authorScope);
    }

    if (filter.documentTypeId) {
      const typeScope = new Set<string>([filter.documentTypeId]);
      const typedDocs = new Set<string>();
      for (const edge of this.state.edges) {
        if (edge.targetId === filter.documentTypeId && edge.type === 'HAS_TYPE') {
          typedDocs.add(edge.sourceId);
          typeScope.add(edge.sourceId);
        }
      }
      for (const edge of this.state.edges) {
        if (typedDocs.has(edge.sourceId)) typeScope.add(edge.targetId);
        if (typedDocs.has(edge.targetId)) typeScope.add(edge.sourceId);
      }
      intersectScope(typeScope);
    }

    const matchingNodes = this.state.nodes.filter((node) => {
      if (scopedNodeIds !== null && !scopedNodeIds.has(node.id)) return false;
      if (labelSet && !labelSet.has(node.label)) return false;
      if (q) {
        const hay = [
          node.displayName,
          node.label,
          node.id,
          ...Object.values(node.properties).map((v) =>
            Array.isArray(v) ? v.join(' ') : String(v ?? ''),
          ),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totalMatchingNodes = matchingNodes.length;
    const nodes = matchingNodes.slice(offset, offset + limit).map((n) => structuredClone(n));
    const truncated = offset + nodes.length < totalMatchingNodes;
    const visibleNodeIds = new Set(nodes.map((n) => n.id));

    const edges = this.state.edges
      .filter((edge) => {
        if (!visibleNodeIds.has(edge.sourceId) || !visibleNodeIds.has(edge.targetId)) return false;
        if (relSet && !relSet.has(edge.type)) return false;
        if (originSet && !originSet.has(edge.origin)) return false;
        if (statusSet && !statusSet.has(edge.status)) return false;
        if (edge.confidence < minConfidence) return false;
        return true;
      })
      .map((e) => structuredClone(e));

    return {
      nodes,
      edges,
      counts: {
        nodesByLabel,
        edgesByType,
        edgesByOrigin,
        edgesByStatus,
        totalNodes: this.state.nodes.length,
        totalEdges: this.state.edges.length,
      },
      schemaVersion: this.state.schemaVersion,
      truncated,
      totalMatchingNodes,
      offset,
    };
  }

  public getFacets(): GraphFacetsResponse {
    const authorDocCounts = new Map<string, number>();
    const typeDocCounts = new Map<string, number>();

    for (const edge of this.state.edges) {
      if (edge.type === 'AUTHORED') {
        authorDocCounts.set(edge.sourceId, (authorDocCounts.get(edge.sourceId) ?? 0) + 1);
      } else if (edge.type === 'HAS_TYPE') {
        typeDocCounts.set(edge.targetId, (typeDocCounts.get(edge.targetId) ?? 0) + 1);
      }
    }

    const authors = this.state.nodes
      .filter((n) => n.label === 'Person')
      .map((n) => ({
        id: n.id,
        name: n.displayName,
        documentCount: authorDocCounts.get(n.id) ?? 0,
      }))
      .sort((a, b) => b.documentCount - a.documentCount || a.name.localeCompare(b.name));

    const documentTypes = this.state.nodes
      .filter((n) => n.label === 'DocumentType')
      .map((n) => ({ id: n.id, name: n.displayName, documentCount: typeDocCounts.get(n.id) ?? 0 }))
      .sort((a, b) => b.documentCount - a.documentCount || a.name.localeCompare(b.name));

    return { authors, documentTypes };
  }

  public getNodeDetails(
    nodeId: string,
    documentRecord: NodeDetailsResponse['documentRecord'] = null,
  ): NodeDetailsResponse {
    const node = this.state.nodes.find((n) => n.id === nodeId);
    if (!node) throw new NotFoundError(`Graph node ${nodeId} not found`);

    const nodeMap = new Map(this.state.nodes.map((n) => [n.id, n]));
    const connections: ConnectedNodeSummary[] = [];

    for (const edge of this.state.edges) {
      if (edge.sourceId === nodeId) {
        const target = nodeMap.get(edge.targetId);
        if (target) {
          connections.push({
            node: structuredClone(target),
            edge: structuredClone(edge),
            direction: 'out',
          });
        }
      } else if (edge.targetId === nodeId) {
        const source = nodeMap.get(edge.sourceId);
        if (source) {
          connections.push({
            node: structuredClone(source),
            edge: structuredClone(edge),
            direction: 'in',
          });
        }
      }
    }

    const grouped: NodeDetailsResponse['grouped'] = {
      authors: [],
      reviewers: [],
      approvers: [],
      organizations: [],
      documentTypes: [],
      collections: [],
      sources: [],
      concepts: [],
      entities: [],
      evidence: [],
      relatedDocuments: [],
      authoredDocuments: [],
      expertise: [],
      other: [],
    };

    for (const item of connections) {
      const { edge, node: other, direction } = item;
      if (edge.type === 'AUTHORED' && direction === 'in') grouped.authors.push(item);
      else if (edge.type === 'AUTHORED' && direction === 'out')
        grouped.authoredDocuments.push(item);
      else if (edge.type === 'REVIEWED' && direction === 'in') grouped.reviewers.push(item);
      else if (edge.type === 'APPROVED' && direction === 'in') grouped.approvers.push(item);
      else if (edge.type === 'EXPERT_IN' && direction === 'out') grouped.expertise.push(item);
      else if (other.label === 'Organization') grouped.organizations.push(item);
      else if (other.label === 'DocumentType') grouped.documentTypes.push(item);
      else if (other.label === 'Collection') grouped.collections.push(item);
      else if (other.label === 'Source') grouped.sources.push(item);
      else if (other.label === 'Concept') grouped.concepts.push(item);
      else if (other.label === 'Entity') grouped.entities.push(item);
      else if (other.label === 'Evidence') grouped.evidence.push(item);
      else if (other.label === 'Document') grouped.relatedDocuments.push(item);
      else grouped.other.push(item);
    }

    return {
      node: structuredClone(node),
      recommendedView: getSpecializedViewForLabel(node.label),
      totalConnections: connections.length,
      connections,
      grouped,
      documentRecord,
    };
  }

  public queryNeighborhood(input: {
    nodeId: string;
    depth?: number;
    direction?: 'in' | 'out' | 'both';
    relationshipTypes?: KgRelationshipType[];
    statuses?: KgEdgeStatus[];
    minConfidence?: number;
  }): KgNeighborhoodResponse {
    const center = this.state.nodes.find((n) => n.id === input.nodeId);
    if (!center) throw new NotFoundError(`Graph node ${input.nodeId} not found`);

    const depth = Math.max(1, Math.min(4, input.depth ?? 1));
    const direction = input.direction ?? 'both';
    const relSet =
      input.relationshipTypes && input.relationshipTypes.length > 0
        ? new Set(input.relationshipTypes)
        : null;
    const statusSet = input.statuses && input.statuses.length > 0 ? new Set(input.statuses) : null;
    const minConfidence = input.minConfidence ?? 0;

    const visitedNodes = new Set<string>([center.id]);
    const collectedEdges = new Map<string, KgRelationshipRecord>();
    let frontier: string[] = [center.id];

    for (let step = 0; step < depth && frontier.length > 0; step += 1) {
      const nextFrontier = new Set<string>();
      const frontierSet = new Set(frontier);
      for (const edge of this.state.edges) {
        if (relSet && !relSet.has(edge.type)) continue;
        if (statusSet && !statusSet.has(edge.status)) continue;
        if (edge.confidence < minConfidence) continue;

        const outMatch =
          (direction === 'out' || direction === 'both') && frontierSet.has(edge.sourceId);
        const inMatch =
          (direction === 'in' || direction === 'both') && frontierSet.has(edge.targetId);
        if (!outMatch && !inMatch) continue;

        collectedEdges.set(edge.id, edge);
        if (outMatch && !visitedNodes.has(edge.targetId)) {
          visitedNodes.add(edge.targetId);
          nextFrontier.add(edge.targetId);
        }
        if (inMatch && !visitedNodes.has(edge.sourceId)) {
          visitedNodes.add(edge.sourceId);
          nextFrontier.add(edge.sourceId);
        }
      }
      frontier = Array.from(nextFrontier);
    }

    const nodeMap = new Map(this.state.nodes.map((n) => [n.id, n]));
    const nodes = Array.from(visitedNodes)
      .map((id) => nodeMap.get(id))
      .filter((n): n is KgNodeRecord => Boolean(n))
      .map((n) => structuredClone(n));
    const edges = Array.from(collectedEdges.values()).map((e) => structuredClone(e));

    return {
      centerNodeId: center.id,
      depth,
      direction,
      nodes,
      edges,
    };
  }

  public queryPaths(input: {
    sourceId: string;
    targetId: string;
    maxDepth?: number;
    maxPaths?: number;
    relationshipTypes?: KgRelationshipType[];
    minConfidence?: number;
  }): KgPathResponse {
    const source = this.state.nodes.find((n) => n.id === input.sourceId);
    const target = this.state.nodes.find((n) => n.id === input.targetId);
    if (!source) throw new NotFoundError(`Source node ${input.sourceId} not found`);
    if (!target) throw new NotFoundError(`Target node ${input.targetId} not found`);

    const maxDepth = Math.max(1, Math.min(6, input.maxDepth ?? 4));
    const maxPaths = Math.max(1, Math.min(10, input.maxPaths ?? 5));
    const relSet =
      input.relationshipTypes && input.relationshipTypes.length > 0
        ? new Set(input.relationshipTypes)
        : null;
    const minConfidence = input.minConfidence ?? 0;

    if (input.sourceId === input.targetId) {
      return {
        sourceId: input.sourceId,
        targetId: input.targetId,
        found: true,
        paths: [{ nodes: [structuredClone(source)], edges: [], length: 0 }],
      };
    }

    // Build undirected adjacency list for filtered edges
    const adjacency = new Map<string, Array<{ nextId: string; edge: KgRelationshipRecord }>>();
    for (const edge of this.state.edges) {
      if (relSet && !relSet.has(edge.type)) continue;
      if (edge.confidence < minConfidence) continue;
      const fromList = adjacency.get(edge.sourceId) ?? [];
      fromList.push({ nextId: edge.targetId, edge });
      adjacency.set(edge.sourceId, fromList);

      const toList = adjacency.get(edge.targetId) ?? [];
      toList.push({ nextId: edge.sourceId, edge });
      adjacency.set(edge.targetId, toList);
    }

    const nodeMap = new Map(this.state.nodes.map((n) => [n.id, n]));
    const foundPaths: KgPathResult[] = [];
    const queue: Array<{ nodeIds: string[]; edges: KgRelationshipRecord[] }> = [
      { nodeIds: [input.sourceId], edges: [] },
    ];

    let shortestLength: number | null = null;

    while (queue.length > 0 && foundPaths.length < maxPaths) {
      const current = queue.shift()!;
      if (shortestLength !== null && current.edges.length > shortestLength) {
        break;
      }
      const tailId = current.nodeIds[current.nodeIds.length - 1];
      const neighbors = adjacency.get(tailId) ?? [];

      for (const { nextId, edge } of neighbors) {
        if (current.nodeIds.includes(nextId)) continue;
        const nextEdges = [...current.edges, edge];
        const nextNodeIds = [...current.nodeIds, nextId];

        if (nextId === input.targetId) {
          shortestLength = nextEdges.length;
          foundPaths.push({
            nodes: nextNodeIds
              .map((nid) => nodeMap.get(nid))
              .filter((n): n is KgNodeRecord => Boolean(n))
              .map((n) => structuredClone(n)),
            edges: nextEdges.map((e) => structuredClone(e)),
            length: nextEdges.length,
          });
          if (foundPaths.length >= maxPaths) break;
        } else if (
          nextEdges.length < maxDepth &&
          (shortestLength === null || nextEdges.length < shortestLength)
        ) {
          queue.push({ nodeIds: nextNodeIds, edges: nextEdges });
        }
      }
    }

    return {
      sourceId: input.sourceId,
      targetId: input.targetId,
      found: foundPaths.length > 0,
      paths: foundPaths,
    };
  }
}
