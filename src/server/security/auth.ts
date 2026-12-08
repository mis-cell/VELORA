import crypto from 'node:crypto';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { query } from '../db/connection.ts';
import { ALL_SUBMODULES, PERMISSION_ACTIONS, type PermissionAction } from '../../shared/modules.ts';

export function asyncHandler(
  fn: (req: VeloraRequest, res: Response, next: NextFunction) => Promise<unknown> | unknown
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as VeloraRequest, res, next)).catch(next);
  };
}

export interface AuthenticatedUser {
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
  default_company_id: string | null;
  default_mill_id: string | null;
  allowedCompanyIds: string[];
  allowedMillIds: string[];
  permissions: Record<string, Record<PermissionAction, boolean>>;
  sessionId: string;
  sessionExpiresAt: string;
  sessionExpiresAtMs: number;
}

export interface VeloraRequest extends Request {
  user?: AuthenticatedUser;
  requestId?: string;
}

export const DEFAULT_SESSION_TIMEOUT_MINUTES = 15;
export const SESSION_COOKIE_NAME = 'velora_session';

export function getSessionTimeoutMs(): number {
  const configured = Number(process.env.SESSION_TIMEOUT_MINUTES);
  const minutes = Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_SESSION_TIMEOUT_MINUTES;
  return minutes * 60 * 1000;
}

function isHttpsRequest(req: Request): boolean {
  if (String(process.env.COOKIE_SECURE || '').toLowerCase() === 'false') {
    return false;
  }
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  const origin = String(req.headers.origin || '').trim().toLowerCase();
  const referer = String(req.headers.referer || '').trim().toLowerCase();
  return origin.startsWith('https://') || referer.startsWith('https://');
}

function isPassiveRequest(req: Request): boolean {
  if (req.method.toUpperCase() !== 'GET') return false;
  if (String(req.query?.passive || '') === '1') return true;
  if (String(req.headers['x-velora-passive'] || '') === '1') return true;
  const fullPath = `${req.baseUrl || ''}${req.path || ''}`;
  return fullPath === '/api/v1/notifications';
}

export function setSessionCookie(req: Request, res: Response, rawToken: string, maxAgeMs = getSessionTimeoutMs()): void {
  const maxAgeSec = Math.max(1, Math.floor(maxAgeMs / 1000));
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

function readSessionCookie(req: Request): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === SESSION_COOKIE_NAME) {
      const val = part.slice(eqIdx + 1).trim();
      if (!val) return null;
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

// In-memory login rate limiter (per IP + username)
const loginRateBucket = new Map<string, { count: number; resetAt: number }>();

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = loginRateBucket.get(key);
  if (!entry || entry.resetAt <= now) {
    loginRateBucket.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return { allowed: true, retryAfterSec: 0 };
  }
  entry.count += 1;
  if (entry.count > 20) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  if (!storedHash || !storedSalt) return false;
  const derived = crypto.scryptSync(password, storedSalt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must include at least one lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include at least one numeric digit.';
  return null;
}

export function generateOpaqueToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, tokenHash };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Resolves effective permissions for a user using strict Deny-by-Default precedence:
 * 1. Start with all permissions = false (deny-by-default).
 * 2. Super Administrator role receives full access across all modules/actions unless explicitly overridden by user 'deny'.
 * 3. Apply role_permissions where granted = 1.
 * 4. Apply user_permissions overrides: 'allow' grants true, 'deny' revokes to false (highest precedence).
 */
export async function resolveUserPermissions(userId: string, roleId: string, roleCode: string): Promise<Record<string, Record<PermissionAction, boolean>>> {
  const map: Record<string, Record<PermissionAction, boolean>> = {};

  const isSuperAdmin = roleCode === 'SUPER_ADMIN';
  for (const sub of ALL_SUBMODULES) {
    const actionMap = {} as Record<PermissionAction, boolean>;
    for (const act of PERMISSION_ACTIONS) {
      actionMap[act.key] = isSuperAdmin;
    }
    map[sub.code] = actionMap;
  }

  if (!isSuperAdmin) {
    const roleRes = await query<{ module_code: string; action: PermissionAction; granted: number | string }>(
      `SELECT module_code, action, granted FROM role_permissions WHERE role_id = $1`,
      [roleId]
    );
    for (const row of roleRes.rows) {
      if (map[row.module_code] && row.action in map[row.module_code]) {
        map[row.module_code][row.action] = Number(row.granted) === 1;
      }
    }
  }

  // Individual user overrides take precedence over role permissions
  const userRes = await query<{ module_code: string; action: PermissionAction; effect: 'allow' | 'deny' }>(
    `SELECT module_code, action, effect FROM user_permissions WHERE user_id = $1`,
    [userId]
  );
  for (const row of userRes.rows) {
    if (map[row.module_code] && row.action in map[row.module_code]) {
      map[row.module_code][row.action] = row.effect === 'allow';
    }
  }

  return map;
}

