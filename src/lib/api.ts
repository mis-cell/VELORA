/**
 * VELORA API Client
 * Security: Raw session bearer tokens are strictly held in JS memory (never localStorage/sessionStorage);
 * persistent authentication across browser refreshes and tabs uses HttpOnly server-managed cookies.
 * Static Hosting Fallback: When deployed to GitHub Pages (*.github.io) or a pure static host without
 * the Node.js Express API server, requests automatically execute against the browser static engine.
 */

let memorySessionToken: string | null = null;
let unauthorizedHandler: ((code?: string, message?: string) => void) | null = null;
let sessionSyncHandler: ((expiresAtMs: number, serverTimeMs?: number) => void) | null = null;
let activityPingHandler: (() => void) | null = null;
let sessionVerifyInFlight: Promise<'valid' | 'invalid' | 'transient_error'> | null = null;

let staticMode =
  typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');

export function isStaticMode(): boolean {
  return staticMode;
}

export function setSessionToken(token: string | null): void {
  memorySessionToken = token;
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

export function setUnauthorizedHandler(handler: (code?: string, message?: string) => void): void {
  unauthorizedHandler = handler;
}

export function setSessionSyncHandler(handler: ((expiresAtMs: number, serverTimeMs?: number) => void) | null): void {
  sessionSyncHandler = handler;
}

export function setActivityPingHandler(handler: (() => void) | null): void {
  activityPingHandler = handler;
}

export interface ApiRequestOptions {
  suppressUnauthorized?: boolean;
  passive?: boolean;
  skipActivityPing?: boolean;
  _retriedAfterVerify?: boolean;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  isTransient: boolean;
  constructor(message: string, status: number, code?: string, isTransient = false) {
    super(message);
    this.status = status;
    this.code = code;
    this.isTransient = isTransient;
  }
}

async function runStatic<T>(method: string, path: string, body?: unknown, options?: ApiRequestOptions): Promise<T> {
  const { handleStaticApiRequest } = await import('./staticEngine');
  try {
    const finalPath = options?.passive
      ? `${path}${path.includes('?') ? '&' : '?'}passive=1`
      : path;
    const result = await handleStaticApiRequest<T>(method, finalPath, body);
    if (!options?.passive && !options?.skipActivityPing && !path.includes('/auth/logout')) {
      activityPingHandler?.();
    }
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Request failed';
    const status =
      (err && typeof err === 'object' && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : null) ?? (path.includes('/auth/login') ? 401 : 400);
    const code =
      err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string'
        ? (err as { code: string }).code
        : undefined;
    if (status === 401 && unauthorizedHandler && !path.includes('/auth/login') && !options?.suppressUnauthorized) {
      unauthorizedHandler(code, message);
    }
    throw new ApiError(message, status, code, false);
  }
}

async function verifySessionWithServer(): Promise<'valid' | 'invalid' | 'transient_error'> {
  if (sessionVerifyInFlight) {
    return sessionVerifyInFlight;
  }

  sessionVerifyInFlight = (async () => {
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Velora-Passive': '1',
      };
      if (memorySessionToken) {
        headers['Authorization'] = `Bearer ${memorySessionToken}`;
      }
      const res = await fetch('/api/v1/auth/me?passive=1', {
        method: 'GET',
        headers,
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401) {
        return 'invalid';
      }
      if (!res.ok) {
        return 'transient_error';
      }
      const payload = (await res.json().catch(() => null)) as {
        expiresAtMs?: number;
        serverTimeMs?: number;
      } | null;
      if (payload && typeof payload.expiresAtMs === 'number') {
        sessionSyncHandler?.(payload.expiresAtMs, payload.serverTimeMs);
      }
      return 'valid';
    } catch {
      return 'transient_error';
    } finally {
      sessionVerifyInFlight = null;
    }
  })();

  return sessionVerifyInFlight;
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: ApiRequestOptions
): Promise<T> {
  if (staticMode) {
    return runStatic<T>(method, path, body, options);
  }

  const normalizedPath = path.startsWith('/api') ? path : `/api/v1${path}`;
  const requestUrl =
    options?.passive && !normalizedPath.includes('passive=')
      ? `${normalizedPath}${normalizedPath.includes('?') ? '&' : '?'}passive=1`
      : normalizedPath;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options?.passive) {
    headers['X-Velora-Passive'] = '1';
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (memorySessionToken) {
    headers['Authorization'] = `Bearer ${memorySessionToken}`;
  }

  let res: Response;
  try {
    res = await fetch(requestUrl, {
      method,
      headers,
      credentials: 'include',
      cache: 'no-store',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      'Network connection interrupted. Your session remains preserved—please check connectivity and try again.',
      0,
      'NETWORK_ERROR',
      true
    );
  }

  const contentType = res.headers.get('content-type') || '';

  // Static host detection ONLY when bootstrap-status returns non-JSON 404/405 (e.g. GitHub Pages / static CDN)
  if (
    path.startsWith('/auth/bootstrap-status') &&
    !res.ok &&
    (res.status === 404 || res.status === 405) &&
    !contentType.includes('application/json')
  ) {
    staticMode = true;
    return runStatic<T>(method, path, body, options);
  }

  const data = contentType.includes('application/json')
    ? ((await res.json().catch(() => ({}))) as Record<string, unknown>)
    : {};

  if (!res.ok) {
    const code = typeof data.code === 'string' ? data.code : undefined;
    const message =
      typeof data.error === 'string'
        ? data.error
        : res.status >= 502 && res.status <= 504
          ? `Server temporarily unavailable (HTTP ${res.status}). Please retry in a moment.`
          : `Request failed with HTTP ${res.status}`;
    const isTransient = res.status >= 500;

    // Never log out on 400, 403, 404, 429, 500, 502-504, or /auth/login failures.
    // On 401 from authenticated endpoints, coalesce passive session verification before triggering logout.
    if (
      res.status === 401 &&
      !path.includes('/auth/login') &&
      !path.includes('/auth/bootstrap-admin') &&
      !options?.suppressUnauthorized
    ) {
      if (path.startsWith('/auth/me') || path.startsWith('/auth/keepalive')) {
        unauthorizedHandler?.(code, message);
      } else {
        const verdict = await verifySessionWithServer();
        if (verdict === 'valid') {
          if (method === 'GET' && !options?._retriedAfterVerify) {
            return request<T>(method, path, body, { ...options, _retriedAfterVerify: true });
          }
          throw new ApiError(message, res.status, code, false);
        }
        if (verdict === 'invalid') {
          unauthorizedHandler?.(code, message);
        }
        // On transient_error, do NOT force logout
      }
    }

    throw new ApiError(message, res.status, code, isTransient);
  }

  if (data && typeof data === 'object' && typeof data.expiresAtMs === 'number') {
    sessionSyncHandler?.(
      data.expiresAtMs,
      typeof data.serverTimeMs === 'number' ? data.serverTimeMs : undefined
    );
  }
  if (!options?.passive && !options?.skipActivityPing && !path.includes('/auth/logout')) {
    activityPingHandler?.();
  }

  return data as T;
}

export function apiGet<T>(
  path: string,
  params?: Record<string, string | number | undefined | null>,
  options?: ApiRequestOptions
): Promise<T> {
  let url = path;
  if (params) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const qStr = qs.toString();
    if (qStr) url += (url.includes('?') ? '&' : '?') + qStr;
  }
  return request<T>('GET', url, undefined, options);
}

export function apiPost<T>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<T> {
  return request<T>('POST', path, body, options);
}

export function apiPut<T>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<T> {
  return request<T>('PUT', path, body, options);
}

export function apiPatch<T>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<T> {
  return request<T>('PATCH', path, body, options);
}

export function apiDelete<T>(path: string, options?: ApiRequestOptions): Promise<T> {
  return request<T>('DELETE', path, undefined, options);
}
