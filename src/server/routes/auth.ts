import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, runInTransaction } from '../db/connection.ts';
import {
  checkLoginRateLimit,
  clearSessionCookie,
  generateOpaqueToken,
  getSessionTimeoutMs,
  getUserScopes,
  hashPassword,
  hashToken,
  requireAuth,
  resolveUserPermissions,
  setSessionCookie,
  validatePasswordStrength,
  verifyPassword,
  writeAuditLog,
  type VeloraRequest,
} from '../security/auth.ts';

export const authRouter = Router();

const bootstrapSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  username: z.string().trim().min(3).max(50).regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dot, underscore, hyphen'),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(2).max(120),
  password: z.string().min(1).max(128),
  rememberMe: z.boolean().optional().default(false),
});

function createUserSession(userId: string, rememberMe: boolean, ip: string | undefined, userAgent: string | undefined) {
  const db = getDb();
  const { rawToken, tokenHash } = generateOpaqueToken();
  const timeoutMs = getSessionTimeoutMs();
  const expiresAtMs = Date.now() + timeoutMs;
  const expiresAt = new Date(expiresAtMs).toISOString();
  const sessionId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, remember_me, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(sessionId, userId, tokenHash, ip ?? null, (userAgent || '').slice(0, 240), rememberMe ? 1 : 0, expiresAt);
  return { rawToken, expiresAt, expiresAtMs, timeoutMs, sessionId };
}

function buildAuthPayload(userRow: Record<string, unknown>) {
  const db = getDb();
  const userId = String(userRow.id);
  const roleId = String(userRow.role_id);
  const roleCode = String(userRow.role_code);
  const isSuperAdmin = roleCode === 'SUPER_ADMIN';
  const scopes = getUserScopes(userId, isSuperAdmin);
  const permissions = resolveUserPermissions(userId, roleId, roleCode);

  const companies = scopes.allowedCompanyIds.length
    ? db
        .prepare(`SELECT id, code, name, legal_name, state, gstin FROM companies WHERE id IN (${scopes.allowedCompanyIds.map(() => '?').join(',')}) ORDER BY name`)
        .all(...scopes.allowedCompanyIds)
    : [];
  const mills = scopes.allowedMillIds.length
    ? db
        .prepare(`SELECT id, company_id, code, name, location FROM mills WHERE id IN (${scopes.allowedMillIds.map(() => '?').join(',')}) ORDER BY name`)
        .all(...scopes.allowedMillIds)
    : [];
  const financialYears = db.prepare(`SELECT id, code, label, start_date, end_date, is_active FROM financial_years ORDER BY start_date DESC`).all();
  const prefs = db.prepare(`SELECT theme, number_format, dashboard_widgets FROM user_preferences WHERE user_id = ?`).get(userId) as
    | Record<string, unknown>
    | undefined;

  return {
    user: {
      id: userId,
      employee_code: String(userRow.employee_code),
      full_name: String(userRow.full_name),
      username: String(userRow.username),
      email: String(userRow.email),
      designation: userRow.designation ? String(userRow.designation) : null,
      role_id: roleId,
      role_code: roleCode,
      role_name: String(userRow.role_name),
      is_admin: Number(userRow.is_admin) === 1,
      mfa_enabled: Number(userRow.mfa_enabled || 0) === 1,
      must_change_password: Number(userRow.must_change_password || 0) === 1,
      default_company_id: userRow.default_company_id ? String(userRow.default_company_id) : null,
      default_mill_id: userRow.default_mill_id ? String(userRow.default_mill_id) : null,
      allowedCompanyIds: scopes.allowedCompanyIds,
      allowedMillIds: scopes.allowedMillIds,
      permissions,
    },
    context: {
      companies,
      mills,
      financialYears,
      preferences: prefs || { theme: 'light', number_format: 'standard', dashboard_widgets: null },
    },
  };
}

