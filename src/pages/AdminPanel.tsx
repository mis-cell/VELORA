import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  HardDrive,
  History,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  Square,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost, apiPut } from '../lib/api';
import { formatDateIN } from '../shared/formatters';
import { ALL_SUBMODULES, MODULE_TREE, PERMISSION_ACTIONS } from '../shared/modules';
import { REQUIREMENTS_250 } from '../shared/traceability';

export type AdminTab = 'overview' | 'users' | 'permissions' | 'database' | 'audit';

interface AdminDashboardData {
  stats: {
    totalUsers: number;
    activeUsers: number;
    inactiveUsers: number;
    lockedUsers: number;
    activeSessions: number;
    totalRoles: number;
    totalModules: number;
    totalSubmodules: number;
    databaseTableCount: number;
    pendingApprovals: number;
    failedLogins24h: number;
    appHealth: string;
    databaseEngine: string;
    lastBackup: { file_name: string; created_at: string; size_bytes: number } | null;
  };
  recentLogins: Array<{ id: string; username_or_email: string; ip_address?: string; success: number; failure_reason?: string; created_at: string }>;
  recentPermChanges: Array<{ id: string; target_type: string; target_name: string; changed_by: string; summary: string; created_at: string }>;
  recentAudits: Array<{ id: string; username: string; action: string; module_code: string; document_number?: string; result: string; created_at: string }>;
}

interface AdminUserRow {
  id: string;
  employee_code: string;
  full_name: string;
  username: string;
  email: string;
  mobile?: string;
  designation?: string;
  department_id?: string | null;
  department_name?: string | null;
  default_company_id: string;
  company_name?: string;
  default_mill_id?: string | null;
  mill_name?: string | null;
  role_id: string;
  role_code: string;
  role_name: string;
  status: string;
  must_change_password: number;
  mfa_enabled: number;
  failed_login_count: number;
  last_login_at?: string | null;
  company_ids: string[];
  mill_ids: string[];
  active_sessions: number;
}

interface RoleRow {
  id: string;
  code: string;
  name: string;
  description?: string;
  is_system: number;
  is_admin: number;
  user_count?: number;
}

interface DbTableMeta {
  schemaName: string;
  tableName: string;
  recordCount: number;
  columnCount: number;
  primaryKeys: string[];
  foreignKeyCount: number;
  indexCount: number;
  columns: Array<{ name: string; type: string; notnull: number; pk: number }>;
  foreignKeys: Array<{ table: string; from: string; to: string }>;
  indexes: Array<{ name: string; unique: number }>;
}

interface AdminPanelProps {
  initialTab: AdminTab;
  onNavigate: (route: string) => void;
}

const TAB_ROUTES: Record<AdminTab, string> = {
  overview: '/admin/overview',
  users: '/admin/users',
  permissions: '/admin/permissions',
  database: '/admin/database',
  audit: '/admin/audit',
};

