import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { KnowledgeAiPage } from './KnowledgeAiPage';

describe('KnowledgeAiPage', () => {
  it('honestly presents AI enrichment as planned and not yet enabled', () => {
    render(
      <MemoryRouter>
        <KnowledgeAiPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Knowledge AI' })).toBeInTheDocument();
    expect(screen.getByText(/Planned — Not Yet Implemented/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /architecture roadmap/i })).toHaveAttribute(
      'href',
      '/settings',
    );
  });
});
