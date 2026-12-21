import { useCallback, useEffect, useState } from 'react';
import { FolderPlus, Search, Upload } from 'lucide-react';
import {
  DOCUMENT_FORMAT_LABELS,
  PROCESSING_STATUSES,
  PROCESSING_STATUS_LABELS,
  SUPPORTED_DOCUMENT_FORMATS,
  type DocumentFormat,
  type DocumentLibraryResponse,
  type ProcessingStatus,
} from '../../shared/documents';
import { CollectionManagerModal } from '../components/documents/CollectionManagerModal';
import { DocumentDetailPanel } from '../components/documents/DocumentDetailPanel';
import { UploadDropzoneModal } from '../components/documents/UploadDropzoneModal';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { documentsApi } from '../lib/documentsApi';
import { formatBytes, formatShortDate } from '../lib/format';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

export function DocumentsPage() {
  const { showNotice } = useWorkspaceStore();

  const [library, setLibrary] = useState<DocumentLibraryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);

  // Filters
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'ALL' | DocumentFormat>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProcessingStatus>('ALL');
  const [collectionFilter, setCollectionFilter] = useState<string>('ALL');

  // Selection & modals
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);

  const loadLibrary = useCallback(async () => {
    try {
      const data = await documentsApi.listLibrary({
        query: query.trim() || undefined,
        format: formatFilter === 'ALL' ? undefined : formatFilter,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        collectionId: collectionFilter === 'ALL' ? undefined : collectionFilter,
      });
      setLibrary(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load document library.');
    } finally {
      setLoading(false);
    }
  }, [query, formatFilter, statusFilter, collectionFilter]);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary, refreshSignal]);

  // Poll automatically while any document is still processing
  useEffect(() => {
    if (!library) return;
    const hasActive =
      library.countsByStatus.UPLOADED +
        library.countsByStatus.QUEUED +
        library.countsByStatus.PROCESSING +
        library.countsByStatus.EXTRACTED >
      0;
    if (!hasActive) return;

    const timer = window.setInterval(() => {
      void loadLibrary();
      setRefreshSignal((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [library, loadLibrary]);

  const handleRefresh = async (message?: string) => {
    await loadLibrary();
    setRefreshSignal((prev) => prev + 1);
    if (message) showNotice('info', message);
  };

  const docs = library?.documents ?? [];
  const collections = library?.collections ?? [];
  const documentTypes = library?.documentTypes ?? [];
  const hasFiltersActive =
    query.trim().length > 0 ||
    formatFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    collectionFilter !== 'ALL';

  const typeMap = new Map(documentTypes.map((t) => [t.id, t.name]));

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-canvas">
      {/* Left Collections Rail */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-hairline bg-surface overflow-hidden">
        <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
          <span className="text-xs font-semibold text-ink-secondary">Collections</span>
          <button
            type="button"
            onClick={() => setCollectionsOpen(true)}
            className="text-[11px] font-medium text-accent hover:text-accent-hover"
          >
            Manage
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          <button
            type="button"
            onClick={() => setCollectionFilter('ALL')}
            className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors ${
              collectionFilter === 'ALL'
                ? 'bg-accent-soft font-medium text-accent'
                : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
            }`}
          >
            <span>All Documents</span>
            <span className="font-mono text-[11px] tabular-nums">{library?.totalCount ?? 0}</span>
          </button>

          {collections.map((col) => (
            <button
              key={col.id}
              type="button"
              onClick={() => setCollectionFilter(col.id)}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-left transition-colors ${
                collectionFilter === col.id
                  ? 'bg-accent-soft font-medium text-accent'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
              }`}
            >
              <span className="truncate">{col.name}</span>
            </button>
          ))}

          {collections.length === 0 && (
            <p className="px-2.5 pt-2 text-[11px] text-ink-muted">No collections created yet.</p>
          )}

          <div className="border-t border-hairline mt-4 pt-3 px-2.5 space-y-1.5">
            <p className="text-[11px] font-medium text-ink-secondary">Processing summary</p>
            {PROCESSING_STATUSES.map((st) => {
              const count = library?.countsByStatus[st] ?? 0;
              if (count === 0 && st !== 'COMPLETED' && st !== 'FAILED') return null;
              return (
                <div key={st} className="flex items-center justify-between text-[11px]">
                  <span className="text-ink-muted">{PROCESSING_STATUS_LABELS[st]}</span>
                  <span className="font-mono tabular-nums text-ink-secondary">{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Document Library */}
      <div className="flex-1 min-w-0 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-6 py-8 space-y-6">
          <PageHeader
            title="Document Library"
            description="Import, extract, version, and organize PDF, DOCX, TXT, Markdown, HTML, XLSX, CSV, and PPTX documents."
            actions={
              <>
                <Button variant="secondary" onClick={() => setCollectionsOpen(true)}>
                  <FolderPlus className="h-3.5 w-3.5" />
                  Collections
                </Button>
                <Button variant="primary" onClick={() => setUploadOpen(true)}>
                  <Upload className="h-3.5 w-3.5" />
                  Import Documents
                </Button>
              </>
            }
          />

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, filename, author, tag, or extracted text…"
                className="w-full rounded-md border border-hairline-strong bg-surface py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as 'ALL' | DocumentFormat)}
              className="rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
            >
              <option value="ALL">All formats</option>
              {SUPPORTED_DOCUMENT_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {DOCUMENT_FORMAT_LABELS[fmt]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by processing status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ProcessingStatus)}
              className="rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
            >
              <option value="ALL">All statuses</option>
              {PROCESSING_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {PROCESSING_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-lg border border-hairline bg-surface p-8 text-center text-sm text-ink-secondary">
              Loading document library…
            </div>
          ) : docs.length === 0 ? (
            <EmptyState
              title={
                hasFiltersActive
                  ? 'No documents match your filters'
                  : 'Your document library is empty'
              }
              description={
                hasFiltersActive
                  ? 'Clear your search or filter selections to view all imported documents.'
                  : 'Import one or more files via drag and drop. Original files are preserved locally with SHA-256 duplicate detection and automated text extraction.'
              }
              actions={
                hasFiltersActive ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery('');
                      setFormatFilter('ALL');
                      setStatusFilter('ALL');
                      setCollectionFilter('ALL');
                    }}
                  >
                    Reset Filters
                  </Button>
                ) : (
                  <>
                    <Button variant="primary" onClick={() => setUploadOpen(true)}>
                      <Upload className="h-3.5 w-3.5" />
                      Import First Document
                    </Button>
                    <Button variant="secondary" onClick={() => setCollectionsOpen(true)}>
                      Create Collection
                    </Button>
                  </>
                )
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
              <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-hairline bg-canvas text-ink-secondary">
                    <th className="px-4 py-2.5 font-medium">Document</th>
                    <th className="px-4 py-2.5 font-medium">Format</th>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium text-right">Size</th>
                    <th className="px-4 py-2.5 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {docs.map((doc) => {
                    const selected = selectedDocId === doc.id;
                    return (
                      <tr
                        key={doc.id}
                        onClick={() => setSelectedDocId(doc.id)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-accent-soft/70' : 'hover:bg-canvas/70'
                        }`}
                      >
                        <td className="px-4 py-3 max-w-xs">
                          <p className="truncate font-medium text-ink">{doc.userMetadata.title}</p>
                          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                            {doc.originalFilename} · v{doc.currentVersionNumber} · {doc.chunkCount}{' '}
                            chunks
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-ink-secondary uppercase whitespace-nowrap">
                          {doc.format}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">
                          {doc.documentTypeId ? (typeMap.get(doc.documentTypeId) ?? '—') : '—'}
                        </td>
                        <td
                          className={`px-4 py-3 font-medium whitespace-nowrap ${
                            doc.processingStatus === 'COMPLETED'
                              ? 'text-emerald-700'
                              : doc.processingStatus === 'FAILED'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {PROCESSING_STATUS_LABELS[doc.processingStatus]}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                          {formatBytes(doc.sizeBytes)}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-ink-muted whitespace-nowrap">
                          {formatShortDate(doc.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Contextual Document Detail Panel */}
      {selectedDocId && (
        <DocumentDetailPanel
          documentId={selectedDocId}
          collections={collections}
          documentTypes={documentTypes}
          refreshSignal={refreshSignal}
          onClose={() => setSelectedDocId(null)}
          onChanged={(msg) => handleRefresh(msg)}
          onDeleted={async () => {
            setSelectedDocId(null);
            await handleRefresh('Deleted document and preserved storage cleanup.');
          }}
          onError={(msg) => showNotice('error', msg)}
        />
      )}

      {uploadOpen && (
        <UploadDropzoneModal
          collections={collections}
          documentTypes={documentTypes}
          defaultCollectionId={collectionFilter === 'ALL' ? null : collectionFilter}
          onClose={() => setUploadOpen(false)}
          onUploaded={(summary) => handleRefresh(summary)}
        />
      )}

      {collectionsOpen && (
        <CollectionManagerModal
          collections={collections}
          documentTypes={documentTypes}
          onClose={() => setCollectionsOpen(false)}
          onChanged={(message) => handleRefresh(message)}
        />
      )}
    </div>
  );
}
