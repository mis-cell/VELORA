import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { Router } from 'express';
import { z } from 'zod';
import {
  getAllSchemaTables,
  getTableColumns,
  getTargetSchema,
  query,
  quoteIdentifier,
  redactRow,
  refreshSchemaMetadata,
  resolveActualTableName,
  runInTransaction,
} from '../db/connection.ts';
import { ALL_SUBMODULES, MODULE_TREE, PERMISSION_ACTIONS } from '../../shared/modules.ts';
import {
  asyncHandler,
  hashPassword,
  requireAdmin,
  requireAuth,
  requirePermission,
  validatePasswordStrength,
  writeAuditLog,
  type VeloraRequest,
} from '../security/auth.ts';

const execFileAsync = promisify(execFile);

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
adminRouter.get(
  '/dashboard',
  asyncHandler(async (_req: VeloraRequest, res) => {
    const nowIso = new Date().toISOString();
    const [
      userStatsRes,
      activeSessionsRes,
      totalRolesRes,
      pendingApprovalsRes,
      failedLoginsRes,
      recentLoginsRes,
      recentPermChangesRes,
      recentAuditsRes,
      lastBackupRes,
    ] = await Promise.all([
      query<{
        total_users: number;
        active_users: number;
        inactive_users: number;
        locked_users: number;
      }>(
        `SELECT
          COUNT(*)::int AS total_users,
          COALESCE(SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END), 0)::int AS active_users,
          COALESCE(SUM(CASE WHEN status = 'Inactive' THEN 1 ELSE 0 END), 0)::int AS inactive_users,
          COALESCE(SUM(CASE WHEN status = 'Locked' THEN 1 ELSE 0 END), 0)::int AS locked_users
         FROM users`
      ),
      query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM user_sessions WHERE revoked_at IS NULL AND expires_at > $1`,
        [nowIso]
      ),
      query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM roles`),
      query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM approval_requests WHERE status = 'Pending Approval'`
      ),
      query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM login_attempts
         WHERE success = 0
           AND COALESCE(NULLIF(created_at, '')::timestamptz, to_timestamp(0)) >= NOW() - INTERVAL '1 day'`
      ),
      query(
        `SELECT id, username_or_email, ip_address, success, failure_reason, created_at
         FROM login_attempts ORDER BY created_at DESC LIMIT 12`
      ),
      query(`SELECT * FROM permission_change_logs ORDER BY created_at DESC LIMIT 10`),
      query(
        `SELECT id, username, action, module_code, document_number, result, created_at
         FROM audit_logs ORDER BY created_at DESC LIMIT 15`
      ),
      query(`SELECT * FROM backup_history ORDER BY created_at DESC LIMIT 1`),
    ]);

    const userStats = userStatsRes.rows[0] || {
      total_users: 0,
      active_users: 0,
      inactive_users: 0,
      locked_users: 0,
    };
    const tables = getAllSchemaTables();

    res.json({
      stats: {
        totalUsers: Number(userStats.total_users || 0),
        activeUsers: Number(userStats.active_users || 0),
        inactiveUsers: Number(userStats.inactive_users || 0),
        lockedUsers: Number(userStats.locked_users || 0),
        activeSessions: Number(activeSessionsRes.rows[0]?.cnt ?? 0),
        totalRoles: Number(totalRolesRes.rows[0]?.cnt ?? 0),
        totalModules: MODULE_TREE.length,
        totalSubmodules: ALL_SUBMODULES.length,
        databaseTableCount: tables.length,
        pendingApprovals: Number(pendingApprovalsRes.rows[0]?.cnt ?? 0),
        failedLogins24h: Number(failedLoginsRes.rows[0]?.cnt ?? 0),
        appHealth: 'Healthy',
        databaseEngine: 'Native PostgreSQL (Database "velora" / Schema "public")',
        lastBackup: lastBackupRes.rows[0] || null,
      },
      recentLogins: recentLoginsRes.rows,
      recentPermChanges: recentPermChangesRes.rows,
      recentAudits: recentAuditsRes.rows,
    });
  })
);

