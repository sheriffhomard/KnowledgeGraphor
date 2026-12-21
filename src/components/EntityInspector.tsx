import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, Download, Link2, Pencil, Trash2, Upload, X } from 'lucide-react';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  ENTITY_TYPE_REGISTRY,
  MAX_UPLOAD_BYTES,
  RELATIONSHIP_TYPE_REGISTRY,
  getAllowedRelationshipTypes,
  type EntityRecord,
  type RelationshipRecord,
  type RelationshipType,
} from '../../shared/schema';
import { api, fileToBase64 } from '../lib/api';
import { formatBytes, formatDateTime, formatShortUuid } from '../lib/format';

interface EntityInspectorProps {
  allNodes: EntityRecord[];
  allEdges: RelationshipRecord[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onDataChanged: (message?: string) => Promise<void>;
  onError: (message: string) => void;
}

export function EntityInspector({
  allNodes,
  allEdges,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  onDataChanged,
  onError,
}: EntityInspectorProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editMetaText, setEditMetaText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Add Relationship form state
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [relTargetId, setRelTargetId] = useState('');
  const [relType, setRelType] = useState<RelationshipType>('RELATED_TO');
  const [relNotes, setRelNotes] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedNode = useMemo(
    () => allNodes.find((n) => n.id === selectedNodeId) ?? null,
    [allNodes, selectedNodeId],
  );
  const selectedEdge = useMemo(
    () => allEdges.find((e) => e.id === selectedEdgeId) ?? null,
    [allEdges, selectedEdgeId],
  );

  // Reset transient states when selection changes
  useEffect(() => {
    setIsEditing(false);
    setConfirmDelete(false);
    setShowLinkForm(false);
    setRelTargetId('');
    setRelNotes('');
    setCopiedId(false);
  }, [selectedNodeId, selectedEdgeId]);

  const nodeMap = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);

  const outgoingEdges = useMemo(
    () => (selectedNode ? allEdges.filter((e) => e.sourceId === selectedNode.id) : []),
    [allEdges, selectedNode],
  );
  const incomingEdges = useMemo(
    () => (selectedNode ? allEdges.filter((e) => e.targetId === selectedNode.id) : []),
    [allEdges, selectedNode],
  );

  const candidateTargets = useMemo(
    () => (selectedNode ? allNodes.filter((n) => n.id !== selectedNode.id) : []),
    [allNodes, selectedNode],
  );

  const selectedTargetEntity = relTargetId ? (nodeMap.get(relTargetId) ?? null) : null;

  const allowedRelDefs = useMemo(() => {
    if (!selectedNode) return [];
    return getAllowedRelationshipTypes(selectedNode.type, selectedTargetEntity?.type);
  }, [selectedNode, selectedTargetEntity]);

  useEffect(() => {
    if (allowedRelDefs.length === 0) return;
    if (!allowedRelDefs.some((d) => d.type === relType)) {
      setRelType(allowedRelDefs[0].type);
    }
  }, [allowedRelDefs, relType]);

