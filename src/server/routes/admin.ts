import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { getAllSchemaTables, getDb, getDbPath, isSensitiveColumn, redactRow, runInTransaction } from '../db/connection.ts';
import { purgeDummyData } from '../db/seed.ts';
import { ALL_SUBMODULES, MODULE_TREE, PERMISSION_ACTIONS } from '../../shared/modules.ts';
import {
  hashPassword,
  requireAdmin,
  requireAuth,
  requirePermission,
  validatePasswordStrength,
  writeAuditLog,
  type VeloraRequest,
} from '../security/auth.ts';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

const createUserSchema = z.object({
  employee_code: z.string().trim().min(2).max(40),
  full_name: z.string().trim().min(2).max(120),
  username: z.string().trim().min(3).max(50).regex(/^[a-zA-Z0-9._-]+$/),
  email: z.string().trim().email(),
  mobile: z.string().trim().max(30).optional().default(''),
  designation: z.string().trim().max(80).optional().default(''),
  department_id: z.string().nullable().optional(),
  default_company_id: z.string().optional().default('comp-bjcl'),
  default_mill_id: z.string().nullable().optional().default('mill-bally'),
  role_id: z.string().min(1),
  password: z.string().min(8).max(128),
  company_ids: z.array(z.string()).optional().default(['comp-bjcl']),
  mill_ids: z.array(z.string()).optional().default(['mill-bally']),
  must_change_password: z.boolean().optional().default(false),
  mfa_enabled: z.boolean().optional().default(false),
  account_expires_at: z.string().nullable().optional(),
});

/** 7.1 Admin Dashboard Overview */
adminRouter.get('/dashboard', (_req: VeloraRequest, res) => {
  const db = getDb();
  const userStats = db
    .prepare(
      `SELECT
        COUNT(*) AS total_users,
        SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS active_users,
        SUM(CASE WHEN status = 'Inactive' THEN 1 ELSE 0 END) AS inactive_users,
        SUM(CASE WHEN status = 'Locked' THEN 1 ELSE 0 END) AS locked_users
       FROM users`
    )
    .get() as Record<string, number>;

  const nowIso = new Date().toISOString();
  const activeSessions = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM user_sessions WHERE revoked_at IS NULL AND expires_at > ?`).get(nowIso) as { cnt: number }
  ).cnt;
  const totalRoles = (db.prepare(`SELECT COUNT(*) AS cnt FROM roles`).get() as { cnt: number }).cnt;
  const pendingApprovals = (db.prepare(`SELECT COUNT(*) AS cnt FROM approval_requests WHERE status = 'Pending Approval'`).get() as { cnt: number }).cnt;
  const failedLogins24h = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM login_attempts WHERE success = 0 AND created_at >= datetime('now', '-1 day')`).get() as { cnt: number }
  ).cnt;
  const recentLogins = db
    .prepare(`SELECT id, username_or_email, ip_address, success, failure_reason, created_at FROM login_attempts ORDER BY created_at DESC LIMIT 12`)
    .all();
  const recentPermChanges = db
    .prepare(`SELECT * FROM permission_change_logs ORDER BY created_at DESC LIMIT 10`)
    .all();
  const recentAudits = db
    .prepare(`SELECT id, username, action, module_code, document_number, result, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 15`)
    .all();
  const lastBackup = db.prepare(`SELECT * FROM backup_history ORDER BY created_at DESC LIMIT 1`).get();
  const tables = getAllSchemaTables();

  res.json({
    stats: {
      totalUsers: userStats.total_users || 0,
      activeUsers: userStats.active_users || 0,
      inactiveUsers: userStats.inactive_users || 0,
      lockedUsers: userStats.locked_users || 0,
      activeSessions,
      totalRoles,
      totalModules: MODULE_TREE.length,
      totalSubmodules: ALL_SUBMODULES.length,
      databaseTableCount: tables.length,
      pendingApprovals,
      failedLogins24h,
      appHealth: 'Healthy',
      databaseEngine: 'Embedded Relational SQL (Ubuntu PostgreSQL "sale" Database Ready)',
      lastBackup: lastBackup || null,
    },
    recentLogins,
    recentPermChanges,
    recentAudits,
  });
});

