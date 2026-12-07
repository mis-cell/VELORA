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
  Sparkles,
  Sun,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { MODULE_TREE, getSubmoduleByRoute, type ModuleGroupDef } from '../shared/modules';
import { formatDateIN } from '../shared/formatters';
import { CopilotPanel } from './CopilotPanel';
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

  // Velora Copilot side drawer
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // Filter side menu strictly by user permissions (deny-by-default)
  const visibleGroups: ModuleGroupDef[] = useMemo(() => {
    return MODULE_TREE.map((group) => {
      const visibleSubs = group.submodules.filter((sub) => {
        if (sub.isAdminOnly && !user?.is_admin && user?.role_code !== 'SUPER_ADMIN') return false;
        return can(sub.code, 'access') || can(sub.code, 'view');
      });
      return { ...group, submodules: visibleSubs };
    }).filter((g) => g.submodules.length > 0);
  }, [can, user]);

  const activeSub = getSubmoduleByRoute(currentRoute);
  const activeGroup = useMemo(
    () =>
      visibleGroups.find((g) => g.code === activeSub?.parentCode) ||
      visibleGroups.find((g) => g.submodules.some((s) => s.route === currentRoute)) ||
      visibleGroups[0],
    [visibleGroups, activeSub?.parentCode, currentRoute]
  );

  // Accordion open groups in Side Menu
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => ({
    [activeSub?.parentCode || 'EXEC']: true,
  }));

  // Ensure active route's parent group is expanded on route change
  useEffect(() => {
    if (activeSub?.parentCode) {
      setExpandedGroups((prev) => ({ ...prev, [activeSub.parentCode]: true }));
    }
  }, [activeSub?.parentCode]);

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
          : g.submodules.filter((s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q));
        return { ...g, submodules: matchingSubs };
      })
      .filter((g) => g.submodules.length > 0);
  }, [visibleGroups, menuFilter]);

  // Keyboard shortcuts: Ctrl+K (Search), Ctrl+J (Velora Copilot), Ctrl+B (Toggle Side Menu Pin/Auto-Hide), Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setCopilotOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleAutoHide();
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setMobileMenuOpen(false);
        setCopilotOpen(false);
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

  const handleNavigateSubmodule = (route: string) => {
    onNavigate(route);
    setMobileMenuOpen(false);
    if (autoHide) {
      setHoverExpanded(false);
    }
  };

  return (
    <div className="min-h-screen flex feather-canvas text-[#1F1926] dark:text-[#F6F3F8]">
      {/* Desktop Auto-Hide / Pinnable Left Side Menu */}
      <aside
        onMouseEnter={handleSidebarMouseEnter}
        onMouseLeave={handleSidebarMouseLeave}
        aria-label="Enterprise Module Navigation"
        className={`hidden lg:flex flex-col fixed top-0 left-0 bottom-0 z-40 no-print bg-white/95 dark:bg-[#171521]/98 backdrop-blur-md border-r border-[#EBDCE2] dark:border-[#2B263B] transition-[width,box-shadow] duration-200 ease-out overflow-hidden ${
          isSidebarExpanded
            ? `w-[268px] ${autoHide ? 'shadow-2xl shadow-[#1F1926]/15 dark:shadow-black/50' : 'shadow-xs'}`
            : 'w-14 shadow-xs'
        }`}
      >
        {/* Hairline Iridescent Coral-to-Aqua Top Ribbon */}
        <div className="h-[3px] w-full feather-accent-bar shrink-0" />

        {/* Sidebar Brand Header + Auto-Hide / Pin Button */}
        <div className="h-14 px-2.5 flex items-center justify-between gap-2 border-b border-[#EBDCE2] dark:border-[#2B263B] shrink-0">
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
                    ? 'border-[#EBDCE2] dark:border-[#322C45] text-[#6E5F73] dark:text-[#A99BB0] hover:text-[#E6324B] hover:border-[#E6324B]/40 hover:bg-[#FFF0F3] dark:hover:bg-[#252134]'
                    : 'border-[#E6324B]/40 bg-[#FFF0F3] dark:bg-[#2A1A26] text-[#C81E45] dark:text-[#FB7185]'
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
          <div className="px-3 py-2.5 border-b border-[#F3E7EC] dark:border-[#252134] shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E7E94] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={menuFilter}
                onChange={(e) => setMenuFilter(e.target.value)}
                placeholder="Filter modules..."
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] bg-[#FDF7F8] dark:bg-[#13111B] text-xs text-[#1F1926] dark:text-white placeholder:text-[#8E7E94] focus:outline-none focus:border-[#E6324B]"
              />
              {menuFilter && (
                <button
                  type="button"
                  onClick={() => setMenuFilter('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E7E94] hover:text-[#1F1926]"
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
                      ? 'bg-gradient-to-br from-[#E6324B] to-[#C82357] text-white shadow-xs'
                      : 'text-[#5A4C60] dark:text-[#B9ABC2] hover:bg-[#FFF0F3] dark:hover:bg-[#252134] hover:text-[#E6324B]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {isGroupActive && (
                    <span className="absolute -left-2 top-2 bottom-2 w-1 rounded-r-[2px] bg-[#167FA8]" />
                  )}
                </button>
              );
            }

            return (
              <div key={group.code} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.code)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    isGroupActive
                      ? 'bg-gradient-to-r from-[#FFF0F3] to-[#EEF9FC] dark:from-[#2B1B27] dark:to-[#162530] text-[#1F1926] dark:text-white'
                      : 'text-[#4B3F52] dark:text-[#C5B9CE] hover:bg-[#FAF4F6] dark:hover:bg-[#232032] hover:text-[#1F1926] dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isGroupActive ? 'text-[#E6324B]' : 'text-[#189AB4] dark:text-[#38BDF8]'
                      }`}
                    />
                    <span className="truncate">{group.name}</span>
                  </span>
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#8E7E94] shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#8E7E94] shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="ml-4 pl-2.5 border-l border-[#EBDCE2] dark:border-[#2D293E] space-y-0.5 py-0.5">
                    {group.submodules.map((sub) => {
                      const isActive = sub.route === currentRoute;
                      return (
                        <button
                          key={sub.code}
                          type="button"
                          onClick={() => handleNavigateSubmodule(sub.route)}
                          title={sub.description}
                          className={`relative w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-all flex items-center justify-between gap-2 ${
                            isActive
                              ? 'bg-gradient-to-r from-[#E6324B] to-[#C82357] text-white font-semibold shadow-xs'
                              : 'text-[#625369] dark:text-[#A99BB0] hover:bg-[#FFF0F3] dark:hover:bg-[#232032] hover:text-[#1F1926] dark:hover:text-white font-medium'
                          }`}
                        >
                          <span className="truncate">{sub.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Sidebar Footer: Auto-Hide Mode Indicator & Toggle */}
        <div className="p-2 border-t border-[#EBDCE2] dark:border-[#2B263B] bg-[#FDF8FA]/80 dark:bg-[#14121C] shrink-0">
          <button
            type="button"
            onClick={toggleAutoHide}
            title={autoHide ? 'Auto-Hide Active — Click to Pin Sidebar' : 'Sidebar Pinned — Click to Enable Auto-Hide'}
            className={`w-full flex items-center ${
              isSidebarExpanded ? 'justify-between px-2.5 py-1.5' : 'justify-center py-1.5'
            } rounded-lg text-[11px] font-medium text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#252134] transition-colors`}
          >
            {isSidebarExpanded ? (
              <>
                <span className="flex items-center gap-1.5 truncate">
                  {autoHide ? (
                    <Pin className="w-3.5 h-3.5 text-[#189AB4]" />
                  ) : (
                    <PinOff className="w-3.5 h-3.5 text-[#E6324B]" />
                  )}
                  <span>{autoHide ? 'Auto-Hide: ON' : 'Sidebar: Pinned'}</span>
                </span>
                <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-white dark:bg-[#1E1B2B] border border-[#E7D8DF] dark:border-[#322C45] text-[#6E5F73]">
                  Ctrl B
                </kbd>
              </>
            ) : autoHide ? (
              <Pin className="w-4 h-4 text-[#189AB4]" />
            ) : (
              <PinOff className="w-4 h-4 text-[#E6324B]" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Over Side Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-[#171521] border-r border-[#EBDCE2] dark:border-[#2B263B] flex flex-col shadow-2xl">
            <div className="h-[3px] w-full feather-accent-bar shrink-0" />
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#EBDCE2] dark:border-[#2B263B]">
              <VeloraLogo size="sm" surface="light" showWordmark subtitle="Bally Jute Company Limited" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#252134]"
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
                      onClick={() => toggleGroup(group.code)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-bold text-[#1F1926] dark:text-white bg-[#FAF4F6] dark:bg-[#232032]"
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 text-[#E6324B]" />
                        <span>{group.name}</span>
                      </span>
                      {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                    {isOpen && (
                      <div className="pl-3 space-y-0.5">
                        {group.submodules.map((sub) => {
                          const isActive = sub.route === currentRoute;
                          return (
                            <button
                              key={sub.code}
                              type="button"
                              onClick={() => handleNavigateSubmodule(sub.route)}
                              className={`w-full text-left px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                                isActive
                                  ? 'bg-[#E6324B] text-white font-semibold'
                                  : 'text-[#4B3F52] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#232032]'
                              }`}
                            >
                              {sub.name}
                            </button>
                          );
                        })}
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
          <div className="bg-white/92 dark:bg-[#171521]/95 backdrop-blur-md border-b border-[#EBDCE2] dark:border-[#2B263B] px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {/* Mobile Drawer Toggle */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-1.5 rounded-lg text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FAF0F3] dark:hover:bg-[#252134] shrink-0"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              {/* Desktop Sidebar Pin / Auto-Hide Quick Toggle */}
              <button
                type="button"
                onClick={toggleAutoHide}
                title={autoHide ? 'Side Menu is in Auto-Hide mode (hover left edge). Click to Pin.' : 'Side Menu is Pinned. Click to enable Auto-Hide.'}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] bg-[#FDF7F8] dark:bg-[#13111B] text-xs font-medium text-[#5A4C60] dark:text-[#C5B9CE] hover:border-[#E6324B]/50 hover:text-[#E6324B] shrink-0"
              >
                <PanelLeft className="w-3.5 h-3.5 text-[#189AB4]" />
                <span>{autoHide ? 'Auto-Hide' : 'Pinned'}</span>
              </button>

              {/* Active Module Breadcrumb */}
              <div className="flex items-center gap-2 min-w-0">
                <span className="lg:hidden">
                  <VeloraLogo size="sm" surface="light" showWordmark={false} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-[#6E5F73] dark:text-[#A99BB0] truncate">
                    <span className="hidden sm:inline font-medium text-[#189AB4] dark:text-[#38BDF8]">
                      {activeGroup?.name || 'Velora'}
                    </span>
                    <span className="hidden sm:inline text-[#C9B7C2]">/</span>
                    <span className="font-bold text-[#1F1926] dark:text-white truncate">
                      {activeSub?.name || 'Enterprise Workspace'}
                    </span>
                  </div>
                  <div className="hidden md:block text-[10px] text-[#8E7E94] dark:text-[#9A8CA3] truncate">
                    Bally Jute Company Limited · Single-Mill Enterprise ERP
                  </div>
                </div>
              </div>
            </div>

            {/* Utility Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCopilotOpen(true)}
                aria-label="Open Velora Copilot"
                title="Open Velora Copilot (Ctrl+J)"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#E6324B] to-[#189AB4] text-white text-xs font-semibold shadow-sm hover:opacity-95 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Velora Copilot</span>
                <kbd className="hidden xl:inline-block font-mono text-[10px] px-1 py-0.5 rounded bg-white/15 text-white/90">
                  Ctrl J
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] bg-[#FDF7F8] dark:bg-[#13111B] text-xs text-[#6E5F73] dark:text-[#A99BB0] hover:border-[#E6324B]/60 whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-[#E6324B]" />
                <span>Search records...</span>
                <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-white dark:bg-[#1E1B2B] border border-[#E7D8DF] dark:border-[#322C45] text-[#6E5F73]">
                  Ctrl K
                </kbd>
              </button>

              {financialYears.length > 0 && (
                <select
                  aria-label="Financial Year"
                  value={selectedFyId}
                  onChange={(e) => setSelectedFyId(e.target.value)}
                  className="hidden md:block text-xs px-2.5 py-1.5 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] bg-white dark:bg-[#13111B] text-[#1F1926] dark:text-[#E7D7DF] font-mono"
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
                className="px-2.5 py-1.5 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] text-xs font-mono font-medium text-[#1F1926] dark:text-[#E7D7DF] hover:bg-[#FFF0F3] dark:hover:bg-[#252134] whitespace-nowrap shrink-0"
                title="Toggle Indian Currency Notation (Standard vs Lakhs/Crores)"
              >
                {numberMode === 'indian_compact' ? '₹ L/Cr' : '₹ Full'}
              </button>

              {/* Notifications */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative p-1.5 rounded-lg text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#252134]"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-[4px] bg-[#E6324B] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl shadow-xl z-50 overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between">
                      <span className="text-xs font-semibold">Alerts &amp; Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markRead('all')}
                          className="text-[11px] text-[#E6324B] dark:text-[#FB7185] hover:underline font-medium"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                      {notifications.length === 0 ? (
                        <div className="p-4 text-xs text-[#6E5F73] text-center">No active notifications.</div>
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
                            className={`w-full text-left p-3 hover:bg-[#FFF5F7] dark:hover:bg-[#232032] ${
                              n.is_read === 0 ? 'bg-[#FFF0F3]/60 dark:bg-[#2A1D2B]/40' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#1F1926] dark:text-white truncate">{n.title}</span>
                              <span
                                className={`text-[10px] font-semibold shrink-0 ${
                                  n.severity === 'High' || n.severity === 'critical'
                                    ? 'text-[#E6324B]'
                                    : n.severity === 'Warning' || n.severity === 'warning'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-[#189AB4] dark:text-[#38BDF8]'
                                }`}
                              >
                                {n.severity}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#6E5F73] dark:text-[#A99BB0] line-clamp-2">{n.message}</p>
                            <div className="mt-1 text-[10px] text-[#8E7E94] font-mono">{formatDateIN(n.created_at, true)}</div>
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
                className="p-1.5 rounded-lg text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#252134]"
                aria-label="Toggle theme"
                title="Switch Light / Dark Mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setPwModalOpen(true)}
                className="p-1.5 rounded-lg text-[#5A4C60] dark:text-[#C5B9CE] hover:bg-[#FFF0F3] dark:hover:bg-[#252134]"
                title="Change Password"
                aria-label="Change Password"
              >
                <KeyRound className="w-4 h-4" />
              </button>

              <div className="hidden xl:flex items-center gap-2 pl-2 ml-1 border-l border-[#EBDCE2] dark:border-[#2D293E] text-xs">
                <div className="text-right leading-tight">
                  <div className="font-semibold text-[#1F1926] dark:text-white truncate max-w-[130px]">{user?.full_name}</div>
                  <div className="text-[10px] text-[#6E5F73] dark:text-[#A99BB0] truncate max-w-[130px]">{user?.role_name}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void logout()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E7D8DF] dark:border-[#322C45] text-xs font-medium text-[#5A4C60] dark:text-[#D5CADC] hover:bg-rose-50 hover:text-[#C81E45] hover:border-rose-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Workspace */}
        <main className="flex-1 px-4 lg:px-6 py-5 max-w-[1680px] w-full mx-auto">{children}</main>

        {/* Quiet Footer */}
        <footer className="px-6 py-3 bg-white/60 dark:bg-[#14121C]/70 border-t border-[#EBDCE2] dark:border-[#2B263B] text-[11px] text-[#6E5F73] dark:text-[#9A8CA3] flex flex-wrap items-center justify-between gap-2 no-print">
          <span>Velora · Bally Jute Company Limited · Single-Mill Enterprise Sales ERP</span>
          <span className="font-mono">en-IN · INR · Asia/Kolkata · v{version}</span>
        </footer>
      </div>

      {/* Global Search Modal */}
      {searchOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-start justify-center pt-20 px-4 no-print">
          <div className="w-full max-w-xl bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[#EBDCE2] dark:border-[#2D293E]">
              <Search className="w-4 h-4 text-[#E6324B]" />
              <input
                type="text"
                autoFocus
                placeholder="Search customers, GSTIN, contracts, bales, PCSOs, invoices..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-transparent text-sm text-[#1F1926] dark:text-white focus:outline-none"
              />
              <button type="button" onClick={() => setSearchOpen(false)} className="text-[#8E7E94] hover:text-[#1F1926]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
              {searchLoading && <div className="p-4 text-xs text-[#6E5F73]">Searching authorised records...</div>}
              {!searchLoading && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                <div className="p-4 text-xs text-[#6E5F73]">No matching records found.</div>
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
                  className="w-full text-left px-4 py-3 hover:bg-[#FFF5F7] dark:hover:bg-[#232032] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F1926] dark:text-white truncate">{r.title}</div>
                    <div className="text-xs text-[#6E5F73] dark:text-[#A99BB0] truncate">{r.subtitle}</div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#189AB4] dark:text-[#38BDF8] shrink-0">{r.type}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {pwModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-xl">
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
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
        >
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-2xl">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="p-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center shrink-0">
                <Clock3 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="min-w-0">
                <h3 id="velora-session-warning-title" className="text-base font-bold text-[#1F1926] dark:text-white">
                  Session Expiring Soon
                </h3>
                <p className="mt-1.5 text-sm text-[#5A4C60] dark:text-[#C5B9CE]">
                  Your session will expire in{' '}
                  <span className="font-mono font-bold text-[#E6324B] dark:text-[#FB7185]">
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
                className="px-4 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#352F47] text-xs font-semibold text-[#5A4C60] dark:text-[#D5CADC] hover:bg-rose-50 hover:text-[#C81E45] dark:hover:bg-rose-950/40"
              >
                Logout
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => void extendSession()}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#E6324B] to-[#189AB4] hover:opacity-95 text-white text-xs font-semibold shadow-sm"
              >
                Continue Session
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Velora Copilot Panel */}
      <CopilotPanel
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        currentRoute={currentRoute}
        onNavigate={(route) => {
          handleNavigateSubmodule(route);
        }}
      />

      {/* Toast Notifications Stack */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm no-print">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-lg shadow-lg border text-xs font-medium flex items-center justify-between gap-3 ${
              t.type === 'success'
                ? 'bg-cyan-50 dark:bg-cyan-950 border-cyan-200 dark:border-cyan-800 text-cyan-950 dark:text-cyan-100'
                : t.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950 border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-100'
                : t.type === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100'
                : 'bg-[#1F1926] border-[#352F47] text-white'
            }`}
          >
            <span>{t.message}</span>
            <button type="button" onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
