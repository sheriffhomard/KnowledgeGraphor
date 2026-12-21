import { useState } from 'react';
import { Bookmark, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import {
  GRAPH_VIEW_MODES,
  GRAPH_VIEW_REGISTRY,
  type GraphViewMode,
  type SavedGraphViewRecord,
} from '../../../shared/graphViews';
import { Button } from '../ui/Button';
import { KG_LAYOUT_OPTIONS, type KgLayoutName } from './graphStyles';

interface GraphToolbarProps {
  viewMode: GraphViewMode;
  onChangeViewMode: (mode: GraphViewMode) => void;
  search: string;
  onSearchChange: (value: string) => void;
  layoutName: KgLayoutName;
  onLayoutChange: (layout: KgLayoutName) => void;
  savedViews: SavedGraphViewRecord[];
  onSaveView: (name: string, description: string) => Promise<void>;
  onLoadSavedView: (view: SavedGraphViewRecord) => void;
  onDeleteSavedView: (id: string) => void;
  onOpenCreateNode: () => void;
  onReconcile: () => void;
}

export function GraphToolbar({
  viewMode,
  onChangeViewMode,
  search,
  onSearchChange,
  layoutName,
  onLayoutChange,
  savedViews,
  onSaveView,
  onLoadSavedView,
  onDeleteSavedView,
  onOpenCreateNode,
  onReconcile,
}: GraphToolbarProps) {
  const [viewsOpen, setViewsOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    try {
      await onSaveView(newName.trim(), newDesc.trim());
      setNewName('');
      setNewDesc('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="shrink-0 border-b border-hairline bg-surface">
      {/* Row 1: 7 Specialized Graph Views */}
      <div className="flex items-center justify-between gap-4 border-b border-hairline px-4">
        <div
          role="tablist"
          className="flex items-center gap-1 overflow-x-auto"
          aria-label="Specialized graph views"
        >
          {GRAPH_VIEW_MODES.map((mode) => {
            const def = GRAPH_VIEW_REGISTRY[mode];
            const active = viewMode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeViewMode(mode)}
                title={def.description}
                className={`border-b-2 px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-accent text-ink'
                    : 'border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {def.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 py-1.5 shrink-0">
          <div className="relative">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setViewsOpen((prev) => !prev)}
              aria-expanded={viewsOpen}
            >
              <Bookmark className="h-3.5 w-3.5" />
              Saved Views ({savedViews.length})
            </Button>

            {viewsOpen && (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-72 rounded-lg border border-hairline bg-surface p-3 shadow-lg space-y-3">
                <form onSubmit={handleSave} className="space-y-2">
                  <p className="text-[11px] font-semibold text-ink">Save current view</p>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="View name…"
                    required
                    className="w-full rounded border border-hairline-strong bg-canvas px-2 py-1 text-xs focus:border-accent focus:bg-surface focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Optional note…"
                    className="w-full rounded border border-hairline-strong bg-canvas px-2 py-1 text-xs focus:border-accent focus:bg-surface focus:outline-none"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    className="w-full"
                    disabled={saving || !newName.trim()}
                  >
                    Save Current View
                  </Button>
                </form>

                <div className="border-t border-hairline pt-2 space-y-1 max-h-48 overflow-y-auto">
                  {savedViews.length === 0 ? (
                    <p className="py-2 text-center text-[11px] text-ink-muted">
                      No saved views yet.
                    </p>
                  ) : (
                    savedViews.map((sv) => (
                      <div
                        key={sv.id}
                        className="flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-canvas"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onLoadSavedView(sv);
                            setViewsOpen(false);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-xs font-medium text-ink">{sv.name}</p>
                          <p className="truncate font-mono text-[10px] text-ink-muted">
                            {GRAPH_VIEW_REGISTRY[sv.filters.viewMode]?.shortLabel ??
                              sv.filters.viewMode}{' '}
                            · {sv.layoutName}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedView(sv.id)}
                          className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                          aria-label={`Delete view ${sv.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <Button variant="secondary" size="sm" onClick={onReconcile} title="Sync operational data">
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </Button>
          <Button variant="primary" size="sm" onClick={onOpenCreateNode}>
            <Plus className="h-3.5 w-3.5" />
            Node
          </Button>
        </div>
      </div>

      {/* Row 2: Compact Search + Layout */}
      <div className="flex items-center gap-3 px-4 py-2">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search nodes by title, label, property, or UUID…"
            aria-label="Search graph nodes"
            className="w-full rounded-md border border-hairline-strong bg-canvas py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
          />
        </div>
        <select
          aria-label="Graph layout"
          value={layoutName}
          onChange={(e) => onLayoutChange(e.target.value as KgLayoutName)}
          className="rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
        >
          {KG_LAYOUT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <span className="hidden lg:inline text-[11px] text-ink-muted truncate">
          {GRAPH_VIEW_REGISTRY[viewMode].description}
        </span>
      </div>
    </div>
  );
}
