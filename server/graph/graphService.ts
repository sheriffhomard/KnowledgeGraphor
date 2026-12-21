import {
  KG_NODE_LABEL_REGISTRY,
  KG_RELATIONSHIP_CATALOGUE,
  KG_SCHEMA_VERSION,
  type CreateKgNodeInput,
  type CreateKgRelationshipInput,
  type KgEdgeStatus,
  type KgGraphResponse,
  type KgNeighborhoodResponse,
  type KgNodeLabel,
  type KgNodeRecord,
  type KgOrigin,
  type KgPathResponse,
  type KgRelationshipRecord,
  type KgRelationshipType,
  type KgStatusResponse,
  type UpdateKgNodeInput,
  type UpdateKgRelationshipInput,
} from '../../shared/graphSchema.ts';
import {
  GRAPH_VIEW_REGISTRY,
  type CreateSavedGraphViewInput,
  type GraphFacetsResponse,
  type GraphViewMode,
  type NodeDetailsResponse,
  type SavedGraphViewRecord,
} from '../../shared/graphViews.ts';
import type { DocumentRepository } from '../repositories/documentRepository.ts';
import type { GraphRepository } from './graphRepository.ts';
import type { GraphSyncService } from './graphSyncService.ts';
import type { SavedGraphViewsRepository } from './savedViewsRepository.ts';

/**
 * Knowledge Graph Application Service.
 * Strictly Cypher-free boundary exposed to the Express/FastAPI API layer.
 */
export class GraphService {
  private readonly graphRepo: GraphRepository;
  private readonly syncService: GraphSyncService;
  private readonly documentRepo?: DocumentRepository;
  private readonly savedViewsRepo?: SavedGraphViewsRepository;

  constructor(deps: {
    graphRepo: GraphRepository;
    syncService: GraphSyncService;
    documentRepo?: DocumentRepository;
    savedViewsRepo?: SavedGraphViewsRepository;
  }) {
    this.graphRepo = deps.graphRepo;
    this.syncService = deps.syncService;
    this.documentRepo = deps.documentRepo;
    this.savedViewsRepo = deps.savedViewsRepo;
  }

  public getSchemaMetadata() {
    return {
      schemaVersion: KG_SCHEMA_VERSION,
      nodeLabels: KG_NODE_LABEL_REGISTRY,
      relationshipCatalogue: KG_RELATIONSHIP_CATALOGUE,
      specializedViews: GRAPH_VIEW_REGISTRY,
    };
  }

  public getStatus(): KgStatusResponse {
    const snap = this.graphRepo.snapshot();
    const outboxSummary = this.syncService.getSummary();
    return {
      backend: 'embedded-preview-graph',
      schemaVersion: snap.schemaVersion,
      appliedMigrations: snap.appliedMigrations,
      constraintsCount: snap.constraints.length,
      indexesCount: snap.indexes.length,
      nodeCount: snap.nodes.length,
      edgeCount: snap.edges.length,
      outbox: {
        pending: outboxSummary.pending,
        processed: outboxSummary.processed,
        failed: outboxSummary.failed,
      },
      recentErrors: outboxSummary.recentErrors,
    };
  }

  public getGraph(filter: {
    viewMode?: GraphViewMode;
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
  }): KgGraphResponse {
    const viewDef = filter.viewMode ? GRAPH_VIEW_REGISTRY[filter.viewMode] : null;
    const labels = filter.labels ?? (viewDef ? [...viewDef.defaultLabels] : undefined);
    const relationshipTypes =
      filter.relationshipTypes ?? (viewDef ? [...viewDef.defaultRelationshipTypes] : undefined);

    return this.graphRepo.queryGraph({
      labels,
      relationshipTypes,
      origins: filter.origins,
      statuses: filter.statuses,
      minConfidence: filter.minConfidence,
      authorId: filter.authorId,
      documentTypeId: filter.documentTypeId,
      focusNodeId: filter.focusNodeId,
      depth: filter.depth,
      query: filter.query,
      limit: filter.limit,
      offset: filter.offset,
    });
  }

  public getFacets(): GraphFacetsResponse {
    return this.graphRepo.getFacets();
  }

