import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Clock3,
  Database,
  Factory,
  FileSignature,
  FileSpreadsheet,
  Globe,
  Handshake,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeft,
  Pin,
  PinOff,
  Receipt,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { MASTER_DATA, SIDEBAR } from '../shared/sidebar';
import { formatDateIN } from '../shared/formatters';
import { VeloraLogo } from './VeloraLogo';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Database,
  Handshake,
  Tag,
  FileSignature,
  FileSpreadsheet,
  Factory,
  Layers,
  ShieldCheck,
  Truck,
  Receipt,
  Briefcase,
  Globe,
  RotateCcw,
  BarChart3,
  Shield,
};

interface SearchResult {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  route: string;
}

interface NotificationItem {
  id: string;
  severity: string;
  title: string;
  message: string;
  route?: string | null;
  is_read: number;
  created_at: string;
}

interface AppShellProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  children: React.ReactNode;
}

const SIDEBAR_AUTO_HIDE_KEY = 'velora_sidebar_autohide';

export function AppShell({ currentRoute, onNavigate, children }: AppShellProps) {
  const {
    user,
    financialYears,
    selectedFyId,
    setSelectedFyId,
    numberMode,
    setNumberMode,
    theme,
    toggleTheme,
    can,
    logout,
    sessionWarningSeconds,
    extendSession,
    notify,
    toasts,
    dismissToast,
    version,
  } = useAuth();

  // Auto-Hide Side Menu state (defaults to Auto-Hide enabled; user can Pin/Unpin anytime)
  const [autoHide, setAutoHide] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_AUTO_HIDE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [menuFilter, setMenuFilter] = useState('');
  const hideTimerRef = useRef<number | null>(null);

  // Global search modal (Ctrl+K)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Notifications popover
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Change password modal
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // Filter side menu strictly by user permissions (deny-by-default)
  const visibleGroups = useMemo(() => {
    return SIDEBAR.map((group) => {
      const visibleSubs = group.submodules.filter((sub) => {
        if (sub.isAdminOnly && !user?.is_admin && user?.role_code !== 'SUPER_ADMIN') return false;
        return can(sub.code, 'access') || can(sub.code, 'view');
      });
      return { ...group, submodules: visibleSubs };
    }).filter((g) => g.submodules.length > 0);
  }, [can, user]);

  const activeGroup = visibleGroups.find(group =>
    group.submodules.some(item => item.route === currentRoute)
  );
  const activeSub = activeGroup?.submodules.find(item => item.route === currentRoute);

  // Accordion open groups in Side Menu
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => ({
    [activeSub?.parentCode || 'EXEC']: true,
  }));

  // Ensure active route's parent group is expanded on route change
  useEffect(() => {
    if (activeSub?.parentCode) {
      setExpandedGroups((prev) => ({ ...prev, [activeSub.parentCode]: true }));
    }
  }, [activeSub?.parentCode, currentRoute]);

  // Persist Auto-Hide preference
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_AUTO_HIDE_KEY, String(autoHide));
    } catch {
      // ignore
    }
  }, [autoHide]);

  // Cleanup hover timer on unmount
  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const isSidebarExpanded = !autoHide || hoverExpanded;

  const handleSidebarMouseEnter = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (autoHide) {
      setHoverExpanded(true);
    }
  };

  const handleSidebarMouseLeave = () => {
    if (!autoHide) return;
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setHoverExpanded(false);
    }, 180);
  };

  const toggleAutoHide = () => {
    setAutoHide((prev) => {
      const next = !prev;
      if (next) {
        setHoverExpanded(false);
      }
      return next;
    });
  };

  const toggleGroup = (code: string) => {
    setExpandedGroups((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const filteredGroups = useMemo(() => {
    const q = menuFilter.trim().toLowerCase();
    if (!q) return visibleGroups;
    return visibleGroups
      .map((g) => {
        const groupMatch = g.name.toLowerCase().includes(q);
        const matchingSubs = groupMatch
          ? g.submodules
          : g.submodules.filter((s) => (MASTER_DATA.includes(s.code) && 'master data'.includes(q)) || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q));
        return { ...g, submodules: matchingSubs };
      })
      .filter((g) => g.submodules.length > 0);
  }, [visibleGroups, menuFilter]);

  // Keyboard shortcuts: Ctrl+K (Search), Ctrl+B (Toggle Side Menu Pin/Auto-Hide), Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleAutoHide();
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setMobileMenuOpen(false);
        if (autoHide) setHoverExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [autoHide]);

  // Live search effect
  useEffect(() => {
    if (!searchOpen || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await apiGet<{ results: SearchResult[] }>('/search', { q: searchQuery.trim() });
        setSearchResults(res.results || []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery]);

  // Fetch notifications on route change (passive background request — never extends inactivity timeout)
  useEffect(() => {
    let active = true;
    apiGet<{ notifications: NotificationItem[] }>('/notifications', undefined, {
      passive: true,
      skipActivityPing: true,
    })
      .then((res) => {
        if (active) setNotifications(res.notifications || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentRoute]);

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  const markRead = async (id: string) => {
    try {
      await apiPost(`/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (id === 'all' || n.id === id ? { ...n, is_read: 1 } : n)));
    } catch {
      // ignore
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwBusy(true);
    try {
      await apiPost('/auth/change-password', { currentPassword: currPw, newPassword: newPw });
      notify('success', 'Password updated successfully.');
      setPwModalOpen(false);
      setCurrPw('');
      setNewPw('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setPwBusy(false);
    }
  };

  const [masterOpen, setMasterOpen] = useState(false);
  useEffect(() => {
    if (activeSub && MASTER_DATA.includes(activeSub.code)) setMasterOpen(true);
  }, [activeSub?.code]);

  const handleNavigateSubmodule = (route: string) => {
    onNavigate(route);
    setMobileMenuOpen(false);
    if (autoHide) {
      setHoverExpanded(false);
    }
  };

  const renderSubmenus = (group: typeof visibleGroups[number], searching = false) => {
    const renderItem = (sub: typeof group.submodules[number]) => {
    const isActive = sub.route === currentRoute;
    return (
      <button
        key={sub.code}
        type="button"
        aria-current={isActive ? 'page' : undefined}
        onClick={() => handleNavigateSubmodule(sub.route)}
        title={sub.description}
        className={`relative w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors flex items-center justify-between gap-2 ${
          isActive
            ? 'bg-[var(--velora-primary)] text-white font-bold shadow-xs'
            : 'text-[var(--velora-ink-secondary)] hover:bg-[var(--velora-primary-tint)] hover:text-[var(--velora-ink-strong)] font-medium'
        }`}
      >
        <span className="min-w-0 whitespace-normal text-left leading-4">{sub.name}</span>
      </button>
    );
    };
    if (group.code !== 'ADMIN') return group.submodules.map(renderItem);

    const masters = group.submodules.filter(item => MASTER_DATA.includes(item.code));
    const expanded = searching || masterOpen;
    return (
      <>
        {masters.length > 0 && (
          <>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setMasterOpen(open => !open)}
              disabled={searching}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-semibold hover:bg-[var(--velora-primary-tint)]"
            >
              <Database className="w-4 h-4 text-[var(--velora-ocean)]" />
              Master Data
              {expanded ? <ChevronDown className="ml-auto w-4 h-4" /> : <ChevronRight className="ml-auto w-4 h-4" />}
            </button>
            {expanded && (
              <div className="ml-3 border-l border-[var(--velora-border)] pl-1 space-y-0.5">
                {masters.map(renderItem)}
              </div>
            )}
          </>
        )}
        {group.submodules.filter(item => !MASTER_DATA.includes(item.code)).map(renderItem)}
      </>
    );
  };

  return (
    <div className="min-h-screen flex feather-canvas text-[var(--velora-ink)]">
      {/* Desktop Auto-Hide / Pinnable Left Side Menu */}
      <aside
        onMouseEnter={handleSidebarMouseEnter}
        onMouseLeave={handleSidebarMouseLeave}
        aria-label="Enterprise Module Navigation"
        className={`hidden lg:flex flex-col fixed top-0 left-0 bottom-0 z-40 no-print bg-[var(--velora-sidebar-bg)] border-r border-[var(--velora-border)] transition-[width,box-shadow] duration-200 ease-out overflow-hidden ${
          isSidebarExpanded
            ? `w-[268px] ${autoHide ? 'shadow-2xl shadow-slate-950/20' : 'shadow-xs'}`
            : 'w-14 shadow-xs'
        }`}
      >
        {/* Crisp Enterprise Top Ribbon */}
        <div className="h-[3px] w-full feather-accent-bar shrink-0" />

        {/* Sidebar Brand Header + Auto-Hide / Pin Button */}
        <div className="h-14 px-2.5 flex items-center justify-between gap-2 border-b border-[var(--velora-border)] shrink-0">
          {isSidebarExpanded ? (
            <>
              <button
                type="button"
                onClick={() => handleNavigateSubmodule('/executive/dashboard')}
                className="text-left focus:outline-none min-w-0 truncate"
              >
                <VeloraLogo size="sm" surface="light" showWordmark subtitle="Bally Jute Company Limited" />
              </button>
              <button
                type="button"
                onClick={toggleAutoHide}
                title={autoHide ? 'Pin Side Menu open (Ctrl+B)' : 'Enable Auto-Hide Side Menu (Ctrl+B)'}
                aria-label={autoHide ? 'Pin Side Menu open' : 'Enable Auto-Hide Side Menu'}
                className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                  autoHide
                    ? 'border-[var(--velora-border)] text-[var(--velora-ink-secondary)] hover:text-[var(--velora-primary)] hover:border-[var(--velora-primary)] hover:bg-[var(--velora-primary-tint)]'
                    : 'border-[var(--velora-primary)] bg-[var(--velora-primary-tint)] text-[var(--velora-primary)] dark:text-[#93C5FD]'
                }`}
              >
                {autoHide ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setHoverExpanded(true)}
              title="Hover or click to expand Velora Menu"
              className="mx-auto focus:outline-none"
            >
              <VeloraLogo size="sm" surface="light" showWordmark={false} />
            </button>
          )}
        </div>

        {/* Quick Menu Filter (Visible when Expanded) */}
        {isSidebarExpanded && (
          <div className="px-3 py-2.5 border-b border-[var(--velora-border)] shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--velora-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={menuFilter}
                onChange={(e) => setMenuFilter(e.target.value)}
                placeholder="Filter modules..."
                className="velora-input pl-9 pr-7"
              />
              {menuFilter && (
                <button
                  type="button"
                  onClick={() => setMenuFilter('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink-strong)]"
                  aria-label="Clear menu filter"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Navigation Groups & Sub-Menus */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden py-2 px-2 space-y-1 nav-scroll-clean">
          {filteredGroups.map((group) => {
            const Icon = ICON_MAP[group.icon] || LayoutDashboard;
            const isGroupActive = group.submodules.some((s) => s.route === currentRoute);
            const isOpen = Boolean(menuFilter.trim()) || Boolean(expandedGroups[group.code]);

            if (!isSidebarExpanded) {
              return (
                <button
                  key={group.code}
                  type="button"
                  onClick={() => {
                    setExpandedGroups((prev) => ({ ...prev, [group.code]: true }));
                    setHoverExpanded(true);
                  }}
                  title={group.name}
                  className={`relative w-10 h-10 mx-auto rounded-lg flex items-center justify-center transition-colors ${
                    isGroupActive
                      ? 'bg-[var(--velora-primary)] text-white shadow-xs'
                      : 'text-[var(--velora-ink-secondary)] hover:bg-[var(--velora-primary-tint)] hover:text-[var(--velora-primary)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {isGroupActive && (
                    <span className="absolute -left-2 top-2 bottom-2 w-1 rounded-r-[2px] bg-[var(--velora-ocean)]" />
                  )}
                </button>
              );
            }

            return (
              <div key={group.code} className="space-y-0.5">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.code)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                    isGroupActive
                      ? 'bg-[var(--velora-primary-tint)] text-[var(--velora-ink-strong)] border border-[var(--velora-primary)]/25'
                      : 'text-[var(--velora-ink-secondary)] hover:bg-[var(--velora-surface-alt)] hover:text-[var(--velora-ink-strong)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isGroupActive ? 'text-[var(--velora-primary)] dark:text-[#60A5FA]' : 'text-[var(--velora-ocean)]'
                      }`}
                    />
                    <span className="min-w-0 whitespace-normal text-left leading-4">{group.name}</span>
                  </span>
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--velora-ink-muted)] shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--velora-ink-muted)] shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="ml-4 pl-2.5 border-l border-[var(--velora-border)] space-y-0.5 py-0.5">
                    {renderSubmenus(group, Boolean(menuFilter.trim()))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Sidebar Footer: Auto-Hide Mode Indicator & Toggle */}
        <div className="p-2 border-t border-[var(--velora-border)] bg-[var(--velora-surface-alt)] shrink-0">
          <button
            type="button"
            onClick={toggleAutoHide}
            title={autoHide ? 'Auto-Hide Active — Click to Pin Sidebar' : 'Sidebar Pinned — Click to Enable Auto-Hide'}
            className={`w-full flex items-center ${
              isSidebarExpanded ? 'justify-between px-2.5 py-1.5' : 'justify-center py-1.5'
            } rounded-lg text-[11px] font-semibold text-[var(--velora-ink-secondary)] hover:bg-[var(--velora-primary-tint)] hover:text-[var(--velora-ink-strong)] transition-colors`}
          >
            {isSidebarExpanded ? (
              <>
                <span className="flex items-center gap-1.5 truncate">
                  {autoHide ? (
                    <Pin className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />
                  ) : (
                    <PinOff className="w-3.5 h-3.5 text-[var(--velora-primary)]" />
                  )}
                  <span>{autoHide ? 'Auto-Hide: ON' : 'Sidebar: Pinned'}</span>
                </span>
                <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-[var(--velora-surface)] border border-[var(--velora-border)] text-[var(--velora-ink-secondary)]">
                  Ctrl B
                </kbd>
              </>
            ) : autoHide ? (
              <Pin className="w-4 h-4 text-[var(--velora-ocean)]" />
            ) : (
              <PinOff className="w-4 h-4 text-[var(--velora-primary)]" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Over Side Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div
            className="fixed inset-0 velora-modal-backdrop"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[var(--velora-sidebar-bg)] border-r border-[var(--velora-border)] flex flex-col shadow-2xl">
            <div className="h-[3px] w-full feather-accent-bar shrink-0" />
            <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--velora-border)]">
              <VeloraLogo size="sm" surface="light" showWordmark subtitle="Bally Jute Company Limited" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-[var(--velora-ink-secondary)] hover:bg-[var(--velora-primary-tint)]"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-2">
              {visibleGroups.map((group) => {
                const Icon = ICON_MAP[group.icon] || LayoutDashboard;
                const isOpen = Boolean(expandedGroups[group.code]);
                return (
                  <div key={group.code} className="space-y-1">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleGroup(group.code)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-bold text-[var(--velora-ink-strong)] bg-[var(--velora-surface-alt)] border border-[var(--velora-border)]"
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 text-[var(--velora-primary)]" />
                        <span>{group.name}</span>
                      </span>
                      {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                    {isOpen && (
                      <div className="pl-3 space-y-0.5">
                        {renderSubmenus(group)}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column — Auto-shifts smoothly between 56px Auto-Hide Rail and 268px Pinned Sidebar */}
      <div
        className={`flex-1 min-w-0 flex flex-col transition-[padding-left] duration-200 ease-out ${
          autoHide ? 'lg:pl-14' : 'lg:pl-[268px]'
        }`}
      >
        {/* Clean Single-Row Sticky Header Bar */}
        <header className="sticky top-0 z-30 no-print shadow-xs">
          <div className="h-[3px] w-full feather-accent-bar" />
          <div className="bg-[var(--velora-surface)] border-b border-[var(--velora-border)] px-3 lg:px-5 h-12 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {/* Mobile Drawer Toggle */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-1.5 rounded-lg text-[var(--velora-ink-strong)] hover:bg-[var(--velora-primary-tint)] shrink-0"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              {/* Desktop Sidebar Pin / Auto-Hide Quick Toggle */}
              <button
                type="button"
                onClick={toggleAutoHide}
                title={autoHide ? 'Side Menu is in Auto-Hide mode (hover left edge). Click to Pin.' : 'Side Menu is Pinned. Click to enable Auto-Hide.'}
                className="hidden lg:inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-alt)] text-[11.5px] font-semibold text-[var(--velora-ink-strong)] hover:border-[var(--velora-primary)] hover:text-[var(--velora-primary)] shrink-0"
              >
                <PanelLeft className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />
                <span>{autoHide ? 'Auto-Hide' : 'Pinned'}</span>
              </button>

              {/* Active Module Breadcrumb */}
              <div className="flex items-center gap-2 min-w-0">
                <span className="lg:hidden">
                  <VeloraLogo size="sm" surface="light" showWordmark={false} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--velora-ink-secondary)] truncate">
                    <span className="hidden sm:inline font-semibold text-[var(--velora-ocean)]">
                      {activeGroup?.name || 'Velora'}
                    </span>
                    <span className="hidden sm:inline text-[var(--velora-border-strong)]">/</span>
                    <span className="font-bold text-[var(--velora-ink-strong)] truncate">
                      {activeSub?.name || 'Enterprise Workspace'}
                    </span>
                  </div>
                  <div className="hidden md:block text-[10.5px] font-medium text-[var(--velora-ink-muted)] truncate">
                    Bally Jute Company Limited · Single-Mill Enterprise ERP
                  </div>
                </div>
              </div>
            </div>

            {/* Utility Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-alt)] text-[11.5px] font-medium text-[var(--velora-ink-secondary)] hover:border-[var(--velora-primary)] whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-[var(--velora-primary)]" />
                <span>Search records...</span>
                <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-[var(--velora-surface)] border border-[var(--velora-border)] text-[var(--velora-ink-secondary)]">
                  Ctrl K
                </kbd>
              </button>

              {financialYears.length > 0 && (
                <select
                  aria-label="Financial Year"
                  value={selectedFyId}
                  onChange={(e) => setSelectedFyId(e.target.value)}
                  className="hidden md:block text-[11.5px] px-2 py-1 rounded-md border border-[var(--velora-border)] bg-[var(--velora-input-bg)] text-[var(--velora-ink-strong)] font-mono font-semibold"
                >
                  {financialYears.map((fy) => (
                    <option key={fy.id} value={fy.id}>
                      {fy.label}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setNumberMode(numberMode === 'standard' ? 'indian_compact' : 'standard')}
                className="px-2 py-1 rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-alt)] text-[11.5px] font-mono font-semibold text-[var(--velora-ink-strong)] hover:bg-[var(--velora-primary-tint)] whitespace-nowrap shrink-0"
                title="Toggle Indian Currency Notation (Standard vs Lakhs/Crores)"
              >
                {numberMode === 'indian_compact' ? '₹ L/Cr' : '₹ Full'}
              </button>

              {/* Notifications */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative p-1.5 rounded-lg text-[var(--velora-ink-strong)] hover:bg-[var(--velora-primary-tint)]"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-[4px] bg-[#DC2626] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-[var(--velora-surface)] border border-[var(--velora-border-strong)] rounded-xl shadow-xl z-50 overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-[var(--velora-border)] bg-[var(--velora-surface-alt)] flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--velora-ink-strong)]">Alerts &amp; Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markRead('all')}
                          className="text-[11px] text-[var(--velora-primary)] dark:text-[#60A5FA] hover:underline font-semibold"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[var(--velora-border)]">
                      {notifications.length === 0 ? (
                        <div className="p-4 text-xs text-[var(--velora-ink-muted)] text-center">No active notifications.</div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              void markRead(n.id);
                              if (n.route) onNavigate(n.route);
                              setNotifOpen(false);
                            }}
                            className={`w-full text-left p-3 hover:bg-[var(--velora-primary-tint)] ${
                              n.is_read === 0 ? 'bg-[var(--velora-cyan-tint)]' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[var(--velora-ink-strong)] truncate">{n.title}</span>
                              <span
                                className={`text-[10px] font-bold shrink-0 ${
                                  n.severity === 'High' || n.severity === 'critical'
                                    ? 'text-[var(--velora-coral)]'
                                    : n.severity === 'Warning' || n.severity === 'warning'
                                    ? 'text-[var(--velora-amber)]'
                                    : 'text-[var(--velora-ocean)]'
                                }`}
                              >
                                {n.severity}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[var(--velora-ink-secondary)] line-clamp-2">{n.message}</p>
                            <div className="mt-1 text-[10px] text-[var(--velora-ink-muted)] font-mono">{formatDateIN(n.created_at, true)}</div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                className="p-1.5 rounded-lg text-[var(--velora-ink-strong)] hover:bg-[var(--velora-primary-tint)]"
                aria-label="Toggle theme"
                title="Switch Light / Dark Mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setPwModalOpen(true)}
                className="p-1.5 rounded-lg text-[var(--velora-ink-strong)] hover:bg-[var(--velora-primary-tint)]"
                title="Change Password"
                aria-label="Change Password"
              >
                <KeyRound className="w-4 h-4" />
              </button>

              <div className="hidden xl:flex items-center gap-2 pl-2 ml-1 border-l border-[var(--velora-border)] text-xs">
                <div className="text-right leading-tight">
                  <div className="font-bold text-[var(--velora-ink-strong)] truncate max-w-[130px]">{user?.full_name}</div>
                  <div className="text-[10.5px] font-medium text-[var(--velora-ink-muted)] truncate max-w-[130px]">{user?.role_name}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void logout()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--velora-border)] text-xs font-semibold text-[var(--velora-ink-strong)] hover:bg-red-50 hover:text-red-700 hover:border-red-300 dark:hover:bg-red-950/50 dark:hover:text-red-300 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Workspace */}
        <main className="flex-1 px-3 lg:px-5 py-3.5 max-w-[1680px] w-full mx-auto">{children}</main>

        {/* Quiet Footer */}
        <footer className="px-4 lg:px-5 py-2 bg-[var(--velora-surface)] border-t border-[var(--velora-border)] text-[11px] font-medium text-[var(--velora-ink-muted)] flex flex-wrap items-center justify-between gap-2 no-print">
          <span>Velora · Bally Jute Company Limited · Single-Mill Enterprise Sales ERP</span>
          <span className="font-mono">en-IN · INR · Asia/Kolkata · v{version}</span>
        </footer>
      </div>

      {/* Global Search Modal */}
      {searchOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-start justify-center pt-20 px-4 no-print">
          <div className="w-full max-w-xl bg-[var(--velora-surface)] border border-[var(--velora-border-strong)] workspace-dialog rounded-xl shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--velora-border)]">
              <Search className="w-4 h-4 text-[var(--velora-primary)]" />
              <input
                type="text"
                autoFocus
                placeholder="Search customers, GSTIN, contracts, bales, PCSOs, invoices..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-transparent text-sm font-medium text-[var(--velora-ink-strong)] placeholder:text-[var(--velora-ink-muted)] focus:outline-none"
              />
              <button type="button" onClick={() => setSearchOpen(false)} className="text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink-strong)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[var(--velora-border)]">
              {searchLoading && <div className="p-4 text-xs text-[var(--velora-ink-muted)]">Searching authorised records...</div>}
              {!searchLoading && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                <div className="p-4 text-xs text-[var(--velora-ink-muted)]">No matching records found.</div>
              )}
              {searchResults.map((r) => (
                <button
                  key={`${r.type}-${r.id}`}
                  type="button"
                  onClick={() => {
                    onNavigate(r.route);
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-[var(--velora-primary-tint)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--velora-ink-strong)] truncate">{r.title}</div>
                    <div className="text-xs text-[var(--velora-ink-secondary)] truncate">{r.subtitle}</div>
                  </div>
                  <span className="text-[11px] font-bold text-[var(--velora-ocean)] shrink-0">{r.type}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {pwModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] workspace-dialog rounded-xl overflow-hidden shadow-xl">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="p-5">
            <h3 className="text-base font-bold text-[var(--velora-ink-strong)]">Update Password</h3>
            <p className="mt-1 text-xs text-[var(--velora-ink-muted)]">
              Minimum 8 characters including uppercase, lowercase, numeric, and symbol.
            </p>
            <form onSubmit={handlePasswordChange} data-enter-submit-allowed="true" className="mt-4 space-y-3">
              <div>
                <label className="velora-label">Current Password</label>
                <input
                  type="password"
                  required
                  value={currPw}
                  onChange={(e) => setCurrPw(e.target.value)}
                  className="velora-input"
                />
              </div>
              <div>
                <label className="velora-label">New Strong Password</label>
                <input
                  type="password"
                  required
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="velora-input"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="velora-btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="velora-btn-primary"
                >
                  {pwBusy ? 'Updating...' : 'Save Password'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* Session Inactivity Warning Dialog (Minute 14 -> 60-second countdown) */}
      {sessionWarningSeconds !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="velora-session-warning-title"
          className="fixed inset-0 z-[60] velora-modal-backdrop flex items-center justify-center p-4 no-print"
        >
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border-strong)] rounded-xl overflow-hidden shadow-2xl">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="p-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 flex items-center justify-center shrink-0">
                <Clock3 className="w-5 h-5 text-amber-700 dark:text-amber-300" />
              </div>
              <div className="min-w-0">
                <h3 id="velora-session-warning-title" className="text-base font-bold text-[var(--velora-ink-strong)]">
                  Session Expiring Soon
                </h3>
                <p className="mt-1.5 text-sm text-[var(--velora-ink-secondary)]">
                  Your session will expire in{' '}
                  <span className="font-mono font-bold text-[var(--velora-coral)]">
                    {sessionWarningSeconds}
                  </span>{' '}
                  {sessionWarningSeconds === 1 ? 'second' : 'seconds'} due to inactivity.
                </p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void logout()}
                className="velora-btn-outline"
              >
                Logout
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => void extendSession()}
                className="velora-btn-primary"
              >
                Continue Session
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notifications Stack */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm no-print">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-lg shadow-lg border text-xs font-semibold flex items-center justify-between gap-3 ${
              t.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-700 text-emerald-950 dark:text-emerald-100'
                : t.type === 'error'
                ? 'bg-red-50 dark:bg-red-950 border-red-300 dark:border-red-700 text-red-950 dark:text-red-100'
                : t.type === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100'
                : 'bg-slate-900 border-slate-700 text-white'
            }`}
          >
            <span>{t.message}</span>
            <button type="button" onClick={() => dismissToast(t.id)} className="text-current hover:opacity-75">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
