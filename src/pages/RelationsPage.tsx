import { useMemo, useState } from 'react';
import { ArrowRight, GitFork, Search, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  ENTITY_TYPES,
  ENTITY_TYPE_REGISTRY,
  RELATIONSHIP_TYPES,
  RELATIONSHIP_TYPE_REGISTRY,
  getAllowedRelationshipTypes,
  type RelationshipType,
} from '../../shared/schema';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { useGraphQuery, useInvalidateKnowledgeData } from '../hooks/useKnowledgeQueries';
import { api } from '../lib/api';
import { formatShortDate } from '../lib/format';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

export function RelationsPage() {
  const navigate = useNavigate();
  const invalidate = useInvalidateKnowledgeData();
  const { includeDemo, setSelectedEdgeId, setSelectedNodeId, triggerFit, showNotice } =
    useWorkspaceStore();
  const graphQuery = useGraphQuery(includeDemo);

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | RelationshipType>('ALL');
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [relType, setRelType] = useState<RelationshipType>('RELATED_TO');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const nodes = useMemo(() => graphQuery.data?.nodes ?? [], [graphQuery.data]);
  const edges = useMemo(() => graphQuery.data?.edges ?? [], [graphQuery.data]);
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const sourceEntity = sourceId ? (nodeMap.get(sourceId) ?? null) : null;
  const targetEntity = targetId ? (nodeMap.get(targetId) ?? null) : null;
  const allowedDefs = useMemo(() => {
    if (!sourceEntity) return [];
    return getAllowedRelationshipTypes(sourceEntity.type, targetEntity?.type);
  }, [sourceEntity, targetEntity]);

  const filteredEdges = useMemo(() => {
    const q = query.trim().toLowerCase();
    return edges.filter((edge) => {
      if (typeFilter !== 'ALL' && edge.type !== typeFilter) return false;
      if (!q) return true;
      const src = nodeMap.get(edge.sourceId);
      const tgt = nodeMap.get(edge.targetId);
      return (
        edge.type.toLowerCase().includes(q) ||
        (src?.title.toLowerCase().includes(q) ?? false) ||
        (tgt?.title.toLowerCase().includes(q) ?? false) ||
        edge.notes.toLowerCase().includes(q)
      );
    });
  }, [edges, nodeMap, query, typeFilter]);

  const handleCreate = async () => {
    if (!sourceId || !targetId) {
      showNotice('error', 'Select both source and target entities.');
      return;
    }
    const effectiveType = allowedDefs.some((d) => d.type === relType)
      ? relType
      : allowedDefs[0]?.type;
    if (!effectiveType) {
      showNotice('error', 'No valid relationship types match the selected entity pair.');
      return;
    }
    setBusy(true);
    try {
      await api.createRelationship({
        type: effectiveType,
        sourceId,
        targetId,
        notes: notes.trim(),
      });
      setNotes('');
      await invalidate();
      showNotice('info', `Created ${effectiveType} relationship.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to create relationship.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteRelationship(id);
      await invalidate();
      showNotice('info', 'Removed relationship.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Unable to remove relationship.');
    }
  };

  const inspectEdge = (edgeId: string) => {
    setSelectedNodeId(null);
    setSelectedEdgeId(edgeId);
    triggerFit();
    navigate('/graph');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-6xl px-6 py-8 space-y-8">
        <PageHeader
          title="Relations"
          description="Explore existing relationships and link entities under centralized schema validation."
          actions={
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search relations…"
                  className="w-52 rounded-md border border-hairline-strong bg-surface py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter by relationship type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | RelationshipType)}
                className="rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
              >
                <option value="ALL">All types</option>
                {RELATIONSHIP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          }
        />

        {/* Quick Create Relationship Panel */}
        {nodes.length >= 2 && (
          <section className="rounded-lg border border-hairline bg-surface p-4 space-y-3">
            <h2 className="text-xs font-semibold text-ink-secondary">Link Two Entities</h2>
            <div className="grid gap-3 md:grid-cols-4">
              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                aria-label="Source entity"
                className="rounded-md border border-hairline-strong bg-surface px-2.5 py-2 text-xs text-ink focus:border-accent focus:outline-none"
              >
                <option value="">Source entity…</option>
                {nodes.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.title} ({ENTITY_TYPE_REGISTRY[node.type].label})
                  </option>
                ))}
              </select>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                aria-label="Target entity"
                className="rounded-md border border-hairline-strong bg-surface px-2.5 py-2 text-xs text-ink focus:border-accent focus:outline-none"
              >
                <option value="">Target entity…</option>
                {nodes
                  .filter((n) => n.id !== sourceId)
                  .map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.title} ({ENTITY_TYPE_REGISTRY[node.type].label})
                    </option>
                  ))}
              </select>
              <select
                value={
                  allowedDefs.some((d) => d.type === relType)
                    ? relType
                    : (allowedDefs[0]?.type ?? '')
                }
                onChange={(e) => setRelType(e.target.value as RelationshipType)}
                disabled={allowedDefs.length === 0}
                aria-label="Relationship type"
                className="rounded-md border border-hairline-strong bg-surface px-2.5 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none disabled:opacity-50"
              >
                {allowedDefs.length === 0 ? (
                  <option value="">Select source first</option>
                ) : (
                  allowedDefs.map((def) => (
                    <option key={def.type} value={def.type}>
                      {def.type}
                    </option>
                  ))
                )}
              </select>
              <Button
                variant="primary"
                disabled={busy || !sourceId || !targetId || allowedDefs.length === 0}
                onClick={handleCreate}
              >
                Create Relation
              </Button>
            </div>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional relationship notes"
              className="w-full rounded-md border border-hairline-strong bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </section>
        )}

        {/* Active Relationships Table */}
        {graphQuery.isLoading ? (
          <div className="rounded-lg border border-hairline bg-surface p-8 text-center text-sm text-ink-secondary">
            Loading relationships…
          </div>
        ) : filteredEdges.length === 0 ? (
          <EmptyState
            title={
              edges.length === 0
                ? 'No relationships defined yet'
                : 'No relationships match your filter'
            }
            description={
              nodes.length < 2
                ? 'Add at least two entities before connecting them with schema-validated relationships.'
                : 'Use the form above or link directly inside the Graph Explorer inspector.'
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-canvas text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">Source</th>
                  <th className="px-4 py-2.5 font-medium">Relationship</th>
                  <th className="px-4 py-2.5 font-medium">Target</th>
                  <th className="px-4 py-2.5 font-medium">Scope</th>
                  <th className="px-4 py-2.5 font-medium">Created</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {filteredEdges.map((edge) => {
                  const src = nodeMap.get(edge.sourceId);
                  const tgt = nodeMap.get(edge.targetId);
                  return (
                    <tr key={edge.id} className="hover:bg-canvas/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-ink">{src?.title ?? edge.sourceId}</p>
                        {src && (
                          <p className="text-[11px] text-ink-muted">
                            {ENTITY_TYPE_REGISTRY[src.type].label}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-ink-secondary whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <ArrowRight className="h-3 w-3 text-ink-muted" />
                          {edge.type}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-ink">{tgt?.title ?? edge.targetId}</p>
                        {tgt && (
                          <p className="text-[11px] text-ink-muted">
                            {ENTITY_TYPE_REGISTRY[tgt.type].label}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">
                        {edge.isDemo ? 'Demo fixture' : 'User record'}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-ink-muted whitespace-nowrap">
                        {formatShortDate(edge.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => inspectEdge(edge.id)}
                            className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-accent"
                            title="Inspect in Graph"
                          >
                            <GitFork className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(edge.id)}
                            className="rounded p-1.5 text-ink-muted hover:bg-red-50 hover:text-red-700"
                            title="Delete relationship"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Allowed Schema Reference */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Allowed Relationship Matrix</h2>
          <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-canvas text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Allowed Sources</th>
                  <th className="px-4 py-2.5 font-medium">Allowed Targets</th>
                  <th className="px-4 py-2.5 font-medium">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {RELATIONSHIP_TYPES.map((type) => {
                  const def = RELATIONSHIP_TYPE_REGISTRY[type];
                  return (
                    <tr key={type}>
                      <td className="px-4 py-2.5 font-mono font-medium text-ink whitespace-nowrap">
                        {def.type}
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">
                        {def.allowedSources.length === ENTITY_TYPES.length
                          ? 'Any entity'
                          : def.allowedSources.map((s) => ENTITY_TYPE_REGISTRY[s].label).join(', ')}
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">
                        {def.allowedTargets.length === ENTITY_TYPES.length
                          ? 'Any entity'
                          : def.allowedTargets.map((t) => ENTITY_TYPE_REGISTRY[t].label).join(', ')}
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">{def.description}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