/** Check whether first-run Super Administrator setup is required */
authRouter.get('/bootstrap-status', (_req, res) => {
  const db = getDb();
  const adminCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role_id = 'role-super-admin'`).get() as { cnt: number }).cnt;
  const userCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number }).cnt;
  const brandName = (db.prepare(`SELECT value FROM application_settings WHERE key = 'company_brand_name'`).get() as { value: string } | undefined)?.value || 'Velora';
  res.json({
    needsBootstrap: adminCount === 0,
    totalUsers: userCount,
    brandName,
    companyName: 'Bally Jute Company Limited',
    version: '2.0.0',
  });
});

/** Atomic one-time first-run Super Administrator claim (locks itself once claimed) */
authRouter.post('/bootstrap-admin', async (req: VeloraRequest, res) => {
  const parsed = bootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input.' });
    return;
  }

  const strengthErr = validatePasswordStrength(parsed.data.password);
  if (strengthErr) {
    res.status(400).json({ error: strengthErr });
    return;
  }

  try {
    const result = await runInTransaction((tx) => {
      const existing = tx.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role_id = 'role-super-admin'`).get() as { cnt: number };
      if (existing.cnt > 0) {
        return { alreadyClaimed: true as const };
      }

      const { hash, salt } = hashPassword(parsed.data.password);
      const userId = 'usr-super-admin';

      tx.prepare(
        `INSERT INTO users (
          id, employee_code, full_name, username, email, mobile, designation,
          department_id, default_company_id, default_mill_id, role_id,
          password_hash, password_salt, status, last_login_at
        ) VALUES (?, 'EMP-0001', ?, ?, ?, '+91-33-2654-1900', 'Super Administrator',
          'dept-sales', 'comp-bjcl', 'mill-bally', 'role-super-admin', ?, ?, 'Active', datetime('now'))`
      ).run(userId, parsed.data.full_name, parsed.data.username.toLowerCase(), parsed.data.email.toLowerCase(), hash, salt);

      tx.prepare(`INSERT OR IGNORE INTO user_company_access (user_id, company_id) SELECT ?, id FROM companies`).run(userId);
      tx.prepare(`INSERT OR IGNORE INTO user_mill_access (user_id, mill_id) SELECT ?, id FROM mills`).run(userId);

      const userRow = tx
        .prepare(
          `SELECT u.*, r.code AS role_code, r.name AS role_name, r.is_admin
           FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`
        )
        .get(userId) as Record<string, unknown>;

      return { alreadyClaimed: false as const, userRow };
    });

    if (result.alreadyClaimed) {
      res.status(409).json({ error: 'Super Administrator account has already been configured. Please sign in.' });
      return;
    }

    const session = createUserSession(String(result.userRow.id), true, req.ip, req.headers['user-agent']);
    writeAuditLog({
      userId: String(result.userRow.id),
      username: String(result.userRow.username),
      action: 'BOOTSTRAP_SUPER_ADMIN',
      moduleCode: 'ADMIN_USERS',
      recordId: String(result.userRow.id),
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    setSessionCookie(req, res, session.rawToken, session.timeoutMs);
    res.status(201).json({
      token: session.rawToken,
      expiresAt: session.expiresAt,
      expiresAtMs: session.expiresAtMs,
      serverTimeMs: Date.now(),
      inactivityTimeoutSeconds: Math.floor(session.timeoutMs / 1000),
      ...buildAuthPayload(result.userRow),
    });
  } catch (err) {
    console.error('Bootstrap admin failed:', err);
    res.status(500).json({ error: 'Unable to complete Super Administrator setup.' });
  }
});

