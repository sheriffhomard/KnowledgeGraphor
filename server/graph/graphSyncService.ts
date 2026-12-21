import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DocumentChunkRecord,
  DocumentCollectionRecord,
  DocumentTypeRecord,
  ManagedDocumentRecord,
} from '../../shared/documents.ts';
import type {
  KgOutboxEventRecord,
  KgReconciliationReport,
  KgSyncEventType,
  KgSyncLogRecord,
} from '../../shared/graphSchema.ts';
import { NotFoundError } from '../errors.ts';
import type { DocumentRepository } from '../repositories/documentRepository.ts';
import type { GraphRepository } from './graphRepository.ts';

/**
 * Deterministic UUID v5-style generator (SHA-1 truncated to RFC 4122 layout)
 * so synchronized nodes (Person, Source, Evidence, sync edges) never duplicate
 * across replays or reconciliations.
 */
const KG_UUID_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

export function deterministicUuid(key: string): string {
  const nsBytes = Buffer.from(KG_UUID_NAMESPACE.replace(/-/g, ''), 'hex');
  const hash = crypto.createHash('sha1').update(nsBytes).update(key, 'utf8').digest();
  hash[6] = (hash[6] & 0x0f) | 0x50; // version 5
  hash[8] = (hash[8] & 0x3f) | 0x80; // variant RFC 4122
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

interface OutboxStoreState {
  events: KgOutboxEventRecord[];
  logs: KgSyncLogRecord[];
}

function createEmptyOutbox(): OutboxStoreState {
  return { events: [], logs: [] };
}

export type OutboxApplyHook = (event: KgOutboxEventRecord) => void;

export class GraphSyncService {
  private readonly outboxPath: string;
  private readonly graphRepo: GraphRepository;
  private readonly documentRepo: DocumentRepository;
  private state: OutboxStoreState;
  private testFailureHook: ((event: KgOutboxEventRecord) => void) | null = null;

  constructor(deps: {
    outboxPath: string;
    graphRepo: GraphRepository;
    documentRepo: DocumentRepository;
  }) {
    this.outboxPath = path.resolve(deps.outboxPath);
    this.graphRepo = deps.graphRepo;
    this.documentRepo = deps.documentRepo;
    fs.mkdirSync(path.dirname(this.outboxPath), { recursive: true });
    this.state = this.load();
  }

  private load(): OutboxStoreState {
    if (!fs.existsSync(this.outboxPath)) {
      const fresh = createEmptyOutbox();
      this.persistAtomic(fresh);
      return fresh;
    }
    return JSON.parse(fs.readFileSync(this.outboxPath, 'utf-8')) as OutboxStoreState;
  }

  private persistAtomic(next: OutboxStoreState): void {
    const dir = path.dirname(this.outboxPath);
    const tmp = path.join(
      dir,
      `.${path.basename(this.outboxPath)}.${process.pid}.${Date.now()}.tmp`,
    );
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8');
    fs.renameSync(tmp, this.outboxPath);
  }

  private transact<T>(mutator: (draft: OutboxStoreState) => T): T {
    const working = structuredClone(this.state);
    const result = mutator(working);
    this.persistAtomic(working);
    this.state = working;
    return result;
  }

  private appendLog(
    draft: OutboxStoreState,
    entry: Omit<KgSyncLogRecord, 'id' | 'timestamp'>,
  ): void {
    draft.logs.unshift({
      id: crypto.randomUUID(),
      ...entry,
      timestamp: new Date().toISOString(),
    });
    if (draft.logs.length > 250) {
      draft.logs.length = 250;
    }
  }

  /** Used in automated tests to simulate transient Neo4j unavailability. */
  public setFailureHookForTests(hook: ((event: KgOutboxEventRecord) => void) | null): void {
    this.testFailureHook = hook;
  }

  public enqueue(input: {
    eventType: KgSyncEventType;
    aggregateType: 'DOCUMENT' | 'COLLECTION' | 'DOCUMENT_TYPE';
    aggregateId: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
    processImmediately?: boolean;
  }): KgOutboxEventRecord {
    const record = this.transact((draft) => {
      const existing = draft.events.find((e) => e.idempotencyKey === input.idempotencyKey);
      if (existing) return existing;

      const event: KgOutboxEventRecord = {
        id: crypto.randomUUID(),
        eventType: input.eventType,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        idempotencyKey: input.idempotencyKey,
        payload: structuredClone(input.payload),
        status: 'PENDING',
        attempts: 0,
        maxAttempts: 5,
        lastError: null,
        nextRetryAt: null,
        createdAt: new Date().toISOString(),
        processedAt: null,
      };
      draft.events.push(event);
      return event;
    });

    if (input.processImmediately !== false && record.status === 'PENDING') {
      this.processPending();
      return this.getEventById(record.id);
    }
    return structuredClone(record);
  }

  public listEvents(status?: 'PENDING' | 'PROCESSED' | 'FAILED'): KgOutboxEventRecord[] {
    return this.state.events
      .filter((e) => !status || e.status === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((e) => structuredClone(e));
  }

  public getLogs(level?: 'INFO' | 'WARNING' | 'ERROR'): KgSyncLogRecord[] {
    return this.state.logs
      .filter((l) => !level || l.level === level)
      .map((l) => structuredClone(l));
  }

  public getSummary(): {
    pending: number;
    processed: number;
    failed: number;
    recentErrors: KgSyncLogRecord[];
  } {
    let pending = 0;
    let processed = 0;
    let failed = 0;
    for (const ev of this.state.events) {
      if (ev.status === 'PENDING') pending += 1;
      else if (ev.status === 'PROCESSED') processed += 1;
      else failed += 1;
    }
    const recentErrors = this.state.logs.filter((l) => l.level === 'ERROR').slice(0, 10);
    return { pending, processed, failed, recentErrors: structuredClone(recentErrors) };
  }

  public getEventById(id: string): KgOutboxEventRecord {
    const ev = this.state.events.find((e) => e.id === id);
    if (!ev) throw new NotFoundError(`Graph sync outbox event ${id} not found`);
    return structuredClone(ev);
  }

  public processPending(): { processed: number; failed: number; remainingPending: number } {
    const pendingIds = this.state.events.filter((e) => e.status === 'PENDING').map((e) => e.id);

    let processed = 0;
    let failed = 0;

    for (const eventId of pendingIds) {
      const ok = this.processSingleEvent(eventId);
      if (ok) processed += 1;
      else failed += 1;
    }

    const remainingPending = this.state.events.filter((e) => e.status === 'PENDING').length;
    return { processed, failed, remainingPending };
  }

  public retryEvent(eventId: string): KgOutboxEventRecord {
    this.transact((draft) => {
      const ev = draft.events.find((e) => e.id === eventId);
      if (!ev) throw new NotFoundError(`Graph sync outbox event ${eventId} not found`);
      if (ev.status !== 'PROCESSED') {
        ev.status = 'PENDING';
        ev.nextRetryAt = null;
      }
    });
    this.processSingleEvent(eventId, { allowReplay: true });
    return this.getEventById(eventId);
  }

  private processSingleEvent(eventId: string, opts: { allowReplay?: boolean } = {}): boolean {
    const event = this.state.events.find((e) => e.id === eventId);
    if (!event) return false;
    if (event.status === 'PROCESSED' && !opts.allowReplay) {
      return true;
    }

    try {
      if (this.testFailureHook) {
        this.testFailureHook(event);
      }
      this.applyEvent(event);
      this.transact((draft) => {
        const target = draft.events.find((e) => e.id === eventId);
        if (!target) return;
        target.attempts += 1;
        target.status = 'PROCESSED';
        target.lastError = null;
        target.nextRetryAt = null;
        target.processedAt = new Date().toISOString();
        this.appendLog(draft, {
          eventId: target.id,
          operation: target.eventType,
          level: 'INFO',
          message: `Synced ${target.eventType} for ${target.aggregateType} ${target.aggregateId}`,
          details: { idempotencyKey: target.idempotencyKey, attempts: target.attempts },
        });
      });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown graph sync failure';
      this.transact((draft) => {
        const target = draft.events.find((e) => e.id === eventId);
        if (!target) return;
        target.attempts += 1;
        target.status = 'FAILED';
        target.lastError = message;
        const backoffMs = Math.min(60_000, 1_000 * 2 ** Math.max(0, target.attempts - 1));
        target.nextRetryAt = new Date(Date.now() + backoffMs).toISOString();
        this.appendLog(draft, {
          eventId: target.id,
          operation: target.eventType,
          level: 'ERROR',
          message: `Graph sync failed for ${target.eventType}: ${message}`,
          details: {
            aggregateId: target.aggregateId,
            attempts: target.attempts,
            nextRetryAt: target.nextRetryAt,
          },
        });
      });
      return false;
    }
  }

  private ensureUploadSource(): string {
    const sourceKey = 'local-upload';
    const sourceId = deterministicUuid(`Source:${sourceKey}`);
    this.graphRepo.upsertNode({
      id: sourceId,
      label: 'Source',
      displayName: 'Direct Upload',
      properties: {
        sourceKey,
        name: 'Direct Upload',
        kind: 'FILESYSTEM_UPLOAD',
      },
      managedBySync: true,
      externalRefId: sourceKey,
    });
    return sourceId;
  }

  private syncCollection(col: DocumentCollectionRecord): {
    nodesUpserted: number;
  } {
    this.graphRepo.upsertNode({
      id: col.id,
      label: 'Collection',
      displayName: col.name,
      properties: {
        name: col.name,
        description: col.description,
      },
      managedBySync: true,
      externalRefId: col.id,
    });
    return { nodesUpserted: 1 };
  }

  private syncDocumentType(docType: DocumentTypeRecord): { nodesUpserted: number } {
    this.graphRepo.upsertNode({
      id: docType.id,
      label: 'DocumentType',
      displayName: docType.name,
      properties: {
        name: docType.name,
        description: docType.description,
        isSystem: docType.isSystem,
      },
      managedBySync: true,
      externalRefId: docType.id,
    });
    return { nodesUpserted: 1 };
  }

  private syncDocumentFull(
    doc: ManagedDocumentRecord,
    chunks: DocumentChunkRecord[],
    collections: DocumentCollectionRecord[],
    docTypes: DocumentTypeRecord[],
    duplicateOfId?: string | null,
  ): {
    upsertedNodes: number;
    upsertedEdges: number;
    removedOrphanNodes: number;
    removedOrphanEdges: number;
  } {
    let upsertedNodes = 0;
    let upsertedEdges = 0;
    let removedOrphanNodes = 0;
    let removedOrphanEdges = 0;

    // 1. Upsert Document node
    this.graphRepo.upsertNode({
      id: doc.id,
      label: 'Document',
      displayName: doc.userMetadata.title || doc.originalFilename,
      properties: {
        title: doc.userMetadata.title || doc.originalFilename,
        originalFilename: doc.originalFilename,
        format: doc.format,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        sha256: doc.sha256,
        processingStatus: doc.processingStatus,
        currentVersionNumber: doc.currentVersionNumber,
        detectedLanguage: doc.extractedMetadata.detectedLanguage,
        tags: doc.userMetadata.tags,
      },
      managedBySync: true,
      externalRefId: doc.id,
    });
    upsertedNodes += 1;

    // 2. Link to Source (IMPORTED_FROM)
    const sourceId = this.ensureUploadSource();
    this.graphRepo.upsertRelationship({
      id: deterministicUuid(`rel:IMPORTED_FROM:${doc.id}:${sourceId}`),
      type: 'IMPORTED_FROM',
      sourceId: doc.id,
      targetId: sourceId,
      origin: 'RULE',
      confidence: 1,
      status: 'VALIDATED',
      notes: 'Imported through Document Management library',
      managedBySync: true,
    });
    upsertedEdges += 1;

    // Desired sync-managed outgoing/incoming edge IDs for this document
    const desiredEdgeIds = new Set<string>([
      deterministicUuid(`rel:IMPORTED_FROM:${doc.id}:${sourceId}`),
    ]);

    // 3. Link DocumentType (HAS_TYPE)
    if (doc.documentTypeId) {
      const docType = docTypes.find((t) => t.id === doc.documentTypeId);
      if (docType) {
        this.syncDocumentType(docType);
        const relId = deterministicUuid(`rel:HAS_TYPE:${doc.id}:${docType.id}`);
        this.graphRepo.upsertRelationship({
          id: relId,
          type: 'HAS_TYPE',
          sourceId: doc.id,
          targetId: docType.id,
          origin: 'METADATA',
          confidence: 1,
          status: 'VALIDATED',
          managedBySync: true,
        });
        desiredEdgeIds.add(relId);
        upsertedEdges += 1;
      }
    }

    // 4. Link Collections (IN_COLLECTION)
    for (const cid of doc.collectionIds) {
      const col = collections.find((c) => c.id === cid);
      if (col) {
        this.syncCollection(col);
        const relId = deterministicUuid(`rel:IN_COLLECTION:${doc.id}:${col.id}`);
        this.graphRepo.upsertRelationship({
          id: relId,
          type: 'IN_COLLECTION',
          sourceId: doc.id,
          targetId: col.id,
          origin: 'METADATA',
          confidence: 1,
          status: 'VALIDATED',
          managedBySync: true,
        });
        desiredEdgeIds.add(relId);
        upsertedEdges += 1;
      }
    }

    // 5. Link Authors (Person -> AUTHORED -> Document) from user + extracted metadata
    const authorNames = new Set<string>();
    for (const a of doc.userMetadata.authors) {
      if (a.trim()) authorNames.add(a.trim());
    }
    if (doc.extractedMetadata.author?.trim()) {
      authorNames.add(doc.extractedMetadata.author.trim());
    }
    for (const rawName of authorNames) {
      const normalized = rawName.toLowerCase();
      const personId = deterministicUuid(`Person:${normalized}`);
      this.graphRepo.upsertNode({
        id: personId,
        label: 'Person',
        displayName: rawName,
        properties: { name: rawName, normalizedName: normalized },
        managedBySync: true,
        externalRefId: normalized,
      });
      upsertedNodes += 1;

      const isUserAuthor = doc.userMetadata.authors.some(
        (a) => a.trim().toLowerCase() === normalized,
      );
      const relId = deterministicUuid(`rel:AUTHORED:${personId}:${doc.id}`);
      this.graphRepo.upsertRelationship({
        id: relId,
        type: 'AUTHORED',
        sourceId: personId,
        targetId: doc.id,
        origin: isUserAuthor ? 'MANUAL' : 'METADATA',
        confidence: isUserAuthor ? 1 : 0.85,
        status: isUserAuthor ? 'VALIDATED' : 'PROPOSED',
        managedBySync: true,
      });
      desiredEdgeIds.add(relId);
      upsertedEdges += 1;
    }

    // 6. Sync Evidence nodes from extracted chunks (capped at 15 representative chunks for graph clarity)
    const activeChunks = chunks.slice(0, 15);
    const activeEvidenceIds = new Set<string>();
    for (const chunk of activeChunks) {
      const evId = chunk.id;
      activeEvidenceIds.add(evId);
      this.graphRepo.upsertNode({
        id: evId,
        label: 'Evidence',
        displayName: `${doc.userMetadata.title || doc.originalFilename} · ${chunk.referenceLabel}`,
        properties: {
          documentId: doc.id,
          versionId: chunk.versionId,
          referenceLabel: chunk.referenceLabel,
          referenceType: chunk.referenceType,
          excerpt: chunk.text.slice(0, 320),
          wordCount: chunk.wordCount,
        },
        managedBySync: true,
        externalRefId: evId,
      });
      upsertedNodes += 1;

      const relId = deterministicUuid(`rel:HAS_EVIDENCE:${doc.id}:${evId}`);
      this.graphRepo.upsertRelationship({
        id: relId,
        type: 'HAS_EVIDENCE',
        sourceId: doc.id,
        targetId: evId,
        origin: 'RULE',
        confidence: 1,
        status: 'VALIDATED',
        evidenceIds: [evId],
        managedBySync: true,
      });
      desiredEdgeIds.add(relId);
      upsertedEdges += 1;
    }

    // 7. Optional duplicate link (DUPLICATE_OF)
    if (duplicateOfId && duplicateOfId !== doc.id) {
      const targetExists = this.graphRepo.snapshot().nodes.some((n) => n.id === duplicateOfId);
      if (targetExists) {
        const relId = deterministicUuid(`rel:DUPLICATE_OF:${doc.id}:${duplicateOfId}`);
        this.graphRepo.upsertRelationship({
          id: relId,
          type: 'DUPLICATE_OF',
          sourceId: doc.id,
          targetId: duplicateOfId,
          origin: 'RULE',
          confidence: 1,
          status: 'VALIDATED',
          notes: `Exact SHA-256 match (${doc.sha256.slice(0, 12)})`,
          managedBySync: true,
        });
        desiredEdgeIds.add(relId);
        upsertedEdges += 1;
      }
    }

    // 8. Prune stale sync-managed relationships for this document (preserve manual edges)
    const snap = this.graphRepo.snapshot();
    for (const edge of snap.edges) {
      if (!edge.managedBySync) continue;
      const belongsToDoc =
        (edge.sourceId === doc.id &&
          (edge.type === 'HAS_TYPE' ||
            edge.type === 'IN_COLLECTION' ||
            edge.type === 'HAS_EVIDENCE')) ||
        (edge.targetId === doc.id && edge.type === 'AUTHORED');
      if (belongsToDoc && !desiredEdgeIds.has(edge.id)) {
        this.graphRepo.deleteRelationship(edge.id);
        removedOrphanEdges += 1;
      }
    }

    // 9. Prune stale Evidence nodes owned by this document (older versions)
    for (const node of this.graphRepo.snapshot().nodes) {
      if (
        node.managedBySync &&
        node.label === 'Evidence' &&
        node.properties.documentId === doc.id &&
        !activeEvidenceIds.has(node.id)
      ) {
        const res = this.graphRepo.deleteNode(node.id, { force: true });
        removedOrphanNodes += 1;
        removedOrphanEdges += res.deletedEdgeCount;
      }
    }

    return { upsertedNodes, upsertedEdges, removedOrphanNodes, removedOrphanEdges };
  }

  private removeDocumentFromGraph(documentId: string): {
    removedNodes: number;
    removedEdges: number;
  } {
    const snap = this.graphRepo.snapshot();
    let removedNodes = 0;
    let removedEdges = 0;

    // Delete Evidence nodes owned solely by this document
    for (const node of snap.nodes) {
      if (node.label === 'Evidence' && node.properties.documentId === documentId) {
        const res = this.graphRepo.deleteNode(node.id, { force: true });
        removedNodes += 1;
        removedEdges += res.deletedEdgeCount;
      }
    }

    if (this.graphRepo.snapshot().nodes.some((n) => n.id === documentId)) {
      const res = this.graphRepo.deleteNode(documentId, { force: true });
      removedNodes += 1;
      removedEdges += res.deletedEdgeCount;
    }

    return { removedNodes, removedEdges };
  }

  private applyEvent(event: KgOutboxEventRecord): void {
    const docSnap = this.documentRepo.snapshot();

    switch (event.eventType) {
      case 'DOCUMENT_UPSERTED':
      case 'DOCUMENT_EXTRACTED':
      case 'DOCUMENT_METADATA_UPDATED':
      case 'DOCUMENT_VERSION_CREATED':
      case 'DOCUMENT_DUPLICATE_LINKED': {
        const doc = docSnap.documents.find((d) => d.id === event.aggregateId);
        if (!doc) {
          // Document already removed before outbox consumed — safe no-op
          return;
        }
        const chunks = docSnap.chunks
          .filter((c) => c.documentId === doc.id && c.versionId === doc.currentVersionId)
          .sort((a, b) => a.index - b.index);
        const dupId =
          typeof event.payload.duplicateOfId === 'string' ? event.payload.duplicateOfId : null;
        this.syncDocumentFull(doc, chunks, docSnap.collections, docSnap.documentTypes, dupId);
        break;
      }

      case 'DOCUMENT_DELETED': {
        this.removeDocumentFromGraph(event.aggregateId);
        break;
      }

      case 'COLLECTION_UPSERTED': {
        const col = docSnap.collections.find((c) => c.id === event.aggregateId);
        if (col) this.syncCollection(col);
        break;
      }

      case 'COLLECTION_DELETED': {
        if (this.graphRepo.snapshot().nodes.some((n) => n.id === event.aggregateId)) {
          this.graphRepo.deleteNode(event.aggregateId, { force: true });
        }
        break;
      }

      case 'DOCUMENT_TYPE_UPSERTED': {
        const dt = docSnap.documentTypes.find((t) => t.id === event.aggregateId);
        if (dt) this.syncDocumentType(dt);
        break;
      }

      case 'DOCUMENT_TYPE_DELETED': {
        if (this.graphRepo.snapshot().nodes.some((n) => n.id === event.aggregateId)) {
          this.graphRepo.deleteNode(event.aggregateId, { force: true });
        }
        break;
      }
    }
  }

  /**
   * Reconciles operational PostgreSQL/DocumentRepository state against Neo4j/GraphRepository.
   * Restores missing nodes/edges, repairs stale properties, and removes orphaned managed nodes.
   */
  public reconcile(): KgReconciliationReport {
    const startedAt = new Date().toISOString();
    const docSnap = this.documentRepo.snapshot();
    const issues: string[] = [];
    let upsertedNodes = 0;
    let upsertedEdges = 0;
    let removedOrphanNodes = 0;
    let removedOrphanEdges = 0;

    // 1. Reconcile Collections
    const graphBefore = this.graphRepo.snapshot();
    const existingColIds = new Set(
      graphBefore.nodes.filter((n) => n.label === 'Collection').map((n) => n.id),
    );
    for (const col of docSnap.collections) {
      if (!existingColIds.has(col.id)) {
        issues.push(`Missing Collection node in graph: ${col.name} (${col.id})`);
      }
      this.syncCollection(col);
      upsertedNodes += 1;
    }

    // 2. Reconcile DocumentTypes
    const existingTypeIds = new Set(
      graphBefore.nodes.filter((n) => n.label === 'DocumentType').map((n) => n.id),
    );
    for (const dt of docSnap.documentTypes) {
      if (!existingTypeIds.has(dt.id)) {
        issues.push(`Missing DocumentType node in graph: ${dt.name} (${dt.id})`);
      }
      this.syncDocumentType(dt);
      upsertedNodes += 1;
    }

    // 3. Reconcile Documents & Evidence
    const existingDocIds = new Set(
      graphBefore.nodes.filter((n) => n.label === 'Document').map((n) => n.id),
    );
    const activeDocIds = new Set(docSnap.documents.map((d) => d.id));
    for (const doc of docSnap.documents) {
      if (!existingDocIds.has(doc.id)) {
        issues.push(`Missing Document node in graph: ${doc.userMetadata.title} (${doc.id})`);
      }
      const chunks = docSnap.chunks
        .filter((c) => c.documentId === doc.id && c.versionId === doc.currentVersionId)
        .sort((a, b) => a.index - b.index);
      const res = this.syncDocumentFull(doc, chunks, docSnap.collections, docSnap.documentTypes);
      upsertedNodes += res.upsertedNodes;
      upsertedEdges += res.upsertedEdges;
      removedOrphanNodes += res.removedOrphanNodes;
      removedOrphanEdges += res.removedOrphanEdges;
    }

    // 4. Remove orphaned sync-managed Document / Collection / DocumentType nodes
    const activeColIds = new Set(docSnap.collections.map((c) => c.id));
    const activeTypeIds = new Set(docSnap.documentTypes.map((t) => t.id));
    for (const node of this.graphRepo.snapshot().nodes) {
      if (!node.managedBySync) continue;
      const isOrphanDoc = node.label === 'Document' && !activeDocIds.has(node.id);
      const isOrphanCol = node.label === 'Collection' && !activeColIds.has(node.id);
      const isOrphanType = node.label === 'DocumentType' && !activeTypeIds.has(node.id);
      const isOrphanEvidence =
        node.label === 'Evidence' &&
        typeof node.properties.documentId === 'string' &&
        !activeDocIds.has(node.properties.documentId);
      if (isOrphanDoc || isOrphanCol || isOrphanType || isOrphanEvidence) {
        issues.push(`Removed orphan managed ${node.label} node (${node.id})`);
        const res = this.graphRepo.deleteNode(node.id, { force: true });
        removedOrphanNodes += 1;
        removedOrphanEdges += res.deletedEdgeCount;
      }
    }

    const report: KgReconciliationReport = {
      startedAt,
      completedAt: new Date().toISOString(),
      checkedDocuments: docSnap.documents.length,
      checkedCollections: docSnap.collections.length,
      checkedDocumentTypes: docSnap.documentTypes.length,
      upsertedNodes,
      removedOrphanNodes,
      upsertedEdges,
      removedOrphanEdges,
      driftDetected: issues.length > 0,
      issues,
    };

    this.transact((draft) => {
      this.appendLog(draft, {
        eventId: null,
        operation: 'RECONCILE',
        level: issues.length > 0 ? 'WARNING' : 'INFO',
        message:
          issues.length > 0
            ? `Reconciliation repaired ${issues.length} drift issue(s)`
            : 'Reconciliation complete: operational and graph stores are in sync',
        details: {
          checkedDocuments: report.checkedDocuments,
          removedOrphanNodes: report.removedOrphanNodes,
          removedOrphanEdges: report.removedOrphanEdges,
        },
      });
    });

    return report;
  }
}
