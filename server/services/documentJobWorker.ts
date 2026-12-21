import type { ProcessingJobRecord } from '../../shared/documents.ts';
import type { ExtractionPipeline } from '../extraction/pipeline.ts';
import type { DocumentRepository } from '../repositories/documentRepository.ts';
import type { LocalFileStorage } from '../storage/localFileStorage.ts';
import type { GraphSyncService } from '../graph/graphSyncService.ts';

/**
 * Retryable, idempotent asynchronous document extraction job worker.
 * Models the Redis + RQ/Dramatiq worker pipeline inside the preview environment.
 *
 * Explicit state transitions:
 *   UPLOADED -> QUEUED -> PROCESSING -> EXTRACTED -> COMPLETED | FAILED
 */

export class DocumentJobWorker {
  private readonly repo: DocumentRepository;
  private readonly storage: LocalFileStorage;
  private readonly pipeline: ExtractionPipeline;
  private readonly graphSync?: GraphSyncService;
  private readonly queue: string[] = [];
  private activePromise: Promise<void> | null = null;
  private scheduled = false;

  constructor(deps: {
    repo: DocumentRepository;
    storage: LocalFileStorage;
    pipeline: ExtractionPipeline;
    graphSync?: GraphSyncService;
  }) {
    this.repo = deps.repo;
    this.storage = deps.storage;
    this.pipeline = deps.pipeline;
    this.graphSync = deps.graphSync;
  }

  public enqueue(jobId: string, options: { autoStart?: boolean } = {}): void {
    const autoStart = options.autoStart ?? true;
    if (!this.queue.includes(jobId)) {
      this.queue.push(jobId);
    }
    if (autoStart && !this.scheduled) {
      this.scheduled = true;
      setImmediate(() => {
        this.scheduled = false;
        void this.drainQueue();
      });
    }
  }

  public async drainQueue(): Promise<void> {
    if (this.activePromise) {
      await this.activePromise;
      if (this.queue.length === 0) return;
    }

    this.activePromise = (async () => {
      while (this.queue.length > 0) {
        const nextJobId = this.queue.shift()!;
        await this.processJob(nextJobId);
      }
    })();

    try {
      await this.activePromise;
    } finally {
      this.activePromise = null;
    }
  }