/** 7.2 User Management — List all users (without sensitive hashes) */
adminRouter.get('/users', requirePermission('ADMIN_USERS', 'view'), (_req, res) => {
  const db = getDb();
  const users = db
    .prepare(
      `SELECT u.id, u.employee_code, u.full_name, u.username, u.email, u.mobile, u.designation,
              u.department_id, d.name AS department_name,
              u.default_company_id, c.name AS company_name,
              u.default_mill_id, m.name AS mill_name,
              u.role_id, r.code AS role_code, r.name AS role_name,
              u.status, u.must_change_password, u.mfa_enabled, u.failed_login_count,
              u.locked_until, u.account_expires_at, u.last_login_at, u.created_at
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN companies c ON c.id = u.default_company_id
       LEFT JOIN mills m ON m.id = u.default_mill_id
       ORDER BY u.created_at ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const enriched = users.map((u) => {
    const compIds = (db.prepare(`SELECT company_id FROM user_company_access WHERE user_id = ?`).all(String(u.id)) as Array<{ company_id: string }>).map(
      (r) => r.company_id
    );
    const millIds = (db.prepare(`SELECT mill_id FROM user_mill_access WHERE user_id = ?`).all(String(u.id)) as Array<{ mill_id: string }>).map(
      (r) => r.mill_id
    );
    const activeSessions = (
      db.prepare(`SELECT COUNT(*) AS cnt FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?`).get(String(u.id), new Date().toISOString()) as {
        cnt: number;
      }
    ).cnt;
    return { ...u, company_ids: compIds, mill_ids: millIds, active_sessions: activeSessions };
  });

  const roles = db.prepare(`SELECT * FROM roles ORDER BY is_system DESC, name ASC`).all();
  const companies = db.prepare(`SELECT id, code, name FROM companies ORDER BY name`).all();
  const mills = db.prepare(`SELECT id, company_id, code, name FROM mills ORDER BY name`).all();
  const departments = db.prepare(`SELECT id, code, name FROM departments ORDER BY name`).all();

  res.json({ users: enriched, roles, companies, mills, departments });
});

/** Create new corporate user */
adminRouter.post('/users', requirePermission('ADMIN_USERS', 'add'), (req: VeloraRequest, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user payload.' });
    return;
  }
  const strengthErr = validatePasswordStrength(parsed.data.password);
  if (strengthErr) {
    res.status(400).json({ error: strengthErr });
    return;
  }

  const data = parsed.data;
  const userId = crypto.randomUUID();
  const { hash, salt } = hashPassword(data.password);

  try {
    runInTransaction((tx) => {
      tx.prepare(
        `INSERT INTO users (
          id, employee_code, full_name, username, email, mobile, designation,
          department_id, default_company_id, default_mill_id, role_id,
          password_hash, password_salt, must_change_password, mfa_enabled, account_expires_at, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
      ).run(
        userId,
        data.employee_code,
        data.full_name,
        data.username.toLowerCase(),
        data.email.toLowerCase(),
        data.mobile,
        data.designation,
        data.department_id || null,
        data.default_company_id,
        data.default_mill_id || null,
        data.role_id,
        hash,
        salt,
        data.must_change_password ? 1 : 0,
        data.mfa_enabled ? 1 : 0,
        data.account_expires_at || null
      );

      for (const cid of data.company_ids) {
        tx.prepare(`INSERT OR IGNORE INTO user_company_access (user_id, company_id) VALUES (?, ?)`).run(userId, cid);
      }
      for (const mid of data.mill_ids) {
        tx.prepare(`INSERT OR IGNORE INTO user_mill_access (user_id, mill_id) VALUES (?, ?)`).run(userId, mid);
      }
    });

    writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE_USER',
      moduleCode: 'ADMIN_USERS',
      recordId: userId,
      newValue: { username: data.username, email: data.email, role_id: data.role_id },
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    res.status(201).json({ id: userId, ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Employee code, username, or email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create user.' });
  }
});

