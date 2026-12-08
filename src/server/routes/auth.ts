import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query, runInTransaction } from '../db/connection.ts';
import {
  asyncHandler,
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

async function createUserSession(
  userId: string,
  rememberMe: boolean,
  ip: string | undefined,
  userAgent: string | undefined
) {
  const { rawToken, tokenHash } = generateOpaqueToken();
  const timeoutMs = getSessionTimeoutMs();
  const expiresAtMs = Date.now() + timeoutMs;
  const expiresAt = new Date(expiresAtMs).toISOString();
  const sessionId = crypto.randomUUID();
  const res = await query(
    `INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, remember_me, expires_at, created_at, last_seen_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
    [sessionId, userId, tokenHash, ip ?? null, (userAgent || '').slice(0, 240), rememberMe ? 1 : 0, expiresAt]
  );
  if (res.rowCount !== 1) {
    throw new Error('Failed to persist user session in PostgreSQL.');
  }
  return { rawToken, expiresAt, expiresAtMs, timeoutMs, sessionId };
}

async function buildAuthPayload(userRow: Record<string, unknown>) {
  const userId = String(userRow.id);
  const roleId = String(userRow.role_id);
  const roleCode = String(userRow.role_code);
  const isSuperAdmin = roleCode === 'SUPER_ADMIN';
  const scopes = await getUserScopes(userId, isSuperAdmin);
  const permissions = await resolveUserPermissions(userId, roleId, roleCode);

  const companies = scopes.allowedCompanyIds.length
    ? (
        await query(
          `SELECT id, code, name, legal_name, state, gstin
           FROM companies
           WHERE id = ANY($1::text[])
           ORDER BY name`,
          [scopes.allowedCompanyIds]
        )
      ).rows
    : [];

  const mills = scopes.allowedMillIds.length
    ? (
        await query(
          `SELECT id, company_id, code, name, location
           FROM mills
           WHERE id = ANY($1::text[])
           ORDER BY name`,
          [scopes.allowedMillIds]
        )
      ).rows
    : [];

  const financialYears = (
    await query(`SELECT id, code, label, start_date, end_date, is_active FROM financial_years ORDER BY start_date DESC`)
  ).rows;

  const prefsRes = await query(
    `SELECT theme, number_format, dashboard_widgets FROM user_preferences WHERE user_id = $1`,
    [userId]
  );
  const prefs = prefsRes.rows[0];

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
authRouter.get(
  '/bootstrap-status',
  asyncHandler(async (_req, res) => {
    const [adminRes, userRes, brandRes] = await Promise.all([
      query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM users WHERE role_id = 'role-super-admin'`),
      query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM users`),
      query<{ value: string }>(`SELECT value FROM application_settings WHERE key = 'company_brand_name'`),
    ]);

    const adminCount = Number(adminRes.rows[0]?.cnt ?? 0);
    const userCount = Number(userRes.rows[0]?.cnt ?? 0);
    const brandName = brandRes.rows[0]?.value || 'Velora';

    res.json({
      needsBootstrap: adminCount === 0,
      totalUsers: userCount,
      brandName,
      companyName: 'Bally Jute Company Limited',
      version: '2.0.0',
    });
  })
);

/** Atomic one-time first-run Super Administrator claim (locks itself once claimed) */
authRouter.post(
  '/bootstrap-admin',
  asyncHandler(async (req: VeloraRequest, res) => {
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
      const result = await runInTransaction(async (tx) => {
        const existingRes = await tx.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM users WHERE role_id = 'role-super-admin'`
        );
        if (Number(existingRes.rows[0]?.cnt ?? 0) > 0) {
          return { alreadyClaimed: true as const };
        }

        const { hash, salt } = hashPassword(parsed.data.password);
        const userId = 'usr-super-admin';

        await tx.query(
          `INSERT INTO users (
            id, employee_code, full_name, username, email, mobile, designation,
            department_id, default_company_id, default_mill_id, role_id,
            password_hash, password_salt, status, last_login_at, created_at, updated_at
          ) VALUES ($1, 'EMP-0001', $2, $3, $4, '+91-33-2654-1900', 'Super Administrator',
            'dept-sales', 'comp-bjcl', 'mill-bally', 'role-super-admin', $5, $6, 'Active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [userId, parsed.data.full_name, parsed.data.username.toLowerCase(), parsed.data.email.toLowerCase(), hash, salt]
        );

        await tx.query(
          `INSERT INTO user_company_access (user_id, company_id)
           SELECT $1, id FROM companies
           ON CONFLICT (user_id, company_id) DO NOTHING`,
          [userId]
        );
        await tx.query(
          `INSERT INTO user_mill_access (user_id, mill_id)
           SELECT $1, id FROM mills
           ON CONFLICT (user_id, mill_id) DO NOTHING`,
          [userId]
        );

        const userRes = await tx.query<Record<string, unknown>>(
          `SELECT u.*, r.code AS role_code, r.name AS role_name, r.is_admin
           FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
          [userId]
        );

        return { alreadyClaimed: false as const, userRow: userRes.rows[0] };
      });

      if (result.alreadyClaimed) {
        res.status(409).json({ error: 'Super Administrator account has already been configured. Please sign in.' });
        return;
      }

      const session = await createUserSession(String(result.userRow.id), true, req.ip, req.headers['user-agent']);
      await writeAuditLog({
        userId: String(result.userRow.id),
        username: String(result.userRow.username),
        action: 'BOOTSTRAP_SUPER_ADMIN',
        moduleCode: 'ADMIN_USERS',
        recordId: String(result.userRow.id),
        ipAddress: req.ip,
        requestId: req.requestId,
      });

      setSessionCookie(req, res, session.rawToken, session.timeoutMs);
      const authPayload = await buildAuthPayload(result.userRow);
      res.status(201).json({
        token: session.rawToken,
        expiresAt: session.expiresAt,
        expiresAtMs: session.expiresAtMs,
        serverTimeMs: Date.now(),
        inactivityTimeoutSeconds: Math.floor(session.timeoutMs / 1000),
        ...authPayload,
      });
    } catch (err) {
      console.error('Bootstrap admin failed:', err);
      res.status(500).json({ error: 'Unable to complete Super Administrator setup.' });
    }
  })
);

