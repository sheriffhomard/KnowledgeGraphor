import crypto from 'node:crypto';
import {
  ENTITY_TYPES,
  RELATIONSHIP_TYPE_REGISTRY,
  RELATIONSHIP_TYPES,
  SCHEMA_VERSION,
  isRelationshipAllowed,
  type CreateEntityInput,
  type CreateRelationshipInput,
  type EntityRecord,
  type EntityType,
  type GraphPayload,
  type OutboxEventRecord,
  type OutboxEventType,
  type OutboxStatus,
  type RelationshipRecord,
  type RelationshipType,
  type UpdateEntityInput,
  type UploadDocumentFileInput,
  type WorkspaceArchitectureSummary,
} from '../../shared/schema.ts';
import { ConflictError, NotFoundError, ValidationError } from '../errors.ts';
import {
  DEMO_ENTITIES,
  DEMO_ENTITY_IDS,
  DEMO_RELATIONSHIPS,
  demoRelationshipId,
} from '../fixtures/demoFixtures.ts';
import type { GraphProjectionRepository } from '../repositories/graphProjectionRepository.ts';
import type { OperationalRepository } from '../repositories/operationalRepository.ts';
import type { LocalFileStorage } from '../storage/localFileStorage.ts';
import type { OutboxProcessor } from './outboxProcessor.ts';

/**
 * KnowledgeGraphor Business Logic Service.
 * Enforces centralized schema rules, stable UUIDs, transactional outbox emission,
 * demo fixture isolation, and local document storage ownership.
 */

function makeOutboxEvent(params: {
  eventType: OutboxEventType;
  aggregateType: OutboxEventRecord['aggregateType'];
  aggregateId: string;
  idempotencyKey?: string;
  payload: Record<string, unknown>;
}): OutboxEventRecord {
  const id = crypto.randomUUID();
  return {
    id,
    eventType: params.eventType,
    aggregateType: params.aggregateType,
    aggregateId: params.aggregateId,
    idempotencyKey: params.idempotencyKey ?? `${params.eventType}:${params.aggregateId}:${id}`,
    payload: params.payload,
    status: 'PENDING',
    attempts: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
    processedAt: null,
  };
}

export class KnowledgeService {
  private readonly operationalRepo: OperationalRepository;
  private readonly graphRepo: GraphProjectionRepository;
  private readonly fileStorage: LocalFileStorage;
  private readonly outboxProcessor: OutboxProcessor;

  constructor(deps: {
    operationalRepo: OperationalRepository;
    graphRepo: GraphProjectionRepository;
    fileStorage: LocalFileStorage;
    outboxProcessor: OutboxProcessor;
  }) {
    this.operationalRepo = deps.operationalRepo;
    this.graphRepo = deps.graphRepo;
    this.fileStorage = deps.fileStorage;
    this.outboxProcessor = deps.outboxProcessor;
  }

  public getGraph(options: { includeDemo?: boolean } = {}): GraphPayload {
    const includeDemo = options.includeDemo ?? true;
    const snap = this.operationalRepo.snapshot();
    const visibleEntities = includeDemo
      ? snap.entities
      : snap.entities.filter((entity) => !entity.isDemo);
    const visibleIds = new Set(visibleEntities.map((entity) => entity.id));
    const visibleEdges = snap.relationships.filter(
      (edge) =>
        (includeDemo || !edge.isDemo) &&
        visibleIds.has(edge.sourceId) &&
        visibleIds.has(edge.targetId),
    );

    const entitiesByType = ENTITY_TYPES.reduce(
      (acc, type) => {
        acc[type] = 0;
        return acc;
      },
      {} as Record<EntityType, number>,
    );
    for (const entity of visibleEntities) {
      entitiesByType[entity.type] += 1;
    }

    const relationshipsByType = RELATIONSHIP_TYPES.reduce(
      (acc, type) => {
        acc[type] = 0;
        return acc;
      },
      {} as Record<RelationshipType, number>,
    );
    for (const edge of visibleEdges) {
      relationshipsByType[edge.type] += 1;
    }

    const projSummary = this.graphRepo.getSummary();
    const pendingOutboxEvents = snap.outboxEvents.filter((e) => e.status === 'PENDING').length;
    const processedOutboxEvents = snap.outboxEvents.filter((e) => e.status === 'PROCESSED').length;
    const failedOutboxEvents = snap.outboxEvents.filter((e) => e.status === 'FAILED').length;

    return {
      nodes: visibleEntities,
      edges: visibleEdges,
      counts: {
        entitiesByType,
        relationshipsByType,
        totalEntities: visibleEntities.length,
        totalRelationships: visibleEdges.length,
        demoEntities: snap.entities.filter((e) => e.isDemo).length,
        userEntities: snap.entities.filter((e) => !e.isDemo).length,
      },
      projection: {
        nodeCount: projSummary.nodeCount,
        edgeCount: projSummary.edgeCount,
        pendingOutboxEvents,
        processedOutboxEvents,
        failedOutboxEvents,
        lastSyncedAt: projSummary.lastSyncedAt,
      },
    };
  }

