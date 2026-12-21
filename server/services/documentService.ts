import crypto from 'node:crypto';
import path from 'node:path';
import {
  DOCUMENT_EXTENSION_TO_FORMAT,
  PROCESSING_STATUSES,
  SUPPORTED_DOCUMENT_FORMATS,
  type BatchUploadItemResult,
  type BatchUploadResponse,
  type CreateCollectionInput,
  type CreateDocumentTypeInput,
  type DocumentCollectionRecord,
  type DocumentDetailResponse,
  type DocumentFormat,
  type DocumentLibraryResponse,
  type DocumentTypeRecord,
  type DocumentVersionRecord,
  type ExtractedDocumentMetadata,
  type ManagedDocumentRecord,
  type ProcessingJobRecord,
  type ProcessingStatus,
  type UpdateCollectionInput,
  type UpdateDocumentMetadataInput,
  type UploadDocumentItemInput,
} from '../../shared/documents.ts';
import { ConflictError, NotFoundError, ValidationError } from '../errors.ts';
import type { DocumentRepository } from '../repositories/documentRepository.ts';
import type { LocalFileStorage } from '../storage/localFileStorage.ts';
import type { DocumentJobWorker } from './documentJobWorker.ts';
import type { GraphSyncService } from '../graph/graphSyncService.ts';

/**
 * Business logic service for Document Management & Ingestion.
 * Enforces SHA-256 duplicate detection, versioning, 3-layer metadata separation,
 * collections, document types, and idempotent job queuing.
 */

function emptyExtractedMetadata(format: DocumentFormat): ExtractedDocumentMetadata {
  return {
    title: null,
    author: null,
    subject: null,
    keywords: [],
    createdAt: null,
    modifiedAt: null,
    pageCount: null,
    slideCount: null,
    sheetCount: null,
    rowCount: null,
    wordCount: 0,
    charCount: 0,
    detectedLanguage: 'unknown',
    languageConfidence: 0,
    ocrRequired: false,
    extractionAdapter: `${format}-pending`,
  };
}

function resolveDocumentFormat(filename: string): DocumentFormat {
  const ext = path.extname(filename).toLowerCase();
  const fmt = DOCUMENT_EXTENSION_TO_FORMAT[ext];
  if (!fmt) {
    throw new ValidationError(
      `Unsupported document format "${ext || 'unknown'}". Supported: ${Object.keys(DOCUMENT_EXTENSION_TO_FORMAT).join(', ')}`,
    );
  }
  return fmt;
}

function filenameToTitle(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  const cleaned = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || 'Untitled document';
}

function computeSha256FromBase64(contentBase64: string): string {
  const raw = contentBase64.includes(',')
    ? contentBase64.slice(contentBase64.indexOf(',') + 1)
    : contentBase64;
  return crypto.createHash('sha256').update(Buffer.from(raw, 'base64')).digest('hex');
}

export class DocumentService {
  private readonly repo: DocumentRepository;
  private readonly storage: LocalFileStorage;
  private readonly worker: DocumentJobWorker;
  private readonly graphSync?: GraphSyncService;

  constructor(deps: {
    repo: DocumentRepository;
    storage: LocalFileStorage;
    worker: DocumentJobWorker;
    graphSync?: GraphSyncService;
  }) {
    this.repo = deps.repo;
    this.storage = deps.storage;
    this.worker = deps.worker;
    this.graphSync = deps.graphSync;
  }

