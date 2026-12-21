import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response, Router } from 'express';
import { ZodError } from 'zod';
import {
  CreateEntitySchema,
  CreateRelationshipSchema,
  ENTITY_TYPES,
  ENTITY_TYPE_REGISTRY,
  OUTBOX_STATUSES,
  RELATIONSHIP_TYPE_REGISTRY,
  SCHEMA_VERSION,
  UUIDSchema,
  UpdateEntitySchema,
  UploadDocumentFileSchema,
  type EntityType,
  type HealthResponse,
  type OutboxStatus,
  type ReadinessResponse,
} from './shared/schema.ts';
import {
  BatchUploadSchema,
  CreateCollectionSchema,
  CreateDocumentTypeSchema,
  PROCESSING_STATUSES,
  SUPPORTED_DOCUMENT_FORMATS,
  UpdateCollectionSchema,
  UpdateDocumentMetadataSchema,
  UploadDocumentItemSchema,
  type DocumentFormat,
  type ProcessingStatus,
} from './shared/documents.ts';
import {
  CreateKgNodeSchema,
  CreateKgRelationshipSchema,
  KG_EDGE_STATUSES,
  KG_NODE_LABELS,
  KG_ORIGINS,
  KG_RELATIONSHIP_TYPES,
  KG_SYNC_STATUSES,
  UpdateKgNodeSchema,
  UpdateKgRelationshipSchema,
  type KgEdgeStatus,
  type KgNodeLabel,
  type KgOrigin,
  type KgRelationshipType,
  type KgSyncStatus,
} from './shared/graphSchema.ts';
import {
  CreateSavedGraphViewSchema,
  GRAPH_VIEW_MODES,
  type GraphViewMode,
} from './shared/graphViews.ts';
import { AppError, ValidationError } from './server/errors.ts';
import { ExtractionPipeline } from './server/extraction/pipeline.ts';
import { GraphRepository } from './server/graph/graphRepository.ts';
import { GraphService } from './server/graph/graphService.ts';
import { GraphSyncService } from './server/graph/graphSyncService.ts';
import { SavedGraphViewsRepository } from './server/graph/savedViewsRepository.ts';
import { DocumentRepository } from './server/repositories/documentRepository.ts';
import { GraphProjectionRepository } from './server/repositories/graphProjectionRepository.ts';
import { OperationalRepository } from './server/repositories/operationalRepository.ts';
import { DocumentJobWorker } from './server/services/documentJobWorker.ts';
import { DocumentService } from './server/services/documentService.ts';
import { KnowledgeService } from './server/services/knowledgeService.ts';
import { OutboxProcessor } from './server/services/outboxProcessor.ts';
import { LocalFileStorage } from './server/storage/localFileStorage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const PROJECT_ROOT =
  path.basename(__dirname) === 'dist' ? path.resolve(__dirname, '..') : __dirname;
const DATA_ROOT = path.resolve(process.env.KG_DATA_DIR ?? path.join(PROJECT_ROOT, 'data'));
const SERVICE_VERSION = '0.2.0';

// Initialize modular monolith layers (preview runtime adapter matching FastAPI /api/v1 contract)
const operationalRepo = new OperationalRepository(path.join(DATA_ROOT, 'operational.json'));
const graphRepo = new GraphProjectionRepository(path.join(DATA_ROOT, 'graph-projection.json'));
const fileStorage = new LocalFileStorage(path.join(DATA_ROOT, 'files'));
const outboxProcessor = new OutboxProcessor(operationalRepo, graphRepo);
const knowledgeService = new KnowledgeService({
  operationalRepo,
  graphRepo,
  fileStorage,
  outboxProcessor,
});

// Initialize Document Management & Ingestion layers (Prompt 2) + Neo4j Knowledge Graph layer (Prompt 3)
const documentRepo = new DocumentRepository(path.join(DATA_ROOT, 'documents-store.json'));
const kgRepo = new GraphRepository(path.join(DATA_ROOT, 'knowledge-graph.json'));
const savedViewsRepo = new SavedGraphViewsRepository(
  path.join(DATA_ROOT, 'saved-graph-views.json'),
);
const kgSync = new GraphSyncService({
  outboxPath: path.join(DATA_ROOT, 'graph-outbox.json'),
  graphRepo: kgRepo,
  documentRepo,
});
const kgService = new GraphService({
  graphRepo: kgRepo,
  syncService: kgSync,
  documentRepo,
  savedViewsRepo,
});
const extractionPipeline = new ExtractionPipeline();
const documentJobWorker = new DocumentJobWorker({
  repo: documentRepo,
  storage: fileStorage,
  pipeline: extractionPipeline,
  graphSync: kgSync,
});
const documentService = new DocumentService({
  repo: documentRepo,
  storage: fileStorage,
  worker: documentJobWorker,
  graphSync: kgSync,
});

