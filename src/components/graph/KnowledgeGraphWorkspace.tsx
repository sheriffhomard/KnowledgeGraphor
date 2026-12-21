import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import {
  KG_EDGE_STATUSES,
  KG_NODE_LABELS,
  KG_ORIGINS,
  KG_RELATIONSHIP_TYPES,
  type KgEdgeStatus,
  type KgNodeLabel,
  type KgOrigin,
  type KgRelationshipType,
} from '../../../shared/graphSchema';
import {
  GRAPH_VIEW_REGISTRY,
  type GraphViewMode,
  type SavedGraphViewRecord,
} from '../../../shared/graphViews';
import { kgApi } from '../../lib/kgApi';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { Button } from '../ui/Button';
import { GraphCanvasView } from './GraphCanvasView';
import { GraphFilterRail } from './GraphFilterRail';
import { GraphToolbar } from './GraphToolbar';
import { NodeContextPanel } from './NodeContextPanel';
import type { KgLayoutName } from './graphStyles';

export function KnowledgeGraphWorkspace() {
  const queryClient = useQueryClient();
  const { showNotice } = useWorkspaceStore();

  const [filterOpen, setFilterOpen] = useState(true);
  const [viewMode, setViewMode] = useState<GraphViewMode>('global');
  const [layoutName, setLayoutName] = useState<KgLayoutName>('cose');
  const [search, setSearch] = useState('');
  const [enabledLabels, setEnabledLabels] = useState<Set<KgNodeLabel>>(
    () => new Set(KG_NODE_LABELS),
  );
  const [enabledRelTypes, setEnabledRelTypes] = useState<Set<KgRelationshipType>>(
    () => new Set(KG_RELATIONSHIP_TYPES),
  );
  const [enabledOrigins, setEnabledOrigins] = useState<Set<KgOrigin>>(() => new Set(KG_ORIGINS));
  const [enabledStatuses, setEnabledStatuses] = useState<Set<KgEdgeStatus>>(
    () => new Set(KG_EDGE_STATUSES),
  );
  const [authorId, setAuthorId] = useState<string | null>(null);
  const [documentTypeId, setDocumentTypeId] = useState<string | null>(null);
  const [minConfidence, setMinConfidence] = useState(0);
  const [depth, setDepth] = useState(2);
  const [limit, setLimit] = useState(100);
  const [offset, setOffset] = useState(0);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<Set<string>>(new Set());
  const [highlightedEdgeIds, setHighlightedEdgeIds] = useState<Set<string>>(new Set());
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [confirmDeleteForce, setConfirmDeleteForce] = useState(false);

  const [createNodeOpen, setCreateNodeOpen] = useState(false);
  const [newNodeLabel, setNewNodeLabel] = useState<KgNodeLabel>('Concept');
  const [newNodeName, setNewNodeName] = useState('');

  const labelsKey = useMemo(() => Array.from(enabledLabels).sort().join(','), [enabledLabels]);
  const relsKey = useMemo(() => Array.from(enabledRelTypes).sort().join(','), [enabledRelTypes]);
  const originsKey = useMemo(() => Array.from(enabledOrigins).sort().join(','), [enabledOrigins]);
  const statusesKey = useMemo(
    () => Array.from(enabledStatuses).sort().join(','),
    [enabledStatuses],
  );

  const graphQuery = useQuery({
    queryKey: [
      'kg',
      'graph',
      viewMode,
      labelsKey,
      relsKey,
      originsKey,
      statusesKey,
      minConfidence,
      authorId,
      documentTypeId,
      focusNodeId,
      depth,
      limit,
      offset,
      search,
    ],
    queryFn: () =>
      kgApi.getGraph({
        viewMode,
        labels: Array.from(enabledLabels),
        relationshipTypes: Array.from(enabledRelTypes),
        origins: Array.from(enabledOrigins),
        statuses: Array.from(enabledStatuses),
        minConfidence,
        authorId,
        documentTypeId,
        focusNodeId,
        depth,
        limit,
        offset,
        query: search,
      }),
    retry: 1,
  });

  const facetsQuery = useQuery({
    queryKey: ['kg', 'facets'],
    queryFn: () => kgApi.getFacets(),
  });

  const viewsQuery = useQuery({
    queryKey: ['kg', 'views'],
    queryFn: () => kgApi.getViews(),
  });

  const statusQuery = useQuery({
    queryKey: ['kg', 'status'],
    queryFn: () => kgApi.getStatus(),
  });

  const graph = graphQuery.data;
  const nodes = graph?.nodes ?? [];
  const edges = graph?.edges ?? [];
  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) ?? null,
    [edges, selectedEdgeId],
  );

  const refreshAll = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['kg'] });
  }, [queryClient]);

  const applyViewMode = useCallback((mode: GraphViewMode, nextFocusId?: string | null) => {
    const def = GRAPH_VIEW_REGISTRY[mode];
    setViewMode(mode);
    setEnabledLabels(new Set(def.defaultLabels));
    setEnabledRelTypes(new Set(def.defaultRelationshipTypes));
    setLayoutName(def.defaultLayout);
    setOffset(0);
    setHighlightedNodeIds(new Set());
    setHighlightedEdgeIds(new Set());
    setBannerMessage(null);
    if (nextFocusId !== undefined) {
      setFocusNodeId(nextFocusId);
      setDepth(2);
    }
  }, []);

  const handleResetFilters = useCallback(() => {
    const def = GRAPH_VIEW_REGISTRY.global;
    setViewMode('global');
    setEnabledLabels(new Set(def.defaultLabels));
    setEnabledRelTypes(new Set(def.defaultRelationshipTypes));
    setEnabledOrigins(new Set(KG_ORIGINS));
    setEnabledStatuses(new Set(KG_EDGE_STATUSES));
    setAuthorId(null);
    setDocumentTypeId(null);
    setMinConfidence(0);
    setSearch('');
    setFocusNodeId(null);
    setDepth(2);
    setLimit(100);
    setOffset(0);
    setHighlightedNodeIds(new Set());
    setHighlightedEdgeIds(new Set());
    setBannerMessage(null);
  }, []);

  const handleExpandNeighborhood = useCallback(
    async (nodeId: string) => {
      try {
        const nextDepth = focusNodeId === nodeId ? Math.min(4, depth + 1) : 1;
        setFocusNodeId(nodeId);
        setDepth(nextDepth);
        setOffset(0);
        const nb = await kgApi.getNeighborhood(nodeId, { depth: nextDepth, direction: 'both' });
        setHighlightedNodeIds(new Set(nb.nodes.map((n) => n.id)));
        setHighlightedEdgeIds(new Set(nb.edges.map((e) => e.id)));
        setBannerMessage(
          `Focused neighborhood (depth ${nextDepth}): ${nb.nodes.length} nodes, ${nb.edges.length} edges`,
        );
      } catch (err) {
        showNotice('error', err instanceof Error ? err.message : 'Neighborhood expansion failed.');
      }
    },
    [focusNodeId, depth, showNotice],
  );

  const handleCollapseNeighborhood = useCallback(() => {
    setFocusNodeId(null);
    setDepth(2);
    setHighlightedNodeIds(new Set());
    setHighlightedEdgeIds(new Set());
    setBannerMessage(null);
  }, []);

  const handleFindPath = useCallback(
    async (sourceId: string, targetId: string) => {
      try {
        const res = await kgApi.findPaths(sourceId, targetId, 5);
        if (!res.found) {
          setHighlightedNodeIds(new Set());
          setHighlightedEdgeIds(new Set());
          setBannerMessage('No path found within 5 hops under current filters.');
          return;
        }
        const first = res.paths[0];
        setHighlightedNodeIds(new Set(first.nodes.map((n) => n.id)));
        setHighlightedEdgeIds(new Set(first.edges.map((e) => e.id)));
        setBannerMessage(
          `Shortest path: ${first.length} hop${first.length === 1 ? '' : 's'} (${res.paths.length} found).`,
        );
      } catch (err) {
        showNotice('error', err instanceof Error ? err.message : 'Path query failed.');
      }
    },
    [showNotice],
  );

  const handleReconcile = useCallback(async () => {
    try {
      const report = await kgApi.reconcile();
      await refreshAll();
      showNotice(
        'info',
        report.driftDetected
          ? `Synchronized ${report.checkedDocuments} document(s); repaired ${report.issues.length} drift item(s).`
          : `Synchronized ${report.checkedDocuments} document(s); graph is up to date.`,
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Synchronization failed.');
    }
  }, [refreshAll, showNotice]);

  const handleSaveView = async (name: string, description: string) => {
    try {
      await kgApi.saveView({
        name,
        description,
        layoutName,
        filters: {
          viewMode,
          labels: Array.from(enabledLabels),
          relationshipTypes: Array.from(enabledRelTypes),
          origins: Array.from(enabledOrigins),
          statuses: Array.from(enabledStatuses),
          minConfidence,
          authorId,
          documentTypeId,
          query: search,
          depth,
          limit,
          offset: 0,
          focusNodeId,
        },
      });
      await refreshAll();
      showNotice('info', `Saved view "${name}".`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to save view.');
    }
  };

  const handleLoadSavedView = (view: SavedGraphViewRecord) => {
    const f = view.filters;
    setViewMode(f.viewMode);
    setLayoutName(view.layoutName);
    setEnabledLabels(new Set(f.labels));
    setEnabledRelTypes(new Set(f.relationshipTypes));
    setEnabledOrigins(new Set(f.origins));
    setEnabledStatuses(new Set(f.statuses));
    setMinConfidence(f.minConfidence);
    setAuthorId(f.authorId);
    setDocumentTypeId(f.documentTypeId);
    setSearch(f.query);
    setDepth(f.depth);
    setLimit(f.limit);
    setOffset(0);
    setFocusNodeId(f.focusNodeId);
    setBannerMessage(`Loaded saved view "${view.name}"`);
  };

  const handleDeleteSavedView = async (id: string) => {
    try {
      await kgApi.deleteView(id);
      await refreshAll();
      showNotice('info', 'Deleted saved graph view.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to delete saved view.');
    }
  };

  const handleCreateNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodeName.trim()) return;
    try {
      const trimmed = newNodeName.trim();
      const { node } = await kgApi.createNode({
        label: newNodeLabel,
        displayName: trimmed,
        properties:
          newNodeLabel === 'DocumentType' || newNodeLabel === 'Collection'
            ? { name: trimmed }
            : newNodeLabel === 'Source'
              ? { sourceKey: trimmed.toLowerCase().replace(/\s+/g, '-'), name: trimmed }
              : { name: trimmed, normalizedName: trimmed.toLowerCase() },
      });
      setNewNodeName('');
      setCreateNodeOpen(false);
      setSelectedNodeId(node.id);
      await refreshAll();
      showNotice('info', `Created ${node.label} "${node.displayName}".`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to create node.');
    }
  };

  const errorMessage = graphQuery.isError
    ? graphQuery.error instanceof Error
      ? graphQuery.error.message
      : 'An unexpected API error occurred while querying the knowledge graph.'
    : null;

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
      <GraphToolbar
        viewMode={viewMode}
        onChangeViewMode={(mode) => applyViewMode(mode)}
        search={search}
        onSearchChange={(val) => {
          setOffset(0);
          setSearch(val);
        }}
        layoutName={layoutName}
        onLayoutChange={setLayoutName}
        savedViews={viewsQuery.data?.savedViews ?? []}
        onSaveView={handleSaveView}
        onLoadSavedView={handleLoadSavedView}
        onDeleteSavedView={handleDeleteSavedView}
        onOpenCreateNode={() => setCreateNodeOpen(true)}
        onReconcile={handleReconcile}
      />

      {bannerMessage && (
        <div className="flex shrink-0 items-center justify-between border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs text-emerald-900">
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => {
              setHighlightedNodeIds(new Set());
              setHighlightedEdgeIds(new Set());
              setBannerMessage(null);
            }}
            className="font-medium underline"
          >
            Clear highlight
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <GraphFilterRail
          open={filterOpen}
          onToggleOpen={setFilterOpen}
          facets={facetsQuery.data}
          counts={graph?.counts}
          status={statusQuery.data}
          enabledLabels={enabledLabels}
          onToggleLabel={(lbl) => {
            setOffset(0);
            setEnabledLabels((prev) => {
              const next = new Set(prev);
              if (next.has(lbl)) next.delete(lbl);
              else next.add(lbl);
              return next;
            });
          }}
          onResetLabels={() => setEnabledLabels(new Set(KG_NODE_LABELS))}
          enabledRelTypes={enabledRelTypes}
          onToggleRelType={(rt) => {
            setOffset(0);
            setEnabledRelTypes((prev) => {
              const next = new Set(prev);
              if (next.has(rt)) next.delete(rt);
              else next.add(rt);
              return next;
            });
          }}
          onResetRelTypes={() => setEnabledRelTypes(new Set(KG_RELATIONSHIP_TYPES))}
          enabledOrigins={enabledOrigins}
          onToggleOrigin={(o) => {
            setEnabledOrigins((prev) => {
              const next = new Set(prev);
              if (next.has(o)) next.delete(o);
              else next.add(o);
              return next;
            });
          }}
          enabledStatuses={enabledStatuses}
          onToggleStatus={(st) => {
            setEnabledStatuses((prev) => {
              const next = new Set(prev);
              if (next.has(st)) next.delete(st);
              else next.add(st);
              return next;
            });
          }}
          authorId={authorId}
          onAuthorChange={(id) => {
            setOffset(0);
            setAuthorId(id);
          }}
          documentTypeId={documentTypeId}
          onDocTypeChange={(id) => {
            setOffset(0);
            setDocumentTypeId(id);
          }}
          minConfidence={minConfidence}
          onMinConfidenceChange={setMinConfidence}
          depth={depth}
          onDepthChange={setDepth}
          limit={limit}
          onLimitChange={setLimit}
          truncated={Boolean(graph?.truncated)}
          totalMatchingNodes={graph?.totalMatchingNodes ?? nodes.length}
          offset={offset}
          onOffsetChange={setOffset}
          onResetAll={handleResetFilters}
        />

        <GraphCanvasView
          nodes={nodes}
          edges={edges}
          selectedNodeId={selectedNodeId}
          selectedEdgeId={selectedEdgeId}
          focusNodeId={focusNodeId}
          highlightedNodeIds={highlightedNodeIds}
          highlightedEdgeIds={highlightedEdgeIds}
          layoutName={layoutName}
          loading={graphQuery.isLoading}
          errorMessage={errorMessage}
          totalNodesInStore={graph?.counts.totalNodes ?? 0}
          onRetry={() => void graphQuery.refetch()}
          onSelectNode={(id) => {
            setConfirmDeleteForce(false);
            setSelectedNodeId(id);
          }}
          onSelectEdge={setSelectedEdgeId}
          onDoubleClickNode={(id) => void handleExpandNeighborhood(id)}
          onReconcile={() => void handleReconcile()}
          onOpenCreateNode={() => setCreateNodeOpen(true)}
          onResetFilters={handleResetFilters}
        />

        <NodeContextPanel
          allNodes={nodes}
          selectedNodeId={selectedNodeId}
          selectedEdge={selectedEdge}
          focusNodeId={focusNodeId}
          confirmDeleteForce={confirmDeleteForce}
          onClose={() => {
            setSelectedNodeId(null);
            setSelectedEdgeId(null);
            setConfirmDeleteForce(false);
          }}
          onSelectNode={(id) => {
            setSelectedEdgeId(null);
            setConfirmDeleteForce(false);
            setSelectedNodeId(id);
          }}
          onNavigateView={(mode, nextFocusId) => applyViewMode(mode, nextFocusId)}
          onExpandNeighborhood={(id) => void handleExpandNeighborhood(id)}
          onCollapseNeighborhood={handleCollapseNeighborhood}
          onFindPath={(src, dst) => void handleFindPath(src, dst)}
          onCreateRelationship={async (input) => {
            try {
              const { relationship } = await kgApi.createRelationship({
                ...input,
                evidenceIds: [],
                notes: '',
              });
              setSelectedNodeId(null);
              setSelectedEdgeId(relationship.id);
              await refreshAll();
              showNotice('info', `Added ${relationship.type} relationship.`);
            } catch (err) {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Failed to create relationship.',
              );
            }
          }}
          onUpdateEdgeStatus={async (edgeId, status) => {
            try {
              await kgApi.updateRelationship(edgeId, { status });
              await refreshAll();
              showNotice('info', `Relationship marked ${status}.`);
            } catch (err) {
              showNotice('error', err instanceof Error ? err.message : 'Failed to update status.');
            }
          }}
          onDeleteEdge={async (edgeId) => {
            try {
              await kgApi.deleteRelationship(edgeId);
              setSelectedEdgeId(null);
              await refreshAll();
              showNotice('info', 'Relationship deleted.');
            } catch (err) {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Failed to delete relationship.',
              );
            }
          }}
          onDeleteNode={async (nodeId, force) => {
            try {
              const res = await kgApi.deleteNode(nodeId, force);
              setSelectedNodeId(null);
              setConfirmDeleteForce(false);
              await refreshAll();
              showNotice('info', `Deleted node and ${res.deletedEdgeCount} edge(s).`);
            } catch (err) {
              setConfirmDeleteForce(true);
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Delete blocked by validated manual edges.',
              );
            }
          }}
        />
      </div>

      {createNodeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
          <form
            onSubmit={handleCreateNode}
            className="w-full max-w-sm rounded-lg border border-hairline bg-surface p-5 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Create Knowledge Node</h3>
              <button
                type="button"
                onClick={() => setCreateNodeOpen(false)}
                aria-label="Close modal"
              >
                <X className="h-4 w-4 text-ink-muted" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block text-xs">
                <span className="font-medium text-ink-secondary">Label</span>
                <select
                  value={newNodeLabel}
                  onChange={(e) => setNewNodeLabel(e.target.value as KgNodeLabel)}
                  className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs"
                >
                  {KG_NODE_LABELS.map((lbl) => (
                    <option key={lbl} value={lbl}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs">
                <span className="font-medium text-ink-secondary">Display name</span>
                <input
                  type="text"
                  required
                  value={newNodeName}
                  onChange={(e) => setNewNodeName(e.target.value)}
                  placeholder="e.g. Zero Trust Architecture"
                  className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCreateNodeOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Create Node
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
