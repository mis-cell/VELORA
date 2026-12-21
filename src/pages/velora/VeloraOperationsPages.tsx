import React, { useEffect, useState, useMemo } from 'react';
import {
  Calculator,
  RefreshCw,
  Save,
  Search,
  Upload,
  Edit,
  Eye,
  Trash2,
  FileSpreadsheet,
  Layers,
  TrendingUp,
  Filter,
  FileText,
  Truck,
  Package,
  ShieldCheck,
  Receipt,
  Scale,
} from 'lucide-react';
import { apiGet, apiPost, apiPut, apiDelete } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatINR, roundDecimal } from '../../shared/formatters';
import { GST_STATE_CODES } from '../../shared/proformaDetails';
import { DashboardHeader } from '../../components/DashboardHeader';
import { DashboardKpis } from '../../components/DashboardKpis';
import { EnterpriseTable, type TableColumnDef } from '../../components/EnterpriseTable';
import { IntegratedEntryModal } from '../../components/IntegratedEntryModal';
import { ERPFinancialSummary, ERPFormSection, ErpBadge } from '../../components/ErpFormPrimitives';
import { NumericInput } from '../../components/NumericInput';
import {
  F11LookupModal,
  F11TriggerInput,
  FieldRow,
  VeloraShellCard,
  calcInputCls,
  inputCls,
  lastDayOfMonthIso,
  monoInputCls,
  readOnlyInputCls,
  toDisplayDate,
  useVeloraLookups,
  type LookupColumn,
} from './VeloraShared';

type LookupSpec = {
  title: string;
  rows: Array<Record<string, unknown>>;
  columns: LookupColumn[];
  onSelect: (row: Record<string, unknown>) => void;
} | null;

// ============================================================================
// 5. WAYBILL ENTRY
// ============================================================================
export function WayBillPage() {
  const { notify } = useAuth();
  const [rows, setRows] = useState<Array<{ id: string; taxinvoice_no: string; taxinvoice_date: string; waybill_no: string | null }>>([]);
  const [taxInvNo, setTaxInvNo] = useState('');
  const [waybillNo, setWaybillNo] = useState('');
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<{ id: string; taxinvoice_no: string; taxinvoice_date: string; waybill_no: string | null }> }>(
      '/velora/waybills'
    );
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!taxInvNo.trim() || !waybillNo.trim()) {
      notify('error', 'Both Tax Invoice No and WayBill No are required.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/velora/waybills', { taxinvoice_no: taxInvNo.trim(), waybill_no: waybillNo.trim() });
      notify('success', `WayBill ${waybillNo.trim()} saved for ${taxInvNo.trim()}.`);
      setIsDirty(false);
      await load();
      if (submitMode === 'save_new') {
        setTaxInvNo('');
        setWaybillNo('');
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save WayBill.');
    } finally {
      setBusy(false);
    }
  };

  const kpis = useMemo(() => {
    const withWb = rows.filter((r) => Boolean(r.waybill_no)).length;
    const pendingWb = rows.length - withWb;
    const rate = rows.length > 0 ? Math.round((withWb / rows.length) * 100) : 0;
    return { withWb, pendingWb, rate };
  }, [rows]);

  const columns: TableColumnDef[] = useMemo(() => [
    { key: 'taxinvoice_no', label: 'Tax Invoice No.' },
    { key: 'taxinvoice_date', label: 'Invoice Date', type: 'date' },
    { key: 'waybill_no', label: 'WayBill No.' },
    {
      key: 'status',
      label: 'Status',
      render: (r) =>
        r.waybill_no ? (
          <ErpBadge tone="success">Generated</ErpBadge>
        ) : (
          <ErpBadge tone="warning">Pending</ErpBadge>
        ),
    },
  ], []);

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="e-Way Bill Management"
        subtitle="Manage statutory GST e-Way Bills linked with Bally Jute Tax Invoices"
        recordCount={rows.length}
        onNewEntry={() => {
          setTaxInvNo('');
          setWaybillNo('');
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New e-Way Bill Entry"
        onRefresh={load}
        isRefreshing={busy}
        rightSlot={
          <a
            className="velora-btn-outline h-8 px-3 text-xs"
            href="https://ewaybillgst.gov.in/"
            target="_blank"
            rel="noreferrer"
          >
            Open GST Portal
          </a>
        }
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Invoices',
            value: rows.length,
            subtext: 'Billed dispatches',
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'WayBills Generated',
            value: kpis.withWb,
            subtext: 'Compliant shipments',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'Pending Generation',
            value: kpis.pendingWb,
            subtext: 'Action required',
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
          {
            label: 'Compliance Rate',
            value: `${kpis.rate}%`,
            subtext: 'Portal sync status',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={rows}
        columns={columns}
        searchable={true}
        exportable={true}
        exportFilename="eWay_Bills"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              setTaxInvNo(String(r.taxinvoice_no));
              setWaybillNo(String(r.waybill_no || ''));
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              setTaxInvNo(String(r.taxinvoice_no));
              setWaybillNo(String(r.waybill_no || ''));
              setFormMode('edit');
            },
          },
        ]}
      />

      <IntegratedEntryModal
        open={formMode !== null}
        title="e-Way Bill Entry"
        subtitle="Record the 12-digit e-Way Bill number issued on the GST portal against matching invoice."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setTaxInvNo('');
          setWaybillNo('');
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <fieldset disabled={formMode === 'view'} className="space-y-3">
          <ERPFormSection
            stepNumber={1}
            title="GST e-Way Bill Mapping"
            subtitle="Link 12-digit GST portal WayBill number against dispatched Tax Invoice"
            tone="coral"
            icon={<Truck className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <FieldRow label="Tax Invoice No" required className="md:col-span-6">
                <input
                  className={monoInputCls}
                  value={taxInvNo}
                  onChange={(e) => {
                    setIsDirty(true);
                    setTaxInvNo(e.target.value);
                  }}
                  placeholder="e.g. EXP/26-27/0001 or GH/26-27/0430"
                />
              </FieldRow>
              <FieldRow label="WayBill No (12 Digits)" required className="md:col-span-6">
                <input
                  className={monoInputCls}
                  value={waybillNo}
                  aria-label="e-Way Bill number"
                  inputMode="numeric"
                  maxLength={12}
                  pattern="[0-9]{12}"
                  required
                  onChange={(e) => {
                    setIsDirty(true);
                    setWaybillNo(e.target.value);
                  }}
                  placeholder="Enter 12-digit E-Way Bill No."
                />
              </FieldRow>
            </div>
          </ERPFormSection>
        </fieldset>
      </IntegratedEntryModal>
    </div>
  );
}

