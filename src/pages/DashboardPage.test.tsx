import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage';

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders genuine empty state when backend returns zero entities', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/graph')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              nodes: [],
              edges: [],
              counts: {
                entitiesByType: {
                  DOCUMENT: 0,
                  PERSON: 0,
                  AUTHOR: 0,
                  ORGANIZATION: 0,
                  DOCUMENT_TYPE: 0,
                  CONCEPT: 0,
                },
                relationshipsByType: {
                  AUTHORED_BY: 0,
                  BELONGS_TO: 0,
                  OF_TYPE: 0,
                  MENTIONS: 0,
                  AFFILIATED_WITH: 0,
                  REFERENCES: 0,
                  WRITTEN_FOR: 0,
                  RELATED_TO: 0,
                },
                totalEntities: 0,
                totalRelationships: 0,
                demoEntities: 0,
                userEntities: 0,
              },
              projection: {
                nodeCount: 0,
                edgeCount: 0,
                pendingOutboxEvents: 0,
                processedOutboxEvents: 0,
                failedOutboxEvents: 0,
                lastSyncedAt: null,
              },
            }),
            { status: 200 },
          ),
        );
      }
      if (url.includes('/ready')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: 'ready',
              service: 'knowledgegraphor-api',
              runtime: 'test-runtime',
              checks: {},
              timestamp: new Date().toISOString(),
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            schemaVersion: '1.0.0',
            activeRuntime: {
              apiServer: 'test',
              operationalStore: 'test',
              graphProjection: 'test',
              fileStorage: 'test',
              outboxProcessor: 'test',
            },
            metrics: {
              userEntities: 0,
              demoEntities: 0,
              relationships: 0,
              storedFilesCount: 0,
              storedFilesBytes: 0,
              outboxPending: 0,
              outboxProcessed: 0,
              outboxFailed: 0,
            },
          }),
          { status: 200 },
        ),
      );
    });

    renderDashboard();

    expect(await screen.findByText('Your workspace has no records yet')).toBeInTheDocument();
    expect(await screen.findByText('Ready')).toBeInTheDocument();
  });
});
