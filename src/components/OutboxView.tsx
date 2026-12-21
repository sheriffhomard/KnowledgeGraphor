import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { OUTBOX_STATUSES, type OutboxEventRecord, type OutboxStatus } from '../../shared/schema';
import { api } from '../lib/api';
import { formatDateTime, formatShortUuid } from '../lib/format';

interface OutboxViewProps {
  refreshSignal: number;
  onSyncCompleted: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

export function OutboxView({ refreshSignal, onSyncCompleted, onError }: OutboxViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | OutboxStatus>('ALL');
  const [events, setEvents] = useState<OutboxEventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [processingAll, setProcessingAll] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.listOutboxEvents(
        statusFilter === 'ALL' ? undefined : statusFilter,
      );
      setEvents(response.events);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load outbox events.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onError]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents, refreshSignal]);

  const handleProcessPending = async () => {
    setProcessingAll(true);
    try {
      const result = await api.processOutbox();
      await loadEvents();
      await onSyncCompleted(
        `Processed ${result.processed} event(s), skipped ${result.skippedDuplicate} duplicate(s), ${result.remainingPending} pending.`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to process outbox.');
    } finally {
      setProcessingAll(false);
    }
  };

  const handleReplay = async (eventId: string) => {
    setBusyId(eventId);
    try {
      const result = await api.replayOutboxEvent(eventId);
      await loadEvents();
      await onSyncCompleted(
        result.applied
          ? `Replayed event ${formatShortUuid(eventId)} and updated projection.`
          : `Event ${formatShortUuid(eventId)} safely skipped (${result.reason ?? 'ALREADY_APPLIED'}) — idempotency preserved.`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to replay outbox event.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-6xl px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
          <div>
            <h1 className="text-xl font-semibold text-ink">Transactional Outbox</h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Durable event log synchronizing operational writes to the graph projection using
              idempotency keys.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-md bg-surface-subtle p-1">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === 'ALL'
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                All
              </button>
              {OUTBOX_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === status
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {status[0] + status.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleProcessPending}
              disabled={processingAll}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${processingAll ? 'animate-spin' : ''}`} />
              Process Pending
            </button>
          </div>
        </div>

        {loading ? (
          <div className="rounded-lg border border-hairline bg-surface p-8 text-center text-sm text-ink-secondary">
            Loading outbox events…
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-lg border border-hairline bg-surface px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-ink">No outbox events recorded</h2>
            <p className="mt-1.5 text-sm text-ink-secondary">
              Every entity, relationship, and document file mutation emits an atomic outbox event
              with an idempotency key.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
            <table className="w-full min-w-[880px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-canvas text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">Event Type</th>
                  <th className="px-4 py-2.5 font-medium">Aggregate</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Attempts</th>
                  <th className="px-4 py-2.5 font-medium">Idempotency Key</th>
                  <th className="px-4 py-2.5 font-medium">Created</th>
                  <th className="px-4 py-2.5 font-medium text-right">Replay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-canvas/70 transition-colors">
                    <td className="px-4 py-2.5 font-mono text-ink whitespace-nowrap">
                      {ev.eventType}
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary whitespace-nowrap">
                      {ev.aggregateType} ·{' '}
                      <span className="font-mono text-ink-muted">
                        {formatShortUuid(ev.aggregateId)}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-2.5 font-medium whitespace-nowrap ${
                        ev.status === 'PROCESSED'
                          ? 'text-emerald-700'
                          : ev.status === 'FAILED'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {ev.status[0] + ev.status.slice(1).toLowerCase()}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-ink-secondary">
                      {ev.attempts}
                    </td>
                    <td
                      className="px-4 py-2.5 font-mono text-[11px] text-ink-muted max-w-[240px] truncate"
                      title={ev.idempotencyKey}
                    >
                      {ev.idempotencyKey}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-ink-muted whitespace-nowrap">
                      {formatDateTime(ev.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyId === ev.id}
                        onClick={() => handleReplay(ev.id)}
                        className="inline-flex items-center gap-1 rounded border border-hairline-strong bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink hover:bg-surface-subtle disabled:opacity-40"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Replay
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