  public listLibrary(
    filter: {
      query?: string;
      format?: DocumentFormat;
      status?: ProcessingStatus;
      collectionId?: string;
      documentTypeId?: string;
    } = {},
  ): DocumentLibraryResponse {
    const snap = this.repo.snapshot();
    const countsByStatus = PROCESSING_STATUSES.reduce(
      (acc, st) => {
        acc[st] = 0;
        return acc;
      },
      {} as Record<ProcessingStatus, number>,
    );
    const countsByFormat = SUPPORTED_DOCUMENT_FORMATS.reduce(
      (acc, fmt) => {
        acc[fmt] = 0;
        return acc;
      },
      {} as Record<DocumentFormat, number>,
    );

    for (const doc of snap.documents) {
      countsByStatus[doc.processingStatus] += 1;
      countsByFormat[doc.format] += 1;
    }

    const q = filter.query?.trim().toLowerCase() ?? '';
    const documents = snap.documents
      .filter((doc) => {
        if (filter.format && doc.format !== filter.format) return false;
        if (filter.status && doc.processingStatus !== filter.status) return false;
        if (filter.collectionId && !doc.collectionIds.includes(filter.collectionId)) return false;
        if (filter.documentTypeId && doc.documentTypeId !== filter.documentTypeId) return false;
        if (q) {
          const hay = [
            doc.originalFilename,
            doc.userMetadata.title,
            doc.userMetadata.description,
            doc.extractedMetadata.title ?? '',
            doc.extractedMetadata.author ?? '',
            ...doc.userMetadata.authors,
            ...doc.userMetadata.tags,
            doc.extractedTextPreview,
            doc.sha256,
            doc.id,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return {
      documents,
      collections: [...snap.collections].sort((a, b) => a.name.localeCompare(b.name)),
      documentTypes: [...snap.documentTypes].sort((a, b) => a.name.localeCompare(b.name)),
      totalCount: snap.documents.length,
      countsByStatus,
      countsByFormat,
    };
  }

  public getDocumentDetail(id: string): DocumentDetailResponse {
    const snap = this.repo.snapshot();
    const document = snap.documents.find((d) => d.id === id);
    if (!document) {
      throw new NotFoundError(`Document ${id} not found`);
    }
    const versions = snap.versions
      .filter((v) => v.documentId === id)
      .sort((a, b) => b.versionNumber - a.versionNumber);
    const chunks = snap.chunks
      .filter((c) => c.documentId === id && c.versionId === document.currentVersionId)
      .sort((a, b) => a.index - b.index);
    const jobs = snap.jobs
      .filter((j) => j.documentId === id)
      .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt));
    const extractedText = snap.extractedTexts[document.currentVersionId] ?? '';

    return { document, versions, chunks, jobs, extractedText };
  }

  public importDocument(
    input: UploadDocumentItemInput,
    options: { autoStartWorker?: boolean } = {},
  ): {
    duplicate: boolean;
    duplicateOf?: ManagedDocumentRecord;
    document?: ManagedDocumentRecord;
    job?: ProcessingJobRecord;
  } {
    const format = resolveDocumentFormat(input.filename);
    const sha256 = computeSha256FromBase64(input.contentBase64);
    const snap = this.repo.snapshot();

    const existingByHash = snap.documents.find((d) => d.sha256 === sha256);
    if (!input.allowDuplicate && existingByHash) {
      return { duplicate: true, duplicateOf: existingByHash };
    }

    // Validate referenced collections & document type if provided
    const validCollectionIds = (input.collectionIds ?? []).filter((cid) =>
      snap.collections.some((c) => c.id === cid),
    );
    const docTypeId =
      input.documentTypeId && snap.documentTypes.some((t) => t.id === input.documentTypeId)
        ? input.documentTypeId
        : null;

    const savedFile = this.storage.saveBase64File({
      filename: input.filename,
      mimeType: input.mimeType,
      contentBase64: input.contentBase64,
    });

    const now = new Date().toISOString();
    const documentId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const jobId = crypto.randomUUID();

    try {
      const created = this.repo.transact((draft) => {
        const version: DocumentVersionRecord = {
          id: versionId,
          documentId,
          versionNumber: 1,
          storageKey: savedFile.storageKey,
          originalFilename: savedFile.originalFilename,
          mimeType: savedFile.mimeType,
          sizeBytes: savedFile.sizeBytes,
          sha256: savedFile.sha256,
          processingStatus: 'UPLOADED',
          notes: 'Initial import',
          uploadedAt: now,
        };

        const job: ProcessingJobRecord = {
          id: jobId,
          documentId,
          versionId,
          idempotencyKey: `extract:${versionId}:${savedFile.sha256.slice(0, 16)}:v1`,
          status: 'QUEUED',
          progressPercent: 5,
          currentStep: 'Queued for extraction',
          attempts: 0,
          maxAttempts: 3,
          lastError: null,
          ocrRequested: Boolean(input.ocrRequested),
          queuedAt: now,
          startedAt: null,
          completedAt: null,
          updatedAt: now,
        };

        const document: ManagedDocumentRecord = {
          id: documentId,
          currentVersionNumber: 1,
          currentVersionId: versionId,
          originalFilename: savedFile.originalFilename,
          format,
          mimeType: savedFile.mimeType,
          sizeBytes: savedFile.sizeBytes,
          sha256: savedFile.sha256,
          storageKey: savedFile.storageKey,
          processingStatus: 'QUEUED',
          ocrRequested: Boolean(input.ocrRequested),
          ocrAvailable: false,
          collectionIds: validCollectionIds,
          documentTypeId: docTypeId,
          extractedMetadata: emptyExtractedMetadata(format),
          userMetadata: {
            title: input.title?.trim() || filenameToTitle(savedFile.originalFilename),
            description: input.description?.trim() ?? '',
            authors: input.authors ?? [],
            tags: input.tags ?? [],
            languageOverride: null,
            customFields: {},
          },
          aiMetadata: {
            status: 'NOT_RUN',
            summary: null,
            notes: 'AI enrichment is planned for a later phase.',
            updatedAt: null,
          },
          structure: [],
          extractedTextPreview: '',
          chunkCount: 0,
          latestJobId: jobId,
          createdAt: now,
          updatedAt: now,
        };

        version.processingStatus = 'QUEUED';
        draft.documents.push(document);
        draft.versions.push(version);
        draft.jobs.push(job);
        return { document, job };
      });

      if (this.graphSync) {
        this.graphSync.enqueue({
          eventType: existingByHash ? 'DOCUMENT_DUPLICATE_LINKED' : 'DOCUMENT_UPSERTED',
          aggregateType: 'DOCUMENT',
          aggregateId: created.document.id,
          idempotencyKey: `kg:doc-upsert:${created.document.id}:v1`,
          payload: existingByHash ? { duplicateOfId: existingByHash.id } : {},
        });
      }

      this.worker.enqueue(created.job.id, { autoStart: options.autoStartWorker ?? true });
      return { duplicate: false, document: created.document, job: created.job };
    } catch (error) {
      this.storage.deleteFile(savedFile.storageKey);
      throw error;
    }
  }

  public importBatch(
    files: UploadDocumentItemInput[],
    options: { autoStartWorker?: boolean } = {},
  ): BatchUploadResponse {
    const results: BatchUploadItemResult[] = [];
    let importedCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;

    for (const file of files) {
      try {
        const res = this.importDocument(file, options);
        if (res.duplicate && res.duplicateOf) {
          duplicateCount += 1;
          results.push({
            filename: file.filename,
            status: 'duplicate',
            documentId: null,
            jobId: null,
            duplicateOfId: res.duplicateOf.id,
            duplicateOfTitle: res.duplicateOf.userMetadata.title,
            error: `Duplicate content matching "${res.duplicateOf.userMetadata.title}"`,
          });
        } else if (res.document && res.job) {
          importedCount += 1;
          results.push({
            filename: file.filename,
            status: 'imported',
            documentId: res.document.id,
            jobId: res.job.id,
            duplicateOfId: null,
            duplicateOfTitle: null,
            error: null,
          });
        }
      } catch (err) {
        errorCount += 1;
        results.push({
          filename: file.filename,
          status: 'error',
          documentId: null,
          jobId: null,
          duplicateOfId: null,
          duplicateOfTitle: null,
          error: err instanceof Error ? err.message : 'Failed to import file',
        });
      }
    }

    return { results, importedCount, duplicateCount, errorCount };
  }

  public uploadNewVersion(
    documentId: string,
    input: { filename: string; mimeType: string; contentBase64: string; notes?: string },
    options: { autoStartWorker?: boolean } = {},
  ): { document: ManagedDocumentRecord; version: DocumentVersionRecord; job: ProcessingJobRecord } {
    const existing = this.repo.snapshot().documents.find((d) => d.id === documentId);
    if (!existing) {
      throw new NotFoundError(`Document ${documentId} not found`);
    }

    const format = resolveDocumentFormat(input.filename);
    const savedFile = this.storage.saveBase64File({
      filename: input.filename,
      mimeType: input.mimeType,
      contentBase64: input.contentBase64,
    });

    const now = new Date().toISOString();
    const versionId = crypto.randomUUID();
    const jobId = crypto.randomUUID();

    try {
      const result = this.repo.transact((draft) => {
        const doc = draft.documents.find((d) => d.id === documentId);
        if (!doc) throw new NotFoundError(`Document ${documentId} not found`);
        const nextVersionNumber = doc.currentVersionNumber + 1;

        const version: DocumentVersionRecord = {
          id: versionId,
          documentId,
          versionNumber: nextVersionNumber,
          storageKey: savedFile.storageKey,
          originalFilename: savedFile.originalFilename,
          mimeType: savedFile.mimeType,
          sizeBytes: savedFile.sizeBytes,
          sha256: savedFile.sha256,
          processingStatus: 'QUEUED',
          notes: input.notes?.trim() || `Version ${nextVersionNumber}`,
          uploadedAt: now,
        };

        const job: ProcessingJobRecord = {
          id: jobId,
          documentId,
          versionId,
          idempotencyKey: `extract:${versionId}:${savedFile.sha256.slice(0, 16)}:v${nextVersionNumber}`,
          status: 'QUEUED',
          progressPercent: 5,
          currentStep: 'Queued for extraction',
          attempts: 0,
          maxAttempts: 3,
          lastError: null,
          ocrRequested: doc.ocrRequested,
          queuedAt: now,
          startedAt: null,
          completedAt: null,
          updatedAt: now,
        };

        doc.currentVersionNumber = nextVersionNumber;
        doc.currentVersionId = versionId;
        doc.originalFilename = savedFile.originalFilename;
        doc.format = format;
        doc.mimeType = savedFile.mimeType;
        doc.sizeBytes = savedFile.sizeBytes;
        doc.sha256 = savedFile.sha256;
        doc.storageKey = savedFile.storageKey;
        doc.processingStatus = 'QUEUED';
        doc.latestJobId = jobId;
        doc.updatedAt = now;

        draft.versions.push(version);
        draft.jobs.push(job);
        return { document: structuredClone(doc), version, job };
      });

      if (this.graphSync) {
        this.graphSync.enqueue({
          eventType: 'DOCUMENT_VERSION_CREATED',
          aggregateType: 'DOCUMENT',
          aggregateId: result.document.id,
          idempotencyKey: `kg:doc-version:${result.version.id}:v${result.version.versionNumber}`,
          payload: { versionNumber: result.version.versionNumber, versionId: result.version.id },
        });
      }

      this.worker.enqueue(result.job.id, { autoStart: options.autoStartWorker ?? true });
      return result;
    } catch (error) {
      this.storage.deleteFile(savedFile.storageKey);
      throw error;
    }
  }

  public updateMetadata(
    documentId: string,
    input: UpdateDocumentMetadataInput,
  ): ManagedDocumentRecord {
    const updated = this.repo.transact((draft) => {
      const doc = draft.documents.find((d) => d.id === documentId);
      if (!doc) throw new NotFoundError(`Document ${documentId} not found`);

      if (input.title !== undefined) doc.userMetadata.title = input.title;
      if (input.description !== undefined) doc.userMetadata.description = input.description;
      if (input.authors !== undefined) doc.userMetadata.authors = [...input.authors];
      if (input.tags !== undefined) doc.userMetadata.tags = [...input.tags];
      if (input.languageOverride !== undefined)
        doc.userMetadata.languageOverride = input.languageOverride;
      if (input.customFields !== undefined)
        doc.userMetadata.customFields = { ...input.customFields };
      if (input.collectionIds !== undefined) {
        doc.collectionIds = input.collectionIds.filter((cid) =>
          draft.collections.some((c) => c.id === cid),
        );
      }
      if (input.documentTypeId !== undefined) {
        doc.documentTypeId =
          input.documentTypeId && draft.documentTypes.some((t) => t.id === input.documentTypeId)
            ? input.documentTypeId
            : null;
      }
      if (input.ocrRequested !== undefined) doc.ocrRequested = input.ocrRequested;
      doc.updatedAt = new Date().toISOString();
      return structuredClone(doc);
    });

    if (this.graphSync) {
      this.graphSync.enqueue({
        eventType: 'DOCUMENT_METADATA_UPDATED',
        aggregateType: 'DOCUMENT',
        aggregateId: updated.id,
        idempotencyKey: `kg:doc-meta:${updated.id}:${updated.updatedAt}`,
        payload: { updatedAt: updated.updatedAt },
      });
    }
    return updated;
  }

  public reprocessDocument(
    documentId: string,
    options: { autoStartWorker?: boolean } = {},
  ): ProcessingJobRecord {
    const job = this.repo.transact((draft) => {
      const doc = draft.documents.find((d) => d.id === documentId);
      if (!doc) throw new NotFoundError(`Document ${documentId} not found`);
      const now = new Date().toISOString();
      const jobId = crypto.randomUUID();
      const newJob: ProcessingJobRecord = {
        id: jobId,
        documentId: doc.id,
        versionId: doc.currentVersionId,
        idempotencyKey: `reprocess:${doc.currentVersionId}:${jobId}`,
        status: 'QUEUED',
        progressPercent: 5,
        currentStep: 'Queued for reprocessing',
        attempts: 0,
        maxAttempts: 3,
        lastError: null,
        ocrRequested: doc.ocrRequested,
        queuedAt: now,
        startedAt: null,
        completedAt: null,
        updatedAt: now,
      };
      doc.processingStatus = 'QUEUED';
      doc.latestJobId = jobId;
      doc.updatedAt = now;
      draft.jobs.push(newJob);
      return structuredClone(newJob);
    });

    this.worker.enqueue(job.id, { autoStart: options.autoStartWorker ?? true });
    return job;
  }

  public retryJob(jobId: string, options: { autoStartWorker?: boolean } = {}): ProcessingJobRecord {
    const updatedJob = this.repo.transact((draft) => {
      const job = draft.jobs.find((j) => j.id === jobId);
      if (!job) throw new NotFoundError(`Job ${jobId} not found`);
      if (job.status === 'COMPLETED') {
        return structuredClone(job);
      }
      const now = new Date().toISOString();
      job.status = 'QUEUED';
      job.progressPercent = 5;
      job.currentStep = 'Queued for retry';
      job.lastError = null;
      job.updatedAt = now;

      const doc = draft.documents.find((d) => d.id === job.documentId);
      if (doc && doc.currentVersionId === job.versionId) {
        doc.processingStatus = 'QUEUED';
        doc.latestJobId = job.id;
        doc.updatedAt = now;
      }
      return structuredClone(job);
    });

    if (updatedJob.status === 'QUEUED') {
      this.worker.enqueue(updatedJob.id, { autoStart: options.autoStartWorker ?? true });
    }
    return updatedJob;
  }

  public getJob(jobId: string): ProcessingJobRecord {
    const job = this.repo.snapshot().jobs.find((j) => j.id === jobId);
    if (!job) throw new NotFoundError(`Job ${jobId} not found`);
    return job;
  }

  public getDownloadPayload(
    documentId: string,
    versionId?: string,
  ): { buffer: Buffer; filename: string; mimeType: string } {
    const snap = this.repo.snapshot();
    const doc = snap.documents.find((d) => d.id === documentId);
    if (!doc) throw new NotFoundError(`Document ${documentId} not found`);
    const targetVersionId = versionId ?? doc.currentVersionId;
    const version = snap.versions.find(
      (v) => v.id === targetVersionId && v.documentId === documentId,
    );
    if (!version) throw new NotFoundError(`Version ${targetVersionId} not found`);

    const buffer = this.storage.readFileBuffer(version.storageKey);
    return {
      buffer,
      filename: version.originalFilename,
      mimeType: version.mimeType,
    };
  }

  public deleteDocument(documentId: string): { deletedDocumentId: string; deletedFiles: number } {
    const removedKeys = this.repo.transact((draft) => {
      const idx = draft.documents.findIndex((d) => d.id === documentId);
      if (idx === -1) throw new NotFoundError(`Document ${documentId} not found`);
      draft.documents.splice(idx, 1);

      const docVersions = draft.versions.filter((v) => v.documentId === documentId);
      const versionIds = new Set(docVersions.map((v) => v.id));
      for (const vid of versionIds) {
        delete draft.extractedTexts[vid];
      }

      draft.versions = draft.versions.filter((v) => v.documentId !== documentId);
      draft.chunks = draft.chunks.filter((c) => c.documentId !== documentId);
      draft.jobs = draft.jobs.filter((j) => j.documentId !== documentId);

      return docVersions.map((v) => v.storageKey);
    });

    let deletedFiles = 0;
    for (const key of new Set(removedKeys)) {
      if (this.storage.deleteFile(key)) deletedFiles += 1;
    }

    if (this.graphSync) {
      this.graphSync.enqueue({
        eventType: 'DOCUMENT_DELETED',
        aggregateType: 'DOCUMENT',
        aggregateId: documentId,
        idempotencyKey: `kg:doc-deleted:${documentId}`,
        payload: { deletedFiles },
      });
    }

    return { deletedDocumentId: documentId, deletedFiles };
  }

  // Collections CRUD
  public createCollection(input: CreateCollectionInput): DocumentCollectionRecord {
    const record = this.repo.transact((draft) => {
      const dup = draft.collections.find((c) => c.name.toLowerCase() === input.name.toLowerCase());
      if (dup) {
        throw new ConflictError(`Collection "${input.name}" already exists`);
      }
      const now = new Date().toISOString();
      const created: DocumentCollectionRecord = {
        id: crypto.randomUUID(),
        name: input.name,
        description: input.description ?? '',
        createdAt: now,
        updatedAt: now,
      };
      draft.collections.push(created);
      return structuredClone(created);
    });

    if (this.graphSync) {
      this.graphSync.enqueue({
        eventType: 'COLLECTION_UPSERTED',
        aggregateType: 'COLLECTION',
        aggregateId: record.id,
        idempotencyKey: `kg:col-upsert:${record.id}:${record.updatedAt}`,
        payload: { name: record.name },
      });
    }
    return record;
  }

  public updateCollection(id: string, input: UpdateCollectionInput): DocumentCollectionRecord {
    const updated = this.repo.transact((draft) => {
      const col = draft.collections.find((c) => c.id === id);
      if (!col) throw new NotFoundError(`Collection ${id} not found`);
      if (input.name !== undefined) {
        const dup = draft.collections.find(
          (c) => c.id !== id && c.name.toLowerCase() === input.name!.toLowerCase(),
        );
        if (dup) throw new ConflictError(`Collection "${input.name}" already exists`);
        col.name = input.name;
      }
      if (input.description !== undefined) col.description = input.description;
      col.updatedAt = new Date().toISOString();
      return structuredClone(col);
    });

    if (this.graphSync) {
      this.graphSync.enqueue({
        eventType: 'COLLECTION_UPSERTED',
        aggregateType: 'COLLECTION',
        aggregateId: updated.id,
        idempotencyKey: `kg:col-upsert:${updated.id}:${updated.updatedAt}`,
        payload: { name: updated.name },
      });
    }
    return updated;
  }

  public deleteCollection(id: string): { deletedCollectionId: string } {
    const res = this.repo.transact((draft) => {
      const idx = draft.collections.findIndex((c) => c.id === id);
      if (idx === -1) throw new NotFoundError(`Collection ${id} not found`);
      draft.collections.splice(idx, 1);
      for (const doc of draft.documents) {
        doc.collectionIds = doc.collectionIds.filter((cid) => cid !== id);
      }
      return { deletedCollectionId: id };
    });

    if (this.graphSync) {
      this.graphSync.enqueue({
        eventType: 'COLLECTION_DELETED',
        aggregateType: 'COLLECTION',
        aggregateId: id,
        idempotencyKey: `kg:col-deleted:${id}`,
        payload: {},
      });
    }
    return res;
  }

  // Document Types CRUD
  public createDocumentType(input: CreateDocumentTypeInput): DocumentTypeRecord {
    const record = this.repo.transact((draft) => {
      const dup = draft.documentTypes.find(
        (t) => t.name.toLowerCase() === input.name.toLowerCase(),
      );
      if (dup) throw new ConflictError(`Document type "${input.name}" already exists`);
      const created: DocumentTypeRecord = {
        id: crypto.randomUUID(),
        name: input.name,
        description: input.description ?? '',
        isSystem: false,
        createdAt: new Date().toISOString(),
      };
      draft.documentTypes.push(created);
      return structuredClone(created);
    });

    if (this.graphSync) {
      this.graphSync.enqueue({
        eventType: 'DOCUMENT_TYPE_UPSERTED',
        aggregateType: 'DOCUMENT_TYPE',
        aggregateId: record.id,
        idempotencyKey: `kg:doctype-upsert:${record.id}`,
        payload: { name: record.name },
      });
    }
    return record;
  }

  public deleteDocumentType(id: string): { deletedTypeId: string } {
    const res = this.repo.transact((draft) => {
      const idx = draft.documentTypes.findIndex((t) => t.id === id);
      if (idx === -1) throw new NotFoundError(`Document type ${id} not found`);
      if (draft.documentTypes[idx].isSystem) {
        throw new ValidationError('Built-in document types cannot be deleted');
      }
      draft.documentTypes.splice(idx, 1);
      for (const doc of draft.documents) {
        if (doc.documentTypeId === id) doc.documentTypeId = null;
      }
      return { deletedTypeId: id };
    });

    if (this.graphSync) {
      this.graphSync.enqueue({
        eventType: 'DOCUMENT_TYPE_DELETED',
        aggregateType: 'DOCUMENT_TYPE',
        aggregateId: id,
        idempotencyKey: `kg:doctype-deleted:${id}`,
        payload: {},
      });
    }
    return res;
  }
}
