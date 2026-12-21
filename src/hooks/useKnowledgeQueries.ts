import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export const queryKeys = {
  graph: (includeDemo: boolean) => ['graph', includeDemo] as const,
  health: ['health'] as const,
  readiness: ['readiness'] as const,
  architecture: ['architecture'] as const,
  outbox: ['outbox'] as const,
};

export function useGraphQuery(includeDemo: boolean) {
  return useQuery({
    queryKey: queryKeys.graph(includeDemo),
    queryFn: () => api.getGraph(includeDemo),
  });
}

export function useHealthQuery() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: () => api.getHealth(),
  });
}

export function useReadinessQuery() {
  return useQuery({
    queryKey: queryKeys.readiness,
    queryFn: () => api.getReadiness(),
  });
}

export function useArchitectureQuery() {
  return useQuery({
    queryKey: queryKeys.architecture,
    queryFn: () => api.getArchitecture(),
  });
}

export function useInvalidateKnowledgeData() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['graph'] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.architecture }),
      queryClient.invalidateQueries({ queryKey: queryKeys.readiness }),
      queryClient.invalidateQueries({ queryKey: queryKeys.outbox }),
    ]);
  };
}