/** 7.2 User Management — List all users (without sensitive hashes) */
adminRouter.get(
  '/users',
  requirePermission('ADMIN_USERS', 'view'),
  asyncHandler(async (_req, res) => {
    const nowIso = new Date().toISOString();
    const [usersRes, compAccRes, millAccRes, sessCountRes, rolesRes, companiesRes, millsRes, departmentsRes] =
      await Promise.all([
        query<Record<string, unknown>>(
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
        ),
        query<{ user_id: string; company_id: string }>(`SELECT user_id, company_id FROM user_company_access`),
        query<{ user_id: string; mill_id: string }>(`SELECT user_id, mill_id FROM user_mill_access`),
        query<{ user_id: string; cnt: number }>(
          `SELECT user_id, COUNT(*)::int AS cnt
           FROM user_sessions
           WHERE revoked_at IS NULL AND expires_at > $1
           GROUP BY user_id`,
          [nowIso]
        ),
        query(`SELECT * FROM roles ORDER BY is_system DESC, name ASC`),
        query(`SELECT id, code, name FROM companies ORDER BY name`),
        query(`SELECT id, company_id, code, name FROM mills ORDER BY name`),
        query(`SELECT id, code, name FROM departments ORDER BY name`),
      ]);

    const compByUser = new Map<string, string[]>();
    for (const r of compAccRes.rows) {
      const list = compByUser.get(r.user_id) || [];
      list.push(r.company_id);
      compByUser.set(r.user_id, list);
    }

    const millByUser = new Map<string, string[]>();
    for (const r of millAccRes.rows) {
      const list = millByUser.get(r.user_id) || [];
      list.push(r.mill_id);
      millByUser.set(r.user_id, list);
    }

    const sessByUser = new Map<string, number>();
    for (const r of sessCountRes.rows) {
      sessByUser.set(r.user_id, Number(r.cnt));
    }

    const enriched = usersRes.rows.map((u) => {
      const uid = String(u.id);
      return {
        ...u,
        company_ids: compByUser.get(uid) || [],
        mill_ids: millByUser.get(uid) || [],
        active_sessions: sessByUser.get(uid) || 0,
      };
    });

    res.json({
      users: enriched,
      roles: rolesRes.rows,
      companies: companiesRes.rows,
      mills: millsRes.rows,
      departments: departmentsRes.rows,
    });
  })
);

/** Create new corporate user */
adminRouter.post(
  '/users',
  requirePermission('ADMIN_USERS', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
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
      await runInTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO users (
            id, employee_code, full_name, username, email, mobile, designation,
            department_id, default_company_id, default_mill_id, role_id,
            password_hash, password_salt, must_change_password, mfa_enabled, account_expires_at, status,
            created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'Active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [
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
            data.account_expires_at || null,
          ]
        );

        for (const cid of data.company_ids) {
          await tx.query(
            `INSERT INTO user_company_access (user_id, company_id) VALUES ($1, $2) ON CONFLICT (user_id, company_id) DO NOTHING`,
            [userId, cid]
          );
        }
        for (const mid of data.mill_ids) {
          await tx.query(
            `INSERT INTO user_mill_access (user_id, mill_id) VALUES ($1, $2) ON CONFLICT (user_id, mill_id) DO NOTHING`,
            [userId, mid]
          );
        }
      });

      await writeAuditLog({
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
      const pgErr = err as { code?: string; message?: string };
      if (pgErr?.code === '23505' || (pgErr?.message || '').toLowerCase().includes('unique')) {
        res.status(409).json({ error: 'Employee code, username, or email already exists.' });
        return;
      }
      res.status(500).json({ error: 'Failed to create user.' });
    }
  })
);

