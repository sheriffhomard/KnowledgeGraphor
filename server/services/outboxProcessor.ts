import type { OutboxEventRecord } from '../../shared/schema.ts';
import { NotFoundError } from '../errors.ts';
import type { GraphProjectionRepository } from '../repositories/graphProjectionRepository.ts';
import type { OperationalRepository } from '../repositories/operationalRepository.ts';

/**
 * Idempotent Transactional Outbox Processor.
 * Synchronizes operational mutations into the graph projection repository.
 * Designed to be extracted into a Redis + RQ/Dramatiq worker in a future phase.
 */

export interface OutboxBatchResult {
  processed: number;
  skippedDuplicate: number;
  failed: number;
  remainingPending: number;
}

export class OutboxProcessor {
  private readonly operationalRepo: OperationalRepository;
  private readonly graphRepo: GraphProjectionRepository;

  constructor(operationalRepo: OperationalRepository, graphRepo: GraphProjectionRepository) {
    this.operationalRepo = operationalRepo;
    this.graphRepo = graphRepo;
  }

  public processPending(): OutboxBatchResult {
    const snap = this.operationalRepo.snapshot();
    const pending = snap.outboxEvents
      .filter((ev) => ev.status === 'PENDING')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    let processed = 0;
    let skippedDuplicate = 0;
    let failed = 0;

    for (const event of pending) {
      const outcome = this.processSingle(event);
      if (outcome.status === 'PROCESSED') {
        processed += 1;
        if (!outcome.applied) {
          skippedDuplicate += 1;
        }
      } else {
        failed += 1;
      }
    }

    const updatedSnap = this.operationalRepo.snapshot();
    const remainingPending = updatedSnap.outboxEvents.filter(
      (ev) => ev.status === 'PENDING',
    ).length;

    return {
      processed,
      skippedDuplicate,
      failed,
      remainingPending,
    };
  }

  public replayEvent(eventId: string): {
    event: OutboxEventRecord;
    applied: boolean;
    reason?: string;
  } {
    const snap = this.operationalRepo.snapshot();
    const existing = snap.outboxEvents.find((ev) => ev.id === eventId);
    if (!existing) {
      throw new NotFoundError(`Outbox event ${eventId} not found`);
    }

    const outcome = this.processSingle(existing);
    const after = this.operationalRepo.snapshot().outboxEvents.find((ev) => ev.id === eventId)!;
    return {
      event: after,
      applied: outcome.applied,
      reason: outcome.reason,
    };
  }

  private processSingle(event: OutboxEventRecord): {
    status: 'PROCESSED' | 'FAILED';
    applied: boolean;
    reason?: string;
  } {
    try {
      const result = this.graphRepo.applyEvent(event);
      this.operationalRepo.transact((draft) => {
        const target = draft.outboxEvents.find((ev) => ev.id === event.id);
        if (!target) return;
        target.status = 'PROCESSED';
        target.attempts += 1;
        target.lastError = null;
        target.processedAt = new Date().toISOString();
      });
      return { status: 'PROCESSED', applied: result.applied, reason: result.reason };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown projection sync error';
      this.operationalRepo.transact((draft) => {
        const target = draft.outboxEvents.find((ev) => ev.id === event.id);
        if (!target) return;
        target.status = 'FAILED';
        target.attempts += 1;
        target.lastError = message;
      });
      return { status: 'FAILED', applied: false, reason: message };
    }
  }
}
