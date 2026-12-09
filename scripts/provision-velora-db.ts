/**
 * Provisions operational baseline RBAC modules, role permissions,
 * initial Super Admin user, and master reference integrity on the `velora` database.
 *
 * Safe & idempotent: never overwrites existing business transactions or users.
 * Usage: npm run db:provision
 */
import 'dotenv/config';
import {
  closeDb,
  initializeDatabaseConnection,
  query,
  refreshSchemaMetadata,
  runInTransaction,
} from '../src/server/db/connection.ts';
import { hashPassword } from '../src/server/security/auth.ts';
import { ALL_SUBMODULES, MODULE_TREE, PERMISSION_ACTIONS } from '../src/shared/modules.ts';

const ADMIN_PASSWORD = process.env.VELORA_ADMIN_PASSWORD || 'Admin@1234';

const ROLE_ALLOWED_ACTIONS: Record<string, Set<string>> = {
  'role-sales-mgr': new Set([
    'access', 'view', 'add', 'edit', 'update', 'approve', 'reject',
    'print', 'export_excel', 'export_pdf', 'export_csv', 'import',
    'download_attachment', 'upload_attachment', 'view_financial',
  ]),
  'role-accounts': new Set([
    'access', 'view', 'add', 'edit', 'update', 'print',
    'export_excel', 'export_pdf', 'export_csv', 'download_attachment',
    'upload_attachment', 'view_financial',
  ]),
  'role-dispatch': new Set([
    'access', 'view', 'add', 'edit', 'update', 'print',
    'export_excel', 'export_pdf', 'export_csv', 'download_attachment',
    'upload_attachment',
  ]),
  'role-viewer': new Set([
    'access', 'view', 'print', 'export_excel', 'export_pdf', 'export_csv',
  ]),
};

async function main() {
  await initializeDatabaseConnection();

  const dbCheck = await query<{ current_database: string; current_user: string }>(
    'SELECT current_database() AS current_database, current_user AS current_user'
  );
  const actualDb = dbCheck.rows[0]?.current_database;
  if (actualDb !== 'velora') {
    throw new Error(`SAFETY ABORT: Provisioning must run on database "velora", connected to "${actualDb}".`);
  }

  await runInTransaction(async (tx) => {
    await refreshSchemaMetadata(tx);

    // 1. Sync full MODULE_TREE into `modules`
    let sortIdx = 1;
    for (const group of MODULE_TREE) {
      for (const sub of group.submodules) {
        await tx.query(
          `INSERT INTO modules (code, parent_code, name, route, section_label, is_admin_only, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (code) DO UPDATE
           SET parent_code = EXCLUDED.parent_code,
               name = EXCLUDED.name,
               route = EXCLUDED.route,
               section_label = EXCLUDED.section_label,
               is_admin_only = EXCLUDED.is_admin_only,
               sort_order = EXCLUDED.sort_order`,
          [
            sub.code,
            sub.parentCode,
            sub.name,
            sub.route,
            group.sectionLabel,
            sub.isAdminOnly || group.isAdminOnly ? 1 : 0,
            sortIdx++,
          ]
        );
      }
    }

    // 2. Grant all 22 actions on every submodule to Super Admin, plus sensible baseline for standard roles
    const nowIso = new Date().toISOString();
    for (const sub of ALL_SUBMODULES) {
      for (const act of PERMISSION_ACTIONS) {
        const saPermId = `rp-sa-${sub.code}-${act.key}`;
        await tx.query(
          `INSERT INTO role_permissions (id, role_id, module_code, action, granted, updated_at)
           VALUES ($1, 'role-super-admin', $2, $3, 1, $4)
           ON CONFLICT (id) DO UPDATE SET granted = 1, updated_at = EXCLUDED.updated_at`,
          [saPermId, sub.code, act.key, nowIso]
        );

        if (!sub.isAdminOnly) {
          for (const [roleId, allowed] of Object.entries(ROLE_ALLOWED_ACTIONS)) {
            const granted = allowed.has(act.key) ? 1 : 0;
            const permId = `rp-${roleId.replace('role-', '')}-${sub.code}-${act.key}`;
            await tx.query(
              `INSERT INTO role_permissions (id, role_id, module_code, action, granted, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6)
               ON CONFLICT (id) DO NOTHING`,
              [permId, roleId, sub.code, act.key, granted, nowIso]
            );
          }
        }
      }
    }

    // 3. Ensure an initial Super Admin account exists for immediate login
    const existingAdmin = await tx.query<{ id: string }>(
      `SELECT id FROM users WHERE role_id = 'role-super-admin' OR LOWER(username) = 'admin' LIMIT 1`
    );

    if (existingAdmin.rows.length === 0) {
      const { hash, salt } = hashPassword(ADMIN_PASSWORD);
      const adminId = 'usr-super-admin';
      await tx.query(
        `INSERT INTO users (
          id, employee_code, full_name, username, email, mobile, designation,
          department_id, default_company_id, default_mill_id, role_id,
          password_hash, password_salt, must_change_password, mfa_enabled,
          failed_login_count, status, created_at, updated_at
        ) VALUES (
          $1, 'EMP-001', 'System Administrator', 'admin', 'admin@ballyjute.com',
          '+91-33-2654-1000', 'Chief System Administrator',
          'dept-admin', 'comp-bjcl', 'mill-bally', 'role-super-admin',
          $2, $3, 0, 0, 0, 'Active', $4, $4
        )`,
        [adminId, hash, salt, nowIso]
      );

      await tx.query(
        `INSERT INTO user_company_access (user_id, company_id) VALUES ($1, 'comp-bjcl') ON CONFLICT DO NOTHING`,
        [adminId]
      );
      await tx.query(
        `INSERT INTO user_mill_access (user_id, mill_id) VALUES ($1, 'mill-bally') ON CONFLICT DO NOTHING`,
        [adminId]
      );
      await tx.query(
        `INSERT INTO user_preferences (user_id, theme, number_format, updated_at)
         VALUES ($1, 'light', 'en-IN', $2) ON CONFLICT (user_id) DO NOTHING`,
        [adminId, nowIso]
      );
    }

    const counts = await tx.query<{
      q_cnt: number;
      p_cnt: number;
      m_cnt: number;
      u_cnt: number;
    }>(`
      SELECT
        (SELECT COUNT(*)::int FROM public."qulity_master") AS q_cnt,
        (SELECT COUNT(*)::int FROM public."Packing_Master") AS p_cnt,
        (SELECT COUNT(*)::int FROM public."modules") AS m_cnt,
        (SELECT COUNT(*)::int FROM public."users") AS u_cnt
    `);

    const c = counts.rows[0];
    console.log(
      `[Velora Provision] Verified database "${actualDb}" (user: ${dbCheck.rows[0]?.current_user}): ` +
        `${c.m_cnt} modules, ${c.u_cnt} user(s), ${c.q_cnt} qulity_master rows, ${c.p_cnt} Packing_Master rows.`
    );
  });
}

main()
  .catch((err) => {
    console.error('[Velora Provision Error]', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
