import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeGraphWorkspace } from './KnowledgeGraphWorkspace';

// Mock Cytoscape in jsdom so canvas initialization does not depend on WebGL/layout metrics
vi.mock('cytoscape', () => {
  const emptyCollection = {
    remove: vi.fn(),
    removeClass: vi.fn().mockReturnThis(),
    addClass: vi.fn().mockReturnThis(),
    nonempty: vi.fn(() => false),
    forEach: vi.fn(),
    some: vi.fn(() => false),
    toArray: vi.fn(() => []),
  };
  const createMockCy = () => ({
    on: vi.fn(),
    off: vi.fn(),
    batch: vi.fn((fn: () => void) => fn()),
    nodes: vi.fn(() => emptyCollection),
    elements: vi.fn(() => emptyCollection),
    getElementById: vi.fn(() => emptyCollection),
    add: vi.fn(),
    layout: vi.fn(() => ({ run: vi.fn() })),
    resize: vi.fn(),
    fit: vi.fn(),
    zoom: vi.fn(() => 1),
    maxZoom: vi.fn(() => 3),
    minZoom: vi.fn(() => 0.18),
    width: vi.fn(() => 800),
    height: vi.fn(() => 600),
    png: vi.fn(() => 'data:image/png;base64,'),
    destroy: vi.fn(),
  });
  return {
    default: vi.fn(() => createMockCy()),
  };
});

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function emptyCounts() {
  return {
    totalNodes: 0,
    totalEdges: 0,
    nodesByLabel: {
      Document: 0,
      Person: 0,
      Organization: 0,
      DocumentType: 0,
      Concept: 0,
      Entity: 0,
      Source: 0,
      Collection: 0,
      Evidence: 0,
    },
    edgesByType: {},
    edgesByOrigin: {
      MANUAL: 0,
      METADATA: 0,
      RULE: 0,
      AI: 0,
    },
    edgesByStatus: {
      PROPOSED: 0,
      VALIDATED: 0,
      REJECTED: 0,
    },
  };
}

function renderWorkspace() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <KnowledgeGraphWorkspace />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('KnowledgeGraphWorkspace', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders genuine empty graph state and all 7 specialized view tabs', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/kg/graph')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              nodes: [],
              edges: [],
              truncated: false,
              totalMatchingNodes: 0,
              offset: 0,
              counts: emptyCounts(),
            }),
            { status: 200 },
          ),
        );
      }
      if (url.includes('/kg/facets')) {
        return Promise.resolve(
          new Response(JSON.stringify({ authors: [], documentTypes: [] }), { status: 200 }),
        );
      }
      if (url.includes('/kg/views')) {
        return Promise.resolve(
          new Response(JSON.stringify({ specializedViews: {}, savedViews: [] }), { status: 200 }),
        );
      }
      if (url.includes('/kg/status')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              backend: 'embedded-preview-graph',
              schemaVersion: 2,
              appliedMigrations: [],
              constraintsCount: 12,
              indexesCount: 10,
              nodeCount: 0,
              edgeCount: 0,
              outbox: { pending: 0, processed: 0, failed: 0 },
              recentErrors: [],
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    renderWorkspace();

    expect(await screen.findByText('Your knowledge graph is empty')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Sync \/ Reconcile Documents/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Knowledge Node/i })).toBeInTheDocument();

    for (const tabLabel of [
      'Global',
      'Documents',
      'Authors',
      'Organizations',
      'Doc Types',
      'Concepts',
      'Provenance',
    ]) {
      expect(screen.getByRole('tab', { name: tabLabel })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('tab', { name: 'Concepts' }));
    await waitFor(() => {
      const calledUrls = fetchMock.mock.calls.map(([u]) => String(u));
      expect(
        calledUrls.some((u) => u.includes('/kg/graph') && u.includes('viewMode=concept')),
      ).toBe(true);
    });
  });

  it('displays explicit error banner with Retry when graph API request fails', async () => {
    let failGraph = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/kg/graph')) {
        if (failGraph) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ error: { message: 'Graph store temporarily unavailable' } }),
              { status: 500 },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              nodes: [],
              edges: [],
              truncated: false,
              totalMatchingNodes: 0,
              offset: 0,
              counts: emptyCounts(),
            }),
            { status: 200 },
          ),
        );
      }
      if (url.includes('/kg/facets')) {
        return Promise.resolve(
          new Response(JSON.stringify({ authors: [], documentTypes: [] }), { status: 200 }),
        );
      }
      if (url.includes('/kg/views')) {
        return Promise.resolve(
          new Response(JSON.stringify({ specializedViews: {}, savedViews: [] }), { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            backend: 'embedded-preview-graph',
            schemaVersion: 2,
            appliedMigrations: [],
            constraintsCount: 12,
            indexesCount: 10,
            nodeCount: 0,
            edgeCount: 0,
            outbox: { pending: 0, processed: 0, failed: 0 },
            recentErrors: [],
          }),
          { status: 200 },
        ),
      );
    });

    renderWorkspace();

    const alert = await screen.findByRole('alert', undefined, { timeout: 4000 });
    expect(alert).toHaveTextContent('Unable to load graph data');
    expect(alert).toHaveTextContent('Graph store temporarily unavailable');

    failGraph = false;
    fireEvent.click(screen.getByRole('button', { name: /Retry Request/i }));
    expect(await screen.findByText('Your knowledge graph is empty')).toBeInTheDocument();
  });

  it('displays filtered-empty state with Reset Filters when nodes exist in store but match no active filter', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/kg/graph')) {
        const counts = emptyCounts();
        counts.totalNodes = 5;
        counts.nodesByLabel.Document = 5;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              nodes: [],
              edges: [],
              truncated: false,
              totalMatchingNodes: 0,
              offset: 0,
              counts,
            }),
            { status: 200 },
          ),
        );
      }
      if (url.includes('/kg/facets')) {
        return Promise.resolve(
          new Response(JSON.stringify({ authors: [], documentTypes: [] }), { status: 200 }),
        );
      }
      if (url.includes('/kg/views')) {
        return Promise.resolve(
          new Response(JSON.stringify({ specializedViews: {}, savedViews: [] }), { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            backend: 'embedded-preview-graph',
            schemaVersion: 2,
            appliedMigrations: [],
            constraintsCount: 12,
            indexesCount: 10,
            nodeCount: 5,
            edgeCount: 0,
            outbox: { pending: 0, processed: 0, failed: 0 },
            recentErrors: [],
          }),
          { status: 200 },
        ),
      );
    });

    renderWorkspace();

    expect(
      await screen.findByText('No nodes match the active view or filters'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reset Filters/i })).toBeInTheDocument();
  });
});
