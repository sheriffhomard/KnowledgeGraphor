import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CreateSavedGraphViewInput, SavedGraphViewRecord } from '../../shared/graphViews.ts';
import { ConflictError, NotFoundError } from '../errors.ts';

/**
 * Atomic persistence for user-saved graph exploration views.
 * Starts empty (zero invented presets).
 */

interface SavedViewsState {
  views: SavedGraphViewRecord[];
}

export class SavedGraphViewsRepository {
  private readonly filePath: string;
  private state: SavedViewsState;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    this.state = this.load();
  }

  private load(): SavedViewsState {
    if (!fs.existsSync(this.filePath)) {
      const fresh: SavedViewsState = { views: [] };
      this.persistAtomic(fresh);
      return fresh;
    }
    return JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as SavedViewsState;
  }

  private persistAtomic(next: SavedViewsState): void {
    const dir = path.dirname(this.filePath);
    const tmp = path.join(dir, `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }

  public list(): SavedGraphViewRecord[] {
    return this.state.views
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((v) => structuredClone(v));
  }

  public create(input: CreateSavedGraphViewInput): SavedGraphViewRecord {
    const working = structuredClone(this.state);
    const dup = working.views.find((v) => v.name.toLowerCase() === input.name.toLowerCase());
    if (dup) {
      throw new ConflictError(`A saved graph view named "${input.name}" already exists`);
    }
    const now = new Date().toISOString();
    const record: SavedGraphViewRecord = {
      id: crypto.randomUUID(),
      name: input.name,
      description: input.description,
      layoutName: input.layoutName,
      filters: structuredClone(input.filters),
      createdAt: now,
      updatedAt: now,
    };
    working.views.push(record);
    this.persistAtomic(working);
    this.state = working;
    return structuredClone(record);
  }

  public delete(id: string): { deletedViewId: string } {
    const working = structuredClone(this.state);
    const idx = working.views.findIndex((v) => v.id === id);
    if (idx === -1) {
      throw new NotFoundError(`Saved graph view ${id} not found`);
    }
    working.views.splice(idx, 1);
    this.persistAtomic(working);
    this.state = working;
    return { deletedViewId: id };
  }
}
