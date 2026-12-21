import { useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import type { DocumentCollectionRecord, DocumentTypeRecord } from '../../../shared/documents';
import { documentsApi } from '../../lib/documentsApi';
import { Button } from '../ui/Button';

interface CollectionManagerModalProps {
  collections: DocumentCollectionRecord[];
  documentTypes: DocumentTypeRecord[];
  onClose: () => void;
  onChanged: (message: string) => Promise<void>;
}

export function CollectionManagerModal({
  collections,
  documentTypes,
  onClose,
  onChanged,
}: CollectionManagerModalProps) {
  const [tab, setTab] = useState<'collections' | 'types'>('collections');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setError(null);
    setBusy(true);
    try {
      if (tab === 'collections') {
        await documentsApi.createCollection({
          name: name.trim(),
          description: description.trim(),
        });
        await onChanged(`Created collection "${name.trim()}".`);
      } else {
        await documentsApi.createDocumentType({
          name: name.trim(),
          description: description.trim(),
        });
        await onChanged(`Created document type "${name.trim()}".`);
      }
      setName('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCollection = async (col: DocumentCollectionRecord) => {
    setError(null);
    setBusy(true);
    try {
      await documentsApi.deleteCollection(col.id);
      await onChanged(`Deleted collection "${col.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete collection.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteType = async (type: DocumentTypeRecord) => {
    setError(null);
    setBusy(true);
    try {
      await documentsApi.deleteDocumentType(type.id);
      await onChanged(`Deleted document type "${type.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete document type.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="collections-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-hairline bg-surface shadow-lg">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h2 id="collections-modal-title" className="text-base font-semibold text-ink">
            Organize Collections & Types
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex border-b border-hairline px-5 text-xs font-medium gap-5">
          <button
            type="button"
            onClick={() => {
              setTab('collections');
              setError(null);
            }}
            className={`border-b-2 py-2.5 transition-colors ${
              tab === 'collections'
                ? 'border-accent text-ink'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            Collections ({collections.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('types');
              setError(null);
            }}
            className={`border-b-2 py-2.5 transition-colors ${
              tab === 'types'
                ? 'border-accent text-ink'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            Document Types ({documentTypes.length})
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <form
            onSubmit={handleCreate}
            className="space-y-2.5 rounded-md border border-hairline bg-canvas p-3"
          >
            <p className="text-xs font-medium text-ink">
              {tab === 'collections' ? 'New collection' : 'New document type'}
            </p>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tab === 'collections' ? 'e.g. Board Governance' : 'e.g. Meeting Minutes'}
              className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
            />
            <div className="flex justify-end">
              <Button variant="primary" size="sm" type="submit" disabled={busy || !name.trim()}>
                Create
              </Button>
            </div>
          </form>

          {tab === 'collections' ? (
            collections.length === 0 ? (
              <p className="text-xs text-ink-muted text-center py-4">No collections created yet.</p>
            ) : (
              <div className="divide-y divide-hairline rounded-md border border-hairline">
                {collections.map((col) => (
                  <div
                    key={col.id}
                    className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{col.name}</p>
                      {col.description && (
                        <p className="mt-0.5 text-ink-muted">{col.description}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteCollection(col)}
                      className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                      aria-label={`Delete collection ${col.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="divide-y divide-hairline rounded-md border border-hairline">
              {documentTypes.map((type) => (
                <div
                  key={type.id}
                  className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      {type.name}
                      {type.isSystem && (
                        <span className="ml-2 text-[10px] font-normal text-ink-muted">
                          Built-in
                        </span>
                      )}
                    </p>
                    {type.description && (
                      <p className="mt-0.5 text-ink-muted">{type.description}</p>
                    )}
                  </div>
                  {!type.isSystem && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteType(type)}
                      className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                      aria-label={`Delete document type ${type.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
