import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { isRelationshipAllowed } from '../shared/schema.ts';
import { ConflictError, ValidationError } from '../server/errors.ts';
import { GraphProjectionRepository } from '../server/repositories/graphProjectionRepository.ts';
import { OperationalRepository } from '../server/repositories/operationalRepository.ts';
import { KnowledgeService } from '../server/services/knowledgeService.ts';
import { OutboxProcessor } from '../server/services/outboxProcessor.ts';
import { LocalFileStorage } from '../server/storage/localFileStorage.ts';

function createTempHarness() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kg-test-'));
  const operationalRepo = new OperationalRepository(path.join(tmpDir, 'operational.json'));
  const graphRepo = new GraphProjectionRepository(path.join(tmpDir, 'graph-projection.json'));
  const fileStorage = new LocalFileStorage(path.join(tmpDir, 'files'));
  const outboxProcessor = new OutboxProcessor(operationalRepo, graphRepo);
  const service = new KnowledgeService({
    operationalRepo,
    graphRepo,
    fileStorage,
    outboxProcessor,
  });
  return { tmpDir, operationalRepo, graphRepo, fileStorage, outboxProcessor, service };
}

describe('Centralized graph schema rules', () => {
  it('permits AUTHORED_BY from DOCUMENT to AUTHOR or PERSON', () => {
    assert.equal(isRelationshipAllowed('AUTHORED_BY', 'DOCUMENT', 'AUTHOR'), true);
    assert.equal(isRelationshipAllowed('AUTHORED_BY', 'DOCUMENT', 'PERSON'), true);
    assert.equal(isRelationshipAllowed('AUTHORED_BY', 'ORGANIZATION', 'DOCUMENT'), false);
  });

  it('permits OF_TYPE only from DOCUMENT to DOCUMENT_TYPE', () => {
    assert.equal(isRelationshipAllowed('OF_TYPE', 'DOCUMENT', 'DOCUMENT_TYPE'), true);
    assert.equal(isRelationshipAllowed('OF_TYPE', 'PERSON', 'DOCUMENT_TYPE'), false);
  });
});

describe('KnowledgeService & Transactional Outbox', () => {
  let harness: ReturnType<typeof createTempHarness>;

  beforeEach(() => {
    harness = createTempHarness();
  });

  afterEach(() => {
    fs.rmSync(harness.tmpDir, { recursive: true, force: true });
  });

  it('starts cleanly with zero records (no fake production data)', () => {
    const graph = harness.service.getGraph({ includeDemo: true });
    assert.equal(graph.nodes.length, 0);
    assert.equal(graph.edges.length, 0);
    assert.equal(graph.projection.nodeCount, 0);
  });

  it('creates entities with stable UUIDs and syncs graph projection via outbox', () => {
    const doc = harness.service.createEntity({
      type: 'DOCUMENT',
      title: 'Security Policy',
      description: 'Internal guidelines',
      metadata: { version: '1.0' },
    });

    assert.match(doc.id, /^[0-9a-f-]{36}$/i);
    assert.equal(doc.isDemo, false);

    const graph = harness.service.getGraph();
    assert.equal(graph.counts.totalEntities, 1);
    assert.equal(graph.projection.nodeCount, 1);
    assert.equal(graph.projection.pendingOutboxEvents, 0);
    assert.equal(graph.projection.processedOutboxEvents, 1);
  });

  it('enforces centralized relationship matrix and blocks duplicates', () => {
    const doc = harness.service.createEntity({
      type: 'DOCUMENT',
      title: 'Architecture Spec',
      description: '',
      metadata: {},
    });
    const author = harness.service.createEntity({
      type: 'AUTHOR',
      title: 'Ada Lovelace',
      description: '',
      metadata: {},
    });
    const org = harness.service.createEntity({
      type: 'ORGANIZATION',
      title: 'Analytical Labs',
      description: '',
      metadata: {},
    });

    // Valid relationship
    const rel = harness.service.createRelationship({
      type: 'AUTHORED_BY',
      sourceId: doc.id,
      targetId: author.id,
      notes: '',
    });
    assert.equal(rel.type, 'AUTHORED_BY');

    // Duplicate blocked
    assert.throws(
      () =>
        harness.service.createRelationship({
          type: 'AUTHORED_BY',
          sourceId: doc.id,
          targetId: author.id,
          notes: '',
        }),
      ConflictError,
    );

    // Invalid schema combination blocked
    assert.throws(
      () =>
        harness.service.createRelationship({
          type: 'AUTHORED_BY',
          sourceId: org.id,
          targetId: author.id,
          notes: '',
        }),
      ValidationError,
    );
  });

  it('replays outbox events idempotently without duplicating graph nodes', () => {
    harness.service.createEntity({
      type: 'CONCEPT',
      title: 'Eventual Consistency',
      description: '',
      metadata: {},
    });

    const events = harness.service.listOutboxEvents();
    assert.equal(events.length, 1);

    const replay = harness.service.replayOutboxEvent(events[0].id);
    assert.equal(replay.applied, false);
    assert.equal(replay.reason, 'ALREADY_APPLIED');

    const proj = harness.graphRepo.getSummary();
    assert.equal(proj.nodeCount, 1);
  });

  it('keeps isolated demo fixtures separate from user entities and removes only demo records', () => {
    const userDoc = harness.service.createEntity({
      type: 'DOCUMENT',
      title: 'User Private Contract',
      description: '',
      metadata: {},
    });

    const loaded = harness.service.loadDemoFixtures();
    assert.ok(loaded.loadedEntities > 0);
    assert.ok(loaded.loadedRelationships > 0);

    // Loading a second time is idempotent
    const loadedAgain = harness.service.loadDemoFixtures();
    assert.equal(loadedAgain.loadedEntities, 0);
    assert.equal(loadedAgain.loadedRelationships, 0);

    const onlyUser = harness.service.getGraph({ includeDemo: false });
    assert.equal(onlyUser.counts.totalEntities, 1);
    assert.equal(onlyUser.nodes[0].id, userDoc.id);

    const cleared = harness.service.clearDemoFixtures();
    assert.equal(cleared.removedEntities, loaded.loadedEntities);

    const afterClear = harness.service.getGraph({ includeDemo: true });
    assert.equal(afterClear.counts.totalEntities, 1);
    assert.equal(afterClear.counts.demoEntities, 0);
    assert.equal(afterClear.nodes[0].id, userDoc.id);
    assert.equal(afterClear.projection.nodeCount, 1);
  });

  it('cascades relationship and file deletion when removing a document', () => {
    const doc = harness.service.createEntity({
      type: 'DOCUMENT',
      title: 'Handbook',
      description: '',
      metadata: {},
    });
    const concept = harness.service.createEntity({
      type: 'CONCEPT',
      title: 'Onboarding',
      description: '',
      metadata: {},
    });
    harness.service.createRelationship({
      type: 'MENTIONS',
      sourceId: doc.id,
      targetId: concept.id,
      notes: '',
    });

    const content = Buffer.from('Hello KnowledgeGraphor', 'utf-8').toString('base64');
    harness.service.attachFileToDocument(doc.id, {
      filename: 'handbook.txt',
      mimeType: 'text/plain',
      contentBase64: content,
    });

    assert.equal(harness.fileStorage.getStats().count, 1);

    const deleted = harness.service.deleteEntity(doc.id);
    assert.equal(deleted.deletedRelationshipCount, 1);
    assert.equal(harness.fileStorage.getStats().count, 0);
    assert.equal(harness.service.getGraph().counts.totalRelationships, 0);
  });
});