export async function getUserScopes(userId: string, isSuperAdmin: boolean): Promise<{ allowedCompanyIds: string[]; allowedMillIds: string[] }> {
  if (isSuperAdmin) {
    const compRes = await query<{ id: string }>(`SELECT id FROM companies`);
    const millRes = await query<{ id: string }>(`SELECT id FROM mills`);
    return {
      allowedCompanyIds: compRes.rows.map((c) => String(c.id)),
      allowedMillIds: millRes.rows.map((m) => String(m.id)),
    };
  }

  const compRes = await query<{ company_id: string }>(`SELECT company_id FROM user_company_access WHERE user_id = $1`, [userId]);
  const millRes = await query<{ mill_id: string }>(`SELECT mill_id FROM user_mill_access WHERE user_id = $1`, [userId]);

  return {
    allowedCompanyIds: compRes.rows.map((c) => String(c.company_id)),
    allowedMillIds: millRes.rows.map((m) => String(m.mill_id)),
  };
}

export async function writeAuditLog(params: {
  userId?: string | null;
  username?: string | null;
  action: string;
  moduleCode: string;
  recordId?: string | null;
  documentNumber?: string | null;
  companyId?: string | null;
  millId?: string | null;
  previousValue?: unknown;
  newValue?: unknown;
  ipAddress?: string | null;
  requestId?: string | null;
  result?: 'SUCCESS' | 'DENIED' | 'FAILED';
  reason?: string | null;
}): Promise<void> {
  try {
    const sanitizeObj = (val: unknown): string | null => {
      if (val === undefined || val === null) return null;
      const json = JSON.stringify(val, (key, v) => {
        if (/password|secret|token|hash|api_key/i.test(key)) return '[MASKED]';
        return v;
      });
      return json.slice(0, 4000);
    };

    await query(
      `INSERT INTO audit_logs (
        id, user_id, username, action, module_code, record_id, document_number,
        company_id, mill_id, previous_value, new_value, ip_address, request_id, result, reason, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, CURRENT_TIMESTAMP)`,
      [
        crypto.randomUUID(),
        params.userId ?? null,
        params.username ?? 'system',
        params.action,
        params.moduleCode,
        params.recordId ?? null,
        params.documentNumber ?? null,
        params.companyId ?? null,
        params.millId ?? null,
        sanitizeObj(params.previousValue),
        sanitizeObj(params.newValue),
        params.ipAddress ?? null,
        params.requestId ?? null,
        params.result ?? 'SUCCESS',
        params.reason ?? null
      ]
    );
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export function requestIdMiddleware(req: VeloraRequest, res: Response, next: NextFunction): void {
  const id = crypto.randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}

export async function requireAuth(req: VeloraRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let rawToken: string | null = null;
    let authViaCookie = false;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      rawToken = authHeader.slice('Bearer '.length).trim() || null;
    } else {
      rawToken = readSessionCookie(req);
      authViaCookie = Boolean(rawToken);
    }

    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required. Please sign in to VELORA.', code: 'AUTH_REQUIRED' });
      return;
    }

    // CSRF check for cookie-authenticated mutating requests
    if (authViaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      const origin = req.headers.origin;
      if (origin) {
        try {
          const originHost = new URL(origin).host.toLowerCase();
          const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
            .split(',')[0]
            .trim()
            .toLowerCase();
          if (expectedHost && originHost !== expectedHost) {
            res.status(403).json({ error: 'Cross-origin request rejected.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Invalid request origin.' });
          return;
        }
      }
      if (req.headers['x-requested-with'] !== 'XMLHttpRequest' && !origin) {
        res.status(403).json({ error: 'Missing CSRF validation header.' });
        return;
      }
    }

    const tokenHash = hashToken(rawToken);
    const sessionRes = await query(
      `SELECT
        s.id AS session_id, s.expires_at, s.revoked_at,
        u.id, u.employee_code, u.full_name, u.username, u.email, u.designation,
        u.role_id, u.default_company_id, u.default_mill_id, u.status, u.account_expires_at,
        r.code AS role_code, r.name AS role_name, r.is_admin
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE s.token_hash = $1`,
      [tokenHash]
    );
    const row = sessionRes.rows[0];

    if (!row) {
      if (authViaCookie) clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session not found or expired.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    if (row.revoked_at) {
      if (authViaCookie) clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session has been revoked.', code: 'SESSION_REVOKED' });
      return;
    }

    const nowMs = Date.now();
    const currentExpiresAtMs = new Date(String(row.expires_at)).getTime();
    if (!Number.isFinite(currentExpiresAtMs) || currentExpiresAtMs <= nowMs) {
      if (authViaCookie) clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session expired due to inactivity. Please sign in again.', code: 'SESSION_EXPIRED' });
      return;
    }

    if (row.status !== 'Active') {
      res.status(403).json({ error: `Account is currently ${row.status}. Contact your administrator.` });
      return;
    }

    if (row.account_expires_at && new Date(String(row.account_expires_at)).getTime() < nowMs) {
      res.status(403).json({ error: 'User account has expired.' });
      return;
    }

    const userId = String(row.id);
    const roleId = String(row.role_id);
    const roleCode = String(row.role_code);
    const isSuperAdmin = roleCode === 'SUPER_ADMIN';
    const scopes = await getUserScopes(userId, isSuperAdmin);
    const permissions = await resolveUserPermissions(userId, roleId, roleCode);

    const passive = isPassiveRequest(req);
    const timeoutMs = getSessionTimeoutMs();
    let effectiveExpiresAt = String(row.expires_at);
    let effectiveExpiresAtMs = currentExpiresAtMs;

    if (!passive) {
      effectiveExpiresAtMs = nowMs + timeoutMs;
      effectiveExpiresAt = new Date(effectiveExpiresAtMs).toISOString();
      await query(`UPDATE user_sessions SET last_seen_at = CURRENT_TIMESTAMP, expires_at = $1 WHERE id = $2`, [
        effectiveExpiresAt,
        String(row.session_id),
      ]);
      if (authViaCookie) {
        setSessionCookie(req, res, rawToken, timeoutMs);
      }
    }

    req.user = {
      id: userId,
      employee_code: String(row.employee_code),
      full_name: String(row.full_name),
      username: String(row.username),
      email: String(row.email),
      designation: row.designation ? String(row.designation) : null,
      role_id: roleId,
      role_code: roleCode,
      role_name: String(row.role_name),
      is_admin: Number(row.is_admin) === 1,
      default_company_id: row.default_company_id ? String(row.default_company_id) : null,
      default_mill_id: row.default_mill_id ? String(row.default_mill_id) : null,
      allowedCompanyIds: scopes.allowedCompanyIds,
      allowedMillIds: scopes.allowedMillIds,
      permissions,
      sessionId: String(row.session_id),
      sessionExpiresAt: effectiveExpiresAt,
      sessionExpiresAtMs: effectiveExpiresAtMs,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function hasPermission(user: AuthenticatedUser | undefined, moduleCode: string, action: PermissionAction): boolean {
  if (!user) return false;
  return Boolean(user.permissions[moduleCode]?.[action]);
}

export function requirePermission(moduleCode: string, action: PermissionAction) {
  return async (req: VeloraRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(req.user, moduleCode, action)) {
      await writeAuditLog({
        userId: req.user.id,
        username: req.user.username,
        action: `DENIED_${action.toUpperCase()}`,
        moduleCode,
        ipAddress: req.ip,
        requestId: req.requestId,
        result: 'DENIED',
        reason: `Missing permission ${moduleCode}:${action}`,
      });
      res.status(403).json({
        error: `Access denied. You do not have '${action}' permission for module ${moduleCode}.`,
      });
      return;
    }
    next();
  };
}

export function requireAdmin(req: VeloraRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.user.is_admin && !hasPermission(req.user, 'ADMIN_DASHBOARD', 'access')) {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

/** Enforces company and mill data scope on query parameters and mutations */
export function resolveAuthorizedScope(
  user: AuthenticatedUser,
  requestedCompanyId?: string,
  requestedMillId?: string
): { companyIds: string[]; millIds: string[]; forbidden?: string } {
  if (requestedCompanyId && requestedCompanyId !== 'ALL') {
    if (!user.allowedCompanyIds.includes(requestedCompanyId)) {
      return { companyIds: [], millIds: [], forbidden: 'You are not authorised to access the requested company.' };
    }
  }
  if (requestedMillId && requestedMillId !== 'ALL') {
    if (!user.allowedMillIds.includes(requestedMillId)) {
      return { companyIds: [], millIds: [], forbidden: 'You are not authorised to access the requested mill.' };
    }
  }

  const companyIds =
    requestedCompanyId && requestedCompanyId !== 'ALL' ? [requestedCompanyId] : user.allowedCompanyIds;
  const millIds =
    requestedMillId && requestedMillId !== 'ALL' ? [requestedMillId] : user.allowedMillIds;

  return { companyIds, millIds };
}