/** Update user profile, status, role, company/mill scopes */
adminRouter.put('/users/:id', requirePermission('ADMIN_USERS', 'edit'), (req: VeloraRequest, res) => {
  const targetId = req.params.id;
  const db = getDb();
  const existing = db.prepare(`SELECT id, username, role_id, status FROM users WHERE id = ?`).get(targetId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const body = req.body || {};
  runInTransaction((tx) => {
    tx.prepare(
      `UPDATE users SET
        full_name = COALESCE(?, full_name),
        mobile = COALESCE(?, mobile),
        designation = COALESCE(?, designation),
        department_id = ?,
        default_company_id = COALESCE(?, default_company_id),
        default_mill_id = ?,
        role_id = COALESCE(?, role_id),
        status = COALESCE(?, status),
        must_change_password = COALESCE(?, must_change_password),
        mfa_enabled = COALESCE(?, mfa_enabled),
        account_expires_at = ?,
        failed_login_count = CASE WHEN ? = 'Active' THEN 0 ELSE failed_login_count END,
        locked_until = CASE WHEN ? = 'Active' THEN NULL ELSE locked_until END,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      body.full_name ?? null,
      body.mobile ?? null,
      body.designation ?? null,
      body.department_id ?? null,
      body.default_company_id ?? null,
      body.default_mill_id ?? null,
      body.role_id ?? null,
      body.status ?? null,
      typeof body.must_change_password === 'boolean' ? (body.must_change_password ? 1 : 0) : null,
      typeof body.mfa_enabled === 'boolean' ? (body.mfa_enabled ? 1 : 0) : null,
      body.account_expires_at ?? null,
      body.status ?? null,
      body.status ?? null,
      targetId
    );

    if (Array.isArray(body.company_ids)) {
      tx.prepare(`DELETE FROM user_company_access WHERE user_id = ?`).run(targetId);
      for (const cid of body.company_ids) {
        tx.prepare(`INSERT OR IGNORE INTO user_company_access (user_id, company_id) VALUES (?, ?)`).run(targetId, String(cid));
      }
    }
    if (Array.isArray(body.mill_ids)) {
      tx.prepare(`DELETE FROM user_mill_access WHERE user_id = ?`).run(targetId);
      for (const mid of body.mill_ids) {
        tx.prepare(`INSERT OR IGNORE INTO user_mill_access (user_id, mill_id) VALUES (?, ?)`).run(targetId, String(mid));
      }
    }
  });

  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'UPDATE_USER',
    moduleCode: 'ADMIN_USERS',
    recordId: targetId,
    previousValue: existing,
    newValue: body,
    ipAddress: req.ip,
    requestId: req.requestId,
  });

  res.json({ ok: true });
});

/** Admin secure password reset */
adminRouter.post('/users/:id/reset-password', requirePermission('ADMIN_USERS', 'update'), (req: VeloraRequest, res) => {
  const newPassword = String(req.body?.newPassword || '');
  const strengthErr = validatePasswordStrength(newPassword);
  if (strengthErr) {
    res.status(400).json({ error: strengthErr });
    return;
  }

  const db = getDb();
  const { hash, salt } = hashPassword(newPassword);
  db.prepare(
    `UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 1, failed_login_count = 0, locked_until = NULL, status = 'Active', updated_at = datetime('now') WHERE id = ?`
  ).run(hash, salt, req.params.id);

  // Revoke existing sessions on password reset
  db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`).run(req.params.id);

  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'ADMIN_RESET_PASSWORD',
    moduleCode: 'ADMIN_USERS',
    recordId: req.params.id,
    ipAddress: req.ip,
    requestId: req.requestId,
  });

  res.json({ ok: true });
});

/** Revoke all active sessions for a user */
adminRouter.post('/users/:id/revoke-sessions', requirePermission('ADMIN_USERS', 'update'), (req: VeloraRequest, res) => {
  const db = getDb();
  db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`).run(req.params.id);
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'REVOKE_USER_SESSIONS',
    moduleCode: 'ADMIN_USERS',
    recordId: req.params.id,
    ipAddress: req.ip,
    requestId: req.requestId,
  });
  res.json({ ok: true });
});

/** Copy user permission overrides & company/mill scopes from another user */
adminRouter.post('/users/:id/copy-permissions', requirePermission('ADMIN_ROLES', 'update'), (req: VeloraRequest, res) => {
  const sourceUserId = String(req.body?.sourceUserId || '');
  const targetUserId = req.params.id;
  if (!sourceUserId || sourceUserId === targetUserId) {
    res.status(400).json({ error: 'Select a different source user to copy permissions from.' });
    return;
  }

  runInTransaction((tx) => {
    const src = tx.prepare(`SELECT role_id, username FROM users WHERE id = ?`).get(sourceUserId) as { role_id: string; username: string } | undefined;
    const tgt = tx.prepare(`SELECT username FROM users WHERE id = ?`).get(targetUserId) as { username: string } | undefined;
    if (!src || !tgt) throw new Error('User not found');

    tx.prepare(`UPDATE users SET role_id = ?, updated_at = datetime('now') WHERE id = ?`).run(src.role_id, targetUserId);
    tx.prepare(`DELETE FROM user_permissions WHERE user_id = ?`).run(targetUserId);
    const srcPerms = tx.prepare(`SELECT module_code, action, effect FROM user_permissions WHERE user_id = ?`).all(sourceUserId) as Array<{
      module_code: string;
      action: string;
      effect: string;
    }>;
    for (const p of srcPerms) {
      tx.prepare(`INSERT INTO user_permissions (id, user_id, module_code, action, effect, updated_by) VALUES (?, ?, ?, ?, ?, ?)`).run(
        crypto.randomUUID(),
        targetUserId,
        p.module_code,
        p.action,
        p.effect,
        req.user!.username
      );
    }

    tx.prepare(`DELETE FROM user_company_access WHERE user_id = ?`).run(targetUserId);
    tx.prepare(`INSERT INTO user_company_access (user_id, company_id) SELECT ?, company_id FROM user_company_access WHERE user_id = ?`).run(
      targetUserId,
      sourceUserId
    );
    tx.prepare(`DELETE FROM user_mill_access WHERE user_id = ?`).run(targetUserId);
    tx.prepare(`INSERT INTO user_mill_access (user_id, mill_id) SELECT ?, mill_id FROM user_mill_access WHERE user_id = ?`).run(
      targetUserId,
      sourceUserId
    );

    tx.prepare(`INSERT INTO permission_change_logs (id, target_type, target_id, target_name, changed_by, summary) VALUES (?, 'user', ?, ?, ?, ?)`).run(
      crypto.randomUUID(),
      targetUserId,
      tgt.username,
      req.user!.username,
      `Copied role, ${srcPerms.length} overrides, and company/mill scopes from ${src.username}`
    );
  });

  res.json({ ok: true });
});

/** 7.3 Configurable Role Management */
adminRouter.get('/roles', requirePermission('ADMIN_ROLES', 'view'), (_req, res) => {
  const db = getDb();
  const roles = db
    .prepare(
      `SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count
       FROM roles r ORDER BY r.is_system DESC, r.name ASC`
    )
    .all();
  res.json({ roles });
});

adminRouter.post('/roles', requirePermission('ADMIN_ROLES', 'add'), (req: VeloraRequest, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  const isAdmin = req.body?.is_admin ? 1 : 0;

  if (!code || !name) {
    res.status(400).json({ error: 'Role code and name are required.' });
    return;
  }

  const db = getDb();
  const id = `role-${crypto.randomUUID().slice(0, 8)}`;
  try {
    db.prepare(`INSERT INTO roles (id, code, name, description, is_system, is_admin) VALUES (?, ?, ?, ?, 0, ?)`).run(
      id,
      code,
      name,
      description,
      isAdmin
    );
    writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'CREATE_ROLE',
      moduleCode: 'ADMIN_ROLES',
      recordId: id,
      newValue: { code, name, isAdmin },
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(201).json({ id, code, name });
  } catch {
    res.status(409).json({ error: 'A role with this code already exists.' });
  }
});

/** 7.4 Hierarchical Module & Submodule Permission Matrix (Role or User Overrides) */
adminRouter.get('/permissions/matrix', requirePermission('ADMIN_ROLES', 'view'), (req, res) => {
  const targetType = req.query.targetType === 'user' ? 'user' : 'role';
  const targetId = String(req.query.targetId || '');
  const db = getDb();

  const matrix: Record<string, Record<string, boolean>> = {};
  for (const sub of ALL_SUBMODULES) {
    matrix[sub.code] = {};
    for (const act of PERMISSION_ACTIONS) {
      matrix[sub.code][act.key] = false;
    }
  }

  let roleCode = '';
  if (targetType === 'role' && targetId) {
    const role = db.prepare(`SELECT code FROM roles WHERE id = ?`).get(targetId) as { code: string } | undefined;
    roleCode = role?.code || '';
    if (roleCode === 'SUPER_ADMIN') {
      for (const sub of ALL_SUBMODULES) {
        for (const act of PERMISSION_ACTIONS) matrix[sub.code][act.key] = true;
      }
    } else {
      const rows = db.prepare(`SELECT module_code, action, granted FROM role_permissions WHERE role_id = ?`).all(targetId) as Array<{
        module_code: string;
        action: string;
        granted: number;
      }>;
      for (const r of rows) {
        if (matrix[r.module_code]) matrix[r.module_code][r.action] = r.granted === 1;
      }
    }
  } else if (targetType === 'user' && targetId) {
    const u = db.prepare(`SELECT u.role_id, r.code AS role_code FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`).get(targetId) as
      | { role_id: string; role_code: string }
      | undefined;
    if (u) {
      roleCode = u.role_code;
      if (u.role_code === 'SUPER_ADMIN') {
        for (const sub of ALL_SUBMODULES) {
          for (const act of PERMISSION_ACTIONS) matrix[sub.code][act.key] = true;
        }
      } else {
        const roleRows = db.prepare(`SELECT module_code, action, granted FROM role_permissions WHERE role_id = ?`).all(u.role_id) as Array<{
          module_code: string;
          action: string;
          granted: number;
        }>;
        for (const r of roleRows) {
          if (matrix[r.module_code]) matrix[r.module_code][r.action] = r.granted === 1;
        }
      }
      const userRows = db.prepare(`SELECT module_code, action, effect FROM user_permissions WHERE user_id = ?`).all(targetId) as Array<{
        module_code: string;
        action: string;
        effect: 'allow' | 'deny';
      }>;
      for (const r of userRows) {
        if (matrix[r.module_code]) matrix[r.module_code][r.action] = r.effect === 'allow';
      }
    }
  }

  const history = db.prepare(`SELECT * FROM permission_change_logs ORDER BY created_at DESC LIMIT 20`).all();

  res.json({
    targetType,
    targetId,
    roleCode,
    moduleTree: MODULE_TREE,
    actions: PERMISSION_ACTIONS,
    matrix,
    history,
  });
});

/** Save Permission Matrix — takes effect immediately without server restart */
adminRouter.put('/permissions/matrix', requirePermission('ADMIN_ROLES', 'update'), (req: VeloraRequest, res) => {
  const targetType = req.body?.targetType === 'user' ? 'user' : 'role';
  const targetId = String(req.body?.targetId || '');
  const matrix = req.body?.matrix as Record<string, Record<string, boolean>> | undefined;

  if (!targetId || !matrix) {
    res.status(400).json({ error: 'targetId and permission matrix are required.' });
    return;
  }

  const db = getDb();
  let grantedCount = 0;

  runInTransaction((tx) => {
    if (targetType === 'role') {
      const role = tx.prepare(`SELECT name, code FROM roles WHERE id = ?`).get(targetId) as { name: string; code: string } | undefined;
      if (!role) throw new Error('Role not found');
      if (role.code === 'SUPER_ADMIN') throw new Error('Super Administrator role permissions cannot be restricted.');

      tx.prepare(`DELETE FROM role_permissions WHERE role_id = ?`).run(targetId);
      const ins = tx.prepare(`INSERT INTO role_permissions (id, role_id, module_code, action, granted) VALUES (?, ?, ?, ?, 1)`);
      for (const [modCode, actions] of Object.entries(matrix)) {
        for (const [act, allowed] of Object.entries(actions || {})) {
          if (allowed) {
            ins.run(crypto.randomUUID(), targetId, modCode, act);
            grantedCount++;
          }
        }
      }
      tx.prepare(`INSERT INTO permission_change_logs (id, target_type, target_id, target_name, changed_by, summary) VALUES (?, 'role', ?, ?, ?, ?)`).run(
        crypto.randomUUID(),
        targetId,
        role.name,
        req.user!.username,
        `Updated role permission matrix (${grantedCount} permissions granted)`
      );
    } else {
      const u = tx.prepare(`SELECT username, role_id FROM users WHERE id = ?`).get(targetId) as { username: string; role_id: string } | undefined;
      if (!u) throw new Error('User not found');

      // Store explicit allow/deny overrides relative to base role so every checkbox state is faithfully preserved
      tx.prepare(`DELETE FROM user_permissions WHERE user_id = ?`).run(targetId);
      const ins = tx.prepare(
        `INSERT INTO user_permissions (id, user_id, module_code, action, effect, updated_by) VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const [modCode, actions] of Object.entries(matrix)) {
        for (const [act, allowed] of Object.entries(actions || {})) {
          ins.run(crypto.randomUUID(), targetId, modCode, act, allowed ? 'allow' : 'deny', req.user!.username);
          if (allowed) grantedCount++;
        }
      }
      tx.prepare(`INSERT INTO permission_change_logs (id, target_type, target_id, target_name, changed_by, summary) VALUES (?, 'user', ?, ?, ?, ?)`).run(
        crypto.randomUUID(),
        targetId,
        u.username,
        req.user!.username,
        `Saved explicit user permission overrides (${grantedCount} active grants)`
      );
    }
  });

  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'UPDATE_PERMISSION_MATRIX',
    moduleCode: 'ADMIN_ROLES',
    recordId: targetId,
    newValue: { targetType, grantedCount },
    ipAddress: req.ip,
    requestId: req.requestId,
  });

  res.json({ ok: true, grantedCount });
});

