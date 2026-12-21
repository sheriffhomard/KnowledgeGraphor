import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ArchitectureView } from '../components/ArchitectureView';
import { OutboxView } from '../components/OutboxView';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import {
  useHealthQuery,
  useInvalidateKnowledgeData,
  useReadinessQuery,
} from '../hooks/useKnowledgeQueries';
import { API_BASE_URL, api } from '../lib/api';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

type SettingsSection = 'system' | 'outbox' | 'architecture';

export function SettingsPage() {
  const [section, setSection] = useState<SettingsSection>('system');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const invalidate = useInvalidateKnowledgeData();
  const { includeDemo, setIncludeDemo, showNotice } = useWorkspaceStore();

  const healthQuery = useHealthQuery();
  const readinessQuery = useReadinessQuery();

  const handleRefreshChecks = async () => {
    await Promise.all([healthQuery.refetch(), readinessQuery.refetch()]);
    setRefreshSignal((prev) => prev + 1);
  };

  const handleLoadDemo = async () => {
    try {
      const res = await api.loadDemoFixtures();
      setIncludeDemo(true);
      await invalidate();
      setRefreshSignal((prev) => prev + 1);
      showNotice(
        'info',
        res.loadedEntities > 0
          ? `Loaded ${res.loadedEntities} isolated demo entities and ${res.loadedRelationships} relationships.`
          : 'Isolated demo fixtures are already loaded.',
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to load demo fixtures.');
    }
  };

  const handleClearDemo = async () => {
    try {
      const res = await api.clearDemoFixtures();
      await invalidate();
      setRefreshSignal((prev) => prev + 1);
      showNotice(
        'info',
        `Removed ${res.removedEntities} demo entities and ${res.removedRelationships} relationships.`,
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to clear demo fixtures.');
    }
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-canvas">
      <div className="shrink-0 border-b border-hairline bg-surface px-6 pt-6">
        <div className="mx-auto max-w-6xl space-y-5">
          <PageHeader
            title="Settings"
            description="Environment diagnostics, demo fixture isolation, transactional outbox, and architecture status."
            actions={
              <Button variant="secondary" size="sm" onClick={handleRefreshChecks}>
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Checks
              </Button>
            }
          />
          <div className="flex items-center gap-6 text-xs font-medium">
            {(
              [
                { id: 'system', label: 'System & Health' },
                { id: 'outbox', label: 'Transactional Outbox' },
                { id: 'architecture', label: 'Architecture Matrix' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`border-b-2 pb-3 transition-colors whitespace-nowrap shrink-0 ${
                  section === tab.id
                    ? 'border-accent text-ink'
                    : 'border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {section === 'system' && (
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-6xl px-6 py-8 space-y-6">
            <section className="rounded-lg border border-hairline bg-surface divide-y divide-hairline">
              <div className="px-5 py-4">
                <h2 className="text-sm font-semibold text-ink">API Connectivity & Readiness</h2>
                <p className="mt-1 text-xs text-ink-secondary">
                  Configured endpoint: <span className="font-mono text-ink">{API_BASE_URL}</span>
                </p>
              </div>
              <div className="grid gap-px bg-hairline md:grid-cols-2">
                <div className="bg-surface px-5 py-4 text-xs space-y-1">
                  <p className="text-ink-muted">Health Check (/health)</p>
                  <p
                    className={`font-semibold ${
                      healthQuery.data?.status === 'ok'
                        ? 'text-emerald-700'
                        : healthQuery.isError
                          ? 'text-red-700'
                          : 'text-ink-secondary'
                    }`}
                  >
                    {healthQuery.isLoading
                      ? 'Checking…'
                      : healthQuery.data?.status === 'ok'
                        ? 'OK'
                        : 'Unavailable'}
                  </p>
                  {healthQuery.data && (
                    <p className="font-mono text-[11px] text-ink-muted">
                      {healthQuery.data.service} · v{healthQuery.data.version}
                    </p>
                  )}
                </div>
                <div className="bg-surface px-5 py-4 text-xs space-y-1">
                  <p className="text-ink-muted">Readiness Check (/ready)</p>
                  <p
                    className={`font-semibold ${
                      readinessQuery.data?.status === 'ready'
                        ? 'text-emerald-700'
                        : readinessQuery.isError
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {readinessQuery.isLoading
                      ? 'Checking…'
                      : readinessQuery.data?.status === 'ready'
                        ? 'Ready'
                        : 'Not Ready'}
                  </p>
                  {readinessQuery.data && (
                    <p className="font-mono text-[11px] text-ink-muted">
                      runtime: {readinessQuery.data.runtime}
                    </p>
                  )}
                </div>
              </div>
              {readinessQuery.data && (
                <div className="px-5 py-4 space-y-2">
                  <p className="text-xs font-medium text-ink-secondary">Subsystem Checks</p>
                  <div className="divide-y divide-hairline rounded-md border border-hairline">
                    {Object.entries(readinessQuery.data.checks).map(([name, item]) => (
                      <div
                        key={name}
                        className="flex items-center justify-between gap-4 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono text-ink">{name}</span>
                          <span className="ml-2 text-ink-muted">{item.detail}</span>
                        </div>
                        <span
                          className={`font-medium whitespace-nowrap ${
                            item.status === 'ok'
                              ? 'text-emerald-700'
                              : item.status === 'degraded'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-lg border border-hairline bg-surface p-5 space-y-3">
              <h2 className="text-sm font-semibold text-ink">Demo Fixture Isolation</h2>
              <p className="text-xs leading-relaxed text-ink-secondary">
                Sample fixtures are strictly separated using{' '}
                <span className="font-mono">isDemo: true</span> flags. They are never loaded
                automatically and can be cleared without touching user data.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink mr-4">
                  <input
                    type="checkbox"
                    checked={includeDemo}
                    onChange={(e) => setIncludeDemo(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-hairline-strong accent-accent"
                  />
                  <span>Display isolated demo records in Explorer</span>
                </label>
                <Button variant="secondary" size="sm" onClick={handleLoadDemo}>
                  Load Sample Fixtures
                </Button>
                <Button variant="danger" size="sm" onClick={handleClearDemo}>
                  Clear Demo Fixtures
                </Button>
              </div>
            </section>
          </div>
        </div>
      )}

      {section === 'outbox' && (
        <OutboxView
          refreshSignal={refreshSignal}
          onSyncCompleted={async (message) => {
            await invalidate();
            setRefreshSignal((prev) => prev + 1);
            showNotice('info', message);
          }}
          onError={(message) => showNotice('error', message)}
        />
      )}

      {section === 'architecture' && (
        <ArchitectureView
          refreshSignal={refreshSignal}
          onError={(message) => showNotice('error', message)}
        />
      )}
    </div>
  );
}
