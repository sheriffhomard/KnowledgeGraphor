import { useEffect, useState } from 'react';
import {
  ARCHITECTURE_ROADMAP,
  ENTITY_TYPES,
  ENTITY_TYPE_REGISTRY,
  RELATIONSHIP_TYPES,
  RELATIONSHIP_TYPE_REGISTRY,
  SCHEMA_VERSION,
  type WorkspaceArchitectureSummary,
} from '../../shared/schema';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';

interface ArchitectureViewProps {
  refreshSignal: number;
  onError: (message: string) => void;
}

export function ArchitectureView({ refreshSignal, onError }: ArchitectureViewProps) {
  const [summary, setSummary] = useState<WorkspaceArchitectureSummary | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getArchitecture()
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((err) => {
        if (active)
          onError(err instanceof Error ? err.message : 'Unable to load architecture summary.');
      });
    return () => {
      active = false;
    };
  }, [refreshSignal, onError]);

  return (
    <div className="flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-6xl px-6 py-8 space-y-10">
        <div className="border-b border-hairline pb-5">
          <h1 className="text-xl font-semibold text-ink">Architecture & Schema</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Honest status of the modular monolith foundation, active sandbox adapters, and
            centralized graph schema (v{SCHEMA_VERSION}).
          </p>
        </div>

        {/* Active Runtime Metrics */}
        {summary && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-ink">01. Active Workspace Snapshot</h2>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-hairline bg-hairline md:grid-cols-4">
              <div className="bg-surface px-4 py-3.5">
                <p className="text-xs text-ink-muted">User Entities</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-ink">
                  {summary.metrics.userEntities}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted font-mono tabular-nums">
                  {summary.metrics.demoEntities} demo isolated
                </p>
              </div>
              <div className="bg-surface px-4 py-3.5">
                <p className="text-xs text-ink-muted">Relationships</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-ink">
                  {summary.metrics.relationships}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">Schema-validated edges</p>
              </div>
              <div className="bg-surface px-4 py-3.5">
                <p className="text-xs text-ink-muted">Stored Files</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-ink">
                  {summary.metrics.storedFilesCount}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted font-mono tabular-nums">
                  {formatBytes(summary.metrics.storedFilesBytes)} on disk
                </p>
              </div>
              <div className="bg-surface px-4 py-3.5">
                <p className="text-xs text-ink-muted">Outbox Processed</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-ink">
                  {summary.metrics.outboxProcessed}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted font-mono tabular-nums">
                  {summary.metrics.outboxPending} pending · {summary.metrics.outboxFailed} failed
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Implementation Status Table */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">02. Implementation Matrix</h2>
          <p className="text-xs text-ink-secondary">
            Tracks the distinction between implemented capabilities, sandbox adapters awaiting
            target infrastructure, and planned future phases.
          </p>
          <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
            <table className="w-full min-w-[840px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-canvas text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">Layer</th>
                  <th className="px-4 py-2.5 font-medium">Component</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Active Runtime</th>
                  <th className="px-4 py-2.5 font-medium">Target Production Stack</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {ARCHITECTURE_ROADMAP.map((item) => (
                  <tr key={item.component} className="align-top">
                    <td className="px-4 py-3 font-medium text-ink whitespace-nowrap">
                      {item.layer}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{item.component}</p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">{item.notes}</p>
                    </td>
                    <td
                      className={`px-4 py-3 font-medium whitespace-nowrap ${
                        item.currentState === 'Implemented'
                          ? 'text-emerald-700'
                          : item.currentState === 'Partially Implemented'
                            ? 'text-amber-700'
                            : 'text-ink-muted'
                      }`}
                    >
                      {item.currentState}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">{item.activeImplementation}</td>
                    <td className="px-4 py-3 text-ink-secondary">{item.targetStack}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Centralized Graph Schema */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">03. Centralized Entity Types</h2>
          <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-canvas text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Code</th>
                  <th className="px-4 py-2.5 font-medium">Canvas Shape</th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {ENTITY_TYPES.map((type) => {
                  const def = ENTITY_TYPE_REGISTRY[type];
                  return (
                    <tr key={type}>
                      <td className="px-4 py-2.5 font-medium text-ink whitespace-nowrap">
                        {def.label}
                        <span className="ml-2 font-mono text-[10px] text-ink-muted">
                          {def.type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink-secondary">{def.shortCode}</td>
                      <td className="px-4 py-2.5 font-mono text-ink-secondary">{def.shape}</td>
                      <td className="px-4 py-2.5 text-ink-secondary">{def.description}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Allowed Relationship Matrix */}
        <section className="space-y-3 pb-6">
          <h2 className="text-sm font-semibold text-ink">04. Centralized Relationship Rules</h2>
          <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-canvas text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">Relationship</th>
                  <th className="px-4 py-2.5 font-medium">Allowed Sources</th>
                  <th className="px-4 py-2.5 font-medium">Allowed Targets</th>
                  <th className="px-4 py-2.5 font-medium">Line Style</th>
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
                      <td className="px-4 py-2.5 font-mono text-ink-muted">{def.lineStyle}</td>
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