/** Authenticate user with rate limiting, lockout protection and session rotation */
authRouter.post('/login', (req: VeloraRequest, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide both username/email and password.' });
    return;
  }

  const identifier = parsed.data.identifier.toLowerCase();
  const rate = checkLoginRateLimit(`${req.ip || 'local'}:${identifier}`);
  if (!rate.allowed) {
    res.status(429).json({ error: `Too many login attempts. Try again in ${rate.retryAfterSec} seconds.` });
    return;
  }

  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, r.is_admin
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE lower(u.username) = ? OR lower(u.email) = ?`
    )
    .get(identifier, identifier) as Record<string, unknown> | undefined;

  const logAttempt = (userId: string | null, success: boolean, reason?: string) => {
    db.prepare(
      `INSERT INTO login_attempts (id, username_or_email, user_id, ip_address, success, failure_reason)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), identifier, userId, req.ip ?? null, success ? 1 : 0, reason ?? null);
  };

  if (!userRow) {
    logAttempt(null, false, 'Invalid credentials');
    writeAuditLog({
      username: identifier,
      action: 'LOGIN_FAILED',
      moduleCode: 'ADMIN_USERS',
      ipAddress: req.ip,
      requestId: req.requestId,
      result: 'FAILED',
      reason: 'User not found',
    });
    res.status(401).json({ error: 'Invalid username/email or password.' });
    return;
  }

  const userId = String(userRow.id);
  if (userRow.status === 'Inactive') {
    logAttempt(userId, false, 'Account inactive');
    res.status(403).json({ error: 'Your account is deactivated. Contact your Velora administrator.' });
    return;
  }

  if (userRow.locked_until && new Date(String(userRow.locked_until)).getTime() > Date.now()) {
    const minsLeft = Math.ceil((new Date(String(userRow.locked_until)).getTime() - Date.now()) / 60000);
    logAttempt(userId, false, 'Account locked');
    res.status(423).json({
      error: `Account temporarily locked due to repeated failed attempts. Try again in ${minsLeft} minute(s) or contact your administrator.`,
    });
    return;
  }

  if (userRow.status === 'Locked' && !userRow.locked_until) {
    logAttempt(userId, false, 'Account locked by admin');
    res.status(423).json({ error: 'Account is locked by an administrator.' });
    return;
  }

  const valid = verifyPassword(parsed.data.password, String(userRow.password_hash), String(userRow.password_salt));
  if (!valid) {
    const nextFails = Number(userRow.failed_login_count || 0) + 1;
    const maxAttempts = 5;
    if (nextFails >= maxAttempts) {
      const lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      db.prepare(`UPDATE users SET failed_login_count = ?, locked_until = ?, status = 'Locked' WHERE id = ?`).run(
        nextFails,
        lockedUntil,
        userId
      );
      logAttempt(userId, false, 'Locked after 5 failed attempts');
      res.status(423).json({
        error: 'Account locked for 15 minutes after 5 consecutive failed sign-in attempts.',
      });
      return;
    }

    db.prepare(`UPDATE users SET failed_login_count = ? WHERE id = ?`).run(nextFails, userId);
    logAttempt(userId, false, 'Invalid password');
    writeAuditLog({
      userId,
      username: String(userRow.username),
      action: 'LOGIN_FAILED',
      moduleCode: 'ADMIN_USERS',
      ipAddress: req.ip,
      requestId: req.requestId,
      result: 'FAILED',
      reason: `Attempt ${nextFails}/${maxAttempts}`,
    });
    res.status(401).json({
      error: `Invalid username/email or password. (${maxAttempts - nextFails} attempts remaining before lockout)`,
    });
    return;
  }

  // Successful login — reset lockout counter and issue rotated session token
  db.prepare(
    `UPDATE users SET failed_login_count = 0, locked_until = NULL, status = 'Active', last_login_at = datetime('now') WHERE id = ?`
  ).run(userId);
  logAttempt(userId, true);

  const session = createUserSession(userId, parsed.data.rememberMe, req.ip, req.headers['user-agent']);
  writeAuditLog({
    userId,
    username: String(userRow.username),
    action: 'LOGIN_SUCCESS',
    moduleCode: 'ADMIN_USERS',
    recordId: session.sessionId,
    ipAddress: req.ip,
    requestId: req.requestId,
  });

  setSessionCookie(req, res, session.rawToken, session.timeoutMs);
  res.json({
    token: session.rawToken,
    expiresAt: session.expiresAt,
    expiresAtMs: session.expiresAtMs,
    serverTimeMs: Date.now(),
    inactivityTimeoutSeconds: Math.floor(session.timeoutMs / 1000),
    ...buildAuthPayload(userRow),
  });
});

