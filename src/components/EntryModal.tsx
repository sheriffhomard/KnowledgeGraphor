import { useRef, useState, type FormEvent } from 'react';
import { Plus, Trash2, Upload, X } from 'lucide-react';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  ENTITY_TYPES,
  ENTITY_TYPE_REGISTRY,
  MAX_UPLOAD_BYTES,
  type EntityRecord,
  type EntityType,
} from '../../shared/schema';
import { api, fileToBase64 } from '../lib/api';
import { formatBytes } from '../lib/format';

interface EntryModalProps {
  initialType?: EntityType;
  onClose: () => void;
  onCreated: (entity: EntityRecord) => void;
}

interface MetadataDraft {
  id: number;
  key: string;
  value: string;
}

export function EntryModal({ initialType = 'DOCUMENT', onClose, onCreated }: EntryModalProps) {
  const [type, setType] = useState<EntityType>(initialType);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [metadataRows, setMetadataRows] = useState<MetadataDraft[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextRowId = useRef(1);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleAddMeta = () => {
    setMetadataRows((prev) => [...prev, { id: nextRowId.current++, key: '', value: '' }]);
  };

  const handleRemoveMeta = (id: number) => {
    setMetadataRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleMetaChange = (id: number, field: 'key' | 'value', val: string) => {
    setMetadataRows((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: val } : row)));
  };

  const handleFilePick = (file: File | null) => {
    setError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(`File exceeds the ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      const stripped = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();
      if (stripped) setTitle(stripped);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('A title is required.');
      return;
    }

    const metadata: Record<string, string> = {};
    for (const row of metadataRows) {
      const k = row.key.trim();
      if (k) {
        metadata[k] = row.value.trim();
      }
    }

    setSubmitting(true);
    try {
      let created = await api.createEntity({
        type,
        title: title.trim(),
        description: description.trim(),
        metadata,
      });

      if (type === 'DOCUMENT' && selectedFile) {
        const contentBase64 = await fileToBase64(selectedFile);
        created = await api.uploadDocumentFile(created.id, {
          filename: selectedFile.name,
          mimeType: selectedFile.type || 'application/octet-stream',
          contentBase64,
        });
      }

      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create entry.');
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-hairline bg-surface shadow-lg">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h2 id="entry-modal-title" className="text-base font-semibold text-ink">
            Add Knowledge Entry
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink transition-colors"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[80vh] overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="entry-type"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Entity type
            </label>
            <select
              id="entry-type"
              value={type}
              onChange={(e) => {
                const nextType = e.target.value as EntityType;
                setType(nextType);
                if (nextType !== 'DOCUMENT') setSelectedFile(null);
              }}
              className="w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            >
              {ENTITY_TYPES.map((entityType) => (
                <option key={entityType} value={entityType}>
                  {ENTITY_TYPE_REGISTRY[entityType].label} —{' '}
                  {ENTITY_TYPE_REGISTRY[entityType].shortCode}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-ink-muted">{ENTITY_TYPE_REGISTRY[type].description}</p>
          </div>

          <div>
            <label
              htmlFor="entry-title"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Title
            </label>
            <input
              id="entry-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === 'DOCUMENT'
                  ? 'e.g. Information Security Policy'
                  : type === 'ORGANIZATION'
                    ? 'e.g. Acme Legal Department'
                    : type === 'CONCEPT'
                      ? 'e.g. Zero Trust Architecture'
                      : 'Enter name or title'
              }
              className="w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="entry-description"
              className="block text-xs font-medium text-ink-secondary mb-1.5"
            >
              Description
            </label>
            <textarea
              id="entry-description"
              rows={3}
              maxLength={4000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summary, context, or operational notes"
              className="w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none"
            />
          </div>

          {type === 'DOCUMENT' && (
            <div>
              <span className="block text-xs font-medium text-ink-secondary mb-1.5">
                Attach source file (optional)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept={ALLOWED_UPLOAD_EXTENSIONS.join(',')}
                onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              {selectedFile ? (
                <div className="flex items-center justify-between rounded-md border border-hairline bg-canvas px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{selectedFile.name}</p>
                    <p className="text-xs text-ink-muted font-mono tabular-nums">
                      {formatBytes(selectedFile.size)} · Stored under data/files
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    className="ml-3 rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                    aria-label="Remove selected file"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-hairline-strong bg-canvas px-3 py-3 text-xs font-medium text-ink-secondary hover:border-accent hover:text-accent transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Choose file ({ALLOWED_UPLOAD_EXTENSIONS.slice(0, 6).join(', ')}…)
                </button>
              )}
              <p className="mt-1 text-xs text-ink-muted">
                Max 10 MB. Stored locally with a UUID storage key and SHA-256 checksum.
              </p>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-ink-secondary">Metadata attributes</span>
              <button
                type="button"
                onClick={handleAddMeta}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover whitespace-nowrap shrink-0"
              >
                <Plus className="h-3 w-3" />
                Add attribute
              </button>
            </div>
            {metadataRows.length === 0 ? (
              <p className="text-xs text-ink-muted">No custom attributes added.</p>
            ) : (
              <div className="space-y-2">
                {metadataRows.map((row) => (
                  <div key={row.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Key"
                      value={row.key}
                      onChange={(e) => handleMetaChange(row.id, 'key', e.target.value)}
                      className="w-2/5 rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Value"
                      value={row.value}
                      onChange={(e) => handleMetaChange(row.id, 'value', e.target.value)}
                      className="flex-1 rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveMeta(row.id)}
                      className="rounded p-1.5 text-ink-muted hover:bg-red-50 hover:text-red-700"
                      aria-label="Remove metadata attribute"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-hairline-strong bg-surface px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-subtle transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {submitting ? 'Saving…' : 'Create Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
