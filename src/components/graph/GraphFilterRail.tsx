import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import {
  KG_EDGE_STATUSES,
  KG_NODE_LABELS,
  KG_NODE_LABEL_REGISTRY,
  KG_ORIGINS,
  KG_RELATIONSHIP_TYPES,
  type KgEdgeStatus,
  type KgGraphResponse,
  type KgNodeLabel,
  type KgOrigin,
  type KgRelationshipType,
  type KgStatusResponse,
} from '../../../shared/graphSchema';
import type { GraphFacetsResponse } from '../../../shared/graphViews';

interface GraphFilterRailProps {
  open: boolean;
  onToggleOpen: (next: boolean) => void;
  facets?: GraphFacetsResponse;
  counts?: KgGraphResponse['counts'];
  status?: KgStatusResponse;
  enabledLabels: Set<KgNodeLabel>;
  onToggleLabel: (label: KgNodeLabel) => void;
  onResetLabels: () => void;
  enabledRelTypes: Set<KgRelationshipType>;
  onToggleRelType: (type: KgRelationshipType) => void;
  onResetRelTypes: () => void;
  enabledOrigins: Set<KgOrigin>;
  onToggleOrigin: (origin: KgOrigin) => void;
  enabledStatuses: Set<KgEdgeStatus>;
  onToggleStatus: (status: KgEdgeStatus) => void;
  authorId: string | null;
  onAuthorChange: (id: string | null) => void;
  documentTypeId: string | null;
  onDocTypeChange: (id: string | null) => void;
  minConfidence: number;
  onMinConfidenceChange: (value: number) => void;
  depth: number;
  onDepthChange: (value: number) => void;
  limit: number;
  onLimitChange: (value: number) => void;
  truncated: boolean;
  totalMatchingNodes: number;
  offset: number;
  onOffsetChange: (nextOffset: number) => void;
  onResetAll: () => void;
}

