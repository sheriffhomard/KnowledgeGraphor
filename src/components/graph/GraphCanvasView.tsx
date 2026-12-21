import { memo, useEffect, useRef, useState } from 'react';
import cytoscape, { type Core } from 'cytoscape';
import { AlertCircle, Download, Maximize2, Minus, Plus, RefreshCw } from 'lucide-react';
import type { KgNodeRecord, KgRelationshipRecord } from '../../../shared/graphSchema';
import {
  buildGraphElements,
  buildGraphStylesheet,
  buildLayoutOptions,
  type KgLayoutName,
} from './graphStyles';

interface TooltipState {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  meta: string;
}

interface GraphCanvasViewProps {
  nodes: KgNodeRecord[];
  edges: KgRelationshipRecord[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  focusNodeId: string | null;
  highlightedNodeIds: Set<string>;
  highlightedEdgeIds: Set<string>;
  layoutName: KgLayoutName;
  loading: boolean;
  errorMessage: string | null;
  totalNodesInStore: number;
  onRetry: () => void;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onDoubleClickNode: (id: string) => void;
  onReconcile: () => void;
  onOpenCreateNode: () => void;
  onResetFilters: () => void;
}

export const GraphCanvasView = memo(function GraphCanvasView({
  nodes,
  edges,
  selectedNodeId,
  selectedEdgeId,
  focusNodeId,
  highlightedNodeIds,
  highlightedEdgeIds,
  layoutName,
  loading,
  errorMessage,
  totalNodesInStore,
  onRetry,
  onSelectNode,
  onSelectEdge,
  onDoubleClickNode,
  onReconcile,
  onOpenCreateNode,
  onResetFilters,
}: GraphCanvasViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const prevTopologyRef = useRef('');
  const prevLayoutRef = useRef<KgLayoutName>(layoutName);
  const selectNodeRef = useRef(onSelectNode);
  const selectEdgeRef = useRef(onSelectEdge);
  const dblClickNodeRef = useRef(onDoubleClickNode);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  selectNodeRef.current = onSelectNode;
  selectEdgeRef.current = onSelectEdge;
  dblClickNodeRef.current = onDoubleClickNode;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const cy = cytoscape({
      container: el,
      minZoom: 0.18,
      maxZoom: 3,
      wheelSensitivity: 0.2,
      style: buildGraphStylesheet(),
    });

    cy.on('tap', 'node', (ev) => {
      selectEdgeRef.current(null);
      selectNodeRef.current(ev.target.id());
    });
    cy.on('dbltap', 'node', (ev) => {
      dblClickNodeRef.current(ev.target.id());
    });
    cy.on('tap', 'edge', (ev) => {
      selectNodeRef.current(null);
      selectEdgeRef.current(ev.target.id());
    });
    cy.on('tap', (ev) => {
      if (ev.target === cy) {
        selectNodeRef.current(null);
        selectEdgeRef.current(null);
      }
    });

    cy.on('mouseover', 'node', (ev) => {
      const target = ev.target;
      const pos = target.renderedPosition();
      const degree = target.degree(false);
      setTooltip({
        x: pos.x,
        y: pos.y - 26,
        title: String(target.data('rawName') ?? ''),
        subtitle: String(target.data('labelType') ?? ''),
        meta: `${degree} connection${degree === 1 ? '' : 's'} · double-click to expand`,
      });
    });
    cy.on('mouseover', 'edge', (ev) => {
      const target = ev.target;
      const pos = ev.renderedPosition ?? { x: 160, y: 80 };
      const conf = Number(target.data('confidence') ?? 1);
      setTooltip({
        x: pos.x,
        y: pos.y - 16,
        title: String(target.data('relType') ?? ''),
        subtitle: `${String(target.data('origin') ?? '')} · ${String(target.data('status') ?? '')}`,
        meta: `Confidence ${(conf * 100).toFixed(0)}%`,
      });
    });
    cy.on('mouseout', 'node, edge', () => setTooltip(null));
    cy.on('pan zoom drag', () => setTooltip(null));

    cyRef.current = cy;
    const ro = new ResizeObserver(() => cy.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      cy.destroy();
      cyRef.current = null;
    };
  }, []);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    const topoKey = `${nodes
      .map((n) => n.id)
      .sort()
      .join(',')}|${edges
      .map((e) => e.id)
      .sort()
      .join(',')}`;

    const layoutChanged = layoutName !== prevLayoutRef.current;
    const topologyChanged = topoKey !== prevTopologyRef.current;