  public listEntities(
    filter: { type?: EntityType; includeDemo?: boolean; query?: string } = {},
  ): EntityRecord[] {
    const includeDemo = filter.includeDemo ?? true;
    const query = filter.query?.trim().toLowerCase() ?? '';
    return this.operationalRepo
      .snapshot()
      .entities.filter((entity) => {
        if (!includeDemo && entity.isDemo) return false;
        if (filter.type && entity.type !== filter.type) return false;
        if (query) {
          const matchesTitle = entity.title.toLowerCase().includes(query);
          const matchesDesc = entity.description.toLowerCase().includes(query);
          const matchesId = entity.id.toLowerCase().includes(query);
          const matchesFile = entity.file?.originalFilename.toLowerCase().includes(query) ?? false;
          if (!matchesTitle && !matchesDesc && !matchesId && !matchesFile) return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getEntityById(id: string): EntityRecord {
    const entity = this.operationalRepo.snapshot().entities.find((item) => item.id === id);
    if (!entity) {
      throw new NotFoundError(`Entity ${id} not found`);
    }
    return entity;
  }

  public createEntity(input: CreateEntityInput): EntityRecord {
    const now = new Date().toISOString();
    const record: EntityRecord = {
      id: crypto.randomUUID(),
      type: input.type,
      title: input.title,
      description: input.description ?? '',
      metadata: input.metadata ?? {},
      file: null,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };

    this.operationalRepo.transact((draft) => {
      draft.entities.push(record);
      draft.outboxEvents.push(
        makeOutboxEvent({
          eventType: 'ENTITY_CREATED',
          aggregateType: 'ENTITY',
          aggregateId: record.id,
          idempotencyKey: `ENTITY_CREATED:${record.id}:v1`,
          payload: { id: record.id, type: record.type, title: record.title, isDemo: false },
        }),
      );
    });

    this.outboxProcessor.processPending();
    return record;
  }

  public updateEntity(id: string, input: UpdateEntityInput): EntityRecord {
    const updated = this.operationalRepo.transact((draft) => {
      const entity = draft.entities.find((item) => item.id === id);
      if (!entity) {
        throw new NotFoundError(`Entity ${id} not found`);
      }
      if (input.title !== undefined) entity.title = input.title;
      if (input.description !== undefined) entity.description = input.description;
      if (input.metadata !== undefined) entity.metadata = { ...input.metadata };
      entity.updatedAt = new Date().toISOString();

      draft.outboxEvents.push(
        makeOutboxEvent({
          eventType: 'ENTITY_UPDATED',
          aggregateType: 'ENTITY',
          aggregateId: entity.id,
          payload: { id: entity.id, type: entity.type, title: entity.title, isDemo: entity.isDemo },
        }),
      );

      return {
        ...entity,
        metadata: { ...entity.metadata },
        file: entity.file ? { ...entity.file } : null,
      };
    });

    this.outboxProcessor.processPending();
    return updated;
  }

  public deleteEntity(id: string): { deletedEntityId: string; deletedRelationshipCount: number } {
    const outcome = this.operationalRepo.transact((draft) => {
      const index = draft.entities.findIndex((item) => item.id === id);
      if (index === -1) {
        throw new NotFoundError(`Entity ${id} not found`);
      }
      const [removed] = draft.entities.splice(index, 1);

      const remainingEdges: RelationshipRecord[] = [];
      let deletedRelationshipCount = 0;
      for (const edge of draft.relationships) {
        if (edge.sourceId === id || edge.targetId === id) {
          deletedRelationshipCount += 1;
          draft.outboxEvents.push(
            makeOutboxEvent({
              eventType: 'RELATIONSHIP_DELETED',
              aggregateType: 'RELATIONSHIP',
              aggregateId: edge.id,
              idempotencyKey: `RELATIONSHIP_DELETED:${edge.id}`,
              payload: { id: edge.id },
            }),
          );
        } else {
          remainingEdges.push(edge);
        }
      }
      draft.relationships = remainingEdges;

      draft.outboxEvents.push(
        makeOutboxEvent({
          eventType: 'ENTITY_DELETED',
          aggregateType: 'ENTITY',
          aggregateId: removed.id,
          idempotencyKey: `ENTITY_DELETED:${removed.id}`,
          payload: { id: removed.id },
        }),
      );

      return { removed, deletedRelationshipCount };
    });

    if (outcome.removed.file) {
      this.fileStorage.deleteFile(outcome.removed.file.storageKey);
    }

    this.outboxProcessor.processPending();
    return {
      deletedEntityId: id,
      deletedRelationshipCount: outcome.deletedRelationshipCount,
    };
  }

  public attachFileToDocument(entityId: string, fileInput: UploadDocumentFileInput): EntityRecord {
    const existing = this.getEntityById(entityId);
    if (existing.type !== 'DOCUMENT') {
      throw new ValidationError('Files can only be attached to entities of type DOCUMENT');
    }

    const previousStorageKey = existing.file?.storageKey ?? null;
    const savedMeta = this.fileStorage.saveBase64File(fileInput);

    try {
      const updated = this.operationalRepo.transact((draft) => {
        const entity = draft.entities.find((item) => item.id === entityId);
        if (!entity) {
          throw new NotFoundError(`Document ${entityId} not found`);
        }
        entity.file = savedMeta;
        entity.updatedAt = new Date().toISOString();
        draft.outboxEvents.push(
          makeOutboxEvent({
            eventType: 'DOCUMENT_FILE_STORED',
            aggregateType: 'DOCUMENT_FILE',
            aggregateId: entity.id,
            payload: {
              entityId: entity.id,
              storageKey: savedMeta.storageKey,
              originalFilename: savedMeta.originalFilename,
              sizeBytes: savedMeta.sizeBytes,
              sha256: savedMeta.sha256,
            },
          }),
        );
        return { ...entity, metadata: { ...entity.metadata }, file: { ...savedMeta } };
      });

      if (previousStorageKey) {
        this.fileStorage.deleteFile(previousStorageKey);
      }

      this.outboxProcessor.processPending();
      return updated;
    } catch (error) {
      // Avoid orphaned file on disk if operational transaction fails
      this.fileStorage.deleteFile(savedMeta.storageKey);
      throw error;
    }
  }

  public getDocumentFile(entityId: string): { buffer: Buffer; filename: string; mimeType: string } {
    const entity = this.getEntityById(entityId);
    if (!entity.file) {
      throw new NotFoundError('This document does not have an attached file');
    }
    const buffer = this.fileStorage.readFileBuffer(entity.file.storageKey);
    return {
      buffer,
      filename: entity.file.originalFilename,
      mimeType: entity.file.mimeType,
    };
  }

  public removeDocumentFile(entityId: string): EntityRecord {
    const result = this.operationalRepo.transact((draft) => {
      const entity = draft.entities.find((item) => item.id === entityId);
      if (!entity) {
        throw new NotFoundError(`Entity ${entityId} not found`);
      }
      if (!entity.file) {
        throw new NotFoundError('This document does not have an attached file');
      }
      const oldMeta = entity.file;
      entity.file = null;
      entity.updatedAt = new Date().toISOString();
      draft.outboxEvents.push(
        makeOutboxEvent({
          eventType: 'DOCUMENT_FILE_DELETED',
          aggregateType: 'DOCUMENT_FILE',
          aggregateId: entity.id,
          payload: { entityId: entity.id, storageKey: oldMeta.storageKey },
        }),
      );
      return {
        oldStorageKey: oldMeta.storageKey,
        entity: { ...entity, metadata: { ...entity.metadata }, file: null },
      };
    });

    this.fileStorage.deleteFile(result.oldStorageKey);
    this.outboxProcessor.processPending();
    return result.entity;
  }

  public createRelationship(input: CreateRelationshipInput): RelationshipRecord {
    const snap = this.operationalRepo.snapshot();
    const source = snap.entities.find((e) => e.id === input.sourceId);
    if (!source) {
      throw new NotFoundError(`Source entity ${input.sourceId} not found`);
    }
    const target = snap.entities.find((e) => e.id === input.targetId);
    if (!target) {
      throw new NotFoundError(`Target entity ${input.targetId} not found`);
    }

    if (!isRelationshipAllowed(input.type, source.type, target.type)) {
      throw new ValidationError(
        `Relationship ${input.type} is not permitted from ${source.type} to ${target.type} under the centralized graph schema`,
      );
    }

    const duplicate = snap.relationships.find(
      (r) =>
        r.type === input.type && r.sourceId === input.sourceId && r.targetId === input.targetId,
    );
    if (duplicate) {
      throw new ConflictError(
        `A ${input.type} relationship already exists between "${source.title}" and "${target.title}"`,
      );
    }

    const definition = RELATIONSHIP_TYPE_REGISTRY[input.type];
    const record: RelationshipRecord = {
      id: crypto.randomUUID(),
      type: input.type,
      sourceId: input.sourceId,
      targetId: input.targetId,
      label: input.label?.trim() || definition.label,
      notes: input.notes ?? '',
      isDemo: source.isDemo && target.isDemo,
      createdAt: new Date().toISOString(),
    };

    this.operationalRepo.transact((draft) => {
      draft.relationships.push(record);
      draft.outboxEvents.push(
        makeOutboxEvent({
          eventType: 'RELATIONSHIP_CREATED',
          aggregateType: 'RELATIONSHIP',
          aggregateId: record.id,
          idempotencyKey: `RELATIONSHIP_CREATED:${record.id}:v1`,
          payload: {
            id: record.id,
            type: record.type,
            sourceId: record.sourceId,
            targetId: record.targetId,
            isDemo: record.isDemo,
          },
        }),
      );
    });

    this.outboxProcessor.processPending();
    return record;
  }

  public deleteRelationship(id: string): { deletedRelationshipId: string } {
    this.operationalRepo.transact((draft) => {
      const index = draft.relationships.findIndex((r) => r.id === id);
      if (index === -1) {
        throw new NotFoundError(`Relationship ${id} not found`);
      }
      draft.relationships.splice(index, 1);
      draft.outboxEvents.push(
        makeOutboxEvent({
          eventType: 'RELATIONSHIP_DELETED',
          aggregateType: 'RELATIONSHIP',
          aggregateId: id,
          idempotencyKey: `RELATIONSHIP_DELETED:${id}`,
          payload: { id },
        }),
      );
    });

    this.outboxProcessor.processPending();
    return { deletedRelationshipId: id };
  }

  public listOutboxEvents(status?: OutboxStatus): OutboxEventRecord[] {
    return this.operationalRepo
      .snapshot()
      .outboxEvents.filter((event) => (status ? event.status === status : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public processPendingOutbox() {
    return this.outboxProcessor.processPending();
  }

  public replayOutboxEvent(eventId: string) {
    return this.outboxProcessor.replayEvent(eventId);
  }

  public loadDemoFixtures(): { loadedEntities: number; loadedRelationships: number } {
    const now = new Date().toISOString();
    const result = this.operationalRepo.transact((draft) => {
      let loadedEntities = 0;
      let loadedRelationships = 0;

      for (const seed of DEMO_ENTITIES) {
        const id = DEMO_ENTITY_IDS[seed.key];
        if (draft.entities.some((e) => e.id === id)) continue;
        const record: EntityRecord = {
          id,
          type: seed.type,
          title: seed.title,
          description: seed.description,
          metadata: { ...seed.metadata },
          file: null,
          isDemo: true,
          createdAt: now,
          updatedAt: now,
        };
        draft.entities.push(record);
        draft.outboxEvents.push(
          makeOutboxEvent({
            eventType: 'ENTITY_CREATED',
            aggregateType: 'ENTITY',
            aggregateId: record.id,
            idempotencyKey: `DEMO_ENTITY_CREATED:${record.id}`,
            payload: { id: record.id, type: record.type, title: record.title, isDemo: true },
          }),
        );
        loadedEntities += 1;
      }

      DEMO_RELATIONSHIPS.forEach((seed, index) => {
        const id = demoRelationshipId(index);
        if (draft.relationships.some((r) => r.id === id)) return;
        const sourceId = DEMO_ENTITY_IDS[seed.sourceKey];
        const targetId = DEMO_ENTITY_IDS[seed.targetKey];
        const def = RELATIONSHIP_TYPE_REGISTRY[seed.type];
        const record: RelationshipRecord = {
          id,
          type: seed.type,
          sourceId,
          targetId,
          label: def.label,
          notes: seed.notes,
          isDemo: true,
          createdAt: now,
        };
        draft.relationships.push(record);
        draft.outboxEvents.push(
          makeOutboxEvent({
            eventType: 'RELATIONSHIP_CREATED',
            aggregateType: 'RELATIONSHIP',
            aggregateId: record.id,
            idempotencyKey: `DEMO_RELATIONSHIP_CREATED:${record.id}`,
            payload: {
              id: record.id,
              type: record.type,
              sourceId: record.sourceId,
              targetId: record.targetId,
              isDemo: true,
            },
          }),
        );
        loadedRelationships += 1;
      });

      if (loadedEntities > 0 || loadedRelationships > 0) {
        draft.outboxEvents.push(
          makeOutboxEvent({
            eventType: 'DEMO_FIXTURES_LOADED',
            aggregateType: 'WORKSPACE',
            aggregateId: 'demo-fixtures',
            payload: { loadedEntities, loadedRelationships },
          }),
        );
      }

      return { loadedEntities, loadedRelationships };
    });

    this.outboxProcessor.processPending();
    return result;
  }

  public clearDemoFixtures(): { removedEntities: number; removedRelationships: number } {
    const result = this.operationalRepo.transact((draft) => {
      const demoEntityIds = new Set(draft.entities.filter((e) => e.isDemo).map((e) => e.id));
      const beforeEntities = draft.entities.length;
      const beforeRelationships = draft.relationships.length;

      draft.entities = draft.entities.filter((e) => !e.isDemo);
      draft.relationships = draft.relationships.filter(
        (r) => !r.isDemo && !demoEntityIds.has(r.sourceId) && !demoEntityIds.has(r.targetId),
      );

      const removedEntities = beforeEntities - draft.entities.length;
      const removedRelationships = beforeRelationships - draft.relationships.length;

      if (removedEntities > 0 || removedRelationships > 0) {
        draft.outboxEvents.push(
          makeOutboxEvent({
            eventType: 'DEMO_FIXTURES_CLEARED',
            aggregateType: 'WORKSPACE',
            aggregateId: 'demo-fixtures',
            payload: { removedEntities, removedRelationships },
          }),
        );
      }

      return { removedEntities, removedRelationships };
    });

    this.outboxProcessor.processPending();
    return result;
  }

  public getArchitectureSummary(): WorkspaceArchitectureSummary {
    const snap = this.operationalRepo.snapshot();
    const storageStats = this.fileStorage.getStats();
    return {
      schemaVersion: SCHEMA_VERSION,
      activeRuntime: {
        apiServer: 'Express + TypeScript (modular monolith)',
        operationalStore: `Versioned atomic JSON store (migration v${snap.schemaVersion})`,
        graphProjection: 'Idempotent in-process graph projection',
        fileStorage: `Local filesystem adapter (${storageStats.baseDirectory})`,
        outboxProcessor: 'Synchronous idempotent outbox consumer',
      },
      metrics: {
        userEntities: snap.entities.filter((e) => !e.isDemo).length,
        demoEntities: snap.entities.filter((e) => e.isDemo).length,
        relationships: snap.relationships.length,
        storedFilesCount: storageStats.count,
        storedFilesBytes: storageStats.totalBytes,
        outboxPending: snap.outboxEvents.filter((e) => e.status === 'PENDING').length,
        outboxProcessed: snap.outboxEvents.filter((e) => e.status === 'PROCESSED').length,
        outboxFailed: snap.outboxEvents.filter((e) => e.status === 'FAILED').length,
      },
    };
  }
}