export function GraphFilterRail({
  open,
  onToggleOpen,
  facets,
  counts,
  status,
  enabledLabels,
  onToggleLabel,
  onResetLabels,
  enabledRelTypes,
  onToggleRelType,
  onResetRelTypes,
  enabledOrigins,
  onToggleOrigin,
  enabledStatuses,
  onToggleStatus,
  authorId,
  onAuthorChange,
  documentTypeId,
  onDocTypeChange,
  minConfidence,
  onMinConfidenceChange,
  depth,
  onDepthChange,
  limit,
  onLimitChange,
  truncated,
  totalMatchingNodes,
  offset,
  onOffsetChange,
  onResetAll,
}: GraphFilterRailProps) {
  if (!open) {
    return (
      <div className="flex shrink-0 flex-col border-r border-hairline bg-surface p-2">
        <button
          type="button"
          onClick={() => onToggleOpen(true)}
          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
          aria-label="Expand filters"
          title="Expand filters"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-hairline bg-surface overflow-hidden">
      <div className="flex items-center justify-between border-b border-hairline px-3.5 py-2.5">
        <span className="text-xs font-semibold text-ink-secondary">Filters & Scope</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onResetAll}
            className="text-[11px] font-medium text-accent hover:text-accent-hover"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
            aria-label="Collapse filters"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4 text-xs">
        {/* Author & Document Type server-side facets */}
        <div className="space-y-2">
          <label className="block">
            <span className="text-[11px] font-medium text-ink-secondary">Author</span>
            <select
              value={authorId ?? ''}
              onChange={(e) => onAuthorChange(e.target.value || null)}
              aria-label="Filter by author"
              className="mt-1 w-full rounded border border-hairline-strong bg-canvas px-2 py-1 text-xs focus:border-accent focus:bg-surface focus:outline-none"
            >
              <option value="">All authors</option>
              {(facets?.authors ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.documentCount})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-ink-secondary">Document type</span>
            <select
              value={documentTypeId ?? ''}
              onChange={(e) => onDocTypeChange(e.target.value || null)}
              aria-label="Filter by document type"
              className="mt-1 w-full rounded border border-hairline-strong bg-canvas px-2 py-1 text-xs focus:border-accent focus:bg-surface focus:outline-none"
            >
              <option value="">All types</option>
              {(facets?.documentTypes ?? []).map((dt) => (
                <option key={dt.id} value={dt.id}>
                  {dt.name} ({dt.documentCount})
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Depth & Result Limit */}
        <div className="grid grid-cols-2 gap-2 border-t border-hairline pt-3">
          <label className="block">
            <span className="text-[11px] font-medium text-ink-secondary">Depth</span>
            <select
              value={depth}
              onChange={(e) => onDepthChange(Number(e.target.value))}
              aria-label="Graph traversal depth"
              className="mt-1 w-full rounded border border-hairline-strong bg-surface px-2 py-1 text-xs font-mono"
            >
              {[1, 2, 3, 4].map((d) => (
                <option key={d} value={d}>
                  {d} hop{d === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-ink-secondary">Limit</span>
            <select
              value={limit}
              onChange={(e) => {
                onOffsetChange(0);
                onLimitChange(Number(e.target.value));
              }}
              aria-label="Graph node result limit"
              className="mt-1 w-full rounded border border-hairline-strong bg-surface px-2 py-1 text-xs font-mono"
            >
              {[25, 50, 100, 200, 500].map((lim) => (
                <option key={lim} value={lim}>
                  {lim}
                </option>
              ))}
            </select>
          </label>
        </div>

        {(truncated || offset > 0) && (
          <div className="rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 space-y-1.5">
            <p className="font-mono tabular-nums">
              Showing {offset + 1}–{Math.min(offset + limit, totalMatchingNodes)} of{' '}
              {totalMatchingNodes} nodes
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => onOffsetChange(Math.max(0, offset - limit))}
                className="font-medium underline disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={!truncated}
                onClick={() => onOffsetChange(offset + limit)}
                className="font-medium underline disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}

        {/* Provenance & Validation Filters */}
        <div className="border-t border-hairline pt-3 space-y-2.5">
          <span className="block text-[11px] font-semibold text-ink-secondary">Provenance</span>
          <div className="space-y-1">
            {KG_EDGE_STATUSES.map((st) => (
              <label key={st} className="flex cursor-pointer items-center justify-between">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={enabledStatuses.has(st)}
                    onChange={() => onToggleStatus(st)}
                    className="h-3.5 w-3.5 accent-accent"
                  />
                  <span className="font-mono text-[11px]">{st}</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {counts?.edgesByStatus?.[st] ?? 0}
                </span>
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1 pt-1">
            {KG_ORIGINS.map((origin) => (
              <label key={origin} className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={enabledOrigins.has(origin)}
                  onChange={() => onToggleOrigin(origin)}
                  className="h-3 w-3 accent-accent"
                />
                <span className="font-mono">{origin}</span>
              </label>
            ))}
          </div>
          <label className="block pt-1">
            <span className="flex justify-between text-[11px] text-ink-secondary">
              <span>Min confidence</span>
              <span className="font-mono tabular-nums">{minConfidence.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={minConfidence}
              onChange={(e) => onMinConfidenceChange(Number(e.target.value))}
              className="mt-1 w-full accent-accent"
            />
          </label>
        </div>

        {/* Node Labels */}
        <div className="border-t border-hairline pt-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-ink-secondary">Node types</span>
            <button
              type="button"
              onClick={onResetLabels}
              className="text-[10px] font-medium text-accent hover:text-accent-hover"
            >
              All
            </button>
          </div>
          <div className="space-y-1">
            {KG_NODE_LABELS.map((lbl) => {
              const def = KG_NODE_LABEL_REGISTRY[lbl];
              return (
                <label
                  key={lbl}
                  className="flex cursor-pointer items-center justify-between rounded px-1 py-0.5 hover:bg-canvas"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={enabledLabels.has(lbl)}
                      onChange={() => onToggleLabel(lbl)}
                      className="h-3.5 w-3.5 accent-accent"
                    />
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{
                        backgroundColor: def.surfaceTint,
                        border: `1.5px solid ${def.color}`,
                      }}
                    />
                    <span className="truncate text-ink">{lbl}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {counts?.nodesByLabel[lbl] ?? 0}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Relationship Types */}
        <div className="border-t border-hairline pt-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-ink-secondary">Relationships</span>
            <button
              type="button"
              onClick={onResetRelTypes}
              className="text-[10px] font-medium text-accent hover:text-accent-hover"
            >
              All
            </button>
          </div>
          <div className="space-y-0.5 max-h-48 overflow-y-auto pr-1">
            {KG_RELATIONSHIP_TYPES.map((rt) => (
              <label
                key={rt}
                className="flex cursor-pointer items-center justify-between rounded px-1 py-0.5 hover:bg-canvas"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={enabledRelTypes.has(rt)}
                    onChange={() => onToggleRelType(rt)}
                    className="h-3 w-3 accent-accent"
                  />
                  <span className="truncate font-mono text-[10px] text-ink-secondary">{rt}</span>
                </span>
                <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                  {counts?.edgesByType?.[rt] ?? 0}
                </span>
              </label>
            ))}
          </div>
        </div>

        {status && (
          <div className="border-t border-hairline pt-3 font-mono text-[10px] text-ink-muted tabular-nums space-y-0.5">
            <div>
              Schema v{status.schemaVersion} · {status.constraintsCount} constraints
            </div>
            <div>
              Outbox: {status.outbox.processed} ok · {status.outbox.pending} pend ·{' '}
              {status.outbox.failed} err
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