function parseUuidParam(raw: string, label: string): string {
  const result = UUIDSchema.safeParse(raw);
  if (!result.success) {
    throw new ValidationError(`Invalid ${label} identifier: must be a UUID`);
  }
  return result.data;
}

function buildHealthResponse(): HealthResponse {
  return {
    status: 'ok',
    service: 'knowledgegraphor-preview-api',
    version: SERVICE_VERSION,
    timestamp: new Date().toISOString(),
  };
}

function buildReadinessResponse(): ReadinessResponse {
  let operationalOk = false;
  let operationalDetail = '';
  try {
    const snap = operationalRepo.snapshot();
    operationalOk = snap.schemaVersion >= 1;
    operationalDetail = `Schema v${snap.schemaVersion}, ${snap.entities.length} entities`;
  } catch (error) {
    operationalDetail = error instanceof Error ? error.message : 'Operational store check failed';
  }

  let graphOk = false;
  let graphDetail = '';
  try {
    const summary = graphRepo.getSummary();
    graphOk = true;
    graphDetail = `${summary.nodeCount} nodes, ${summary.edgeCount} edges`;
  } catch (error) {
    graphDetail = error instanceof Error ? error.message : 'Graph projection check failed';
  }

  let storageOk = false;
  let storageDetail = '';
  try {
    const stats = fileStorage.getStats();
    storageOk = true;
    storageDetail = `${stats.count} files in ${stats.baseDirectory}`;
  } catch (error) {
    storageDetail = error instanceof Error ? error.message : 'File storage check failed';
  }

  let kgOk = false;
  let kgDetail = '';
  try {
    const status = kgService.getStatus();
    kgOk = true;
    kgDetail = `v${status.schemaVersion}, ${status.nodeCount} nodes, ${status.edgeCount} edges, ${status.outbox.pending} pending`;
  } catch (error) {
    kgDetail = error instanceof Error ? error.message : 'Knowledge graph check failed';
  }

  const allReady = operationalOk && graphOk && storageOk && kgOk;
  return {
    status: allReady ? 'ready' : 'not_ready',
    service: 'knowledgegraphor-preview-api',
    runtime: 'express-preview-adapter',
    checks: {
      operationalStore: {
        status: operationalOk ? 'ok' : 'unavailable',
        detail: operationalDetail,
      },
      graphProjection: {
        status: graphOk ? 'ok' : 'unavailable',
        detail: graphDetail,
      },
      knowledgeGraph: {
        status: kgOk ? 'ok' : 'unavailable',
        detail: kgDetail,
      },
      fileStorage: {
        status: storageOk ? 'ok' : 'unavailable',
        detail: storageDetail,
      },
    },
    timestamp: new Date().toISOString(),
  };
}

