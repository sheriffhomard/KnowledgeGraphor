import { useEffect, type ReactNode } from 'react';
import {
  FileText,
  GitFork,
  LayoutDashboard,
  Link2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ENTITY_TYPE_REGISTRY, type EntityRecord } from '../../shared/schema';
import { useInvalidateKnowledgeData } from '../hooks/useKnowledgeQueries';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { EntryModal } from './EntryModal';
import { Button } from './ui/Button';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/graph', label: 'Graph Explorer', icon: GitFork },
  { to: '/documents', label: 'Documents', icon: FileText },
  { to: '/ai', label: 'Knowledge AI', icon: Sparkles },
  { to: '/relations', label: 'Relations', icon: Link2 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function getPageBreadcrumb(pathname: string): string {
  const match = NAV_ITEMS.find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to),
  );
  return match?.label ?? 'KnowledgeGraphor';
}

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const invalidate = useInvalidateKnowledgeData();

  const {
    navSidebarOpen,
    setNavSidebarOpen,
    notice,
    clearNotice,
    showNotice,
    entryModalOpen,
    entryModalInitialType,
    openEntryModal,
    closeEntryModal,
    setSelectedEdgeId,
    setSelectedNodeId,
  } = useWorkspaceStore();

  useEffect(() => {
    if (!notice || notice.kind === 'error') return;
    const timer = window.setTimeout(() => clearNotice(), 4500);
    return () => window.clearTimeout(timer);
  }, [notice, clearNotice]);

  const handleCreated = async (entity: EntityRecord) => {
    closeEntryModal();
    await invalidate();
    showNotice('info', `Created ${ENTITY_TYPE_REGISTRY[entity.type].label}: "${entity.title}"`);
    setSelectedEdgeId(null);
    setSelectedNodeId(entity.id);
    navigate('/graph');
  };

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-ink">
      {/* Persistent Left App Sidebar */}
      <aside
        className={`flex shrink-0 flex-col border-r border-hairline bg-surface transition-[width] duration-150 ${
          navSidebarOpen ? 'w-56' : 'w-14'
        }`}
        aria-label="Workspace navigation"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-hairline px-3.5">
          {navSidebarOpen ? (
            <NavLink to="/" className="flex items-center gap-2 min-w-0 whitespace-nowrap shrink-0">
              <img
                src="/src/assets/images/knowledgegraphor_logo_1798368803023.jpg"
                alt="KnowledgeGraphor logo"
                referrerPolicy="no-referrer"
                className="h-7 w-7 shrink-0 rounded-md border border-hairline object-cover"
              />
              <span
                className="truncate text-[15px] font-bold tracking-tight text-ink"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                KnowledgeGraphor
              </span>
            </NavLink>
          ) : (
            <NavLink
              to="/"
              className="mx-auto flex items-center justify-center"
              aria-label="KnowledgeGraphor Home"
            >
              <img
                src="/src/assets/images/knowledgegraphor_logo_1798368803023.jpg"
                alt="KnowledgeGraphor logo"
                referrerPolicy="no-referrer"
                className="h-7 w-7 rounded-md border border-hairline object-cover"
              />
            </NavLink>
          )}
          {navSidebarOpen && (
            <button
              type="button"
              onClick={() => setNavSidebarOpen(false)}
              className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {!navSidebarOpen && (
            <button
              type="button"
              onClick={() => setNavSidebarOpen(true)}
              className="mb-2 flex w-full items-center justify-center rounded-md p-2 text-ink-muted hover:bg-surface-subtle hover:text-ink"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={navSidebarOpen ? undefined : item.label}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-accent-soft text-accent'
                      : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                  } ${navSidebarOpen ? '' : 'justify-center px-2'}`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {navSidebarOpen && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-6 border-b border-hairline bg-surface px-5">
          <div className="flex items-center gap-2 min-w-0 text-sm">
            <span className="text-ink-muted whitespace-nowrap shrink-0">KnowledgeGraphor</span>
            <span className="text-ink-muted" aria-hidden="true">
              /
            </span>
            <span className="font-semibold text-ink truncate">
              {getPageBreadcrumb(location.pathname)}
            </span>
          </div>
          <Button variant="primary" size="sm" onClick={() => openEntryModal('DOCUMENT')}>
            <Plus className="h-3.5 w-3.5" />
            Add Entry
          </Button>
        </header>

        {/* Inline Dismissible Notice */}
        {notice && (
          <div
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`flex shrink-0 items-center justify-between gap-4 border-b px-5 py-2 text-xs ${
              notice.kind === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-blue-200 bg-accent-soft text-blue-950'
            }`}
          >
            <span>{notice.message}</span>
            <button
              type="button"
              onClick={clearNotice}
              className="rounded p-0.5 opacity-70 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="flex flex-1 min-h-0 overflow-hidden">{children}</main>
      </div>

      {entryModalOpen && (
        <EntryModal
          initialType={entryModalInitialType}
          onClose={closeEntryModal}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
}
