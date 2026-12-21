import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentsPage } from './DocumentsPage';

describe('DocumentsPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders genuine empty state when document library has zero records', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            documents: [],
            collections: [],
            documentTypes: [],
            totalCount: 0,
            countsByStatus: {
              UPLOADED: 0,
              QUEUED: 0,
              PROCESSING: 0,
              EXTRACTED: 0,
              COMPLETED: 0,
              FAILED: 0,
            },
            countsByFormat: {
              pdf: 0,
              docx: 0,
              txt: 0,
              md: 0,
              html: 0,
              xlsx: 0,
              csv: 0,
              pptx: 0,
            },
          }),
          { status: 200 },
        ),
      ),
    );

    render(
      <MemoryRouter>
        <DocumentsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Your document library is empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Import First Document/i })).toBeInTheDocument();
  });
});
