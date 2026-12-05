/**
 * VELORA API Client
 * Security: Session Bearer token is strictly held in JS memory (never localStorage/sessionStorage).
 * Static Hosting Fallback: When deployed to GitHub Pages (*.github.io) or any static host without
 * the Node.js Express API server, requests automatically execute against the browser static engine.
 * On AI Studio preview and Ubuntu Server (port 3011), requests hit the live Express /api/v1 backend.
 */

let memorySessionToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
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

export function setUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function runStatic<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { handleStaticApiRequest } = await import('./staticEngine');
  try {
    return await handleStaticApiRequest<T>(method, path, body);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Request failed';
    const status = path.includes('/auth/login') ? 401 : 400;
    throw new ApiError(message, status);
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options?: { suppressUnauthorized?: boolean }
): Promise<T> {
  if (staticMode) {
    return runStatic<T>(method, path, body);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (memorySessionToken) {
    headers['Authorization'] = `Bearer ${memorySessionToken}`;
  }

  const res = await fetch(path.startsWith('/api') ? path : `/api/v1${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';

  // Static host detection: non-JSON 404/405 response (e.g. GitHub Pages, vite preview, static CDN)
  if (
    !res.ok &&
    (res.status === 404 || res.status === 405) &&
    !contentType.includes('application/json')
  ) {
    staticMode = true;
    return runStatic<T>(method, path, body);
  }

  const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};

  if (!res.ok) {
    if (
      res.status === 401 &&
      unauthorizedHandler &&
      !path.includes('/auth/login') &&
      !options?.suppressUnauthorized
    ) {
      unauthorizedHandler();
    }
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed with HTTP ${res.status}`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export function apiGet<T>(
  path: string,
  params?: Record<string, string | number | undefined | null>,
  options?: { suppressUnauthorized?: boolean }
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

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>('POST', path, body);
}

export function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return request<T>('PUT', path, body);
}

export function apiDelete<T>(path: string): Promise<T> {
  return request<T>('DELETE', path);
}