  const handleCopyUuid = async (uuid: string) => {
    try {
      await navigator.clipboard.writeText(uuid);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1500);
    } catch {
      onError('Clipboard access was denied.');
    }
  };

  const startEdit = () => {
    if (!selectedNode) return;
    setEditTitle(selectedNode.title);
    setEditDescription(selectedNode.description);
    setEditMetaText(
      Object.entries(selectedNode.metadata)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n'),
    );
    setIsEditing(true);
    setConfirmDelete(false);
  };

  const handleSaveEdit = async () => {
    if (!selectedNode) return;
    if (!editTitle.trim()) {
      onError('Title cannot be empty.');
      return;
    }

    const metadata: Record<string, string> = {};
    for (const line of editMetaText.split('\n')) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        if (key) metadata[key] = val;
      }
    }

    setBusy(true);
    try {
      await api.updateEntity(selectedNode.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        metadata,
      });
      setIsEditing(false);
      await onDataChanged(`Updated "${editTitle.trim()}"`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update entity.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEntity = async () => {
    if (!selectedNode) return;
    setBusy(true);
    try {
      const title = selectedNode.title;
      await api.deleteEntity(selectedNode.id);
      onSelectNode(null);
      await onDataChanged(`Deleted "${title}"`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete entity.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFile = async (file: File | null) => {
    if (!selectedNode || !file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      onError(`File exceeds ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB limit.`);
      return;
    }
    setBusy(true);
    try {
      const contentBase64 = await fileToBase64(file);
      await api.uploadDocumentFile(selectedNode.id, {
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        contentBase64,
      });
      await onDataChanged(`Stored "${file.name}" in local filesystem storage`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to upload file.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveFile = async () => {
    if (!selectedNode?.file) return;
    setBusy(true);
    try {
      await api.removeDocumentFile(selectedNode.id);
      await onDataChanged('Removed attached document file');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to remove attached file.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRelationship = async () => {
    if (!selectedNode || !relTargetId) {
      onError('Select a target entity to link.');
      return;
    }
    setBusy(true);
    try {
      await api.createRelationship({
        type: relType,
        sourceId: selectedNode.id,
        targetId: relTargetId,
        notes: relNotes.trim(),
      });
      setShowLinkForm(false);
      setRelTargetId('');
      setRelNotes('');
      await onDataChanged(`Linked ${relType} relationship`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create relationship.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRelationship = async (relationshipId: string) => {
    setBusy(true);
    try {
      await api.deleteRelationship(relationshipId);
      if (selectedEdgeId === relationshipId) onSelectEdge(null);
      await onDataChanged('Removed relationship');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to remove relationship.');
    } finally {
      setBusy(false);
    }
  };

  if (!selectedNode && !selectedEdge) {
    return (
      <aside className="hidden lg:flex w-80 shrink-0 flex-col border-l border-hairline bg-surface">
        <div className="border-b border-hairline px-5 py-3.5">
          <h2 className="text-xs font-semibold text-ink-secondary">Inspector</h2>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <p className="text-sm font-medium text-ink">Select a node or edge</p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            Click any entity or relationship on the canvas to inspect its metadata, traverse
            connections, manage attached files, or edit properties.
          </p>
        </div>
      </aside>
    );
  }

  // Edge Inspector
  if (selectedEdge && !selectedNode) {
    const def = RELATIONSHIP_TYPE_REGISTRY[selectedEdge.type];
    const source = nodeMap.get(selectedEdge.sourceId);
    const target = nodeMap.get(selectedEdge.targetId);
    return (
      <aside className="flex w-80 shrink-0 flex-col border-l border-hairline bg-surface overflow-hidden">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
          <span className="text-xs font-semibold text-ink-secondary">Relationship</span>
          <button
            type="button"
            onClick={() => onSelectEdge(null)}
            className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <div>
            <p className="text-xs text-ink-muted">
              {def.label} · {selectedEdge.isDemo ? 'Isolated demo fixture' : 'User record'}
            </p>
            <h3 className="mt-1 text-base font-semibold font-mono text-ink">{selectedEdge.type}</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{def.description}</p>
          </div>

          <div className="space-y-2 border-t border-hairline pt-4">
            <p className="text-xs font-medium text-ink-secondary">Direction</p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => source && onSelectNode(source.id)}
                className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-left hover:border-accent transition-colors"
              >
                <p className="text-xs text-ink-muted">
                  Source · {source ? ENTITY_TYPE_REGISTRY[source.type].label : 'Unknown'}
                </p>
                <p className="truncate text-sm font-medium text-ink">
                  {source?.title ?? selectedEdge.sourceId}
                </p>
              </button>
              <div className="flex items-center gap-2 px-2 text-xs font-mono text-ink-muted">
                <ArrowRight className="h-3.5 w-3.5" />
                {selectedEdge.type}
              </div>
              <button
                type="button"
                onClick={() => target && onSelectNode(target.id)}
                className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-left hover:border-accent transition-colors"
              >
                <p className="text-xs text-ink-muted">
                  Target · {target ? ENTITY_TYPE_REGISTRY[target.type].label : 'Unknown'}
                </p>
                <p className="truncate text-sm font-medium text-ink">
                  {target?.title ?? selectedEdge.targetId}
                </p>
              </button>
            </div>
          </div>

          {selectedEdge.notes && (
            <div className="border-t border-hairline pt-4">
              <p className="text-xs font-medium text-ink-secondary mb-1">Notes</p>
              <p className="text-xs leading-relaxed text-ink">{selectedEdge.notes}</p>
            </div>
          )}

          <div className="border-t border-hairline pt-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">UUID</span>
              <button
                type="button"
                onClick={() => handleCopyUuid(selectedEdge.id)}
                className="inline-flex items-center gap-1 font-mono text-ink-secondary hover:text-ink"
              >
                {formatShortUuid(selectedEdge.id)}
                {copiedId ? (
                  <Check className="h-3 w-3 text-emerald-700" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">Created</span>
              <span className="font-mono tabular-nums text-ink-secondary">
                {formatDateTime(selectedEdge.createdAt)}
              </span>
            </div>
          </div>

          <div className="border-t border-hairline pt-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleDeleteRelationship(selectedEdge.id)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-red-200 bg-surface px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Relationship
            </button>
          </div>
        </div>
      </aside>
    );
  }

  // Node Inspector
  const node = selectedNode!;
  const typeDef = ENTITY_TYPE_REGISTRY[node.type];
  const metaEntries = Object.entries(node.metadata);

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-hairline bg-surface overflow-hidden">
      <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
        <span className="text-xs font-semibold text-ink-secondary">{typeDef.label}</span>
        <button
          type="button"
          onClick={() => onSelectNode(null)}
          className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
          aria-label="Close inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* Header / Edit mode */}
        {isEditing ? (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="edit-title"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                Title
              </label>
              <input
                id="edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="edit-desc"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                Description
              </label>
              <textarea
                id="edit-desc"
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="edit-meta"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                Metadata (key: value per line)
              </label>
              <textarea
                id="edit-meta"
                rows={4}
                value={editMetaText}
                onChange={(e) => setEditMetaText(e.target.value)}
                className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveEdit}
                className="flex-1 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
              >
                Save Changes
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setIsEditing(false)}
                className="rounded-md border border-hairline-strong px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div>
            <p className="text-xs text-ink-muted">
              {typeDef.shortCode} · {node.isDemo ? 'Isolated demo fixture' : 'User record'}
            </p>
            <h3 className="mt-1 text-base font-semibold leading-snug text-ink">{node.title}</h3>
            {node.description && (
              <p className="mt-2 text-xs leading-relaxed text-ink-secondary">{node.description}</p>
            )}

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={startEdit}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setShowLinkForm((v) => !v)}
                disabled={candidateTargets.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle disabled:opacity-40 transition-colors"
              >
                <Link2 className="h-3 w-3" />
                Link
              </button>
            </div>
          </div>
        )}

        {/* Quick Link Relationship Form */}
        {showLinkForm && !isEditing && (
          <div className="rounded-md border border-hairline bg-canvas p-3 space-y-2.5">
            <p className="text-xs font-medium text-ink">Link outgoing relationship</p>
            <select
              value={relTargetId}
              onChange={(e) => setRelTargetId(e.target.value)}
              className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
            >
              <option value="">Select target entity…</option>
              {candidateTargets.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.title} ({ENTITY_TYPE_REGISTRY[candidate.type].label})
                </option>
              ))}
            </select>
            <select
              value={relType}
              onChange={(e) => setRelType(e.target.value as RelationshipType)}
              className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            >
              {allowedRelDefs.map((def) => (
                <option key={def.type} value={def.type}>
                  {def.type} ({def.label})
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Optional notes"
              value={relNotes}
              onChange={(e) => setRelNotes(e.target.value)}
              className="w-full rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy || !relTargetId}
                onClick={handleCreateRelationship}
                className="flex-1 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                Create Link
              </button>
              <button
                type="button"
                onClick={() => setShowLinkForm(false)}
                className="rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink-secondary"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Local Filesystem Document File Section */}
        {node.type === 'DOCUMENT' && (
          <div className="border-t border-hairline pt-4 space-y-2.5">
            <p className="text-xs font-medium text-ink-secondary">Stored file</p>
            <input
              ref={fileInputRef}
              type="file"
              accept={ALLOWED_UPLOAD_EXTENSIONS.join(',')}
              onChange={(e) => handleUploadFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            {node.file ? (
              <div className="rounded-md border border-hairline bg-canvas p-3 space-y-2">
                <p className="truncate text-xs font-medium text-ink">
                  {node.file.originalFilename}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {formatBytes(node.file.sizeBytes)} · SHA-256 {node.file.sha256.slice(0, 12)}…
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <a
                    href={api.getDocumentDownloadUrl(node.id)}
                    className="inline-flex items-center gap-1 rounded border border-hairline-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-subtle"
                  >
                    <Download className="h-3 w-3" />
                    Download
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded border border-hairline-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRemoveFile}
                    className="ml-auto rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                    aria-label="Remove attached file"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-hairline-strong bg-canvas px-3 py-2.5 text-xs font-medium text-ink-secondary hover:border-accent hover:text-accent transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                Attach document file
              </button>
            )}
          </div>
        )}

        {/* Metadata Table */}
        <div className="border-t border-hairline pt-4">
          <p className="text-xs font-medium text-ink-secondary mb-2">Attributes</p>
          {metaEntries.length === 0 ? (
            <p className="text-xs text-ink-muted">No custom attributes defined.</p>
          ) : (
            <dl className="space-y-1.5 text-xs">
              {metaEntries.map(([key, value]) => (
                <div key={key} className="flex items-start justify-between gap-3">
                  <dt className="text-ink-muted shrink-0">{key}</dt>
                  <dd className="text-right text-ink break-words">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {/* Connected Relationships */}
        <div className="border-t border-hairline pt-4 space-y-3">
          <p className="text-xs font-medium text-ink-secondary tabular-nums">
            Connections ({outgoingEdges.length + incomingEdges.length})
          </p>

          {outgoingEdges.length === 0 && incomingEdges.length === 0 ? (
            <p className="text-xs text-ink-muted">No relationships linked yet.</p>
          ) : (
            <div className="space-y-2">
              {outgoingEdges.map((edge) => {
                const target = nodeMap.get(edge.targetId);
                return (
                  <div
                    key={edge.id}
                    className="group flex items-start justify-between gap-2 rounded-md border border-hairline bg-canvas px-2.5 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => target && onSelectNode(target.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="font-mono text-[10px] text-ink-muted">{edge.type} →</p>
                      <p className="truncate text-xs font-medium text-ink group-hover:text-accent">
                        {target?.title ?? edge.targetId}
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteRelationship(edge.id)}
                      className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                      aria-label={`Remove ${edge.type} relationship`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}

              {incomingEdges.map((edge) => {
                const source = nodeMap.get(edge.sourceId);
                return (
                  <div
                    key={edge.id}
                    className="group flex items-start justify-between gap-2 rounded-md border border-hairline bg-canvas px-2.5 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => source && onSelectNode(source.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="font-mono text-[10px] text-ink-muted">← {edge.type}</p>
                      <p className="truncate text-xs font-medium text-ink group-hover:text-accent">
                        {source?.title ?? edge.sourceId}
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteRelationship(edge.id)}
                      className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                      aria-label={`Remove ${edge.type} relationship`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* System Record Info */}
        <div className="border-t border-hairline pt-4 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">UUID</span>
            <button
              type="button"
              onClick={() => handleCopyUuid(node.id)}
              className="inline-flex items-center gap-1 font-mono text-ink-secondary hover:text-ink"
              title={node.id}
            >
              {formatShortUuid(node.id)}
              {copiedId ? (
                <Check className="h-3 w-3 text-emerald-700" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">Updated</span>
            <span className="font-mono tabular-nums text-ink-secondary">
              {formatDateTime(node.updatedAt)}
            </span>
          </div>
        </div>

        {/* Delete with inline confirmation */}
        <div className="border-t border-hairline pt-4">
          {confirmDelete ? (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 space-y-2">
              <p className="text-xs text-red-900">
                Delete this entity and its {outgoingEdges.length + incomingEdges.length} connected
                relationships?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteEntity}
                  className="flex-1 rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-60"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-md border border-red-200 bg-surface px-3 py-1.5 text-xs font-medium text-red-800"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Entity
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
