import { Link, useNavigate } from 'react-router-dom';
import { ENTITY_TYPES, ENTITY_TYPE_REGISTRY } from '../../shared/schema';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import {
  useArchitectureQuery,
  useGraphQuery,
  useInvalidateKnowledgeData,
  useReadinessQuery,
} from '../hooks/useKnowledgeQueries';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

export function DashboardPage() {
  const navigate = useNavigate();
  const invalidate = useInvalidateKnowledgeData();
  const { includeDemo, openEntryModal, showNotice } = useWorkspaceStore();

  const graphQuery = useGraphQuery(includeDemo);
  const readinessQuery = useReadinessQuery();
  const architectureQuery = useArchitectureQuery();

  const graph = graphQuery.data;
  const readiness = readinessQuery.data;
  const architecture = architectureQuery.data;
  const totalUser = graph?.counts.userEntities ?? 0;
  const totalDemo = graph?.counts.demoEntities ?? 0;
  const isEmpty = !graphQuery.isLoading && totalUser === 0 && totalDemo === 0;

  const handleLoadDemo = async () => {
    try {
      const res = await api.loadDemoFixtures();
      await invalidate();
      showNotice(
        'info',
        res.loadedEntities > 0
          ? `Loaded ${res.loadedEntities} isolated demo entities.`
          : 'Isolated demo fixtures are already loaded.',
      );
      navigate('/graph');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to load demo fixtures.');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-6xl px-6 py-8 space-y-8">
        <PageHeader
          title="Dashboard"
          description="Live workspace summary backed directly by the API and operational store."
          actions={
            <>
              <Button variant="secondary" onClick={() => navigate('/graph')}>
                Open Graph Explorer
              </Button>
              <Button variant="primary" onClick={() => openEntryModal('DOCUMENT')}>
                Add Document
              </Button>
            </>
          }
        />

        {/* Real Operational Counts */}
        <section aria-label="Workspace counts">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-hairline bg-hairline md:grid-cols-4">
            <div className="bg-surface px-4 py-4">
              <p className="text-xs text-ink-muted">User Entities</p>
              <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-ink">
                {graphQuery.isLoading ? '—' : totalUser}
              </p>
              <p className="mt-1 text-[11px] font-mono tabular-nums text-ink-muted">
                {totalDemo} demo isolated
              </p>
            </div>
            <div className="bg-surface px-4 py-4">
              <p className="text-xs text-ink-muted">Relationships</p>
              <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-ink">
                {graphQuery.isLoading ? '—' : (graph?.counts.totalRelationships ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted">Schema-validated edges</p>
            </div>
            <div className="bg-surface px-4 py-4">
              <p className="text-xs text-ink-muted">Stored Files</p>
              <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-ink">
                {architectureQuery.isLoading ? '—' : (architecture?.metrics.storedFilesCount ?? 0)}
              </p>
              <p className="mt-1 text-[11px] font-mono tabular-nums text-ink-muted">
                {architecture ? formatBytes(architecture.metrics.storedFilesBytes) : '—'} on disk
              </p>
            </div>
            <div className="bg-surface px-4 py-4">
              <p className="text-xs text-ink-muted">Readiness</p>
              <p
                className={`mt-1 text-lg font-semibold ${
                  readiness?.status === 'ready'
                    ? 'text-emerald-700'
                    : readinessQuery.isError
                      ? 'text-red-700'
                      : 'text-ink-secondary'
                }`}
              >
                {readinessQuery.isLoading
                  ? 'Checking…'
                  : readiness?.status === 'ready'
                    ? 'Ready'
                    : readinessQuery.isError
                      ? 'Unavailable'
                      : 'Not Ready'}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted truncate">
                {readiness?.runtime ?? 'Checking API connection'}
              </p>
            </div>
          </div>
        </section>

        {/* Genuine Empty State vs Real Breakdown */}
        {isEmpty ? (
          <EmptyState
            title="Your workspace has no records yet"
            description="KnowledgeGraphor launches cleanly with no fake production data. Add your first document, create an entity, or explicitly load isolated sample fixtures to test the graph explorer."
            actions={
              <>
                <Button variant="primary" onClick={() => openEntryModal('DOCUMENT')}>
                  Add First Document
                </Button>
                <Button variant="secondary" onClick={() => openEntryModal('CONCEPT')}>
                  Create Entity
                </Button>
                <Button variant="ghost" onClick={handleLoadDemo}>
                  Load isolated sample fixtures
                </Button>
              </>
            }
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-hairline bg-surface">
              <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
                <h2 className="text-sm font-semibold text-ink">Entities by Type</h2>
                <Link
                  to="/graph"
                  className="text-xs font-medium text-accent hover:text-accent-hover"
                >
                  Explore graph
                </Link>
              </div>
              <div className="divide-y divide-hairline">
                {ENTITY_TYPES.map((type) => {
                  const def = ENTITY_TYPE_REGISTRY[type];
                  const count = graph?.counts.entitiesByType[type] ?? 0;
                  return (
                    <div
                      key={type}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <span className="text-ink">{def.pluralLabel}</span>
                      <span className="font-mono tabular-nums text-ink-secondary">{count}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-lg border border-hairline bg-surface">
              <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
                <h2 className="text-sm font-semibold text-ink">Next Steps & Modules</h2>
                <Link
                  to="/settings"
                  className="text-xs font-medium text-accent hover:text-accent-hover"
                >
                  System status
                </Link>
              </div>
              <div className="divide-y divide-hairline text-xs">
                <Link
                  to="/documents"
                  className="flex items-center justify-between px-4 py-3 hover:bg-canvas"
                >
                  <div>
                    <p className="font-medium text-ink">Documents</p>
                    <p className="text-ink-muted">Upload and verify source files stored locally.</p>
                  </div>
                  <span className="text-accent font-medium">Open</span>
                </Link>
                <Link
                  to="/relations"
                  className="flex items-center justify-between px-4 py-3 hover:bg-canvas"
                >
                  <div>
                    <p className="font-medium text-ink">Relations</p>
                    <p className="text-ink-muted">
                      Inspect and link entities using schema-validated rules.
                    </p>
                  </div>
                  <span className="text-accent font-medium">Open</span>
                </Link>
                <Link
                  to="/ai"
                  className="flex items-center justify-between px-4 py-3 hover:bg-canvas"
                >
                  <div>
                    <p className="font-medium text-ink">Knowledge AI</p>
                    <p className="text-ink-muted">Deferred to a later phase (not yet enabled).</p>
                  </div>
                  <span className="text-ink-muted font-medium">Planned</span>
                </Link>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
