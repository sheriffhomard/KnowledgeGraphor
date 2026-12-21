import fs from 'node:fs';
import path from 'node:path';
import type { EntityRecord, OutboxEventRecord, RelationshipRecord } from '../../shared/schema.ts';

/**
 * Operational Repository.
 * Models PostgreSQL ownership of operational records (entities, relationships, outbox_events)
 * with atomic write-and-rename persistence and explicit versioned schema migrations.
 */

export interface OperationalDatabaseState {
  schemaVersion: number;
  appliedMigrations: Array<{ version: number; name: string; appliedAt: string }>;
  entities: EntityRecord[];
  relationships: RelationshipRecord[];
  outboxEvents: OutboxEventRecord[];
}

const CURRENT_SCHEMA_VERSION = 1;

function createEmptyState(): OperationalDatabaseState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appliedMigrations: [
      {
        version: 1,
        name: '0001_initial_entities_relationships_outbox',
        appliedAt: new Date().toISOString(),
      },
    ],
    entities: [],
    relationships: [],
    outboxEvents: [],
  };
}

function runMigrations(raw: Partial<OperationalDatabaseState>): OperationalDatabaseState {
  const state: OperationalDatabaseState = {
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0,
    appliedMigrations: Array.isArray(raw.appliedMigrations) ? [...raw.appliedMigrations] : [],
    entities: Array.isArray(raw.entities) ? [...raw.entities] : [],
    relationships: Array.isArray(raw.relationships) ? [...raw.relationships] : [],
    outboxEvents: Array.isArray(raw.outboxEvents) ? [...raw.outboxEvents] : [],
  };

  if (state.schemaVersion < 1) {
    state.schemaVersion = 1;
    state.appliedMigrations.push({
      version: 1,
      name: '0001_initial_entities_relationships_outbox',
      appliedAt: new Date().toISOString(),
    });
  }

  return state;
}

export class OperationalRepository {
  private readonly filePath: string;
  private state: OperationalDatabaseState;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    this.state = this.loadAndMigrate();
  }

  private loadAndMigrate(): OperationalDatabaseState {
    if (!fs.existsSync(this.filePath)) {
      const fresh = createEmptyState();
      this.persistAtomic(fresh);
      return fresh;
    }

    const rawText = fs.readFileSync(this.filePath, 'utf-8');
    const parsed = JSON.parse(rawText) as Partial<OperationalDatabaseState>;
    const previousVersion = parsed.schemaVersion ?? 0;
    const migrated = runMigrations(parsed);
    if (previousVersion !== migrated.schemaVersion) {
      this.persistAtomic(migrated);
    }
    return migrated;
  }

  private persistAtomic(nextState: OperationalDatabaseState): void {
    const dir = path.dirname(this.filePath);
    const tmpPath = path.join(
      dir,
      `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`,
    );
    fs.writeFileSync(tmpPath, JSON.stringify(nextState, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  public snapshot(): OperationalDatabaseState {
    return {
      schemaVersion: this.state.schemaVersion,
      appliedMigrations: this.state.appliedMigrations.map((m) => ({ ...m })),
      entities: this.state.entities.map((e) => ({
        ...e,
        metadata: { ...e.metadata },
        file: e.file ? { ...e.file } : null,
      })),
      relationships: this.state.relationships.map((r) => ({ ...r })),
      outboxEvents: this.state.outboxEvents.map((ev) => ({
        ...ev,
        payload: { ...ev.payload },
      })),
    };
  }

  /**
   * Executes a synchronous operational mutation and persists state + outbox events atomically.
   * Rolls back in-memory state if persistence fails.
   */
  public transact<T>(mutator: (draft: OperationalDatabaseState) => T): T {
    const workingCopy = this.snapshot();
    const result = mutator(workingCopy);
    this.persistAtomic(workingCopy);
    this.state = workingCopy;
    return result;
  }
}
