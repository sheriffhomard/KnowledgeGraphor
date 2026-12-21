import { create } from 'zustand';
import {
  ENTITY_TYPES,
  RELATIONSHIP_TYPES,
  type EntityType,
  type RelationshipType,
} from '../../shared/schema';
import type { GraphLayoutName } from '../components/GraphCanvas';

export interface NoticeBanner {
  kind: 'info' | 'error';
  message: string;
}

interface WorkspaceState {
  navSidebarOpen: boolean;
  filterSidebarOpen: boolean;
  includeDemo: boolean;
  searchQuery: string;
  enabledEntityTypes: Set<EntityType>;
  enabledRelTypes: Set<RelationshipType>;
  layoutName: GraphLayoutName;
  fitSignal: number;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  entryModalOpen: boolean;
  entryModalInitialType: EntityType;
  notice: NoticeBanner | null;

  setNavSidebarOpen: (open: boolean) => void;
  setFilterSidebarOpen: (open: boolean) => void;
  setIncludeDemo: (include: boolean) => void;
  setSearchQuery: (query: string) => void;
  toggleEntityType: (type: EntityType) => void;
  resetEntityTypes: () => void;
  toggleRelType: (type: RelationshipType) => void;
  resetRelTypes: () => void;
  setLayoutName: (layout: GraphLayoutName) => void;
  triggerFit: () => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedEdgeId: (id: string | null) => void;
  openEntryModal: (initialType?: EntityType) => void;
  closeEntryModal: () => void;
  showNotice: (kind: 'info' | 'error', message: string) => void;
  clearNotice: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  navSidebarOpen: true,
  filterSidebarOpen: true,
  includeDemo: true,
  searchQuery: '',
  enabledEntityTypes: new Set(ENTITY_TYPES),
  enabledRelTypes: new Set(RELATIONSHIP_TYPES),
  layoutName: 'cose',
  fitSignal: 0,
  selectedNodeId: null,
  selectedEdgeId: null,
  entryModalOpen: false,
  entryModalInitialType: 'DOCUMENT',
  notice: null,

  setNavSidebarOpen: (open) => set({ navSidebarOpen: open }),
  setFilterSidebarOpen: (open) => set({ filterSidebarOpen: open }),
  setIncludeDemo: (include) => set({ includeDemo: include }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  toggleEntityType: (type) =>
    set((state) => {
      const next = new Set(state.enabledEntityTypes);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return { enabledEntityTypes: next };
    }),
  resetEntityTypes: () => set({ enabledEntityTypes: new Set(ENTITY_TYPES) }),
  toggleRelType: (type) =>
    set((state) => {
      const next = new Set(state.enabledRelTypes);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return { enabledRelTypes: next };
    }),
  resetRelTypes: () => set({ enabledRelTypes: new Set(RELATIONSHIP_TYPES) }),
  setLayoutName: (layout) => set({ layoutName: layout }),
  triggerFit: () => set((state) => ({ fitSignal: state.fitSignal + 1 })),
  setSelectedNodeId: (id) => set({ selectedNodeId: id }),
  setSelectedEdgeId: (id) => set({ selectedEdgeId: id }),
  openEntryModal: (initialType = 'DOCUMENT') =>
    set({ entryModalOpen: true, entryModalInitialType: initialType }),
  closeEntryModal: () => set({ entryModalOpen: false }),
  showNotice: (kind, message) => set({ notice: { kind, message } }),
  clearNotice: () => set({ notice: null }),
}));