    if (topologyChanged || layoutChanged) {
      cy.batch(() => {
        const prevPositions = new Map<string, cytoscape.Position>();
        if (!layoutChanged) {
          cy.nodes().forEach((n) => {
            prevPositions.set(n.id(), { ...n.position() });
          });
        }
        cy.elements().remove();
        cy.add(buildGraphElements(nodes, edges));
        if (prevPositions.size > 0 && !layoutChanged) {
          cy.nodes().forEach((n) => {
            const p = prevPositions.get(n.id());
            if (p) n.position(p);
          });
        }
      });

      if (
        nodes.length > 0 &&
        (layoutChanged ||
          cy
            .nodes()
            .toArray()
            .some((n) => n.position().x === 0 && n.position().y === 0) ||
          topologyChanged)
      ) {
        cy.layout(buildLayoutOptions(layoutName, nodes.length)).run();
      }
      prevTopologyRef.current = topoKey;
      prevLayoutRef.current = layoutName;
    }
  }, [nodes, edges, layoutName]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass('selected-node selected-edge path-highlight focused-node dimmed');

      if (focusNodeId) {
        const fn = cy.getElementById(focusNodeId);
        if (fn.nonempty()) fn.addClass('focused-node');
      }

      const hasPathHighlight = highlightedNodeIds.size > 0 || highlightedEdgeIds.size > 0;
      if (hasPathHighlight) {
        cy.elements().addClass('dimmed');
        highlightedNodeIds.forEach((id) => {
          cy.getElementById(id).removeClass('dimmed').addClass('path-highlight');
        });
        highlightedEdgeIds.forEach((id) => {
          cy.getElementById(id).removeClass('dimmed').addClass('path-highlight');
        });
        return;
      }

      if (selectedNodeId) {
        const node = cy.getElementById(selectedNodeId);
        if (node.nonempty()) {
          cy.elements().addClass('dimmed');
          node.closedNeighborhood().removeClass('dimmed');
          node.addClass('selected-node');
        }
      } else if (selectedEdgeId) {
        const edge = cy.getElementById(selectedEdgeId);
        if (edge.nonempty()) {
          cy.elements().addClass('dimmed');
          edge.removeClass('dimmed').addClass('selected-edge');
          edge.connectedNodes().removeClass('dimmed');
        }
      }
    });
  }, [
    selectedNodeId,
    selectedEdgeId,
    focusNodeId,
    highlightedNodeIds,
    highlightedEdgeIds,
    nodes,
    edges,
  ]);

  return (
    <div className="relative flex-1 min-w-0 h-full bg-canvas overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(#cbd5e1 0.75px, transparent 0.75px)',
          backgroundSize: '24px 24px',
          opacity: 0.45,
        }}
      />
      <div
        ref={containerRef}
        className="relative z-10 h-full w-full"
        aria-label="Interactive knowledge graph canvas"
      />

      {/* Safe plain-text tooltip */}
      {tooltip && (
        <div
          className="pointer-events-none absolute z-30 max-w-xs -translate-x-1/2 -translate-y-full rounded-md border border-hairline bg-surface px-2.5 py-1.5 shadow-sm"
          style={{
            left: Math.max(100, tooltip.x),
            top: Math.max(54, tooltip.y),
          }}
        >
          <p className="truncate text-[11px] font-semibold text-ink">{tooltip.title}</p>
          <p className="font-mono text-[10px] text-ink-secondary">{tooltip.subtitle}</p>
          <p className="text-[10px] text-ink-muted">{tooltip.meta}</p>
        </div>
      )}

      {/* Explicit API Error State */}
      {!loading && errorMessage && (
        <div
          role="alert"
          className="absolute inset-0 z-20 flex items-center justify-center bg-canvas/85 p-6"
        >
          <div className="max-w-md rounded-lg border border-red-200 bg-surface p-6 text-center shadow-sm">
            <AlertCircle className="mx-auto h-7 w-7 text-red-600" />
            <h2 className="mt-3 text-sm font-semibold text-ink">Unable to load graph data</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{errorMessage}</p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Request
              </button>
              <button
                type="button"
                onClick={onResetFilters}
                className="rounded-md border border-hairline-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle"
              >
                Reset Filters
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !errorMessage && nodes.length === 0 && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
          <div className="max-w-md rounded-lg border border-hairline bg-surface p-7 text-center shadow-sm">
            <h2 className="text-base font-semibold text-ink">
              {totalNodesInStore > 0
                ? 'No nodes match the active view or filters'
                : 'Your knowledge graph is empty'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              {totalNodesInStore > 0
                ? 'Broaden your specialized view, clear author/type filters, lower the confidence threshold, or reset filters.'
                : 'Import documents in Documents or run Sync / Reconcile to populate the graph from operational data, or add a knowledge node directly.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {totalNodesInStore > 0 ? (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="rounded-md bg-accent px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  Reset Filters
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onReconcile}
                    className="rounded-md bg-accent px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    Sync / Reconcile Documents
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCreateNode}
                    className="rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-subtle"
                  >
                    Add Knowledge Node
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-canvas/70">
          <p className="text-xs font-medium text-ink-secondary">Loading knowledge graph…</p>
        </div>
      )}

      {/* Viewport Controls */}
      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-md border border-hairline bg-surface p-1 shadow-sm">
        <button
          type="button"
          onClick={() => {
            const cy = cyRef.current;
            if (cy)
              cy.zoom({
                level: Math.min(cy.maxZoom(), cy.zoom() * 1.25),
                renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
              });
          }}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            const cy = cyRef.current;
            if (cy)
              cy.zoom({
                level: Math.max(cy.minZoom(), cy.zoom() / 1.25),
                renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
              });
          }}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus className="h-4 w-4" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-hairline" />
        <button
          type="button"
          onClick={() => cyRef.current?.fit(undefined, 48)}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
          aria-label="Fit graph to screen"
          title="Fit graph to screen"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={nodes.length === 0}
          onClick={() => {
            const cy = cyRef.current;
            if (!cy) return;
            const link = document.createElement('a');
            link.href = cy.png({ bg: '#f8fafc', full: true, scale: 2 });
            link.download = `knowledgegraphor-${new Date().toISOString().slice(0, 10)}.png`;
            link.click();
          }}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink disabled:opacity-40"
          aria-label="Export graph as PNG"
          title="Export graph as PNG"
        >
          <Download className="h-4 w-4" />
        </button>
      </div>

      {nodes.length > 0 && (
        <div className="absolute bottom-4 right-4 z-20 rounded-md border border-hairline bg-surface/95 px-3 py-1.5 font-mono text-[11px] tabular-nums text-ink-secondary">
          {nodes.length} nodes · {edges.length} edges
        </div>
      )}
    </div>
  );
});
