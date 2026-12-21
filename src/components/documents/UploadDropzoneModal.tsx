import { useRef, useState, type DragEvent } from 'react';
import { Upload, X } from 'lucide-react';
import {
  DOCUMENT_ALLOWED_EXTENSIONS,
  MAX_BATCH_UPLOAD_COUNT,
  MAX_DOCUMENT_SIZE_BYTES,
  type BatchUploadItemResult,
  type DocumentCollectionRecord,
  type DocumentTypeRecord,
  type UploadDocumentItemInput,
} from '../../../shared/documents';
import { fileToBase64 } from '../../lib/api';
import { documentsApi } from '../../lib/documentsApi';
import { formatBytes } from '../../lib/format';
import { Button } from '../ui/Button';

interface UploadDropzoneModalProps {
  collections: DocumentCollectionRecord[];
  documentTypes: DocumentTypeRecord[];
  defaultCollectionId?: string | null;
  onClose: () => void;
  onUploaded: (summary: string) => Promise<void>;
}

export function UploadDropzoneModal({
  collections,
  documentTypes,
  defaultCollectionId,
  onClose,
  onUploaded,
}: UploadDropzoneModalProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [selectedCollections, setSelectedCollections] = useState<Set<string>>(
    () => new Set(defaultCollectionId ? [defaultCollectionId] : []),
  );
  const [documentTypeId, setDocumentTypeId] = useState<string>('');
  const [authorsInput, setAuthorsInput] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [ocrRequested, setOcrRequested] = useState(false);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BatchUploadItemResult[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const addFiles = (incoming: FileList | File[]) => {
    setError(null);
    const list = Array.from(incoming);
    setFiles((prev) => {
      const merged = [...prev];
      for (const file of list) {
        if (merged.length >= MAX_BATCH_UPLOAD_COUNT) {
          setError(`Maximum ${MAX_BATCH_UPLOAD_COUNT} files can be imported in a single batch.`);
          break;
        }
        if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
          setError(
            `"${file.name}" exceeds the ${Math.round(MAX_DOCUMENT_SIZE_BYTES / (1024 * 1024))} MB limit.`,
          );
          continue;
        }
        merged.push(file);
      }
      return merged;
    });
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files?.length) {
      addFiles(event.dataTransfer.files);
    }
  };

  const toggleCollection = (id: string) => {
    setSelectedCollections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleUpload = async () => {
    if (files.length === 0) {
      setError('Select at least one supported file to import.');
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const authors = authorsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const tags = tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload: UploadDocumentItemInput[] = await Promise.all(
        files.map(async (file) => ({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          contentBase64: await fileToBase64(file),
          authors: authors.length > 0 ? authors : undefined,
          tags: tags.length > 0 ? tags : undefined,
          collectionIds: Array.from(selectedCollections),
          documentTypeId: documentTypeId || null,
          ocrRequested,
          allowDuplicate,
        })),
      );

      const response = await documentsApi.uploadBatch(payload);
      setResults(response.results);
      await onUploaded(
        `Imported ${response.importedCount} document(s), ${response.duplicateCount} duplicate(s), ${response.errorCount} error(s).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-lg border border-hairline bg-surface shadow-lg">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h2 id="upload-modal-title" className="text-base font-semibold text-ink">
            Import Documents
          </h2>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="rounded p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink"
            aria-label="Close upload modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[78vh] overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          {results ? (
            <div className="space-y-3">
              <p className="text-sm font-medium text-ink">Import results</p>
              <div className="divide-y divide-hairline rounded-md border border-hairline">
                {results.map((item, idx) => (
                  <div
                    key={`${item.filename}-${idx}`}
                    className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{item.filename}</p>
                      {item.error && <p className="mt-0.5 text-ink-secondary">{item.error}</p>}
                    </div>
                    <span
                      className={`font-medium whitespace-nowrap ${
                        item.status === 'imported'
                          ? 'text-emerald-700'
                          : item.status === 'duplicate'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {item.status === 'imported'
                        ? 'Queued'
                        : item.status === 'duplicate'
                          ? 'Duplicate'
                          : 'Error'}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-end pt-2">
                <Button variant="primary" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Drag and Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed px-4 py-8 text-center transition-colors ${
                  dragging
                    ? 'border-accent bg-accent-soft'
                    : 'border-hairline-strong bg-canvas hover:border-accent'
                }`}
              >
                <Upload className="h-5 w-5 text-ink-secondary" />
                <p className="mt-2 text-sm font-medium text-ink">
                  Drop files here or click to browse
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  PDF, DOCX, TXT, Markdown, HTML, XLSX, CSV, PPTX · up to 25 MB each · max{' '}
                  {MAX_BATCH_UPLOAD_COUNT} files
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={DOCUMENT_ALLOWED_EXTENSIONS.join(',')}
                  onChange={(e) => {
                    if (e.target.files) addFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              {/* Selected files list */}
              {files.length > 0 && (
                <div className="divide-y divide-hairline rounded-md border border-hairline">
                  {files.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{file.name}</p>
                        <p className="font-mono tabular-nums text-[11px] text-ink-muted">
                          {formatBytes(file.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-red-700"
                        aria-label={`Remove ${file.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Optional Metadata & Classification */}
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label
                    htmlFor="upload-doc-type"
                    className="block text-xs font-medium text-ink-secondary mb-1"
                  >
                    Document type (optional)
                  </label>
                  <select
                    id="upload-doc-type"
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
                  <label
                    htmlFor="upload-authors"
                    className="block text-xs font-medium text-ink-secondary mb-1"
                  >
                    Authors (comma-separated)
                  </label>
                  <input
                    id="upload-authors"
                    type="text"
                    value={authorsInput}
                    onChange={(e) => setAuthorsInput(e.target.value)}
                    placeholder="e.g. Jane Doe, Paul Martin"
                    className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="upload-tags"
                  className="block text-xs font-medium text-ink-secondary mb-1"
                >
                  Tags (comma-separated)
                </label>
                <input
                  id="upload-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="e.g. legal, 2026, compliance"
                  className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>

              {collections.length > 0 && (
                <div>
                  <span className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Assign to collections
                  </span>
                  <div className="flex flex-wrap gap-3">
                    {collections.map((col) => (
                      <label
                        key={col.id}
                        className="flex cursor-pointer items-center gap-1.5 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={selectedCollections.has(col.id)}
                          onChange={() => toggleCollection(col.id)}
                          className="h-3.5 w-3.5 rounded border-hairline-strong accent-accent"
                        />
                        <span className="text-ink">{col.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2 border-t border-hairline pt-3 text-xs text-ink-secondary">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowDuplicate}
                    onChange={(e) => setAllowDuplicate(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-hairline-strong accent-accent"
                  />
                  <span>Allow duplicate files (bypass SHA-256 duplicate detection)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={ocrRequested}
                    onChange={(e) => setOcrRequested(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-hairline-strong accent-accent"
                  />
                  <span>
                    Request OCR for scanned PDFs (optional worker flag — OCR engine not installed
                    yet)
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-hairline pt-4">
                <Button variant="secondary" disabled={uploading} onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={uploading || files.length === 0}
                  onClick={handleUpload}
                >
                  {uploading
                    ? 'Uploading…'
                    : `Import ${files.length > 0 ? files.length : ''} ${files.length === 1 ? 'File' : 'Files'}`}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