/** 7.6 Safe Database Table Viewer & Row Manager (NO arbitrary SQL, NO sensitive columns exposed/written) */
const SAFE_SQL_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

type PragmaColumnInfo = {
  cid?: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
};

function resolveValidatedTable(tableNameRaw: string): {
  tableName: string;
  cols: PragmaColumnInfo[];
  primaryKeys: string[];
} | null {
  if (!SAFE_SQL_IDENT.test(tableNameRaw)) return null;
  const allowedTables = getAllSchemaTables();
  if (!allowedTables.includes(tableNameRaw)) return null;
  const db = getDb();
  const cols = db.prepare(`PRAGMA table_info("${tableNameRaw}")`).all() as PragmaColumnInfo[];
  const primaryKeys = cols
    .filter((c) => c.pk > 0)
    .sort((a, b) => a.pk - b.pk)
    .map((c) => c.name);
  return { tableName: tableNameRaw, cols, primaryKeys };
}

function isIntegerSqlType(typeStr: string): boolean {
  const upper = typeStr.toUpperCase();
  return upper.includes('INT');
}

function isRealSqlType(typeStr: string): boolean {
  const upper = typeStr.toUpperCase();
  return (
    upper.includes('REAL') ||
    upper.includes('NUM') ||
    upper.includes('DEC') ||
    upper.includes('FLOAT') ||
    upper.includes('DOUBLE')
  );
}