  public getNode(id: string): KgNodeRecord {
    return this.graphRepo.getNodeById(id);
  }

  public getNodeDetails(id: string): NodeDetailsResponse {
    const node = this.graphRepo.getNodeById(id);
    let documentRecord: NodeDetailsResponse['documentRecord'] = null;
    if (node.label === 'Document' && this.documentRepo) {
      const doc = this.documentRepo.snapshot().documents.find((d) => d.id === node.id);
      if (doc) {
        documentRecord = {
          id: doc.id,
          originalFilename: doc.originalFilename,
          format: doc.format,
          sizeBytes: doc.sizeBytes,
          sha256: doc.sha256,
          processingStatus: doc.processingStatus,
          currentVersionNumber: doc.currentVersionNumber,
          detectedLanguage: doc.extractedMetadata.detectedLanguage,
          extractedTextPreview: doc.extractedTextPreview,
          description: doc.userMetadata.description,
          tags: doc.userMetadata.tags,
          chunkCount: doc.chunkCount,
          ocrRequired: doc.extractedMetadata.ocrRequired,
        };
      }
    }
    return this.graphRepo.getNodeDetails(id, documentRecord);
  }

  public createNode(input: CreateKgNodeInput): KgNodeRecord {
    return this.graphRepo.createNode({
      id: input.id,
      label: input.label,
      displayName: input.displayName,
      properties: input.properties,
      managedBySync: false,
    });
  }

  public updateNode(id: string, input: UpdateKgNodeInput): KgNodeRecord {
    return this.graphRepo.updateNode(id, input);
  }

  public deleteNode(id: string, options: { force?: boolean } = {}) {
    return this.graphRepo.deleteNode(id, options);
  }

  public createRelationship(input: CreateKgRelationshipInput): KgRelationshipRecord {
    return this.graphRepo.createRelationship({
      ...input,
      managedBySync: false,
    });
  }

  public updateRelationship(id: string, input: UpdateKgRelationshipInput): KgRelationshipRecord {
    return this.graphRepo.updateRelationship(id, input);
  }

  public deleteRelationship(id: string) {
    return this.graphRepo.deleteRelationship(id);
  }

  public getNeighborhood(input: {
    nodeId: string;
    depth?: number;
    direction?: 'in' | 'out' | 'both';
    relationshipTypes?: KgRelationshipType[];
    statuses?: KgEdgeStatus[];
    minConfidence?: number;
  }): KgNeighborhoodResponse {
    return this.graphRepo.queryNeighborhood(input);
  }

  public findPaths(input: {
    sourceId: string;
    targetId: string;
    maxDepth?: number;
    maxPaths?: number;
    relationshipTypes?: KgRelationshipType[];
    minConfidence?: number;
  }): KgPathResponse {
    return this.graphRepo.queryPaths(input);
  }

  public getViews(): {
    specializedViews: typeof GRAPH_VIEW_REGISTRY;
    savedViews: SavedGraphViewRecord[];
  } {
    return {
      specializedViews: GRAPH_VIEW_REGISTRY,
      savedViews: this.savedViewsRepo ? this.savedViewsRepo.list() : [],
    };
  }

  public saveView(input: CreateSavedGraphViewInput): SavedGraphViewRecord {
    if (!this.savedViewsRepo) {
      throw new Error('SavedGraphViewsRepository is not configured');
    }
    return this.savedViewsRepo.create(input);
  }

  public deleteView(id: string): { deletedViewId: string } {
    if (!this.savedViewsRepo) {
      throw new Error('SavedGraphViewsRepository is not configured');
    }
    return this.savedViewsRepo.delete(id);
  }

  public listOutbox(status?: 'PENDING' | 'PROCESSED' | 'FAILED') {
    return {
      events: this.syncService.listEvents(status),
      logs: this.syncService.getLogs(),
    };
  }

  public processOutbox() {
    return this.syncService.processPending();
  }

  public retryOutboxEvent(eventId: string) {
    return this.syncService.retryEvent(eventId);
  }

  public reconcile() {
    return this.syncService.reconcile();
  }
}
