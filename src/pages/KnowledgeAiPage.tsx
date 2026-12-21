import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';

export function KnowledgeAiPage() {
  return (
    <div className="flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-4xl px-6 py-8 space-y-8">
        <PageHeader
          title="Knowledge AI"
          description="Provider-independent graph enrichment layer (planned for a future phase)."
        />

        <div className="rounded-lg border border-hairline bg-surface p-6 space-y-4">
          <p className="text-xs font-medium text-ink-muted">
            Status · Planned — Not Yet Implemented
          </p>
          <h2 className="text-lg font-semibold text-ink">
            AI enrichment and document analysis are intentionally deferred
          </h2>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Per KnowledgeGraphor Phase 1 scope, no LLM calls, document parsing pipelines,
            embeddings, or vector databases (Qdrant) are active yet. The AI layer is designed to
            enrich the verified knowledge graph rather than replace it.
          </p>

          <div className="border-t border-hairline pt-4">
            <h3 className="text-xs font-semibold text-ink-secondary mb-2.5">
              Planned capabilities
            </h3>
            <ul className="space-y-2 text-xs text-ink-secondary list-disc pl-5">
              <li>
                Provider-independent adapter supporting local Ollama models and external APIs.
              </li>
              <li>
                Human-reviewed entity and relationship proposals linked back to source documents.
              </li>
              <li>
                Chunk indexing into Qdrant alongside Neo4j graph traversal for grounded answers.
              </li>
              <li>Asynchronous processing through Redis with RQ or Dramatiq workers.</li>
            </ul>
          </div>

          <div className="pt-2">
            <Link
              to="/settings"
              className="text-xs font-medium text-accent hover:text-accent-hover"
            >
              Review full architecture roadmap in Settings →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
