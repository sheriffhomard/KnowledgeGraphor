import { useEffect, useRef } from 'react';
import cytoscape, { type Core, type ElementDefinition, type LayoutOptions } from 'cytoscape';
import { Download, Maximize2, Minus, Plus } from 'lucide-react';
import {
  ENTITY_TYPE_REGISTRY,
  RELATIONSHIP_TYPE_REGISTRY,
  type EntityRecord,
  type RelationshipRecord,
} from '../../shared/schema';

export type GraphLayoutName = 'cose' | 'concentric' | 'breadthfirst' | 'grid' | 'circle';

interface GraphCanvasProps {
  nodes: EntityRecord[];
  edges: RelationshipRecord[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  layoutName: GraphLayoutName;
  fitSignal: number;
  loading: boolean;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onOpenAddDocument: () => void;
  onOpenAddEntity: () => void;
  onLoadDemoFixtures: () => void;
  hasAnyEntitiesInStore: boolean;
}

function buildLayoutOptions(layoutName: GraphLayoutName, nodeCount: number): LayoutOptions {
  switch (layoutName) {
    case 'cose':
      return {
        name: 'cose',
        animate: nodeCount <= 40,
        animationDuration: 300,
        fit: true,
        padding: 48,
        nodeRepulsion: () => 8500,
        idealEdgeLength: () => 135,
        edgeElasticity: () => 120,
        gravity: 0.35,
        randomize: false,
      } as LayoutOptions;
    case 'concentric':
      return {
        name: 'concentric',
        fit: true,
        padding: 48,
        minNodeSpacing: 52,
        animate: false,
      };
    case 'breadthfirst':
      return {
        name: 'breadthfirst',
        fit: true,
        padding: 48,
        directed: true,
        spacingFactor: 1.35,
        animate: false,
      };
    case 'grid':
      return {
        name: 'grid',
        fit: true,
        padding: 48,
        animate: false,
      };
    case 'circle':
      return {
        name: 'circle',
        fit: true,
        padding: 48,
        animate: false,
      };
  }
}

export function GraphCanvas({
  nodes,
  edges,
  selectedNodeId,
  selectedEdgeId,
  layoutName,
  fitSignal,
  loading,
  onSelectNode,
  onSelectEdge,
  onOpenAddDocument,
  onOpenAddEntity,
  onLoadDemoFixtures,
  hasAnyEntitiesInStore,
}: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const prevTopologyKeyRef = useRef<string>('');
  const prevLayoutRef = useRef<GraphLayoutName>(layoutName);
  const onSelectNodeRef = useRef(onSelectNode);
  const onSelectEdgeRef = useRef(onSelectEdge);

  onSelectNodeRef.current = onSelectNode;
  onSelectEdgeRef.current = onSelectEdge;

  // Initialize Cytoscape instance once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const cy = cytoscape({
      container,
      minZoom: 0.25,
      maxZoom: 2.8,
      wheelSensitivity: 0.2,
      boxSelectionEnabled: false,
      style: [
        {
          selector: 'node',
          style: {
            shape: (ele) => ele.data('shape'),
            width: 'data(nodeWidth)',
            height: 'data(nodeHeight)',
            'background-color': 'data(bgColor)',
            'border-width': 1.75,
            'border-color': 'data(borderColor)',
            'border-style': (ele) => ele.data('borderStyle'),
            label: 'data(displayLabel)',
            color: '#0f172a',
            'font-family': '"DM Sans", system-ui, sans-serif',
            'font-size': 11,
            'font-weight': 500,
            'text-valign': 'bottom',
            'text-halign': 'center',
            'text-margin-y': 7,
            'text-wrap': 'wrap',
            'text-max-width': '130px',
            'text-background-color': '#f8fafc',
            'text-background-opacity': 0.9,
            'text-background-padding': '2px',
            'transition-property': 'opacity, border-width, border-color',
            'transition-duration': 150,
          },
        },
        {
          selector: 'node[shortCode]',
          style: {
            'overlay-opacity': 0,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 1.5,
            'line-color': 'data(lineColor)',
            'line-style': (ele) => ele.data('lineStyle'),
            'target-arrow-color': 'data(lineColor)',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 0.85,
            'curve-style': 'bezier',
            label: 'data(label)',
            color: '#475569',
            'font-family': '"IBM Plex Mono", monospace',
            'font-size': 9,
            'text-background-color': '#f8fafc',
            'text-background-opacity': 0.92,
            'text-background-padding': '2px',
            'text-rotation': 'autorotate',
            'transition-property': 'opacity, width, line-color',
            'transition-duration': 150,
          },
        },
        {
          selector: 'node.selected-node',
          style: {
            'border-width': 3,
            'border-color': '#1d4ed8',
            'z-index': 20,
          },
        },
        {
          selector: 'edge.selected-edge',
          style: {
            width: 2.75,
            'line-color': '#1d4ed8',
            'target-arrow-color': '#1d4ed8',
            color: '#0f172a',
            'z-index': 20,
          },
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.2,
          },
        },
        {
          selector: 'node.highlighted',
          style: {
            opacity: 1,
          },
        },
        {
          selector: 'edge.highlighted',
          style: {
            opacity: 1,
            width: 2.2,
          },
        },
      ],
    });

    cy.on('tap', 'node', (event) => {
      onSelectEdgeRef.current(null);
      onSelectNodeRef.current(event.target.id());
    });

    cy.on('tap', 'edge', (event) => {
      onSelectNodeRef.current(null);
      onSelectEdgeRef.current(event.target.id());
    });

    cy.on('tap', (event) => {
      if (event.target === cy) {
        onSelectNodeRef.current(null);
        onSelectEdgeRef.current(null);
      }
    });

    cyRef.current = cy;

    const resizeObserver = new ResizeObserver(() => {
      cy.resize();
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      cy.destroy();
      cyRef.current = null;
    };
  }, []);

  // Synchronize graph elements and re-run layout only when topology or layout changes
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    const nodeElements: ElementDefinition[] = nodes.map((entity) => {
      const def = ENTITY_TYPE_REGISTRY[entity.type];
      const titleTrimmed =
        entity.title.length > 28 ? `${entity.title.slice(0, 27)}…` : entity.title;
      return {
        data: {
          id: entity.id,
          type: entity.type,
          shortCode: def.shortCode,
          shape: def.shape,
          nodeWidth: entity.type === 'DOCUMENT' ? 50 : entity.type === 'CONCEPT' ? 46 : 42,
          nodeHeight: entity.type === 'DOCUMENT' ? 36 : entity.type === 'CONCEPT' ? 46 : 42,
          bgColor: def.surfaceTint,
          borderColor: def.color,
          borderStyle: entity.isDemo ? 'dashed' : 'solid',
          displayLabel: `${titleTrimmed}\n${def.label}${entity.isDemo ? ' (Demo)' : ''}`,
        },
      };
    });

    const nodeIdSet = new Set(nodes.map((n) => n.id));
    const edgeElements: ElementDefinition[] = edges
      .filter((edge) => nodeIdSet.has(edge.sourceId) && nodeIdSet.has(edge.targetId))
      .map((edge) => {
        const def = RELATIONSHIP_TYPE_REGISTRY[edge.type];
        return {
          data: {
            id: edge.id,
            source: edge.sourceId,
            target: edge.targetId,
            type: edge.type,
            label: edge.type,
            lineColor: def.color,
            lineStyle: def.lineStyle,
          },
        };
      });

    const topologyKey = `${nodes
      .map((n) => n.id)
      .sort()
      .join(',')}|${edges
      .map((e) => e.id)
      .sort()
      .join(',')}`;

    cy.batch(() => {
      // Preserve existing positions if topology hasn't changed
      const existingPositions = new Map<string, cytoscape.Position>();
      if (topologyKey === prevTopologyKeyRef.current) {
        cy.nodes().forEach((n) => {
          existingPositions.set(n.id(), { ...n.position() });
        });
      }

      cy.elements().remove();
      cy.add([...nodeElements, ...edgeElements]);

      if (existingPositions.size > 0) {
        cy.nodes().forEach((n) => {
          const pos = existingPositions.get(n.id());
          if (pos) n.position(pos);
        });
      }
    });

    const shouldRelayout =
      topologyKey !== prevTopologyKeyRef.current || layoutName !== prevLayoutRef.current;

    if (shouldRelayout && nodes.length > 0) {
      const layout = cy.layout(buildLayoutOptions(layoutName, nodes.length));
      layout.run();
    }

    prevTopologyKeyRef.current = topologyKey;
    prevLayoutRef.current = layoutName;
  }, [nodes, edges, layoutName]);

  // Selection & neighborhood highlighting
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.batch(() => {
      cy.elements().removeClass('selected-node selected-edge dimmed highlighted');

      if (selectedNodeId) {
        const selected = cy.getElementById(selectedNodeId);
        if (selected.nonempty() && selected.isNode()) {
          const neighborhood = selected.closedNeighborhood();
          cy.elements().addClass('dimmed');
          neighborhood.removeClass('dimmed').addClass('highlighted');
          selected.addClass('selected-node');
        }
      } else if (selectedEdgeId) {
        const edge = cy.getElementById(selectedEdgeId);
        if (edge.nonempty() && edge.isEdge()) {
          const connected = edge.connectedNodes();
          cy.elements().addClass('dimmed');
          edge.removeClass('dimmed').addClass('highlighted selected-edge');
          connected.removeClass('dimmed').addClass('highlighted');
        }
      }
    });
  }, [selectedNodeId, selectedEdgeId, nodes, edges]);

  // Fit signal from parent toolbar
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || fitSignal === 0 || cy.nodes().length === 0) return;
    cy.fit(undefined, 48);
  }, [fitSignal]);

  const handleZoomIn = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: Math.min(cy.maxZoom(), cy.zoom() * 1.25),
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleZoomOut = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: Math.max(cy.minZoom(), cy.zoom() / 1.25),
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleFit = () => {
    const cy = cyRef.current;
    if (!cy || cy.nodes().length === 0) return;
    cy.fit(undefined, 48);
  };

  const handleExportPng = () => {
    const cy = cyRef.current;
    if (!cy || cy.nodes().length === 0) return;
    const dataUrl = cy.png({ bg: '#f8fafc', full: true, scale: 2 });
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `knowledgegraphor-${new Date().toISOString().slice(0, 10)}.png`;
    link.click();
  };

  return (
    <div className="relative flex-1 min-w-0 h-full bg-canvas overflow-hidden">
      {/* Subtle architectural dot grid behind Cytoscape canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(#cbd5e1 0.75px, transparent 0.75px)',
          backgroundSize: '24px 24px',
          opacity: 0.55,
        }}
      />

      <div
        ref={containerRef}
        className="relative z-10 h-full w-full"
        aria-label="Interactive knowledge graph canvas"
      />

      {/* Empty State */}
      {!loading && nodes.length === 0 && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
          <div className="max-w-md rounded-lg border border-hairline bg-surface p-7 text-center shadow-sm">
            <h2 className="text-lg font-semibold text-ink">
              {hasAnyEntitiesInStore
                ? 'No entities match your current filters'
                : 'Your knowledge graph is empty'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              {hasAnyEntitiesInStore
                ? 'Adjust your entity type toggles, search query, or isolated demo visibility to see matching nodes.'
                : 'Start by adding a document or creating an entity such as a person, organization, or concept. Relationships are validated against the centralized schema.'}
            </p>
            {!hasAnyEntitiesInStore && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenAddDocument}
                  className="rounded-md bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
                >
                  Add First Document
                </button>
                <button
                  type="button"
                  onClick={onOpenAddEntity}
                  className="rounded-md border border-hairline-strong bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap shrink-0"
                >
                  Create Entity
                </button>
                <button
                  type="button"
                  onClick={onLoadDemoFixtures}
                  className="w-full pt-1 text-xs font-medium text-accent hover:text-accent-hover transition-colors"
                >
                  Load isolated sample fixtures (removable)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {loading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-canvas/70">
          <p className="text-sm font-medium text-ink-secondary">Loading knowledge graph…</p>
        </div>
      )}

      {/* Bottom-left Graph Viewport Controls */}
      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-md border border-hairline bg-surface p-1 shadow-sm">
        <button
          type="button"
          onClick={handleZoomIn}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors"
          title="Zoom in"
          aria-label="Zoom in"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors"
          title="Zoom out"
          aria-label="Zoom out"
        >
          <Minus className="h-4 w-4" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-hairline" />
        <button
          type="button"
          onClick={handleFit}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors"
          title="Fit graph to view"
          aria-label="Fit graph to view"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleExportPng}
          disabled={nodes.length === 0}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink disabled:opacity-40 transition-colors"
          title="Export graph as PNG"
          aria-label="Export graph as PNG"
        >
          <Download className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom-right Subtle Count Summary */}
      {nodes.length > 0 && (
        <div className="absolute bottom-4 right-4 z-20 rounded-md border border-hairline bg-surface/95 px-3 py-1.5 text-xs text-ink-secondary font-mono tabular-nums">
          {nodes.length} nodes · {edges.length} edges
        </div>
      )}
    </div>
  );
}
