import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, setSessionToken, setUnauthorizedHandler } from '../lib/api';
import type { NumberDisplayMode } from '../shared/formatters';
import type { PermissionAction } from '../shared/modules';

export interface AuthUser {
  id: string;
  employee_code: string;
  full_name: string;
  username: string;
  email: string;
  designation: string | null;
  role_id: string;
  role_code: string;
  role_name: string;
  is_admin: boolean;
  mfa_enabled: boolean;
  must_change_password: boolean;
  default_company_id: string | null;
  default_mill_id: string | null;
  allowedCompanyIds: string[];
  allowedMillIds: string[];
  permissions: Record<string, Record<string, boolean>>;
}

export interface CompanyRef {
  id: string;
  code: string;
  name: string;
  legal_name?: string;
  state?: string;
  gstin?: string;
}

export interface MillRef {
  id: string;
  company_id: string;
  code: string;
  name: string;
  location?: string;
}

export interface FyRef {
  id: string;
  code: string;
  label: string;
  start_date: string;
  end_date: string;
  is_active: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

export type LookupsMap = Record<string, Array<Record<string, unknown>>>;

interface AuthContextValue {
  loading: boolean;
  needsBootstrap: boolean;
  brandName: string;
  version: string;
  user: AuthUser | null;
  companies: CompanyRef[];
  mills: MillRef[];
  financialYears: FyRef[];
  selectedCompanyId: string;
  setSelectedCompanyId: (id: string) => void;
  selectedMillId: string;
  setSelectedMillId: (id: string) => void;
  selectedFyId: string;
  setSelectedFyId: (id: string) => void;
  numberMode: NumberDisplayMode;
  setNumberMode: (mode: NumberDisplayMode) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  lookups: LookupsMap;
  refreshLookups: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  can: (moduleCode: string, action?: PermissionAction) => boolean;
  login: (identifier: string, password: string, rememberMe: boolean) => Promise<void>;
  bootstrapAdmin: (payload: { full_name: string; username: string; email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthResponse {
  token?: string;
  user: AuthUser;
  context: {
    companies: CompanyRef[];
    mills: MillRef[];
    financialYears: FyRef[];
    preferences?: {
      theme?: string;
      number_format?: string;
      dashboard_widgets?: string | null;
    };
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [brandName, setBrandName] = useState('Velora');
  const [version, setVersion] = useState('2.0.0');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [companies, setCompanies] = useState<CompanyRef[]>([]);
  const [mills, setMills] = useState<MillRef[]>([]);
  const [financialYears, setFinancialYears] = useState<FyRef[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('comp-bjcl');
  const [selectedMillId, setSelectedMillId] = useState<string>('mill-bally');
  const [selectedFyId, setSelectedFyId] = useState<string>('fy-2627');
  const [numberMode, setNumberModeState] = useState<NumberDisplayMode>('standard');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [lookups, setLookups] = useState<LookupsMap>({});
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const refreshLookups = useCallback(async () => {
    try {
      const data = await apiGet<LookupsMap>('/lookups');
      setLookups(data);
    } catch {
      // Ignore if logged out
    }
  }, []);

  const applyAuthPayload = useCallback(
    async (data: AuthResponse) => {
      if (data.token) {
        setSessionToken(data.token);
      }
      setUser(data.user);
      setCompanies(data.context.companies || []);
      setMills(data.context.mills || []);
      setFinancialYears(data.context.financialYears || []);
      const activeFy = data.context.financialYears?.find((f) => f.is_active === 1);
      if (activeFy) setSelectedFyId(activeFy.id);
      setSelectedCompanyId(data.context.companies[0]?.id || 'comp-bjcl');
      setSelectedMillId(data.context.mills[0]?.id || 'mill-bally');

      const prefTheme = data.context.preferences?.theme === 'dark' ? 'dark' : 'light';
      const prefNum = data.context.preferences?.number_format === 'indian_compact' ? 'indian_compact' : 'standard';
      setTheme(prefTheme);
      setNumberModeState(prefNum);
      setNeedsBootstrap(false);

      await refreshLookups();
    },
    [refreshLookups]
  );

  const checkBootstrap = useCallback(async () => {
    try {
      const status = await apiGet<{ needsBootstrap: boolean; brandName: string; version: string }>('/auth/bootstrap-status');
      setNeedsBootstrap(status.needsBootstrap);
      setBrandName(status.brandName || 'Velora');
      setVersion(status.version || '2.0.0');
      if (!status.needsBootstrap) {
        try {
          const meData = await apiGet<AuthResponse>('/auth/me', undefined, { suppressUnauthorized: true });
          await applyAuthPayload(meData);
        } catch {
          // Not authenticated or 15-minute session expired
        }
      }
    } catch {
      // Keep default
    } finally {
      setLoading(false);
    }
  }, [applyAuthPayload]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSessionToken(null);
      setUser(null);
      setLookups({});
      notify('warning', 'Session expired or revoked. Please sign in again.');
    });
    void checkBootstrap();
  }, [checkBootstrap, notify]);

  // Enforce 15-minute inactivity session timeout on client & keep server session alive on activity
  useEffect(() => {
    if (!user) return;
    const SESSION_TIMEOUT_MS = 15 * 60 * 1000;
    const SERVER_KEEPALIVE_MS = 2 * 60 * 1000;
    let lastActivityAt = Date.now();
    let lastKeepaliveAt = Date.now();
    let timerId: number | null = null;

    const expireSession = () => {
      void apiPost('/auth/logout').catch(() => {
        // Best-effort server revoke
      });
      setSessionToken(null);
      setUser(null);
      setLookups({});
      notify('warning', 'Session expired after 15 minutes of inactivity. Please sign in again.');
    };

    const scheduleTimer = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      const remaining = Math.max(0, SESSION_TIMEOUT_MS - (Date.now() - lastActivityAt));
      timerId = window.setTimeout(expireSession, remaining);
    };

    const pingServerSession = (now: number) => {
      if (now - lastKeepaliveAt >= SERVER_KEEPALIVE_MS) {
        lastKeepaliveAt = now;
        void apiGet('/auth/me').catch(() => {
          // Handled by unauthorized handler if session expired/revoked
        });
      }
    };

    const markActivity = () => {
      const now = Date.now();
      if (now - lastActivityAt >= SESSION_TIMEOUT_MS) {
        expireSession();
        return;
      }
      if (now - lastActivityAt >= 1000) {
        lastActivityAt = now;
        scheduleTimer();
        pingServerSession(now);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastActivityAt >= SESSION_TIMEOUT_MS) {
          expireSession();
        } else {
          scheduleTimer();
          pingServerSession(now);
        }
      }
    };

    scheduleTimer();
    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    for (const evt of events) {
      window.addEventListener(evt, markActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      for (const evt of events) {
        window.removeEventListener(evt, markActivity);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, notify]);

  const refreshProfile = useCallback(async () => {
    const data = await apiGet<AuthResponse>('/auth/me');
    setUser(data.user);
    setCompanies(data.context.companies || []);
    setMills(data.context.mills || []);
    setFinancialYears(data.context.financialYears || []);
  }, []);

  const login = useCallback(
    async (identifier: string, password: string, rememberMe: boolean) => {
      const data = await apiPost<AuthResponse>('/auth/login', { identifier, password, rememberMe });
      await applyAuthPayload(data);
      notify('success', `Welcome back, ${data.user.full_name}`);
    },
    [applyAuthPayload, notify]
  );

  const bootstrapAdmin = useCallback(
    async (payload: { full_name: string; username: string; email: string; password: string }) => {
      const data = await apiPost<AuthResponse>('/auth/bootstrap-admin', payload);
      await applyAuthPayload(data);
      notify('success', 'Super Administrator configured. Velora workspace is ready for Bally Jute Company Limited.');
    },
    [applyAuthPayload, notify]
  );

  const logout = useCallback(async () => {
    try {
      await apiPost('/auth/logout');
    } catch {
      // Clear local session regardless
    }
    setSessionToken(null);
    setUser(null);
    setLookups({});
    notify('info', 'Signed out securely.');
  }, [notify]);

  const persistPreferences = useCallback(
    async (nextTheme: 'light' | 'dark', nextMode: NumberDisplayMode) => {
      if (!user) return;
      try {
        await apiPut('/auth/preferences', { theme: nextTheme, number_format: nextMode });
      } catch {
        // Non-blocking
      }
    },
    [user]
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      void persistPreferences(next, numberMode);
      return next;
    });
  }, [numberMode, persistPreferences]);

  const setNumberMode = useCallback(
    (mode: NumberDisplayMode) => {
      setNumberModeState(mode);
      void persistPreferences(theme, mode);
    },
    [theme, persistPreferences]
  );

  const can = useCallback(
    (moduleCode: string, action: PermissionAction = 'view'): boolean => {
      if (!user) return false;
      if (user.role_code === 'SUPER_ADMIN') return true;
      const mod = user.permissions?.[moduleCode];
      if (!mod) return false;
      if (action === 'access') {
        return Boolean(mod.access || mod.view);
      }
      return Boolean(mod[action]);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        loading,
        needsBootstrap,
        brandName,
        version,
        user,
        companies,
        mills,
        financialYears,
        selectedCompanyId,
        setSelectedCompanyId,
        selectedMillId,
        setSelectedMillId,
        selectedFyId,
        setSelectedFyId,
        numberMode,
        setNumberMode,
        theme,
        toggleTheme,
        lookups,
        refreshLookups,
        refreshProfile,
        can,
        login,
        bootstrapAdmin,
        logout,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