function createApiRouter(): Router {
  const router = Router();

  // Health & readiness endpoints (matches FastAPI /api/v1/health & /api/v1/ready)
  router.get('/health', (_req, res) => {
    res.json(buildHealthResponse());
  });

  router.get('/ready', (_req, res) => {
    const readiness = buildReadinessResponse();
    res.status(readiness.status === 'ready' ? 200 : 503).json(readiness);
  });

  // Schema metadata endpoint (single source of truth, Cypher-free)
  router.get('/schema', (_req, res) => {
    res.json({
      schemaVersion: SCHEMA_VERSION,
      entityTypes: ENTITY_TYPE_REGISTRY,
      relationshipTypes: RELATIONSHIP_TYPE_REGISTRY,
    });
  });

  // Architecture & honest runtime summary
  router.get('/architecture', (_req, res) => {
    res.json(knowledgeService.getArchitectureSummary());
  });

  // Graph projection query (frontend-independent of Cypher)
  router.get('/graph', (req, res) => {
    const includeDemo = req.query.includeDemo !== 'false';
    res.json(knowledgeService.getGraph({ includeDemo }));
  });

  // Entities CRUD
  router.get('/entities', (req, res, next) => {
    try {
      const includeDemo = req.query.includeDemo !== 'false';
      const query = typeof req.query.q === 'string' ? req.query.q : undefined;
      let type: EntityType | undefined;
      if (typeof req.query.type === 'string' && req.query.type.length > 0) {
        if (!ENTITY_TYPES.includes(req.query.type as EntityType)) {
          throw new ValidationError(`Unknown entity type: ${req.query.type}`);
        }
        type = req.query.type as EntityType;
      }
      res.json({ entities: knowledgeService.listEntities({ type, includeDemo, query }) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/entities/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'entity');
      res.json(knowledgeService.getEntityById(id));
    } catch (error) {
      next(error);
    }
  });

  router.post('/entities', (req, res, next) => {
    try {
      const input = CreateEntitySchema.parse(req.body);
      const created = knowledgeService.createEntity(input);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/entities/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'entity');
      const input = UpdateEntitySchema.parse(req.body);
      const updated = knowledgeService.updateEntity(id, input);
      res.json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/entities/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'entity');
      res.json(knowledgeService.deleteEntity(id));
    } catch (error) {
      next(error);
    }
  });

  // Local filesystem document storage endpoints
  router.post('/documents/:id/file', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      const fileInput = UploadDocumentFileSchema.parse(req.body);
      const updated = knowledgeService.attachFileToDocument(id, fileInput);
      res.status(201).json(updated);
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents/:id/file', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      const { buffer, filename, mimeType } = knowledgeService.getDocumentFile(id);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '_')}"`);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/documents/:id/file', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      res.json(knowledgeService.removeDocumentFile(id));
    } catch (error) {
      next(error);
    }
  });

  // Relationships CRUD
  router.post('/relationships', (req, res, next) => {
    try {
      const input = CreateRelationshipSchema.parse(req.body);
      const created = knowledgeService.createRelationship(input);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/relationships/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'relationship');
      res.json(knowledgeService.deleteRelationship(id));
    } catch (error) {
      next(error);
    }
  });

  // Transactional Outbox API
  router.get('/outbox', (req, res, next) => {
    try {
      let status: OutboxStatus | undefined;
      if (typeof req.query.status === 'string' && req.query.status.length > 0) {
        if (!OUTBOX_STATUSES.includes(req.query.status as OutboxStatus)) {
          throw new ValidationError(`Unknown outbox status: ${req.query.status}`);
        }
        status = req.query.status as OutboxStatus;
      }
      res.json({ events: knowledgeService.listOutboxEvents(status) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/outbox/process', (_req, res, next) => {
    try {
      res.json(knowledgeService.processPendingOutbox());
    } catch (error) {
      next(error);
    }
  });

  router.post('/outbox/:id/replay', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'outbox event');
      res.json(knowledgeService.replayOutboxEvent(id));
    } catch (error) {
      next(error);
    }
  });

  // Isolated Demo Fixtures (explicit opt-in & clean removal)
  router.post('/demo/load', (_req, res, next) => {
    try {
      res.json(knowledgeService.loadDemoFixtures());
    } catch (error) {
      next(error);
    }
  });

  router.delete('/demo', (_req, res, next) => {
    try {
      res.json(knowledgeService.clearDemoFixtures());
    } catch (error) {
      next(error);
    }
  });

  // Document Management Library Routes (Prompt 2)
  router.get('/library/documents', (req, res, next) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q : undefined;
      let format: DocumentFormat | undefined;
      if (typeof req.query.format === 'string' && req.query.format.length > 0) {
        if (!SUPPORTED_DOCUMENT_FORMATS.includes(req.query.format as DocumentFormat)) {
          throw new ValidationError(`Unsupported document format: ${req.query.format}`);
        }
        format = req.query.format as DocumentFormat;
      }
      let status: ProcessingStatus | undefined;
      if (typeof req.query.status === 'string' && req.query.status.length > 0) {
        if (!PROCESSING_STATUSES.includes(req.query.status as ProcessingStatus)) {
          throw new ValidationError(`Unknown processing status: ${req.query.status}`);
        }
        status = req.query.status as ProcessingStatus;
      }
      const collectionId =
        typeof req.query.collectionId === 'string' && req.query.collectionId.length > 0
          ? parseUuidParam(req.query.collectionId, 'collection')
          : undefined;
      const documentTypeId =
        typeof req.query.documentTypeId === 'string' && req.query.documentTypeId.length > 0
          ? parseUuidParam(req.query.documentTypeId, 'document type')
          : undefined;

      res.json(
        documentService.listLibrary({ query, format, status, collectionId, documentTypeId }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.post('/library/documents', (req, res, next) => {
    try {
      const input = UploadDocumentItemSchema.parse(req.body);
      const outcome = documentService.importDocument(input);
      if (outcome.duplicate && outcome.duplicateOf) {
        res.status(409).json({
          error: {
            code: 'DUPLICATE_DOCUMENT',
            message: `Duplicate file detected (matches "${outcome.duplicateOf.userMetadata.title}")`,
            details: {
              duplicateOfId: outcome.duplicateOf.id,
              duplicateOfTitle: outcome.duplicateOf.userMetadata.title,
            },
          },
        });
        return;
      }
      res.status(202).json({ document: outcome.document, job: outcome.job });
    } catch (error) {
      next(error);
    }
  });

  router.post('/library/documents/batch', (req, res, next) => {
    try {
      const input = BatchUploadSchema.parse(req.body);
      const outcome = documentService.importBatch(input.files);
      res.status(202).json(outcome);
    } catch (error) {
      next(error);
    }
  });

  router.get('/library/documents/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      res.json(documentService.getDocumentDetail(id));
    } catch (error) {
      next(error);
    }
  });

  router.patch('/library/documents/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      const input = UpdateDocumentMetadataSchema.parse(req.body);
      res.json({ document: documentService.updateMetadata(id, input) });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/library/documents/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      res.json(documentService.deleteDocument(id));
    } catch (error) {
      next(error);
    }
  });

  router.post('/library/documents/:id/versions', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      const input = UploadDocumentItemSchema.pick({
        filename: true,
        mimeType: true,
        contentBase64: true,
      }).parse({
        filename: req.body?.filename,
        mimeType: req.body?.mimeType,
        contentBase64: req.body?.contentBase64,
      });
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 500) : undefined;
      res.status(202).json(documentService.uploadNewVersion(id, { ...input, notes }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/library/documents/:id/download', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      const versionId =
        typeof req.query.versionId === 'string' && req.query.versionId.length > 0
          ? parseUuidParam(req.query.versionId, 'version')
          : undefined;
      const { buffer, filename, mimeType } = documentService.getDownloadPayload(id, versionId);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '_')}"`);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  });

  router.post('/library/documents/:id/reprocess', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document');
      const job = documentService.reprocessDocument(id);
      res.status(202).json({ job });
    } catch (error) {
      next(error);
    }
  });

  router.get('/library/jobs/:jobId', (req, res, next) => {
    try {
      const jobId = parseUuidParam(req.params.jobId, 'job');
      res.json({ job: documentService.getJob(jobId) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/library/jobs/:jobId/retry', (req, res, next) => {
    try {
      const jobId = parseUuidParam(req.params.jobId, 'job');
      res.status(202).json({ job: documentService.retryJob(jobId) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/library/collections', (_req, res) => {
    res.json({ collections: documentService.listLibrary().collections });
  });

  router.post('/library/collections', (req, res, next) => {
    try {
      const input = CreateCollectionSchema.parse(req.body);
      res.status(201).json({ collection: documentService.createCollection(input) });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/library/collections/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'collection');
      const input = UpdateCollectionSchema.parse(req.body);
      res.json({ collection: documentService.updateCollection(id, input) });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/library/collections/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'collection');
      res.json(documentService.deleteCollection(id));
    } catch (error) {
      next(error);
    }
  });

  router.get('/library/types', (_req, res) => {
    res.json({ documentTypes: documentService.listLibrary().documentTypes });
  });

  router.post('/library/types', (req, res, next) => {
    try {
      const input = CreateDocumentTypeSchema.parse(req.body);
      res.status(201).json({ documentType: documentService.createDocumentType(input) });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/library/types/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'document type');
      res.json(documentService.deleteDocumentType(id));
    } catch (error) {
      next(error);
    }
  });

  // Neo4j Knowledge Graph Routes (Prompt 3 — strictly Cypher-free REST contract)
  function parseCsvEnum<T extends string>(
    raw: unknown,
    allowed: readonly T[],
    label: string,
  ): T[] | undefined {
    if (typeof raw !== 'string' || raw.trim().length === 0) return undefined;
    const parts = raw
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (!allowed.includes(part as T)) {
        throw new ValidationError(`Invalid ${label}: "${part}"`);
      }
    }
    return parts as T[];
  }

  router.get('/kg/schema', (_req, res) => {
    res.json(kgService.getSchemaMetadata());
  });

  router.get('/kg/status', (_req, res) => {
    res.json(kgService.getStatus());
  });

  router.get('/kg/facets', (_req, res) => {
    res.json(kgService.getFacets());
  });

  router.get('/kg/views', (_req, res) => {
    res.json(kgService.getViews());
  });

  router.post('/kg/views', (req, res, next) => {
    try {
      const input = CreateSavedGraphViewSchema.parse(req.body);
      res.status(201).json({ view: kgService.saveView(input) });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/kg/views/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'saved graph view');
      res.json(kgService.deleteView(id));
    } catch (error) {
      next(error);
    }
  });

  router.get('/kg/graph', (req, res, next) => {
    try {
      let viewMode: GraphViewMode | undefined;
      if (typeof req.query.viewMode === 'string' && req.query.viewMode.length > 0) {
        if (!GRAPH_VIEW_MODES.includes(req.query.viewMode as GraphViewMode)) {
          throw new ValidationError(`Invalid graph view mode: "${req.query.viewMode}"`);
        }
        viewMode = req.query.viewMode as GraphViewMode;
      }
      const labels = parseCsvEnum<KgNodeLabel>(req.query.labels, KG_NODE_LABELS, 'node label');
      const relationshipTypes = parseCsvEnum<KgRelationshipType>(
        req.query.relationshipTypes,
        KG_RELATIONSHIP_TYPES,
        'relationship type',
      );
      const origins = parseCsvEnum<KgOrigin>(req.query.origins, KG_ORIGINS, 'origin');
      const statuses = parseCsvEnum<KgEdgeStatus>(req.query.statuses, KG_EDGE_STATUSES, 'status');
      const minConfidence =
        typeof req.query.minConfidence === 'string' && req.query.minConfidence.length > 0
          ? Number(req.query.minConfidence)
          : undefined;
      if (
        minConfidence !== undefined &&
        (Number.isNaN(minConfidence) || minConfidence < 0 || minConfidence > 1)
      ) {
        throw new ValidationError('minConfidence must be between 0 and 1');
      }
      const authorId =
        typeof req.query.authorId === 'string' && req.query.authorId.length > 0
          ? parseUuidParam(req.query.authorId, 'author')
          : undefined;
      const documentTypeId =
        typeof req.query.documentTypeId === 'string' && req.query.documentTypeId.length > 0
          ? parseUuidParam(req.query.documentTypeId, 'document type')
          : undefined;
      const focusNodeId =
        typeof req.query.focusNodeId === 'string' && req.query.focusNodeId.length > 0
          ? parseUuidParam(req.query.focusNodeId, 'focus node')
          : undefined;
      const depth =
        typeof req.query.depth === 'string' && req.query.depth.length > 0
          ? Number(req.query.depth)
          : undefined;
      if (depth !== undefined && (Number.isNaN(depth) || depth < 1 || depth > 4)) {
        throw new ValidationError('depth must be between 1 and 4');
      }
      const limit =
        typeof req.query.limit === 'string' && req.query.limit.length > 0
          ? Number(req.query.limit)
          : undefined;
      if (limit !== undefined && (Number.isNaN(limit) || limit < 1 || limit > 500)) {
        throw new ValidationError('limit must be between 1 and 500');
      }
      const offset =
        typeof req.query.offset === 'string' && req.query.offset.length > 0
          ? Number(req.query.offset)
          : undefined;
      if (offset !== undefined && (Number.isNaN(offset) || offset < 0)) {
        throw new ValidationError('offset must be a non-negative integer');
      }
      const query = typeof req.query.q === 'string' ? req.query.q : undefined;
      res.json(
        kgService.getGraph({
          viewMode,
          labels,
          relationshipTypes,
          origins,
          statuses,
          minConfidence,
          authorId,
          documentTypeId,
          focusNodeId,
          depth,
          query,
          limit,
          offset,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get('/kg/nodes/:id/details', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'node');
      res.json(kgService.getNodeDetails(id));
    } catch (error) {
      next(error);
    }
  });

  router.get('/kg/nodes/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'node');
      res.json({ node: kgService.getNode(id) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/kg/nodes', (req, res, next) => {
    try {
      const input = CreateKgNodeSchema.parse(req.body);
      res.status(201).json({ node: kgService.createNode(input) });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/kg/nodes/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'node');
      const input = UpdateKgNodeSchema.parse(req.body);
      res.json({ node: kgService.updateNode(id, input) });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/kg/nodes/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'node');
      const force = req.query.force === 'true';
      res.json(kgService.deleteNode(id, { force }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/kg/nodes/:id/neighborhood', (req, res, next) => {
    try {
      const nodeId = parseUuidParam(req.params.id, 'node');
      const depth =
        typeof req.query.depth === 'string' && req.query.depth.length > 0
          ? Number(req.query.depth)
          : 1;
      const directionRaw = typeof req.query.direction === 'string' ? req.query.direction : 'both';
      if (directionRaw !== 'in' && directionRaw !== 'out' && directionRaw !== 'both') {
        throw new ValidationError('direction must be in, out, or both');
      }
      const relationshipTypes = parseCsvEnum<KgRelationshipType>(
        req.query.relationshipTypes,
        KG_RELATIONSHIP_TYPES,
        'relationship type',
      );
      const statuses = parseCsvEnum<KgEdgeStatus>(req.query.statuses, KG_EDGE_STATUSES, 'status');
      const minConfidence =
        typeof req.query.minConfidence === 'string' && req.query.minConfidence.length > 0
          ? Number(req.query.minConfidence)
          : 0;
      res.json(
        kgService.getNeighborhood({
          nodeId,
          depth,
          direction: directionRaw,
          relationshipTypes,
          statuses,
          minConfidence,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get('/kg/paths', (req, res, next) => {
    try {
      const sourceId = parseUuidParam(String(req.query.sourceId ?? ''), 'source node');
      const targetId = parseUuidParam(String(req.query.targetId ?? ''), 'target node');
      const maxDepth =
        typeof req.query.maxDepth === 'string' && req.query.maxDepth.length > 0
          ? Number(req.query.maxDepth)
          : 4;
      const maxPaths =
        typeof req.query.maxPaths === 'string' && req.query.maxPaths.length > 0
          ? Number(req.query.maxPaths)
          : 5;
      const relationshipTypes = parseCsvEnum<KgRelationshipType>(
        req.query.relationshipTypes,
        KG_RELATIONSHIP_TYPES,
        'relationship type',
      );
      const minConfidence =
        typeof req.query.minConfidence === 'string' && req.query.minConfidence.length > 0
          ? Number(req.query.minConfidence)
          : 0;
      res.json(
        kgService.findPaths({
          sourceId,
          targetId,
          maxDepth,
          maxPaths,
          relationshipTypes,
          minConfidence,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.post('/kg/relationships', (req, res, next) => {
    try {
      const input = CreateKgRelationshipSchema.parse(req.body);
      res.status(201).json({ relationship: kgService.createRelationship(input) });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/kg/relationships/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'relationship');
      const input = UpdateKgRelationshipSchema.parse(req.body);
      res.json({ relationship: kgService.updateRelationship(id, input) });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/kg/relationships/:id', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'relationship');
      res.json(kgService.deleteRelationship(id));
    } catch (error) {
      next(error);
    }
  });

  router.get('/kg/outbox', (req, res, next) => {
    try {
      let status: KgSyncStatus | undefined;
      if (typeof req.query.status === 'string' && req.query.status.length > 0) {
        if (!KG_SYNC_STATUSES.includes(req.query.status as KgSyncStatus)) {
          throw new ValidationError(`Invalid sync outbox status: ${req.query.status}`);
        }
        status = req.query.status as KgSyncStatus;
      }
      res.json(kgService.listOutbox(status));
    } catch (error) {
      next(error);
    }
  });

  router.post('/kg/outbox/process', (_req, res, next) => {
    try {
      res.json(kgService.processOutbox());
    } catch (error) {
      next(error);
    }
  });

  router.post('/kg/outbox/:id/retry', (req, res, next) => {
    try {
      const id = parseUuidParam(req.params.id, 'outbox event');
      res.json({ event: kgService.retryOutboxEvent(id) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/kg/reconcile', (_req, res, next) => {
    try {
      res.json(kgService.reconcile());
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '40mb' }));

  const apiRouter = createApiRouter();
  app.use('/api/v1', apiRouter);
  // Keep /api backward-compatible alias for existing clients
  app.use('/api', apiRouter);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found' } });
  });

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues[0]?.message ?? 'Invalid request payload',
          details: err.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
      return;
    }
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      });
      return;
    }
    const syntaxErr = err as { status?: number; type?: string };
    if (syntaxErr?.type === 'entity.parse.failed') {
      res.status(400).json({
        error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON' },
      });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred' },
    });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir =
      path.basename(__dirname) === 'dist' ? __dirname : path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KnowledgeGraphor server running on http://0.0.0.0:${PORT}`);
  });
}

// Start server only when executed directly (allows importing createApp in tests)
const isEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isEntry) {
  startServer().catch((error) => {
    console.error('Failed to start KnowledgeGraphor server:', error);
    process.exit(1);
  });
}