/** Update user profile, status, role, company/mill scopes */
adminRouter.put(
  '/users/:id',
  requirePermission('ADMIN_USERS', 'edit'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const targetId = req.params.id;
    const existingRes = await query<Record<string, unknown>>(
      `SELECT id, username, role_id, status FROM users WHERE id = $1`,
      [targetId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const body = req.body || {};
    await runInTransaction(async (tx) => {
      await tx.query(
        `UPDATE users SET
          full_name = COALESCE($1, full_name),
          mobile = COALESCE($2, mobile),
          designation = COALESCE($3, designation),
          department_id = $4,
          default_company_id = COALESCE($5, default_company_id),
          default_mill_id = $6,
          role_id = COALESCE($7, role_id),
          status = COALESCE($8, status),
          must_change_password = COALESCE($9, must_change_password),
          mfa_enabled = COALESCE($10, mfa_enabled),
          account_expires_at = $11,
          failed_login_count = CASE WHEN $12 = 'Active' THEN 0 ELSE failed_login_count END,
          locked_until = CASE WHEN $13 = 'Active' THEN NULL ELSE locked_until END,
          updated_at = CURRENT_TIMESTAMP
         WHERE id = $14`,
        [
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
          targetId,
        ]
      );

      if (Array.isArray(body.company_ids)) {
        await tx.query(`DELETE FROM user_company_access WHERE user_id = $1`, [targetId]);
        for (const cid of body.company_ids) {
          await tx.query(
            `INSERT INTO user_company_access (user_id, company_id) VALUES ($1, $2) ON CONFLICT (user_id, company_id) DO NOTHING`,
            [targetId, String(cid)]
          );
        }
      }
      if (Array.isArray(body.mill_ids)) {
        await tx.query(`DELETE FROM user_mill_access WHERE user_id = $1`, [targetId]);
        for (const mid of body.mill_ids) {
          await tx.query(
            `INSERT INTO user_mill_access (user_id, mill_id) VALUES ($1, $2) ON CONFLICT (user_id, mill_id) DO NOTHING`,
            [targetId, String(mid)]
          );
        }
      }
    });

    await writeAuditLog({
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
  })
);

/** Admin secure password reset */
adminRouter.post(
  '/users/:id/reset-password',
  requirePermission('ADMIN_USERS', 'update'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const newPassword = String(req.body?.newPassword || '');
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      res.status(400).json({ error: strengthErr });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    const upd = await query(
      `UPDATE users SET password_hash = $1, password_salt = $2, must_change_password = 1, failed_login_count = 0, locked_until = NULL, status = 'Active', updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
      [hash, salt, req.params.id]
    );
    if (!upd.rowCount) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await query(`UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL`, [
      req.params.id,
    ]);

    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'ADMIN_RESET_PASSWORD',
      moduleCode: 'ADMIN_USERS',
      recordId: req.params.id,
      ipAddress: req.ip,
      requestId: req.requestId,
    });

    res.json({ ok: true });
  })
);

/** Revoke all active sessions for a user */
adminRouter.post(
  '/users/:id/revoke-sessions',
  requirePermission('ADMIN_USERS', 'update'),
  asyncHandler(async (req: VeloraRequest, res) => {
    await query(`UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND revoked_at IS NULL`, [
      req.params.id,
    ]);
    await writeAuditLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'REVOKE_USER_SESSIONS',
      moduleCode: 'ADMIN_USERS',
      recordId: req.params.id,
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  })
);

/** Copy user permission overrides & company/mill scopes from another user */
adminRouter.post(
  '/users/:id/copy-permissions',
  requirePermission('ADMIN_ROLES', 'update'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const sourceUserId = String(req.body?.sourceUserId || '');
    const targetUserId = req.params.id;
    if (!sourceUserId || sourceUserId === targetUserId) {
      res.status(400).json({ error: 'Select a different source user to copy permissions from.' });
      return;
    }

    await runInTransaction(async (tx) => {
      const srcRes = await tx.query<{ role_id: string; username: string }>(
        `SELECT role_id, username FROM users WHERE id = $1`,
        [sourceUserId]
      );
      const tgtRes = await tx.query<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [targetUserId]);
      const src = srcRes.rows[0];
      const tgt = tgtRes.rows[0];
      if (!src || !tgt) throw new Error('User not found');

      await tx.query(`UPDATE users SET role_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`, [
        src.role_id,
        targetUserId,
      ]);
      await tx.query(`DELETE FROM user_permissions WHERE user_id = $1`, [targetUserId]);

      const srcPermsRes = await tx.query<{ module_code: string; action: string; effect: string }>(
        `SELECT module_code, action, effect FROM user_permissions WHERE user_id = $1`,
        [sourceUserId]
      );
      for (const p of srcPermsRes.rows) {
        await tx.query(
          `INSERT INTO user_permissions (id, user_id, module_code, action, effect, updated_by, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
          [crypto.randomUUID(), targetUserId, p.module_code, p.action, p.effect, req.user!.username]
        );
      }

      await tx.query(`DELETE FROM user_company_access WHERE user_id = $1`, [targetUserId]);
      await tx.query(
        `INSERT INTO user_company_access (user_id, company_id)
         SELECT $1, company_id FROM user_company_access WHERE user_id = $2
         ON CONFLICT (user_id, company_id) DO NOTHING`,
        [targetUserId, sourceUserId]
      );
      await tx.query(`DELETE FROM user_mill_access WHERE user_id = $1`, [targetUserId]);
      await tx.query(
        `INSERT INTO user_mill_access (user_id, mill_id)
         SELECT $1, mill_id FROM user_mill_access WHERE user_id = $2
         ON CONFLICT (user_id, mill_id) DO NOTHING`,
        [targetUserId, sourceUserId]
      );

      await tx.query(
        `INSERT INTO permission_change_logs (id, target_type, target_id, target_name, changed_by, summary, created_at)
         VALUES ($1, 'user', $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
        [
          crypto.randomUUID(),
          targetUserId,
          tgt.username,
          req.user!.username,
          `Copied role, ${srcPermsRes.rows.length} overrides, and company/mill scopes from ${src.username}`,
        ]
      );
    });

    res.json({ ok: true });
  })
);

/** 7.3 Configurable Role Management */
adminRouter.get(
  '/roles',
  requirePermission('ADMIN_ROLES', 'view'),
  asyncHandler(async (_req, res) => {
    const rolesRes = await query(
      `SELECT r.*, (SELECT COUNT(*)::int FROM users u WHERE u.role_id = r.id) AS user_count
       FROM roles r ORDER BY r.is_system DESC, r.name ASC`
    );
    res.json({ roles: rolesRes.rows });
  })
);

adminRouter.post(
  '/roles',
  requirePermission('ADMIN_ROLES', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();
    const isAdmin = req.body?.is_admin ? 1 : 0;

    if (!code || !name) {
      res.status(400).json({ error: 'Role code and name are required.' });
      return;
    }

    const id = `role-${crypto.randomUUID().slice(0, 8)}`;
    try {
      await query(
        `INSERT INTO roles (id, code, name, description, is_system, is_admin, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 0, $5, 'Active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [id, code, name, description, isAdmin]
      );
      await writeAuditLog({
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
    } catch (err: unknown) {
      const pgErr = err as { code?: string };
      if (pgErr?.code === '23505') {
        res.status(409).json({ error: 'A role with this code already exists.' });
        return;
      }
      throw err;
    }
  })
);

/** 7.4 Hierarchical Module & Submodule Permission Matrix (Role or User Overrides) */
adminRouter.get(
  '/permissions/matrix',
  requirePermission('ADMIN_ROLES', 'view'),
  asyncHandler(async (req, res) => {
    const targetType = req.query.targetType === 'user' ? 'user' : 'role';
    const targetId = String(req.query.targetId || '');

    const matrix: Record<string, Record<string, boolean>> = {};
    for (const sub of ALL_SUBMODULES) {
      matrix[sub.code] = {};
      for (const act of PERMISSION_ACTIONS) {
        matrix[sub.code][act.key] = false;
      }
    }

    let roleCode = '';
    if (targetType === 'role' && targetId) {
      const roleRes = await query<{ code: string }>(`SELECT code FROM roles WHERE id = $1`, [targetId]);
      roleCode = roleRes.rows[0]?.code || '';
      if (roleCode === 'SUPER_ADMIN') {
        for (const sub of ALL_SUBMODULES) {
          for (const act of PERMISSION_ACTIONS) matrix[sub.code][act.key] = true;
        }
      } else {
        const permRes = await query<{ module_code: string; action: string; granted: number | string }>(
          `SELECT module_code, action, granted FROM role_permissions WHERE role_id = $1`,
          [targetId]
        );
        for (const r of permRes.rows) {
          if (matrix[r.module_code]) matrix[r.module_code][r.action] = Number(r.granted) === 1;
        }
      }
    } else if (targetType === 'user' && targetId) {
      const userRes = await query<{ role_id: string; role_code: string }>(
        `SELECT u.role_id, r.code AS role_code FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
        [targetId]
      );
      const u = userRes.rows[0];
      if (u) {
        roleCode = u.role_code;
        if (u.role_code === 'SUPER_ADMIN') {
          for (const sub of ALL_SUBMODULES) {
            for (const act of PERMISSION_ACTIONS) matrix[sub.code][act.key] = true;
          }
        } else {
          const rolePermRes = await query<{ module_code: string; action: string; granted: number | string }>(
            `SELECT module_code, action, granted FROM role_permissions WHERE role_id = $1`,
            [u.role_id]
          );
          for (const r of rolePermRes.rows) {
            if (matrix[r.module_code]) matrix[r.module_code][r.action] = Number(r.granted) === 1;
          }
        }
        const userPermRes = await query<{ module_code: string; action: string; effect: 'allow' | 'deny' }>(
          `SELECT module_code, action, effect FROM user_permissions WHERE user_id = $1`,
          [targetId]
        );
        for (const r of userPermRes.rows) {
          if (matrix[r.module_code]) matrix[r.module_code][r.action] = r.effect === 'allow';
        }
      }
    }

    const historyRes = await query(`SELECT * FROM permission_change_logs ORDER BY created_at DESC LIMIT 20`);

    res.json({
      targetType,
      targetId,
      roleCode,
      moduleTree: MODULE_TREE,
      actions: PERMISSION_ACTIONS,
      matrix,
      history: historyRes.rows,
    });
  })
);

/** Save Permission Matrix — takes effect immediately without server restart */
adminRouter.put(
  '/permissions/matrix',
  requirePermission('ADMIN_ROLES', 'update'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const targetType = req.body?.targetType === 'user' ? 'user' : 'role';
    const targetId = String(req.body?.targetId || '');
    const matrix = req.body?.matrix as Record<string, Record<string, boolean>> | undefined;

    if (!targetId || !matrix) {
      res.status(400).json({ error: 'targetId and permission matrix are required.' });
      return;
    }

    let grantedCount = 0;

    await runInTransaction(async (tx) => {
      if (targetType === 'role') {
        const roleRes = await tx.query<{ name: string; code: string }>(
          `SELECT name, code FROM roles WHERE id = $1`,
          [targetId]
        );
        const role = roleRes.rows[0];
        if (!role) throw new Error('Role not found');
        if (role.code === 'SUPER_ADMIN') throw new Error('Super Administrator role permissions cannot be restricted.');

        await tx.query(`DELETE FROM role_permissions WHERE role_id = $1`, [targetId]);
        for (const [modCode, actions] of Object.entries(matrix)) {
          for (const [act, allowed] of Object.entries(actions || {})) {
            if (allowed) {
              await tx.query(
                `INSERT INTO role_permissions (id, role_id, module_code, action, granted, updated_at)
                 VALUES ($1, $2, $3, $4, 1, CURRENT_TIMESTAMP)`,
                [crypto.randomUUID(), targetId, modCode, act]
              );
              grantedCount++;
            }
          }
        }
        await tx.query(
          `INSERT INTO permission_change_logs (id, target_type, target_id, target_name, changed_by, summary, created_at)
           VALUES ($1, 'role', $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
          [
            crypto.randomUUID(),
            targetId,
            role.name,
            req.user!.username,
            `Updated role permission matrix (${grantedCount} permissions granted)`,
          ]
        );
      } else {
        const uRes = await tx.query<{ username: string; role_id: string }>(
          `SELECT username, role_id FROM users WHERE id = $1`,
          [targetId]
        );
        const u = uRes.rows[0];
        if (!u) throw new Error('User not found');

        await tx.query(`DELETE FROM user_permissions WHERE user_id = $1`, [targetId]);
        for (const [modCode, actions] of Object.entries(matrix)) {
          for (const [act, allowed] of Object.entries(actions || {})) {
            await tx.query(
              `INSERT INTO user_permissions (id, user_id, module_code, action, effect, updated_by, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
              [crypto.randomUUID(), targetId, modCode, act, allowed ? 'allow' : 'deny', req.user!.username]
            );
            if (allowed) grantedCount++;
          }
        }
        await tx.query(
          `INSERT INTO permission_change_logs (id, target_type, target_id, target_name, changed_by, summary, created_at)
           VALUES ($1, 'user', $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
          [
            crypto.randomUUID(),
            targetId,
            u.username,
            req.user!.username,
            `Saved explicit user permission overrides (${grantedCount} active grants)`,
          ]
        );
      }
    });

    await writeAuditLog({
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
  })
);

/** 7.6 Read-Only PostgreSQL Database Inspector (Allowlisted & Redacted, NO generic mutations or purge) */
async function resolveValidatedTable(tableNameRaw: string) {
  const actualName = resolveActualTableName(tableNameRaw);
  if (!actualName) return null;
  const cols = await getTableColumns(actualName);
  const primaryKeys = cols
    .filter((c) => c.pk > 0)
    .sort((a, b) => a.pk - b.pk)
    .map((c) => c.name);
  return { tableName: actualName, cols, primaryKeys };
}

adminRouter.get(
  '/database/tables',
  requirePermission('ADMIN_DB_VIEWER', 'view'),
  asyncHandler(async (_req, res) => {
    await refreshSchemaMetadata();
    const schemaName = getTargetSchema();
    const tableNames = getAllSchemaTables();

    const summary = await Promise.all(
      tableNames.map(async (table) => {
        const quoted = quoteIdentifier(table);
        const [countRes, cols, fkRes, idxRes] = await Promise.all([
          query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM ${quoted}`),
          getTableColumns(table),
          query<{ table: string; from: string; to: string }>(
            `SELECT
               ccu.table_name AS "table",
               kcu.column_name AS "from",
               ccu.column_name AS "to"
             FROM information_schema.table_constraints tc
             JOIN information_schema.key_column_usage kcu
               ON tc.constraint_schema = kcu.constraint_schema AND tc.constraint_name = kcu.constraint_name
             JOIN information_schema.constraint_column_usage ccu
               ON ccu.constraint_schema = tc.constraint_schema AND ccu.constraint_name = tc.constraint_name
             WHERE tc.constraint_type = 'FOREIGN KEY'
               AND tc.table_schema = $1
               AND tc.table_name = $2`,
            [schemaName, table]
          ),
          query<{ name: string; unique: number }>(
            `SELECT
               i.relname AS name,
               CASE WHEN ix.indisunique THEN 1 ELSE 0 END AS "unique"
             FROM pg_class t
             JOIN pg_namespace n ON n.oid = t.relnamespace
             JOIN pg_index ix ON t.oid = ix.indrelid
             JOIN pg_class i ON i.oid = ix.indexrelid
             WHERE n.nspname = $1 AND t.relname = $2 AND t.relkind = 'r'
             ORDER BY i.relname ASC`,
            [schemaName, table]
          ),
        ]);

        return {
          schemaName,
          tableName: table,
          recordCount: Number(countRes.rows[0]?.cnt ?? 0),
          columnCount: cols.length,
          primaryKeys: cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name),
          foreignKeyCount: fkRes.rows.length,
          indexCount: idxRes.rows.length,
          columns: cols,
          foreignKeys: fkRes.rows,
          indexes: idxRes.rows,
        };
      })
    );

    res.json({ databaseName: `velora (PostgreSQL / ${schemaName})`, tables: summary });
  })
);

adminRouter.get(
  '/database/tables/:tableName/preview',
  requirePermission('ADMIN_DB_VIEWER', 'view'),
  asyncHandler(async (req, res) => {
    const resolved = await resolveValidatedTable(String(req.params.tableName || ''));
    if (!resolved) {
      res.status(404).json({ error: 'Table not found in authorised Velora schema.' });
      return;
    }

    const { tableName, primaryKeys } = resolved;
    const quoted = quoteIdentifier(tableName);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(5, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const totalRes = await query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM ${quoted}`);
    const total = Number(totalRes.rows[0]?.cnt ?? 0);

    if (primaryKeys.length === 0) {
      const rawRes = await query<Record<string, unknown>>(
        `SELECT ctid::text AS __velora_ctid, * FROM ${quoted} LIMIT $1 OFFSET $2`,
        [limit, offset]
      );
      const rowKeys = rawRes.rows.map((r) => ({ __ctid: r.__velora_ctid }));
      const cleanRows = rawRes.rows.map((r) => {
        const { __velora_ctid: _ignored, ...rest } = r;
        return redactRow(rest);
      });
      res.json({
        tableName,
        page,
        limit,
        total,
        primaryKeys,
        readOnly: true,
        rows: cleanRows,
        rowKeys,
      });
      return;
    }

    const orderClause = primaryKeys.map((pk) => quoteIdentifier(pk)).join(', ');
    const rowsRes = await query<Record<string, unknown>>(
      `SELECT * FROM ${quoted} ORDER BY ${orderClause} LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    const rowKeys = rowsRes.rows.map((r) => Object.fromEntries(primaryKeys.map((pk) => [pk, r[pk]])));

    res.json({
      tableName,
      page,
      limit,
      total,
      primaryKeys,
      readOnly: true,
      rows: rowsRes.rows.map((r) => redactRow(r)),
      rowKeys,
    });
  })
);

/** Generic table INSERT / UPDATE / DELETE and database purge are permanently disabled in production PostgreSQL mode */
const disabledDbMutationHandler = (_req: VeloraRequest, res: import('express').Response) => {
  res.status(403).json({
    error: 'Generic database table mutations are permanently disabled in production PostgreSQL mode. Use authorized ERP business modules instead.',
    code: 'DB_MUTATION_DISABLED',
  });
};

adminRouter.post('/database/tables/:tableName/rows', requirePermission('ADMIN_DB_VIEWER', 'add'), disabledDbMutationHandler);
adminRouter.put('/database/tables/:tableName/rows', requirePermission('ADMIN_DB_VIEWER', 'edit'), disabledDbMutationHandler);
adminRouter.patch('/database/tables/:tableName/rows', requirePermission('ADMIN_DB_VIEWER', 'edit'), disabledDbMutationHandler);
adminRouter.delete('/database/tables/:tableName/rows', requirePermission('ADMIN_DB_VIEWER', 'delete'), disabledDbMutationHandler);

adminRouter.post('/database/purge-dummy-data', requirePermission('ADMIN_DB_VIEWER', 'delete'), (_req: VeloraRequest, res) => {
  res.status(403).json({
    error: 'Database purge and dummy-data reset operations are permanently disabled in production PostgreSQL mode.',
    code: 'DB_PURGE_DISABLED',
  });
});

/** Immutable Audit Trail & Login Activity */
adminRouter.get(
  '/audit-logs',
  requirePermission('ADMIN_AUDIT', 'view'),
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const limit = Math.min(200, Math.max(20, Number(req.query.limit) || 80));

    const logsPromise = search
      ? query(
          `SELECT * FROM audit_logs
           WHERE lower(username) LIKE $1 OR lower(action) LIKE $2 OR lower(module_code) LIKE $3 OR lower(COALESCE(document_number,'')) LIKE $4
           ORDER BY created_at DESC LIMIT $5`,
          [`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, limit]
        )
      : query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1`, [limit]);

    const [logsRes, settingsRes, backupsRes] = await Promise.all([
      logsPromise,
      query(`SELECT * FROM application_settings ORDER BY category, key`),
      query(`SELECT * FROM backup_history ORDER BY created_at DESC LIMIT 20`),
    ]);

    res.json({ logs: logsRes.rows, settings: settingsRes.rows, backups: backupsRes.rows });
  })
);

/** Native PostgreSQL Snapshot Backup targeting ONLY Velora "velora" database via pg_dump */
adminRouter.post(
  '/backups/run',
  requirePermission('ADMIN_AUDIT', 'add'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const backupDir = path.resolve(process.env.BACKUP_DIRECTORY || path.join(process.cwd(), 'data', 'backups'));
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `velora_db_backup_${stamp}.dump`;
    const destPath = path.join(backupDir, fileName);

    const dbHost = process.env.DATABASE_HOST || '127.0.0.1';
    const dbPort = process.env.DATABASE_PORT || '5432';
    const dbUser = process.env.DATABASE_USER || 'postgres';
    const dbName = 'velora';
    const dbSchema = getTargetSchema();

    try {
      await execFileAsync(
        'pg_dump',
        ['-h', dbHost, '-p', dbPort, '-U', dbUser, '-d', dbName, '-n', dbSchema, '-Fc', '-f', destPath],
        {
          env: {
            ...process.env,
            PGPASSWORD: process.env.DATABASE_PASSWORD || '',
          },
          timeout: 120000,
        }
      );

      if (!fs.existsSync(destPath)) {
        throw new Error('pg_dump completed without producing backup archive.');
      }
      const sizeBytes = fs.statSync(destPath).size;
      if (sizeBytes <= 0) {
        throw new Error('pg_dump produced an empty backup archive.');
      }

      const id = crypto.randomUUID();
      await query(
        `INSERT INTO backup_history (id, file_name, target_database, size_bytes, backup_type, integrity_status, triggered_by, status, created_at)
         VALUES ($1, $2, 'velora', $3, 'Manual', 'Verified', $4, 'Completed', CURRENT_TIMESTAMP)`,
        [id, fileName, sizeBytes, req.user!.username]
      );

      await writeAuditLog({
        userId: req.user!.id,
        username: req.user!.username,
        action: 'MANUAL_DB_BACKUP',
        moduleCode: 'ADMIN_AUDIT',
        recordId: id,
        newValue: { fileName, sizeBytes, targetDatabase: 'velora' },
        ipAddress: req.ip,
        requestId: req.requestId,
      });

      res.status(201).json({ id, fileName, sizeBytes, status: 'Completed' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('PostgreSQL pg_dump backup failed:', msg);
      res.status(503).json({
        error: `PostgreSQL pg_dump backup failed: ${msg}. Run scripts/backup.sh on the database host if pg_dump is not installed on this runtime.`,
      });
    }
  })
);

/** Protected Single-Mill Application Configuration (Bally Jute Company Limited) */
adminRouter.get(
  '/app-config',
  requirePermission('ADMIN_DASHBOARD', 'view'),
  asyncHandler(async (_req, res) => {
    const [orgRes, millRes, settingsRes] = await Promise.all([
      query<Record<string, unknown>>(`SELECT * FROM companies WHERE id = 'comp-bjcl'`),
      query<Record<string, unknown>>(`SELECT * FROM mills WHERE id = 'mill-bally'`),
      query<{ key: string; value: string }>(
        `SELECT key, value FROM application_settings WHERE category IN ('branding', 'organization')`
      ),
    ]);

    const org = orgRes.rows[0];
    const mill = millRes.rows[0];
    const map: Record<string, string> = {};
    for (const s of settingsRes.rows) map[s.key] = s.value;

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
  })
);

adminRouter.put(
  '/app-config',
  requirePermission('ADMIN_DASHBOARD', 'update'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const b = req.body || {};
    await runInTransaction(async (tx) => {
      await tx.query(
        `UPDATE companies
         SET gstin = $1, pan = $2, cin = $3, state = $4, city = $5, address = $6, email = $7, phone = $8, updated_at = CURRENT_TIMESTAMP
         WHERE id = 'comp-bjcl'`,
        [
          String(b.gstin || ''),
          String(b.pan || ''),
          String(b.cin || ''),
          String(b.state || 'West Bengal'),
          String(b.city || 'Howrah'),
          String(b.address || ''),
          String(b.email || ''),
          String(b.phone || ''),
        ]
      );
      await tx.query(
        `UPDATE mills
         SET installed_spindles = $1, installed_looms = $2, daily_capacity_mt = $3, updated_at = CURRENT_TIMESTAMP
         WHERE id = 'mill-bally'`,
        [Number(b.installed_spindles) || 14800, Number(b.installed_looms) || 860, Number(b.daily_capacity_mt) || 185]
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
        await tx.query(
          `INSERT INTO application_settings (key, value, category, updated_by, updated_at)
           VALUES ($1, $2, 'organization', $3, CURRENT_TIMESTAMP)
           ON CONFLICT (key) DO UPDATE SET
             value = EXCLUDED.value,
             updated_by = EXCLUDED.updated_by,
             updated_at = CURRENT_TIMESTAMP`,
          [k, v, req.user!.username]
        );
      }
    });

    await writeAuditLog({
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
  })
);

/** Update Application Setting */
adminRouter.put(
  '/settings/:key',
  requirePermission('ADMIN_AUDIT', 'update'),
  asyncHandler(async (req: VeloraRequest, res) => {
    const val = String(req.body?.value ?? '').trim();
    const upd = await query(
      `UPDATE application_settings SET value = $1, updated_by = $2, updated_at = CURRENT_TIMESTAMP WHERE key = $3`,
      [val, req.user!.username, req.params.key]
    );
    if (!upd.rowCount) {
      res.status(404).json({ error: 'Application setting key not found.' });
      return;
    }
    await writeAuditLog({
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
  })
);