export function AdminPanel({ initialTab, onNavigate }: AdminPanelProps) {
  const { notify, refreshProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Tab 1: Overview + Protected Single-Mill Application Configuration
  const [dash, setDash] = useState<AdminDashboardData | null>(null);
  const [appConfig, setAppConfig] = useState<{
    software_name: string;
    company_name: string;
    mill_name: string;
    gstin: string;
    pan: string;
    cin: string;
    iec: string;
    state: string;
    city: string;
    address: string;
    email: string;
    phone: string;
    installed_spindles: number;
    installed_looms: number;
    daily_capacity_mt: number;
    invoice_footer_note: string;
  } | null>(null);
  const [configSaving, setConfigSaving] = useState(false);

  // Tab 2: Users
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userModal, setUserModal] = useState<{ open: boolean; editing: AdminUserRow | null }>({ open: false, editing: null });
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [copyTarget, setCopyTarget] = useState<AdminUserRow | null>(null);
  const [copySourceId, setCopySourceId] = useState('');

  // User Form State
  const [uForm, setUForm] = useState({
    employee_code: '',
    full_name: '',
    username: '',
    email: '',
    mobile: '',
    designation: '',
    department_id: '',
    default_company_id: '',
    default_mill_id: '',
    role_id: '',
    password: '',
    status: 'Active',
    company_ids: [] as string[],
    mill_ids: [] as string[],
    must_change_password: false,
  });

  // Tab 3: Roles & Permission Matrix
  const [matrixTargetType, setMatrixTargetType] = useState<'role' | 'user'>('role');
  const [matrixTargetId, setMatrixTargetId] = useState<string>('');
  const [matrixRoleCode, setMatrixRoleCode] = useState<string>('');
  const [matrix, setMatrix] = useState<Record<string, Record<string, boolean>>>({});
  const [permHistory, setPermHistory] = useState<Array<Record<string, unknown>>>([]);
  const [matrixSearch, setMatrixSearch] = useState('');
  const [expandedMod, setExpandedMod] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const g of MODULE_TREE) init[g.code] = true;
    return init;
  });
  const [matrixSaving, setMatrixSaving] = useState(false);
  const [newRoleModal, setNewRoleModal] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({ code: '', name: '', description: '', is_admin: false });

  // Tab 4: Safe Read-Only Database Table Viewer
  const [dbName, setDbName] = useState('');
  const [dbTables, setDbTables] = useState<DbTableMeta[]>([]);
  const [dbSearch, setDbSearch] = useState('');
  const [selectedTable, setSelectedTable] = useState<DbTableMeta | null>(null);
  const [tablePreview, setTablePreview] = useState<{ total: number; page: number; rows: Array<Record<string, unknown>> } | null>(null);

  // Tab 5: Audit, Settings, Backups & 250 Traceability
  const [auditSubTab, setAuditSubTab] = useState<'logs' | 'settings' | 'traceability'>('logs');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [settings, setSettings] = useState<Array<{ key: string; value: string; category: string; description: string }>>([]);
  const [backups, setBackups] = useState<Array<Record<string, unknown>>>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [traceSearch, setTraceSearch] = useState('');

  const loadDashboard = async () => {
    const [res, cfg] = await Promise.all([
      apiGet<AdminDashboardData>('/admin/dashboard'),
      apiGet<{
        software_name: string;
        company_name: string;
        mill_name: string;
        gstin: string;
        pan: string;
        cin: string;
        iec: string;
        state: string;
        city: string;
        address: string;
        email: string;
        phone: string;
        installed_spindles: number;
        installed_looms: number;
        daily_capacity_mt: number;
        invoice_footer_note: string;
      }>('/admin/app-config'),
    ]);
    setDash(res);
    setAppConfig(cfg);
  };

  const saveAppConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appConfig) return;
    setConfigSaving(true);
    try {
      await apiPut('/admin/app-config', appConfig);
      notify('success', 'Protected Application Configuration saved for Bally Jute Company Limited.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save application configuration.');
    } finally {
      setConfigSaving(false);
    }
  };

  const loadUsersAndRoles = async () => {
    const [uRes, rRes] = await Promise.all([
      apiGet<{
        users: AdminUserRow[];
        roles: RoleRow[];
        departments: Array<{ id: string; code: string; name: string }>;
      }>('/admin/users'),
      apiGet<{ roles: RoleRow[] }>('/admin/roles'),
    ]);
    setUsers(uRes.users || []);
    setRoles(rRes.roles || uRes.roles || []);
    setDepartments(uRes.departments || []);

    if (!matrixTargetId && (rRes.roles?.length || 0) > 0) {
      const firstNonSuper = rRes.roles.find((r) => r.code !== 'SUPER_ADMIN') || rRes.roles[0];
      setMatrixTargetId(firstNonSuper.id);
    }
  };

  const loadMatrix = async (type: 'role' | 'user', id: string) => {
    if (!id) return;
    const res = await apiGet<{
      roleCode: string;
      matrix: Record<string, Record<string, boolean>>;
      history: Array<Record<string, unknown>>;
    }>('/admin/permissions/matrix', { targetType: type, targetId: id });
    setMatrixRoleCode(res.roleCode || '');
    setMatrix(res.matrix || {});
    setPermHistory(res.history || []);
  };

  const loadDatabaseTables = async () => {
    const res = await apiGet<{ databaseName: string; tables: DbTableMeta[] }>('/admin/database/tables');
    setDbName(res.databaseName);
    setDbTables(res.tables || []);
    if (res.tables?.length && !selectedTable) {
      setSelectedTable(res.tables[0]);
      void loadTablePreview(res.tables[0].tableName, 1);
    }
  };

  const loadTablePreview = async (tableName: string, page = 1) => {
    const res = await apiGet<{ total: number; page: number; rows: Array<Record<string, unknown>> }>(
      `/admin/database/tables/${tableName}/preview`,
      { page, limit: 20 }
    );
    setTablePreview(res);
  };

  const loadAudit = async (q = auditSearch) => {
    const res = await apiGet<{
      logs: Array<Record<string, unknown>>;
      settings: Array<{ key: string; value: string; category: string; description: string }>;
      backups: Array<Record<string, unknown>>;
    }>('/admin/audit-logs', { search: q || undefined });
    setAuditLogs(res.logs || []);
    setSettings(res.settings || []);
    setBackups(res.backups || []);
  };

  useEffect(() => {
    if (activeTab === 'overview') void loadDashboard();
    if (activeTab === 'users' || activeTab === 'permissions') void loadUsersAndRoles();
    if (activeTab === 'database') void loadDatabaseTables();
    if (activeTab === 'audit') void loadAudit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'permissions' && matrixTargetId) {
      void loadMatrix(matrixTargetType, matrixTargetId);
    }
  }, [activeTab, matrixTargetType, matrixTargetId]);

  const openCreateUser = () => {
    setUForm({
      employee_code: `EMP-${Math.floor(1000 + Math.random() * 8999)}`,
      full_name: '',
      username: '',
      email: '',
      mobile: '',
      designation: '',
      department_id: departments[0]?.id || '',
      default_company_id: 'comp-bjcl',
      default_mill_id: 'mill-bally',
      role_id: roles.find((r) => r.code !== 'SUPER_ADMIN')?.id || roles[0]?.id || '',
      password: '',
      status: 'Active',
      company_ids: ['comp-bjcl'],
      mill_ids: ['mill-bally'],
      must_change_password: false,
    });
    setUserModal({ open: true, editing: null });
  };

  const openEditUser = (u: AdminUserRow) => {
    setUForm({
      employee_code: u.employee_code,
      full_name: u.full_name,
      username: u.username,
      email: u.email,
      mobile: u.mobile || '',
      designation: u.designation || '',
      department_id: u.department_id || '',
      default_company_id: u.default_company_id,
      default_mill_id: u.default_mill_id || '',
      role_id: u.role_id,
      password: '',
      status: u.status,
      company_ids: u.company_ids.length ? u.company_ids : [u.default_company_id],
      mill_ids: u.mill_ids,
      must_change_password: Boolean(u.must_change_password),
    });
    setUserModal({ open: true, editing: u });
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (userModal.editing) {
        await apiPut(`/admin/users/${userModal.editing.id}`, {
          full_name: uForm.full_name,
          mobile: uForm.mobile,
          designation: uForm.designation,
          department_id: uForm.department_id || null,
          default_company_id: 'comp-bjcl',
          default_mill_id: 'mill-bally',
          role_id: uForm.role_id,
          status: uForm.status,
          company_ids: ['comp-bjcl'],
          mill_ids: ['mill-bally'],
          must_change_password: uForm.must_change_password,
        });
        notify('success', `Updated user ${uForm.username}.`);
      } else {
        await apiPost('/admin/users', {
          ...uForm,
          department_id: uForm.department_id || null,
          default_company_id: 'comp-bjcl',
          default_mill_id: 'mill-bally',
          company_ids: ['comp-bjcl'],
          mill_ids: ['mill-bally'],
        });
        notify('success', `Created corporate user ${uForm.username}.`);
      }
      setUserModal({ open: false, editing: null });
      await loadUsersAndRoles();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save user.');
    }
  };

  const toggleUserStatus = async (u: AdminUserRow) => {
    const nextStatus = u.status === 'Active' ? 'Locked' : 'Active';
    try {
      await apiPut(`/admin/users/${u.id}`, { status: nextStatus });
      notify('success', `User ${u.username} marked ${nextStatus}.`);
      await loadUsersAndRoles();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  const submitResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiPost(`/admin/users/${resetTarget.id}/reset-password`, { newPassword: resetPassword });
      notify('success', `Password reset for ${resetTarget.username} and existing sessions revoked.`);
      setResetTarget(null);
      setResetPassword('');
      await loadUsersAndRoles();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Password reset failed.');
    }
  };

  const revokeSessions = async (u: AdminUserRow) => {
    try {
      await apiPost(`/admin/users/${u.id}/revoke-sessions`);
      notify('success', `Revoked active sessions for ${u.username}.`);
      await loadUsersAndRoles();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to revoke sessions.');
    }
  };

  const submitCopyPermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copyTarget || !copySourceId) return;
    try {
      await apiPost(`/admin/users/${copyTarget.id}/copy-permissions`, { sourceUserId: copySourceId });
      notify('success', `Copied role, permission overrides and scopes to ${copyTarget.username}.`);
      setCopyTarget(null);
      setCopySourceId('');
      await loadUsersAndRoles();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to copy permissions.');
    }
  };

  // Permission Matrix Helpers
  const isSuperRoleLocked = matrixTargetType === 'role' && matrixRoleCode === 'SUPER_ADMIN';

  const toggleCell = (modCode: string, actionKey: string) => {
    if (isSuperRoleLocked) return;
    setMatrix((prev) => ({
      ...prev,
      [modCode]: {
        ...(prev[modCode] || {}),
        [actionKey]: !prev[modCode]?.[actionKey],
      },
    }));
  };

  const setAllForSubmodule = (modCode: string, value: boolean) => {
    if (isSuperRoleLocked) return;
    const nextRow: Record<string, boolean> = {};
    for (const a of PERMISSION_ACTIONS) nextRow[a.key] = value;
    setMatrix((prev) => ({ ...prev, [modCode]: nextRow }));
  };

  const setAllForGroup = (groupCode: string, value: boolean) => {
    if (isSuperRoleLocked) return;
    const grp = MODULE_TREE.find((g) => g.code === groupCode);
    if (!grp) return;
    setMatrix((prev) => {
      const next = { ...prev };
      for (const sub of grp.submodules) {
        const row: Record<string, boolean> = {};
        for (const a of PERMISSION_ACTIONS) row[a.key] = value;
        next[sub.code] = row;
      }
      return next;
    });
  };

  const setAllGlobal = (value: boolean) => {
    if (isSuperRoleLocked) return;
    const next: Record<string, Record<string, boolean>> = {};
    for (const sub of ALL_SUBMODULES) {
      next[sub.code] = {};
      for (const a of PERMISSION_ACTIONS) next[sub.code][a.key] = value;
    }
    setMatrix(next);
  };

  const saveMatrix = async () => {
    if (!matrixTargetId) return;
    setMatrixSaving(true);
    try {
      const res = await apiPut<{ grantedCount: number }>('/admin/permissions/matrix', {
        targetType: matrixTargetType,
        targetId: matrixTargetId,
        matrix,
      });
      notify('success', `Saved permission matrix (${res.grantedCount} active grants). Enforced immediately without restart.`);
      await loadMatrix(matrixTargetType, matrixTargetId);
      await refreshProfile();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save permission matrix.');
    } finally {
      setMatrixSaving(false);
    }
  };

  const createRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiPost<{ id: string }>('/admin/roles', newRoleForm);
      notify('success', `Role ${newRoleForm.name} created.`);
      setNewRoleModal(false);
      setNewRoleForm({ code: '', name: '', description: '', is_admin: false });
      await loadUsersAndRoles();
      setMatrixTargetType('role');
      setMatrixTargetId(res.id);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to create role.');
    }
  };

  const triggerManualBackup = async () => {
    setBackupBusy(true);
    try {
      const res = await apiPost<{ fileName: string; sizeBytes: number }>('/admin/backups/run');
      notify('success', `Verified backup created: ${res.fileName} (${Math.round(res.sizeBytes / 1024)} KB)`);
      await loadAudit();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const updateSetting = async (key: string, value: string) => {
    try {
      await apiPut(`/admin/settings/${key}`, { value });
      notify('success', `Updated setting "${key}".`);
      await loadAudit();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update setting.');
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.full_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role_name.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredTables = useMemo(() => {
    const q = dbSearch.trim().toLowerCase();
    if (!q) return dbTables;
    return dbTables.filter((t) => t.tableName.toLowerCase().includes(q));
  }, [dbTables, dbSearch]);

  const filteredTrace = useMemo(() => {
    const q = traceSearch.trim().toLowerCase();
    if (!q) return REQUIREMENTS_250;
    return REQUIREMENTS_250.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.section.toLowerCase().includes(q) ||
        r.route.toLowerCase().includes(q) ||
        String(r.id).includes(q)
    );
  }, [traceSearch]);

  const switchTab = (tab: AdminTab) => {
    setActiveTab(tab);
    onNavigate(TAB_ROUTES[tab]);
  };

  return (
    <div className="space-y-6">
      {/* Header & Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-white tracking-tight">
            Velora Administration &amp; Security Control Centre
          </h1>
          <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
            Bally Jute Company Limited · Single-mill Application Configuration, strict deny-by-default RBAC, 22-action matrix, redacted DB inspector &amp; PostgreSQL &quot;sale&quot; backups
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[#EBDCE2] dark:border-[#2D293E] pb-3">
        {[
          { key: 'overview' as const, label: 'Admin Overview & App Config', icon: Shield },
          { key: 'users' as const, label: 'User Management', icon: Users },
          { key: 'permissions' as const, label: 'Roles & 22-Action Matrix', icon: KeyRound },
          { key: 'database' as const, label: 'Safe DB Table Viewer', icon: Database },
          { key: 'audit' as const, label: 'Audit, Settings & Traceability', icon: History },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => switchTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === t.key
                  ? 'bg-[#E6324B] text-white'
                  : 'bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-[#3B3042] dark:text-[#C5B9CE] hover:bg-[#FDF6F7] dark:hover:bg-[#252134]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: ADMIN OVERVIEW & PROTECTED APPLICATION CONFIGURATION */}
      {activeTab === 'overview' && dash && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Total / Active Users', val: `${dash.stats.totalUsers} / ${dash.stats.activeUsers}`, sub: `Locked: ${dash.stats.lockedUsers}` },
              { label: 'Active Sessions', val: String(dash.stats.activeSessions), sub: `Failed logins (24h): ${dash.stats.failedLogins24h}` },
              { label: 'RBAC Roles & Modules', val: `${dash.stats.totalRoles} Roles`, sub: `${dash.stats.totalModules} groups · ${dash.stats.totalSubmodules} submodules` },
              { label: 'Database & Health', val: dash.stats.appHealth, sub: `${dash.stats.databaseTableCount} Velora SQL tables` },
            ].map((s) => (
              <div key={s.label} className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
                <div className="text-[11px] font-semibold uppercase text-[#6E5F73]">{s.label}</div>
                <div className="mt-1.5 text-2xl font-bold font-mono text-[#1F1926] dark:text-white">{s.val}</div>
                <div className="mt-1 text-xs text-[#6E5F73]">{s.sub}</div>
              </div>
            ))}
          </div>

          {/* Protected Single-Mill Application Configuration (Replaces Company & Mill Masters) */}
          {appConfig && (
            <form
              onSubmit={saveAppConfig}
              className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EBDCE2] dark:border-[#2D293E]">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-[#189AB4]" />
                  <div>
                    <h2 className="text-sm font-bold text-[#1F1926] dark:text-white">
                      Protected Application Configuration — Bally Jute Company Limited
                    </h2>
                    <p className="text-[11px] text-[#6E5F73] dark:text-[#8E7E94]">
                      Single-mill statutory profile &amp; invoice branding record (Company Master and Mill Master are permanently disabled)
                    </p>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={configSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{configSaving ? 'Saving...' : 'Save Configuration'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">Company &amp; Mill Name (Locked)</label>
                  <input
                    type="text"
                    disabled
                    value={appConfig.company_name}
                    className="w-full px-3 py-2 rounded-lg border border-[#EBDCE2] dark:border-[#352F47] bg-[#FDF6F7] dark:bg-[#13111B] font-semibold opacity-80"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">GSTIN</label>
                  <input
                    type="text"
                    value={appConfig.gstin}
                    onChange={(e) => setAppConfig({ ...appConfig, gstin: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">PAN</label>
                  <input
                    type="text"
                    value={appConfig.pan}
                    onChange={(e) => setAppConfig({ ...appConfig, pan: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">CIN</label>
                  <input
                    type="text"
                    value={appConfig.cin}
                    onChange={(e) => setAppConfig({ ...appConfig, cin: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">IEC (Export Code)</label>
                  <input
                    type="text"
                    value={appConfig.iec}
                    onChange={(e) => setAppConfig({ ...appConfig, iec: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">Installed Spindles</label>
                  <input
                    type="number"
                    value={appConfig.installed_spindles}
                    onChange={(e) => setAppConfig({ ...appConfig, installed_spindles: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">Installed Looms</label>
                  <input
                    type="number"
                    value={appConfig.installed_looms}
                    onChange={(e) => setAppConfig({ ...appConfig, installed_looms: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">Daily Capacity (MT)</label>
                  <input
                    type="number"
                    value={appConfig.daily_capacity_mt}
                    onChange={(e) => setAppConfig({ ...appConfig, daily_capacity_mt: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">Registered Mill Address</label>
                  <input
                    type="text"
                    value={appConfig.address}
                    onChange={(e) => setAppConfig({ ...appConfig, address: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1 text-[#5A4C60] dark:text-[#C5B9CE]">Statutory Invoice Footer</label>
                  <input
                    type="text"
                    value={appConfig.invoice_footer_note}
                    onChange={(e) => setAppConfig({ ...appConfig, invoice_footer_note: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                  />
                </div>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
              <h2 className="text-sm font-bold mb-3">Recent Authentication Activity</h2>
              <div className="space-y-2 text-xs">
                {dash.recentLogins.map((l) => (
                  <div key={l.id} className="flex items-center justify-between py-1.5 border-b border-stone-100 dark:border-[#2D293E] last:border-0">
                    <div>
                      <span className="font-semibold">{l.username_or_email}</span>
                      <span className="ml-2 font-mono text-[11px] text-[#8E7E94]">{l.ip_address || 'local'}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`font-semibold ${l.success ? 'text-emerald-700 dark:text-[#38BDF8]' : 'text-red-600 dark:text-red-400'}`}>
                        {l.success ? 'Success' : l.failure_reason || 'Failed'}
                      </span>
                      <span className="font-mono text-[11px] text-[#8E7E94]">{formatDateIN(l.created_at, true)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
              <h2 className="text-sm font-bold mb-3">Recent Audit &amp; Permission Events</h2>
              <div className="space-y-2 text-xs">
                {dash.recentAudits.slice(0, 10).map((a) => (
                  <div key={a.id} className="flex items-center justify-between py-1.5 border-b border-stone-100 dark:border-[#2D293E] last:border-0">
                    <div className="truncate pr-2">
                      <span className="font-mono font-semibold text-[#E6324B] dark:text-[#38BDF8]">{a.action}</span>
                      <span className="mx-1.5 text-[#8E7E94]">·</span>
                      <span>{a.username}</span>
                      {a.document_number && <span className="ml-1.5 font-mono text-[#6E5F73]">({a.document_number})</span>}
                    </div>
                    <span className="font-mono text-[11px] text-[#8E7E94] shrink-0">{formatDateIN(a.created_at, true)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USER MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#8E7E94] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search users by name, username, role..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#1A1824] text-xs"
              />
            </div>
            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>Create User</span>
            </button>
          </div>

          <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#FDF6F7] dark:bg-[#131715] border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                    <th className="px-3.5 py-2.5 text-left">User / Emp Code</th>
                    <th className="px-3.5 py-2.5 text-left">Role</th>
                    <th className="px-3.5 py-2.5 text-left">Department</th>
                    <th className="px-3.5 py-2.5 text-center">Sessions</th>
                    <th className="px-3.5 py-2.5 text-left">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-[#1F1926] dark:text-white">{u.full_name}</div>
                        <div className="text-[11px] text-[#6E5F73] font-mono">
                          {u.username} · {u.employee_code} · {u.email}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 font-medium">{u.role_name}</td>
                      <td className="px-3.5 py-3 text-[#5A4C60] dark:text-[#C5B9CE]">
                        <div>{u.department_name || 'Mill Commercial'}</div>
                        <div className="text-[11px] text-[#8E7E94]">Bally Jute Company Limited</div>
                      </td>
                      <td className="px-3.5 py-3 text-center font-mono">{u.active_sessions}</td>
                      <td className={`px-3.5 py-3 font-semibold ${u.status === 'Active' ? 'text-emerald-700 dark:text-[#38BDF8]' : 'text-red-600 dark:text-red-400'}`}>
                        {u.status}
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="px-2 py-1 rounded border border-[#E5D5DC] dark:border-stone-700 hover:bg-[#FDF6F7] dark:hover:bg-[#252134] font-medium"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMatrixTargetType('user');
                            setMatrixTargetId(u.id);
                            switchTab('permissions');
                          }}
                          className="px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-[#E6324B] dark:text-[#38BDF8] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-medium"
                        >
                          Perms
                        </button>
                        <button
                          type="button"
                          onClick={() => setResetTarget(u)}
                          className="px-2 py-1 rounded border border-[#E5D5DC] dark:border-stone-700 hover:bg-[#FDF6F7] dark:hover:bg-[#252134]"
                          title="Reset Password"
                        >
                          <KeyRound className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCopyTarget(u)}
                          className="px-2 py-1 rounded border border-[#E5D5DC] dark:border-stone-700 hover:bg-[#FDF6F7] dark:hover:bg-[#252134]"
                          title="Copy Permissions From Another User"
                        >
                          <Copy className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleUserStatus(u)}
                          className="px-2 py-1 rounded border border-[#E5D5DC] dark:border-stone-700 hover:bg-[#FDF6F7] dark:hover:bg-[#252134]"
                          title={u.status === 'Active' ? 'Lock Account' : 'Unlock Account'}
                        >
                          {u.status === 'Active' ? <Lock className="w-3.5 h-3.5 inline text-amber-600" /> : <Unlock className="w-3.5 h-3.5 inline text-emerald-600" />}
                        </button>
                        {u.active_sessions > 0 && (
                          <button
                            type="button"
                            onClick={() => void revokeSessions(u)}
                            className="px-2 py-1 rounded border border-red-300 dark:border-red-800 text-red-600 text-[11px] font-semibold"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ROLES & 22-ACTION HIERARCHICAL PERMISSION MATRIX */}
      {activeTab === 'permissions' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] flex flex-wrap items-end justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block font-semibold mb-1">Configure For</label>
                <div className="flex rounded-lg border border-[#E5D5DC] dark:border-stone-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setMatrixTargetType('role');
                      const first = roles.find((r) => r.code !== 'SUPER_ADMIN') || roles[0];
                      if (first) setMatrixTargetId(first.id);
                    }}
                    className={`px-3 py-1.5 font-semibold ${matrixTargetType === 'role' ? 'bg-[#E6324B] text-white' : 'bg-white dark:bg-[#13111B]'}`}
                  >
                    Role Template
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMatrixTargetType('user');
                      if (users[0]) setMatrixTargetId(users[0].id);
                    }}
                    className={`px-3 py-1.5 font-semibold ${matrixTargetType === 'user' ? 'bg-[#E6324B] text-white' : 'bg-white dark:bg-[#13111B]'}`}
                  >
                    User Override
                  </button>
                </div>
              </div>

              <div className="min-w-[230px]">
                <label className="block font-semibold mb-1">
                  {matrixTargetType === 'role' ? 'Select Role' : 'Select User (Explicit Allow/Deny)'}
                </label>
                <select
                  value={matrixTargetId}
                  onChange={(e) => setMatrixTargetId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                >
                  {matrixTargetType === 'role'
                    ? roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.code})
                        </option>
                      ))
                    : users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.full_name} ({u.username} · {u.role_name})
                        </option>
                      ))}
                </select>
              </div>

              <div className="relative min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#8E7E94] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter module or submodule..."
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setNewRoleModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 font-medium hover:bg-[#FDF6F7] dark:hover:bg-[#252134] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Role</span>
              </button>
              <button
                type="button"
                disabled={isSuperRoleLocked}
                onClick={() => setAllGlobal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 font-medium disabled:opacity-40 whitespace-nowrap"
              >
                <CheckSquare className="w-3.5 h-3.5 text-[#E6324B] dark:text-[#38BDF8]" />
                <span>Select All</span>
              </button>
              <button
                type="button"
                disabled={isSuperRoleLocked}
                onClick={() => setAllGlobal(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 font-medium disabled:opacity-40 whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5 text-[#8E7E94]" />
                <span>Clear All</span>
              </button>
              <button
                type="button"
                disabled={isSuperRoleLocked || matrixSaving}
                onClick={() => void saveMatrix()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{matrixSaving ? 'Saving...' : 'Save Permissions'}</span>
              </button>
            </div>
          </div>

          {isSuperRoleLocked && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-950 dark:text-amber-200">
              Super Administrator retains unrestricted system access and cannot be locked out. Select any operational role or specific user to configure granular permissions.
            </div>
          )}

          {/* Scrollable 22-Action Matrix Table */}
          <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[580px]">
              <table className="w-full text-[11px] border-collapse">
                <thead className="sticky top-0 z-20 bg-[#FDF6F7] dark:bg-[#131715] border-b border-[#EBDCE2] dark:border-[#2D293E]">
                  <tr>
                    <th className="sticky left-0 z-30 bg-[#FDF6F7] dark:bg-[#131715] px-3 py-2.5 text-left min-w-[240px] font-bold text-[#1F1926] dark:text-white border-r border-[#EBDCE2] dark:border-[#2D293E]">
                      Module / Submodule Hierarchy
                    </th>
                    <th className="px-2 py-2.5 text-center font-semibold text-[#6E5F73]">All</th>
                    {PERMISSION_ACTIONS.map((a) => (
                      <th key={a.key} className="px-1.5 py-2.5 text-center font-semibold text-[#5A4C60] dark:text-[#C5B9CE] whitespace-nowrap" title={a.label}>
                        {a.short}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#232825]">
                  {MODULE_TREE.map((group) => {
                    const q = matrixSearch.trim().toLowerCase();
                    const subs = group.submodules.filter(
                      (s) => !q || s.name.toLowerCase().includes(q) || group.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
                    );
                    if (subs.length === 0) return null;
                    const open = Boolean(expandedMod[group.code]);

                    return (
                      <React.Fragment key={group.code}>
                        <tr className="bg-[#FDF6F7] dark:bg-[#1A1F1C] font-bold">
                          <td className="sticky left-0 z-10 bg-[#FDF6F7] dark:bg-[#1A1F1C] px-3 py-2 border-r border-[#EBDCE2] dark:border-[#2D293E]">
                            <button
                              type="button"
                              onClick={() => setExpandedMod((prev) => ({ ...prev, [group.code]: !prev[group.code] }))}
                              className="flex items-center gap-1.5 text-left text-[#1F1926] dark:text-white"
                            >
                              {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              <span>{group.name}</span>
                              <span className="font-mono text-[10px] text-[#8E7E94]">({subs.length})</span>
                            </button>
                          </td>
                          <td className="px-2 py-2 text-center" colSpan={PERMISSION_ACTIONS.length + 1}>
                            <div className="flex items-center gap-2 justify-start">
                              <button
                                type="button"
                                disabled={isSuperRoleLocked}
                                onClick={() => setAllForGroup(group.code, true)}
                                className="text-[10px] text-[#E6324B] dark:text-[#38BDF8] hover:underline disabled:opacity-40"
                              >
                                Grant Group
                              </button>
                              <span className="text-stone-300">·</span>
                              <button
                                type="button"
                                disabled={isSuperRoleLocked}
                                onClick={() => setAllForGroup(group.code, false)}
                                className="text-[10px] text-red-700 dark:text-red-400 hover:underline disabled:opacity-40"
                              >
                                Revoke Group
                              </button>
                            </div>
                          </td>
                        </tr>
                        {open &&
                          subs.map((sub) => {
                            const rowMap = matrix[sub.code] || {};
                            const allChecked = PERMISSION_ACTIONS.every((a) => Boolean(rowMap[a.key]));
                            return (
                              <tr key={sub.code} className="hover:bg-[#FDF6F7]/70 dark:hover:bg-[#1D221F]/60">
                                <td className="sticky left-0 z-10 bg-white dark:bg-[#1A1824] px-3 py-2 pl-7 border-r border-[#EBDCE2] dark:border-[#2D293E]">
                                  <div className="font-medium text-[#1F1926] dark:text-[#E7D7DF]">{sub.name}</div>
                                  <div className="font-mono text-[9px] text-[#8E7E94]">{sub.code.replace(/^MAVERIC_/, 'VELORA_')}</div>
                                </td>
                                <td className="px-2 py-2 text-center">
                                  <input
                                    type="checkbox"
                                    disabled={isSuperRoleLocked}
                                    checked={allChecked}
                                    onChange={(e) => setAllForSubmodule(sub.code, e.target.checked)}
                                    className="rounded border-[#E5D5DC] accent-[#189AB4]"
                                    title="Toggle all 22 actions for this submodule"
                                  />
                                </td>
                                {PERMISSION_ACTIONS.map((a) => (
                                  <td key={a.key} className="px-1.5 py-2 text-center">
                                    <input
                                      type="checkbox"
                                      disabled={isSuperRoleLocked}
                                      checked={Boolean(rowMap[a.key])}
                                      onChange={() => toggleCell(sub.code, a.key)}
                                      className="rounded border-[#E5D5DC] accent-[#E6324B]"
                                      title={`${sub.name} — ${a.label}`}
                                    />
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {permHistory.length > 0 && (
            <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
              <h3 className="text-xs font-bold uppercase text-[#6E5F73] mb-2">Permission Change History</h3>
              <div className="space-y-1.5 text-xs">
                {permHistory.slice(0, 8).map((h, i) => (
                  <div key={String(h.id || i)} className="flex flex-wrap items-center justify-between gap-2 text-[#5A4C60] dark:text-[#C5B9CE]">
                    <span>
                      <strong className="text-[#1F1926] dark:text-white">{String(h.target_name)}</strong> ({String(h.target_type)}) — {String(h.summary)}
                    </span>
                    <span className="font-mono text-[11px] text-[#8E7E94]">
                      {String(h.changed_by)} · {formatDateIN(String(h.created_at), true)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SAFE READ-ONLY DATABASE TABLE VIEWER */}
      {activeTab === 'database' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl p-3.5 flex flex-col max-h-[680px]">
            <div className="pb-3 border-b border-[#EBDCE2] dark:border-[#2D293E] space-y-2">
              <div className="text-xs font-bold text-[#1F1926] dark:text-white">
                {dbName} ({dbTables.length} Tables)
              </div>
              <p className="text-[11px] text-[#6E5F73]">Read-only schema inspector. Sensitive columns are masked; arbitrary SQL is disabled.</p>
              <input
                type="text"
                placeholder="Filter Velora tables..."
                value={dbSearch}
                onChange={(e) => setDbSearch(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs"
              />
            </div>
            <div className="flex-1 overflow-y-auto mt-2 space-y-1">
              {filteredTables.map((t) => (
                <button
                  key={t.tableName}
                  type="button"
                  onClick={() => {
                    setSelectedTable(t);
                    void loadTablePreview(t.tableName, 1);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between ${
                    selectedTable?.tableName === t.tableName
                      ? 'bg-[#E6324B] text-white'
                      : 'hover:bg-[#FAF0F3] dark:hover:bg-[#252134]'
                  }`}
                >
                  <span className="font-mono font-medium truncate">{t.tableName}</span>
                  <span className={`font-mono text-[10px] ${selectedTable?.tableName === t.tableName ? 'text-emerald-100' : 'text-[#8E7E94]'}`}>
                    {t.recordCount} rows
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {selectedTable && (
              <>
                <div className="p-4 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold font-mono text-[#1F1926] dark:text-white">
                        {selectedTable.schemaName}.{selectedTable.tableName}
                      </h2>
                      <p className="text-xs text-[#6E5F73]">
                        {selectedTable.recordCount} records · {selectedTable.columnCount} columns · PK: {selectedTable.primaryKeys.join(', ') || '—'} · {selectedTable.foreignKeyCount} FK · {selectedTable.indexCount} Indexes
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-[#5A4C60] dark:text-[#C5B9CE]">
                    {selectedTable.columns.map((c) => (
                      <span key={c.name}>
                        {c.name} <span className="text-[#8E7E94]">({c.type || 'TEXT'})</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#EBDCE2] dark:border-[#2D293E] text-xs font-semibold flex items-center justify-between">
                    <span>Redacted Record Preview (Page {tablePreview?.page || 1})</span>
                    <span className="font-mono text-[#8E7E94]">{tablePreview?.total || 0} total</span>
                  </div>
                  <div className="overflow-x-auto max-h-[420px]">
                    {tablePreview && tablePreview.rows.length > 0 ? (
                      <table className="w-full text-[11px]">
                        <thead>
                          <tr className="bg-[#FDF6F7] dark:bg-[#131715] border-b border-[#EBDCE2] dark:border-[#2D293E]">
                            {Object.keys(tablePreview.rows[0]).map((col) => (
                              <th key={col} className="px-3 py-2 text-left font-mono font-semibold text-[#6E5F73] whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#232825]">
                          {tablePreview.rows.map((r, idx) => (
                            <tr key={idx}>
                              {Object.values(r).map((val, cIdx) => (
                                <td key={cIdx} className="px-3 py-2 font-mono whitespace-nowrap max-w-[200px] truncate" title={String(val ?? '')}>
                                  {val === null || val === undefined ? 'NULL' : String(val)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="p-8 text-center text-xs text-[#6E5F73]">Table is currently empty.</div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: AUDIT TRAIL, SETTINGS, BACKUPS & 250-REQUIREMENT TRACEABILITY */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[
                { key: 'logs' as const, label: 'Immutable Audit Logs' },
                { key: 'settings' as const, label: 'Settings & Backups' },
                { key: 'traceability' as const, label: 'Enterprise Traceability Matrix' },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setAuditSubTab(st.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    auditSubTab === st.key
                      ? 'bg-[#1F1926] dark:bg-stone-700 text-white'
                      : 'bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-[#5A4C60] dark:text-[#C5B9CE]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void triggerManualBackup()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#189AB4] hover:bg-[#92400E] text-white text-xs font-semibold disabled:opacity-50"
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>{backupBusy ? 'Creating Snapshot...' : 'Run "sale" DB Backup'}</span>
            </button>
          </div>

          {auditSubTab === 'logs' && (
            <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
              <div className="p-3.5 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Search audit by username, action, module or document..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="flex-1 max-w-md px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs"
                />
                <button
                  type="button"
                  onClick={() => void loadAudit(auditSearch)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E6324B] text-white text-xs font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Filter</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#FDF6F7] dark:bg-[#131715] border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                      <th className="px-3.5 py-2.5 text-left">Timestamp</th>
                      <th className="px-3.5 py-2.5 text-left">User</th>
                      <th className="px-3.5 py-2.5 text-left">Action</th>
                      <th className="px-3.5 py-2.5 text-left">Module / Doc</th>
                      <th className="px-3.5 py-2.5 text-left">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#232825]">
                    {auditLogs.map((log, i) => (
                      <tr key={String(log.id || i)}>
                        <td className="px-3.5 py-2 font-mono text-[11px]">{formatDateIN(String(log.created_at), true)}</td>
                        <td className="px-3.5 py-2 font-medium">{String(log.username || 'system')}</td>
                        <td className="px-3.5 py-2 font-mono font-semibold text-[#E6324B] dark:text-[#38BDF8]">{String(log.action)}</td>
                        <td className="px-3.5 py-2 font-mono text-[11px]">
                          {String(log.module_code || '—').replace(/^MAVERIC_/, 'VELORA_')} {log.document_number ? `· ${String(log.document_number)}` : ''}
                        </td>
                        <td className={`px-3.5 py-2 font-semibold ${log.result === 'SUCCESS' ? 'text-emerald-700 dark:text-[#38BDF8]' : 'text-red-600'}`}>
                          {String(log.result)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {auditSubTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-3">
                <h3 className="text-sm font-bold">Application &amp; Integration Settings</h3>
                {settings.map((s) => (
                  <div key={s.key} className="p-3 rounded-lg bg-[#FDF6F7] dark:bg-[#131715] border border-[#EBDCE2] dark:border-[#2D293E] text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold">{s.key}</span>
                      <span className="text-[10px] text-[#8E7E94] uppercase">{s.category}</span>
                    </div>
                    <p className="text-[11px] text-[#6E5F73] mt-0.5">{s.description}</p>
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        defaultValue={s.value}
                        onBlur={(e) => {
                          if (e.target.value !== s.value) void updateSetting(s.key, e.target.value);
                        }}
                        className="flex-1 px-2.5 py-1 rounded border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-3">
                <h3 className="text-sm font-bold">Database Snapshot Backup History (Target: sale)</h3>
                {backups.length === 0 ? (
                  <p className="text-xs text-[#6E5F73]">No backups triggered yet. Click &quot;Run &apos;sale&apos; DB Backup&quot; to create a verified snapshot.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {backups.map((b, i) => (
                      <div key={String(b.id || i)} className="p-3 rounded-lg bg-[#FDF6F7] dark:bg-[#131715] border border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-semibold truncate">{String(b.file_name)}</div>
                          <div className="text-[11px] text-[#6E5F73]">
                            Target: {String(b.target_database)} · By {String(b.triggered_by)} · {Math.round(Number(b.size_bytes || 0) / 1024)} KB
                          </div>
                        </div>
                        <span className="font-semibold text-emerald-700 dark:text-[#38BDF8] shrink-0">{String(b.integrity_status)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {auditSubTab === 'traceability' && (
            <div className="bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
              <div className="p-4 border-b border-[#EBDCE2] dark:border-[#2D293E] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold">Enterprise Capability Traceability Matrix</h3>
                  <p className="text-xs text-[#6E5F73]">
                    {REQUIREMENTS_250.filter((r) => r.status === 'Implemented').length} Implemented ·{' '}
                    {REQUIREMENTS_250.filter((r) => r.status === 'Configuration Required').length} External Hardware/GSP/SMTP Configuration Required
                  </p>
                </div>
                <input
                  type="text"
                  placeholder="Filter capabilities..."
                  value={traceSearch}
                  onChange={(e) => setTraceSearch(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] text-xs w-64"
                />
              </div>
              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[#FDF6F7] dark:bg-[#131715] border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                    <tr>
                      <th className="px-3 py-2 text-left">Req #</th>
                      <th className="px-3 py-2 text-left">Section</th>
                      <th className="px-3 py-2 text-left">Capability</th>
                      <th className="px-3 py-2 text-left">Route / API</th>
                      <th className="px-3 py-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#232825]">
                    {filteredTrace.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-mono font-bold">#{r.id}</td>
                        <td className="px-3 py-2 text-[#6E5F73] whitespace-nowrap">{r.section}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-[#1F1926] dark:text-white">{r.name}</div>
                          {r.note && <div className="text-[11px] text-amber-700 dark:text-amber-400">{r.note}</div>}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-[#6E5F73]">
                          <button type="button" onClick={() => onNavigate(r.route)} className="text-[#E6324B] dark:text-[#38BDF8] hover:underline">
                            {r.route}
                          </button>
                          <div className="text-[10px]">{r.api}</div>
                        </td>
                        <td className={`px-3 py-2 font-semibold whitespace-nowrap ${r.status === 'Implemented' ? 'text-emerald-700 dark:text-[#38BDF8]' : 'text-amber-700 dark:text-amber-400'}`}>
                          {r.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit User Modal — Single-Mill Bally Jute Company Limited */}
      {userModal.open && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#352F47] rounded-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#EBDCE2] dark:border-[#2D293E] flex items-center justify-between">
              <h3 className="text-sm font-bold">{userModal.editing ? `Edit User: ${userModal.editing.username}` : 'Create Mill User — Bally Jute Co. Ltd.'}</h3>
              <button type="button" onClick={() => setUserModal({ open: false, editing: null })}>
                <X className="w-4 h-4 text-[#8E7E94]" />
              </button>
            </div>
            <form onSubmit={saveUser} className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Employee Code *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(userModal.editing)}
                    value={uForm.employee_code}
                    onChange={(e) => setUForm({ ...uForm, employee_code: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={uForm.full_name}
                    onChange={(e) => setUForm({ ...uForm, full_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(userModal.editing)}
                    value={uForm.username}
                    onChange={(e) => setUForm({ ...uForm, username: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(userModal.editing)}
                    value={uForm.email}
                    onChange={(e) => setUForm({ ...uForm, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Role *</label>
                  <select
                    value={uForm.role_id}
                    onChange={(e) => setUForm({ ...uForm, role_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Department</label>
                  <select
                    value={uForm.department_id}
                    onChange={(e) => setUForm({ ...uForm, department_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                  >
                    <option value="">Select Department...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                {!userModal.editing && (
                  <div className="col-span-2">
                    <label className="block font-semibold mb-1">Initial Strong Password *</label>
                    <input
                      type="password"
                      required
                      placeholder="Min 8 chars, upper, lower, number, symbol"
                      value={uForm.password}
                      onChange={(e) => setUForm({ ...uForm, password: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#EBDCE2] dark:border-[#2D293E]">
                <button
                  type="button"
                  onClick={() => setUserModal({ open: false, editing: null })}
                  className="px-3.5 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 font-medium"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white font-semibold">
                  {userModal.editing ? 'Update User' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#352F47] rounded-xl p-5 shadow-xl text-xs">
            <h3 className="text-sm font-bold">Reset Password: {resetTarget.username}</h3>
            <p className="mt-1 text-[#6E5F73]">All active sessions for this user will be immediately revoked.</p>
            <form onSubmit={submitResetPassword} className="mt-4 space-y-3">
              <input
                type="password"
                required
                placeholder="New strong password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResetTarget(null)} className="px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700">
                  Cancel
                </button>
                <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-[#E6324B] text-white font-semibold">
                  Reset &amp; Revoke
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Copy Permissions Modal */}
      {copyTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#352F47] rounded-xl p-5 shadow-xl text-xs">
            <h3 className="text-sm font-bold">Copy Permissions to {copyTarget.username}</h3>
            <form onSubmit={submitCopyPermissions} className="mt-4 space-y-3">
              <select
                required
                value={copySourceId}
                onChange={(e) => setCopySourceId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
              >
                <option value="">Select source user...</option>
                {users
                  .filter((u) => u.id !== copyTarget.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.role_name})
                    </option>
                  ))}
              </select>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCopyTarget(null)} className="px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700">
                  Cancel
                </button>
                <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-[#E6324B] text-white font-semibold">
                  Copy Access
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Role Modal */}
      {newRoleModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#352F47] rounded-xl p-5 shadow-xl text-xs">
            <h3 className="text-sm font-bold">Create Custom Enterprise Role</h3>
            <form onSubmit={createRole} className="mt-4 space-y-3">
              <div>
                <label className="block font-semibold mb-1">Role Code *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. REGIONAL_JUTE_HEAD"
                  value={newRoleForm.code}
                  onChange={(e) => setNewRoleForm({ ...newRoleForm, code: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Role Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Regional Jute Commercial Head"
                  value={newRoleForm.name}
                  onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <input
                  type="text"
                  value={newRoleForm.description}
                  onChange={(e) => setNewRoleForm({ ...newRoleForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-stone-700 bg-white dark:bg-[#13111B]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setNewRoleModal(false)} className="px-3 py-1.5 rounded-lg border border-[#E5D5DC] dark:border-stone-700">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#E6324B] text-white font-semibold">
                  Create Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