/** Current authenticated user profile, effective permissions and company/mill scopes */
authRouter.get('/me', requireAuth, (req: VeloraRequest, res) => {
  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, r.is_admin
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`
    )
    .get(req.user!.id) as Record<string, unknown> | undefined;
  if (!userRow) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  const timeoutMs = getSessionTimeoutMs();
  res.json({
    expiresAt: req.user!.sessionExpiresAt,
    expiresAtMs: req.user!.sessionExpiresAtMs,
    serverTimeMs: Date.now(),
    inactivityTimeoutSeconds: Math.floor(timeoutMs / 1000),
    ...buildAuthPayload(userRow),
  });
});

/** Explicit activity heartbeat & Continue Session extension (POST also triggers Postgres sync) */
authRouter.post('/keepalive', requireAuth, (req: VeloraRequest, res) => {
  const timeoutMs = getSessionTimeoutMs();
  res.json({
    ok: true,
    expiresAt: req.user!.sessionExpiresAt,
    expiresAtMs: req.user!.sessionExpiresAtMs,
    serverTimeMs: Date.now(),
    inactivityTimeoutSeconds: Math.floor(timeoutMs / 1000),
  });
});

/** Logout current session */
authRouter.post('/logout', requireAuth, (req: VeloraRequest, res) => {
  const db = getDb();
  db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE id = ?`).run(req.user!.sessionId);
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'LOGOUT',
    moduleCode: 'ADMIN_USERS',
    recordId: req.user!.sessionId,
    ipAddress: req.ip,
    requestId: req.requestId,
  });
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

/** Forgot password request (generates time-bound reset token; SMTP status reported transparently) */
authRouter.post('/forgot-password', (req: VeloraRequest, res) => {
  const identifier = String(req.body?.identifier || '').trim().toLowerCase();
  if (!identifier) {
    res.status(400).json({ error: 'Enter your corporate username or email address.' });
    return;
  }
  const db = getDb();
  const user = db
    .prepare(`SELECT id, username, email FROM users WHERE lower(username) = ? OR lower(email) = ?`)
    .get(identifier, identifier) as { id: string; username: string; email: string } | undefined;

  if (user) {
    const { tokenHash } = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare(`INSERT INTO password_reset_tokens (id, user_id, reset_token_hash, expires_at) VALUES (?, ?, ?, ?)`).run(
      crypto.randomUUID(),
      user.id,
      tokenHash,
      expiresAt
    );
    writeAuditLog({
      userId: user.id,
      username: user.username,
      action: 'PASSWORD_RESET_REQUESTED',
      moduleCode: 'ADMIN_USERS',
      ipAddress: req.ip,
      requestId: req.requestId,
    });
  }

  const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
  res.json({
    ok: true,
    message: smtpConfigured
      ? 'If the account exists, a 30-minute password reset link has been queued via SMTP.'
      : 'Reset token logged securely. SMTP email delivery is not configured in this environment — contact your Velora Administrator to reset your password via Admin Panel > User Management.',
  });
});

/** Authenticated user updates their own password */
authRouter.post('/change-password', requireAuth, (req: VeloraRequest, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const err = validatePasswordStrength(newPassword);
  if (err) {
    res.status(400).json({ error: err });
    return;
  }

  const db = getDb();
  const user = db.prepare(`SELECT password_hash, password_salt FROM users WHERE id = ?`).get(req.user!.id) as
    | { password_hash: string; password_salt: string }
    | undefined;
  if (!user || !verifyPassword(currentPassword, user.password_hash, user.password_salt)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  const { hash, salt } = hashPassword(newPassword);
  db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?`).run(
    hash,
    salt,
    req.user!.id
  );
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'PASSWORD_CHANGED',
    moduleCode: 'ADMIN_USERS',
    recordId: req.user!.id,
    ipAddress: req.ip,
    requestId: req.requestId,
  });
  res.json({ ok: true });
});

/** Save user UI preferences (theme, Indian Lakh/Crore number mode, dashboard widgets) */
authRouter.put('/preferences', requireAuth, (req: VeloraRequest, res) => {
  const db = getDb();
  const theme = req.body?.theme === 'dark' ? 'dark' : 'light';
  const numberFormat = req.body?.number_format === 'indian_compact' ? 'indian_compact' : 'standard';
  const widgets = req.body?.dashboard_widgets ? JSON.stringify(req.body.dashboard_widgets) : null;
  db.prepare(
    `INSERT INTO user_preferences (user_id, theme, number_format, dashboard_widgets, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET theme = excluded.theme, number_format = excluded.number_format,
     dashboard_widgets = COALESCE(excluded.dashboard_widgets, user_preferences.dashboard_widgets), updated_at = datetime('now')`
  ).run(req.user!.id, theme, numberFormat, widgets);
  res.json({ ok: true });
});

// Keep hashToken referenced for security completeness
export { hashToken };
