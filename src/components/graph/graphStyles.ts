import type { ElementDefinition, LayoutOptions, StylesheetStyle } from 'cytoscape';
import {
  KG_NODE_LABEL_REGISTRY,
  KG_RELATIONSHIP_CATALOGUE,
  type KgNodeRecord,
  type KgRelationshipRecord,
} from '../../../shared/graphSchema';

export type KgLayoutName = 'cose' | 'concentric' | 'breadthfirst' | 'grid' | 'circle';

export const KG_LAYOUT_OPTIONS: ReadonlyArray<{ value: KgLayoutName; label: string }> = [
  { value: 'cose', label: 'Force (CoSE)' },
  { value: 'concentric', label: 'Concentric' },
  { value: 'breadthfirst', label: 'Hierarchy' },
  { value: 'grid', label: 'Grid' },
  { value: 'circle', label: 'Circle' },
];

export function buildGraphStylesheet(): StylesheetStyle[] {
  return [
    {
      selector: 'node',
      style: {
        shape: (ele) => ele.data('shape'),
        width: 'data(nodeWidth)',
        height: 'data(nodeHeight)',
        'background-color': 'data(bgColor)',
        'border-width': 1.75,
        'border-color': 'data(borderColor)',
        label: 'data(displayLabel)',
        color: '#0f172a',
        'font-family': '"DM Sans", system-ui, sans-serif',
        'font-size': 11,
        'font-weight': 500,
        'text-valign': 'bottom',
        'text-halign': 'center',
        'text-margin-y': 7,
        'text-wrap': 'wrap',
        'text-max-width': '140px',
        'text-background-color': '#f8fafc',
        'text-background-opacity': 0.92,
        'text-background-padding': '2px',
        'transition-property': 'opacity, border-width, border-color',
        'transition-duration': 150,
      },
    },
    {
      selector: 'node.focused-node',
      style: {
        'border-width': 3,
        'border-style': 'double',
        'border-color': '#0e7490',
        'z-index': 21,
      },
    },
    {
      selector: 'edge',
      style: {
        width: 'data(lineWidth)',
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
      style: { 'border-width': 3, 'border-color': '#1d4ed8', 'z-index': 25 },
    },
    {
      selector: 'edge.selected-edge',
      style: {
        width: 3,
        'line-color': '#1d4ed8',
        'target-arrow-color': '#1d4ed8',
        color: '#0f172a',
        'z-index': 25,
      },
    },
    {
      selector: 'node.path-highlight',
      style: { 'border-width': 3, 'border-color': '#059669', 'z-index': 22 },
    },
    {
      selector: 'edge.path-highlight',
      style: {
        width: 3,
        'line-color': '#059669',
        'target-arrow-color': '#059669',
        'z-index': 22,
      },
    },
    { selector: '.dimmed', style: { opacity: 0.18 } },
  ];
}

export function buildGraphElements(
  nodes: KgNodeRecord[],
  edges: KgRelationshipRecord[],
): ElementDefinition[] {
  const nodeEls: ElementDefinition[] = nodes.map((n) => {
    const def = KG_NODE_LABEL_REGISTRY[n.label];
    const title = n.displayName.length > 26 ? `${n.displayName.slice(0, 25)}…` : n.displayName;
    return {
      data: {
        id: n.id,
        labelType: n.label,
        rawName: n.displayName,
        shape: def.shape,
        nodeWidth: n.label === 'Document' ? 48 : n.label === 'Evidence' ? 30 : 40,
        nodeHeight: n.label === 'Document' ? 34 : n.label === 'Evidence' ? 24 : 40,
        bgColor: def.surfaceTint,
        borderColor: def.color,
        displayLabel: `${title}\n${def.label}`,
      },
    };
  });

  const nodeSet = new Set(nodes.map((n) => n.id));
  const edgeEls: ElementDefinition[] = edges
    .filter((e) => nodeSet.has(e.sourceId) && nodeSet.has(e.targetId))
    .map((e) => {
      const def = KG_RELATIONSHIP_CATALOGUE[e.type];
      const lineStyle =
        e.status === 'REJECTED' ? 'dotted' : e.status === 'PROPOSED' ? 'dashed' : def.lineStyle;
      const lineColor = e.status === 'REJECTED' ? '#dc2626' : def.color;
      return {
        data: {
          id: e.id,
          source: e.sourceId,
          target: e.targetId,
          relType: e.type,
          origin: e.origin,
          status: e.status,
          confidence: e.confidence,
          label: e.type,
          lineColor,
          lineStyle,
          lineWidth: e.status === 'VALIDATED' ? 1.65 : 1.25,
        },
      };
    });

  return [...nodeEls, ...edgeEls];
}

export function buildLayoutOptions(layoutName: KgLayoutName, count: number): LayoutOptions {
  switch (layoutName) {
    case 'cose':
      return {
        name: 'cose',
        animate: count <= 60,
        animationDuration: 260,
        fit: true,
        padding: 48,
        nodeRepulsion: () => 9000,
        idealEdgeLength: () => 130,
        gravity: 0.32,
        randomize: false,
      } as LayoutOptions;
    case 'breadthfirst':
      return {
        name: 'breadthfirst',
        directed: true,
        fit: true,
        padding: 48,
        spacingFactor: 1.25,
        animate: false,
      };
    case 'concentric':
      return {
        name: 'concentric',
        fit: true,
        padding: 48,
        minNodeSpacing: 46,
        animate: false,
      };
    default:
      return { name: layoutName, fit: true, padding: 48, animate: false };
  }
}