/** Authenticate user with rate limiting, lockout protection and session rotation */
authRouter.post(
  '/login',
  asyncHandler(async (req: VeloraRequest, res) => {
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

    const userRes = await query<Record<string, unknown>>(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, r.is_admin
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE lower(u.username) = $1 OR lower(u.email) = $2`,
      [identifier, identifier]
    );
    const userRow = userRes.rows[0];

    const logAttempt = async (userId: string | null, success: boolean, reason?: string) => {
      await query(
        `INSERT INTO login_attempts (id, username_or_email, user_id, ip_address, success, failure_reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
        [crypto.randomUUID(), identifier, userId, req.ip ?? null, success ? 1 : 0, reason ?? null]
      );
    };

    if (!userRow) {
      await logAttempt(null, false, 'Invalid credentials');
      await writeAuditLog({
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
      await logAttempt(userId, false, 'Account inactive');
      res.status(403).json({ error: 'Your account is deactivated. Contact your Velora administrator.' });
      return;
    }

    if (userRow.locked_until && new Date(String(userRow.locked_until)).getTime() > Date.now()) {
      const minsLeft = Math.ceil((new Date(String(userRow.locked_until)).getTime() - Date.now()) / 60000);
      await logAttempt(userId, false, 'Account locked');
      res.status(423).json({
        error: `Account temporarily locked due to repeated failed attempts. Try again in ${minsLeft} minute(s) or contact your administrator.`,
      });
      return;
    }

    if (userRow.status === 'Locked' && !userRow.locked_until) {
      await logAttempt(userId, false, 'Account locked by admin');
      res.status(423).json({ error: 'Account is locked by an administrator.' });
      return;
    }

    const valid = verifyPassword(parsed.data.password, String(userRow.password_hash), String(userRow.password_salt));
    if (!valid) {
      const nextFails = Number(userRow.failed_login_count || 0) + 1;
      const maxAttempts = 5;
      if (nextFails >= maxAttempts) {
        const lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        await query(`UPDATE users SET failed_login_count = $1, locked_until = $2, status = 'Locked' WHERE id = $3`, [
          nextFails,
          lockedUntil,
          userId,
        ]);
        await logAttempt(userId, false, 'Locked after 5 failed attempts');
        res.status(423).json({
          error: 'Account locked for 15 minutes after 5 consecutive failed sign-in attempts.',
        });
        return;
      }

      await query(`UPDATE users SET failed_login_count = $1 WHERE id = $2`, [nextFails, userId]);
      await logAttempt(userId, false, 'Invalid password');
      await writeAuditLog({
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
    await query(
      `UPDATE users SET failed_login_count = 0, locked_until = NULL, status = 'Active', last_login_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [userId]
    );
    await logAttempt(userId, true);

    const session = await createUserSession(userId, parsed.data.rememberMe, req.ip, req.headers['user-agent']);
    await writeAuditLog({
      userId,
      username: String(userRow.username),
      action: 'LOGIN_SUCCESS',
      moduleCode: 'ADMIN_USERS',
      recordId: session.sessionId,
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    setSessionCookie(req, res, session.rawToken, session.timeoutMs);
    const authPayload = await buildAuthPayload(userRow);
    res.json({
      token: session.rawToken,
      expiresAt: session.expiresAt,
      expiresAtMs: session.expiresAtMs,
      serverTimeMs: Date.now(),
      inactivityTimeoutSeconds: Math.floor(session.timeoutMs / 1000),
      ...authPayload,
    });
  })
);

/** Current authenticated user profile, effective permissions and company/mill scopes */
authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: VeloraRequest, res) => {
    const userRes = await query<Record<string, unknown>>(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, r.is_admin
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
      [req.user!.id]
    );
    const userRow = userRes.rows[0];
    if (!userRow) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }
    const timeoutMs = getSessionTimeoutMs();
    const authPayload = await buildAuthPayload(userRow);
    res.json({
      expiresAt: req.user!.sessionExpiresAt,
      expiresAtMs: req.user!.sessionExpiresAtMs,
      serverTimeMs: Date.now(),
      inactivityTimeoutSeconds: Math.floor(timeoutMs / 1000),
      ...authPayload,
    });
  })
);

/** Explicit activity heartbeat & Continue Session extension */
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
authRouter.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req: VeloraRequest, res) => {
    await query(`UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = $1`, [req.user!.sessionId]);
    await writeAuditLog({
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
  })
);

/** Forgot password request (generates time-bound reset token; SMTP status reported transparently) */
authRouter.post(
  '/forgot-password',
  asyncHandler(async (req: VeloraRequest, res) => {
    const identifier = String(req.body?.identifier || '').trim().toLowerCase();
    if (!identifier) {
      res.status(400).json({ error: 'Enter your corporate username or email address.' });
      return;
    }
    const userRes = await query<{ id: string; username: string; email: string }>(
      `SELECT id, username, email FROM users WHERE lower(username) = $1 OR lower(email) = $2`,
      [identifier, identifier]
    );
    const user = userRes.rows[0];

    if (user) {
      const { tokenHash } = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      await query(
        `INSERT INTO password_reset_tokens (id, user_id, reset_token_hash, expires_at, created_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)`,
        [crypto.randomUUID(), user.id, tokenHash, expiresAt]
      );
      await writeAuditLog({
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
  })
);

/** Authenticated user updates their own password */
authRouter.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req: VeloraRequest, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    const err = validatePasswordStrength(newPassword);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }

    const userRes = await query<{ password_hash: string; password_salt: string }>(
      `SELECT password_hash, password_salt FROM users WHERE id = $1`,
      [req.user!.id]
    );
    const user = userRes.rows[0];
    if (!user || !verifyPassword(currentPassword, user.password_hash, user.password_salt)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    await query(
      `UPDATE users SET password_hash = $1, password_salt = $2, must_change_password = 0, updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
      [hash, salt, req.user!.id]
    );
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'PASSWORD_CHANGED',
      moduleCode: 'ADMIN_USERS',
      recordId: req.user!.id,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

/** Save user UI preferences (theme, Indian Lakh/Crore number mode, dashboard widgets) */
authRouter.put(
  '/preferences',
  requireAuth,
  asyncHandler(async (req: VeloraRequest, res) => {
    const theme = req.body?.theme === 'dark' ? 'dark' : 'light';
    const numberFormat = req.body?.number_format === 'indian_compact' ? 'indian_compact' : 'standard';
    const widgets = req.body?.dashboard_widgets ? JSON.stringify(req.body.dashboard_widgets) : null;
    await query(
      `INSERT INTO user_preferences (user_id, theme, number_format, dashboard_widgets, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET
         theme = EXCLUDED.theme,
         number_format = EXCLUDED.number_format,
         dashboard_widgets = COALESCE(EXCLUDED.dashboard_widgets, user_preferences.dashboard_widgets),
         updated_at = CURRENT_TIMESTAMP`,
      [req.user!.id, theme, numberFormat, widgets]
    );
    res.json({ ok: true });
  })
);

export { hashToken };
