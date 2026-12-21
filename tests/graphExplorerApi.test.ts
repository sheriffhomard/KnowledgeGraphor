import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  CreateSavedGraphViewSchema,
  GRAPH_VIEW_MODES,
  GRAPH_VIEW_REGISTRY,
  GraphFilterStateSchema,
} from '../shared/graphViews.ts';
import { ExtractionPipeline } from '../server/extraction/pipeline.ts';
import { GraphRepository } from '../server/graph/graphRepository.ts';
import { GraphService } from '../server/graph/graphService.ts';
import { GraphSyncService } from '../server/graph/graphSyncService.ts';
import { SavedGraphViewsRepository } from '../server/graph/savedViewsRepository.ts';
import { DocumentRepository } from '../server/repositories/documentRepository.ts';
import { DocumentJobWorker } from '../server/services/documentJobWorker.ts';
import { DocumentService } from '../server/services/documentService.ts';
import { LocalFileStorage } from '../server/storage/localFileStorage.ts';

function createTempExplorerEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kg-explorer-test-'));
  const graphRepo = new GraphRepository(path.join(tmpDir, 'knowledge-graph.json'));
  const docRepo = new DocumentRepository(path.join(tmpDir, 'documents-store.json'));
  const savedViewsRepo = new SavedGraphViewsRepository(path.join(tmpDir, 'saved-graph-views.json'));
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
  const kgService = new GraphService({
    graphRepo,
    syncService,
    documentRepo: docRepo,
    savedViewsRepo,
  });
  return { tmpDir, graphRepo, docRepo, savedViewsRepo, syncService, worker, docService, kgService };
}