  public async processJob(jobId: string): Promise<ProcessingJobRecord | null> {
    const snap = this.repo.snapshot();
    const job = snap.jobs.find((j) => j.id === jobId);
    if (!job) return null;

    // Idempotency guard: already completed jobs are safely skipped
    if (job.status === 'COMPLETED') {
      return job;
    }

    const doc = snap.documents.find((d) => d.id === job.documentId);
    const version = snap.versions.find((v) => v.id === job.versionId);
    if (!doc || !version) {
      return this.markFailed(jobId, 'Document or version no longer exists');
    }

    const now = new Date().toISOString();
    this.repo.transact((draft) => {
      const targetJob = draft.jobs.find((j) => j.id === jobId);
      const targetDoc = draft.documents.find((d) => d.id === doc.id);
      const targetVer = draft.versions.find((v) => v.id === version.id);
      if (!targetJob || !targetDoc || !targetVer) return;
      targetJob.status = 'PROCESSING';
      targetJob.attempts += 1;
      targetJob.progressPercent = 25;
      targetJob.currentStep = `Extracting content via ${doc.format.toUpperCase()} adapter`;
      targetJob.startedAt = targetJob.startedAt ?? now;
      targetJob.lastError = null;
      targetJob.updatedAt = now;
      targetDoc.processingStatus = 'PROCESSING';
      targetDoc.updatedAt = now;
      targetVer.processingStatus = 'PROCESSING';
    });

    try {
      const buffer = this.storage.readFileBuffer(version.storageKey);
      const extraction = await this.pipeline.extract({
        documentId: doc.id,
        versionId: version.id,
        buffer,
        filename: version.originalFilename,
        format: doc.format,
        ocrRequested: job.ocrRequested,
      });

      const extractedAt = new Date().toISOString();
      this.repo.transact((draft) => {
        const targetJob = draft.jobs.find((j) => j.id === jobId);
        const targetDoc = draft.documents.find((d) => d.id === doc.id);
        const targetVer = draft.versions.find((v) => v.id === version.id);
        if (!targetJob || !targetDoc || !targetVer) return;

        // Intermediate EXTRACTED state recorded explicitly
        targetJob.status = 'EXTRACTED';
        targetJob.progressPercent = 80;
        targetJob.currentStep = `Indexed ${extraction.chunks.length} chunk(s); finalizing metadata`;
        targetJob.updatedAt = extractedAt;
        targetDoc.processingStatus = 'EXTRACTED';
        targetVer.processingStatus = 'EXTRACTED';

        // Replace chunks idempotently for this version
        draft.chunks = draft.chunks.filter((c) => c.versionId !== version.id);
        draft.chunks.push(...extraction.chunks);
        draft.extractedTexts[version.id] = extraction.fullText;

        // Only update current document projection if this is the active version
        if (targetDoc.currentVersionId === version.id) {
          targetDoc.extractedMetadata = extraction.metadata;
          targetDoc.structure = extraction.structure;
          targetDoc.extractedTextPreview = extraction.fullText.slice(0, 600);
          targetDoc.chunkCount = extraction.chunks.length;
          // Respect user-provided title; fill default from extracted metadata if still filename stem
          if (!targetDoc.userMetadata.authors.length && extraction.metadata.author) {
            targetDoc.userMetadata.authors = [extraction.metadata.author];
          }
        }
      });

      const completedAt = new Date().toISOString();
      const finished = this.repo.transact((draft) => {
        const targetJob = draft.jobs.find((j) => j.id === jobId);
        const targetDoc = draft.documents.find((d) => d.id === doc.id);
        const targetVer = draft.versions.find((v) => v.id === version.id);
        if (!targetJob || !targetDoc || !targetVer) return null;

        targetJob.status = 'COMPLETED';
        targetJob.progressPercent = 100;
        targetJob.currentStep = extraction.metadata.ocrRequired
          ? 'Completed (scanned PDF detected — OCR optional)'
          : 'Completed';
        targetJob.completedAt = completedAt;
        targetJob.updatedAt = completedAt;
        targetDoc.processingStatus = 'COMPLETED';
        targetDoc.updatedAt = completedAt;
        targetVer.processingStatus = 'COMPLETED';
        return { ...targetJob };
      });

      if (finished && this.graphSync) {
        this.graphSync.enqueue({
          eventType: 'DOCUMENT_EXTRACTED',
          aggregateType: 'DOCUMENT',
          aggregateId: doc.id,
          idempotencyKey: `kg:doc-extracted:${version.id}:${extraction.chunks.length}`,
          payload: { versionId: version.id, chunkCount: extraction.chunks.length },
        });
      }

      return finished;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Extraction failed unexpectedly';
      return this.markFailed(jobId, message);
    }
  }

  private markFailed(jobId: string, errorMessage: string): ProcessingJobRecord | null {
    const now = new Date().toISOString();
    return this.repo.transact((draft) => {
      const targetJob = draft.jobs.find((j) => j.id === jobId);
      if (!targetJob) return null;
      const targetDoc = draft.documents.find((d) => d.id === targetJob.documentId);
      const targetVer = draft.versions.find((v) => v.id === targetJob.versionId);

      targetJob.status = 'FAILED';
      targetJob.progressPercent = 100;
      targetJob.currentStep = 'Extraction failed';
      targetJob.lastError = errorMessage;
      targetJob.updatedAt = now;

      if (targetDoc) {
        targetDoc.processingStatus = 'FAILED';
        targetDoc.updatedAt = now;
      }
      if (targetVer) {
        targetVer.processingStatus = 'FAILED';
      }
      return { ...targetJob };
    });
  }
}
