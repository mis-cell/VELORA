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
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiDelete, apiGet, apiPost, apiPut } from '../lib/api';
import { formatDateIN } from '../shared/formatters';
import { ALL_SUBMODULES, MODULE_TREE, PERMISSION_ACTIONS } from '../shared/modules';
import { REQUIREMENTS_250 } from '../shared/traceability';
import { ERPFormSection, ErpBadge } from '../components/ErpFormPrimitives';
import { NumericInput } from '../components/NumericInput';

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
  columns: Array<{ name: string; type: string; notnull: number; dflt_value?: string | null; pk: number }>;
  foreignKeys: Array<{ table: string; from: string; to: string }>;
  indexes: Array<{ name: string; unique: number }>;
}

const SENSITIVE_DB_COLUMNS = new Set([
  'password_hash',
  'password_salt',
  'token_hash',
  'session_token_hash',
  'mfa_secret',
  'api_key',
  'secret_value',
  'reset_token_hash',
]);

function isNumericSqlColumn(typeStr: string): boolean {
  const u = (typeStr || '').toUpperCase();
  return u.includes('INT') || u.includes('REAL') || u.includes('NUM') || u.includes('DEC') || u.includes('FLOAT') || u.includes('DOUBLE');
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
  const { notify, refreshProfile, can } = useAuth();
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

  // Tab 4: Safe Database Table Viewer & Row Manager
  const [dbName, setDbName] = useState('');
  const [dbTables, setDbTables] = useState<DbTableMeta[]>([]);
  const [dbSearch, setDbSearch] = useState('');
  const [selectedTable, setSelectedTable] = useState<DbTableMeta | null>(null);
  const [tablePreview, setTablePreview] = useState<{
    total: number;
    page: number;
    limit?: number;
    primaryKeys?: string[];
    rows: Array<Record<string, unknown>>;
    rowKeys?: Array<Record<string, unknown>>;
  } | null>(null);
  const [insertRowOpen, setInsertRowOpen] = useState(false);
  const [insertRowValues, setInsertRowValues] = useState<Record<string, string>>({});
  const [insertRowBusy, setInsertRowBusy] = useState(false);
  const [deleteRowTarget, setDeleteRowTarget] = useState<{
    key: Record<string, unknown>;
    row: Record<string, unknown>;
  } | null>(null);
  const [deleteRowBusy, setDeleteRowBusy] = useState(false);
  const [purgeDummyOpen, setPurgeDummyOpen] = useState(false);
  const [purgeDummyBusy, setPurgeDummyBusy] = useState(false);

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

  const loadDatabaseTables = async (preferredTableName?: string) => {
    const res = await apiGet<{ databaseName: string; tables: DbTableMeta[] }>('/admin/database/tables');
    setDbName(res.databaseName);
    const tables = res.tables || [];
    setDbTables(tables);
    const targetName = preferredTableName || selectedTable?.tableName;
    if (tables.length) {
      const matched = targetName ? tables.find((t) => t.tableName === targetName) : undefined;
      const active = matched || tables[0];
      setSelectedTable(active);
      if (!preferredTableName && !selectedTable) {
        void loadTablePreview(active.tableName, 1);
      }
    }
  };

  const loadTablePreview = async (tableName: string, page = 1) => {
    const res = await apiGet<{
      total: number;
      page: number;
      limit?: number;
      primaryKeys?: string[];
      rows: Array<Record<string, unknown>>;
      rowKeys?: Array<Record<string, unknown>>;
    }>(`/admin/database/tables/${tableName}/preview`, { page, limit: 20 });
    setTablePreview(res);
  };

  const openInsertRowModal = () => {
    if (!selectedTable) return;
    const init: Record<string, string> = {};
    for (const col of selectedTable.columns) {
      init[col.name] = '';
    }
    setInsertRowValues(init);
    setInsertRowOpen(true);
  };

  const submitInsertRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTable) return;
    setInsertRowBusy(true);
    try {
      const valuesToSend: Record<string, string | number> = {};
      for (const col of selectedTable.columns) {
        if (SENSITIVE_DB_COLUMNS.has(col.name.toLowerCase())) continue;
        const raw = insertRowValues[col.name] ?? '';
        if (raw === '') continue;
        if (isNumericSqlColumn(col.type)) {
          const parsed = Number(raw);
          if (!Number.isFinite(parsed)) {
            notify('error', `Column "${col.name}" requires a valid numeric value.`);
            setInsertRowBusy(false);
            return;
          }
          valuesToSend[col.name] = parsed;
        } else {
          valuesToSend[col.name] = raw;
        }
      }
      await apiPost(`/admin/database/tables/${selectedTable.tableName}/rows`, { values: valuesToSend });
      notify('success', `New row inserted into ${selectedTable.tableName}.`);
      setInsertRowOpen(false);
      await Promise.all([
        loadTablePreview(selectedTable.tableName, tablePreview?.page || 1),
        loadDatabaseTables(selectedTable.tableName),
      ]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to insert row.');
    } finally {
      setInsertRowBusy(false);
    }
  };

  const confirmDeleteDbRow = async () => {
    if (!selectedTable || !deleteRowTarget) return;
    setDeleteRowBusy(true);
    try {
      const encodedKey = encodeURIComponent(JSON.stringify(deleteRowTarget.key));
      await apiDelete(`/admin/database/tables/${selectedTable.tableName}/rows?key=${encodedKey}`);
      notify('success', `Row deleted from ${selectedTable.tableName}.`);
      setDeleteRowTarget(null);
      const currentPage = tablePreview?.page || 1;
      const nextPage = (tablePreview?.rows.length || 0) <= 1 && currentPage > 1 ? currentPage - 1 : currentPage;
      await Promise.all([
        loadTablePreview(selectedTable.tableName, nextPage),
        loadDatabaseTables(selectedTable.tableName),
      ]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete row.');
    } finally {
      setDeleteRowBusy(false);
    }
  };

  const confirmPurgeDummyData = async () => {
    setPurgeDummyBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; totalDeleted: number }>('/admin/database/purge-dummy-data', {});
      notify('success', `Clean-slate complete: removed ${res.totalDeleted} dummy row(s) and synced PostgreSQL.`);
      setPurgeDummyOpen(false);
      await loadDatabaseTables(selectedTable?.tableName);
      if (selectedTable) {
        await loadTablePreview(selectedTable.tableName, 1);
      }
      await loadDashboard();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to purge dummy data.');
    } finally {
      setPurgeDummyBusy(false);
    }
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
          <h1 className="text-xl font-bold text-[var(--velora-ink-strong)] tracking-tight">
            Velora Administration &amp; Security Control Centre
          </h1>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            Bally Jute Company Limited · Single-mill Application Configuration, strict deny-by-default RBAC, 22-action matrix, redacted DB inspector &amp; PostgreSQL &quot;sale&quot; backups
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--velora-border)] pb-3">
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
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === t.key
                  ? 'velora-btn-primary'
                  : 'velora-btn-outline'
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
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {[
              { label: 'Total / Active Users', val: `${dash.stats.totalUsers} / ${dash.stats.activeUsers}`, sub: `Locked: ${dash.stats.lockedUsers}` },
              { label: 'Active Sessions', val: String(dash.stats.activeSessions), sub: `Failed logins (24h): ${dash.stats.failedLogins24h}` },
              { label: 'RBAC Roles & Modules', val: `${dash.stats.totalRoles} Roles`, sub: `${dash.stats.totalModules} groups · ${dash.stats.totalSubmodules} submodules` },
              { label: 'Database & Health', val: dash.stats.appHealth, sub: `${dash.stats.databaseTableCount} Velora SQL tables` },
            ].map((s) => (
              <div key={s.label} className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)] shadow-2xs">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--velora-ink-muted)]">{s.label}</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[var(--velora-ink-strong)]">{s.val}</div>
                <div className="mt-0.5 text-[11px] text-[var(--velora-ink-muted)]">{s.sub}</div>
              </div>
            ))}
          </div>

          {/* Protected Single-Mill Application Configuration (Replaces Company & Mill Masters) */}
          {appConfig && (
            <form onSubmit={saveAppConfig}>
              <ERPFormSection
                stepNumber="01"
                tone="ocean"
                icon={<Building2 className="w-4 h-4" />}
                title="Protected Application Configuration — Bally Jute Company Limited"
                subtitle="Single-mill statutory profile & invoice branding record (Company/Mill Masters locked)"
                badge={<ErpBadge tone="ocean">Protected Config</ErpBadge>}
                rightSlot={
                  <button
                    type="submit"
                    disabled={configSaving}
                    className="velora-btn-primary"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{configSaving ? 'Saving...' : 'Save Configuration'}</span>
                  </button>
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  <div>
                    <label className="velora-label">Company &amp; Mill Name (Locked)</label>
                    <input
                      type="text"
                      disabled
                      value={appConfig.company_name}
                      className="velora-readonly-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">GSTIN</label>
                    <input
                      type="text"
                      value={appConfig.gstin}
                      onChange={(e) => setAppConfig({ ...appConfig, gstin: e.target.value })}
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">PAN</label>
                    <input
                      type="text"
                      value={appConfig.pan}
                      onChange={(e) => setAppConfig({ ...appConfig, pan: e.target.value })}
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">CIN</label>
                    <input
                      type="text"
                      value={appConfig.cin}
                      onChange={(e) => setAppConfig({ ...appConfig, cin: e.target.value })}
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">IEC (Export Code)</label>
                    <input
                      type="text"
                      value={appConfig.iec}
                      onChange={(e) => setAppConfig({ ...appConfig, iec: e.target.value })}
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Installed Spindles</label>
                    <NumericInput
                      value={appConfig.installed_spindles}
                      onChange={(e) => setAppConfig({ ...appConfig, installed_spindles: Number(e.target.value) || 0 })}
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Installed Looms</label>
                    <NumericInput
                      value={appConfig.installed_looms}
                      onChange={(e) => setAppConfig({ ...appConfig, installed_looms: Number(e.target.value) || 0 })}
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Daily Capacity (MT)</label>
                    <NumericInput
                      value={appConfig.daily_capacity_mt}
                      onChange={(e) => setAppConfig({ ...appConfig, daily_capacity_mt: Number(e.target.value) || 0 })}
                      className="velora-mono-input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="velora-label">Registered Mill Address</label>
                    <input
                      type="text"
                      value={appConfig.address}
                      onChange={(e) => setAppConfig({ ...appConfig, address: e.target.value })}
                      className="velora-input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="velora-label">Statutory Invoice Footer</label>
                    <input
                      type="text"
                      value={appConfig.invoice_footer_note}
                      onChange={(e) => setAppConfig({ ...appConfig, invoice_footer_note: e.target.value })}
                      className="velora-input"
                    />
                  </div>
                </div>
              </ERPFormSection>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
              <h2 className="text-sm font-bold text-[var(--velora-ink-strong)] mb-3">Recent Authentication Activity</h2>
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

            <div className="p-4 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
              <h2 className="text-sm font-bold text-[var(--velora-ink-strong)] mb-3">Recent Audit &amp; Permission Events</h2>
              <div className="space-y-2 text-xs">
                {dash.recentAudits.slice(0, 10).map((a) => (
                  <div key={a.id} className="flex items-center justify-between py-1.5 border-b border-[var(--velora-border)] last:border-0">
                    <div className="truncate pr-2">
                      <span className="font-mono font-semibold text-[var(--velora-coral)]">{a.action}</span>
                      <span className="mx-1.5 text-[var(--velora-ink-muted)]">·</span>
                      <span>{a.username}</span>
                      {a.document_number && <span className="ml-1.5 font-mono text-[var(--velora-ink-muted)]">({a.document_number})</span>}
                    </div>
                    <span className="font-mono text-[11px] text-[var(--velora-ink-muted)] shrink-0">{formatDateIN(a.created_at, true)}</span>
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
              <Search className="w-3.5 h-3.5 text-[var(--velora-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search users by name, username, role..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="velora-input pl-8"
              />
            </div>
            <button
              type="button"
              onClick={openCreateUser}
              className="velora-btn-primary"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Create User</span>
            </button>
          </div>

          <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                    <th className="px-3.5 py-2.5 text-left">User / Emp Code</th>
                    <th className="px-3.5 py-2.5 text-left">Role</th>
                    <th className="px-3.5 py-2.5 text-left">Department</th>
                    <th className="px-3.5 py-2.5 text-center">Sessions</th>
                    <th className="px-3.5 py-2.5 text-left">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]">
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
          <ERPFormSection
            stepNumber="01"
            tone="coral"
            icon={<KeyRound className="w-4 h-4" />}
            title="Role & User Override Permission Controls"
            subtitle="Configure granular 22-action access across all VELORA modules"
            rightSlot={
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setNewRoleModal(true)}
                  className="velora-btn-outline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Role</span>
                </button>
                <button
                  type="button"
                  disabled={isSuperRoleLocked}
                  onClick={() => setAllGlobal(true)}
                  className="velora-btn-outline"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-[var(--velora-coral)]" />
                  <span>Select All</span>
                </button>
                <button
                  type="button"
                  disabled={isSuperRoleLocked}
                  onClick={() => setAllGlobal(false)}
                  className="velora-btn-outline"
                >
                  <Square className="w-3.5 h-3.5 text-[var(--velora-ink-muted)]" />
                  <span>Clear All</span>
                </button>
                <button
                  type="button"
                  disabled={isSuperRoleLocked || matrixSaving}
                  onClick={() => void saveMatrix()}
                  className="velora-btn-primary"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{matrixSaving ? 'Saving...' : 'Save Permissions'}</span>
                </button>
              </div>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end text-xs">
              <div className="md:col-span-3">
                <label className="velora-label">Configure For</label>
                <div className="flex rounded-md border border-[var(--velora-border-strong)] overflow-hidden h-[32px]">
                  <button
                    type="button"
                    onClick={() => {
                      setMatrixTargetType('role');
                      const first = roles.find((r) => r.code !== 'SUPER_ADMIN') || roles[0];
                      if (first) setMatrixTargetId(first.id);
                    }}
                    className={`flex-1 px-2.5 text-xs font-semibold transition-colors ${matrixTargetType === 'role' ? 'bg-[#E6324B] text-white' : 'bg-[var(--velora-input-bg)] text-[var(--velora-ink-secondary)]'}`}
                  >
                    Role Template
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMatrixTargetType('user');
                      if (users[0]) setMatrixTargetId(users[0].id);
                    }}
                    className={`flex-1 px-2.5 text-xs font-semibold transition-colors ${matrixTargetType === 'user' ? 'bg-[#E6324B] text-white' : 'bg-[var(--velora-input-bg)] text-[var(--velora-ink-secondary)]'}`}
                  >
                    User Override
                  </button>
                </div>
              </div>

              <div className="md:col-span-5">
                <label className="velora-label">
                  {matrixTargetType === 'role' ? 'Select Role' : 'Select User (Explicit Allow/Deny)'}
                </label>
                <select
                  value={matrixTargetId}
                  onChange={(e) => setMatrixTargetId(e.target.value)}
                  className="velora-input"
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

              <div className="md:col-span-4 relative">
                <label className="velora-label">Filter Hierarchy</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--velora-ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filter module or submodule..."
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                    className="velora-input pl-8"
                  />
                </div>
              </div>
            </div>
          </ERPFormSection>

          {isSuperRoleLocked && (
            <div className="p-3 rounded-lg bg-[var(--velora-cyan-tint)] border border-[#167FA8]/30 text-xs text-[var(--velora-ink)]">
              Super Administrator retains unrestricted system access and cannot be locked out. Select any operational role or specific user to configure granular permissions.
            </div>
          )}

          {/* Scrollable 22-Action Matrix Table */}
          <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-lg overflow-hidden">
            <div className="overflow-x-auto max-h-[580px]">
              <table className="w-full text-[11px] border-collapse">
                <thead className="sticky top-0 z-20 bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)]">
                  <tr>
                    <th className="sticky left-0 z-30 bg-[var(--velora-surface-tint)] px-3 py-2.5 text-left min-w-[240px] font-bold text-[var(--velora-ink-strong)] border-r border-[var(--velora-border)]">
                      Module / Submodule Hierarchy
                    </th>
                    <th className="px-2 py-2.5 text-center font-semibold text-[var(--velora-ink-muted)]">All</th>
                    {PERMISSION_ACTIONS.map((a) => (
                      <th key={a.key} className="px-1.5 py-2.5 text-center font-semibold text-[var(--velora-ink-secondary)] whitespace-nowrap" title={a.label}>
                        {a.short}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]">
                  {MODULE_TREE.map((group) => {
                    const q = matrixSearch.trim().toLowerCase();
                    const subs = group.submodules.filter(
                      (s) => !q || s.name.toLowerCase().includes(q) || group.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
                    );
                    if (subs.length === 0) return null;
                    const open = Boolean(expandedMod[group.code]);

                    return (
                      <React.Fragment key={group.code}>
                        <tr className="bg-[var(--velora-lavender-tint)] font-bold">
                          <td className="sticky left-0 z-10 bg-[var(--velora-lavender-tint)] px-3 py-2 border-r border-[var(--velora-border)]">
                            <button
                              type="button"
                              onClick={() => setExpandedMod((prev) => ({ ...prev, [group.code]: !prev[group.code] }))}
                              className="flex items-center gap-1.5 text-left text-[var(--velora-ink-strong)]"
                            >
                              {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              <span>{group.name}</span>
                              <span className="font-mono text-[10px] text-[var(--velora-ink-muted)]">({subs.length})</span>
                            </button>
                          </td>
                          <td className="px-2 py-2 text-center" colSpan={PERMISSION_ACTIONS.length + 1}>
                            <div className="flex items-center gap-2 justify-start">
                              <button
                                type="button"
                                disabled={isSuperRoleLocked}
                                onClick={() => setAllForGroup(group.code, true)}
                                className="text-[10px] text-[var(--velora-ocean)] hover:underline disabled:opacity-40"
                              >
                                Grant Group
                              </button>
                              <span className="text-[var(--velora-border-strong)]">·</span>
                              <button
                                type="button"
                                disabled={isSuperRoleLocked}
                                onClick={() => setAllForGroup(group.code, false)}
                                className="text-[10px] text-[var(--velora-coral)] hover:underline disabled:opacity-40"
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
                              <tr key={sub.code} className="hover:bg-[var(--velora-surface-tint)]/70">
                                <td className="sticky left-0 z-10 bg-[var(--velora-surface)] px-3 py-2 pl-7 border-r border-[var(--velora-border)]">
                                  <div className="font-medium text-[var(--velora-ink)]">{sub.name}</div>
                                  <div className="font-mono text-[9px] text-[var(--velora-ink-muted)]">{sub.code}</div>
                                </td>
                                <td className="px-2 py-2 text-center">
                                  <input
                                    type="checkbox"
                                    disabled={isSuperRoleLocked}
                                    checked={allChecked}
                                    onChange={(e) => setAllForSubmodule(sub.code, e.target.checked)}
                                    className="rounded border-[var(--velora-border-strong)] accent-[#167FA8]"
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
                                      className="rounded border-[var(--velora-border-strong)] accent-[#E6324B]"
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

      {/* TAB 4: SAFE DATABASE TABLE VIEWER & ROW MANAGER */}
      {activeTab === 'database' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-lg p-3.5 flex flex-col max-h-[680px]">
            <div className="pb-3 border-b border-[var(--velora-border)] space-y-2">
              <div className="text-xs font-bold text-[var(--velora-ink-strong)]">
                {dbName} ({dbTables.length} Tables)
              </div>
              <p className="text-[11px] text-[var(--velora-ink-muted)]">
                Protected schema manager. Sensitive columns are masked; Admins can insert or delete rows safely without arbitrary SQL.
              </p>
              <input
                type="text"
                placeholder="Filter Velora tables..."
                value={dbSearch}
                onChange={(e) => setDbSearch(e.target.value)}
                className="velora-input"
              />
              {can('ADMIN_DB_VIEWER', 'delete') && (
                <button
                  type="button"
                  onClick={() => setPurgeDummyOpen(true)}
                  className="w-full px-2.5 py-1.5 rounded-md text-[11px] font-semibold border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete All Dummy Data (Clean Slate)
                </button>
              )}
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
                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs flex items-center justify-between transition-colors ${
                    selectedTable?.tableName === t.tableName
                      ? 'bg-[#E6324B] text-white'
                      : 'hover:bg-[var(--velora-surface-tint)] text-[var(--velora-ink)]'
                  }`}
                >
                  <span className="font-mono font-medium truncate">{t.tableName}</span>
                  <span className={`font-mono text-[10px] ${selectedTable?.tableName === t.tableName ? 'text-white/90' : 'text-[var(--velora-ink-muted)]'}`}>
                    {t.recordCount} rows
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {selectedTable && (
              <>
                <div className="p-4 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold font-mono text-[var(--velora-ink-strong)]">
                        {selectedTable.schemaName}.{selectedTable.tableName}
                      </h2>
                      <p className="text-xs text-[var(--velora-ink-muted)]">
                        {selectedTable.recordCount} records · {selectedTable.columnCount} columns · PK: {selectedTable.primaryKeys.join(', ') || 'rowid'} · {selectedTable.foreignKeyCount} FK · {selectedTable.indexCount} Indexes
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void loadTablePreview(selectedTable.tableName, tablePreview?.page || 1);
                          void loadDatabaseTables(selectedTable.tableName);
                        }}
                        className="velora-btn-outline h-8 px-2.5 text-xs"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                      </button>
                      {can('ADMIN_DB_VIEWER', 'add') && (
                        <button
                          type="button"
                          onClick={openInsertRowModal}
                          className="velora-btn-primary h-8 px-3 text-xs"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add New Row
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--velora-ink-secondary)]">
                    {selectedTable.columns.map((c) => (
                      <span key={c.name}>
                        {c.name} <span className="text-[var(--velora-ink-muted)]">({c.type || 'TEXT'})</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[var(--velora-border)] text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
                    <span>Redacted Record Preview (Page {tablePreview?.page || 1})</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[var(--velora-ink-muted)]">{tablePreview?.total || 0} total</span>
                      {tablePreview && tablePreview.total > (tablePreview.limit || 20) && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={tablePreview.page <= 1}
                            onClick={() => void loadTablePreview(selectedTable.tableName, tablePreview.page - 1)}
                            className="velora-btn-outline h-6 px-2 text-[11px] disabled:opacity-40"
                          >
                            Prev
                          </button>
                          <button
                            type="button"
                            disabled={tablePreview.page * (tablePreview.limit || 20) >= tablePreview.total}
                            onClick={() => void loadTablePreview(selectedTable.tableName, tablePreview.page + 1)}
                            className="velora-btn-outline h-6 px-2 text-[11px] disabled:opacity-40"
                          >
                            Next
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="overflow-x-auto max-h-[440px]">
                    {tablePreview && tablePreview.rows.length > 0 ? (
                      <table className="w-full text-[11px]">
                        <thead>
                          <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)]">
                            {Object.keys(tablePreview.rows[0]).map((col) => (
                              <th key={col} className="px-3 py-2 text-left font-mono font-semibold text-[var(--velora-ink-muted)] whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                            {can('ADMIN_DB_VIEWER', 'delete') && (
                              <th className="sticky right-0 bg-[var(--velora-surface-tint)] px-3 py-2 text-right font-semibold text-[var(--velora-ink-muted)] whitespace-nowrap border-l border-[var(--velora-border)]">
                                Actions
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--velora-border)]">
                          {tablePreview.rows.map((r, idx) => {
                            const rowKey =
                              tablePreview.rowKeys?.[idx] ||
                              (selectedTable.primaryKeys.length > 0
                                ? Object.fromEntries(selectedTable.primaryKeys.map((pk) => [pk, r[pk]]))
                                : {});
                            return (
                              <tr key={JSON.stringify(rowKey) + ':' + idx} className="hover:bg-[var(--velora-surface-tint)]/60">
                                {Object.values(r).map((val, cIdx) => (
                                  <td key={cIdx} className="px-3 py-2 font-mono whitespace-nowrap max-w-[200px] truncate" title={String(val ?? '')}>
                                    {val === null || val === undefined ? 'NULL' : String(val)}
                                  </td>
                                ))}
                                {can('ADMIN_DB_VIEWER', 'delete') && (
                                  <td className="sticky right-0 bg-[var(--velora-surface)] px-3 py-1.5 text-right whitespace-nowrap border-l border-[var(--velora-border)]">
                                    <button
                                      type="button"
                                      onClick={() => setDeleteRowTarget({ key: rowKey, row: r })}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                                      title="Delete this row"
                                    >
                                      <Trash2 className="w-3 h-3" /> Delete
                                    </button>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <div className="p-8 text-center text-xs text-[var(--velora-ink-muted)] space-y-2">
                        <div>Table is currently empty.</div>
                        {can('ADMIN_DB_VIEWER', 'add') && (
                          <button type="button" onClick={openInsertRowModal} className="velora-btn-outline h-7 px-3 text-xs">
                            <Plus className="w-3 h-3" /> Insert First Row
                          </button>
                        )}
                      </div>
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
                  className={auditSubTab === st.key ? 'velora-btn-primary' : 'velora-btn-outline'}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void triggerManualBackup()}
              className="velora-btn-secondary"
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>{backupBusy ? 'Creating Snapshot...' : 'Run "sale" DB Backup'}</span>
            </button>
          </div>

          {auditSubTab === 'logs' && (
            <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-lg overflow-hidden">
              <div className="p-3 border-b border-[var(--velora-border)] flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Search audit by username, action, module or document..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="velora-input flex-1 max-w-md"
                />
                <button
                  type="button"
                  onClick={() => void loadAudit(auditSearch)}
                  className="velora-btn-primary"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Filter</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                      <th className="px-3.5 py-2.5 text-left">Timestamp</th>
                      <th className="px-3.5 py-2.5 text-left">User</th>
                      <th className="px-3.5 py-2.5 text-left">Action</th>
                      <th className="px-3.5 py-2.5 text-left">Module / Doc</th>
                      <th className="px-3.5 py-2.5 text-left">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--velora-border)]">
                    {auditLogs.map((log, i) => (
                      <tr key={String(log.id || i)} className="hover:bg-[var(--velora-surface-tint)]/50">
                        <td className="px-3.5 py-2 font-mono text-[11px]">{formatDateIN(String(log.created_at), true)}</td>
                        <td className="px-3.5 py-2 font-medium">{String(log.username || 'system')}</td>
                        <td className="px-3.5 py-2 font-mono font-semibold text-[var(--velora-coral)]">{String(log.action)}</td>
                        <td className="px-3.5 py-2 font-mono text-[11px]">
                          {String(log.module_code || '—')} {log.document_number ? `· ${String(log.document_number)}` : ''}
                        </td>
                        <td className="px-3.5 py-2">
                          <ErpBadge tone={log.result === 'SUCCESS' ? 'ocean' : 'danger'}>{String(log.result)}</ErpBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {auditSubTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ERPFormSection stepNumber="01" tone="lavender" title="Application & Integration Settings" subtitle="Changes auto-save on blur">
                <div className="space-y-2.5">
                  {settings.map((s) => (
                    <div key={s.key} className="p-2.5 rounded-md bg-[var(--velora-surface-tint)] border border-[var(--velora-border)] text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[var(--velora-ink-strong)]">{s.key}</span>
                        <ErpBadge tone="lavender">{s.category}</ErpBadge>
                      </div>
                      <p className="text-[11px] text-[var(--velora-ink-muted)] mt-0.5">{s.description}</p>
                      <div className="mt-1.5 flex gap-2">
                        <input
                          type="text"
                          defaultValue={s.value}
                          onBlur={(e) => {
                            if (e.target.value !== s.value) void updateSetting(s.key, e.target.value);
                          }}
                          className="velora-mono-input flex-1"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </ERPFormSection>

              <ERPFormSection stepNumber="02" tone="ocean" title="Database Snapshot Backup History (Target: sale)">
                {backups.length === 0 ? (
                  <p className="text-xs text-[var(--velora-ink-muted)]">No backups triggered yet. Click &quot;Run &apos;sale&apos; DB Backup&quot; to create a verified snapshot.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {backups.map((b, i) => (
                      <div key={String(b.id || i)} className="p-2.5 rounded-md bg-[var(--velora-surface-tint)] border border-[var(--velora-border)] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-semibold truncate">{String(b.file_name)}</div>
                          <div className="text-[11px] text-[var(--velora-ink-muted)]">
                            Target: {String(b.target_database)} · By {String(b.triggered_by)} · {Math.round(Number(b.size_bytes || 0) / 1024)} KB
                          </div>
                        </div>
                        <ErpBadge tone="ocean">{String(b.integrity_status)}</ErpBadge>
                      </div>
                    ))}
                  </div>
                )}
              </ERPFormSection>
            </div>
          )}

          {auditSubTab === 'traceability' && (
            <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-lg overflow-hidden">
              <div className="p-3.5 border-b border-[var(--velora-border)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">Enterprise Capability Traceability Matrix</h3>
                  <p className="text-xs text-[var(--velora-ink-muted)]">
                    {REQUIREMENTS_250.filter((r) => r.status === 'Implemented').length} Implemented ·{' '}
                    {REQUIREMENTS_250.filter((r) => r.status === 'Configuration Required').length} External Hardware/GSP/SMTP Configuration Required
                  </p>
                </div>
                <input
                  type="text"
                  placeholder="Filter capabilities..."
                  value={traceSearch}
                  onChange={(e) => setTraceSearch(e.target.value)}
                  className="velora-input w-64"
                />
              </div>
              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                    <tr>
                      <th className="px-3 py-2 text-left">Req #</th>
                      <th className="px-3 py-2 text-left">Section</th>
                      <th className="px-3 py-2 text-left">Capability</th>
                      <th className="px-3 py-2 text-left">Route / API</th>
                      <th className="px-3 py-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--velora-border)]">
                    {filteredTrace.map((r) => (
                      <tr key={r.id} className="hover:bg-[var(--velora-surface-tint)]/50">
                        <td className="px-3 py-2 font-mono font-bold">#{r.id}</td>
                        <td className="px-3 py-2 text-[var(--velora-ink-muted)] whitespace-nowrap">{r.section}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-[var(--velora-ink-strong)]">{r.name}</div>
                          {r.note && <div className="text-[11px] text-[var(--velora-ocean)]">{r.note}</div>}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-[var(--velora-ink-muted)]">
                          <button type="button" onClick={() => onNavigate(r.route)} className="text-[var(--velora-coral)] hover:underline">
                            {r.route}
                          </button>
                          <div className="text-[10px]">{r.api}</div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <ErpBadge tone={r.status === 'Implemented' ? 'ocean' : 'warning'}>{r.status}</ErpBadge>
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
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="h-1 w-full feather-accent-bar shrink-0" />
            <div className="px-5 py-3 border-b border-[var(--velora-border)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">
                  {userModal.editing ? `Edit User: ${userModal.editing.username}` : 'Create Mill User — Bally Jute Co. Ltd.'}
                </h3>
                <ErpBadge tone={userModal.editing ? 'ocean' : 'coral'}>{userModal.editing ? 'Edit' : 'New User'}</ErpBadge>
              </div>
              <button type="button" onClick={() => setUserModal({ open: false, editing: null })} className="text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={saveUser} className="p-4 overflow-y-auto space-y-3 text-xs">
              <ERPFormSection stepNumber="01" tone="coral" title="Identity & Login Credentials">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="velora-label">Employee Code *</label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(userModal.editing)}
                      value={uForm.employee_code}
                      onChange={(e) => setUForm({ ...uForm, employee_code: e.target.value })}
                      className={userModal.editing ? 'velora-readonly-input' : 'velora-mono-input'}
                    />
                  </div>
                  <div>
                    <label className="velora-label">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={uForm.full_name}
                      onChange={(e) => setUForm({ ...uForm, full_name: e.target.value })}
                      className="velora-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Username *</label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(userModal.editing)}
                      value={uForm.username}
                      onChange={(e) => setUForm({ ...uForm, username: e.target.value })}
                      className={userModal.editing ? 'velora-readonly-input' : 'velora-input'}
                    />
                  </div>
                  <div>
                    <label className="velora-label">Email *</label>
                    <input
                      type="email"
                      required
                      disabled={Boolean(userModal.editing)}
                      value={uForm.email}
                      onChange={(e) => setUForm({ ...uForm, email: e.target.value })}
                      className={userModal.editing ? 'velora-readonly-input' : 'velora-input'}
                    />
                  </div>
                </div>
              </ERPFormSection>

              <ERPFormSection stepNumber="02" tone="ocean" title="Role Assignment & Security">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="velora-label">Role *</label>
                    <select
                      value={uForm.role_id}
                      onChange={(e) => setUForm({ ...uForm, role_id: e.target.value })}
                      className="velora-input"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="velora-label">Department</label>
                    <select
                      value={uForm.department_id}
                      onChange={(e) => setUForm({ ...uForm, department_id: e.target.value })}
                      className="velora-input"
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
                    <div className="sm:col-span-2">
                      <label className="velora-label">Initial Strong Password *</label>
                      <input
                        type="password"
                        required
                        placeholder="Min 8 chars, upper, lower, number, symbol"
                        value={uForm.password}
                        onChange={(e) => setUForm({ ...uForm, password: e.target.value })}
                        className="velora-input"
                      />
                    </div>
                  )}
                </div>
              </ERPFormSection>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--velora-border)]">
                <button
                  type="button"
                  onClick={() => setUserModal({ open: false, editing: null })}
                  className="velora-btn-outline"
                >
                  Cancel
                </button>
                <button type="submit" className="velora-btn-primary">
                  {userModal.editing ? 'Update User' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-2xl text-xs">
            <div className="h-1 w-full feather-accent-bar" />
            <div className="p-5">
              <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">Reset Password: {resetTarget.username}</h3>
              <p className="mt-1 text-[var(--velora-ink-muted)]">All active sessions for this user will be immediately revoked.</p>
              <form onSubmit={submitResetPassword} className="mt-4 space-y-3">
                <div>
                  <label className="velora-label">New Password *</label>
                  <input
                    type="password"
                    required
                    placeholder="New strong password"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    className="velora-input"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setResetTarget(null)} className="velora-btn-outline">
                    Cancel
                  </button>
                  <button type="submit" className="velora-btn-primary">
                    Reset &amp; Revoke
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Copy Permissions Modal */}
      {copyTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-2xl text-xs">
            <div className="h-1 w-full feather-accent-bar" />
            <div className="p-5">
              <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">Copy Permissions to {copyTarget.username}</h3>
              <form onSubmit={submitCopyPermissions} className="mt-4 space-y-3">
                <div>
                  <label className="velora-label">Source User *</label>
                  <select
                    required
                    value={copySourceId}
                    onChange={(e) => setCopySourceId(e.target.value)}
                    className="velora-input"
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
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setCopyTarget(null)} className="velora-btn-outline">
                    Cancel
                  </button>
                  <button type="submit" className="velora-btn-primary">
                    Copy Access
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* New Role Modal */}
      {newRoleModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-2xl text-xs">
            <div className="h-1 w-full feather-accent-bar" />
            <div className="p-5">
              <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">Create Custom Enterprise Role</h3>
              <form onSubmit={createRole} className="mt-3 space-y-2.5">
                <div>
                  <label className="velora-label">Role Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. REGIONAL_JUTE_HEAD"
                    value={newRoleForm.code}
                    onChange={(e) => setNewRoleForm({ ...newRoleForm, code: e.target.value.toUpperCase() })}
                    className="velora-mono-input"
                  />
                </div>
                <div>
                  <label className="velora-label">Role Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Regional Jute Commercial Head"
                    value={newRoleForm.name}
                    onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })}
                    className="velora-input"
                  />
                </div>
                <div>
                  <label className="velora-label">Description</label>
                  <input
                    type="text"
                    value={newRoleForm.description}
                    onChange={(e) => setNewRoleForm({ ...newRoleForm, description: e.target.value })}
                    className="velora-input"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-[var(--velora-border)]">
                  <button type="button" onClick={() => setNewRoleModal(false)} className="velora-btn-outline">
                    Cancel
                  </button>
                  <button type="submit" className="velora-btn-primary">
                    Create Role
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Safe DB Table Viewer: Insert Row Modal */}
      {insertRowOpen && selectedTable && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-2xl text-xs flex flex-col max-h-[88vh]">
            <div className="h-1 w-full feather-accent-bar shrink-0" />
            <div className="px-5 py-3 border-b border-[var(--velora-border)] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold font-mono text-[var(--velora-ink-strong)]">
                  Add New Row — {selectedTable.schemaName}.{selectedTable.tableName}
                </h3>
                <p className="text-[11px] text-[var(--velora-ink-muted)]">
                  Leave ID or columns with defaults blank to auto-populate; changes sync directly to Velora &quot;sale&quot; database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInsertRowOpen(false)}
                className="p-1.5 rounded-md text-[var(--velora-ink-muted)] hover:text-[var(--velora-coral)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitInsertRow} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
                {selectedTable.columns.map((col) => {
                  const isSensitive = SENSITIVE_DB_COLUMNS.has(col.name.toLowerCase());
                  const isNumeric = isNumericSqlColumn(col.type);
                  const isAutoId = col.pk > 0 && col.name === 'id';
                  const hasDefault = col.dflt_value !== null && col.dflt_value !== undefined;
                  const isRequired = col.notnull === 1 && !hasDefault && !isAutoId;
                  const fk = selectedTable.foreignKeys.find((f) => f.from === col.name);
                  const val = insertRowValues[col.name] ?? '';
                  const placeholder = isSensitive
                    ? 'Protected column (disabled)'
                    : isAutoId
                    ? 'Auto-generated if blank'
                    : hasDefault
                    ? `Default: ${col.dflt_value}`
                    : isRequired
                    ? `Required (${col.type || 'TEXT'})`
                    : `Optional (${col.type || 'TEXT'})`;

                  return (
                    <div key={col.name}>
                      <label className="velora-label flex items-center justify-between gap-1">
                        <span className="font-mono">
                          {col.name}
                          {isRequired ? ' *' : ''}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--velora-ink-muted)]">
                          {col.pk > 0 ? 'PK · ' : ''}
                          {col.type || 'TEXT'}
                          {fk ? ` → ${fk.table}.${fk.to}` : ''}
                        </span>
                      </label>
                      {isSensitive ? (
                        <input
                          type="text"
                          disabled
                          value=""
                          placeholder={placeholder}
                          className="velora-input opacity-60 cursor-not-allowed"
                        />
                      ) : isNumeric ? (
                        <NumericInput
                          step="any"
                          value={val}
                          placeholder={placeholder}
                          onChange={(e) => setInsertRowValues((prev) => ({ ...prev, [col.name]: e.target.value }))}
                          className="velora-mono-input"
                        />
                      ) : (
                        <input
                          type="text"
                          value={val}
                          placeholder={placeholder}
                          onChange={(e) => setInsertRowValues((prev) => ({ ...prev, [col.name]: e.target.value }))}
                          className="velora-input"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="px-5 py-3 border-t border-[var(--velora-border)] bg-[var(--velora-surface-alt)] flex justify-end gap-2 shrink-0">
                <button type="button" onClick={() => setInsertRowOpen(false)} className="velora-btn-outline">
                  Cancel
                </button>
                <button type="submit" disabled={insertRowBusy} className="velora-btn-primary disabled:opacity-50">
                  <Save className="w-3.5 h-3.5" /> {insertRowBusy ? 'Inserting...' : 'Insert Row'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe DB Table Viewer: Confirm Delete Row Modal */}
      {deleteRowTarget && selectedTable && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-2xl text-xs">
            <div className="h-1 w-full feather-accent-bar" />
            <div className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--velora-ink-strong)]">
                  Delete Row from <span className="font-mono">{selectedTable.tableName}</span>?
                </h3>
                <button
                  type="button"
                  onClick={() => setDeleteRowTarget(null)}
                  className="p-1 rounded-md text-[var(--velora-ink-muted)] hover:text-[var(--velora-coral)]"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-[var(--velora-ink-muted)]">
                This permanently removes the selected record from Velora and syncs the deletion to PostgreSQL &quot;sale&quot;.
              </p>
              <div className="p-2.5 rounded-md bg-[var(--velora-surface-tint)] border border-[var(--velora-border)] font-mono text-[11px] space-y-1 max-h-40 overflow-y-auto">
                <div>
                  <strong>Key:</strong> {JSON.stringify(deleteRowTarget.key)}
                </div>
                {Object.entries(deleteRowTarget.row)
                  .slice(0, 5)
                  .map(([k, v]) => (
                    <div key={k} className="truncate">
                      <span className="text-[var(--velora-ink-muted)]">{k}:</span> {v === null ? 'NULL' : String(v)}
                    </div>
                  ))}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--velora-border)]">
                <button type="button" onClick={() => setDeleteRowTarget(null)} className="velora-btn-outline">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteRowBusy}
                  onClick={() => void confirmDeleteDbRow()}
                  className="px-3 py-1.5 rounded-md font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {deleteRowBusy ? 'Deleting...' : 'Confirm Delete Row'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {purgeDummyOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl shadow-2xl overflow-hidden text-xs">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--velora-border)] pb-2">
                <h3 className="text-sm font-bold text-rose-600">
                  Delete All Dummy Data (Clean Slate)
                </h3>
                <button
                  type="button"
                  onClick={() => setPurgeDummyOpen(false)}
                  className="p-1 rounded-md text-[var(--velora-ink-muted)] hover:text-[var(--velora-coral)]"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-[var(--velora-ink-muted)] leading-relaxed">
                This will permanently remove all sample/dummy transactions, CRM records, invoices, orders, bales, dispatches, customers, brokers, transporters, and godowns from SQLite and PostgreSQL &quot;sale&quot;.
              </p>
              <p className="text-[11px] font-semibold text-[var(--velora-ink)]">
                Preserved: Admin &amp; user accounts, roles, permissions, Company/Mill settings, Units/UOMs, Packaging/Grades, and the 19 active Buyer Qualities.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--velora-border)]">
                <button type="button" onClick={() => setPurgeDummyOpen(false)} className="velora-btn-outline">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={purgeDummyBusy}
                  onClick={() => void confirmPurgeDummyData()}
                  className="px-3 py-1.5 rounded-md font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {purgeDummyBusy ? 'Cleaning...' : 'Confirm Clean Slate'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
