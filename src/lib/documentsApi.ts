import type {
  BatchUploadResponse,
  CreateCollectionInput,
  CreateDocumentTypeInput,
  DocumentCollectionRecord,
  DocumentDetailResponse,
  DocumentFormat,
  DocumentLibraryResponse,
  DocumentTypeRecord,
  ManagedDocumentRecord,
  ProcessingJobRecord,
  ProcessingStatus,
  UpdateCollectionInput,
  UpdateDocumentMetadataInput,
  UploadDocumentItemInput,
} from '../../shared/documents';
import { API_BASE_URL, ApiError } from './api';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code = 'HTTP_ERROR';
    try {
      const body = (await response.json()) as {
        error?: { message?: string; code?: string };
        detail?: string;
      };
      if (body.error?.message) message = body.error.message;
      else if (body.detail) message = body.detail;
      if (body.error?.code) code = body.error.code;
    } catch {
      // keep default error message
    }
    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as T;
}

export const documentsApi = {
  listLibrary(
    filter: {
      query?: string;
      format?: DocumentFormat;
      status?: ProcessingStatus;
      collectionId?: string;
      documentTypeId?: string;
    } = {},
  ): Promise<DocumentLibraryResponse> {
    const params = new URLSearchParams();
    if (filter.query) params.set('q', filter.query);
    if (filter.format) params.set('format', filter.format);
    if (filter.status) params.set('status', filter.status);
    if (filter.collectionId) params.set('collectionId', filter.collectionId);
    if (filter.documentTypeId) params.set('documentTypeId', filter.documentTypeId);
    const qs = params.toString();
    return requestJson<DocumentLibraryResponse>(`/library/documents${qs ? `?${qs}` : ''}`);
  },

  uploadBatch(files: UploadDocumentItemInput[]): Promise<BatchUploadResponse> {
    return requestJson<BatchUploadResponse>('/library/documents/batch', {
      method: 'POST',
      body: JSON.stringify({ files }),
    });
  },

  getDetail(documentId: string): Promise<DocumentDetailResponse> {
    return requestJson<DocumentDetailResponse>(
      `/library/documents/${encodeURIComponent(documentId)}`,
    );
  },

  updateMetadata(
    documentId: string,
    input: UpdateDocumentMetadataInput,
  ): Promise<{ document: ManagedDocumentRecord }> {
    return requestJson(`/library/documents/${encodeURIComponent(documentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  uploadVersion(
    documentId: string,
    payload: { filename: string; mimeType: string; contentBase64: string; notes?: string },
  ): Promise<{ document: ManagedDocumentRecord; job: ProcessingJobRecord }> {
    return requestJson(`/library/documents/${encodeURIComponent(documentId)}/versions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteDocument(documentId: string): Promise<{ deletedDocumentId: string; deletedFiles: number }> {
    return requestJson(`/library/documents/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
    });
  },

  reprocess(documentId: string): Promise<{ job: ProcessingJobRecord }> {
    return requestJson(`/library/documents/${encodeURIComponent(documentId)}/reprocess`, {
      method: 'POST',
    });
  },

  retryJob(jobId: string): Promise<{ job: ProcessingJobRecord }> {
    return requestJson(`/library/jobs/${encodeURIComponent(jobId)}/retry`, {
      method: 'POST',
    });
  },

  getDownloadUrl(documentId: string, versionId?: string): string {
    const base = `${API_BASE_URL}/library/documents/${encodeURIComponent(documentId)}/download`;
    return versionId ? `${base}?versionId=${encodeURIComponent(versionId)}` : base;
  },

  createCollection(
    input: CreateCollectionInput,
  ): Promise<{ collection: DocumentCollectionRecord }> {
    return requestJson('/library/collections', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateCollection(
    id: string,
    input: UpdateCollectionInput,
  ): Promise<{ collection: DocumentCollectionRecord }> {
    return requestJson(`/library/collections/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteCollection(id: string): Promise<{ deletedCollectionId: string }> {
    return requestJson(`/library/collections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  createDocumentType(
    input: CreateDocumentTypeInput,
  ): Promise<{ documentType: DocumentTypeRecord }> {
    return requestJson('/library/types', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  deleteDocumentType(id: string): Promise<{ deletedTypeId: string }> {
    return requestJson(`/library/types/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};