describe('Graph-First Explorer API, Views, Pagination & Saved Views', () => {
  let env: ReturnType<typeof createTempExplorerEnv>;

  beforeEach(() => {
    env = createTempExplorerEnv();
  });

  afterEach(() => {
    fs.rmSync(env.tmpDir, { recursive: true, force: true });
  });

  it('returns genuine empty graph, facets, and saved views on a fresh workspace', () => {
    const graph = env.kgService.getGraph({});
    assert.equal(graph.nodes.length, 0);
    assert.equal(graph.edges.length, 0);
    assert.equal(graph.counts.totalNodes, 0);
    assert.equal(graph.totalMatchingNodes, 0);
    assert.equal(graph.truncated, false);

    const facets = env.kgService.getFacets();
    assert.deepEqual(facets.authors, []);
    assert.deepEqual(facets.documentTypes, []);

    const views = env.kgService.getViews();
    assert.equal(views.savedViews.length, 0);
    assert.equal(Object.keys(views.specializedViews).length, 7);
  });

  it('serves all 7 specialized graph views over the same underlying graph model', () => {
    const alice = env.kgService.createNode({
      label: 'Person',
      displayName: 'Alice Martin',
      properties: {},
    });
    const org = env.kgService.createNode({
      label: 'Organization',
      displayName: 'Acme Labs',
      properties: {},
    });
    const doc = env.kgService.createNode({
      label: 'Document',
      displayName: 'Zero Trust Handbook',
      properties: {},
    });
    const docType = env.kgService.createNode({
      label: 'DocumentType',
      displayName: 'Handbook',
      properties: { name: 'Handbook' },
    });
    const concept = env.kgService.createNode({
      label: 'Concept',
      displayName: 'Zero Trust',
      properties: { description: 'Never trust, always verify.' },
    });
    const entity = env.kgService.createNode({
      label: 'Entity',
      displayName: 'mTLS Gateway',
      properties: {},
    });
    const source = env.kgService.createNode({
      label: 'Source',
      displayName: 'Direct Upload',
      properties: { sourceKey: 'direct-upload' },
    });
    const evidence = env.kgService.createNode({
      label: 'Evidence',
      displayName: 'Page 1 excerpt',
      properties: { documentId: doc.id },
    });

    env.kgService.createRelationship({
      type: 'MEMBER_OF',
      sourceId: alice.id,
      targetId: org.id,
      origin: 'MANUAL',
      confidence: 1,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });
    env.kgService.createRelationship({
      type: 'AUTHORED',
      sourceId: alice.id,
      targetId: doc.id,
      origin: 'METADATA',
      confidence: 1,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });
    env.kgService.createRelationship({
      type: 'HAS_TYPE',
      sourceId: doc.id,
      targetId: docType.id,
      origin: 'METADATA',
      confidence: 1,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });
    env.kgService.createRelationship({
      type: 'DEFINES',
      sourceId: doc.id,
      targetId: concept.id,
      origin: 'RULE',
      confidence: 0.9,
      status: 'VALIDATED',
      evidenceIds: [evidence.id],
      notes: '',
    });
    env.kgService.createRelationship({
      type: 'MENTIONS',
      sourceId: doc.id,
      targetId: entity.id,
      origin: 'AI',
      confidence: 0.8,
      status: 'PROPOSED',
      evidenceIds: [evidence.id],
      notes: '',
    });
    env.kgService.createRelationship({
      type: 'IMPORTED_FROM',
      sourceId: doc.id,
      targetId: source.id,
      origin: 'METADATA',
      confidence: 1,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });
    env.kgService.createRelationship({
      type: 'HAS_EVIDENCE',
      sourceId: doc.id,
      targetId: evidence.id,
      origin: 'METADATA',
      confidence: 1,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });

    assert.equal(GRAPH_VIEW_MODES.length, 7);
    for (const mode of GRAPH_VIEW_MODES) {
      const def = GRAPH_VIEW_REGISTRY[mode];
      const result = env.kgService.getGraph({ viewMode: mode });
      assert.ok(result.nodes.length > 0, `Expected nodes for viewMode=${mode}`);
      for (const n of result.nodes) {
        assert.ok(
          def.defaultLabels.includes(n.label),
          `Unexpected label ${n.label} in viewMode=${mode}`,
        );
      }
      for (const e of result.edges) {
        assert.ok(
          def.defaultRelationshipTypes.includes(e.type),
          `Unexpected edge type ${e.type} in viewMode=${mode}`,
        );
      }
    }

    const orgView = env.kgService.getGraph({ viewMode: 'organization' });
    assert.ok(orgView.nodes.some((n) => n.id === org.id));
    assert.ok(!orgView.nodes.some((n) => n.id === source.id));

    const provView = env.kgService.getGraph({ viewMode: 'provenance' });
    assert.ok(provView.nodes.some((n) => n.id === source.id));
    assert.ok(provView.nodes.some((n) => n.id === evidence.id));
    assert.ok(!provView.nodes.some((n) => n.id === org.id));
  });

  it('filters server-side by authorId and documentTypeId and exposes real facet counts', async () => {
    const types = env.docService.listLibrary().documentTypes;
    const policyType = types.find((t) => t.name === 'Policy') ?? types[0];
    const reportType = types.find((t) => t.name === 'Report') ?? types[1];

    env.docService.importDocument(
      {
        filename: 'policy-a.md',
        mimeType: 'text/markdown',
        contentBase64: Buffer.from('# Policy A\n\nGovernance controls.', 'utf-8').toString(
          'base64',
        ),
        title: 'Policy A',
        authors: ['Claire Laurent'],
        collectionIds: [],
        documentTypeId: policyType.id,
        tags: ['governance'],
        ocrRequested: false,
        allowDuplicate: false,
      },
      { autoStartWorker: false },
    );
    env.docService.importDocument(
      {
        filename: 'report-b.md',
        mimeType: 'text/markdown',
        contentBase64: Buffer.from('# Report B\n\nQuarterly metrics.', 'utf-8').toString('base64'),
        title: 'Report B',
        authors: ['Marc Dupuis'],
        collectionIds: [],
        documentTypeId: reportType.id,
        tags: ['metrics'],
        ocrRequested: false,
        allowDuplicate: false,
      },
      { autoStartWorker: false },
    );
    await env.worker.drainQueue();

    const facets = env.kgService.getFacets();
    assert.equal(facets.authors.length, 2);
    assert.ok(facets.authors.every((a) => a.documentCount === 1));
    assert.ok(facets.documentTypes.some((dt) => dt.id === policyType.id && dt.documentCount === 1));

    const claire = facets.authors.find((a) => a.name === 'Claire Laurent')!;
    const byAuthor = env.kgService.getGraph({ authorId: claire.id });
    assert.ok(byAuthor.nodes.some((n) => n.label === 'Document' && n.displayName === 'Policy A'));
    assert.ok(!byAuthor.nodes.some((n) => n.label === 'Document' && n.displayName === 'Report B'));

    const byType = env.kgService.getGraph({ documentTypeId: reportType.id });
    assert.ok(byType.nodes.some((n) => n.label === 'Document' && n.displayName === 'Report B'));
    assert.ok(!byType.nodes.some((n) => n.label === 'Document' && n.displayName === 'Policy A'));
  });

  it('handles large neighborhoods with progressive depth loading and pagination', () => {
    const hub = env.kgService.createNode({
      label: 'Concept',
      displayName: 'Core Hub',
      properties: {},
    });

    // Create 60 hop-1 neighbors and 5 hop-2 neighbors connected to neighbor 0
    let firstNeighborId = '';
    for (let i = 0; i < 60; i += 1) {
      const n = env.kgService.createNode({
        label: 'Document',
        displayName: `Doc ${String(i).padStart(2, '0')}`,
        properties: {},
      });
      if (i === 0) firstNeighborId = n.id;
      env.kgService.createRelationship({
        type: 'DEFINES',
        sourceId: n.id,
        targetId: hub.id,
        origin: 'RULE',
        confidence: 0.9,
        status: 'VALIDATED',
        evidenceIds: [],
        notes: '',
      });
    }
    for (let j = 0; j < 5; j += 1) {
      const leaf = env.kgService.createNode({
        label: 'Entity',
        displayName: `Entity ${j}`,
        properties: {},
      });
      env.kgService.createRelationship({
        type: 'MENTIONS',
        sourceId: firstNeighborId,
        targetId: leaf.id,
        origin: 'AI',
        confidence: 0.7,
        status: 'PROPOSED',
        evidenceIds: [],
        notes: '',
      });
    }

    // Depth 1 around hub = hub + 60 docs = 61 nodes (no hop-2 entities)
    const d1 = env.kgService.getGraph({ focusNodeId: hub.id, depth: 1, limit: 25, offset: 0 });
    assert.equal(d1.totalMatchingNodes, 61);
    assert.equal(d1.nodes.length, 25);
    assert.equal(d1.truncated, true);
    assert.equal(d1.offset, 0);

    // Next page
    const page2 = env.kgService.getGraph({ focusNodeId: hub.id, depth: 1, limit: 25, offset: 50 });
    assert.equal(page2.nodes.length, 11);
    assert.equal(page2.truncated, false);
    assert.equal(page2.offset, 50);

    // Depth 2 around hub includes the 5 hop-2 entities (66 total)
    const d2 = env.kgService.getGraph({ focusNodeId: hub.id, depth: 2, limit: 100, offset: 0 });
    assert.equal(d2.totalMatchingNodes, 66);
    assert.equal(d2.nodes.length, 66);
    assert.equal(d2.truncated, false);
  });

  it('groups real contextual node details for Document (with preview), Concept, and Person', async () => {
    const types = env.docService.listLibrary().documentTypes;
    const imported = env.docService.importDocument(
      {
        filename: 'briefing.md',
        mimeType: 'text/markdown',
        contentBase64: Buffer.from(
          '# Security Briefing\n\nHardware security keys protect privileged access.',
          'utf-8',
        ).toString('base64'),
        title: 'Security Briefing',
        authors: ['Elena Vance'],
        collectionIds: [],
        documentTypeId: types[0].id,
        tags: ['iam'],
        ocrRequested: false,
        allowDuplicate: false,
      },
      { autoStartWorker: false },
    );
    await env.worker.drainQueue();

    const docId = imported.document!.id;
    const concept = env.kgService.createNode({
      label: 'Concept',
      displayName: 'Hardware Security Keys',
      properties: { description: 'FIDO2/WebAuthn authenticators.' },
    });
    const entity = env.kgService.createNode({
      label: 'Entity',
      displayName: 'YubiKey',
      properties: {},
    });
    const org = env.kgService.createNode({
      label: 'Organization',
      displayName: 'Security Team',
      properties: {},
    });

    env.kgService.createRelationship({
      type: 'DEFINES',
      sourceId: docId,
      targetId: concept.id,
      origin: 'RULE',
      confidence: 0.95,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });
    env.kgService.createRelationship({
      type: 'RELATED_TO',
      sourceId: concept.id,
      targetId: entity.id,
      origin: 'MANUAL',
      confidence: 1,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });

    const elena = env.kgService.getFacets().authors.find((a) => a.name === 'Elena Vance')!;
    env.kgService.createRelationship({
      type: 'MEMBER_OF',
      sourceId: elena.id,
      targetId: org.id,
      origin: 'MANUAL',
      confidence: 1,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });
    env.kgService.createRelationship({
      type: 'EXPERT_IN',
      sourceId: elena.id,
      targetId: concept.id,
      origin: 'MANUAL',
      confidence: 0.9,
      status: 'VALIDATED',
      evidenceIds: [],
      notes: '',
    });

    const docDetails = env.kgService.getNodeDetails(docId);
    assert.equal(docDetails.recommendedView, 'document');
    assert.ok(docDetails.documentRecord);
    assert.match(docDetails.documentRecord.extractedTextPreview, /Hardware security keys/i);
    assert.equal(docDetails.grouped.authors.length, 1);
    assert.equal(docDetails.grouped.documentTypes.length, 1);
    assert.equal(docDetails.grouped.concepts.length, 1);
    assert.equal(docDetails.grouped.sources.length, 1);
    assert.ok(docDetails.grouped.evidence.length >= 1);

    const conceptDetails = env.kgService.getNodeDetails(concept.id);
    assert.equal(conceptDetails.recommendedView, 'concept');
    assert.equal(conceptDetails.grouped.relatedDocuments.length, 1);
    assert.equal(conceptDetails.grouped.entities.length, 1);

    const authorDetails = env.kgService.getNodeDetails(elena.id);
    assert.equal(authorDetails.recommendedView, 'author');
    assert.equal(authorDetails.grouped.organizations.length, 1);
    assert.equal(authorDetails.grouped.authoredDocuments.length, 1);
    assert.equal(authorDetails.grouped.expertise.length, 1);
  });

  it('persists saved graph views with duplicate-name protection and rejects invalid filters', () => {
    const validFilters = GraphFilterStateSchema.parse({
      viewMode: 'concept',
      minConfidence: 0.7,
      depth: 3,
      limit: 50,
    });
    const saved = env.kgService.saveView({
      name: 'High Confidence Concepts',
      description: 'Concepts above 70% confidence',
      layoutName: 'concentric',
      filters: validFilters,
    });
    assert.equal(env.kgService.getViews().savedViews.length, 1);

    // Duplicate name (case-insensitive)
    assert.throws(
      () =>
        env.kgService.saveView({
          name: 'high confidence concepts',
          description: '',
          layoutName: 'cose',
          filters: validFilters,
        }),
      /already exists/i,
    );

    // Invalid filters fail Zod validation
    assert.equal(GraphFilterStateSchema.safeParse({ viewMode: 'nonexistent-view' }).success, false);
    assert.equal(GraphFilterStateSchema.safeParse({ labels: ['InvalidLabel'] }).success, false);
    assert.equal(GraphFilterStateSchema.safeParse({ minConfidence: 1.5 }).success, false);
    assert.equal(GraphFilterStateSchema.safeParse({ authorId: 'not-a-uuid' }).success, false);
    assert.equal(GraphFilterStateSchema.safeParse({ depth: 99 }).success, false);
    assert.equal(
      CreateSavedGraphViewSchema.safeParse({ name: '   ', filters: validFilters }).success,
      false,
    );

    const deleted = env.kgService.deleteView(saved.id);
    assert.equal(deleted.deletedViewId, saved.id);
    assert.equal(env.kgService.getViews().savedViews.length, 0);
    assert.throws(() => env.kgService.deleteView(saved.id), /not found/i);
  });
});
