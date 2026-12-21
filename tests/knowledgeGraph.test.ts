import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  KG_NODE_LABELS,
  KG_RELATIONSHIP_CATALOGUE,
  KG_RELATIONSHIP_TYPES,
  KG_SCHEMA_VERSION,
} from '../shared/graphSchema.ts';
import { ExtractionPipeline } from '../server/extraction/pipeline.ts';
import {
  buildMergeNodeQuery,
  buildMergeRelationshipQuery,
  buildNeighborhoodQuery,
  buildShortestPathQuery,
} from '../server/graph/cypherQueries.ts';
import { GraphRepository } from '../server/graph/graphRepository.ts';
import { GraphSyncService } from '../server/graph/graphSyncService.ts';
import { DocumentRepository } from '../server/repositories/documentRepository.ts';
import { DocumentJobWorker } from '../server/services/documentJobWorker.ts';
import { DocumentService } from '../server/services/documentService.ts';
import { LocalFileStorage } from '../server/storage/localFileStorage.ts';

function createTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kg-graph-test-'));
  const graphRepo = new GraphRepository(path.join(tmpDir, 'knowledge-graph.json'));
  const docRepo = new DocumentRepository(path.join(tmpDir, 'documents-store.json'));
  const syncService = new GraphSyncService({
    outboxPath: path.join(tmpDir, 'graph-outbox.json'),
    graphRepo,
    documentRepo: docRepo,
  });
  const storage = new LocalFileStorage(path.join(tmpDir, 'files'));
  const worker = new DocumentJobWorker({
    repo: docRepo,
    storage,
    pipeline: new ExtractionPipeline(),
    graphSync: syncService,
  });
  const docService = new DocumentService({
    repo: docRepo,
    storage,
    worker,
    graphSync: syncService,
  });
  return { tmpDir, graphRepo, docRepo, syncService, storage, worker, docService };
}

