import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  apiGet,
  apiPost,
  apiPut,
  setActivityPingHandler,
  setSessionSyncHandler,
  setSessionToken,
  setUnauthorizedHandler,
} from '../lib/api';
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
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  authStatus: AuthStatus;
  loading: boolean;
  initError: string | null;
  retryAuth: () => Promise<void>;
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
  themePreset: 'velora-feather';
  toggleTheme: () => void;
  lookups: LookupsMap;
  refreshLookups: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  can: (moduleCode: string, action?: PermissionAction) => boolean;
  login: (identifier: string, password: string, rememberMe: boolean) => Promise<void>;
  bootstrapAdmin: (payload: { full_name: string; username: string; email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  sessionWarningSeconds: number | null;
  extendSession: () => Promise<void>;
  markUserActivity: () => void;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthResponse {
  token?: string;
  expiresAt?: string;
  expiresAtMs?: number;
  serverTimeMs?: number;
  inactivityTimeoutSeconds?: number;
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

interface SharedSessionMeta {
  userId: string;
  lastActivityAtMs: number;
  expiresAtMs: number;
  eventType: 'activity' | 'login' | 'logout' | 'expired';
  updatedAtMs: number;
}

const SESSION_TIMEOUT_MS = 15 * 60 * 1000;
const WARNING_THRESHOLD_MS = 60 * 1000;
const ACTIVITY_DEBOUNCE_MS = 1000;
const SERVER_KEEPALIVE_INTERVAL_MS = 60 * 1000;
const SESSION_META_KEY = 'velora_session_meta_v1';
const WORKSPACE_CTX_KEY = 'velora_workspace_ctx_v1';
const THEME_MODE_KEY = 'velora_theme_mode_v1';
const THEME_PRESET_KEY = 'velora_theme_preset_v1';
const BROADCAST_CHANNEL_NAME = 'velora_session_sync';

function readSharedMeta(): SharedSessionMeta | null {
  try {
    const raw = localStorage.getItem(SESSION_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SharedSessionMeta>;
    if (!parsed || typeof parsed.expiresAtMs !== 'number' || typeof parsed.lastActivityAtMs !== 'number') {
      return null;
    }
    return parsed as SharedSessionMeta;
  } catch {
    return null;
  }
}

function writeSharedMeta(meta: SharedSessionMeta | null): void {
  try {
    if (!meta) {
      localStorage.removeItem(SESSION_META_KEY);
    } else {
      localStorage.setItem(SESSION_META_KEY, JSON.stringify(meta));
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function readWorkspaceCtx(): { companyId?: string; millId?: string; fyId?: string } {
  try {
    const raw = localStorage.getItem(WORKSPACE_CTX_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as { companyId?: string; millId?: string; fyId?: string };
  } catch {
    return {};
  }
}

function writeWorkspaceCtx(ctx: { companyId: string; millId: string; fyId: string }): void {
  try {
    localStorage.setItem(WORKSPACE_CTX_KEY, JSON.stringify(ctx));
  } catch {
    // ignore
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [initError, setInitError] = useState<string | null>(null);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [brandName, setBrandName] = useState('Velora');
  const [version, setVersion] = useState('2.0.0');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [companies, setCompanies] = useState<CompanyRef[]>([]);
  const [mills, setMills] = useState<MillRef[]>([]);
  const [financialYears, setFinancialYears] = useState<FyRef[]>([]);

  const savedCtx = readWorkspaceCtx();
  const [selectedCompanyId, setSelectedCompanyIdState] = useState<string>(savedCtx.companyId || 'comp-bjcl');
  const [selectedMillId, setSelectedMillIdState] = useState<string>(savedCtx.millId || 'mill-bally');
  const [selectedFyId, setSelectedFyIdState] = useState<string>(savedCtx.fyId || 'fy-2627');

  const [numberMode, setNumberModeState] = useState<NumberDisplayMode>('standard');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(THEME_MODE_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const themePreset = 'velora-feather' as const;
  const [lookups, setLookups] = useState<LookupsMap>({});
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [sessionWarningSeconds, setSessionWarningSeconds] = useState<number | null>(null);

  const userRef = useRef<AuthUser | null>(null);
  userRef.current = user;
  const sessionExpiresAtRef = useRef<number>(0);
  const clockOffsetMsRef = useRef<number>(0);
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastServerSyncAtRef = useRef<number>(Date.now());
  const warningOpenRef = useRef<boolean>(false);
  warningOpenRef.current = sessionWarningSeconds !== null;
  const channelRef = useRef<BroadcastChannel | null>(null);

  const getServerNowMs = useCallback(() => Date.now() + clockOffsetMsRef.current, []);

  const notify = useCallback((type: ToastMessage['type'], message: string) => {
    const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.trunc(performance.now() * 1000)}`;
    setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const setSelectedCompanyId = useCallback(
    (id: string) => {
      setSelectedCompanyIdState(id);
      writeWorkspaceCtx({ companyId: id, millId: selectedMillId, fyId: selectedFyId });
    },
    [selectedFyId, selectedMillId]
  );

  const setSelectedMillId = useCallback(
    (id: string) => {
      setSelectedMillIdState(id);
      writeWorkspaceCtx({ companyId: selectedCompanyId, millId: id, fyId: selectedFyId });
    },
    [selectedCompanyId, selectedFyId]
  );

  const setSelectedFyId = useCallback(
    (id: string) => {
      setSelectedFyIdState(id);
      writeWorkspaceCtx({ companyId: selectedCompanyId, millId: selectedMillId, fyId: id });
    },
    [selectedCompanyId, selectedMillId]
  );

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-velora-theme', themePreset);
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_MODE_KEY, theme);
      localStorage.setItem(THEME_PRESET_KEY, themePreset);
    } catch {
      // ignore storage failure
    }
  }, [theme, themePreset]);

  const broadcastSessionEvent = useCallback((meta: SharedSessionMeta) => {
    writeSharedMeta(meta.eventType === 'logout' || meta.eventType === 'expired' ? null : meta);
    try {
      channelRef.current?.postMessage(meta);
    } catch {
      // ignore if channel closed
    }
  }, []);

  const clearClientAuth = useCallback((nextStatus: AuthStatus = 'unauthenticated') => {
    setSessionToken(null);
    setUser(null);
    setLookups({});
    setSessionWarningSeconds(null);
    sessionExpiresAtRef.current = 0;
    setAuthStatus(nextStatus);
  }, []);

  const syncExpiryFromServer = useCallback((expiresAtMs: number, serverTimeMs?: number) => {
    if (typeof serverTimeMs === 'number' && Number.isFinite(serverTimeMs)) {
      clockOffsetMsRef.current = serverTimeMs - Date.now();
    }
    sessionExpiresAtRef.current = expiresAtMs;
    const nowServer = getServerNowMs();
    const remaining = expiresAtMs - nowServer;
    if (remaining > WARNING_THRESHOLD_MS) {
      setSessionWarningSeconds(null);
    }
    const uid = userRef.current?.id;
    if (uid) {
      broadcastSessionEvent({
        userId: uid,
        lastActivityAtMs: Date.now(),
        expiresAtMs,
        eventType: 'activity',
        updatedAtMs: Date.now(),
      });
    }
  }, [broadcastSessionEvent, getServerNowMs]);

  const refreshLookups = useCallback(async () => {
    try {
      const data = await apiGet<LookupsMap>('/lookups', undefined, { passive: true, skipActivityPing: true });
      setLookups(data);
    } catch {
      // Non-fatal if lookups temporarily fail
    }
  }, []);

  const applyAuthPayload = useCallback(
    async (data: AuthResponse, eventType: 'login' | 'activity' = 'activity') => {
      if (data.token) {
        setSessionToken(data.token);
      }
      if (typeof data.serverTimeMs === 'number' && Number.isFinite(data.serverTimeMs)) {
        clockOffsetMsRef.current = data.serverTimeMs - Date.now();
      }
      const nextExpiresAtMs =
        typeof data.expiresAtMs === 'number'
          ? data.expiresAtMs
          : data.expiresAt
            ? new Date(data.expiresAt).getTime()
            : getServerNowMs() + SESSION_TIMEOUT_MS;

      sessionExpiresAtRef.current = nextExpiresAtMs;
      lastActivityAtRef.current = Date.now();
      lastServerSyncAtRef.current = Date.now();

      setUser(data.user);
      setCompanies(data.context.companies || []);
      setMills(data.context.mills || []);
      setFinancialYears(data.context.financialYears || []);

      const persisted = readWorkspaceCtx();
      const validCompany =
        data.context.companies?.find((c) => c.id === persisted.companyId)?.id ||
        data.context.companies?.[0]?.id ||
        'comp-bjcl';
      const validMill =
        data.context.mills?.find((m) => m.id === persisted.millId)?.id ||
        data.context.mills?.[0]?.id ||
        'mill-bally';
      const activeFy = data.context.financialYears?.find((f) => f.is_active === 1);
      const validFy =
        data.context.financialYears?.find((f) => f.id === persisted.fyId)?.id ||
        activeFy?.id ||
        data.context.financialYears?.[0]?.id ||
        'fy-2627';

      setSelectedCompanyIdState(validCompany);
      setSelectedMillIdState(validMill);
      setSelectedFyIdState(validFy);
      writeWorkspaceCtx({ companyId: validCompany, millId: validMill, fyId: validFy });

      const prefTheme = data.context.preferences?.theme === 'dark' ? 'dark' : 'light';
      const prefNum = data.context.preferences?.number_format === 'indian_compact' ? 'indian_compact' : 'standard';
      setTheme(prefTheme);
      setNumberModeState(prefNum);
      setNeedsBootstrap(false);
      setInitError(null);
      setAuthStatus('authenticated');

      const rem = nextExpiresAtMs - getServerNowMs();
      if (rem > WARNING_THRESHOLD_MS) {
        setSessionWarningSeconds(null);
      } else if (rem > 0) {
        setSessionWarningSeconds(Math.ceil(rem / 1000));
      }

      broadcastSessionEvent({
        userId: data.user.id,
        lastActivityAtMs: Date.now(),
        expiresAtMs: nextExpiresAtMs,
        eventType,
        updatedAtMs: Date.now(),
      });

      await refreshLookups();
    },
    [broadcastSessionEvent, getServerNowMs, refreshLookups]
  );

  const initializeAuth = useCallback(async () => {
    setAuthStatus('loading');
    setInitError(null);

    const fetchBootstrapWithRetry = async () => {
      try {
        return await apiGet<{ needsBootstrap: boolean; brandName: string; version: string }>(
          '/auth/bootstrap-status',
          undefined,
          { passive: true, suppressUnauthorized: true, skipActivityPing: true }
        );
      } catch (err) {
        if (err instanceof ApiError && err.isTransient) {
          await new Promise((r) => setTimeout(r, 350));
          return apiGet<{ needsBootstrap: boolean; brandName: string; version: string }>(
            '/auth/bootstrap-status',
            undefined,
            { passive: true, suppressUnauthorized: true, skipActivityPing: true }
          );
        }
        throw err;
      }
    };

    try {
      const status = await fetchBootstrapWithRetry();
      setNeedsBootstrap(status.needsBootstrap);
      setBrandName(status.brandName || 'Velora');
      setVersion(status.version || '2.0.0');

      if (status.needsBootstrap) {
        clearClientAuth('unauthenticated');
        return;
      }

      const fetchMePassive = () =>
        apiGet<AuthResponse>('/auth/me', undefined, {
          suppressUnauthorized: true,
          passive: true,
          skipActivityPing: true,
        });

      try {
        const meData = await fetchMePassive();
        await applyAuthPayload(meData, 'activity');
      } catch (err) {
        if (err instanceof ApiError && err.isTransient) {
          // Retry once cleanly before surfacing connection warning; never clear valid cookies
          await new Promise((r) => setTimeout(r, 400));
          try {
            const retryData = await fetchMePassive();
            await applyAuthPayload(retryData, 'activity');
            return;
          } catch (retryErr) {
            if (retryErr instanceof ApiError && retryErr.isTransient) {
              setInitError(retryErr.message);
              setAuthStatus('unauthenticated');
              return;
            }
            if (retryErr instanceof ApiError && retryErr.status === 401) {
              writeSharedMeta(null);
              clearClientAuth('unauthenticated');
              return;
            }
          }
        }
        writeSharedMeta(null);
        clearClientAuth('unauthenticated');
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach VELORA server. Please check your connection and retry.';
      setInitError(message);
      setAuthStatus('unauthenticated');
    }
  }, [applyAuthPayload, clearClientAuth]);

  useEffect(() => {
    setUnauthorizedHandler((code, msg) => {
      const currentUserId = userRef.current?.id;
      clearClientAuth('unauthenticated');
      if (currentUserId) {
        broadcastSessionEvent({
          userId: currentUserId,
          lastActivityAtMs: Date.now(),
          expiresAtMs: 0,
          eventType: 'expired',
          updatedAtMs: Date.now(),
        });
      } else {
        writeSharedMeta(null);
      }
      const notice =
        code === 'SESSION_EXPIRED'
          ? 'Session expired after 15 minutes of inactivity. Please sign in again.'
          : msg || 'Session expired or revoked. Please sign in again.';
      notify('warning', notice);
    });

    setSessionSyncHandler((expiresAtMs, serverTimeMs) => {
      syncExpiryFromServer(expiresAtMs, serverTimeMs);
    });

    setActivityPingHandler(() => {
      const now = Date.now();
      lastActivityAtRef.current = now;
      lastServerSyncAtRef.current = now;
      const nextExp = getServerNowMs() + SESSION_TIMEOUT_MS;
      sessionExpiresAtRef.current = nextExp;
      setSessionWarningSeconds(null);
      const uid = userRef.current?.id;
      if (uid) {
        broadcastSessionEvent({
          userId: uid,
          lastActivityAtMs: now,
          expiresAtMs: nextExp,
          eventType: 'activity',
          updatedAtMs: now,
        });
      }
    });

    void initializeAuth();

    return () => {
      setSessionSyncHandler(null);
      setActivityPingHandler(null);
    };
  }, [broadcastSessionEvent, clearClientAuth, getServerNowMs, initializeAuth, notify, syncExpiryFromServer]);

  // Cross-tab BroadcastChannel + localStorage sync
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        channelRef.current = channel;
      } catch {
        channel = null;
      }
    }

    const handleSyncMeta = (meta: SharedSessionMeta | null) => {
      if (!meta) return;
      if (meta.eventType === 'logout' || meta.eventType === 'expired') {
        if (userRef.current) {
          clearClientAuth('unauthenticated');
          notify(
            meta.eventType === 'expired' ? 'warning' : 'info',
            meta.eventType === 'expired'
              ? 'Session expired after 15 minutes of inactivity. Please sign in again.'
              : 'Signed out across tabs.'
          );
        }
        return;
      }

      if (meta.eventType === 'login') {
        if (!userRef.current || userRef.current.id !== meta.userId) {
          void initializeAuth();
          return;
        }
      }

      if (userRef.current && meta.userId === userRef.current.id) {
        if (meta.expiresAtMs > sessionExpiresAtRef.current) {
          sessionExpiresAtRef.current = meta.expiresAtMs;
        }
        if (meta.lastActivityAtMs > lastActivityAtRef.current) {
          lastActivityAtRef.current = meta.lastActivityAtMs;
        }
        if (meta.expiresAtMs - getServerNowMs() > WARNING_THRESHOLD_MS) {
          setSessionWarningSeconds(null);
        }
      }
    };

    if (channel) {
      channel.onmessage = (event: MessageEvent<SharedSessionMeta>) => {
        handleSyncMeta(event.data);
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== SESSION_META_KEY) return;
      if (!e.newValue) {
        if (userRef.current) {
          clearClientAuth('unauthenticated');
          notify('info', 'Session ended in another tab.');
        }
        return;
      }
      try {
        handleSyncMeta(JSON.parse(e.newValue) as SharedSessionMeta);
      } catch {
        // ignore malformed storage event
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      if (channel) {
        channel.close();
      }
      channelRef.current = null;
    };
  }, [clearClientAuth, getServerNowMs, initializeAuth, notify]);

  const extendSession = useCallback(async () => {
    if (!userRef.current) return;
    try {
      const res = await apiPost<{
        ok: boolean;
        expiresAtMs: number;
        serverTimeMs: number;
      }>('/auth/keepalive', {}, { skipActivityPing: true });
      lastActivityAtRef.current = Date.now();
      lastServerSyncAtRef.current = Date.now();
      syncExpiryFromServer(res.expiresAtMs, res.serverTimeMs);
      setSessionWarningSeconds(null);
    } catch {
      // 401 handled by api.ts unauthorizedHandler; network errors preserve state
    }
  }, [syncExpiryFromServer]);

  const markUserActivity = useCallback(() => {
    if (!userRef.current || warningOpenRef.current) return;
    const now = Date.now();
    if (now - lastActivityAtRef.current < ACTIVITY_DEBOUNCE_MS) return;

    const currentRemaining = sessionExpiresAtRef.current - getServerNowMs();
    if (currentRemaining <= 0) return;

    lastActivityAtRef.current = now;
    const nextExp = getServerNowMs() + SESSION_TIMEOUT_MS;
    sessionExpiresAtRef.current = nextExp;

    broadcastSessionEvent({
      userId: userRef.current.id,
      lastActivityAtMs: now,
      expiresAtMs: nextExp,
      eventType: 'activity',
      updatedAtMs: now,
    });

    if (now - lastServerSyncAtRef.current >= SERVER_KEEPALIVE_INTERVAL_MS) {
      lastServerSyncAtRef.current = now;
      void apiPost<{ expiresAtMs: number; serverTimeMs: number }>(
        '/auth/keepalive',
        {},
        { skipActivityPing: true }
      )
        .then((res) => {
          syncExpiryFromServer(res.expiresAtMs, res.serverTimeMs);
        })
        .catch(() => {
          // Handled by api.ts on 401; ignore transient network errors
        });
    }
  }, [broadcastSessionEvent, getServerNowMs, syncExpiryFromServer]);

  // Centralized 15-minute inactivity enforcement + 60-second warning countdown + multi-tab protection
  useEffect(() => {
    if (!user) return;
    let expiryCheckInFlight = false;

    const verifyAndHandleExpiry = async () => {
      if (expiryCheckInFlight || !userRef.current) return;

      // 1. Check whether another browser tab recorded newer activity
      const shared = readSharedMeta();
      if (shared && shared.userId === userRef.current.id && shared.expiresAtMs > sessionExpiresAtRef.current) {
        sessionExpiresAtRef.current = shared.expiresAtMs;
        lastActivityAtRef.current = Math.max(lastActivityAtRef.current, shared.lastActivityAtMs);
        const rem = shared.expiresAtMs - getServerNowMs();
        if (rem > WARNING_THRESHOLD_MS) {
          setSessionWarningSeconds(null);
          return;
        }
        if (rem > 0) {
          setSessionWarningSeconds(Math.ceil(rem / 1000));
          return;
        }
      }

      // 2. Confirm passively with authoritative server session state before revoking
      expiryCheckInFlight = true;
      try {
        const res = await apiGet<AuthResponse>('/auth/me', undefined, {
          passive: true,
          suppressUnauthorized: true,
          skipActivityPing: true,
        });
        if (typeof res.serverTimeMs === 'number') {
          clockOffsetMsRef.current = res.serverTimeMs - Date.now();
        }
        const srvExp =
          typeof res.expiresAtMs === 'number'
            ? res.expiresAtMs
            : res.expiresAt
              ? new Date(res.expiresAt).getTime()
              : sessionExpiresAtRef.current;

        // If another tab or server action kept the server session alive beyond warning/expiry, adopt it
        if (srvExp - getServerNowMs() > 2000) {
          sessionExpiresAtRef.current = srvExp;
          broadcastSessionEvent({
            userId: res.user.id,
            lastActivityAtMs: Date.now(),
            expiresAtMs: srvExp,
            eventType: 'activity',
            updatedAtMs: Date.now(),
          });
          const rem = srvExp - getServerNowMs();
          setSessionWarningSeconds(rem <= WARNING_THRESHOLD_MS ? Math.max(1, Math.ceil(rem / 1000)) : null);
          return;
        }
      } catch (err) {
        if (err instanceof ApiError && err.isTransient) {
          // Transient outage: do not force logout
          return;
        }
        // Server confirmed 401 expired/revoked
      } finally {
        expiryCheckInFlight = false;
      }

      // 3. Confirmed 15-minute expiration — revoke server session if needed and transition cleanly
      const uid = userRef.current?.id;
      void apiPost('/auth/logout', {}, { suppressUnauthorized: true, skipActivityPing: true }).catch(() => {});
      clearClientAuth('unauthenticated');
      if (uid) {
        broadcastSessionEvent({
          userId: uid,
          lastActivityAtMs: Date.now(),
          expiresAtMs: 0,
          eventType: 'expired',
          updatedAtMs: Date.now(),
        });
      }
      notify('warning', 'Session expired after 15 minutes of inactivity. Please sign in again.');
    };

    const tick = () => {
      if (!userRef.current) return;
      const shared = readSharedMeta();
      if (shared && shared.userId === userRef.current.id && shared.expiresAtMs > sessionExpiresAtRef.current) {
        sessionExpiresAtRef.current = shared.expiresAtMs;
      }

      const remainingMs = sessionExpiresAtRef.current - getServerNowMs();
      if (remainingMs <= 0) {
        setSessionWarningSeconds(0);
        void verifyAndHandleExpiry();
      } else if (remainingMs <= WARNING_THRESHOLD_MS) {
        const secs = Math.max(1, Math.ceil(remainingMs / 1000));
        setSessionWarningSeconds((prev) => (prev === secs ? prev : secs));
      } else if (warningOpenRef.current) {
        setSessionWarningSeconds(null);
      }
    };

    const intervalId = window.setInterval(tick, 1000);

    const onActivityEvent = () => {
      markUserActivity();
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && userRef.current) {
        const remainingMs = sessionExpiresAtRef.current - getServerNowMs();
        if (remainingMs <= 0) {
          void verifyAndHandleExpiry();
        } else {
          // Passively validate session state on wake/tab switch without resetting idle clock
          void apiGet<AuthResponse>('/auth/me', undefined, {
            passive: true,
            skipActivityPing: true,
          })
            .then((res) => {
              if (typeof res.expiresAtMs === 'number') {
                if (typeof res.serverTimeMs === 'number') {
                  clockOffsetMsRef.current = res.serverTimeMs - Date.now();
                }
                sessionExpiresAtRef.current = Math.max(sessionExpiresAtRef.current, res.expiresAtMs);
                const rem = sessionExpiresAtRef.current - getServerNowMs();
                setSessionWarningSeconds(rem <= WARNING_THRESHOLD_MS ? Math.max(1, Math.ceil(rem / 1000)) : null);
              }
            })
            .catch(() => {
              // 401 handled cleanly by api.ts; transient errors ignored
            });
        }
      }
    };

    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    for (const evt of events) {
      window.addEventListener(evt, onActivityEvent, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      for (const evt of events) {
        window.removeEventListener(evt, onActivityEvent);
      }
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [user, broadcastSessionEvent, clearClientAuth, getServerNowMs, markUserActivity, notify]);

  const refreshProfile = useCallback(async () => {
    const data = await apiGet<AuthResponse>('/auth/me', undefined, { passive: true, skipActivityPing: true });
    await applyAuthPayload(data, 'activity');
  }, [applyAuthPayload]);

  const login = useCallback(
    async (identifier: string, password: string, rememberMe: boolean) => {
      const data = await apiPost<AuthResponse>('/auth/login', { identifier, password, rememberMe });
      await applyAuthPayload(data, 'login');
      notify('success', `Welcome back, ${data.user.full_name}`);
    },
    [applyAuthPayload, notify]
  );

  const bootstrapAdmin = useCallback(
    async (payload: { full_name: string; username: string; email: string; password: string }) => {
      const data = await apiPost<AuthResponse>('/auth/bootstrap-admin', payload);
      await applyAuthPayload(data, 'login');
      notify('success', 'Super Administrator configured. Velora workspace is ready for Bally Jute Company Limited.');
    },
    [applyAuthPayload, notify]
  );

  const logout = useCallback(async () => {
    const uid = userRef.current?.id || '';
    try {
      await apiPost('/auth/logout', {}, { suppressUnauthorized: true, skipActivityPing: true });
    } catch {
      // Clear local session regardless
    }
    clearClientAuth('unauthenticated');
    broadcastSessionEvent({
      userId: uid,
      lastActivityAtMs: Date.now(),
      expiresAtMs: 0,
      eventType: 'logout',
      updatedAtMs: Date.now(),
    });
    notify('info', 'Signed out securely.');
  }, [broadcastSessionEvent, clearClientAuth, notify]);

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
        authStatus,
        loading: authStatus === 'loading',
        initError,
        retryAuth: initializeAuth,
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
        themePreset,
        toggleTheme,
        lookups,
        refreshLookups,
        refreshProfile,
        can,
        login,
        bootstrapAdmin,
        logout,
        sessionWarningSeconds,
        extendSession,
        markUserActivity,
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
