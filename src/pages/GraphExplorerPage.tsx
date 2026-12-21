import { useMemo, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import {
  ENTITY_TYPES,
  ENTITY_TYPE_REGISTRY,
  RELATIONSHIP_TYPES,
  RELATIONSHIP_TYPE_REGISTRY,
} from '../../shared/schema';
import { EntityInspector } from '../components/EntityInspector';
import { GraphCanvas, type GraphLayoutName } from '../components/GraphCanvas';
import { KnowledgeGraphWorkspace } from '../components/graph/KnowledgeGraphWorkspace';
import { useGraphQuery, useInvalidateKnowledgeData } from '../hooks/useKnowledgeQueries';
import { api } from '../lib/api';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

const LAYOUT_OPTIONS: Array<{ value: GraphLayoutName; label: string }> = [
  { value: 'cose', label: 'Force (CoSE)' },
  { value: 'concentric', label: 'Concentric' },
  { value: 'breadthfirst', label: 'Hierarchy' },
  { value: 'grid', label: 'Grid' },
  { value: 'circle', label: 'Circle' },
];

export function GraphExplorerPage() {
  const [graphMode, setGraphMode] = useState<'kg' | 'workspace'>('kg');
  const invalidate = useInvalidateKnowledgeData();
  const {
    filterSidebarOpen,
    setFilterSidebarOpen,
    includeDemo,
    setIncludeDemo,
    searchQuery,
    setSearchQuery,
    enabledEntityTypes,
    toggleEntityType,
    resetEntityTypes,
    enabledRelTypes,
    toggleRelType,
    resetRelTypes,
    layoutName,
    setLayoutName,
    fitSignal,
    triggerFit,
    selectedNodeId,
    setSelectedNodeId,
    selectedEdgeId,
    setSelectedEdgeId,
    openEntryModal,
    showNotice,
  } = useWorkspaceStore();

  const graphQuery = useGraphQuery(includeDemo);
  const graph = graphQuery.data;

  const handleDataChanged = async (message?: string) => {
    await invalidate();
    if (message) showNotice('info', message);
  };

  const handleError = (message: string) => {
    showNotice('error', message);
  };

  const handleLoadDemoFixtures = async () => {
    try {
      const res = await api.loadDemoFixtures();
      setIncludeDemo(true);
      await invalidate();
      showNotice(
        'info',
        res.loadedEntities > 0
          ? `Loaded ${res.loadedEntities} isolated demo entities and ${res.loadedRelationships} relationships.`
          : 'Isolated demo fixtures are already loaded.',
      );
      triggerFit();
    } catch (err) {
      handleError(err instanceof Error ? err.message : 'Failed to load demo fixtures.');
    }
  };

  const handleClearDemoFixtures = async () => {
    try {
      const res = await api.clearDemoFixtures();
      if (selectedNodeId && graph?.nodes.find((n) => n.id === selectedNodeId)?.isDemo) {
        setSelectedNodeId(null);
      }
      if (selectedEdgeId && graph?.edges.find((e) => e.id === selectedEdgeId)?.isDemo) {
        setSelectedEdgeId(null);
      }
      await invalidate();
      showNotice(
        'info',
        `Removed ${res.removedEntities} demo entities and ${res.removedRelationships} demo relationships.`,
      );
    } catch (err) {
      handleError(err instanceof Error ? err.message : 'Failed to clear demo fixtures.');
    }
  };

  const filteredNodes = useMemo(() => {
    if (!graph) return [];
    const q = searchQuery.trim().toLowerCase();
    return graph.nodes.filter((entity) => {
      if (!enabledEntityTypes.has(entity.type)) return false;
      if (!q) return true;
      return (
        entity.title.toLowerCase().includes(q) ||
        entity.description.toLowerCase().includes(q) ||
        entity.id.toLowerCase().includes(q) ||
        (entity.file?.originalFilename.toLowerCase().includes(q) ?? false)
      );
    });
  }, [graph, enabledEntityTypes, searchQuery]);

  const filteredEdges = useMemo(() => {
    if (!graph) return [];
    const visibleIds = new Set(filteredNodes.map((n) => n.id));
    return graph.edges.filter(
      (edge) =>
        enabledRelTypes.has(edge.type) &&
        visibleIds.has(edge.sourceId) &&
        visibleIds.has(edge.targetId),
    );
  }, [graph, filteredNodes, enabledRelTypes]);

  const hasAnyEntitiesInStore =
    (graph?.counts.userEntities ?? 0) + (graph?.counts.demoEntities ?? 0) > 0;
  const demoCount = graph?.counts.demoEntities ?? 0;

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-6 border-b border-hairline bg-surface px-5 text-xs font-medium">
        <button
          type="button"
          onClick={() => setGraphMode('kg')}
          className={`border-b-2 py-2.5 transition-colors whitespace-nowrap shrink-0 ${
            graphMode === 'kg'
              ? 'border-accent text-ink'
              : 'border-transparent text-ink-secondary hover:text-ink'
          }`}
        >
          Knowledge Graph (Live Sync)
        </button>
        <button
          type="button"
          onClick={() => setGraphMode('workspace')}
          className={`border-b-2 py-2.5 transition-colors whitespace-nowrap shrink-0 ${
            graphMode === 'workspace'
              ? 'border-accent text-ink'
              : 'border-transparent text-ink-secondary hover:text-ink'
          }`}
        >
          Foundation Entities
        </button>
      </div>

      {graphMode === 'kg' ? (
        <KnowledgeGraphWorkspace />
      ) : (
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {filterSidebarOpen ? (
            <aside className="flex w-60 shrink-0 flex-col border-r border-hairline bg-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
                <span className="text-xs font-semibold text-ink-secondary">Explorer Filters</span>
                <button
                  type="button"
                  onClick={() => setFilterSidebarOpen(false)}
                  className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                  title="Collapse filters"
                  aria-label="Collapse filters"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter nodes by name, ID…"
                    className="w-full rounded-md border border-hairline-strong bg-canvas py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="layout-select"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Graph layout
                  </label>
                  <select
                    id="layout-select"
                    value={layoutName}
                    onChange={(e) => setLayoutName(e.target.value as GraphLayoutName)}
                    className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    {LAYOUT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="border-t border-hairline pt-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-ink-secondary">Entity types</span>
                    <button
                      type="button"
                      onClick={resetEntityTypes}
                      className="text-[11px] font-medium text-accent hover:text-accent-hover"
                    >
                      Show all
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {ENTITY_TYPES.map((type) => {
                      const def = ENTITY_TYPE_REGISTRY[type];
                      const count = graph?.counts.entitiesByType[type] ?? 0;
                      return (
                        <label
                          key={type}
                          className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 text-xs hover:bg-canvas transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={enabledEntityTypes.has(type)}
                              onChange={() => toggleEntityType(type)}
                              className="h-3.5 w-3.5 rounded border-hairline-strong accent-accent"
                            />
                            <span
                              className="inline-block h-2.5 w-2.5 shrink-0"
                              style={{
                                backgroundColor: def.surfaceTint,
                                border: `1.5px solid ${def.color}`,
                                borderRadius: def.shape === 'ellipse' ? '9999px' : '2px',
                                transform:
                                  def.shape === 'diamond' ? 'rotate(45deg) scale(0.85)' : undefined,
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate text-ink">{def.pluralLabel}</span>
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                            {count}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-hairline pt-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-ink-secondary">Relationships</span>
                    <button
                      type="button"
                      onClick={resetRelTypes}
                      className="text-[11px] font-medium text-accent hover:text-accent-hover"
                    >
                      Show all
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {RELATIONSHIP_TYPES.map((type) => {
                      const def = RELATIONSHIP_TYPE_REGISTRY[type];
                      const count = graph?.counts.relationshipsByType[type] ?? 0;
                      return (
                        <label
                          key={type}
                          className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 text-xs hover:bg-canvas transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={enabledRelTypes.has(type)}
                              onChange={() => toggleRelType(type)}
                              className="h-3.5 w-3.5 rounded border-hairline-strong accent-accent"
                            />
                            <span className="truncate font-mono text-[11px] text-ink-secondary">
                              {def.type}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                            {count}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-hairline pt-4 space-y-2.5">
                  <span className="block text-xs font-medium text-ink-secondary">
                    Demo fixture isolation
                  </span>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={includeDemo}
                      onChange={(e) => setIncludeDemo(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-hairline-strong accent-accent"
                    />
                    <span>Show demo fixtures ({demoCount})</span>
                  </label>
                  {demoCount === 0 ? (
                    <button
                      type="button"
                      onClick={handleLoadDemoFixtures}
                      className="w-full rounded-md border border-hairline-strong bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors"
                    >
                      Load Sample Fixtures
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleClearDemoFixtures}
                      className="w-full rounded-md border border-hairline-strong bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
                    >
                      Remove Demo Fixtures
                    </button>
                  )}
                  <p className="text-[11px] leading-relaxed text-ink-muted">
                    Sample records stay tagged separately and never alter user data.
                  </p>
                </div>
              </div>
            </aside>
          ) : (
            <div className="flex shrink-0 flex-col border-r border-hairline bg-surface p-2">
              <button
                type="button"
                onClick={() => setFilterSidebarOpen(true)}
                className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                title="Expand filters"
                aria-label="Expand filters"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          <GraphCanvas
            nodes={filteredNodes}
            edges={filteredEdges}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            layoutName={layoutName}
            fitSignal={fitSignal}
            loading={graphQuery.isLoading}
            onSelectNode={setSelectedNodeId}
            onSelectEdge={setSelectedEdgeId}
            onOpenAddDocument={() => openEntryModal('DOCUMENT')}
            onOpenAddEntity={() => openEntryModal('CONCEPT')}
            onLoadDemoFixtures={handleLoadDemoFixtures}
            hasAnyEntitiesInStore={hasAnyEntitiesInStore}
          />

          <EntityInspector
            allNodes={graph?.nodes ?? []}
            allEdges={graph?.edges ?? []}
            selectedNodeId={selectedNodeId}
            selectedEdgeId={selectedEdgeId}
            onSelectNode={setSelectedNodeId}
            onSelectEdge={setSelectedEdgeId}
            onDataChanged={handleDataChanged}
            onError={handleError}
          />
        </div>
      )}
    </div>
  );
}