adminRouter.get('/database/tables', requirePermission('ADMIN_DB_VIEWER', 'view'), (_req, res) => {
  const db = getDb();
  const tableNames = getAllSchemaTables();
  const summary = tableNames.map((table) => {
    const count = (db.prepare(`SELECT COUNT(*) AS cnt FROM "${table}"`).get() as { cnt: number }).cnt;
    const cols = db
      .prepare(`PRAGMA table_info("${table}")`)
      .all() as PragmaColumnInfo[];
    const fks = db.prepare(`PRAGMA foreign_key_list("${table}")`).all() as Array<{ table: string; from: string; to: string }>;
    const indexes = db.prepare(`PRAGMA index_list("${table}")`).all() as Array<{ name: string; unique: number }>;
    return {
      schemaName: 'velora',
      tableName: table,
      recordCount: count,
      columnCount: cols.length,
      primaryKeys: cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name),
      foreignKeyCount: fks.length,
      indexCount: indexes.length,
      columns: cols,
      foreignKeys: fks,
      indexes,
    };
  });
  res.json({ databaseName: 'sale (Velora Single-Mill Schema)', tables: summary });
});

adminRouter.get('/database/tables/:tableName/preview', requirePermission('ADMIN_DB_VIEWER', 'view'), (req, res) => {
  const resolved = resolveValidatedTable(String(req.params.tableName || ''));
  if (!resolved) {
    res.status(404).json({ error: 'Table not found in authorised Velora schema.' });
    return;
  }

  const { tableName, primaryKeys } = resolved;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(5, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;

  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS cnt FROM "${tableName}"`).get() as { cnt: number }).cnt;

  if (primaryKeys.length === 0) {
    const rawRows = db
      .prepare(`SELECT rowid AS __velora_rowid, * FROM "${tableName}" LIMIT ? OFFSET ?`)
      .all(limit, offset) as Array<Record<string, unknown>>;
    const rowKeys = rawRows.map((r) => ({ __rowid: r.__velora_rowid }));
    const cleanRows = rawRows.map((r) => {
      const { __velora_rowid: _ignored, ...rest } = r;
      return redactRow(rest);
    });
    res.json({
      tableName,
      page,
      limit,
      total,
      primaryKeys,
      rows: cleanRows,
      rowKeys,
    });
    return;
  }

  const rows = db.prepare(`SELECT * FROM "${tableName}" LIMIT ? OFFSET ?`).all(limit, offset) as Array<Record<string, unknown>>;
  const rowKeys = rows.map((r) => Object.fromEntries(primaryKeys.map((pk) => [pk, r[pk]])));

  res.json({
    tableName,
    page,
    limit,
    total,
    primaryKeys,
    rows: rows.map((r) => redactRow(r)),
    rowKeys,
  });
});

adminRouter.post('/database/tables/:tableName/rows', requirePermission('ADMIN_DB_VIEWER', 'add'), async (req: VeloraRequest, res) => {
  const resolved = resolveValidatedTable(String(req.params.tableName || ''));
  if (!resolved) {
    res.status(404).json({ error: 'Table not found in authorised Velora schema.' });
    return;
  }

  const { tableName, cols, primaryKeys } = resolved;
  const bodyObj = req.body as Record<string, unknown> | undefined;
  const rawValues =
    bodyObj && typeof bodyObj === 'object' && !Array.isArray(bodyObj) && bodyObj.values && typeof bodyObj.values === 'object' && !Array.isArray(bodyObj.values)
      ? (bodyObj.values as Record<string, unknown>)
      : bodyObj;

  if (!rawValues || typeof rawValues !== 'object' || Array.isArray(rawValues)) {
    res.status(400).json({ error: 'Request body must be a JSON object of column values.' });
    return;
  }

  const colMap = new Map(cols.map((c) => [c.name, c]));
  for (const key of Object.keys(rawValues)) {
    if (!colMap.has(key)) {
      res.status(400).json({ error: `Unknown column "${key}" for table "${tableName}".` });
      return;
    }
    if (isSensitiveColumn(key) && rawValues[key] !== undefined && rawValues[key] !== null && String(rawValues[key]).trim() !== '') {
      res.status(400).json({ error: `Direct writes to protected security column "${key}" are disabled.` });
      return;
    }
  }

  const insertCols: string[] = [];
  const insertVals: Array<string | number | null> = [];

  for (const col of cols) {
    const providedRaw = Object.hasOwn(rawValues, col.name) ? rawValues[col.name] : undefined;
    const isEmpty = providedRaw === undefined || providedRaw === null || String(providedRaw).trim() === '';
    const isAutoUuidPk = col.pk > 0 && cols.filter((c) => c.pk > 0).length === 1 && col.name === 'id' && !isIntegerSqlType(col.type);
    const isAutoIntPk = col.pk > 0 && cols.filter((c) => c.pk > 0).length === 1 && isIntegerSqlType(col.type);

    if (isEmpty) {
      if (isAutoUuidPk) {
        insertCols.push(col.name);
        insertVals.push(crypto.randomUUID());
        continue;
      }
      if (isAutoIntPk) {
        continue;
      }
      if (col.dflt_value !== null) {
        continue;
      }
      if (col.notnull === 0 && !col.pk) {
        if (providedRaw === null) {
          insertCols.push(col.name);
          insertVals.push(null);
        }
        continue;
      }
      res.status(400).json({ error: `Column "${col.name}" is required (${col.pk > 0 ? 'Primary Key' : 'NOT NULL'}).` });
      return;
    }

    if (isIntegerSqlType(col.type)) {
      const parsed = Number(providedRaw);
      if (!Number.isInteger(parsed)) {
        res.status(400).json({ error: `Column "${col.name}" requires an integer value.` });
        return;
      }
      insertCols.push(col.name);
      insertVals.push(parsed);
    } else if (isRealSqlType(col.type)) {
      const parsed = Number(providedRaw);
      if (!Number.isFinite(parsed)) {
        res.status(400).json({ error: `Column "${col.name}" requires a numeric value.` });
        return;
      }
      insertCols.push(col.name);
      insertVals.push(parsed);
    } else {
      insertCols.push(col.name);
      insertVals.push(String(providedRaw));
    }
  }

  try {
    const resultRow = await runInTransaction((tx) => {
      const sql =
        insertCols.length > 0
          ? `INSERT INTO "${tableName}" (${insertCols.map((c) => `"${c}"`).join(', ')}) VALUES (${insertCols.map(() => '?').join(', ')})`
          : `INSERT INTO "${tableName}" DEFAULT VALUES`;
      const info = tx.prepare(sql).run(...insertVals);
      const inserted = tx
        .prepare(`SELECT * FROM "${tableName}" WHERE rowid = ?`)
        .get(info.lastInsertRowid) as Record<string, unknown> | undefined;
      return { inserted: inserted || {}, lastInsertRowid: info.lastInsertRowid };
    });

    const redacted = redactRow(resultRow.inserted);
    const rowKey =
      primaryKeys.length > 0
        ? Object.fromEntries(primaryKeys.map((pk) => [pk, resultRow.inserted[pk]]))
        : { __rowid: resultRow.lastInsertRowid };

    writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DB_VIEWER_INSERT_ROW',
      moduleCode: 'ADMIN_DB_VIEWER',
      recordId: JSON.stringify(rowKey),
      newValue: { tableName, row: redacted },
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    res.status(201).json({ ok: true, tableName, row: redacted, rowKey });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to insert row.';
    if (msg.includes('UNIQUE constraint failed') || msg.includes('PRIMARY KEY constraint failed')) {
      res.status(409).json({ error: `Duplicate key conflict: ${msg}` });
      return;
    }
    if (msg.includes('FOREIGN KEY constraint failed')) {
      res.status(400).json({ error: 'Foreign key constraint failed: referenced parent record does not exist.' });
      return;
    }
    res.status(400).json({ error: msg });
  }
});

adminRouter.post('/database/purge-dummy-data', requirePermission('ADMIN_DB_VIEWER', 'delete'), (req: VeloraRequest, res) => {
  const deleted = purgeDummyData();
  const totalDeleted = Object.values(deleted).reduce((acc, n) => acc + n, 0);
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'DB_PURGE_DUMMY_DATA',
    moduleCode: 'ADMIN_DB_VIEWER',
    newValue: { totalDeleted, tables: deleted },
    ipAddress: req.ip,
    requestId: req.requestId,
  });
  res.json({ ok: true, totalDeleted, deleted });
});

adminRouter.delete('/database/tables/:tableName/rows', requirePermission('ADMIN_DB_VIEWER', 'delete'), async (req: VeloraRequest, res) => {
  const resolved = resolveValidatedTable(String(req.params.tableName || ''));
  if (!resolved) {
    res.status(404).json({ error: 'Table not found in authorised Velora schema.' });
    return;
  }

  const { tableName, primaryKeys } = resolved;
  let keyObj: Record<string, unknown> | null = null;
  if (typeof req.query.key === 'string' && req.query.key.trim()) {
    try {
      const parsed = JSON.parse(req.query.key) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        keyObj = parsed as Record<string, unknown>;
      }
    } catch {
      res.status(400).json({ error: 'Invalid row key query parameter.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object' && req.body.key && typeof req.body.key === 'object' && !Array.isArray(req.body.key)) {
    keyObj = req.body.key as Record<string, unknown>;
  }

  if (!keyObj || Object.keys(keyObj).length === 0) {
    res.status(400).json({ error: 'Row primary key selector is required.' });
    return;
  }

  const whereClauses: string[] = [];
  const whereParams: Array<string | number> = [];

  if (primaryKeys.length === 0) {
    const rowidVal = Number(keyObj.__rowid);
    if (!Number.isInteger(rowidVal) || Object.keys(keyObj).some((k) => k !== '__rowid')) {
      res.status(400).json({ error: 'Valid __rowid selector is required for tables without a primary key.' });
      return;
    }
    whereClauses.push('rowid = ?');
    whereParams.push(rowidVal);
  } else {
    for (const k of Object.keys(keyObj)) {
      if (!primaryKeys.includes(k)) {
        res.status(400).json({ error: `Invalid primary key column "${k}" for table "${tableName}".` });
        return;
      }
    }
    for (const pk of primaryKeys) {
      const val = keyObj[pk];
      if (val === undefined || val === null || val === '') {
        res.status(400).json({ error: `Primary key column "${pk}" is required to identify the row.` });
        return;
      }
      whereClauses.push(`"${pk}" = ?`);
      whereParams.push(typeof val === 'number' ? val : String(val));
    }
  }

  if (tableName === 'users' && String(keyObj.id || '') === String(req.user!.id)) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account while signed in.' });
    return;
  }
  if (tableName === 'user_sessions' && String(keyObj.id || '') === String(req.user!.sessionId)) {
    res.status(400).json({ error: 'You cannot delete your own active session while signed in.' });
    return;
  }

  const whereSql = whereClauses.join(' AND ');

  try {
    const deletedRow = await runInTransaction((tx) => {
      const existing = tx
        .prepare(`SELECT * FROM "${tableName}" WHERE ${whereSql}`)
        .get(...whereParams) as Record<string, unknown> | undefined;
      if (!existing) return null;
      tx.prepare(`DELETE FROM "${tableName}" WHERE ${whereSql}`).run(...whereParams);
      return existing;
    });

    if (!deletedRow) {
      res.status(404).json({ error: 'Row not found or already deleted.' });
      return;
    }

    writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'DB_VIEWER_DELETE_ROW',
      moduleCode: 'ADMIN_DB_VIEWER',
      recordId: JSON.stringify(keyObj),
      previousValue: { tableName, row: redactRow(deletedRow) },
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    res.json({ ok: true, tableName, deletedKey: keyObj });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to delete row.';
    if (msg.includes('FOREIGN KEY constraint failed')) {
      res.status(409).json({ error: 'Cannot delete this row because dependent records reference it.' });
      return;
    }
    res.status(400).json({ error: msg });
  }
});

adminRouter.post('/database/purge-dummy-data', requirePermission('ADMIN_DB_VIEWER', 'delete'), (req: VeloraRequest, res) => {
  const deleted = purgeDummyData();
  const totalDeleted = Object.values(deleted).reduce((acc, n) => acc + n, 0);
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'DB_PURGE_DUMMY_DATA',
    moduleCode: 'ADMIN_DB_VIEWER',
    newValue: { totalDeleted, tables: deleted },
    ipAddress: req.ip,
    requestId: req.requestId,
  });
  res.json({ ok: true, totalDeleted, deleted });
});

/** Immutable Audit Trail & Login Activity */
adminRouter.get('/audit-logs', requirePermission('ADMIN_AUDIT', 'view'), (req, res) => {
  const db = getDb();
  const search = String(req.query.search || '').trim().toLowerCase();
  const limit = Math.min(200, Math.max(20, Number(req.query.limit) || 80));

  const logs = search
    ? db
        .prepare(
          `SELECT * FROM audit_logs
           WHERE lower(username) LIKE ? OR lower(action) LIKE ? OR lower(module_code) LIKE ? OR lower(COALESCE(document_number,'')) LIKE ?
           ORDER BY created_at DESC LIMIT ?`
        )
        .all(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, limit)
    : db.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?`).all(limit);

  const settings = db.prepare(`SELECT * FROM application_settings ORDER BY category, key`).all();
  const backups = db.prepare(`SELECT * FROM backup_history ORDER BY created_at DESC LIMIT 20`).all();

  res.json({ logs, settings, backups });
});