// ============================================================================
// 6. CONTRACT UPLOAD (CSV / BATCH IMPORT)
// ============================================================================
export function ContractUploadPage() {
  const { notify } = useAuth();
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const parseCsvRows = () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map((h) => h.trim());
    return lines.slice(1).map((line) => {
      const cells = line.split(',').map((c) => c.trim());
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = cells[i] ?? '';
      });
      return obj;
    });
  };

  const previewRows = parseCsvRows();

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
  };

  const handleUpload = async () => {
    if (previewRows.length === 0) {
      notify('error', 'Provide at least one contract row in CSV format.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<{ importedCount: number; contractNumbers: string[] }>('/velora/contracts/upload', {
        rows: previewRows,
      });
      setResultMsg(`Uploaded ${res.importedCount} contract(s): ${res.contractNumbers.join(', ')}`);
      notify('success', `Uploaded ${res.importedCount} sales contracts.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Contract upload failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <VeloraShellCard
      title="ContractUpload"
      subtitle="Batch import Sales Contracts from CSV file or spreadsheet paste directly into Bally Jute Sales Contract register."
    >
      <div className="space-y-3">
        <ERPFormSection
          stepNumber={1}
          title="CSV Contract Batch Input"
          subtitle="Load .csv spreadsheet or paste structured contract lines"
          tone="coral"
          icon={<Upload className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              <label className="velora-btn-outline h-8 px-3 text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />
                <span>Load .CSV File</span>
                <input type="file" accept=".csv,.txt" onChange={handleFile} className="hidden" />
              </label>
              <button
                type="button"
                disabled={busy || previewRows.length === 0}
                onClick={() => void handleUpload()}
                className="velora-btn-primary h-8 px-3.5 text-xs disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" /> Upload {previewRows.length} Contract(s)
              </button>
            </div>
          }
        >
          <div className="space-y-2.5">
            <FieldRow label="CSV Data (our_contract_no, party_contract_no, contract_date, sale_type, party_name, quality_name, quantity_mt, rate_per_mt)">
              <textarea
                rows={5}
                className={`${monoInputCls} !h-auto py-1.5 leading-relaxed`}
                value={csvText}
                placeholder={'our_contract_no,party_contract_no,contract_date,sale_type,party_name,quality_name,quantity_mt,rate_per_mt'}
                onChange={(e) => setCsvText(e.target.value)}
              />
            </FieldRow>

            {resultMsg && (
              <div className="px-3 py-2 rounded-md bg-[var(--velora-cyan-tint)] border border-[#167FA8]/30 text-xs font-semibold text-[var(--velora-ocean)]">
                {resultMsg}
              </div>
            )}
          </div>
        </ERPFormSection>

        <ERPFormSection
          stepNumber={2}
          title="Staged Import Preview"
          subtitle={`${previewRows.length} contract row(s) ready for register import`}
          tone="ocean"
          icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
        >
          <div className="border border-[var(--velora-border)] rounded-md overflow-x-auto">
            <table className="workspace-data w-full text-xs text-left">
              <thead className="bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)]">
                <tr>
                  <th className="px-3 py-2">Our Contract No.</th>
                  <th className="px-3 py-2">Party Contract No.</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Sale Type</th>
                  <th className="px-3 py-2">Party Name</th>
                  <th className="px-3 py-2">Quality</th>
                  <th className="px-3 py-2 text-right">Qty (MT)</th>
                  <th className="px-3 py-2 text-right">Rate/MT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]">
                {previewRows.map((r, i) => (
                  <tr key={i} className="hover:bg-[var(--velora-surface-tint)]">
                    <td className="px-3 py-1.5 font-mono font-semibold text-[var(--velora-coral)]">{r.our_contract_no}</td>
                    <td className="px-3 py-1.5 font-mono">{r.party_contract_no}</td>
                    <td className="px-3 py-1.5 font-mono">{r.contract_date}</td>
                    <td className="px-3 py-1.5">{r.sale_type}</td>
                    <td className="px-3 py-1.5">{r.party_name}</td>
                    <td className="px-3 py-1.5">{r.quality_name}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums">{r.quantity_mt}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums">{r.rate_per_mt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ERPFormSection>
      </div>
    </VeloraShellCard>
  );
}

// ============================================================================
// 7. PCSO ORDER ENTRY
// ============================================================================
export function PcsoOrderEntryPage() {
  const { notify, can } = useAuth();
  const { lookups, error: lookupsError, reload: reloadLookups } = useVeloraLookups();
  const canEdit = can('VELORA_PCSO_ENTRY', 'edit');
  const canDelete = can('VELORA_PCSO_ENTRY', 'delete');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Record<string, unknown> | null>(null);
  const [lookupModal, setLookupModal] = useState<LookupSpec>(null);

  const blank = () => ({
    id: '',
    jco_indent_number: '',
    order_date: new Date().toISOString().slice(0, 10),
    allocated_bales: 0,
    product_id: '',
    quality_name: '',
    quality_type: '',
    indentor: '',
    jute_linkage: '',
    agency_name: '',
    delivery_mode: '',
    rate_per_mt_inr: 0,
    delivery_deadline: '',
    extension_date: '',
    mill_name: 'BALLY JUTE COMPANY LTD.',
    colour_code: '',
  });
  const [form, setForm] = useState(blank);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/pcso-orders');
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!form.jco_indent_number.trim()) {
      notify('error', 'PCSO No is required.');
      return;
    }
    setBusy(true);
    try {
      if (form.id) {
        await apiPut(`/velora/pcso-orders/${form.id}`, form);
        notify('success', `PCSO ${form.jco_indent_number} updated.`);
      } else {
        await apiPost('/velora/pcso-orders', form);
        notify('success', `PCSO ${form.jco_indent_number} saved.`);
      }
      setIsDirty(false);
      await load();
      if (submitMode === 'save_new') {
        setForm(blank());
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save PCSO.');
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete?.id) return;
    setBusy(true);
    try {
      await apiDelete(`/velora/pcso-orders/${confirmDelete.id}`);
      notify('success', `PCSO Order ${String(confirmDelete.jco_indent_number)} deleted.`);
      setConfirmDelete(null);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete PCSO.');
    } finally {
      setBusy(false);
    }
  };

  const kpis = useMemo(() => {
    let totalBales = 0;
    let roadCnt = 0;
    let railCnt = 0;
    for (const r of rows) {
      totalBales += Number(r.allocated_bales || 0);
      const dm = String(r.delivery_mode || '').toLowerCase();
      if (dm.includes('rail')) railCnt++;
      else roadCnt++;
    }
    return {
      totalBales,
      roadCnt,
      railCnt,
    };
  }, [rows]);

  const columns: TableColumnDef[] = useMemo(() => [
    { key: 'jco_indent_number', label: 'PCSO No' },
    { key: 'order_date', label: 'Order Date', type: 'date' },
    { key: 'quality_type', label: 'Type' },
    { key: 'quality_name', label: 'Quality' },
    { key: 'indentor', label: 'Indentor' },
    { key: 'agency_name', label: 'Agency' },
    { key: 'delivery_mode', label: 'Delivery' },
    { key: 'allocated_bales', label: 'Bales', type: 'number', summable: true },
    { key: 'rate_per_mt_inr', label: 'Rate/MT', type: 'currency' },
    { key: 'delivery_deadline', label: 'Deadline', type: 'date' },
  ], []);

  const populateForm = (r: Record<string, unknown>) => {
    setForm({
      id: String(r.id),
      jco_indent_number: String(r.jco_indent_number || ''),
      order_date: String(r.order_date || ''),
      allocated_bales: Number(r.allocated_bales || 0),
      product_id: String(r.product_id || ''),
      quality_name: String(r.quality_name || ''),
      quality_type: String(r.quality_type || 'B'),
      indentor: String(r.indentor || ''),
      jute_linkage: String(r.jute_linkage || ''),
      agency_name: String(r.agency_name || ''),
      delivery_mode: String(r.delivery_mode || 'Road'),
      rate_per_mt_inr: Number(r.rate_per_mt_inr || 0),
      delivery_deadline: String(r.delivery_deadline || ''),
      extension_date: String(r.extension_date || ''),
      mill_name: String(r.mill_name || 'BALLY JUTE COMPANY LTD.'),
      colour_code: String(r.colour_code || ''),
    });
    setIsDirty(false);
  };

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="PCSO Order Management"
        subtitle="Manage Jute Commissioner PCSO allocations, B-Twill quotas, Indentors, and Marka requirements"
        recordCount={rows.length}
        onNewEntry={() => {
          setForm(blank());
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New PCSO Order"
        onRefresh={load}
        isRefreshing={busy}
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Orders',
            value: rows.length,
            subtext: 'Government indents',
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'Allocated Volume',
            value: `${kpis.totalBales.toLocaleString('en-IN')} Bales`,
            subtext: 'B-Twill quota',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
          {
            label: 'Road Dispatches',
            value: kpis.roadCnt,
            subtext: 'Direct road freight',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'Rail Dispatches',
            value: kpis.railCnt,
            subtext: 'Rake allocations',
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={rows}
        columns={columns}
        searchable={true}
        exportable={true}
        exportFilename="PCSO_Orders"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateForm(r);
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateForm(r);
              setFormMode('edit');
            },
            disabled: !canEdit,
          },
          {
            label: 'Delete',
            icon: <Trash2 className="w-3.5 h-3.5" />,
            onClick: (r) => setConfirmDelete(r),
            danger: true,
            disabled: !canDelete,
          },
        ]}
      />

      <IntegratedEntryModal
        open={formMode !== null}
        title="PCSO Order Entry"
        subtitle="Exact VELORA PCSO Order Entry fields for Government B-Twill allocations, Indentor, Jute Linkage & Marka."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setForm(blank());
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <fieldset disabled={formMode === 'view'} className="space-y-3">
          <ERPFormSection
            stepNumber={1}
            title="PCSO Indent & Quota Allocation"
            subtitle="Jute Commissioner indent number, date, and B-Twill bale volume"
            tone="coral"
            icon={<FileText className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <FieldRow label="PCSO No" required className="md:col-span-4">
                <input
                  className={monoInputCls}
                  value={form.jco_indent_number}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, jco_indent_number: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="PCSO Date" className="md:col-span-4">
                <input
                  type="date"
                  className={monoInputCls}
                  value={form.order_date}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, order_date: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="Quantity (Bales)" className="md:col-span-4">
                <NumericInput
                  className={monoInputCls}
                  value={form.allocated_bales}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, allocated_bales: Number(e.target.value) || 0 });
                  }}
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            stepNumber={2}
            title="Quality & Commercial Rate"
            subtitle="Government quality specification and approved rate per MT"
            tone="ocean"
            icon={<Package className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <FieldRow label="Quality" className="md:col-span-6">
                <F11TriggerInput
                  compactTag
                  value={form.quality_name}
                  onChange={(v) => {
                    setIsDirty(true);
                    setForm({ ...form, quality_name: v });
                  }}
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Jute Quality / Product Master',
                      rows: ((lookups?.qualities?.length ? lookups.qualities : lookups?.products) || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Quality ID' },
                        { key: 'name', label: 'Quality Name' },
                        { key: 'standard_rate_inr', label: 'Std Rate' },
                      ],
                      onSelect: (r) => {
                        setIsDirty(true);
                        setForm((prev) => ({
                          ...prev,
                          product_id: String(r.id),
                          quality_name: String(r.name),
                          rate_per_mt_inr:
                            Number(r.standard_rate_inr || 0) > 0 ? Number(r.standard_rate_inr) : prev.rate_per_mt_inr,
                        }));
                      },
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Quality Type" className="md:col-span-3">
                <select
                  className={inputCls}
                  value={form.quality_type}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, quality_type: e.target.value });
                  }}
                >
                  <option value="">--Select--</option>
                  <option value="A">TYPE &apos;A&apos;</option>
                  <option value="B">TYPE &apos;B&apos;</option>
                </select>
              </FieldRow>
              <FieldRow label="Price (₹/MT)" className="md:col-span-3">
                <NumericInput
                  step="0.01"
                  className={monoInputCls}
                  value={form.rate_per_mt_inr}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, rate_per_mt_inr: Number(e.target.value) || 0 });
                  }}
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            stepNumber={3}
            title="Indentor, Agency & Dispatch Schedule"
            subtitle="Procuring agency, jute linkage, delivery mode, deadlines & Marka"
            tone="rose"
            icon={<Truck className="w-3.5 h-3.5 text-[var(--velora-rose)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <FieldRow label="Indentor" className="md:col-span-6">
                <select
                  aria-label="Indentor"
                  className={inputCls}
                  value={form.indentor}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, indentor: e.target.value });
                  }}
                >
                  <option value="">--Select State--</option>
                  {form.indentor &&
                    !GST_STATE_CODES.some(
                      (s) => s.code !== '28' && s.code !== '96' && s.code !== '97' && s.name === form.indentor
                    ) && (
                      <option value={form.indentor}>{form.indentor}</option>
                    )}
                  {GST_STATE_CODES.filter((s) => s.code !== '28' && s.code !== '96' && s.code !== '97').map((st) => (
                    <option key={st.code} value={st.name}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </FieldRow>
              <FieldRow label="Agency" className="md:col-span-6">
                <input
                  className={inputCls}
                  value={form.agency_name}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, agency_name: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="Jute Linkage" className="md:col-span-3">
                <input
                  className={inputCls}
                  value={form.jute_linkage}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, jute_linkage: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="Delivery Mode" className="md:col-span-3">
                <select
                  className={inputCls}
                  value={form.delivery_mode}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, delivery_mode: e.target.value });
                  }}
                >
                  <option value="">--Select--</option>
                  <option value="Road">Road</option>
                  <option value="Rail">Rail</option>
                  <option value="Coastal">Coastal</option>
                </select>
              </FieldRow>
              <FieldRow label="Last Date of Despatch" className="md:col-span-3">
                <input
                  type="date"
                  className={monoInputCls}
                  value={form.delivery_deadline}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, delivery_deadline: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="Extension Date" className="md:col-span-3">
                <input
                  type="date"
                  className={monoInputCls}
                  value={form.extension_date}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, extension_date: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="Mill Name" className="md:col-span-6">
                <input
                  className={inputCls}
                  value={form.mill_name}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, mill_name: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="Colour Code (Marka)" className="md:col-span-6">
                <input
                  className={inputCls}
                  value={form.colour_code}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, colour_code: e.target.value });
                  }}
                />
              </FieldRow>
            </div>
          </ERPFormSection>
        </fieldset>
      </IntegratedEntryModal>

      {confirmDelete && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="h-[3px] w-full feather-accent-bar" />
            <div className="p-5">
              <h3 className="text-base font-bold text-[var(--velora-ink-strong)] mb-1.5">Confirm Delete</h3>
              <p className="text-xs text-[var(--velora-ink-muted)] mb-4">
                Are you sure you want to delete PCSO Order <span className="font-mono font-bold text-[var(--velora-coral)]">{String(confirmDelete.jco_indent_number || confirmDelete.id)}</span>? This action cannot be undone.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="velora-btn-outline h-8 px-3 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteDelete}
                  disabled={busy}
                  className="velora-btn-primary h-8 px-3.5 text-xs disabled:opacity-50"
                >
                  {busy ? 'Deleting...' : 'Delete Order'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <F11LookupModal
        open={Boolean(lookupModal)}
        title={lookupModal?.title || ''}
        rows={lookupModal?.rows || []}
        columns={lookupModal?.columns || []}
        error={lookupsError}
        onRetry={() => void reloadLookups()}
        onSelect={(r) => lookupModal?.onSelect(r)}
        onClose={() => setLookupModal(null)}
      />
    </div>
  );
}

// ============================================================================
// 8. IW ENTRY & 9. CONTAINER RENT ENTRY
// ============================================================================
export function IwEntryPage({ mode = 'iw' }: { mode?: 'iw' | 'container' }) {
  const { notify } = useAuth();
  const { lookups } = useVeloraLookups();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [iwNo, setIwNo] = useState('');
  const [invNo, setInvNo] = useState('');
  const [busy, setBusy] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/iw-entries', {
      fromDate,
      toDate,
      iwNo,
      invNo,
    });
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const updateCell = (idx: number, field: string, value: string | number) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const handleSaveAll = async () => {
    setBusy(true);
    try {
      await apiPost('/velora/iw-entries/batch', { rows });
      notify('success', `Saved ${rows.length} ${mode === 'iw' ? 'IW' : 'Container Rent'} row(s).`);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Batch save failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <VeloraShellCard
      title={mode === 'iw' ? 'IW Entry' : 'Container Rent Entry'}
      subtitle={
        mode === 'iw'
          ? 'Inward Waybill / Export Container IW Tax Invoice tracking by invoice date range & IW No.'
          : 'Export Container Rent & Cont Reverse billing by IW No. (F11).'
      }
    >
      <div className="space-y-3">
        <ERPFormSection
          stepNumber={1}
          title={mode === 'iw' ? 'Inward Waybill Filter Criteria' : 'IW Container Rent Lookup'}
          subtitle="Filter by Tax Invoice date window, IW No, or Invoice No"
          tone="ocean"
          icon={<Search className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
        >
          {mode === 'iw' ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <FieldRow label="Tax Inv From Date" className="md:col-span-2">
                <input type="date" className={monoInputCls} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              </FieldRow>
              <FieldRow label="Tax Inv To Date" className="md:col-span-2">
                <input type="date" className={monoInputCls} value={toDate} onChange={(e) => setToDate(e.target.value)} />
              </FieldRow>
              <FieldRow label="IW No" className="md:col-span-3">
                <input className={monoInputCls} value={iwNo} onChange={(e) => setIwNo(e.target.value)} />
              </FieldRow>
              <FieldRow label="Tax Invoice No Search" className="md:col-span-3">
                <input className={monoInputCls} value={invNo} onChange={(e) => setInvNo(e.target.value)} placeholder="Filter by Inv No..." />
              </FieldRow>
              <div className="md:col-span-2">
                <button type="button" onClick={() => void load()} className="velora-btn-secondary w-full h-8 text-xs">
                  <Search className="w-3.5 h-3.5" /> Search
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <FieldRow label="IW No" className="md:col-span-6">
                <F11TriggerInput
                  compactTag
                  value={iwNo}
                  onChange={setIwNo}
                  onOpenLookup={() => setLookupOpen(true)}
                />
              </FieldRow>
              <div className="md:col-span-2">
                <button type="button" onClick={() => void load()} className="velora-btn-secondary w-full h-8 text-xs">
                  <Search className="w-3.5 h-3.5" /> Search
                </button>
              </div>
            </div>
          )}
        </ERPFormSection>

        <ERPFormSection
          stepNumber={2}
          title={mode === 'iw' ? 'IW Invoice Allocation Grid' : 'Container Rent & Reverse Billing Grid'}
          subtitle={`${rows.length} record(s) loaded — edit values inline and save batch`}
          tone="coral"
          icon={<Layers className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          rightSlot={
            <div className="flex items-center gap-2">
              {mode === 'iw' && (
                <button type="button" onClick={() => void load()} className="velora-btn-outline h-8 px-3 text-xs">
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              )}
              <button type="button" disabled={busy} onClick={() => void handleSaveAll()} className="velora-btn-primary h-8 px-3.5 text-xs">
                <Save className="w-3.5 h-3.5" /> Save Batch
              </button>
            </div>
          }
        >
          <div className="border border-[var(--velora-border)] rounded-md overflow-x-auto">
            <table className="workspace-data w-full text-xs text-left">
              <thead className="bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)]">
                {mode === 'iw' ? (
                  <tr>
                    <th className="px-2.5 py-2">Inv No</th>
                    <th className="px-2.5 py-2">Date</th>
                    <th className="px-2.5 py-2 text-right">No of Bales</th>
                    <th className="px-2.5 py-2">Debit Note No</th>
                    <th className="px-2.5 py-2">IW No</th>
                    <th className="px-2.5 py-2">Container No</th>
                    <th className="px-2.5 py-2">IW Tax Inv1</th>
                    <th className="px-2.5 py-2">Date (DD/MM/YYYY)</th>
                    <th className="px-2.5 py-2 text-right">Value</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="px-2.5 py-2">IWNO</th>
                    <th className="px-2.5 py-2">Inv No</th>
                    <th className="px-2.5 py-2">Date</th>
                    <th className="px-2.5 py-2 text-right">No of Bales</th>
                    <th className="px-2.5 py-2">Container No</th>
                    <th className="px-2.5 py-2">Container Inv No</th>
                    <th className="px-2.5 py-2">Date (DD/MM/YYYY)</th>
                    <th className="px-2.5 py-2 text-right">Value</th>
                    <th className="px-2.5 py-2 text-right">Cont Reverse</th>
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]">
                {rows.map((r, idx) => (
                  <tr key={String(r.id)} className="hover:bg-[var(--velora-surface-tint)]">
                    {mode === 'container' && <td className="px-2.5 py-1.5 font-mono font-semibold text-[var(--velora-ocean)]">{String(r.iw_no)}</td>}
                    <td className="px-2.5 py-1.5 font-mono font-semibold">{String(r.inv_no)}</td>
                    <td className="px-2.5 py-1.5 font-mono">{toDisplayDate(String(r.inv_date))}</td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{Number(r.no_of_bales || 0)}</td>
                    {mode === 'iw' && <td className="px-2.5 py-1.5 font-mono">{String(r.debit_note_no || '')}</td>}
                    {mode === 'iw' && <td className="px-2.5 py-1.5 font-mono text-[var(--velora-ocean)]">{String(r.iw_no)}</td>}
                    <td className="px-2.5 py-1.5 font-mono">{String(r.container_no || '')}</td>
                    {mode === 'iw' ? (
                      <>
                        <td className="px-2 py-1"><input className={`${monoInputCls} min-w-[110px]`} value={String(r.iw_tax_inv1 || '')} onChange={(e) => updateCell(idx, 'iw_tax_inv1', e.target.value)} /></td>
                        <td className="px-2 py-1"><input type="date" className={monoInputCls} value={String(r.iw_tax_date || '')} onChange={(e) => updateCell(idx, 'iw_tax_date', e.target.value)} /></td>
                        <td className="px-2 py-1"><NumericInput className={`${monoInputCls} text-right min-w-[90px]`} value={Number(r.iw_value || 0)} onChange={(e) => updateCell(idx, 'iw_value', Number(e.target.value) || 0)} /></td>
                      </>
                    ) : (
                      <>
                        <td className="px-2 py-1"><input className={`${monoInputCls} min-w-[110px]`} value={String(r.container_inv_no || '')} onChange={(e) => updateCell(idx, 'container_inv_no', e.target.value)} /></td>
                        <td className="px-2 py-1"><input type="date" className={monoInputCls} value={String(r.container_inv_date || '')} onChange={(e) => updateCell(idx, 'container_inv_date', e.target.value)} /></td>
                        <td className="px-2 py-1"><NumericInput className={`${monoInputCls} text-right min-w-[90px]`} value={Number(r.container_value || 0)} onChange={(e) => updateCell(idx, 'container_value', Number(e.target.value) || 0)} /></td>
                        <td className="px-2 py-1"><NumericInput className={`${monoInputCls} text-right min-w-[90px]`} value={Number(r.cont_reverse || 0)} onChange={(e) => updateCell(idx, 'cont_reverse', Number(e.target.value) || 0)} /></td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ERPFormSection>
      </div>

      <F11LookupModal
        open={lookupOpen}
        title="IW Entries"
        rows={(lookups?.iw_entries || []) as Array<Record<string, unknown>>}
        columns={[
          { key: 'iw_no', label: 'IW No' },
          { key: 'inv_no', label: 'Inv No' },
          { key: 'container_no', label: 'Container No' },
        ]}
        onSelect={(r) => setIwNo(String(r.iw_no || ''))}
        onClose={() => setLookupOpen(false)}
      />
    </VeloraShellCard>
  );
}

// ============================================================================
// 10. FREIGHT ENTRY
// ============================================================================
interface FreightLine {
  hsn: string;
  desc: string;
  tax_pct: number;
  fix: number;
  value: number;
  cgst: number;
  sgst: number;
  reverse: string;
  reverse_value: number;
}

export function FreightEntryPage() {
  const { notify } = useAuth();
  const [iwNo, setIwNo] = useState('SHM26021044');
  const [iwTaxInvNo, setIwTaxInvNo] = useState('IW/26-27/041');
  const [iwTaxInvDate, setIwTaxInvDate] = useState(new Date().toISOString().slice(0, 10));
  const [noOfCont, setNoOfCont] = useState(2);
  const [lines, setLines] = useState<FreightLine[]>([
    { hsn: '996511', desc: 'Container Haulage Bally Mill to Haldia Port', tax_pct: 18, fix: 0, value: 36000, cgst: 3240, sgst: 3240, reverse: 'No', reverse_value: 0 },
    { hsn: '996719', desc: 'Terminal Handling & THC', tax_pct: 18, fix: 0, value: 13000, cgst: 1170, sgst: 1170, reverse: 'No', reverse_value: 0 },
  ]);
  const [savedList, setSavedList] = useState<Array<Record<string, unknown>>>([]);
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/freight-entries');
    setSavedList(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const totalValue = roundDecimal(lines.reduce((s, l) => s + Number(l.value || 0), 0), 2);
  const totalCgst = roundDecimal(lines.reduce((s, l) => s + Number(l.cgst || 0), 0), 2);
  const totalSgst = roundDecimal(lines.reduce((s, l) => s + Number(l.sgst || 0), 0), 2);
  const totalReverse = roundDecimal(lines.reduce((s, l) => s + Number(l.reverse_value || 0), 0), 2);

  const handleCalculate = () => {
    setLines((prev) =>
      prev.map((l) => {
        const base = Number(l.value || 0) + Number(l.fix || 0);
        const halfTax = roundDecimal((base * Number(l.tax_pct || 0)) / 200, 2);
        const rev = l.reverse === 'Yes' ? roundDecimal((base * Number(l.tax_pct || 0)) / 100, 2) : 0;
        return { ...l, cgst: halfTax, sgst: halfTax, reverse_value: rev };
      })
    );
  };

  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!iwNo.trim() || !iwTaxInvNo.trim()) {
      notify('error', 'IW No and IW Tax Invoice No are required.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/velora/freight-entries', {
        iw_no: iwNo,
        iw_tax_invoice_no: iwTaxInvNo,
        iw_tax_invoice_date: iwTaxInvDate,
        no_of_cont: noOfCont,
        total_value: totalValue,
        total_cgst: totalCgst,
        total_sgst: totalSgst,
        total_reverse_value: totalReverse,
        lines,
      });
      notify('success', `Freight Entry for ${iwNo} saved.`);
      setIsDirty(false);
      await load();
      if (submitMode === 'save_new') {
        setIwNo('');
        setIwTaxInvNo('');
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save Freight Entry.');
    } finally {
      setBusy(false);
    }
  };

  const kpis = useMemo(() => {
    let totVal = 0;
    let totGst = 0;
    let totCont = 0;
    for (const r of savedList) {
      totVal += Number(r.total_value || 0);
      totGst += Number(r.total_cgst || 0) + Number(r.total_sgst || 0);
      totCont += Number(r.no_of_cont || 0);
    }
    return {
      totVal: roundDecimal(totVal, 2),
      totGst: roundDecimal(totGst, 2),
      totCont,
    };
  }, [savedList]);

  const columns: TableColumnDef[] = useMemo(() => [
    { key: 'iw_no', label: 'IW No' },
    { key: 'iw_tax_invoice_no', label: 'IW Tax Invoice No' },
    { key: 'iw_tax_invoice_date', label: 'Date', type: 'date' },
    { key: 'no_of_cont', label: 'Containers', type: 'number', summable: true },
    { key: 'total_value', label: 'Freight Value (₹)', type: 'currency', summable: true },
    { key: 'total_cgst', label: 'CGST (₹)', type: 'currency', summable: true },
    { key: 'total_sgst', label: 'SGST (₹)', type: 'currency', summable: true },
    { key: 'total_reverse_value', label: 'Reverse Charge (₹)', type: 'currency', summable: true },
  ], []);

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="Freight Entry Management"
        subtitle="Manage HSN-wise Inward Waybill freight billing, container haulage, and GST calculations"
        recordCount={savedList.length}
        onNewEntry={() => {
          setIwNo('SHM' + String(Date.now()).slice(-8));
          setIwTaxInvNo('IW/26-27/' + String(savedList.length + 1).padStart(3, '0'));
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New Freight Entry"
        onRefresh={load}
        isRefreshing={busy}
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Entries',
            value: savedList.length,
            subtext: 'Billed IW shipments',
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'Total Freight Value',
            value: formatINR(kpis.totVal),
            subtext: 'Net transport charges',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
          {
            label: 'Total GST (CGST+SGST)',
            value: formatINR(kpis.totGst),
            subtext: 'Input tax credit',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'Containers Handled',
            value: kpis.totCont,
            subtext: 'Haldia & Kolkata port',
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={savedList}
        columns={columns}
        searchable={true}
        exportable={true}
        exportFilename="Freight_Entries"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              setIwNo(String(r.iw_no || ''));
              setIwTaxInvNo(String(r.iw_tax_invoice_no || ''));
              setIwTaxInvDate(String(r.iw_tax_invoice_date || ''));
              setNoOfCont(Number(r.no_of_cont || 1));
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              setIwNo(String(r.iw_no || ''));
              setIwTaxInvNo(String(r.iw_tax_invoice_no || ''));
              setIwTaxInvDate(String(r.iw_tax_invoice_date || ''));
              setNoOfCont(Number(r.no_of_cont || 1));
              setFormMode('edit');
            },
          },
        ]}
      />

      <IntegratedEntryModal
        open={formMode !== null}
        title="Freight Entry"
        subtitle="HSN-wise IW Freight billing with CGST, SGST, Reverse Charge & Calculate."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setIwNo('');
          setIwTaxInvNo('');
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <fieldset disabled={formMode === 'view'} className="space-y-3">
          <ERPFormSection
            stepNumber={1}
            title="IW Freight Header & Container Count"
            subtitle="Inward Waybill reference, freight tax invoice details and container count"
            tone="coral"
            icon={<Truck className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <FieldRow label="IW No" className="md:col-span-4">
                <input
                  className={monoInputCls}
                  value={iwNo}
                  onChange={(e) => {
                    setIsDirty(true);
                    setIwNo(e.target.value);
                  }}
                />
              </FieldRow>
              <FieldRow label="IW Tax Invoice No" className="md:col-span-4">
                <input
                  className={monoInputCls}
                  value={iwTaxInvNo}
                  onChange={(e) => {
                    setIsDirty(true);
                    setIwTaxInvNo(e.target.value);
                  }}
                />
              </FieldRow>
              <FieldRow label="IW Tax Invoice Date" className="md:col-span-2">
                <input
                  type="date"
                  className={monoInputCls}
                  value={iwTaxInvDate}
                  onChange={(e) => {
                    setIsDirty(true);
                    setIwTaxInvDate(e.target.value);
                  }}
                />
              </FieldRow>
              <FieldRow label="No of Cont :" className="md:col-span-2">
                <NumericInput
                  className={monoInputCls}
                  value={noOfCont}
                  onChange={(e) => {
                    setIsDirty(true);
                    setNoOfCont(Number(e.target.value) || 0);
                  }}
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            stepNumber={2}
            title="HSN Freight & GST Breakdown"
            subtitle="SAC/HSN charges, CGST/SGST tax split and reverse charge"
            tone="ocean"
            icon={<Receipt className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
            rightSlot={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsDirty(true);
                    setLines((p) => [...p, { hsn: '996511', desc: '', tax_pct: 18, fix: 0, value: 0, cgst: 0, sgst: 0, reverse: 'No', reverse_value: 0 }]);
                  }}
                  className="velora-btn-outline h-7 px-2.5 text-[11px]"
                >
                  + Add HSN Line
                </button>
                <button
                  type="button"
                  onClick={handleCalculate}
                  className="velora-btn-secondary h-7 px-3 text-[11px]"
                >
                  <Calculator className="w-3 h-3" /> Re-calculate Taxes
                </button>
              </div>
            }
          >
            <div className="border border-[var(--velora-border)] rounded-md overflow-x-auto">
              <table className="workspace-data w-full text-xs text-left">
                <thead className="bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)]">
                  <tr>
                    <th className="px-2 py-2">HSN</th>
                    <th className="px-2 py-2">DESC</th>
                    <th className="px-2 py-2 text-right">Tax (%)</th>
                    <th className="px-2 py-2 text-right">Fix</th>
                    <th className="px-2 py-2 text-right">Value</th>
                    <th className="px-2 py-2 text-right">CGST</th>
                    <th className="px-2 py-2 text-right">SGST</th>
                    <th className="px-2 py-2">Reverse</th>
                    <th className="px-2 py-2 text-right">Reverse Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]">
                  {lines.map((l, idx) => (
                    <tr key={idx}>
                      <td className="px-2 py-1">
                        <input
                          className={`${monoInputCls} w-24`}
                          value={l.hsn}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, hsn: e.target.value } : x)));
                          }}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <input
                          className={`${inputCls} min-w-[200px]`}
                          value={l.desc}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, desc: e.target.value } : x)));
                          }}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <NumericInput
                          className={`${monoInputCls} w-16 text-right`}
                          value={l.tax_pct}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, tax_pct: Number(e.target.value) || 0 } : x)));
                          }}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <NumericInput
                          className={`${monoInputCls} w-20 text-right`}
                          value={l.fix}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, fix: Number(e.target.value) || 0 } : x)));
                          }}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <NumericInput
                          className={`${monoInputCls} w-24 text-right`}
                          value={l.value}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, value: Number(e.target.value) || 0 } : x)));
                          }}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <NumericInput
                          className={`${monoInputCls} w-24 text-right`}
                          value={l.cgst}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, cgst: Number(e.target.value) || 0 } : x)));
                          }}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <NumericInput
                          className={`${monoInputCls} w-24 text-right`}
                          value={l.sgst}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, sgst: Number(e.target.value) || 0 } : x)));
                          }}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <select
                          className={inputCls}
                          value={l.reverse}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, reverse: e.target.value } : x)));
                          }}
                        >
                          <option value="No">No</option>
                          <option value="Yes">Yes</option>
                        </select>
                      </td>
                      <td className="px-2 py-1">
                        <NumericInput
                          className={`${monoInputCls} w-24 text-right`}
                          value={l.reverse_value}
                          onChange={(e) => {
                            setIsDirty(true);
                            setLines((p) => p.map((x, i) => (i === idx ? { ...x, reverse_value: Number(e.target.value) || 0 } : x)));
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ERPFormSection>

          <ERPFinancialSummary
            title="Freight Billing Summary"
            rows={[
              { label: 'Total Freight Value', value: formatINR(totalValue) },
              { label: 'Total CGST', value: formatINR(totalCgst), emphasis: 'ocean' },
              { label: 'Total SGST', value: formatINR(totalSgst), emphasis: 'ocean' },
              { label: 'Total Reverse Value', value: formatINR(totalReverse), emphasis: 'muted' },
            ]}
            totalLabel="Gross Freight + GST"
            totalValue={formatINR(roundDecimal(totalValue + totalCgst + totalSgst, 2))}
          />
        </fieldset>
      </IntegratedEntryModal>
    </div>
  );
}

// ============================================================================
// 11. JC TDS (GSTR7) RECEIVED ENTRY
// ============================================================================
export function JcTdsPage() {
  const { notify } = useAuth();
  const { lookups } = useVeloraLookups();
  const customerGroups = useMemo(
    () =>
      (lookups?.customers || []).map((c) => ({
        name: String(c.name || ''),
        code: String(c.code || ''),
        gstn: String(c.gstin || ''),
      })),
    [lookups?.customers]
  );
  const [filterYear, setFilterYear] = useState(new Date().getFullYear());
  const [filterMonth, setFilterMonth] = useState('');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const blank = () => ({
    id: '',
    group_name: '',
    group_code: '',
    gstn_no: '',
    tds_year: 2026,
    tds_month: 11,
    last_date_of_month: '2026-11-30',
    taxable_value: 0,
    tds_cgst: 0,
    tds_sgst: 0,
    tds_igst: 0,
    total_amount: 0,
  });
  const [form, setForm] = useState(blank);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/jc-tds', {
      year: filterYear,
      month: filterMonth || undefined,
    });
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!form.group_name || !form.gstn_no) {
      notify('error', 'Select a GST Group and GSTN No.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/velora/jc-tds', form);
      notify('success', `JC TDS (GSTR7) entry saved for ${form.group_name}.`);
      setIsDirty(false);
      await load();
      if (submitMode === 'save_new') {
        setForm(blank());
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save TDS entry.');
    } finally {
      setBusy(false);
    }
  };

  const kpis = useMemo(() => {
    let totTaxable = 0;
    let totCgst = 0;
    let totSgst = 0;
    let totIgst = 0;
    let totAmt = 0;
    for (const r of rows) {
      totTaxable += Number(r.taxable_value || 0);
      totCgst += Number(r.tds_cgst || 0);
      totSgst += Number(r.tds_sgst || 0);
      totIgst += Number(r.tds_igst || 0);
      totAmt += Number(r.total_amount || 0);
    }
    return {
      totTaxable: roundDecimal(totTaxable, 2),
      totCgst: roundDecimal(totCgst, 2),
      totSgst: roundDecimal(totSgst, 2),
      totIgst: roundDecimal(totIgst, 2),
      totAmt: roundDecimal(totAmt, 2),
    };
  }, [rows]);

  const columns: TableColumnDef[] = useMemo(() => [
    { key: 'last_date_of_month', label: 'Month Last Dt', type: 'date' },
    { key: 'gstn_no', label: 'GSTN' },
    { key: 'group_name', label: 'GST Group Name' },
    { key: 'taxable_value', label: 'Taxable Value (₹)', type: 'currency', summable: true },
    { key: 'tds_cgst', label: 'TDS CGST (₹)', type: 'currency', summable: true },
    { key: 'tds_sgst', label: 'TDS SGST (₹)', type: 'currency', summable: true },
    { key: 'tds_igst', label: 'TDS IGST (₹)', type: 'currency', summable: true },
    { key: 'total_amount', label: 'Total Amount (₹)', type: 'currency', summable: true },
  ], []);

  const populateForm = (r: Record<string, unknown>) => {
    setForm({
      id: String(r.id),
      group_name: String(r.group_name),
      group_code: String(r.group_code),
      gstn_no: String(r.gstn_no),
      tds_year: Number(r.tds_year),
      tds_month: Number(r.tds_month),
      last_date_of_month: String(r.last_date_of_month),
      taxable_value: Number(r.taxable_value),
      tds_cgst: Number(r.tds_cgst),
      tds_sgst: Number(r.tds_sgst),
      tds_igst: Number(r.tds_igst),
      total_amount: Number(r.total_amount),
    });
    setIsDirty(false);
  };

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="JC TDS (GSTR7) Received Management"
        subtitle="Manage monthly Government GST TDS (GSTR-7) credit entries, agency deductions, and credits"
        recordCount={rows.length}
        onNewEntry={() => {
          setForm(blank());
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New JC TDS Entry"
        onRefresh={load}
        isRefreshing={busy}
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Entries',
            value: rows.length,
            subtext: 'Monthly GSTR7 filings',
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'Taxable Turnover',
            value: formatINR(kpis.totTaxable),
            subtext: 'Subject to TDS deduction',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
          {
            label: 'Total TDS Received',
            value: formatINR(kpis.totAmt),
            subtext: '2% statutory deduction',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'CGST + SGST Split',
            value: formatINR(kpis.totCgst + kpis.totSgst),
            subtext: 'Intra-state credit',
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={rows}
        columns={columns}
        searchable={true}
        exportable={true}
        exportFilename="JC_TDS_GSTR7"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateForm(r);
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateForm(r);
              setFormMode('edit');
            },
          },
        ]}
      />

      <IntegratedEntryModal
        open={formMode !== null}
        title="JC TDS (GSTR7) Received Entry"
        subtitle="Monthly Government GST TDS (GSTR-7) credit entry by GST Group, GSTN, Year & Month."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setForm(blank());
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <fieldset disabled={formMode === 'view'} className="space-y-3">
          <ERPFormSection
            stepNumber={1}
            title="GST Group & Period"
            subtitle="Deducting agency GST group, GSTIN, and GSTR-7 filing period"
            tone="coral"
            icon={<ShieldCheck className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <FieldRow label="Group Name" className="md:col-span-6">
                <input
                  list="jc-tds-customer-groups"
                  className={inputCls}
                  value={form.group_name}
                  placeholder="Enter or pick Government agency / buyer..."
                  onChange={(e) => {
                    const g = customerGroups.find((x) => x.name === e.target.value);
                    setIsDirty(true);
                    setForm({
                      ...form,
                      group_name: e.target.value,
                      group_code: g?.code || form.group_code,
                      gstn_no: g?.gstn || form.gstn_no,
                    });
                  }}
                />
                <datalist id="jc-tds-customer-groups">
                  {customerGroups.map((g) => (
                    <option key={g.code || g.name} value={g.name} />
                  ))}
                </datalist>
              </FieldRow>
              <FieldRow label="Group Code" className="md:col-span-3">
                <input
                  className={monoInputCls}
                  value={form.group_code}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, group_code: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="GSTN No" className="md:col-span-3">
                <input
                  className={monoInputCls}
                  value={form.gstn_no}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, gstn_no: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="Year" className="md:col-span-4">
                <NumericInput
                  className={monoInputCls}
                  value={form.tds_year}
                  onChange={(e) => {
                    const y = Number(e.target.value) || 2026;
                    setIsDirty(true);
                    setForm({ ...form, tds_year: y, last_date_of_month: lastDayOfMonthIso(y, form.tds_month) });
                  }}
                />
              </FieldRow>
              <FieldRow label="Month" className="md:col-span-4">
                <select
                  className={inputCls}
                  value={form.tds_month}
                  onChange={(e) => {
                    const m = Number(e.target.value) || 1;
                    setIsDirty(true);
                    setForm({ ...form, tds_month: m, last_date_of_month: lastDayOfMonthIso(form.tds_year, m) });
                  }}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      {new Date(2026, m - 1, 1).toLocaleString('en-IN', { month: 'long' })}
                    </option>
                  ))}
                </select>
              </FieldRow>
              <FieldRow label="Last Date of Month" className="md:col-span-4">
                <input readOnly className={readOnlyInputCls} value={toDisplayDate(form.last_date_of_month)} />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            stepNumber={2}
            title="GSTR-7 TDS Deductions"
            subtitle="Taxable base and CGST / SGST / IGST TDS credit amounts"
            tone="ocean"
            icon={<Receipt className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <FieldRow label="Taxable Value (Rs.)" className="md:col-span-3">
                <NumericInput
                  step="0.01"
                  className={monoInputCls}
                  value={form.taxable_value}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, taxable_value: Number(e.target.value) || 0 });
                  }}
                />
              </FieldRow>
              <FieldRow label="TDS on CGST (Rs.)" className="md:col-span-3">
                <NumericInput
                  step="0.01"
                  className={monoInputCls}
                  value={form.tds_cgst}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setIsDirty(true);
                    setForm({ ...form, tds_cgst: v, total_amount: roundDecimal(v + form.tds_sgst + form.tds_igst, 2) });
                  }}
                />
              </FieldRow>
              <FieldRow label="TDS on SGST (Rs.)" className="md:col-span-3">
                <NumericInput
                  step="0.01"
                  className={monoInputCls}
                  value={form.tds_sgst}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setIsDirty(true);
                    setForm({ ...form, tds_sgst: v, total_amount: roundDecimal(form.tds_cgst + v + form.tds_igst, 2) });
                  }}
                />
              </FieldRow>
              <FieldRow label="TDS on IGST (Rs.)" className="md:col-span-3">
                <NumericInput
                  step="0.01"
                  className={monoInputCls}
                  value={form.tds_igst}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setIsDirty(true);
                    setForm({ ...form, tds_igst: v, total_amount: roundDecimal(form.tds_cgst + form.tds_sgst + v, 2) });
                  }}
                />
              </FieldRow>
              <FieldRow label="Total TDS Amount (Rs.)" className="md:col-span-4">
                <NumericInput
                  step="0.01"
                  className={calcInputCls}
                  value={form.total_amount}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, total_amount: Number(e.target.value) || 0 });
                  }}
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFinancialSummary
            title="GSTR-7 TDS Credit Summary"
            rows={[
              { label: 'Taxable Base', value: formatINR(form.taxable_value) },
              { label: 'TDS CGST', value: formatINR(form.tds_cgst), emphasis: 'ocean' },
              { label: 'TDS SGST', value: formatINR(form.tds_sgst), emphasis: 'ocean' },
              { label: 'TDS IGST', value: formatINR(form.tds_igst), emphasis: 'coral' },
            ]}
            totalLabel="Total TDS Credited"
            totalValue={formatINR(form.total_amount)}
          />
        </fieldset>
      </IntegratedEntryModal>
    </div>
  );
}

// ============================================================================
// 12. EXPORT ARN NO ENTRY
// ============================================================================
export function ExportArnPage() {
  const { notify } = useAuth();
  const [rows, setRows] = useState<Array<{ id: string; arn_no: string; effective_date: string }>>([]);
  const [editId, setEditId] = useState('');
  const [arnNo, setArnNo] = useState('');
  const [effDate, setEffDate] = useState('');
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<{ id: string; arn_no: string; effective_date: string }> }>('/velora/export-arns');
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!arnNo.trim() || !effDate.trim()) {
      notify('error', 'ARN No and Effective Date are required.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/velora/export-arns', { id: editId || undefined, arn_no: arnNo.trim(), effective_date: effDate });
      notify('success', `ARN ${arnNo.trim().toUpperCase()} saved.`);
      setIsDirty(false);
      await load();
      if (submitMode === 'save_new') {
        setEditId('');
        setArnNo('');
        setEffDate('');
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save ARN.');
    } finally {
      setBusy(false);
    }
  };

  const columns: TableColumnDef[] = useMemo(() => [
    { key: 'arn_no', label: 'ARN NO' },
    { key: 'effective_date', label: 'Effective Date', type: 'date' },
    {
      key: 'status',
      label: 'Status',
      render: () => <ErpBadge tone="success">Active LUT</ErpBadge>,
    },
  ], []);

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="Export ARN Management"
        subtitle="Manage Export LUT / Application Reference Number (ARN) registration and statutory validity dates"
        recordCount={rows.length}
        onNewEntry={() => {
          setEditId('');
          setArnNo('');
          setEffDate(new Date().toISOString().slice(0, 10));
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New ARN Entry"
        onRefresh={load}
        isRefreshing={busy}
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Registered ARNs',
            value: rows.length,
            subtext: 'Export LUT filings',
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'Active Validity',
            value: rows.length > 0 ? 'Active' : 'None',
            subtext: 'FY 2026-2027 LUT Bond',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'Compliance Scope',
            value: 'Zero-Rated GST',
            subtext: 'Without payment of IGST',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
          {
            label: 'Current ARN',
            value: rows[0]?.arn_no ? String(rows[0].arn_no).slice(0, 10) + '...' : '—',
            subtext: 'Primary export reference',
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={rows}
        columns={columns}
        searchable={true}
        exportable={true}
        exportFilename="Export_ARNs"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              setEditId(String(r.id));
              setArnNo(String(r.arn_no));
              setEffDate(String(r.effective_date));
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              setEditId(String(r.id));
              setArnNo(String(r.arn_no));
              setEffDate(String(r.effective_date));
              setFormMode('edit');
            },
          },
        ]}
      />

      <IntegratedEntryModal
        open={formMode !== null}
        title="ARN NO Entry"
        subtitle="Export LUT / Application Reference Number (ARN) register and effective validity dates."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setEditId('');
          setArnNo('');
          setEffDate('');
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <fieldset disabled={formMode === 'view'} className="space-y-3">
          <ERPFormSection
            stepNumber={1}
            title="Export LUT ARN Registration"
            subtitle="Statutory GST Letter of Undertaking reference and effective date"
            tone="ocean"
            icon={<ShieldCheck className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <FieldRow label="ARN No" required className="md:col-span-7">
                <input
                  className={monoInputCls}
                  value={arnNo}
                  onChange={(e) => {
                    setIsDirty(true);
                    setArnNo(e.target.value);
                  }}
                  placeholder="e.g. AD190326009213D"
                />
              </FieldRow>
              <FieldRow label="Effective Date" required className="md:col-span-5">
                <input
                  type="date"
                  className={monoInputCls}
                  value={effDate}
                  onChange={(e) => {
                    setIsDirty(true);
                    setEffDate(e.target.value);
                  }}
                />
              </FieldRow>
            </div>
          </ERPFormSection>
        </fieldset>
      </IntegratedEntryModal>
    </div>
  );
}

// ============================================================================
// 13. PACK STOCK ENTRY
// ============================================================================
export function PackStockEntryPage() {
  const { notify } = useAuth();
  const { lookups, error: lookupsError, reload: reloadLookups } = useVeloraLookups();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState(false);
  const [lookupModal, setLookupModal] = useState<LookupSpec>(null);

  const blank = () => ({
    id: '',
    stock_date: new Date().toISOString().slice(0, 10),
    quality_group: 'Sacking',
    product_id: '',
    quality_name: '',
    packing_code: '',
    packing_name: '',
    unit_qty: 0,
    unit_uom: 'Bales',
    gross_weight_mt: 0,
    pack_sheet_weight_mt: 0,
    quantity_myp: 0,
    qty_myp_uom: 'M.Ton',
  });
  const [form, setForm] = useState(blank);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/pack-stock');
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.quality_name.trim()) {
      notify('error', 'Select Quality (F11) before saving.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/velora/pack-stock', form);
      notify('success', 'Pack Stock entry saved.');
      setForm(blank());
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save Pack Stock.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <VeloraShellCard
        title="Pack Stock Entry"
        subtitle="Daily packed finished goods stock entry by Quality Group, Quality (F11), Packing (F11), Gross & Pack Sheet Weight."
      >
        <form onSubmit={handleSave} className="space-y-3">
          <ERPFormSection
            stepNumber={1}
            title="Quality & Packing Specification"
            subtitle="Stock date, quality group, product (F11) and packing style (F11)"
            tone="coral"
            icon={<Package className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <FieldRow label="Stock Date" className="md:col-span-3">
                <input type="date" className={monoInputCls} value={form.stock_date} onChange={(e) => setForm({ ...form, stock_date: e.target.value })} />
              </FieldRow>
              <FieldRow label="Quality Group" className="md:col-span-3">
                <select className={inputCls} value={form.quality_group} onChange={(e) => setForm({ ...form, quality_group: e.target.value })}>
                  <option value="Sacking">Sacking</option>
                  <option value="Hessian">Hessian</option>
                  <option value="Jute Yarn">Jute Yarn</option>
                  <option value="Raw Jute">Raw Jute</option>
                </select>
              </FieldRow>
              <FieldRow label="Quality" required className="md:col-span-6">
                <F11TriggerInput
                  value={form.quality_name}
                  onChange={(v) => setForm({ ...form, quality_name: v })}
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Jute Quality / Product Master',
                      rows: ((lookups?.qualities?.length ? lookups.qualities : lookups?.products) || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Quality ID' },
                        { key: 'name', label: 'Quality Name' },
                        { key: 'category', label: 'Group' },
                      ],
                      onSelect: (r) => setForm({ ...form, product_id: String(r.id), quality_name: String(r.name), quality_group: String(r.category || 'Sacking') }),
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Packing" className="md:col-span-6">
                <F11TriggerInput
                  value={form.packing_name}
                  onChange={(v) => setForm({ ...form, packing_name: v })}
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Packing Master',
                      rows: (lookups?.packaging_types || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Packing Name' },
                        { key: 'uom', label: 'UOM' },
                        { key: 'qty', label: 'Qty / Bale' },
                      ],
                      onSelect: (r) => setForm({ ...form, packing_code: String(r.code), packing_name: String(r.packing || r.name) }),
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Unit" className="md:col-span-6">
                <div className="flex gap-1.5 min-w-0">
                  <NumericInput className={`${monoInputCls} flex-1 min-w-0`} value={form.unit_qty} onChange={(e) => setForm({ ...form, unit_qty: Number(e.target.value) || 0 })} />
                  <select className={`${inputCls} w-[104px] shrink-0`} value={form.unit_uom} onChange={(e) => setForm({ ...form, unit_uom: e.target.value })}>
                    <option value="Bales">Bales</option>
                    <option value="Rolls">Rolls</option>
                    <option value="Bags">Bags</option>
                  </select>
                </div>
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            stepNumber={2}
            title="Weight & MYP Output Measurement"
            subtitle="Gross weight, pack sheet deduction & net packed tonnage"
            tone="ocean"
            icon={<Scale className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
            rightSlot={
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setForm(blank())} className="velora-btn-outline h-8 px-3 text-xs">
                  Clear
                </button>
                <button type="submit" disabled={busy} className="velora-btn-primary h-8 px-4 text-xs disabled:opacity-50">
                  <Save className="w-3.5 h-3.5" /> Save Entry
                </button>
              </div>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <FieldRow label="Gross Weight (in M.Ton)" className="md:col-span-4">
                <NumericInput
                  step="0.001"
                  className={monoInputCls}
                  value={form.gross_weight_mt}
                  onChange={(e) => {
                    const g = Number(e.target.value) || 0;
                    setForm({ ...form, gross_weight_mt: g, quantity_myp: roundDecimal(g - form.pack_sheet_weight_mt, 3) });
                  }}
                />
              </FieldRow>
              <FieldRow label="Pack Sheet Weight (in M.Ton)" className="md:col-span-4">
                <NumericInput
                  step="0.001"
                  className={monoInputCls}
                  value={form.pack_sheet_weight_mt}
                  onChange={(e) => {
                    const p = Number(e.target.value) || 0;
                    setForm({ ...form, pack_sheet_weight_mt: p, quantity_myp: roundDecimal(form.gross_weight_mt - p, 3) });
                  }}
                />
              </FieldRow>
              <FieldRow label="Quantity (MYP)" className="md:col-span-4">
                <div className="flex gap-1.5 min-w-0">
                  <NumericInput step="0.001" className={`${calcInputCls} flex-1 min-w-0`} value={form.quantity_myp} onChange={(e) => setForm({ ...form, quantity_myp: Number(e.target.value) || 0 })} />
                  <input className={`${inputCls} w-[92px] shrink-0`} value={form.qty_myp_uom} onChange={(e) => setForm({ ...form, qty_myp_uom: e.target.value })} />
                </div>
              </FieldRow>
            </div>
          </ERPFormSection>
        </form>

        <div className="mt-4">
          <ERPFormSection
            stepNumber={3}
            title="Pack Stock Register"
            subtitle={`${rows.length} daily packed stock batch(es)`}
            tone="slate"
            icon={<Layers className="w-3.5 h-3.5 text-[var(--velora-ink-muted)]" />}
          >
            <div className="border border-[var(--velora-border)] rounded-md overflow-x-auto">
              <table className="workspace-data w-full text-xs text-left">
                <thead className="bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)]">
                  <tr>
                    <th className="px-3 py-2">Stock Date</th>
                    <th className="px-3 py-2">Quality Group</th>
                    <th className="px-3 py-2">Quality</th>
                    <th className="px-3 py-2">Packing</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2">UOM</th>
                    <th className="px-3 py-2 text-right">Gross WT</th>
                    <th className="px-3 py-2 text-right">Pack Sheet WT</th>
                    <th className="px-3 py-2">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]">
                  {rows.map((r) => (
                    <tr key={String(r.id)} className="hover:bg-[var(--velora-surface-tint)]">
                      <td className="px-3 py-1.5 font-mono">{toDisplayDate(String(r.stock_date))}</td>
                      <td className="px-3 py-1.5">{String(r.quality_group)}</td>
                      <td className="px-3 py-1.5">{String(r.quality_name)}</td>
                      <td className="px-3 py-1.5">{String(r.packing_name || '—')}</td>
                      <td className="px-3 py-1.5 text-right font-mono tabular-nums">{Number(r.unit_qty || 0)}</td>
                      <td className="px-3 py-1.5">{String(r.unit_uom)}</td>
                      <td className="px-3 py-1.5 text-right font-mono tabular-nums">{Number(r.gross_weight_mt || 0).toFixed(3)}</td>
                      <td className="px-3 py-1.5 text-right font-mono tabular-nums">{Number(r.pack_sheet_weight_mt || 0).toFixed(3)}</td>
                      <td className="px-3 py-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              id: String(r.id),
                              stock_date: String(r.stock_date),
                              quality_group: String(r.quality_group),
                              product_id: String(r.product_id || ''),
                              quality_name: String(r.quality_name),
                              packing_code: String(r.packing_code || ''),
                              packing_name: String(r.packing_name || ''),
                              unit_qty: Number(r.unit_qty || 0),
                              unit_uom: String(r.unit_uom || 'Bales'),
                              gross_weight_mt: Number(r.gross_weight_mt || 0),
                              pack_sheet_weight_mt: Number(r.pack_sheet_weight_mt || 0),
                              quantity_myp: Number(r.quantity_myp || 0),
                              qty_myp_uom: String(r.qty_myp_uom || 'M.Ton'),
                            })
                          }
                          className="text-[var(--velora-ocean)] hover:underline font-semibold"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ERPFormSection>
        </div>
      </VeloraShellCard>

      <F11LookupModal
        open={Boolean(lookupModal)}
        title={lookupModal?.title || ''}
        rows={lookupModal?.rows || []}
        columns={lookupModal?.columns || []}
        error={lookupsError}
        onRetry={() => void reloadLookups()}
        onSelect={(r) => lookupModal?.onSelect(r)}
        onClose={() => setLookupModal(null)}
      />
    </div>
  );
}
