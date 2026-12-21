import { useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import {
  DOCUMENT_ALLOWED_EXTENSIONS,
  DOCUMENT_FORMAT_LABELS,
  PROCESSING_STATUS_LABELS,
  type DocumentCollectionRecord,
  type DocumentDetailResponse,
  type DocumentTypeRecord,
} from '../../../shared/documents';
import { fileToBase64 } from '../../lib/api';
import { documentsApi } from '../../lib/documentsApi';
import { formatBytes, formatDateTime, formatShortUuid } from '../../lib/format';
import { Button } from '../ui/Button';

interface DocumentDetailPanelProps {
  documentId: string;
  collections: DocumentCollectionRecord[];
  documentTypes: DocumentTypeRecord[];
  refreshSignal: number;
  onClose: () => void;
  onChanged: (message: string) => Promise<void>;
  onDeleted: () => Promise<void>;
  onError: (message: string) => void;
}

type DetailTab = 'preview' | 'metadata' | 'versions' | 'processing';

export function DocumentDetailPanel({
  documentId,
  collections,
  documentTypes,
  refreshSignal,
  onClose,
  onChanged,
  onDeleted,
  onError,
}: DocumentDetailPanelProps) {
  const [detail, setDetail] = useState<DocumentDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DetailTab>('preview');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedRefLabel, setSelectedRefLabel] = useState<string | null>(null);

  // Editable user metadata state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [authorsText, setAuthorsText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [languageOverride, setLanguageOverride] = useState('');
  const [documentTypeId, setDocumentTypeId] = useState('');
  const [selectedCollectionIds, setSelectedCollectionIds] = useState<Set<string>>(new Set());
  const [customFieldsText, setCustomFieldsText] = useState('');

  const versionFileRef = useRef<HTMLInputElement | null>(null);

  const loadDetail = async () => {
    try {
      const data = await documentsApi.getDetail(documentId);
      setDetail(data);
      const doc = data.document;
      setTitle(doc.userMetadata.title);
      setDescription(doc.userMetadata.description);
      setAuthorsText(doc.userMetadata.authors.join(', '));
      setTagsText(doc.userMetadata.tags.join(', '));
      setLanguageOverride(doc.userMetadata.languageOverride ?? '');
      setDocumentTypeId(doc.documentTypeId ?? '');
      setSelectedCollectionIds(new Set(doc.collectionIds));
      setCustomFieldsText(
        Object.entries(doc.userMetadata.customFields)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n'),
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load document details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setConfirmDelete(false);
    setSelectedRefLabel(null);
    void loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, refreshSignal]);

  const handleSaveMetadata = async () => {
    if (!title.trim()) {
      onError('Title cannot be empty.');
      return;
    }
    const customFields: Record<string, string> = {};
    for (const line of customFieldsText.split('\n')) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k) customFields[k] = v;
      }
    }

    setBusy(true);
    try {
      await documentsApi.updateMetadata(documentId, {
        title: title.trim(),
        description: description.trim(),
        authors: authorsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        tags: tagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        languageOverride: languageOverride.trim() || null,
        documentTypeId: documentTypeId || null,
        collectionIds: Array.from(selectedCollectionIds),
        customFields,
      });
      await onChanged('Saved document metadata.');
      await loadDetail();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save metadata.');
    } finally {
      setBusy(false);
    }
  };

  const handleReprocess = async () => {
    setBusy(true);
    try {
      await documentsApi.reprocess(documentId);
      await onChanged('Queued document for reprocessing.');
      await loadDetail();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to queue reprocessing.');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setBusy(true);
    try {
      await documentsApi.retryJob(jobId);
      await onChanged('Retried extraction job.');
      await loadDetail();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to retry job.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadVersion = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const contentBase64 = await fileToBase64(file);
      await documentsApi.uploadVersion(documentId, {
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        contentBase64,
        notes: `Uploaded ${file.name}`,
      });
      await onChanged(`Uploaded new version from "${file.name}".`);
      await loadDetail();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to upload new version.');
    } finally {
      setBusy(false);
      if (versionFileRef.current) versionFileRef.current.value = '';
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await documentsApi.deleteDocument(documentId);
      await onDeleted();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete document.');
      setBusy(false);
    }
  };

  const toggleCollection = (id: string) => {
    setSelectedCollectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (loading && !detail) {
    return (
      <aside className="flex w-full max-w-2xl shrink-0 flex-col border-l border-hairline bg-surface p-6">
        <p className="text-xs text-ink-secondary">Loading document details…</p>
      </aside>
    );
  }

  if (!detail) return null;

  const { document: doc, versions, chunks, jobs, extractedText } = detail;
  const visibleChunks = selectedRefLabel
    ? chunks.filter((c) => c.referenceLabel === selectedRefLabel || c.heading === selectedRefLabel)
    : chunks;

  const statusTone =
    doc.processingStatus === 'COMPLETED'
      ? 'text-emerald-700'
      : doc.processingStatus === 'FAILED'
        ? 'text-red-700'
        : 'text-amber-700';

  return (
    <aside className="flex w-full lg:w-[540px] xl:w-[600px] shrink-0 flex-col border-l border-hairline bg-surface overflow-hidden">
      <input
        ref={versionFileRef}
        type="file"
        accept={DOCUMENT_ALLOWED_EXTENSIONS.join(',')}
        onChange={(e) => handleUploadVersion(e.target.files?.[0] ?? null)}
        className="hidden"
      />

      {/* Panel Header */}
      <div className="shrink-0 border-b border-hairline px-5 py-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-ink-muted">
              {DOCUMENT_FORMAT_LABELS[doc.format]} · v{doc.currentVersionNumber} ·{' '}
              <span className={`font-medium ${statusTone}`}>
                {PROCESSING_STATUS_LABELS[doc.processingStatus]}
              </span>
            </p>
            <h2 className="mt-0.5 truncate text-base font-semibold text-ink">
              {doc.userMetadata.title}
            </h2>
            <p className="truncate font-mono text-[11px] text-ink-muted">
              {doc.originalFilename} · {formatBytes(doc.sizeBytes)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
            aria-label="Close document panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={documentsApi.getDownloadUrl(doc.id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle"
          >
            <Download className="h-3.5 w-3.5" />
            Download Original
          </a>
          <Button variant="secondary" size="sm" disabled={busy} onClick={handleReprocess}>
            <RefreshCw className="h-3.5 w-3.5" />
            Reprocess
          </Button>
          {confirmDelete ? (
            <div className="flex items-center gap-1.5 ml-auto">
              <Button variant="danger" size="sm" disabled={busy} onClick={handleDelete}>
                Confirm Delete
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex shrink-0 items-center gap-5 border-b border-hairline px-5 text-xs font-medium overflow-x-auto">
        {(
          [
            { id: 'preview', label: `Preview (${chunks.length})` },
            { id: 'metadata', label: 'Metadata' },
            { id: 'versions', label: `Versions (${versions.length})` },
            { id: 'processing', label: `Jobs (${jobs.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 py-2.5 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === tab.id
                ? 'border-accent text-ink'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {activeTab === 'preview' && (
          <div className="space-y-5">
            {doc.extractedMetadata.ocrRequired && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                This PDF appears to contain minimal embedded text (likely scanned). OCR is tracked
                as a separate optional capability and is not enabled in this runtime.
              </div>
            )}

            {doc.processingStatus === 'FAILED' && jobs[0]?.lastError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                Extraction error: {jobs[0].lastError}
              </div>
            )}

            {/* Document Structure outline */}
            {doc.structure.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-ink-secondary">
                    Document Structure ({doc.structure.length})
                  </p>
                  {selectedRefLabel && (
                    <button
                      type="button"
                      onClick={() => setSelectedRefLabel(null)}
                      className="text-[11px] font-medium text-accent hover:text-accent-hover"
                    >
                      Show all chunks
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {doc.structure.slice(0, 24).map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() =>
                        setSelectedRefLabel((prev) => (prev === sec.label ? null : sec.label))
                      }
                      className={`rounded border px-2 py-1 text-[11px] transition-colors ${
                        selectedRefLabel === sec.label
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-hairline bg-canvas text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {sec.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Chunks */}
            {visibleChunks.length > 0 ? (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-ink-secondary">
                  Extracted Chunks ({visibleChunks.length})
                </p>
                {visibleChunks.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-md border border-hairline bg-canvas p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="font-medium text-ink-secondary">{chunk.referenceLabel}</span>
                      <span className="font-mono tabular-nums">
                        {chunk.wordCount} words · {formatShortUuid(chunk.id)}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-ink">
                      {chunk.text}
                    </pre>
                  </div>
                ))}
              </div>
            ) : extractedText ? (
              <pre className="whitespace-pre-wrap break-words rounded-md border border-hairline bg-canvas p-3 font-sans text-xs leading-relaxed text-ink">
                {extractedText}
              </pre>
            ) : (
              <p className="text-xs text-ink-muted">
                {doc.processingStatus === 'QUEUED' || doc.processingStatus === 'PROCESSING'
                  ? 'Extraction is currently running…'
                  : 'No readable text content was extracted from this file.'}
              </p>
            )}
          </div>
        )}

        {activeTab === 'metadata' && (
          <div className="space-y-6">
            {/* Layer 1: User-Provided Metadata */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-ink">User-Provided Metadata (Editable)</h3>
              <div>
                <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                    Document type
                  </label>
                  <select
                    value={documentTypeId}
                    onChange={(e) => setDocumentTypeId(e.target.value)}
                    className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="">Unclassified</option>
                    {documentTypes.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                    Language override
                  </label>
                  <input
                    type="text"
                    value={languageOverride}
                    onChange={(e) => setLanguageOverride(e.target.value)}
                    placeholder={`Auto (${doc.extractedMetadata.detectedLanguage})`}
                    className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                    Authors (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={authorsText}
                    onChange={(e) => setAuthorsText(e.target.value)}
                    className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              </div>
              {collections.length > 0 && (
                <div>
                  <span className="block text-[11px] font-medium text-ink-secondary mb-1.5">
                    Collections
                  </span>
                  <div className="flex flex-wrap gap-3">
                    {collections.map((col) => (
                      <label
                        key={col.id}
                        className="flex cursor-pointer items-center gap-1.5 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={selectedCollectionIds.has(col.id)}
                          onChange={() => toggleCollection(col.id)}
                          className="h-3.5 w-3.5 rounded border-hairline-strong accent-accent"
                        />
                        <span className="text-ink">{col.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Custom fields (key: value per line)
                </label>
                <textarea
                  rows={3}
                  value={customFieldsText}
                  onChange={(e) => setCustomFieldsText(e.target.value)}
                  className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex justify-end">
                <Button variant="primary" size="sm" disabled={busy} onClick={handleSaveMetadata}>
                  Save Metadata
                </Button>
              </div>
            </section>

            {/* Layer 2: Extracted Metadata */}
            <section className="border-t border-hairline pt-4 space-y-2">
              <h3 className="text-xs font-semibold text-ink">
                Extracted Metadata (Read-only from parser)
              </h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <div>
                  <dt className="text-ink-muted">Adapter</dt>
                  <dd className="font-mono text-ink">{doc.extractedMetadata.extractionAdapter}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Detected language</dt>
                  <dd className="font-mono text-ink">
                    {doc.extractedMetadata.detectedLanguage} (
                    {Math.round(doc.extractedMetadata.languageConfidence * 100)}%)
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Words / Chars</dt>
                  <dd className="font-mono tabular-nums text-ink">
                    {doc.extractedMetadata.wordCount} / {doc.extractedMetadata.charCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">SHA-256</dt>
                  <dd className="font-mono text-[11px] text-ink break-all">
                    {doc.sha256.slice(0, 20)}…
                  </dd>
                </div>
                {doc.extractedMetadata.pageCount !== null && (
                  <div>
                    <dt className="text-ink-muted">Pages</dt>
                    <dd className="font-mono tabular-nums text-ink">
                      {doc.extractedMetadata.pageCount}
                    </dd>
                  </div>
                )}
                {doc.extractedMetadata.slideCount !== null && (
                  <div>
                    <dt className="text-ink-muted">Slides</dt>
                    <dd className="font-mono tabular-nums text-ink">
                      {doc.extractedMetadata.slideCount}
                    </dd>
                  </div>
                )}
                {doc.extractedMetadata.sheetCount !== null && (
                  <div>
                    <dt className="text-ink-muted">Sheets / Rows</dt>
                    <dd className="font-mono tabular-nums text-ink">
                      {doc.extractedMetadata.sheetCount} / {doc.extractedMetadata.rowCount ?? 0}
                    </dd>
                  </div>
                )}
                {doc.extractedMetadata.title && (
                  <div className="col-span-2">
                    <dt className="text-ink-muted">Embedded title</dt>
                    <dd className="text-ink">{doc.extractedMetadata.title}</dd>
                  </div>
                )}
                {doc.extractedMetadata.author && (
                  <div className="col-span-2">
                    <dt className="text-ink-muted">Embedded author</dt>
                    <dd className="text-ink">{doc.extractedMetadata.author}</dd>
                  </div>
                )}
              </dl>
            </section>

            {/* Layer 3: AI-Generated Metadata */}
            <section className="border-t border-hairline pt-4 space-y-1.5">
              <h3 className="text-xs font-semibold text-ink">AI-Generated Metadata</h3>
              <p className="text-xs text-ink-muted">
                Status: <span className="font-medium text-ink-secondary">Not run</span> ·{' '}
                {doc.aiMetadata.notes}
              </p>
            </section>
          </div>
        )}

        {activeTab === 'versions' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-ink-secondary">
                Original files are preserved across every version.
              </p>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => versionFileRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload New Version
              </Button>
            </div>
            <div className="divide-y divide-hairline rounded-md border border-hairline">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      v{ver.versionNumber} · {ver.originalFilename}
                      {ver.id === doc.currentVersionId && (
                        <span className="ml-2 text-[10px] font-normal text-accent">Current</span>
                      )}
                    </p>
                    <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                      {formatBytes(ver.sizeBytes)} · sha256:{ver.sha256.slice(0, 12)} ·{' '}
                      {formatDateTime(ver.uploadedAt)}
                    </p>
                  </div>
                  <a
                    href={documentsApi.getDownloadUrl(doc.id, ver.id)}
                    className="rounded p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                    title="Download this version"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'processing' && (
          <div className="space-y-3">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="rounded-md border border-hairline bg-canvas p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-medium text-ink">
                    {PROCESSING_STATUS_LABELS[job.status]}
                  </span>
                  <span className="font-mono tabular-nums text-ink-muted">
                    {job.progressPercent}% · attempt {job.attempts}/{job.maxAttempts}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-hairline">
                  <div
                    className={`h-full transition-[width] duration-200 ${
                      job.status === 'FAILED' ? 'bg-red-600' : 'bg-accent'
                    }`}
                    style={{ width: `${job.progressPercent}%` }}
                  />
                </div>
                <p className="text-ink-secondary">{job.currentStep}</p>
                {job.lastError && <p className="text-red-700">{job.lastError}</p>}
                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span className="font-mono truncate" title={job.idempotencyKey}>
                    key: {job.idempotencyKey}
                  </span>
                  {job.status === 'FAILED' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleRetryJob(job.id)}
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