describe('Neo4j Knowledge Graph Schema, Repository & Outbox Sync', () => {
  let env: ReturnType<typeof createTempEnv>;

  beforeEach(() => {
    env = createTempEnv();
  });

  afterEach(() => {
    fs.rmSync(env.tmpDir, { recursive: true, force: true });
  });

  it('applies versioned graph migrations and covers all 9 labels and 22 relationships', () => {
    const snap = env.graphRepo.snapshot();
    assert.equal(snap.schemaVersion, KG_SCHEMA_VERSION);
    assert.equal(snap.appliedMigrations.length, 2);
    assert.equal(KG_NODE_LABELS.length, 9);
    assert.equal(KG_RELATIONSHIP_TYPES.length, 22);

    // Every canonical label has a unique id constraint
    for (const label of KG_NODE_LABELS) {
      assert.ok(
        snap.constraints.some(
          (c) => c.label === label && c.property === 'id' && c.kind === 'UNIQUE',
        ),
        `Missing unique id constraint for ${label}`,
      );
    }

    // Categories include Person, Document, and Knowledge (with RELATED_TO shared)
    assert.ok(KG_RELATIONSHIP_CATALOGUE.AUTHORED.categories.includes('Person'));
    assert.ok(KG_RELATIONSHIP_CATALOGUE.IN_COLLECTION.categories.includes('Document'));
    assert.ok(KG_RELATIONSHIP_CATALOGUE.SUPPORTS.categories.includes('Knowledge'));
    assert.deepEqual(KG_RELATIONSHIP_CATALOGUE.RELATED_TO.categories, ['Document', 'Knowledge']);
  });

  it('enforces uniqueness constraints on node id, DocumentType.name, Collection.name, and Source.sourceKey', () => {
    const id = crypto.randomUUID();
    env.graphRepo.createNode({ id, label: 'Concept', displayName: 'Graph Theory' });
    assert.throws(
      () => env.graphRepo.createNode({ id, label: 'Concept', displayName: 'Duplicate ID' }),
      /uniqueness constraint/i,
    );

    env.graphRepo.createNode({
      label: 'Collection',
      displayName: 'Policies',
      properties: { name: 'Policies' },
    });
    assert.throws(
      () =>
        env.graphRepo.createNode({
          label: 'Collection',
          displayName: 'Policies duplicate',
          properties: { name: 'policies' },
        }),
      /uq_collection_name/,
    );

    env.graphRepo.createNode({
      label: 'Source',
      displayName: 'Drive',
      properties: { sourceKey: 'google-drive' },
    });
    assert.throws(
      () =>
        env.graphRepo.createNode({
          label: 'Source',
          displayName: 'Drive 2',
          properties: { sourceKey: 'google-drive' },
        }),
      /uq_source_source_key/,
    );
  });

  it('validates relationships, provenance properties, status updates, and safe deletion', () => {
    const alice = env.graphRepo.createNode({ label: 'Person', displayName: 'Alice' });
    const doc = env.graphRepo.createNode({ label: 'Document', displayName: 'Security Spec' });
    const evidence = env.graphRepo.createNode({
      label: 'Evidence',
      displayName: 'Page 2 Clause',
      properties: { documentId: doc.id },
    });

    // Reject self-loop
    assert.throws(
      () =>
        env.graphRepo.createRelationship({
          type: 'RELATED_TO',
          sourceId: doc.id,
          targetId: doc.id,
        }),
      /Self-referential/i,
    );

    // Reject invalid domain/range (Person -> HAS_TYPE -> Document)
    assert.throws(
      () =>
        env.graphRepo.createRelationship({
          type: 'HAS_TYPE',
          sourceId: alice.id,
          targetId: doc.id,
        }),
      /not allowed/i,
    );

    // Create relationship with full provenance
    const edge = env.graphRepo.createRelationship({
      type: 'AUTHORED',
      sourceId: alice.id,
      targetId: doc.id,
      origin: 'AI',
      confidence: 0.82,
      status: 'PROPOSED',
      evidenceIds: [evidence.id],
      notes: 'Extracted from signature block',
    });
    assert.equal(edge.origin, 'AI');
    assert.equal(edge.confidence, 0.82);
    assert.equal(edge.status, 'PROPOSED');
    assert.deepEqual(edge.evidenceIds, [evidence.id]);

    // Update provenance status to VALIDATED
    const validated = env.graphRepo.updateRelationship(edge.id, {
      status: 'VALIDATED',
      confidence: 1,
    });
    assert.equal(validated.status, 'VALIDATED');
    assert.equal(validated.confidence, 1);

    // Safe delete blocks deleting node with VALIDATED manual edge unless force=true
    assert.throws(() => env.graphRepo.deleteNode(alice.id), /validated manual links/i);
    const forced = env.graphRepo.deleteNode(alice.id, { force: true });
    assert.equal(forced.deletedNodeId, alice.id);
    assert.equal(forced.deletedEdgeCount, 1);
  });

  it('builds strictly parameterized Cypher and blocks injected labels/relationship types', () => {
    const query = buildMergeNodeQuery({
      id: crypto.randomUUID(),
      label: 'Document',
      displayName: "O'Brien's }) MATCH (x) DETACH DELETE x //",
      properties: { title: 'Test' },
      managedBySync: true,
      externalRefId: null,
      now: new Date().toISOString(),
    });
    assert.ok(query.query.includes('$displayName'));
    assert.ok(!query.query.includes('DETACH DELETE'));

    assert.throws(() =>
      buildMergeNodeQuery({
        id: crypto.randomUUID(),
        label: 'Document) DETACH DELETE (n' as never,
        displayName: 'x',
        properties: {},
        managedBySync: false,
        externalRefId: null,
        now: new Date().toISOString(),
      }),
    );

    assert.throws(() =>
      buildMergeRelationshipQuery({
        id: crypto.randomUUID(),
        type: 'RELATED_TO]->(x) // ' as never,
        sourceLabel: 'Document',
        sourceId: 'a',
        targetLabel: 'Concept',
        targetId: 'b',
        origin: 'MANUAL',
        confidence: 1,
        status: 'VALIDATED',
        evidenceIds: [],
        notes: '',
        managedBySync: false,
        now: new Date().toISOString(),
      }),
    );

    const nb = buildNeighborhoodQuery({ centerNodeId: 'id-1', depth: 99, direction: 'out' });
    assert.ok(nb.query.includes('*1..4'));
    const sp = buildShortestPathQuery({ sourceId: 'a', targetId: 'b', maxDepth: 99 });
    assert.ok(sp.query.includes('*..6'));
  });

  it('supports neighborhood traversal, shortest path search, and graph filtering', () => {
    const alice = env.graphRepo.createNode({ label: 'Person', displayName: 'Alice' });
    const org = env.graphRepo.createNode({ label: 'Organization', displayName: 'Acme Corp' });
    const doc = env.graphRepo.createNode({ label: 'Document', displayName: 'Architecture Plan' });
    const concept = env.graphRepo.createNode({ label: 'Concept', displayName: 'Zero Trust' });
    const isolated = env.graphRepo.createNode({ label: 'Concept', displayName: 'Isolated Topic' });

    env.graphRepo.createRelationship({
      type: 'MEMBER_OF',
      sourceId: alice.id,
      targetId: org.id,
      origin: 'MANUAL',
      confidence: 1,
      status: 'VALIDATED',
    });
    env.graphRepo.createRelationship({
      type: 'AUTHORED',
      sourceId: alice.id,
      targetId: doc.id,
      origin: 'METADATA',
      confidence: 0.9,
      status: 'VALIDATED',
    });
    env.graphRepo.createRelationship({
      type: 'DEFINES',
      sourceId: doc.id,
      targetId: concept.id,
      origin: 'AI',
      confidence: 0.55,
      status: 'PROPOSED',
    });

    // Neighborhood depth 1 vs 2
    const nb1 = env.graphRepo.queryNeighborhood({ nodeId: alice.id, depth: 1, direction: 'out' });
    assert.equal(nb1.nodes.length, 3); // Alice, Org, Doc
    const nb2 = env.graphRepo.queryNeighborhood({ nodeId: alice.id, depth: 2, direction: 'out' });
    assert.equal(nb2.nodes.length, 4); // + Concept

    // Shortest path org <-> concept (org - alice - doc - concept = 3 hops)
    const pathRes = env.graphRepo.queryPaths({
      sourceId: org.id,
      targetId: concept.id,
      maxDepth: 4,
    });
    assert.equal(pathRes.found, true);
    assert.equal(pathRes.paths[0].length, 3);

    // Disconnected node
    const noPath = env.graphRepo.queryPaths({
      sourceId: org.id,
      targetId: isolated.id,
      maxDepth: 4,
    });
    assert.equal(noPath.found, false);
    assert.equal(noPath.paths.length, 0);

    // Filtering by confidence & status
    const filtered = env.graphRepo.queryGraph({
      statuses: ['VALIDATED'],
      minConfidence: 0.85,
    });
    assert.equal(filtered.edges.length, 2);
  });

  it('synchronizes real documents idempotently via outbox, handles retries, reconciles drift, and cascades delete safely', async () => {
    const col = env.docService.createCollection({ name: 'Compliance', description: 'Policies' });
    const types = env.docService.listLibrary().documentTypes;
    const policyType = types.find((t) => t.name === 'Policy') ?? types[0];

    const imported = env.docService.importDocument(
      {
        filename: 'security-policy.md',
        mimeType: 'text/markdown',
        contentBase64: Buffer.from(
          '# Security Policy\n\nAll services require TLS encryption and rotating credentials.',
          'utf-8',
        ).toString('base64'),
        title: 'Security Policy v1',
        authors: ['Claire Laurent'],
        collectionIds: [col.id],
        documentTypeId: policyType.id,
        tags: ['security'],
        ocrRequested: false,
        allowDuplicate: false,
      },
      { autoStartWorker: false },
    );
    await env.worker.drainQueue();

    const docId = imported.document!.id;
    let graph = env.graphRepo.queryGraph();
    assert.equal(graph.counts.nodesByLabel.Document, 1);
    assert.equal(graph.counts.nodesByLabel.Person, 1);
    assert.equal(graph.counts.nodesByLabel.Collection, 1);
    assert.equal(graph.counts.nodesByLabel.DocumentType, 1);
    assert.equal(graph.counts.nodesByLabel.Source, 1);
    assert.ok(graph.counts.nodesByLabel.Evidence >= 1);
    assert.ok(graph.edges.some((e) => e.type === 'AUTHORED'));
    assert.ok(graph.edges.some((e) => e.type === 'HAS_TYPE'));
    assert.ok(graph.edges.some((e) => e.type === 'IN_COLLECTION'));
    assert.ok(graph.edges.some((e) => e.type === 'IMPORTED_FROM'));
    assert.ok(graph.edges.some((e) => e.type === 'HAS_EVIDENCE'));

    // Importing duplicate with allowDuplicate=true links DUPLICATE_OF
    const dup = env.docService.importDocument(
      {
        filename: 'security-policy-copy.md',
        mimeType: 'text/markdown',
        contentBase64: Buffer.from(
          '# Security Policy\n\nAll services require TLS encryption and rotating credentials.',
          'utf-8',
        ).toString('base64'),
        title: 'Security Policy Copy',
        authors: ['Claire Laurent'],
        collectionIds: [col.id],
        documentTypeId: policyType.id,
        tags: [],
        ocrRequested: false,
        allowDuplicate: true,
      },
      { autoStartWorker: false },
    );
    await env.worker.drainQueue();
    graph = env.graphRepo.queryGraph();
    assert.equal(graph.counts.nodesByLabel.Document, 2);
    assert.equal(graph.counts.nodesByLabel.Person, 1, 'Same author must not duplicate');
    assert.ok(
      graph.edges.some(
        (e) => e.type === 'DUPLICATE_OF' && e.sourceId === dup.document!.id && e.targetId === docId,
      ),
    );

    // Idempotency: replaying same idempotencyKey creates zero duplicates
    const nodeCountBefore = graph.counts.totalNodes;
    const edgeCountBefore = graph.counts.totalEdges;
    const ev = env.syncService.enqueue({
      eventType: 'DOCUMENT_UPSERTED',
      aggregateType: 'DOCUMENT',
      aggregateId: docId,
      idempotencyKey: `kg:doc-upsert:${docId}:v1`,
      payload: {},
    });
    assert.equal(ev.status, 'PROCESSED');
    graph = env.graphRepo.queryGraph();
    assert.equal(graph.counts.totalNodes, nodeCountBefore);
    assert.equal(graph.counts.totalEdges, edgeCountBefore);

    // Simulated transient failure -> logs error -> succeeds on retry
    let failOnce = true;
    env.syncService.setFailureHookForTests(() => {
      if (failOnce) {
        failOnce = false;
        throw new Error('Neo4j connection reset');
      }
    });
    const failedEv = env.syncService.enqueue({
      eventType: 'DOCUMENT_METADATA_UPDATED',
      aggregateType: 'DOCUMENT',
      aggregateId: docId,
      idempotencyKey: `kg:test-fail:${Date.now()}`,
      payload: {},
    });
    assert.equal(failedEv.status, 'FAILED');
    assert.equal(failedEv.attempts, 1);
    assert.match(failedEv.lastError ?? '', /connection reset/i);
    assert.ok(env.syncService.getLogs('ERROR').length >= 1);

    const retried = env.syncService.retryEvent(failedEv.id);
    assert.equal(retried.status, 'PROCESSED');
    assert.equal(retried.attempts, 2);
    env.syncService.setFailureHookForTests(null);

    // Reconciliation repairs deleted node drift
    env.graphRepo.deleteNode(docId, { force: true });
    assert.equal(env.graphRepo.queryGraph().counts.nodesByLabel.Document, 1);
    const report = env.syncService.reconcile();
    assert.equal(report.driftDetected, true);
    assert.equal(env.graphRepo.queryGraph().counts.nodesByLabel.Document, 2);

    // Deleting a document removes its Document & Evidence nodes, preserving shared Person/Collection/Type
    env.docService.deleteDocument(dup.document!.id);
    const afterDelete = env.graphRepo.queryGraph();
    assert.equal(afterDelete.counts.nodesByLabel.Document, 1);
    assert.equal(afterDelete.counts.nodesByLabel.Person, 1);
    assert.equal(afterDelete.counts.nodesByLabel.Collection, 1);
    assert.equal(afterDelete.counts.nodesByLabel.DocumentType, types.length);
    assert.ok(afterDelete.nodes.some((n) => n.id === policyType.id));
  });
});
