import fs from 'node:fs';
import path from 'node:path';
import type {
  EntityType,
  GraphProjectionState,
  OutboxEventRecord,
  RelationshipType,
} from '../../shared/schema.ts';

/**
 * Graph Projection Repository.
 * Models the Neo4j Community Edition boundary strictly via outbox event consumption.
 * Idempotent: events whose idempotencyKey has already been applied are safely skipped.
 */

function createEmptyProjection(): GraphProjectionState {
  return {
    nodes: {},
    edges: {},
    appliedEventKeys: [],
    lastSyncedAt: null,
  };
}

export class GraphProjectionRepository {
  private readonly filePath: string;
  private state: GraphProjectionState;
  private appliedKeys: Set<string>;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    this.state = this.load();
    this.appliedKeys = new Set(this.state.appliedEventKeys);
  }

  private load(): GraphProjectionState {
    if (!fs.existsSync(this.filePath)) {
      const fresh = createEmptyProjection();
      this.persistAtomic(fresh);
      return fresh;
    }
    const raw = JSON.parse(
      fs.readFileSync(this.filePath, 'utf-8'),
    ) as Partial<GraphProjectionState>;
    return {
      nodes: raw.nodes ?? {},
      edges: raw.edges ?? {},
      appliedEventKeys: Array.isArray(raw.appliedEventKeys) ? raw.appliedEventKeys : [],
      lastSyncedAt: typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : null,
    };
  }

  private persistAtomic(next: GraphProjectionState): void {
    const dir = path.dirname(this.filePath);
    const tmpPath = path.join(
      dir,
      `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`,
    );
    fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  public getSummary(): { nodeCount: number; edgeCount: number; lastSyncedAt: string | null } {
    return {
      nodeCount: Object.keys(this.state.nodes).length,
      edgeCount: Object.keys(this.state.edges).length,
      lastSyncedAt: this.state.lastSyncedAt,
    };
  }

  public snapshot(): GraphProjectionState {
    return {
      nodes: { ...this.state.nodes },
      edges: { ...this.state.edges },
      appliedEventKeys: [...this.state.appliedEventKeys],
      lastSyncedAt: this.state.lastSyncedAt,
    };
  }

  /**
   * Idempotently applies a single outbox event to the graph projection.
   * Returns { applied: true } if state changed, or { applied: false, reason: 'ALREADY_APPLIED' } if skipped.
   */
  public applyEvent(event: OutboxEventRecord): { applied: boolean; reason?: string } {
    if (this.appliedKeys.has(event.idempotencyKey)) {
      return { applied: false, reason: 'ALREADY_APPLIED' };
    }

    const next: GraphProjectionState = {
      nodes: { ...this.state.nodes },
      edges: { ...this.state.edges },
      appliedEventKeys: [...this.state.appliedEventKeys, event.idempotencyKey],
      lastSyncedAt: new Date().toISOString(),
    };

    switch (event.eventType) {
      case 'ENTITY_CREATED': {
        const id = String(event.payload.id ?? event.aggregateId);
        const type = event.payload.type as EntityType;
        const title = String(event.payload.title ?? '');
        const isDemo = Boolean(event.payload.isDemo);
        if (!next.nodes[id]) {
          next.nodes[id] = { id, type, title, isDemo, version: 1 };
        }
        break;
      }
      case 'ENTITY_UPDATED': {
        const id = String(event.payload.id ?? event.aggregateId);
        const existing = next.nodes[id];
        if (existing) {
          next.nodes[id] = {
            ...existing,
            title: event.payload.title !== undefined ? String(event.payload.title) : existing.title,
            version: existing.version + 1,
          };
        }
        break;
      }
      case 'ENTITY_DELETED': {
        const id = String(event.payload.id ?? event.aggregateId);
        delete next.nodes[id];
        for (const [edgeId, edge] of Object.entries(next.edges)) {
          if (edge.sourceId === id || edge.targetId === id) {
            delete next.edges[edgeId];
          }
        }
        break;
      }
      case 'RELATIONSHIP_CREATED': {
        const id = String(event.payload.id ?? event.aggregateId);
        const type = event.payload.type as RelationshipType;
        const sourceId = String(event.payload.sourceId ?? '');
        const targetId = String(event.payload.targetId ?? '');
        const isDemo = Boolean(event.payload.isDemo);
        if (next.nodes[sourceId] && next.nodes[targetId]) {
          next.edges[id] = { id, type, sourceId, targetId, isDemo };
        }
        break;
      }
      case 'RELATIONSHIP_DELETED': {
        const id = String(event.payload.id ?? event.aggregateId);
        delete next.edges[id];
        break;
      }
      case 'DEMO_FIXTURES_CLEARED': {
        for (const [nodeId, node] of Object.entries(next.nodes)) {
          if (node.isDemo) {
            delete next.nodes[nodeId];
          }
        }
        for (const [edgeId, edge] of Object.entries(next.edges)) {
          if (edge.isDemo) {
            delete next.edges[edgeId];
          }
        }
        break;
      }
      case 'DOCUMENT_FILE_STORED':
      case 'DOCUMENT_FILE_DELETED':
      case 'DEMO_FIXTURES_LOADED':
        // Audit-only outbox events; individual entities/edges arrive via granular events.
        break;
    }

    this.persistAtomic(next);
    this.state = next;
    this.appliedKeys.add(event.idempotencyKey);
    return { applied: true };
  }
}
