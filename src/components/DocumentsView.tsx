import { useMemo, useRef, useState } from 'react';
import { Download, GitFork, Search, Trash2, Upload } from 'lucide-react';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  type EntityRecord,
} from '../../shared/schema';
import { api, fileToBase64 } from '../lib/api';
import { formatBytes, formatShortDate, formatShortUuid } from '../lib/format';

interface DocumentsViewProps {
  entities: EntityRecord[];
  loading: boolean;
  onOpenAddDocument: () => void;
  onInspectInGraph: (entityId: string) => void;
  onDataChanged: (message?: string) => Promise<void>;
  onError: (message: string) => void;
}

export function DocumentsView({
  entities,
  loading,
  onOpenAddDocument,
  onInspectInGraph,
  onDataChanged,
  onError,
}: DocumentsViewProps) {
  const [query, setQuery] = useState('');
  const [uploadingForId, setUploadingForId] = useState<string | null>(null);
  const [pendingUploadId, setPendingUploadId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const documents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entities
      .filter((entity) => entity.type === 'DOCUMENT')
      .filter((doc) => {
        if (!q) return true;
        return (
          doc.title.toLowerCase().includes(q) ||
          doc.description.toLowerCase().includes(q) ||
          doc.id.toLowerCase().includes(q) ||
          (doc.file?.originalFilename.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [entities, query]);

  const triggerUpload = (docId: string) => {
    setPendingUploadId(docId);
    fileInputRef.current?.click();
  };

  const handleFileChosen = async (file: File | null) => {
    const targetId = pendingUploadId;
    setPendingUploadId(null);
    if (!targetId || !file) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      onError(`File exceeds ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
      return;
    }

    setUploadingForId(targetId);
    try {
      const contentBase64 = await fileToBase64(file);
      await api.uploadDocumentFile(targetId, {
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        contentBase64,
      });
      await onDataChanged(`Uploaded "${file.name}"`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to upload file.');
    } finally {
      setUploadingForId(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (doc: EntityRecord) => {
    try {
      await api.deleteEntity(doc.id);
      await onDataChanged(`Deleted document "${doc.title}"`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-canvas">
      <input
        ref={fileInputRef}
        type="file"
        accept={ALLOWED_UPLOAD_EXTENSIONS.join(',')}
        onChange={(e) => handleFileChosen(e.target.files?.[0] ?? null)}
        className="hidden"
      />

      <div className="mx-auto max-w-6xl px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
          <div>
            <h1 className="text-xl font-semibold text-ink">Documents</h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Operational document records with local filesystem attachments and checksum tracking.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search documents or files…"
                className="w-60 rounded-md border border-hairline-strong bg-surface py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onOpenAddDocument}
              className="rounded-md bg-accent px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
            >
              Add Document
            </button>
          </div>
        </div>

        {loading ? (
          <div className="rounded-lg border border-hairline bg-surface p-8 text-center text-sm text-ink-secondary">
            Loading documents…
          </div>
        ) : documents.length === 0 ? (
          <div className="rounded-lg border border-hairline bg-surface px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-ink">
              {query.trim() ? 'No matching documents' : 'No documents registered yet'}
            </h2>
            <p className="mt-1.5 text-sm text-ink-secondary">
              {query.trim()
                ? 'Try clearing your search filter.'
                : 'Add a document record and optionally attach a local file stored under data/files.'}
            </p>
            {!query.trim() && (
              <button
                type="button"
                onClick={onOpenAddDocument}
                className="mt-5 rounded-md bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover transition-colors"
              >
                Add First Document
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-hairline bg-canvas text-ink-secondary">
                  <th className="px-4 py-2.5 font-medium">Document</th>
                  <th className="px-4 py-2.5 font-medium">UUID</th>
                  <th className="px-4 py-2.5 font-medium">Attached File</th>
                  <th className="px-4 py-2.5 font-medium text-right">Size</th>
                  <th className="px-4 py-2.5 font-medium">Scope</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-canvas/70 transition-colors">
                    <td className="px-4 py-3 max-w-xs">
                      <button
                        type="button"
                        onClick={() => onInspectInGraph(doc.id)}
                        className="text-left font-medium text-ink hover:text-accent"
                      >
                        {doc.title}
                      </button>
                      {doc.description && (
                        <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                          {doc.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink-muted whitespace-nowrap">
                      {formatShortUuid(doc.id)}
                    </td>
                    <td className="px-4 py-3">
                      {doc.file ? (
                        <div>
                          <p className="truncate max-w-[200px] text-ink">
                            {doc.file.originalFilename}
                          </p>
                          <p className="font-mono text-[10px] text-ink-muted">
                            sha256:{doc.file.sha256.slice(0, 10)}
                          </p>
                        </div>
                      ) : (
                        <span className="text-ink-muted">No file attached</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                      {doc.file ? formatBytes(doc.file.sizeBytes) : '—'}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">
                      {doc.isDemo ? 'Demo fixture' : 'User record'}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-ink-muted whitespace-nowrap">
                      {formatShortDate(doc.updatedAt)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onInspectInGraph(doc.id)}
                          className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-accent"
                          title="View in Graph"
                          aria-label={`View ${doc.title} in Graph`}
                        >
                          <GitFork className="h-3.5 w-3.5" />
                        </button>
                        {doc.file ? (
                          <a
                            href={api.getDocumentDownloadUrl(doc.id)}
                            className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                            title="Download file"
                            aria-label={`Download ${doc.file.originalFilename}`}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled={uploadingForId === doc.id}
                            onClick={() => triggerUpload(doc.id)}
                            className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink disabled:opacity-40"
                            title="Attach file"
                            aria-label={`Attach file to ${doc.title}`}
                          >
                            <Upload className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          className="rounded p-1.5 text-ink-muted hover:bg-red-50 hover:text-red-700"
                          title="Delete document"
                          aria-label={`Delete ${doc.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
