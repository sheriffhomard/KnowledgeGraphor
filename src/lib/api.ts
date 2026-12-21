import type {
  CreateEntityInput,
  CreateRelationshipInput,
  EntityRecord,
  EntityType,
  GraphPayload,
  HealthResponse,
  OutboxEventRecord,
  OutboxStatus,
  ReadinessResponse,
  RelationshipRecord,
  UpdateEntityInput,
  UploadDocumentFileInput,
  WorkspaceArchitectureSummary,
} from '../../shared/schema';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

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
      // Keep default HTTP error message when response is non-JSON.
    }
    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as T;
}

export const api = {
  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/health');
  },

  getReadiness(): Promise<ReadinessResponse> {
    return requestJson<ReadinessResponse>('/ready');
  },

  getGraph(includeDemo: boolean): Promise<GraphPayload> {
    return requestJson<GraphPayload>(`/graph?includeDemo=${includeDemo ? 'true' : 'false'}`);
  },

  getArchitecture(): Promise<WorkspaceArchitectureSummary> {
    return requestJson<WorkspaceArchitectureSummary>('/architecture');
  },

  listEntities(params: { type?: EntityType; includeDemo?: boolean; query?: string } = {}): Promise<{
    entities: EntityRecord[];
  }> {
    const search = new URLSearchParams();
    if (params.type) search.set('type', params.type);
    if (params.includeDemo !== undefined)
      search.set('includeDemo', params.includeDemo ? 'true' : 'false');
    if (params.query) search.set('q', params.query);
    return requestJson<{ entities: EntityRecord[] }>(`/entities?${search.toString()}`);
  },

  createEntity(input: CreateEntityInput): Promise<EntityRecord> {
    return requestJson<EntityRecord>('/entities', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateEntity(id: string, input: UpdateEntityInput): Promise<EntityRecord> {
    return requestJson<EntityRecord>(`/entities/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteEntity(id: string): Promise<{ deletedEntityId: string; deletedRelationshipCount: number }> {
    return requestJson(`/entities/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  uploadDocumentFile(
    documentId: string,
    fileInput: UploadDocumentFileInput,
  ): Promise<EntityRecord> {
    return requestJson<EntityRecord>(`/documents/${encodeURIComponent(documentId)}/file`, {
      method: 'POST',
      body: JSON.stringify(fileInput),
    });
  },

  removeDocumentFile(documentId: string): Promise<EntityRecord> {
    return requestJson<EntityRecord>(`/documents/${encodeURIComponent(documentId)}/file`, {
      method: 'DELETE',
    });
  },

  getDocumentDownloadUrl(documentId: string): string {
    return `${API_BASE_URL}/documents/${encodeURIComponent(documentId)}/file`;
  },

  createRelationship(input: CreateRelationshipInput): Promise<RelationshipRecord> {
    return requestJson<RelationshipRecord>('/relationships', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  deleteRelationship(id: string): Promise<{ deletedRelationshipId: string }> {
    return requestJson(`/relationships/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  listOutboxEvents(status?: OutboxStatus): Promise<{ events: OutboxEventRecord[] }> {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return requestJson<{ events: OutboxEventRecord[] }>(`/outbox${query}`);
  },

  processOutbox(): Promise<{
    processed: number;
    skippedDuplicate: number;
    failed: number;
    remainingPending: number;
  }> {
    return requestJson('/outbox/process', { method: 'POST' });
  },

  replayOutboxEvent(eventId: string): Promise<{
    event: OutboxEventRecord;
    applied: boolean;
    reason?: string;
  }> {
    return requestJson(`/outbox/${encodeURIComponent(eventId)}/replay`, {
      method: 'POST',
    });
  },

  loadDemoFixtures(): Promise<{ loadedEntities: number; loadedRelationships: number }> {
    return requestJson('/demo/load', { method: 'POST' });
  },

  clearDemoFixtures(): Promise<{ removedEntities: number; removedRelationships: number }> {
    return requestJson('/demo', { method: 'DELETE' });
  },
};

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected file'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Unexpected file reader result'));
        return;
      }
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}