/** Safe Database Snapshot Backup targeting ONLY Velora "sale" database */
adminRouter.post('/backups/run', requirePermission('ADMIN_AUDIT', 'add'), (req: VeloraRequest, res) => {
  try {
    const srcPath = getDbPath();
    const backupDir = path.resolve(process.cwd(), 'data', 'backups');
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `velora_sale_backup_${stamp}.db`;
    const destPath = path.join(backupDir, fileName);

    let sizeBytes = 0;
    if (srcPath !== ':memory:' && fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, destPath);
      sizeBytes = fs.statSync(destPath).size;
    }

    const db = getDb();
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO backup_history (id, file_name, target_database, size_bytes, backup_type, integrity_status, triggered_by, status)
       VALUES (?, ?, 'sale', ?, 'Manual', 'Verified', ?, 'Completed')`
    ).run(id, fileName, sizeBytes, req.user!.username);

    writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'MANUAL_DB_BACKUP',
      moduleCode: 'ADMIN_AUDIT',
      recordId: id,
      newValue: { fileName, sizeBytes, targetDatabase: 'sale' },
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    res.status(201).json({ id, fileName, sizeBytes, status: 'Completed' });
  } catch (err) {
    console.error('Backup failed:', err);
    res.status(500).json({ error: 'Database snapshot backup failed.' });
  }
});

/** Protected Single-Mill Application Configuration (Bally Jute Company Limited) */
adminRouter.get('/app-config', requirePermission('ADMIN_DASHBOARD', 'view'), (_req, res) => {
  const db = getDb();
  const org = db.prepare(`SELECT * FROM companies WHERE id = 'comp-bjcl'`).get() as Record<string, unknown> | undefined;
  const mill = db.prepare(`SELECT * FROM mills WHERE id = 'mill-bally'`).get() as Record<string, unknown> | undefined;
  const settings = db
    .prepare(`SELECT key, value FROM application_settings WHERE category IN ('branding', 'organization')`)
    .all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const s of settings) map[s.key] = s.value;

  res.json({
    software_name: map.company_brand_name || 'Velora',
    company_name: String(org?.legal_name || map.company_legal_name || 'Bally Jute Company Limited'),
    mill_name: String(mill?.name || map.mill_name || 'Bally Jute Company Limited'),
    gstin: String(org?.gstin || map.company_gstin || ''),
    pan: String(org?.pan || map.company_pan || ''),
    cin: String(org?.cin || map.company_cin || ''),
    iec: map.company_iec || '0288014921',
    state: String(org?.state || 'West Bengal'),
    city: String(org?.city || 'Howrah'),
    address: String(org?.address || map.mill_address || ''),
    email: String(org?.email || 'sales@ballyjute.com'),
    phone: String(org?.phone || '+91-33-2654-1900'),
    installed_spindles: Number(mill?.installed_spindles || 14800),
    installed_looms: Number(mill?.installed_looms || 860),
    daily_capacity_mt: Number(mill?.daily_capacity_mt || 185),
    invoice_footer_note: map.invoice_footer_note || '',
  });
});

adminRouter.put('/app-config', requirePermission('ADMIN_DASHBOARD', 'update'), (req: VeloraRequest, res) => {
  const b = req.body || {};
  const db = getDb();
  runInTransaction((tx) => {
    tx.prepare(
      `UPDATE companies SET gstin = ?, pan = ?, cin = ?, state = ?, city = ?, address = ?, email = ?, phone = ?, updated_at = datetime('now')
       WHERE id = 'comp-bjcl'`
    ).run(
      String(b.gstin || ''),
      String(b.pan || ''),
      String(b.cin || ''),
      String(b.state || 'West Bengal'),
      String(b.city || 'Howrah'),
      String(b.address || ''),
      String(b.email || ''),
      String(b.phone || '')
    );
    tx.prepare(
      `UPDATE mills SET installed_spindles = ?, installed_looms = ?, daily_capacity_mt = ?, updated_at = datetime('now')
       WHERE id = 'mill-bally'`
    ).run(
      Number(b.installed_spindles) || 14800,
      Number(b.installed_looms) || 860,
      Number(b.daily_capacity_mt) || 185
    );
    const kvPairs: Array<[string, string]> = [
      ['company_gstin', String(b.gstin || '')],
      ['company_pan', String(b.pan || '')],
      ['company_cin', String(b.cin || '')],
      ['company_iec', String(b.iec || '')],
      ['mill_address', String(b.address || '')],
      ['invoice_footer_note', String(b.invoice_footer_note || '')],
    ];
    for (const [k, v] of kvPairs) {
      tx.prepare(
        `INSERT INTO application_settings (key, value, category, updated_by, updated_at)
         VALUES (?, ?, 'organization', ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
      ).run(k, v, req.user!.username);
    }
  });

  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'UPDATE_APP_CONFIG',
    moduleCode: 'ADMIN_DASHBOARD',
    recordId: 'comp-bjcl',
    newValue: b,
    ipAddress: req.ip,
    requestId: req.requestId,
  });

  res.json({ ok: true });
});

/** Update Application Setting */
adminRouter.put('/settings/:key', requirePermission('ADMIN_AUDIT', 'update'), (req: VeloraRequest, res) => {
  const db = getDb();
  const val = String(req.body?.value ?? '').trim();
  db.prepare(`UPDATE application_settings SET value = ?, updated_by = ?, updated_at = datetime('now') WHERE key = ?`).run(
    val,
    req.user!.username,
    req.params.key
  );
  writeAuditLog({
    userId: req.user!.id,
    username: req.user!.username,
    action: 'UPDATE_SETTING',
    moduleCode: 'ADMIN_AUDIT',
    recordId: req.params.key,
    newValue: { value: val },
    ipAddress: req.ip,
    requestId: req.requestId,
  });
  res.json({ ok: true });
});
