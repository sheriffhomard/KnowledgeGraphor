import type {
  CreateKgNodeInput,
  CreateKgRelationshipInput,
  KgEdgeStatus,
  KgGraphResponse,
  KgNeighborhoodResponse,
  KgNodeLabel,
  KgNodeRecord,
  KgOrigin,
  KgOutboxEventRecord,
  KgPathResponse,
  KgReconciliationReport,
  KgRelationshipRecord,
  KgRelationshipType,
  KgStatusResponse,
  KgSyncLogRecord,
  KgSyncStatus,
  UpdateKgNodeInput,
  UpdateKgRelationshipInput,
} from '../../shared/graphSchema';
import type {
  CreateSavedGraphViewInput,
  GraphFacetsResponse,
  GraphViewDefinition,
  GraphViewMode,
  NodeDetailsResponse,
  SavedGraphViewRecord,
} from '../../shared/graphViews';
import { API_BASE_URL, ApiError } from './api';

async function requestKg<T>(path: string, init?: RequestInit): Promise<T> {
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
      // Keep default HTTP error message
    }
    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as T;
}

export interface KgGraphQueryFilter {
  viewMode?: GraphViewMode;
  labels?: KgNodeLabel[];
  relationshipTypes?: KgRelationshipType[];
  origins?: KgOrigin[];
  statuses?: KgEdgeStatus[];
  minConfidence?: number;
  authorId?: string | null;
  documentTypeId?: string | null;
  focusNodeId?: string | null;
  depth?: number;
  query?: string;
  limit?: number;
  offset?: number;
}

export const kgApi = {
  getStatus(): Promise<KgStatusResponse> {
    return requestKg<KgStatusResponse>('/kg/status');
  },

  getFacets(): Promise<GraphFacetsResponse> {
    return requestKg<GraphFacetsResponse>('/kg/facets');
  },

  getViews(): Promise<{
    specializedViews: Record<GraphViewMode, GraphViewDefinition>;
    savedViews: SavedGraphViewRecord[];
  }> {
    return requestKg('/kg/views');
  },

  saveView(input: CreateSavedGraphViewInput): Promise<{ view: SavedGraphViewRecord }> {
    return requestKg('/kg/views', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  deleteView(id: string): Promise<{ deletedViewId: string }> {
    return requestKg(`/kg/views/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  getGraph(filter: KgGraphQueryFilter = {}): Promise<KgGraphResponse> {
    const params = new URLSearchParams();
    if (filter.viewMode) params.set('viewMode', filter.viewMode);
    if (filter.labels?.length) params.set('labels', filter.labels.join(','));
    if (filter.relationshipTypes?.length)
      params.set('relationshipTypes', filter.relationshipTypes.join(','));
    if (filter.origins?.length) params.set('origins', filter.origins.join(','));
    if (filter.statuses?.length) params.set('statuses', filter.statuses.join(','));
    if (filter.minConfidence !== undefined && filter.minConfidence > 0) {
      params.set('minConfidence', String(filter.minConfidence));
    }
    if (filter.authorId) params.set('authorId', filter.authorId);
    if (filter.documentTypeId) params.set('documentTypeId', filter.documentTypeId);
    if (filter.focusNodeId) params.set('focusNodeId', filter.focusNodeId);
    if (filter.depth) params.set('depth', String(filter.depth));
    if (filter.query?.trim()) params.set('q', filter.query.trim());
    if (filter.limit) params.set('limit', String(filter.limit));
    if (filter.offset !== undefined && filter.offset > 0)
      params.set('offset', String(filter.offset));
    const qs = params.toString();
    return requestKg<KgGraphResponse>(`/kg/graph${qs ? `?${qs}` : ''}`);
  },

  getNodeDetails(id: string): Promise<NodeDetailsResponse> {
    return requestKg<NodeDetailsResponse>(`/kg/nodes/${encodeURIComponent(id)}/details`);
  },

  createNode(input: CreateKgNodeInput): Promise<{ node: KgNodeRecord }> {
    return requestKg('/kg/nodes', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateNode(id: string, input: UpdateKgNodeInput): Promise<{ node: KgNodeRecord }> {
    return requestKg(`/kg/nodes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteNode(
    id: string,
    force = false,
  ): Promise<{ deletedNodeId: string; deletedEdgeCount: number }> {
    return requestKg(`/kg/nodes/${encodeURIComponent(id)}?force=${force ? 'true' : 'false'}`, {
      method: 'DELETE',
    });
  },

  createRelationship(
    input: CreateKgRelationshipInput,
  ): Promise<{ relationship: KgRelationshipRecord }> {
    return requestKg('/kg/relationships', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateRelationship(
    id: string,
    input: UpdateKgRelationshipInput,
  ): Promise<{ relationship: KgRelationshipRecord }> {
    return requestKg(`/kg/relationships/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteRelationship(id: string): Promise<{ deletedRelationshipId: string }> {
    return requestKg(`/kg/relationships/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getNeighborhood(
    nodeId: string,
    options: {
      depth?: number;
      direction?: 'in' | 'out' | 'both';
      relationshipTypes?: KgRelationshipType[];
      minConfidence?: number;
    } = {},
  ): Promise<KgNeighborhoodResponse> {
    const params = new URLSearchParams();
    if (options.depth) params.set('depth', String(options.depth));
    if (options.direction) params.set('direction', options.direction);
    if (options.relationshipTypes?.length) {
      params.set('relationshipTypes', options.relationshipTypes.join(','));
    }
    if (options.minConfidence && options.minConfidence > 0) {
      params.set('minConfidence', String(options.minConfidence));
    }
    return requestKg(`/kg/nodes/${encodeURIComponent(nodeId)}/neighborhood?${params.toString()}`);
  },

  findPaths(
    sourceId: string,
    targetId: string,
    maxDepth = 5,
    relationshipTypes?: KgRelationshipType[],
  ): Promise<KgPathResponse> {
    const params = new URLSearchParams({
      sourceId,
      targetId,
      maxDepth: String(maxDepth),
    });
    if (relationshipTypes?.length) {
      params.set('relationshipTypes', relationshipTypes.join(','));
    }
    return requestKg(`/kg/paths?${params.toString()}`);
  },

  listOutbox(
    status?: KgSyncStatus,
  ): Promise<{ events: KgOutboxEventRecord[]; logs: KgSyncLogRecord[] }> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return requestKg(`/kg/outbox${qs}`);
  },

  processOutbox(): Promise<{ processed: number; failed: number; remainingPending: number }> {
    return requestKg('/kg/outbox/process', { method: 'POST' });
  },

  retryOutboxEvent(id: string): Promise<{ event: KgOutboxEventRecord }> {
    return requestKg(`/kg/outbox/${encodeURIComponent(id)}/retry`, { method: 'POST' });
  },

  reconcile(): Promise<KgReconciliationReport> {
    return requestKg('/kg/reconcile', { method: 'POST' });
  },
};
