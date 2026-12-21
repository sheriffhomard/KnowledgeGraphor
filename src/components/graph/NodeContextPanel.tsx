import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Compass, Expand, Minimize2, Route, Trash2, X } from 'lucide-react';
import {
  KG_EDGE_STATUSES,
  KG_ORIGINS,
  KG_RELATIONSHIP_CATALOGUE,
  getAllowedKgRelationships,
  type KgEdgeStatus,
  type KgNodeRecord,
  type KgOrigin,
  type KgRelationshipRecord,
  type KgRelationshipType,
} from '../../../shared/graphSchema';
import {
  GRAPH_VIEW_REGISTRY,
  type ConnectedNodeSummary,
  type GraphViewMode,
} from '../../../shared/graphViews';
import { kgApi } from '../../lib/kgApi';
import { formatBytes } from '../../lib/format';
import { Button } from '../ui/Button';

interface NodeContextPanelProps {
  allNodes: KgNodeRecord[];
  selectedNodeId: string | null;
  selectedEdge: KgRelationshipRecord | null;
  focusNodeId: string | null;
  confirmDeleteForce: boolean;
  onClose: () => void;
  onSelectNode: (id: string) => void;
  onNavigateView: (mode: GraphViewMode, focusId?: string | null) => void;
  onExpandNeighborhood: (nodeId: string) => void;
  onCollapseNeighborhood: () => void;
  onFindPath: (sourceId: string, targetId: string) => void;
  onCreateRelationship: (input: {
    type: KgRelationshipType;
    sourceId: string;
    targetId: string;
    origin: KgOrigin;
    status: KgEdgeStatus;
    confidence: number;
  }) => Promise<void>;
  onUpdateEdgeStatus: (edgeId: string, status: KgEdgeStatus) => Promise<void>;
  onDeleteEdge: (edgeId: string) => Promise<void>;
  onDeleteNode: (nodeId: string, force: boolean) => Promise<void>;
}

