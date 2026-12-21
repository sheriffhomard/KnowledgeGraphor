import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DocumentChunkRecord,
  DocumentCollectionRecord,
  DocumentTypeRecord,
  DocumentVersionRecord,
  ManagedDocumentRecord,
  ProcessingJobRecord,
} from '../../shared/documents.ts';

/**
 * Operational repository for Document Management & Ingestion.
 * Models PostgreSQL tables (documents, document_versions, document_chunks,
 * document_collections, document_types, processing_jobs) with atomic writes.
 *
 * Fresh start contains ZERO fake documents or collections.
 */

export interface DocumentStoreState {
  schemaVersion: number;
  documents: ManagedDocumentRecord[];
  versions: DocumentVersionRecord[];
  chunks: DocumentChunkRecord[];
  extractedTexts: Record<string, string>; // keyed by versionId
  collections: DocumentCollectionRecord[];
  documentTypes: DocumentTypeRecord[];
  jobs: ProcessingJobRecord[];
}

const DEFAULT_SYSTEM_TYPES: Array<{ name: string; description: string }> = [
  { name: 'Policy', description: 'Governance rules, compliance policies, and standards.' },
  { name: 'Contract', description: 'Legal agreements, terms, and statements of work.' },
  { name: 'Report', description: 'Analytical, audit, financial, or operational reports.' },
  { name: 'Specification', description: 'Technical design documents and engineering specs.' },
  { name: 'Presentation', description: 'Slide decks, briefings, and executive reviews.' },
  { name: 'Spreadsheet', description: 'Tabular datasets, budgets, and tracking sheets.' },
  { name: 'Reference', description: 'Manuals, guides, notes, and background reading.' },
];

function createInitialState(): DocumentStoreState {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    documents: [],
    versions: [],
    chunks: [],
    extractedTexts: {},
    collections: [],
    documentTypes: DEFAULT_SYSTEM_TYPES.map((item) => ({
      id: crypto.randomUUID(),
      name: item.name,
      description: item.description,
      isSystem: true,
      createdAt: now,
    })),
    jobs: [],
  };
}

export class DocumentRepository {
  private readonly filePath: string;
  private state: DocumentStoreState;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    this.state = this.load();
  }

  private load(): DocumentStoreState {
    if (!fs.existsSync(this.filePath)) {
      const fresh = createInitialState();
      this.persistAtomic(fresh);
      return fresh;
    }
    const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<DocumentStoreState>;
    return {
      schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
      documents: Array.isArray(raw.documents) ? raw.documents : [],
      versions: Array.isArray(raw.versions) ? raw.versions : [],
      chunks: Array.isArray(raw.chunks) ? raw.chunks : [],
      extractedTexts:
        raw.extractedTexts && typeof raw.extractedTexts === 'object' ? raw.extractedTexts : {},
      collections: Array.isArray(raw.collections) ? raw.collections : [],
      documentTypes:
        Array.isArray(raw.documentTypes) && raw.documentTypes.length > 0
          ? raw.documentTypes
          : createInitialState().documentTypes,
      jobs: Array.isArray(raw.jobs) ? raw.jobs : [],
    };
  }

  private persistAtomic(nextState: DocumentStoreState): void {
    const dir = path.dirname(this.filePath);
    const tmpPath = path.join(
      dir,
      `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`,
    );
    fs.writeFileSync(tmpPath, JSON.stringify(nextState, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  public snapshot(): DocumentStoreState {
    return structuredClone(this.state);
  }

  public transact<T>(mutator: (draft: DocumentStoreState) => T): T {
    const workingCopy = structuredClone(this.state);
    const result = mutator(workingCopy);
    this.persistAtomic(workingCopy);
    this.state = workingCopy;
    return result;
  }
}