function ConnectionList({
  title,
  items,
  onSelectNode,
}: {
  title: string;
  items: ConnectedNodeSummary[];
  onSelectNode: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <h4 className="text-[11px] font-semibold text-ink-secondary">{title}</h4>
        <span className="font-mono text-[10px] tabular-nums text-ink-muted">{items.length}</span>
      </div>
      <div className="divide-y divide-hairline rounded border border-hairline bg-canvas/60">
        {items.map((item) => (
          <button
            key={`${item.edge.id}-${item.node.id}`}
            type="button"
            onClick={() => onSelectNode(item.node.id)}
            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-surface transition-colors"
          >
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium text-ink">{item.node.displayName}</p>
              <p className="font-mono text-[9px] text-ink-muted">
                {item.edge.type} · {item.edge.status} · {(item.edge.confidence * 100).toFixed(0)}%
              </p>
            </div>
            <ArrowRight className="h-3 w-3 shrink-0 text-ink-muted" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function NodeContextPanel({
  allNodes,
  selectedNodeId,
  selectedEdge,
  focusNodeId,
  confirmDeleteForce,
  onClose,
  onSelectNode,
  onNavigateView,
  onExpandNeighborhood,
  onCollapseNeighborhood,
  onFindPath,
  onCreateRelationship,
  onUpdateEdgeStatus,
  onDeleteEdge,
  onDeleteNode,
}: NodeContextPanelProps) {
  const [pathTargetId, setPathTargetId] = useState('');
  const [relTargetId, setRelTargetId] = useState('');
  const [relType, setRelType] = useState<KgRelationshipType>('RELATED_TO');
  const [relOrigin, setRelOrigin] = useState<KgOrigin>('MANUAL');
  const [relStatus, setRelStatus] = useState<KgEdgeStatus>('VALIDATED');
  const [relConfidence, setRelConfidence] = useState(1);

  const detailsQuery = useQuery({
    queryKey: ['kg', 'node-details', selectedNodeId],
    queryFn: () => kgApi.getNodeDetails(selectedNodeId!),
    enabled: Boolean(selectedNodeId),
  });

  const details = detailsQuery.data;
  const activeNode = details?.node ?? allNodes.find((n) => n.id === selectedNodeId) ?? null;

  const allowedRels = useMemo(() => {
    if (!activeNode) return [];
    const target = allNodes.find((n) => n.id === relTargetId);
    return getAllowedKgRelationships(activeNode.label, target?.label);
  }, [activeNode, allNodes, relTargetId]);

  if (!selectedNodeId && !selectedEdge) {
    return (
      <aside className="flex w-80 shrink-0 flex-col border-l border-hairline bg-surface p-5 space-y-3">
        <h2 className="text-sm font-semibold text-ink">Context Inspector</h2>
        <p className="text-xs leading-relaxed text-ink-secondary">
          Select any node or relationship to inspect real properties, connected records, provenance,
          and document previews.
        </p>
        <p className="text-[11px] leading-relaxed text-ink-muted">
          Tip: double-click a node on the canvas to progressively expand its neighborhood by one
          hop.
        </p>
      </aside>
    );
  }

  if (selectedEdge) {
    return (
      <aside className="flex w-80 shrink-0 flex-col border-l border-hairline bg-surface overflow-y-auto p-4 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              Relationship
            </span>
            <h2 className="font-mono text-sm font-semibold text-ink">{selectedEdge.type}</h2>
            <p className="mt-0.5 break-all font-mono text-[10px] text-ink-muted">
              {selectedEdge.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-ink-muted hover:bg-surface-subtle"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <dl className="divide-y divide-hairline rounded border border-hairline text-xs">
          <div className="flex justify-between px-3 py-2">
            <dt className="text-ink-muted">Origin</dt>
            <dd className="font-mono text-ink">{selectedEdge.origin}</dd>
          </div>
          <div className="flex justify-between px-3 py-2">
            <dt className="text-ink-muted">Confidence</dt>
            <dd className="font-mono tabular-nums text-ink">
              {(selectedEdge.confidence * 100).toFixed(0)}%
            </dd>
          </div>
          <div className="flex justify-between px-3 py-2">
            <dt className="text-ink-muted">Status</dt>
            <dd className="font-mono text-ink">{selectedEdge.status}</dd>
          </div>
          <div className="flex justify-between px-3 py-2">
            <dt className="text-ink-muted">Evidence IDs</dt>
            <dd className="font-mono tabular-nums text-ink">{selectedEdge.evidenceIds.length}</dd>
          </div>
          {selectedEdge.notes && (
            <div className="px-3 py-2">
              <dt className="text-ink-muted">Notes</dt>
              <dd className="mt-1 text-ink">{selectedEdge.notes}</dd>
            </div>
          )}
        </dl>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-ink-secondary">Validation status</span>
          <div className="grid grid-cols-3 gap-1.5">
            {KG_EDGE_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => void onUpdateEdgeStatus(selectedEdge.id, st)}
                className={`rounded border px-2 py-1 font-mono text-[10px] ${
                  selectedEdge.status === st
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-hairline-strong bg-surface text-ink-secondary hover:bg-surface-subtle'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <Button
          variant="danger"
          size="sm"
          className="w-full"
          onClick={() => void onDeleteEdge(selectedEdge.id)}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete Relationship
        </Button>
      </aside>
    );
  }

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-hairline bg-surface overflow-y-auto">
      <div className="border-b border-hairline p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              {activeNode?.label ?? 'Node'}
            </span>
            <h2 className="break-words text-sm font-semibold text-ink">
              {activeNode?.displayName ?? 'Loading…'}
            </h2>
            {activeNode && (
              <p className="mt-0.5 break-all font-mono text-[10px] text-ink-muted">
                {activeNode.id}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-ink-muted hover:bg-surface-subtle"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {details && activeNode && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigateView(details.recommendedView, activeNode.id)}
            >
              <Compass className="h-3 w-3" />
              {GRAPH_VIEW_REGISTRY[details.recommendedView].shortLabel} View
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onExpandNeighborhood(activeNode.id)}
              title="Expand neighborhood +1 hop"
            >
              <Expand className="h-3 w-3" />
              Expand
            </Button>
            {focusNodeId && (
              <Button variant="secondary" size="sm" onClick={onCollapseNeighborhood}>
                <Minimize2 className="h-3 w-3" />
                Collapse
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 p-4 space-y-4">
        {detailsQuery.isLoading && <p className="text-xs text-ink-muted">Loading node context…</p>}

        {detailsQuery.isError && (
          <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {detailsQuery.error instanceof Error
              ? detailsQuery.error.message
              : 'Unable to load node details.'}
          </p>
        )}

        {/* Role-specific Document Details */}
        {details?.node.label === 'Document' && (
          <div className="space-y-3">
            {details.documentRecord && (
              <div className="space-y-2">
                <dl className="divide-y divide-hairline rounded border border-hairline text-[11px]">
                  <div className="flex justify-between px-2.5 py-1.5">
                    <dt className="text-ink-muted">Format</dt>
                    <dd className="font-mono uppercase text-ink">
                      {details.documentRecord.format}
                    </dd>
                  </div>
                  <div className="flex justify-between px-2.5 py-1.5">
                    <dt className="text-ink-muted">Size</dt>
                    <dd className="font-mono tabular-nums text-ink">
                      {formatBytes(details.documentRecord.sizeBytes)}
                    </dd>
                  </div>
                  <div className="flex justify-between px-2.5 py-1.5">
                    <dt className="text-ink-muted">Status</dt>
                    <dd className="font-mono text-ink">
                      {details.documentRecord.processingStatus}
                    </dd>
                  </div>
                  <div className="flex justify-between px-2.5 py-1.5">
                    <dt className="text-ink-muted">Version</dt>
                    <dd className="font-mono tabular-nums text-ink">
                      v{details.documentRecord.currentVersionNumber}
                    </dd>
                  </div>
                  <div className="flex justify-between px-2.5 py-1.5">
                    <dt className="text-ink-muted">Language</dt>
                    <dd className="font-mono uppercase text-ink">
                      {details.documentRecord.detectedLanguage}
                    </dd>
                  </div>
                </dl>

                {details.documentRecord.extractedTextPreview && (
                  <div className="space-y-1">
                    <h4 className="text-[11px] font-semibold text-ink-secondary">
                      Document preview
                    </h4>
                    <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded border border-hairline bg-canvas p-2.5 font-sans text-[11px] leading-relaxed text-ink-secondary">
                      {details.documentRecord.extractedTextPreview}
                    </pre>
                  </div>
                )}
              </div>
            )}

            <ConnectionList
              title="Authors"
              items={details.grouped.authors}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Document Type"
              items={details.grouped.documentTypes}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Collections"
              items={details.grouped.collections}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Concepts"
              items={details.grouped.concepts}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Related Documents"
              items={details.grouped.relatedDocuments}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Sources"
              items={details.grouped.sources}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Evidence"
              items={details.grouped.evidence}
              onSelectNode={onSelectNode}
            />
          </div>
        )}

        {/* Role-specific Concept Details */}
        {details?.node.label === 'Concept' && (
          <div className="space-y-3">
            {typeof details.node.properties.description === 'string' &&
              details.node.properties.description && (
                <p className="text-xs leading-relaxed text-ink-secondary">
                  {details.node.properties.description}
                </p>
              )}
            <ConnectionList
              title="Related Concepts"
              items={details.grouped.concepts}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Documents Mentioning It"
              items={details.grouped.relatedDocuments}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Evidence"
              items={details.grouped.evidence}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Related Entities"
              items={details.grouped.entities}
              onSelectNode={onSelectNode}
            />
          </div>
        )}

        {/* Role-specific Author / Person Details */}
        {details?.node.label === 'Person' && (
          <div className="space-y-3">
            <ConnectionList
              title="Organizations"
              items={details.grouped.organizations}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Authored Documents"
              items={details.grouped.authoredDocuments}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Expertise"
              items={details.grouped.expertise}
              onSelectNode={onSelectNode}
            />
            <ConnectionList
              title="Related Concepts"
              items={details.grouped.concepts}
              onSelectNode={onSelectNode}
            />
          </div>
        )}

        {/* Generic connections for other node labels */}
        {details &&
          details.node.label !== 'Document' &&
          details.node.label !== 'Concept' &&
          details.node.label !== 'Person' && (
            <div className="space-y-3">
              {Object.keys(details.node.properties).length > 0 && (
                <dl className="divide-y divide-hairline rounded border border-hairline text-[11px]">
                  {Object.entries(details.node.properties).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-3 gap-2 px-2.5 py-1.5">
                      <dt className="truncate font-mono text-ink-muted">{k}</dt>
                      <dd className="col-span-2 break-words text-ink">
                        {Array.isArray(v) ? v.join(', ') : String(v ?? '—')}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              <ConnectionList
                title="Connected Objects"
                items={details.connections}
                onSelectNode={onSelectNode}
              />
            </div>
          )}

        {details && details.totalConnections === 0 && (
          <p className="text-[11px] text-ink-muted">No connected objects yet.</p>
        )}

        {/* Path Finder */}
        {activeNode && (
          <div className="border-t border-hairline pt-3 space-y-1.5">
            <h3 className="text-[11px] font-semibold text-ink-secondary">Find Shortest Path</h3>
            <select
              value={pathTargetId}
              onChange={(e) => setPathTargetId(e.target.value)}
              className="w-full rounded border border-hairline-strong bg-surface px-2 py-1 text-xs"
            >
              <option value="">Target node…</option>
              {allNodes
                .filter((n) => n.id !== activeNode.id)
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}: {n.displayName}
                  </option>
                ))}
            </select>
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              disabled={!pathTargetId}
              onClick={() => onFindPath(activeNode.id, pathTargetId)}
            >
              <Route className="h-3.5 w-3.5" />
              Show Path
            </Button>
          </div>
        )}

        {/* Add Relationship */}
        {activeNode && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!relTargetId) return;
              await onCreateRelationship({
                type: relType,
                sourceId: activeNode.id,
                targetId: relTargetId,
                origin: relOrigin,
                status: relStatus,
                confidence: relConfidence,
              });
              setRelTargetId('');
            }}
            className="border-t border-hairline pt-3 space-y-2"
          >
            <h3 className="text-[11px] font-semibold text-ink-secondary">Create Relationship</h3>
            <select
              value={relTargetId}
              onChange={(e) => {
                const tid = e.target.value;
                setRelTargetId(tid);
                const tgt = allNodes.find((n) => n.id === tid);
                const allowed = getAllowedKgRelationships(activeNode.label, tgt?.label);
                if (allowed.length > 0 && !allowed.some((a) => a.type === relType)) {
                  setRelType(allowed[0].type);
                }
              }}
              className="w-full rounded border border-hairline-strong bg-surface px-2 py-1 text-xs"
              required
            >
              <option value="">Link to node…</option>
              {allNodes
                .filter((n) => n.id !== activeNode.id)
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}: {n.displayName}
                  </option>
                ))}
            </select>
            <select
              value={relType}
              onChange={(e) => setRelType(e.target.value as KgRelationshipType)}
              className="w-full rounded border border-hairline-strong bg-surface px-2 py-1 font-mono text-xs"
            >
              {(allowedRels.length > 0
                ? allowedRels
                : Object.values(KG_RELATIONSHIP_CATALOGUE)
              ).map((def) => (
                <option key={def.type} value={def.type}>
                  {def.type}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={relOrigin}
                onChange={(e) => setRelOrigin(e.target.value as KgOrigin)}
                className="rounded border border-hairline-strong bg-surface px-2 py-1 font-mono text-[11px]"
              >
                {KG_ORIGINS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              <select
                value={relStatus}
                onChange={(e) => setRelStatus(e.target.value as KgEdgeStatus)}
                className="rounded border border-hairline-strong bg-surface px-2 py-1 font-mono text-[11px]"
              >
                {KG_EDGE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <label className="block text-[11px] text-ink-secondary">
              Confidence:{' '}
              <span className="font-mono tabular-nums">{(relConfidence * 100).toFixed(0)}%</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={relConfidence}
                onChange={(e) => setRelConfidence(Number(e.target.value))}
                className="w-full accent-accent"
              />
            </label>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="w-full"
              disabled={!relTargetId}
            >
              Add Link
            </Button>
          </form>
        )}

        {activeNode && (
          <div className="border-t border-hairline pt-3">
            <Button
              variant="danger"
              size="sm"
              className="w-full"
              onClick={() => void onDeleteNode(activeNode.id, confirmDeleteForce)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmDeleteForce ? 'Force Detach & Delete' : 'Delete Node'}
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}
