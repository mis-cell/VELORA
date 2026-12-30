import {
  GOVERNMENT_COLOUR_CODES,
  GST_STATE_CODES,
  PACKING_UNITS,
  TAX_INVOICE_QUANTITY_UNITS,
  proformaGoodsFields,
  invoiceDispatchFields,
  readProformaDetails,
  readInvoiceDispatchDetails,
  type InvoiceDispatchDetails,
  type ProformaDetails,
  type ProformaDetailField,
} from '../../shared/proformaDetails';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calculator,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Edit,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  Package,
  Scale,
  Trash2,
  TrendingUp,
  Truck,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiPut } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatINR, roundDecimal } from '../../shared/formatters';
import {
  buildClassifiedUnitSets,
  computeDefaultPShtMt,
  computeNetWeightFromQualityBales,
  computeQualityWeightPerBaleMt,
  computeRollsBalesPricing,
  computeTaxInvoiceBrandingPrice,
  computeTaxInvoiceFobValue,
  computeTaxInvoiceGstSplit,
  computeTaxInvoiceHandlingCharge,
  computeTaxInvoiceMaterialValuation,
  computeTaxInvoiceTaxableAmount,
  extractQualityGmsPerMtr,
  isBaleUnit,
  isKgQuantityUnit,
  isRollsUnit,
  normalizeBuyerStateCode,
  normalizeRateBasis,
  resolveTaxInvoiceQualityType,
  type QualityCalculationType,
  type RateBasis,
} from '../../shared/uomCalculations';
import { DashboardHeader } from '../../components/DashboardHeader';
import { DashboardKpis } from '../../components/DashboardKpis';
import { EnterpriseTable, type TableColumnDef } from '../../components/EnterpriseTable';
import { IntegratedEntryModal } from '../../components/IntegratedEntryModal';
import {
  ERPFinancialSummary,
  ERPFormSection,
  ERPSectionNav,
  ErpBadge,
} from '../../components/ErpFormPrimitives';
import { NumericInput } from '../../components/NumericInput';
import {
  F11LookupModal,
  F11TriggerInput,
  FieldRow,
  calcInputCls,
  inputCls,
  monoInputCls,
  useVeloraLookups,
  type LookupColumn,
} from './VeloraShared';

interface VeloraPageProps {
  onNavigate: (route: string) => void;
}

type LookupSpec = {
  title: string;
  rows: Array<Record<string, unknown>>;
  columns: LookupColumn[];
  onSelect: (row: Record<string, unknown>) => void;
} | null;

// ============================================================================
// 1. SALES ALLOCATION ENTRY (G/26-27/XXXXX)
// ============================================================================
export function SalesAllocationPage({ onNavigate }: VeloraPageProps) {
  const { notify, can } = useAuth();
  const { lookups, error: lookupsError, reload: reloadLookups } = useVeloraLookups();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [nextNo, setNextNo] = useState('G/26-27/00293');
  const [idx, setIdx] = useState<number>(-1);
  const [busy, setBusy] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Record<string, unknown> | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [lookupModal, setLookupModal] = useState<LookupSpec>(null);

  const blankForm = (allocNo: string) => ({
    id: '',
    allocation_no: allocNo,
    allocation_date: new Date().toISOString().slice(0, 10),
    sale_type: 'Local',
    broker_id: '',
    broker_name: '',
    customer_id: '',
    buyer_name: '',
    product_id: '',
    buyer_quality: '',
    packing_not_decided: false,
    packing_id: '',
    packing_code: '',
    packing_name: '',
    buyer_description: '',
    mill_advice: '',
    mill_packing: '',
    quantity: 0,
    quantity_uom: 'Bales',
    manual_entry: false,
    converted_qty: 0,
    converted_uom: 'M.Ton',
    weight_mt: 0,
    basic_price: 0,
    basic_price_uom: 'M.Ton',
    actual_price: 0,
    per_100_uom: 'Per 100',
    rate_per_mt: 0,
    remarks: '',
    due_date: '',
    delete_reason: '',
    authorised_by_ho: false,
  });

  const [form, setForm] = useState(() => blankForm('G/26-27/00293'));

  const loadData = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>>; nextNo: string }>('/velora/allocations');
    setRows(res.rows || []);
    setNextNo(res.nextNo || 'G/26-27/00293');
    if (idx === -1) {
      setForm(blankForm(res.nextNo || 'G/26-27/00293'));
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const populateRecord = (r: Record<string, unknown>, newIdx: number) => {
    setIdx(newIdx);
    setForm({
      id: String(r.id || ''),
      allocation_no: String(r.allocation_no || ''),
      allocation_date: String(r.allocation_date || ''),
      sale_type: String(r.sale_type || 'Local'),
      broker_id: String(r.broker_id || ''),
      broker_name: String(r.broker_name || ''),
      customer_id: String(r.customer_id || ''),
      buyer_name: String(r.buyer_name || ''),
      product_id: String(r.product_id || ''),
      buyer_quality: String(r.buyer_quality || ''),
      packing_not_decided: Boolean(r.packing_not_decided),
      packing_id: String(r.packing_id || ''),
      packing_code: String(r.packing_code || ''),
      packing_name: String(r.packing_name || ''),
      buyer_description: String(r.buyer_description || ''),
      mill_advice: String(r.mill_advice || ''),
      mill_packing: String(r.mill_packing || ''),
      quantity: Number(r.quantity || 0),
      quantity_uom: String(r.quantity_uom || 'Bales'),
      manual_entry: Boolean(r.manual_entry),
      converted_qty: Number(r.converted_qty || 0),
      converted_uom: String(r.converted_uom || 'M.Ton'),
      weight_mt: Number(r.weight_mt || 0),
      basic_price: Number(r.basic_price || 0),
      basic_price_uom: String(r.basic_price_uom || 'M.Ton'),
      actual_price: Number(r.actual_price || 0),
      per_100_uom: String(r.per_100_uom || 'Per 100'),
      rate_per_mt: Number(r.rate_per_mt || 0),
      remarks: String(r.remarks || ''),
      due_date: String(r.due_date || ''),
      delete_reason: String(r.delete_reason || ''),
      authorised_by_ho: Boolean(r.authorised_by_ho),
    });
    setIsDirty(false);
  };

  const resolveAllocGmsPerMtr = (next: typeof form): number => {
    const qList = (lookups?.qualities?.length ? lookups.qualities : lookups?.products) || [];
    const qMatch = qList.find(
      (q) =>
        (next.product_id && String(q.id) === String(next.product_id)) ||
        (next.buyer_quality && String(q.name || '').trim().toLowerCase() === next.buyer_quality.trim().toLowerCase())
    ) as Record<string, unknown> | undefined;
    const pMatch = lookups?.products.find((p) => next.product_id && String(p.id) === String(next.product_id)) as
      | Record<string, unknown>
      | undefined;
    return extractQualityGmsPerMtr(next.buyer_quality || qMatch?.name || pMatch?.name, qMatch || pMatch || null);
  };

  const recalcIfAuto = (
    next: typeof form,
    opts?: {
      uomChanged?: boolean;
      editedField?: 'basic' | 'rate' | 'actual' | 'qty' | 'quality' | 'packing';
    }
  ) => {
    if (next.manual_entry) return next;

    // Disable automatic calculation for Actual packing
    if (next.packing_name?.trim() === 'Actual') return next;

    const isRolls = isRollsUnit(next.quantity_uom);
    const isBales = isBaleUnit(next.quantity_uom);

    if (isRolls || isBales) {
      const defaultPacking = isRolls ? 'Actual' : '1000Mtr';

      const shouldResetPacking =
        !next.packing_not_decided &&
        (opts?.uomChanged || !next.packing_name.trim());

      const packingName = shouldResetPacking ? defaultPacking : next.packing_name;
      const millPacking = shouldResetPacking ? defaultPacking : next.mill_packing;

      const gmsPerMtr = resolveAllocGmsPerMtr(next);

      const effectiveRatePerMt =
        opts?.editedField === 'basic'
          ? next.basic_price
          : next.rate_per_mt || next.basic_price;

      const pricing = computeRollsBalesPricing({
        quantity: next.quantity,
        uom: next.quantity_uom,
        gmsPerMtr,
        packingName: next.packing_not_decided ? '' : packingName,
        actualPrice: next.actual_price,
        ratePerMt: effectiveRatePerMt,
        actualPriceDecimals: 2,
      });

      if (pricing) {
        return {
          ...next,
          packing_id: shouldResetPacking && opts?.uomChanged ? '' : next.packing_id,
          packing_code: shouldResetPacking && opts?.uomChanged ? '' : next.packing_code,
          packing_name: packingName,
          mill_packing: millPacking,
          converted_qty: pricing.convertedMeters,
          converted_uom: 'Metres',
          weight_mt: pricing.weightMt,
          basic_price: pricing.basicPrice,
          basic_price_uom: 'M.Ton',
          actual_price: pricing.actualPrice,
          per_100_uom: 'Metres',
          rate_per_mt: pricing.ratePerMt,
        };
      }
    }

    const pkgKg =
      lookups?.packaging_types.find(
        (p) => p.code === next.packing_code || p.id === next.packing_id
      )?.standard_bale_weight_kg ||
      lookups?.products.find((p) => p.id === next.product_id)?.kg_per_secondary_unit ||
      290;

    const wtMt =
      next.quantity_uom === 'M.Ton'
        ? next.quantity
        : roundDecimal((next.quantity * pkgKg) / 1000, 3);

    const rateMt =
      next.basic_price_uom === 'M.Ton'
        ? next.basic_price
        : roundDecimal(next.basic_price * 20, 2);

    const actPrice =
      next.per_100_uom === 'Per 100'
        ? roundDecimal(rateMt / 20, 2)
        : rateMt;

    return {
      ...next,
      weight_mt: wtMt,
      converted_qty: wtMt,
      rate_per_mt: rateMt,
      actual_price: actPrice,
    };
  };

  const allocTotalValue = useMemo(() => {
    if (isRollsUnit(form.quantity_uom) || isBaleUnit(form.quantity_uom)) {
      const gmsPerMtr = resolveAllocGmsPerMtr(form);
      const pricing = computeRollsBalesPricing({
        quantity: form.quantity,
        uom: form.quantity_uom,
        gmsPerMtr,
        packingName: form.packing_not_decided ? '' : form.packing_name,
        actualPrice: form.actual_price,
        ratePerMt: form.rate_per_mt || form.basic_price,
        actualPriceDecimals: 2,
      });
      if (pricing) return pricing.totalValue;
    }
    return roundDecimal(Number(form.weight_mt || 0) * Number(form.rate_per_mt || 0), 2);
  }, [form, lookups]);

  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!form.buyer_name.trim() || !form.buyer_quality.trim()) {
      notify('error', 'Buyer/Party Name and Buyer Quality are required.');
      return;
    }
    setBusy(true);
    try {
      if (form.id) {
        await apiPut(`/velora/allocations/${form.id}`, form);
        notify('success', `Allocation ${form.allocation_no} updated.`);
      } else {
        const created = await apiPost<Record<string, unknown>>('/velora/allocations', form);
        notify('success', `Allocation ${String(created.allocation_no)} saved.`);
      }
      setIsDirty(false);
      await loadData();
      await reloadLookups();
      if (submitMode === 'save_new') {
        setForm(blankForm(nextNo));
        setIdx(-1);
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save allocation.');
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete?.id) return;
    setBusy(true);
    try {
      await apiDelete(`/velora/allocations/${confirmDelete.id}`);
      notify('success', `Allocation ${String(confirmDelete.allocation_no)} deleted.`);
      setConfirmDelete(null);
      setDeleteReason('');
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete allocation.');
    } finally {
      setBusy(false);
    }
  };

  const kpis = useMemo(() => {
    let totalWt = 0;
    let localCnt = 0;
    let govtCnt = 0;
    let expCnt = 0;
    let authCnt = 0;
    for (const r of rows) {
      totalWt += Number(r.weight_mt || 0);
      const st = String(r.sale_type || '').toLowerCase();
      if (st.includes('local')) localCnt++;
      else if (st.includes('govt') || st.includes('government')) govtCnt++;
      else if (st.includes('export')) expCnt++;
      if (r.authorised_by_ho) authCnt++;
    }
    return {
      totalWt: roundDecimal(totalWt, 3),
      localCnt,
      govtCnt,
      expCnt,
      authCnt,
    };
  }, [rows]);

  const allocationColumns: TableColumnDef[] = useMemo(() => [
    { key: 'allocation_no', label: 'Allocation No.' },
    { key: 'allocation_date', label: 'Date', type: 'date' },
    { key: 'sale_type', label: 'Sale Type', type: 'status' },
    { key: 'buyer_name', label: 'Buyer / Party' },
    { key: 'broker_name', label: 'Broker' },
    { key: 'buyer_quality', label: "Buyer's Quality" },
    {
      key: 'quantity',
      label: 'Quantity',
      type: 'number',
      summable: true,
      render: (r) => (
        <span className="font-mono tabular-nums">
          {Number(r.quantity || 0)} {String(r.quantity_uom || '')}
        </span>
      ),
    },
    { key: 'weight_mt', label: 'Weight (MT)', type: 'number', summable: true },
    { key: 'rate_per_mt', label: 'Rate/MT', type: 'currency' },
    {
      key: 'authorised_by_ho',
      label: 'HO Auth',
      render: (r) => (
        <ErpBadge tone={r.authorised_by_ho ? 'success' : 'neutral'}>
          {r.authorised_by_ho ? 'Yes' : 'No'}
        </ErpBadge>
      ),
    },
  ], []);

  const canAdd = can('VELORA_ALLOCATION', 'add');
  const canEdit = can('VELORA_ALLOCATION', 'edit');
  const canDelete = can('VELORA_ALLOCATION', 'delete');

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="Sales Allocation Management"
        subtitle="Manage and allocate finished goods sales orders, buyer qualities, and HO authorizations"
        recordCount={rows.length}
        onNewEntry={() => {
          setIdx(-1);
          setForm(blankForm(nextNo));
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New Sales Allocation"
        onRefresh={loadData}
        isRefreshing={busy}
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Allocations',
            value: rows.length,
            subtext: `${kpis.authCnt} HO Authorised`,
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'Total Weight',
            value: `${kpis.totalWt.toLocaleString('en-IN', { minimumFractionDigits: 3 })} MT`,
            subtext: 'Allocated volume',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
          {
            label: 'Local Sales',
            value: kpis.localCnt,
            subtext: 'Domestic buyer allocations',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'Export & Govt',
            value: kpis.expCnt + kpis.govtCnt,
            subtext: `${kpis.expCnt} Export / ${kpis.govtCnt} Govt`,
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={rows}
        columns={allocationColumns}
        searchable={true}
        exportable={true}
        exportFilename="Sales_Allocations"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateRecord(r, rows.findIndex((x) => x.id === r.id));
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateRecord(r, rows.findIndex((x) => x.id === r.id));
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
        title="Sales Allocation Entry"
        subtitle="Exact field sequence for Bally Jute Sales Allocation (G/26-27/...) with F11 lookups."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setForm(blankForm(nextNo));
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <ERPSectionNav
          items={[
            { id: 'alloc-sec-1', step: 1, label: 'Allocation Refs' },
            { id: 'alloc-sec-2', step: 2, label: 'Party & Quality' },
            { id: 'alloc-sec-3', step: 3, label: 'Basis & Rates' },
            { id: 'alloc-sec-4', step: 4, label: 'Remarks & Auth' },
          ]}
        />
        <fieldset disabled={formMode === 'view'} className="space-y-3">

          <ERPFormSection
            id="alloc-sec-1"
            stepNumber={1}
            tone="coral"
            icon={<FileText className="w-3.5 h-3.5" />}
            title="Allocation Identification & Channel"
            subtitle="Document numbering, allocation date, sale channel, and due date"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Allocation No." className="lg:col-span-3">
                <input
                  className={monoInputCls}
                  value={form.allocation_no}
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, allocation_no: e.target.value });
                  }}
                />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-3">
                <input
                  type="date"
                  className={monoInputCls}
                  value={form.allocation_date}
                  onChange={(e) => setForm({ ...form, allocation_date: e.target.value })}
                />
              </FieldRow>
              <FieldRow label="Sale Type" className="lg:col-span-3">
                <select
                  className={inputCls}
                  value={form.sale_type}
                  onChange={(e) => setForm({ ...form, sale_type: e.target.value })}
                >
                  <option value="Local">Local</option>
                  <option value="Government">Government</option>
                  <option value="Export">Export</option>
                </select>
              </FieldRow>
              <FieldRow label="Due Date" className="lg:col-span-3">
                <input
                  type="date"
                  className={monoInputCls}
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="alloc-sec-2"
            stepNumber={2}
            tone="ocean"
            icon={<Building2 className="w-3.5 h-3.5" />}
            title="Buyer, Broker, Quality & Mill Packing"
            subtitle="F11 master lookups for buyer, broker, jute quality, and packing specification"
            rightSlot={
              <label
                htmlFor="alloc-packing-nd"
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--velora-ink)] cursor-pointer select-none"
              >
                <input
                  id="alloc-packing-nd"
                  type="checkbox"
                  checked={form.packing_not_decided}
                  onChange={(e) => setForm({ ...form, packing_not_decided: e.target.checked })}
                  className="rounded border-[var(--velora-border-strong)] accent-[#E6324B]"
                />
                Packing Not Decided
              </label>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Buyer/Party Name" required className="lg:col-span-6">
                <F11TriggerInput
                  value={form.buyer_name}
                  onChange={(v) => setForm({ ...form, buyer_name: v })}
                  placeholder="Select Buyer / Party via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Buyer / Party Master',
                      rows: (lookups?.customers || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Party Name' },
                        { key: 'segment', label: 'Segment' },
                        { key: 'city', label: 'City' },
                        { key: 'gstin', label: 'GSTIN' },
                      ],
                      onSelect: (r) =>
                        setForm({
                          ...form,
                          customer_id: String(r.id),
                          buyer_name: String(r.name),
                          sale_type: r.segment === 'Export' ? 'Export' : r.segment === 'Government' ? 'Government' : 'Local',
                        }),
                    })
                  }
                />
              </FieldRow>

              <FieldRow label="Broker Name" className="lg:col-span-6">
                <F11TriggerInput
                  value={form.broker_name}
                  onChange={(v) => setForm({ ...form, broker_name: v })}
                  placeholder="Select broker via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Broker Master',
                      rows: (lookups?.brokers || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Broker Name' },
                        { key: 'commission_basis', label: 'Basis' },
                        { key: 'commission_rate', label: 'Rate' },
                      ],
                      onSelect: (r) =>
                        setForm({ ...form, broker_id: String(r.id), broker_name: String(r.name) }),
                    })
                  }
                />
              </FieldRow>

              <FieldRow label="Buyer's Quality" required className="lg:col-span-6">
                <F11TriggerInput
                  value={form.buyer_quality}
                  onChange={(v) => setForm((prev) => recalcIfAuto({ ...prev, buyer_quality: v }, { editedField: 'quality' }))}
                  placeholder="Select Jute Quality via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Jute Quality / Product Master',
                      rows: ((lookups?.qualities?.length ? lookups.qualities : lookups?.products) || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Quality ID' },
                        { key: 'name', label: 'Quality Name' },
                        { key: 'category', label: 'Group' },
                        { key: 'hsn_code', label: 'HSN' },
                        { key: 'standard_rate_inr', label: 'Std Rate/MT' },
                      ],
                      onSelect: (r) =>
                        setForm((prev) => {
                          const isRolls = isRollsUnit(prev.quantity_uom);
                          const stdRate = Number(r.standard_rate_inr || 0);
                          return recalcIfAuto(
                            {
                              ...prev,
                              product_id: String(r.id),
                              buyer_quality: String(r.name),
                              buyer_description: String(r.name),
                              mill_advice : String(r.name),
                              basic_price: !isRolls && stdRate > 0 ? stdRate : prev.basic_price,
                              rate_per_mt: !isRolls && stdRate > 0 && prev.rate_per_mt === 0 ? stdRate : prev.rate_per_mt,
                            },
                            { editedField: 'quality' }
                          );
                        }),
                    })
                  }
                />
              </FieldRow>

              <FieldRow label="Packing" className="lg:col-span-6">
                <F11TriggerInput
                  value={form.packing_name}
                  disabled={form.packing_not_decided}
                  onChange={(v) =>
                    setForm((prev) => recalcIfAuto({ ...prev, packing_name: v, mill_packing: v }, { editedField: 'packing' }))
                  }
                  placeholder="Select Packing via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Packing Master',
                      rows: (lookups?.packaging_types || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Packing Code' },
                        { key: 'name', label: 'Packing Description' },
                        { key: 'uom', label: 'UOM' },
                        { key: 'qty', label: 'Qty / Bale' },
                      ],
                      onSelect: (r) =>
                        setForm((prev) =>
                          recalcIfAuto(
                            {
                              ...prev,
                              packing_id: String(r.id),
                              packing_code: String(r.code),
                              packing_name: String(r.packing || r.name),
                              mill_packing: String(r.packing || r.name),
                            },
                            { editedField: 'packing' }
                          )
                        ),
                    })
                  }
                />
              </FieldRow>

              <FieldRow label="Buyer's Description" className="lg:col-span-4">
                <input
                  className={inputCls}
                  value={form.buyer_description}
                  onChange={(e) => setForm({ ...form, buyer_description: e.target.value })}
                />
              </FieldRow>
              <FieldRow label="Mill's Advice" className="lg:col-span-4">
                <input
                  className={inputCls}
                  value={form.mill_advice}
                  onChange={(e) => setForm({ ...form, mill_advice: e.target.value })}
                />
              </FieldRow>
              <FieldRow label="Mill's Packing" className="lg:col-span-4">
                <input
                  className={inputCls}
                  value={form.mill_packing}
                  onChange={(e) => setForm({ ...form, mill_packing: e.target.value })}
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="alloc-sec-3"
            stepNumber={3}
            tone="rose"
            icon={<Calculator className="w-3.5 h-3.5" />}
            title="Quality Basis, Volume & Pricing"
            subtitle="Allocated units, MT conversion, basic rate, and effective per-100 / per-MT valuation"
            rightSlot={
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--velora-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.manual_entry}
                  onChange={(e) => setForm({ ...form, manual_entry: e.target.checked })}
                  className="rounded border-[var(--velora-border-strong)] accent-[#E6324B]"
                />
                Manual Entry
              </label>
            }
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <FieldRow label="Quantity" className="lg:col-span-4">
                  <div className="flex gap-1.5 min-w-0">
                    <NumericInput
                      step="0.001"
                      className={`${monoInputCls} flex-1 min-w-0`}
                      value={form.quantity}
                      onChange={(e) => setForm((p) => recalcIfAuto({ ...p, quantity: Number(e.target.value) || 0 }, { editedField: 'qty' }))}
                    />
                    <select
                      className={`${inputCls} w-[96px] shrink-0`}
                      value={form.quantity_uom}
                      onChange={(e) => setForm((p) => recalcIfAuto({ ...p, quantity_uom: e.target.value }, { uomChanged: true }))}
                    >
                      <option value="Bales">Bales</option>
                      <option value="Rolls">Rolls</option>
                      <option value="Bags">Bags</option>
                      <option value="M.Ton">M.Ton</option>
                      <option value="Pieces">Pieces</option>
                      <option value="Truss">Truss</option>
                    </select>
                  </div>
                </FieldRow>

                <FieldRow label="Converted to" className="lg:col-span-4">
                  <div className="flex gap-1.5 min-w-0">
                    <NumericInput
                      step="0.001"
                      className={`${monoInputCls} flex-1 min-w-0`}
                      value={form.converted_qty}
                      onChange={(e) => setForm({ ...form, converted_qty: Number(e.target.value) || 0 })}
                    />
                    <select
                      className={`${inputCls} w-[96px] shrink-0`}
                      value={form.converted_uom}
                      onChange={(e) => setForm({ ...form, converted_uom: e.target.value })}
                    >
                      <option value="M.Ton">M.Ton</option>
                      <option value="Kgs">Kgs</option>
                      <option value="Metres">Metres</option>
                      <option value="Meters">Meters</option>
                      <option value="Pieces">Pieces</option>
                      <option value="Truss">Truss</option>
                    </select>
                  </div>
                </FieldRow>

                <FieldRow label="Weight (in M.Ton)" className="lg:col-span-4">
                  <NumericInput
                    step="0.001"
                    className={monoInputCls}
                    value={form.weight_mt}
                    onChange={(e) => setForm({ ...form, weight_mt: Number(e.target.value) || 0 })}
                  />
                </FieldRow>

                <FieldRow label="Basic Price (Rs.)" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.basic_price}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      setForm((p) =>
                        isBaleUnit(p.quantity_uom)
                          ? recalcIfAuto({ ...p, basic_price: val, rate_per_mt: val }, { editedField: 'basic' })
                          : recalcIfAuto({ ...p, basic_price: val }, { editedField: 'basic' })
                      );
                    }}
                  />
                </FieldRow>

                <FieldRow label="UOM" className="lg:col-span-2">
                  <select
                    className={inputCls}
                    value={form.basic_price_uom}
                    onChange={(e) => setForm((p) => recalcIfAuto({ ...p, basic_price_uom: e.target.value }))}
                  >
                    <option value="M.Ton">M.Ton</option>
                    <option value="Per 100">Per 100</option>
                    <option value="Bale">Bale</option>
                    <option value="Pieces">Pieces</option>
                    <option value="Truss">Truss</option>
                  </select>
                </FieldRow>

                <FieldRow label="Actual Price (Rs.)" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.actual_price}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      setForm((p) =>
                        isRollsUnit(p.quantity_uom)
                          ? recalcIfAuto({ ...p, actual_price: val }, { editedField: 'actual' })
                          : { ...p, actual_price: val }
                      );
                    }}
                  />
                </FieldRow>

                <FieldRow label="Per 100" className="lg:col-span-2">
                  <select
                    className={inputCls}
                    value={form.per_100_uom}
                    onChange={(e) => setForm((p) => recalcIfAuto({ ...p, per_100_uom: e.target.value }))}
                  >
                    <option value="Per 100">Per 100</option>
                    <option value="Metres">Metres</option>
                    <option value="M.Ton">M.Ton</option>
                    <option value="Per Bale">Per Bale</option>
                    <option value="Pieces">Pieces</option>
                    <option value="Truss">Truss</option>
                  </select>
                </FieldRow>

                <FieldRow label="Rate / M.Ton (Rs.)" className="lg:col-span-2">
                  <NumericInput
                    step="0.01"
                    className={isBaleUnit(form.quantity_uom) ? monoInputCls : calcInputCls}
                    value={form.rate_per_mt}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      setForm((p) =>
                        isBaleUnit(p.quantity_uom)
                          ? recalcIfAuto({ ...p, rate_per_mt: val, basic_price: val }, { editedField: 'rate' })
                          : { ...p, rate_per_mt: val }
                      );
                    }}
                  />
                </FieldRow>
              </div>

              <ERPFinancialSummary
                title="Allocation Valuation Summary"
                rows={[
                  { label: 'Quantity', value: `${form.quantity} ${form.quantity_uom}` },
                  { label: 'Converted Qty', value: `${Number(form.converted_qty || 0).toFixed(3)} ${form.converted_uom}` },
                  { label: 'Weight (MT)', value: Number(form.weight_mt || 0).toFixed(3), emphasis: 'ocean' },
                  { label: 'Basic Price', value: formatINR(form.basic_price) },
                  { label: 'Actual Price', value: formatINR(form.actual_price) },
                  { label: 'Rate / M.Ton', value: formatINR(form.rate_per_mt) },
                ]}
                totalLabel="Total Value"
                totalValue={formatINR(allocTotalValue)}
              />
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="alloc-sec-4"
            stepNumber={4}
            tone="lavender"
            icon={<ClipboardCheck className="w-3.5 h-3.5" />}
            title="Remarks, HO Authorisation & Navigation"
            subtitle="Internal notes, audit remarks, and sequential record browse"
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <FieldRow label="Remarks">
                  <input
                    className={inputCls}
                    value={form.remarks}
                    onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  />
                </FieldRow>

                <FieldRow label="Delete Reason">
                  <input
                    className={inputCls}
                    value={form.delete_reason}
                    onChange={(e) => setForm({ ...form, delete_reason: e.target.value })}
                    placeholder="Required only when deleting an allocation..."
                  />
                </FieldRow>
              </div>

              <div className="pt-2 border-t border-[var(--velora-border)] flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--velora-ink)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.authorised_by_ho}
                    onChange={(e) => setForm({ ...form, authorised_by_ho: e.target.checked })}
                    className="rounded border-[var(--velora-border-strong)] accent-[#E6324B]"
                  />
                  Authorised by HO
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={rows.length === 0}
                    onClick={() => {
                      if (rows.length === 0) return;
                      const target = idx <= 0 ? rows.length - 1 : idx - 1;
                      populateRecord(rows[target], target);
                    }}
                    className="velora-btn-outline"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  <button
                    type="button"
                    disabled={rows.length === 0}
                    onClick={() => {
                      if (rows.length === 0) return;
                      const target = idx >= rows.length - 1 || idx === -1 ? 0 : idx + 1;
                      populateRecord(rows[target], target);
                    }}
                    className="velora-btn-outline"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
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
                Are you sure you want to delete allocation record <span className="font-semibold text-[var(--velora-coral)]">{String(confirmDelete.allocation_no || confirmDelete.id)}</span>? This action cannot be undone.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="velora-btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteDelete}
                  disabled={busy}
                  className="velora-btn-primary"
                >
                  {busy ? 'Deleting...' : 'Delete Record'}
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
// 2. SALES CONTRACT ENTRY (C/26-27/XXXXX)
// ============================================================================
export function SalesContractPage({ onNavigate }: VeloraPageProps) {
  const { notify, can } = useAuth();
  const { lookups, error: lookupsError, reload: reloadLookups } = useVeloraLookups();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [nextNo, setNextNo] = useState('C/26-27/00295');
  const [idx, setIdx] = useState<number>(-1);
  const [busy, setBusy] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Record<string, unknown> | null>(null);
  const [lookupModal, setLookupModal] = useState<LookupSpec>(null);

  const blankForm = (docNo: string) => ({
    id: '',
    document_number: docNo,
    contract_date: new Date().toISOString().slice(0, 10),
    party_contract_no: '',
    party_contract_date: new Date().toISOString().slice(0, 10),
    allocation_no: '',
    allocation_date: '',
    contract_type: 'Local',
    customer_id: '',
    party_name: '',
    broker_id: '',
    broker_name: '',
    product_id: '',
    buyer_quality: '',
    allocation_qty: 0,
    allocation_uom: 'Bales',
    meters: 0,
    basic_price: 0,
    basic_uom: 'M.Ton',
    actual_rate: 0,
    actual_uom: 'Per 100',
    net_contract_qty_mt: 0,
    packing_code: '',
    packing_name: '',
    cont_weight_mt: 0,
    cont_rate: 0,
    rate_per_mt_actual: 0,
    delete_reason: '',
    authorised_by_ho: false,
  });

  const [form, setForm] = useState(() => blankForm('C/26-27/00295'));

  const loadData = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>>; nextNo: string }>('/velora/contracts');
    setRows(res.rows || []);
    setNextNo(res.nextNo || 'C/26-27/00295');
    if (idx === -1) setForm(blankForm(res.nextNo || 'C/26-27/00295'));
  };

  useEffect(() => {
    void loadData();
  }, []);

  const populateRecord = (r: Record<string, unknown>, newIdx: number) => {
    setIdx(newIdx);
    const cType = String(r.contract_type || 'Domestic');
    setForm({
      id: String(r.id || ''),
      document_number: String(r.document_number || ''),
      contract_date: String(r.contract_date || ''),
      party_contract_no: String(r.party_contract_no || r.external_ref || ''),
      party_contract_date: String(r.party_contract_date || r.contract_date || ''),
      allocation_no: String(r.allocation_no || ''),
      allocation_date: String(r.allocation_date || ''),
      contract_type: cType === 'Domestic' ? 'Local' : cType,
      customer_id: String(r.customer_id || ''),
      party_name: String(r.party_name || ''),
      broker_id: String(r.broker_id || ''),
      broker_name: String(r.broker_name || ''),
      product_id: String(r.product_id || ''),
      buyer_quality: String(r.buyer_quality || r.product_name || ''),
      allocation_qty: Number(r.allocation_qty || 0),
      allocation_uom: String(r.allocation_uom || 'Bales'),
      meters: Number(r.meters || 0),
      basic_price: Number(r.basic_price || r.rate_per_mt || 0),
      basic_uom: String(r.basic_uom || 'M.Ton'),
      actual_rate: Number(r.actual_rate || 0),
      actual_uom: String(r.actual_uom || 'Per 100'),
      net_contract_qty_mt: Number(r.net_contract_qty_mt || 0),
      packing_code: String(r.packing_code || ''),
      packing_name: String(r.packing_name || ''),
      cont_weight_mt: Number(r.cont_weight_mt || r.net_contract_qty_mt || 0),
      cont_rate: Number(r.cont_rate || r.rate_per_mt || 0),
      rate_per_mt_actual: Number(r.rate_per_mt_actual || r.rate_per_mt || 0),
      delete_reason: String(r.delete_reason || ''),
      authorised_by_ho: Boolean(r.authorised_by_ho),
    });
    setIsDirty(false);
  };

  const resolveContractGmsPerMtr = (next: typeof form): number => {
    const qList = (lookups?.qualities?.length ? lookups.qualities : lookups?.products) || [];
    const qMatch = qList.find(
      (q) =>
        (next.product_id && String(q.id) === String(next.product_id)) ||
        (next.buyer_quality && String(q.name || '').trim().toLowerCase() === next.buyer_quality.trim().toLowerCase())
    ) as Record<string, unknown> | undefined;
    const pMatch = lookups?.products.find((p) => next.product_id && String(p.id) === String(next.product_id)) as
      | Record<string, unknown>
      | undefined;
    return extractQualityGmsPerMtr(next.buyer_quality || qMatch?.name || pMatch?.name, qMatch || pMatch || null);
  };

  const recalcContract = (
    next: typeof form,
    opts?: { uomChanged?: boolean; editedField?: 'basic' | 'rate' | 'actual' | 'qty' | 'quality' | 'packing' }
  ) => {
    const isRolls = isRollsUnit(next.allocation_uom);
    const isBales = isBaleUnit(next.allocation_uom);
    if (!isRolls && !isBales) return next;
    const defaultPacking = isRolls ? 'Actual' : '1000Mtr';
    const shouldResetPacking = opts?.uomChanged || !next.packing_name.trim();
    const packingName = shouldResetPacking ? defaultPacking : next.packing_name;
    const gmsPerMtr = resolveContractGmsPerMtr(next);
    const effectiveRatePerMt =
      opts?.editedField === 'basic' ? next.basic_price : next.rate_per_mt_actual || next.basic_price;
    const pricing = computeRollsBalesPricing({
      quantity: next.allocation_qty,
      uom: next.allocation_uom,
      gmsPerMtr,
      packingName,
      actualPrice: next.actual_rate,
      ratePerMt: effectiveRatePerMt,
      actualPriceDecimals: 2,
    });
    if (!pricing) return next;
    return {
      ...next,
      packing_code: shouldResetPacking && opts?.uomChanged ? '' : next.packing_code,
      packing_name: packingName,
      meters: pricing.convertedMeters,
      net_contract_qty_mt: pricing.weightMt,
      cont_weight_mt: pricing.weightMt,
      basic_price: pricing.basicPrice,
      basic_uom: 'M.Ton',
      actual_rate: pricing.actualPrice,
      actual_uom: 'Metres',
      cont_rate: pricing.actualPrice,
      rate_per_mt_actual: pricing.ratePerMt,
    };
  };

  const applyAllocationRecord = (r: Record<string, unknown>, explicitAllocNo?: string) => {
    setForm((prev) => {
      const allocUom = String(r.quantity_uom || 'Bales');
      const isRolls = isRollsUnit(allocUom);
      const isBales = isBaleUnit(allocUom);
      const defaultPacking = isRolls ? 'Actual' : isBales ? '1000Mtr' : '';
      const rawRateMt = Number(r.rate_per_mt || r.basic_price || 0);
      const rawActual = Number(r.actual_price || 0);
      const base = {
        ...prev,
        allocation_no: explicitAllocNo ?? String(r.allocation_no || ''),
        allocation_date: String(r.allocation_date || ''),
        contract_type: String(r.sale_type || 'Local'),
        customer_id: String(r.customer_id || ''),
        party_name: String(r.buyer_name || ''),
        broker_id: String(r.broker_id || ''),
        broker_name: String(r.broker_name || ''),
        product_id: String(r.product_id || ''),
        buyer_quality: String(r.buyer_quality || ''),
        allocation_qty: Number(r.quantity || 0),
        allocation_uom: allocUom,
        meters: Number(r.converted_qty || 0),
        basic_price: Number(r.basic_price || rawRateMt),
        basic_uom: String(r.basic_price_uom || 'M.Ton'),
        actual_rate: rawActual,
        actual_uom: String(r.per_100_uom || 'Metres'),
        net_contract_qty_mt: Number(r.weight_mt || 0),
        cont_weight_mt: Number(r.weight_mt || 0),
        packing_code: String(r.packing_code || ''),
        packing_name: String(r.packing_name || defaultPacking),
        cont_rate: isRolls || isBales ? rawActual : rawRateMt,
        rate_per_mt_actual: rawRateMt,
      };
      return isRolls || isBales ? recalcContract(base) : base;
    });
    setIsDirty(true);
  };

  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!form.party_name.trim() || !form.buyer_quality.trim()) {
      notify('error', 'Party Name and Buyer Quality are required.');
      return;
    }
    setBusy(true);
    try {
      if (form.id) {
        await apiPut(`/velora/contracts/${form.id}`, form);
        notify('success', `Sales Contract ${form.document_number} updated.`);
      } else {
        const created = await apiPost<Record<string, unknown>>('/velora/contracts', form);
        notify('success', `Sales Contract ${String(created.document_number)} saved.`);
      }
      setIsDirty(false);
      await loadData();
      await reloadLookups();
      if (submitMode === 'save_new') {
        setForm(blankForm(nextNo));
        setIdx(-1);
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save contract.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSaveAction('save');
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete?.id) return;
    setBusy(true);
    try {
      await apiDelete(`/velora/contracts/${confirmDelete.id}`);
      notify('success', `Sales Contract ${String(confirmDelete.document_number)} deleted.`);
      setConfirmDelete(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete contract.');
    } finally {
      setBusy(false);
    }
  };

  const kpis = useMemo(() => {
    let totalWt = 0;
    let localCnt = 0;
    let exportCnt = 0;
    let authCnt = 0;
    for (const r of rows) {
      totalWt += Number(r.net_contract_qty_mt || 0);
      const ct = String(r.contract_type || '').toLowerCase();
      if (ct.includes('export')) exportCnt++;
      else localCnt++;
      if (r.authorised_by_ho) authCnt++;
    }
    return {
      totalWt: roundDecimal(totalWt, 2),
      localCnt,
      exportCnt,
      authCnt,
    };
  }, [rows]);

  const contractColumns: TableColumnDef[] = useMemo(() => [
    { key: 'document_number', label: 'Our Contract No.' },
    { key: 'contract_date', label: 'Date', type: 'date' },
    { key: 'contract_type', label: 'Type', type: 'status' },
    { key: 'allocation_no', label: 'Allocation No.' },
    { key: 'party_name', label: 'Party Name' },
    { key: 'broker_name', label: 'Broker' },
    { key: 'buyer_quality', label: 'Quality' },
    { key: 'net_contract_qty_mt', label: 'Weight (MT)', type: 'number', summable: true },
    { key: 'rate_per_mt', label: 'Rate/MT', type: 'currency' },
    {
      key: 'authorised_by_ho',
      label: 'HO Auth',
      render: (r) => (
        <ErpBadge tone={r.authorised_by_ho ? 'success' : 'neutral'}>
          {r.authorised_by_ho ? 'Yes' : 'No'}
        </ErpBadge>
      ),
    },
  ], []);

  const canAdd = can('VELORA_CONTRACT', 'add');
  const canEdit = can('VELORA_CONTRACT', 'edit');
  const canDelete = can('VELORA_CONTRACT', 'delete');

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="Sales Contract Management"
        subtitle="Finalize buyer agreements, price structures, payment terms, and HO authorization"
        recordCount={rows.length}
        onNewEntry={() => {
          setIdx(-1);
          setForm(blankForm(nextNo));
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New Sales Contract"
        onRefresh={loadData}
        isRefreshing={busy}
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Contracts',
            value: rows.length,
            subtext: `${kpis.authCnt} HO Authorised`,
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'Contracted Weight',
            value: `${kpis.totalWt.toLocaleString('en-IN', { minimumFractionDigits: 2 })} MT`,
            subtext: 'Committed volume',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
          {
            label: 'Local Contracts',
            value: kpis.localCnt,
            subtext: 'Domestic buyer sales',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'Export Contracts',
            value: kpis.exportCnt,
            subtext: 'Overseas shipments',
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={rows}
        columns={contractColumns}
        searchable={true}
        exportable={true}
        exportFilename="Sales_Contracts"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateRecord(r, rows.findIndex((x) => x.id === r.id));
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateRecord(r, rows.findIndex((x) => x.id === r.id));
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
        title="Sales Contract Entry"
        subtitle="Exact field sequence for Bally Jute Sales Contract (C/26-27/...) with F11 Allocation, Party, Broker & Packing lookups."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setForm(blankForm(nextNo));
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <ERPSectionNav
          items={[
            { id: 'sc-sec-1', step: 1, label: 'Contract Refs' },
            { id: 'sc-sec-2', step: 2, label: 'Allocation & Party' },
            { id: 'sc-sec-3', step: 3, label: 'Weights & Rates' },
            { id: 'sc-sec-4', step: 4, label: 'Auth & Nav' },
          ]}
        />
        <fieldset disabled={formMode === 'view'} className="space-y-3">

          <ERPFormSection
            id="sc-sec-1"
            stepNumber={1}
            tone="coral"
            icon={<FileText className="w-3.5 h-3.5" />}
            title="Contract Numbers & Effective Dates"
            subtitle="Internal contract reference and counterparty contract dates"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Our Contract No." className="lg:col-span-3">
                <input
                  className={monoInputCls}
                  value={form.document_number}
                  onChange={(e) => setForm({ ...form, document_number: e.target.value })}
                />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-3">
                <input
                  type="date"
                  className={monoInputCls}
                  value={form.contract_date}
                  onChange={(e) => setForm({ ...form, contract_date: e.target.value })}
                />
              </FieldRow>
              <FieldRow label="Party Contract No." className="lg:col-span-3">
                <input
                  className={monoInputCls}
                  value={form.party_contract_no}
                  onChange={(e) => setForm({ ...form, party_contract_no: e.target.value })}
                />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-3">
                <input
                  type="date"
                  className={monoInputCls}
                  value={form.party_contract_date}
                  onChange={(e) => setForm({ ...form, party_contract_date: e.target.value })}
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="sc-sec-2"
            stepNumber={2}
            tone="ocean"
            icon={<Building2 className="w-3.5 h-3.5" />}
            title="Linked Allocation, Party & Quality"
            subtitle="F11 lookup population from approved sales allocation, buyer, broker & packing"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Allocation No." className="lg:col-span-4">
                <F11TriggerInput
                  compactTag
                  value={form.allocation_no}
                  onChange={(v) => {
                    const trimmed = v.trim().toLowerCase();
                    const match = trimmed
                      ? lookups?.allocations.find((a) => String(a.allocation_no || '').trim().toLowerCase() === trimmed)
                      : undefined;
                    if (match) {
                      applyAllocationRecord(match as Record<string, unknown>, v);
                    } else {
                      setIsDirty(true);
                      setForm((prev) => ({ ...prev, allocation_no: v }));
                    }
                  }}
                  placeholder="Select Allocation via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Sales Allocation Entry',
                      rows: (lookups?.allocations || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'allocation_no', label: 'Allocation No.' },
                        { key: 'allocation_date', label: 'Date' },
                        { key: 'sale_type', label: 'Sale Type' },
                        { key: 'buyer_name', label: 'Buyer' },
                        { key: 'buyer_quality', label: 'Quality' },
                        { key: 'weight_mt', label: 'Weight (MT)' },
                      ],
                      onSelect: (r) => applyAllocationRecord(r),
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-4">
                <input
                  type="date"
                  className={monoInputCls}
                  value={form.allocation_date}
                  onChange={(e) => setForm({ ...form, allocation_date: e.target.value })}
                />
              </FieldRow>
              <FieldRow label="Sale Type" className="lg:col-span-4">
                <select
                  className={inputCls}
                  value={form.contract_type}
                  onChange={(e) => setForm({ ...form, contract_type: e.target.value })}
                >
                  <option value="Local">Local</option>
                  <option value="Government">Government</option>
                  <option value="Export">Export</option>
                </select>
              </FieldRow>

              <FieldRow label="Party Name" className="lg:col-span-6">
                <F11TriggerInput
                  value={form.party_name}
                  onChange={(v) => setForm({ ...form, party_name: v })}
                  placeholder="Select Party via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Buyer / Party Master',
                      rows: (lookups?.customers || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Party Name' },
                        { key: 'segment', label: 'Segment' },
                        { key: 'city', label: 'City' },
                      ],
                      onSelect: (r) => setForm({ ...form, customer_id: String(r.id), party_name: String(r.name) }),
                    })
                  }
                />
              </FieldRow>

              <FieldRow label="Broker Name" className="lg:col-span-6">
                <F11TriggerInput
                  value={form.broker_name}
                  onChange={(v) => setForm({ ...form, broker_name: v })}
                  placeholder="Select Broker via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Broker Master',
                      rows: (lookups?.brokers || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Broker Name' },
                        { key: 'commission_basis', label: 'Basis' },
                      ],
                      onSelect: (r) => setForm({ ...form, broker_id: String(r.id), broker_name: String(r.name) }),
                    })
                  }
                />
              </FieldRow>

              <FieldRow label="Buyer's Quality" className="lg:col-span-6">
                <F11TriggerInput
                  value={form.buyer_quality}
                  onChange={(v) => setForm((prev) => recalcContract({ ...prev, buyer_quality: v }, { editedField: 'quality' }))}
                  placeholder="Select Jute Quality via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Jute Quality / Product Master',
                      rows: ((lookups?.qualities?.length ? lookups.qualities : lookups?.products) || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Quality ID' },
                        { key: 'name', label: 'Quality Name' },
                        { key: 'category', label: 'Group' },
                        { key: 'hsn_code', label: 'HSN' },
                      ],
                      onSelect: (r) =>
                        setForm((prev) => {
                          const isRolls = isRollsUnit(prev.allocation_uom);
                          const stdRate = Number(r.standard_rate_inr || 0);
                          return recalcContract(
                            {
                              ...prev,
                              product_id: String(r.id),
                              buyer_quality: String(r.name),
                              cont_rate: !isRolls && stdRate > 0 ? stdRate : prev.cont_rate,
                              rate_per_mt_actual: !isRolls && stdRate > 0 ? stdRate : prev.rate_per_mt_actual,
                              basic_price: !isRolls && stdRate > 0 ? stdRate : prev.basic_price,
                            },
                            { editedField: 'quality' }
                          );
                        }),
                    })
                  }
                />
              </FieldRow>

              <FieldRow label="Packing" className="lg:col-span-6">
                <F11TriggerInput
                  value={form.packing_name}
                  onChange={(v) => setForm((prev) => recalcContract({ ...prev, packing_name: v }, { editedField: 'packing' }))}
                  placeholder="Select Packing via F11..."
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
                      onSelect: (r) =>
                        setForm((prev) =>
                          recalcContract(
                            {
                              ...prev,
                              packing_code: String(r.code),
                              packing_name: String(r.packing || r.name),
                            },
                            { editedField: 'packing' }
                          )
                        ),
                    })
                  }
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="sc-sec-3"
            stepNumber={3}
            tone="rose"
            icon={<Calculator className="w-3.5 h-3.5" />}
            title="Contracted Quantities, Weights & Pricing"
            subtitle="Allocated units, metric tonnage, basic price, and contract rate"
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <FieldRow label="Allocation Quantity" className="lg:col-span-4">
                  <div className="flex gap-1.5 min-w-0">
                    <NumericInput
                      step="0.001"
                      className={`${monoInputCls} flex-1 min-w-0`}
                      value={form.allocation_qty}
                      onChange={(e) =>
                        setForm((prev) => recalcContract({ ...prev, allocation_qty: Number(e.target.value) || 0 }, { editedField: 'qty' }))
                      }
                    />
                    <select
                      className={`${inputCls} w-[92px] shrink-0`}
                      value={form.allocation_uom}
                      onChange={(e) =>
                        setForm((prev) => recalcContract({ ...prev, allocation_uom: e.target.value }, { uomChanged: true }))
                      }
                    >
                      <option value="Bales">Bales</option>
                      <option value="Rolls">Rolls</option>
                      <option value="Bags">Bags</option>
                      <option value="M.Ton">M.Ton</option>
                      {!['Bales', 'Rolls', 'Bags', 'M.Ton'].includes(form.allocation_uom) && form.allocation_uom && (
                        <option value={form.allocation_uom}>{form.allocation_uom}</option>
                      )}
                    </select>
                  </div>
                </FieldRow>
                <FieldRow label="Meters" className="lg:col-span-4">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.meters}
                    onChange={(e) => setForm({ ...form, meters: Number(e.target.value) || 0 })}
                  />
                </FieldRow>
                <FieldRow label="Quantity (M.Ton)" className="lg:col-span-4">
                  <NumericInput
                    step="0.001"
                    className={monoInputCls}
                    value={form.net_contract_qty_mt}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setForm({ ...form, net_contract_qty_mt: v, cont_weight_mt: v });
                    }}
                  />
                </FieldRow>

                <FieldRow label="Basic price (Rs.)" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.basic_price}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setForm((prev) =>
                        isBaleUnit(prev.allocation_uom)
                          ? recalcContract({ ...prev, basic_price: v, rate_per_mt_actual: v }, { editedField: 'basic' })
                          : { ...prev, basic_price: v }
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="UOM /" className="lg:col-span-3">
                  <input
                    className={inputCls}
                    value={form.basic_uom}
                    onChange={(e) => setForm({ ...form, basic_uom: e.target.value })}
                  />
                </FieldRow>
                <FieldRow label="Actual Rate (Rs.)" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.actual_rate}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setForm((prev) =>
                        isRollsUnit(prev.allocation_uom)
                          ? recalcContract({ ...prev, actual_rate: v }, { editedField: 'actual' })
                          : { ...prev, actual_rate: v, cont_rate: v }
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="UOM /" className="lg:col-span-3">
                  <input
                    className={inputCls}
                    value={form.actual_uom}
                    onChange={(e) => setForm({ ...form, actual_uom: e.target.value })}
                  />
                </FieldRow>

                <FieldRow label="Cont. Weight (M.Ton)" className="lg:col-span-4">
                  <NumericInput
                    step="0.001"
                    className={monoInputCls}
                    value={form.cont_weight_mt}
                    onChange={(e) => setForm({ ...form, cont_weight_mt: Number(e.target.value) || 0 })}
                  />
                </FieldRow>
                <FieldRow label="Cont. Rate" className="lg:col-span-4">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.cont_rate}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setForm((prev) =>
                        isRollsUnit(prev.allocation_uom)
                          ? recalcContract({ ...prev, actual_rate: v, cont_rate: v }, { editedField: 'actual' })
                          : isBaleUnit(prev.allocation_uom)
                          ? { ...prev, cont_rate: v }
                          : { ...prev, cont_rate: v, rate_per_mt_actual: v }
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="Rate per M.Ton" className="lg:col-span-4">
                  <NumericInput
                    step="0.01"
                    className={isBaleUnit(form.allocation_uom) ? monoInputCls : calcInputCls}
                    value={form.rate_per_mt_actual}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setForm((prev) =>
                        isBaleUnit(prev.allocation_uom)
                          ? recalcContract({ ...prev, rate_per_mt_actual: v, basic_price: v }, { editedField: 'rate' })
                          : { ...prev, rate_per_mt_actual: v }
                      );
                    }}
                  />
                </FieldRow>
              </div>

              <ERPFinancialSummary
                title="Contract Commercial Summary"
                rows={[
                  { label: 'Alloc Qty', value: `${form.allocation_qty} ${form.allocation_uom}` },
                  { label: 'Contract Wt (MT)', value: Number(form.net_contract_qty_mt || 0).toFixed(3), emphasis: 'ocean' },
                  { label: 'Cont. Weight (MT)', value: Number(form.cont_weight_mt || 0).toFixed(3) },
                  { label: 'Basic Price', value: formatINR(form.basic_price) },
                  { label: 'Rate / MT', value: formatINR(form.rate_per_mt_actual) },
                ]}
                totalLabel="Est. Contract Value"
                totalValue={formatINR(
                  roundDecimal(Number(form.cont_weight_mt || 0) * Number(form.rate_per_mt_actual || form.cont_rate || 0), 2)
                )}
              />
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="sc-sec-4"
            stepNumber={4}
            tone="lavender"
            icon={<ClipboardCheck className="w-3.5 h-3.5" />}
            title="HO Authorisation & Audit"
            subtitle="Head office sign-off, deletion reason, and sequential navigation"
          >
            <div className="space-y-3">
              <FieldRow label="Delete Reason">
                <input
                  className={inputCls}
                  value={form.delete_reason}
                  onChange={(e) => setForm({ ...form, delete_reason: e.target.value })}
                />
              </FieldRow>

              <div className="pt-2 border-t border-[var(--velora-border)] flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--velora-ink)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.authorised_by_ho}
                    onChange={(e) => setForm({ ...form, authorised_by_ho: e.target.checked })}
                    className="rounded border-[var(--velora-border-strong)] accent-[#E6324B]"
                  />
                  Authorised by HO
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (rows.length === 0) return;
                      const target = idx <= 0 ? rows.length - 1 : idx - 1;
                      populateRecord(rows[target], target);
                    }}
                    className="velora-btn-outline"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (rows.length === 0) return;
                      const target = idx >= rows.length - 1 || idx === -1 ? 0 : idx + 1;
                      populateRecord(rows[target], target);
                    }}
                    className="velora-btn-outline"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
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
                Are you sure you want to delete sales contract <span className="font-semibold text-[var(--velora-coral)]">{String(confirmDelete.document_number || confirmDelete.id)}</span>? This action cannot be undone.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="velora-btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteDelete}
                  disabled={busy}
                  className="velora-btn-primary"
                >
                  {busy ? 'Deleting...' : 'Delete Contract'}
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
// 3. PROFORMA INVOICE CUM DELIVERY INSTRUCTION (LORRY PASS) (H/26-27/XXXXX)
// ============================================================================
export function ProformaInvoicePage({ onNavigate }: VeloraPageProps) {
  const { notify, can } = useAuth();
  const { lookups, error: lookupsError, reload: reloadLookups } = useVeloraLookups();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [nextNo, setNextNo] = useState('H/26-27/00311');
  const [idx, setIdx] = useState<number>(-1);
  const [busy, setBusy] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Record<string, unknown> | null>(null);
  const [lookupModal, setLookupModal] = useState<LookupSpec>(null);

  const blankForm = (pNo: string) => ({
    id: '',
    details: {} as ProformaDetails,
    prof_inv_no: pNo,
    prof_inv_date: new Date().toISOString().slice(0, 10),
    sale_type: 'Local',
    sdo_no: '',
    pdo_no: '',
    pdo_date: '',
    contract_id: '',
    our_contract_no: '',
    contract_date: '',
    allocation_id: '',
    allocation_no: '',
    allocation_date: '',
    customer_id: '',
    party_name: '',
    is_nafed: false,
    party_address: '',
    city: '',
    state: '',
    shipping_address: '',
    broker_id: '',
    broker_name: '',
    product_id: '',
    quality_name: '',
    party_quality_name: '',
    net_weight_mt: 0,
    gross_weight_mt: 0,
    packing_code: '',
    packing_name: '',
    quantity: 0,
    qty_uom: 'Bales',
    total_material_value: 0,
    rate: 0,
    rate_per_uom: 'Meters',
    meters: 0,
    basic_amount: 0,
    cess_amount: 0,
    special_amount: 0,
    gst_percent: 5,
    cgst_rate: 2.5,
    cgst_amount: 0,
    sgst_rate: 2.5,
    sgst_amount: 0,
    igst_rate: 0,
    igst_amount: 0,
    additional_tax: 0,
    lorry_hire: 0,
    fob_value: 0,
    bank_charges: 0,
    discount: 0,
    net_amount: 0,
    manual_do: 'No',
    remarks: '',
    delete_reason: '',
    authorised_by_ho: false,
  });

  const [form, setForm] = useState(() => blankForm('H/26-27/00311'));

  const loadData = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>>; nextNo: string }>('/velora/proformas');
    setRows(res.rows || []);
    setNextNo(res.nextNo || 'H/26-27/00311');
    if (idx === -1) setForm(blankForm(res.nextNo || 'H/26-27/00311'));
  };

  useEffect(() => {
    void loadData();
  }, []);

  const resolveProformaGmsPerMtr = (next: typeof form): number => {
    const qList = (lookups?.qualities?.length ? lookups.qualities : lookups?.products) || [];
    const qName = next.quality_name || next.party_quality_name;
    const qMatch = qList.find(
      (q) =>
        (next.product_id && String(q.id) === String(next.product_id)) ||
        (qName && String(q.name || '').trim().toLowerCase() === qName.trim().toLowerCase())
    ) as Record<string, unknown> | undefined;
    const pMatch = lookups?.products.find((p) => next.product_id && String(p.id) === String(next.product_id)) as
      | Record<string, unknown>
      | undefined;
    return extractQualityGmsPerMtr(qName || qMatch?.name || pMatch?.name, qMatch || pMatch || null);
  };

  const taxableAmount = (next: typeof form) => {
    const details = next.details;
    const otherCharges = Number(details.other_charges || 0) * (details.other_charge_sign === 'Subtract' ? -1 : 1);
    const isRollsOrBales = isRollsUnit(next.qty_uom) || isBaleUnit(next.qty_uom);
    const basicContribution = isRollsOrBales ? 0 : next.basic_amount;
    return Math.max(0, roundDecimal(
      next.total_material_value + basicContribution + next.cess_amount + next.special_amount - next.discount
      + Number(details.handling_amount || 0) + Number(details.branding_amount || 0) + otherCharges,
      2
    ));
  };

  const recalcTotals = (next: typeof form, recalcMaterial = false, editedField?: 'rate' | 'basic' | 'qty' | 'uom' | 'quality' | 'packing' | 'net_weight') => {
    let working = next;
    if (recalcMaterial && editedField !== 'net_weight' && (isRollsUnit(next.qty_uom) || isBaleUnit(next.qty_uom))) {
      const isRolls = isRollsUnit(next.qty_uom);
      const gmsPerMtr = resolveProformaGmsPerMtr(next);
      const packQtyNum = Number(next.details.packing_quantity || 0);
      const pricing = computeRollsBalesPricing({
        quantity: next.quantity,
        uom: next.qty_uom,
        gmsPerMtr,
        packingMeters: packQtyNum > 0 ? packQtyNum : undefined,
        packingName: next.packing_name,
        actualPrice: next.rate,
        ratePerMt: next.basic_amount,
        actualPriceDecimals: 3,
      });
      if (pricing) {
        working = {
          ...next,
          meters: pricing.convertedMeters,
          net_weight_mt: pricing.weightMt,
          gross_weight_mt: pricing.weightMt,
          rate: pricing.actualPrice,
          rate_per_uom: '100 Metres',
          basic_amount: pricing.basicPrice,
          total_material_value: pricing.totalValue,
          details:
            editedField === 'uom'
              ? {
                  ...next.details,
                  packing_quantity: isRolls ? '500' : '1000',
                  packing_uom: 'Mtr',
                }
              : next.details,
        };
      }
    }
    const matVal =
      recalcMaterial && editedField === 'net_weight' && working.net_weight_mt > 0 && working.rate > 0
        ? roundDecimal(working.net_weight_mt * working.rate, 2)
        : recalcMaterial && !isRollsUnit(working.qty_uom) && !isBaleUnit(working.qty_uom) && working.net_weight_mt > 0 && working.rate > 0
        ? roundDecimal(working.net_weight_mt * working.rate, 2)
        : working.total_material_value;
    const baseTaxable = taxableAmount({ ...working, total_material_value: matVal });
    const isIntraState = (working.state || '').toLowerCase().includes('west bengal');
    const gstPct = working.sale_type === 'Export' ? 0 : Number(working.gst_percent || 0);
    const cgstRate = isIntraState ? gstPct / 2 : 0;
    const sgstRate = isIntraState ? gstPct / 2 : 0;
    const igstRate = isIntraState ? 0 : gstPct;
    const cgstAmt = roundDecimal((baseTaxable * cgstRate) / 100, 2);
    const sgstAmt = roundDecimal((baseTaxable * sgstRate) / 100, 2);
    const igstAmt = roundDecimal((baseTaxable * igstRate) / 100, 2);
    const netAmt = roundDecimal(
      baseTaxable + cgstAmt + sgstAmt + igstAmt + working.additional_tax + working.lorry_hire + working.bank_charges + Number(working.details.tcs_amount || 0),
      2
    );
    return {
      ...working,
      total_material_value: matVal,
      cgst_rate: cgstRate,
      cgst_amount: cgstAmt,
      sgst_rate: sgstRate,
      sgst_amount: sgstAmt,
      igst_rate: igstRate,
      igst_amount: igstAmt,
      net_amount: netAmt,
    };
  };

  const applyContractRecord = (r: Record<string, unknown>, explicitContractNo?: string) => {
    const cust = lookups?.customers.find((c) => c.id === r.customer_id);
    const qList = (lookups?.qualities?.length ? lookups.qualities : lookups?.products) || [];
    const qual = qList.find(
      (q) =>
        (r.product_id && String(q.id) === String(r.product_id)) ||
        (r.buyer_quality && String(q.name || '').trim().toLowerCase() === String(r.buyer_quality).trim().toLowerCase())
    ) as Record<string, unknown> | undefined;
    const rawSaleType = String(r.contract_type || 'Local');
    const saleType = rawSaleType === 'Domestic' ? 'Local' : rawSaleType;
    const qtyUom = String(r.allocation_uom || 'Bales');
    const isRolls = isRollsUnit(qtyUom);
    const isBales = isBaleUnit(qtyUom);
    const packQty = isRolls ? '500' : isBales ? '1000' : '';
    const netWt = Number(r.cont_weight_mt || r.net_contract_qty_mt || 0);
    const rateMt = Number(r.rate_per_mt_actual || r.basic_price || r.rate_per_mt || 0);
    const actualRate = Number(r.actual_rate || (isRolls || isBales ? 0 : r.cont_rate || r.rate_per_mt || 0));
    setForm((p) => {
      const next = {
        ...p,
        contract_id: String(r.id || ''),
        our_contract_no: explicitContractNo ?? String(r.document_number || ''),
        contract_date: String(r.contract_date || ''),
        allocation_no: String(r.allocation_no || ''),
        allocation_date: String(r.allocation_date || ''),
        sale_type: saleType,
        customer_id: String(r.customer_id || ''),
        party_name: String(r.customer_name || r.party_name || cust?.name || ''),
        party_address: String(cust?.address || ''),
        city: String(cust?.city || ''),
        state: String(cust?.state || ''),
        shipping_address: String(cust?.address || ''),
        broker_id: String(r.broker_id || ''),
        broker_name: String(r.broker_name || ''),
        product_id: String(r.product_id || ''),
        quality_name: String(r.product_name || r.buyer_quality || ''),
        party_quality_name: String(r.buyer_quality || r.product_name || ''),
        packing_code: String(r.packing_code || ''),
        packing_name: String(r.packing_name || (isRolls ? 'Actual' : isBales ? '1000Mtr' : '')),
        quantity: Number(r.allocation_qty || 0),
        qty_uom: qtyUom,
        meters: Number(r.meters || 0),
        net_weight_mt: netWt,
        gross_weight_mt: isRolls || isBales ? netWt : roundDecimal(netWt * 1.018, 3),
        rate: isRolls || isBales ? actualRate : Number(r.rate_per_mt || 0),
        rate_per_uom: isRolls || isBales ? '100 Metres' : p.rate_per_uom,
        basic_amount: isRolls || isBales ? rateMt : p.basic_amount,
        gst_percent: saleType === 'Export' ? 0 : 5,
        details: {
          ...p.details,
          hsn_code: String(qual?.hsn_code || p.details.hsn_code || ''),
          packing_quantity: packQty || p.details.packing_quantity,
          packing_uom: isRolls || isBales ? 'Mtr' : p.details.packing_uom,
        },
      };
      return recalcTotals(next, true);
    });
    setIsDirty(true);
  };

  const renderDetails = (fields: readonly ProformaDetailField[]) => fields.map((field) => {
    const value = form.details[field.key] ?? '';
    const update = (value: string) => setForm((current) => {
      const next = { ...current, details: { ...current.details, [field.key]: value } };
      if (field.key === 'packing_quantity' || field.key === 'packing_uom') {
        return recalcTotals(next, true, 'packing');
      }
      return ['handling_amount', 'branding_amount', 'other_charge_sign', 'other_charges', 'tcs_amount'].includes(field.key)
        ? recalcTotals(next)
        : next;
    });
    return (
      <FieldRow key={field.key} label={field.label}>
        {'options' in field ? (
          <select aria-label={field.label} className={inputCls} value={value} onChange={(e) => update(e.target.value)}>
            <option value="">Select</option>
            {field.options.map((option) => <option key={option}>{option}</option>)}
          </select>
        ) : 'type' in field && field.type === 'number' ? (
          <NumericInput aria-label={field.label} className={monoInputCls} value={value}
            step="any"
            onChange={(e) => update(e.target.value)} />
        ) : (
          <input aria-label={field.label} className={monoInputCls} value={value}
            type={'type' in field ? field.type : 'text'}
            onChange={(e) => update(e.target.value)} />
        )}
      </FieldRow>
    );
  });

  const populateRecord = (r: Record<string, unknown>, newIdx: number) => {
    setIdx(newIdx);
    setForm({
      id: String(r.id || ''),
      details: readProformaDetails(r.details),
      prof_inv_no: String(r.prof_inv_no || ''),
      prof_inv_date: String(r.prof_inv_date || ''),
      sale_type: String(r.sale_type || 'Local'),
      sdo_no: String(r.sdo_no || ''),
      pdo_no: String(r.pdo_no || ''),
      pdo_date: String(r.pdo_date || ''),
      contract_id: String(r.contract_id || ''),
      our_contract_no: String(r.our_contract_no || ''),
      contract_date: String(r.contract_date || ''),
      allocation_id: String(r.allocation_id || ''),
      allocation_no: String(r.allocation_no || ''),
      allocation_date: String(r.allocation_date || ''),
      customer_id: String(r.customer_id || ''),
      party_name: String(r.party_name || ''),
      is_nafed: Boolean(r.is_nafed),
      party_address: String(r.party_address || ''),
      city: String(r.city || ''),
      state: String(r.state || ''),
      shipping_address: String(r.shipping_address || ''),
      broker_id: String(r.broker_id || ''),
      broker_name: String(r.broker_name || ''),
      product_id: String(r.product_id || ''),
      quality_name: String(r.quality_name || ''),
      party_quality_name: String(r.party_quality_name || ''),
      net_weight_mt: Number(r.net_weight_mt || 0),
      gross_weight_mt: Number(r.gross_weight_mt || 0),
      packing_code: String(r.packing_code || ''),
      packing_name: String(r.packing_name || ''),
      quantity: Number(r.quantity || 0),
      qty_uom: String(r.qty_uom || 'Bales'),
      total_material_value: Number(r.total_material_value || 0),
      rate: Number(r.rate || 0),
      rate_per_uom: String(r.rate_per_uom || 'Meters'),
      meters: Number(r.meters || 0),
      basic_amount: Number(r.basic_amount || 0),
      cess_amount: Number(r.cess_amount || 0),
      special_amount: Number(r.special_amount || 0),
      gst_percent: Number(r.gst_percent || 0),
      cgst_rate: Number(r.cgst_rate || 0),
      cgst_amount: Number(r.cgst_amount || 0),
      sgst_rate: Number(r.sgst_rate || 0),
      sgst_amount: Number(r.sgst_amount || 0),
      igst_rate: Number(r.igst_rate || 0),
      igst_amount: Number(r.igst_amount || 0),
      additional_tax: Number(r.additional_tax || 0),
      lorry_hire: Number(r.lorry_hire || 0),
      fob_value: Number(r.fob_value || 0),
      bank_charges: Number(r.bank_charges || 0),
      discount: Number(r.discount || 0),
      net_amount: Number(r.net_amount || 0),
      manual_do: String(r.manual_do || 'No'),
      remarks: String(r.remarks || ''),
      delete_reason: String(r.delete_reason || ''),
      authorised_by_ho: Boolean(r.authorised_by_ho),
    });
  };


  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!form.party_name.trim() || !form.quality_name.trim()) {
      notify('error', 'Party Name and Quality Name are required.');
      return;
    }
    setBusy(true);
    try {
      if (form.id) {
        await apiPut(`/velora/proformas/${form.id}`, form);
        notify('success', `Proforma Invoice ${form.prof_inv_no} updated.`);
      } else {
        const created = await apiPost<Record<string, unknown>>('/velora/proformas', form);
        notify('success', `Proforma Invoice ${String(created.prof_inv_no)} saved.`);
      }
      setIsDirty(false);
      await loadData();
      await reloadLookups();
      if (submitMode === 'save_new') {
        setForm(blankForm(nextNo));
        setIdx(-1);
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save proforma.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSaveAction('save');
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete?.id) return;
    setBusy(true);
    try {
      await apiDelete(`/velora/proformas/${confirmDelete.id}`);
      notify('success', `Proforma ${String(confirmDelete.prof_inv_no)} deleted.`);
      setConfirmDelete(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete proforma.');
    } finally {
      setBusy(false);
    }
  };

  const kpis = useMemo(() => {
    let totalWt = 0;
    let totalNetAmt = 0;
    let localCnt = 0;
    let exportCnt = 0;
    for (const r of rows) {
      totalWt += Number(r.net_weight_mt || 0);
      totalNetAmt += Number(r.net_amount || 0);
      const st = String(r.sale_type || '').toLowerCase();
      if (st.includes('export')) exportCnt++;
      else localCnt++;
    }
    return {
      totalWt: roundDecimal(totalWt, 3),
      totalNetAmt: roundDecimal(totalNetAmt, 2),
      localCnt,
      exportCnt,
    };
  }, [rows]);

  const proformaColumns: TableColumnDef[] = useMemo(() => [
    { key: 'prof_inv_no', label: 'Prof. Inv. No.' },
    { key: 'prof_inv_date', label: 'Date', type: 'date' },
    { key: 'sale_type', label: 'Sale Type', type: 'status' },
    { key: 'party_name', label: 'Party Name' },
    { key: 'broker_name', label: 'Broker' },
    { key: 'quality_name', label: 'Quality' },
    { key: 'net_weight_mt', label: 'Net Wt (MT)', type: 'number', summable: true },
    { key: 'total_material_value', label: 'Material Val (₹)', type: 'currency', summable: true },
    { key: 'net_amount', label: 'Net Amount (₹)', type: 'currency', summable: true },
    {
      key: 'authorised_by_ho',
      label: 'HO Auth',
      render: (r) => (
        <ErpBadge tone={r.authorised_by_ho ? 'success' : 'neutral'}>
          {r.authorised_by_ho ? 'Yes' : 'No'}
        </ErpBadge>
      ),
    },
  ], []);

  const canAdd = can('VELORA_PROFORMA', 'add');
  const canEdit = can('VELORA_PROFORMA', 'edit');
  const canDelete = can('VELORA_PROFORMA', 'delete');

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="Proforma Invoice (Lorry Pass) Management"
        subtitle="Delivery instruction, proforma billing, packaging details, and tax calculations"
        recordCount={rows.length}
        onNewEntry={() => {
          setIdx(-1);
          setForm(blankForm(nextNo));
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New Proforma Invoice"
        onRefresh={loadData}
        isRefreshing={busy}
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Proformas',
            value: rows.length,
            subtext: `${kpis.localCnt} Local / ${kpis.exportCnt} Export`,
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'Total Weight',
            value: `${kpis.totalWt.toLocaleString('en-IN', { minimumFractionDigits: 3 })} MT`,
            subtext: 'Net dispatch volume',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
          {
            label: 'Total Net Value',
            value: formatINR(kpis.totalNetAmt),
            subtext: 'Inclusive of taxes & cess',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'Active Dispatches',
            value: rows.filter((r) => !r.authorised_by_ho).length,
            subtext: 'Pending HO auth / lorry pass',
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={rows}
        columns={proformaColumns}
        searchable={true}
        exportable={true}
        exportFilename="Proforma_Invoices"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateRecord(r, rows.findIndex((x) => x.id === r.id));
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateRecord(r, rows.findIndex((x) => x.id === r.id));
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
        title="Proforma Invoice Cum Delivery Instruction (Lorry Pass)"
        subtitle="Record the buyer, goods and charges for the lorry pass."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setForm(blankForm(nextNo));
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <ERPSectionNav
          items={[
            { id: 'pf-sec-1', step: 1, label: 'Proforma Refs' },
            { id: 'pf-sec-2', step: 2, label: 'Party & Quality' },
            { id: 'pf-sec-3', step: 3, label: 'Goods & Packing' },
            { id: 'pf-sec-4', step: 4, label: 'Weights & GST' },
            { id: 'pf-sec-5', step: 5, label: 'Remarks & Auth' },
          ]}
        />
        <fieldset disabled={formMode === 'view'} className="space-y-3">

          <ERPFormSection
            id="pf-sec-1"
            stepNumber={1}
            tone="coral"
            icon={<FileText className="w-3.5 h-3.5" />}
            title="Proforma Header, D.O. & Contract References"
            subtitle="Document numbering, SDO/PDO instructions, and linked contract or allocation"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Prof. Inv. No." className="lg:col-span-3">
                <input className={monoInputCls} value={form.prof_inv_no} onChange={(e) => setForm({ ...form, prof_inv_no: e.target.value })} />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-3">
                <input type="date" className={monoInputCls} value={form.prof_inv_date} onChange={(e) => setForm({ ...form, prof_inv_date: e.target.value })} />
              </FieldRow>
              <FieldRow label="Sale Type" className="lg:col-span-3">
                <select
                  className={inputCls}
                  value={form.sale_type}
                  onChange={(e) => setForm((p) => recalcTotals({ ...p, sale_type: e.target.value }))}
                >
                  <option value="Local">Local</option>
                  <option value="Government">Government</option>
                  <option value="Export">Export</option>
                </select>
              </FieldRow>
              <FieldRow label="Manual D.O" className="lg:col-span-3">
                <select className={inputCls} value={form.manual_do} onChange={(e) => setForm({ ...form, manual_do: e.target.value })}>
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </FieldRow>

              <FieldRow label="S.D.O No." className="lg:col-span-4">
                <input className={monoInputCls} value={form.sdo_no} onChange={(e) => setForm({ ...form, sdo_no: e.target.value })} />
              </FieldRow>
              <FieldRow label="P.D.O No." className="lg:col-span-4">
                <input className={monoInputCls} value={form.pdo_no} onChange={(e) => setForm({ ...form, pdo_no: e.target.value })} />
              </FieldRow>
              <FieldRow label="P.D.O Date" className="lg:col-span-4">
                <input type="date" className={monoInputCls} value={form.pdo_date} onChange={(e) => setForm({ ...form, pdo_date: e.target.value })} />
              </FieldRow>

              <FieldRow label="Our Contract No." className="lg:col-span-4">
                <F11TriggerInput
                  compactTag
                  value={form.our_contract_no}
                  onChange={(v) => {
                    const trimmed = v.trim().toLowerCase();
                    const match = trimmed
                      ? lookups?.contracts.find((c) => String(c.document_number || '').trim().toLowerCase() === trimmed)
                      : undefined;
                    if (match) {
                      applyContractRecord(match as Record<string, unknown>, v);
                    } else {
                      setIsDirty(true);
                      setForm((prev) => ({ ...prev, our_contract_no: v }));
                    }
                  }}
                  placeholder="Select Contract via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Sales Contracts',
                      rows: (lookups?.contracts || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'document_number', label: 'Contract No.' },
                        { key: 'contract_date', label: 'Date' },
                        { key: 'customer_name', label: 'Party' },
                        { key: 'product_name', label: 'Quality' },
                        { key: 'rate_per_mt', label: 'Rate/MT' },
                      ],
                      onSelect: (r) => applyContractRecord(r),
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-2">
                <input type="date" className={monoInputCls} value={form.contract_date} onChange={(e) => setForm({ ...form, contract_date: e.target.value })} />
              </FieldRow>
              <FieldRow label="Allocation No." className="lg:col-span-3">
                <input className={monoInputCls} value={form.allocation_no} onChange={(e) => setForm({ ...form, allocation_no: e.target.value })} />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-3">
                <input type="date" className={monoInputCls} value={form.allocation_date} onChange={(e) => setForm({ ...form, allocation_date: e.target.value })} />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="pf-sec-2"
            stepNumber={2}
            tone="ocean"
            icon={<Building2 className="w-3.5 h-3.5" />}
            title="Party, Consignee, Broker & Quality Details"
            subtitle="Buyer and shipping destinations, NAFED designation, and quality master"
            rightSlot={
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-teal-700 dark:text-teal-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.is_nafed}
                  onChange={(e) => setForm({ ...form, is_nafed: e.target.checked })}
                  className="rounded border-[var(--velora-border-strong)] accent-[#167FA8]"
                />
                Is Nafed
              </label>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Party Name" required className="lg:col-span-6">
                <F11TriggerInput
                  value={form.party_name}
                  onChange={(v) => setForm({ ...form, party_name: v })}
                  placeholder="Select Party via F11..."
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Buyer / Party Master',
                      rows: (lookups?.customers || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Party Name' },
                        { key: 'city', label: 'City' },
                        { key: 'state', label: 'State' },
                      ],
                      onSelect: (r) =>
                        setForm((p) =>
                          recalcTotals({
                            ...p,
                            customer_id: String(r.id),
                            party_name: String(r.name),
                            party_address: String(r.address || `${r.city || ''}, ${r.state || ''}`),
                            city: String(r.city || ''),
                            state: String(r.state || ''),
                            shipping_address: String(r.address || `${r.city || ''}, ${r.state || ''}`),
                          })
                        ),
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="City" className="lg:col-span-3">
                <input className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              </FieldRow>
              <FieldRow label="State" className="lg:col-span-3">
                <input
                  className={inputCls}
                  value={form.state}
                  onChange={(e) => setForm((p) => recalcTotals({ ...p, state: e.target.value }))}
                />
              </FieldRow>

              <FieldRow label="Party Address" className="lg:col-span-6">
                <textarea rows={2} className={inputCls} value={form.party_address} onChange={(e) => setForm({ ...form, party_address: e.target.value })} />
              </FieldRow>
              <FieldRow label="Shipping Address" className="lg:col-span-6">
                <textarea rows={2} className={inputCls} value={form.shipping_address} onChange={(e) => setForm({ ...form, shipping_address: e.target.value })} />
              </FieldRow>

              <FieldRow label="Broker Name" className="lg:col-span-4">
                <F11TriggerInput
                  value={form.broker_name}
                  onChange={(v) => setForm({ ...form, broker_name: v })}
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Broker Master',
                      rows: (lookups?.brokers || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Broker Name' },
                      ],
                      onSelect: (r) => setForm({ ...form, broker_id: String(r.id), broker_name: String(r.name) }),
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Quality Name" className="lg:col-span-4">
                <F11TriggerInput
                  value={form.quality_name}
                  onChange={(quality_name) => setForm((current) => recalcTotals({ ...current, quality_name }, true, 'quality'))}
                  onOpenLookup={() => setLookupModal({
                    title: 'Jute Quality / Product Master',
                    rows: ((lookups?.qualities?.length ? lookups.qualities : lookups?.products) || []) as Array<Record<string, unknown>>,
                    columns: [{ key: 'code', label: 'Quality ID' }, { key: 'name', label: 'Quality Name' }, { key: 'hsn_code', label: 'HSN Code' }],
                    onSelect: (r) => setForm((current) =>
                      recalcTotals(
                        {
                          ...current,
                          product_id: String(r.id),
                          quality_name: String(r.name),
                          details: { ...current.details, hsn_code: String(r.hsn_code || '') },
                        },
                        true,
                        'quality'
                      )
                    ),
                  })}
                />
              </FieldRow>
              <FieldRow label="Party's Quality Name" className="lg:col-span-4">
                <input className={inputCls} value={form.party_quality_name} onChange={(e) => setForm({ ...form, party_quality_name: e.target.value })} />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="pf-sec-3"
            stepNumber={3}
            tone="rose"
            icon={<Package className="w-3.5 h-3.5" />}
            title="Goods, Packing & Dispatch Specification"
            subtitle="Packing master, lorry pass dispatch parameters, handling, and branding fields"
          >
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <FieldRow label="Packing" className="sm:col-span-2 lg:col-span-4">
                  <F11TriggerInput
                    value={form.packing_name}
                    onChange={(v) => setForm((p) => recalcTotals({ ...p, packing_name: v }, true, 'packing'))}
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
                        onSelect: (r) =>
                          setForm((p) =>
                            recalcTotals(
                              {
                                ...p,
                                packing_code: String(r.code),
                                packing_name: String(r.packing || r.name),
                              },
                              true,
                              'packing'
                            )
                          ),
                      })
                    }
                  />
                </FieldRow>
                {renderDetails(proformaGoodsFields)}
              </div>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="pf-sec-4"
            stepNumber={4}
            tone="coral"
            icon={<Calculator className="w-3.5 h-3.5" />}
            title="Weights, Commercial Charges & GST Matrix"
            subtitle="Weight reconciliation, material valuation, surcharges, GST split, and net payable"
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <FieldRow label="Net Weight (in M.Ton)" className="lg:col-span-3">
                  <NumericInput
                    step="0.001"
                    className={monoInputCls}
                    value={form.net_weight_mt}
                    onChange={(e) => setForm((p) => recalcTotals({ ...p, net_weight_mt: Number(e.target.value) || 0 }, true, 'net_weight'))}
                  />
                </FieldRow>
                <FieldRow label="Gross Weight (in M.Ton)" className="lg:col-span-3">
                  <NumericInput
                    step="0.001"
                    className={monoInputCls}
                    value={form.gross_weight_mt}
                    onChange={(e) => setForm({ ...form, gross_weight_mt: Number(e.target.value) || 0 })}
                  />
                </FieldRow>
                <FieldRow label="Quantity (MYP / UOM)" className="lg:col-span-3">
                  <div className="flex gap-1.5 min-w-0">
                    <NumericInput
                      className={`${monoInputCls} flex-1 min-w-0`}
                      value={form.quantity}
                      onChange={(e) => setForm((p) => recalcTotals({ ...p, quantity: Number(e.target.value) || 0 }, true, 'qty'))}
                    />
                    <select
                      className={`${inputCls} w-[84px] shrink-0`}
                      value={form.qty_uom}
                      onChange={(e) => setForm((p) => recalcTotals({ ...p, qty_uom: e.target.value }, true, 'uom'))}
                    >
                      <option value="Bales">Bales</option>
                      <option value="Rolls">Rolls</option>
                      <option value="Bags">Bags</option>
                      <option value="M.Ton">M.Ton</option>
                      <option value="Pieces">Pieces</option>
                      <option value="Truss">Truss</option>
                      {!['Bales', 'Rolls', 'Bags', 'M.Ton'].includes(form.qty_uom) && form.qty_uom && (
                        <option value={form.qty_uom}>{form.qty_uom}</option>
                      )}
                    </select>
                  </div>
                </FieldRow>
                <FieldRow label="Meters" className="lg:col-span-3">
                  <NumericInput step="0.01" className={monoInputCls} value={form.meters} onChange={(e) => setForm({ ...form, meters: Number(e.target.value) || 0 })} />
                </FieldRow>

                <FieldRow label="Rate" className="lg:col-span-4">
                  <div className="flex gap-1.5 items-center min-w-0">
                    <NumericInput
                      step="0.001"
                      className={`${monoInputCls} flex-1 min-w-0`}
                      value={form.rate}
                      onChange={(e) => setForm((p) => recalcTotals({ ...p, rate: Number(e.target.value) || 0 }, true, 'rate'))}
                    />
                    <span className="text-xs text-[var(--velora-ink-muted)] shrink-0">/</span>
                    <input className={`${inputCls} w-[88px] shrink-0`} value={form.rate_per_uom} onChange={(e) => setForm({ ...form, rate_per_uom: e.target.value })} />
                  </div>
                </FieldRow>
                <FieldRow label="Total Material Value" className="lg:col-span-4">
                  <NumericInput step="0.01" className={monoInputCls} value={form.total_material_value} onChange={(e) => setForm((p) => recalcTotals({ ...p, total_material_value: Number(e.target.value) || 0 }))} />
                </FieldRow>
                <FieldRow label="GST Percent" className="lg:col-span-4">
                  <select
                    className={inputCls}
                    value={form.gst_percent}
                    onChange={(e) => setForm((p) => recalcTotals({ ...p, gst_percent: Number(e.target.value) || 0 }))}
                  >
                    <option value={0}>0% (Exempt / Export)</option>
                    <option value={5}>5% (Standard Jute)</option>
                    <option value={12}>12%</option>
                    <option value={18}>18%</option>
                  </select>
                </FieldRow>

                <FieldRow label={isRollsUnit(form.qty_uom) || isBaleUnit(form.qty_uom) ? 'Basic (Rate / MT)' : 'Basic'} className="lg:col-span-2">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.basic_amount}
                    onChange={(e) =>
                      setForm((p) => recalcTotals({ ...p, basic_amount: Number(e.target.value) || 0 }, isBaleUnit(p.qty_uom), 'basic'))
                    }
                  />
                </FieldRow>
                <FieldRow label="Cess" className="lg:col-span-2">
                  <NumericInput step="0.01" className={monoInputCls} value={form.cess_amount} onChange={(e) => setForm((p) => recalcTotals({ ...p, cess_amount: Number(e.target.value) || 0 }))} />
                </FieldRow>
                <FieldRow label="Special" className="lg:col-span-2">
                  <NumericInput step="0.01" className={monoInputCls} value={form.special_amount} onChange={(e) => setForm((p) => recalcTotals({ ...p, special_amount: Number(e.target.value) || 0 }))} />
                </FieldRow>
                <FieldRow label="Additional Tax" className="lg:col-span-2">
                  <NumericInput step="0.01" className={monoInputCls} value={form.additional_tax} onChange={(e) => setForm((p) => recalcTotals({ ...p, additional_tax: Number(e.target.value) || 0 }))} />
                </FieldRow>
                <FieldRow label="Lorry Hire" className="lg:col-span-2">
                  <NumericInput step="0.01" className={monoInputCls} value={form.lorry_hire} onChange={(e) => setForm((p) => recalcTotals({ ...p, lorry_hire: Number(e.target.value) || 0 }))} />
                </FieldRow>
                <FieldRow label="Bank Charges" className="lg:col-span-2">
                  <NumericInput step="0.01" className={monoInputCls} value={form.bank_charges} onChange={(e) => setForm((p) => recalcTotals({ ...p, bank_charges: Number(e.target.value) || 0 }))} />
                </FieldRow>

                <FieldRow label="Discount" className="lg:col-span-3">
                  <NumericInput step="0.01" className={monoInputCls} value={form.discount} onChange={(e) => setForm((p) => recalcTotals({ ...p, discount: Number(e.target.value) || 0 }))} />
                </FieldRow>
                <FieldRow label="F.O.B Value" className="lg:col-span-3">
                  <NumericInput step="0.01" className={monoInputCls} value={form.fob_value} onChange={(e) => setForm({ ...form, fob_value: Number(e.target.value) || 0 })} />
                </FieldRow>
                <FieldRow label="Taxable Amount" className="lg:col-span-3">
                  <output className={`${calcInputCls} flex items-center`}>{taxableAmount(form) === 0 ? '' : taxableAmount(form).toFixed(2)}</output>
                </FieldRow>
                <FieldRow label="Net Amount" className="lg:col-span-3">
                  <NumericInput step="0.01" className={`${calcInputCls} text-[var(--velora-coral)]`} value={form.net_amount} onChange={(e) => setForm({ ...form, net_amount: Number(e.target.value) || 0 })} />
                </FieldRow>
              </div>

              {/* GST Split Matrix */}
              <div className="rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-alt)] p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--velora-ocean)] mb-2">
                  GST Tax Split Matrix ({form.gst_percent}% Applicable Rate)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <FieldRow label="CGST Rate %">
                      <NumericInput step="0.01" className={monoInputCls} value={form.cgst_rate} onChange={(e) => setForm({ ...form, cgst_rate: Number(e.target.value) || 0 })} />
                    </FieldRow>
                    <FieldRow label="CGST Amount">
                      <NumericInput step="0.01" className={monoInputCls} value={form.cgst_amount} onChange={(e) => setForm({ ...form, cgst_amount: Number(e.target.value) || 0 })} />
                    </FieldRow>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <FieldRow label="SGST Rate %">
                      <NumericInput step="0.01" className={monoInputCls} value={form.sgst_rate} onChange={(e) => setForm({ ...form, sgst_rate: Number(e.target.value) || 0 })} />
                    </FieldRow>
                    <FieldRow label="SGST Amount">
                      <NumericInput step="0.01" className={monoInputCls} value={form.sgst_amount} onChange={(e) => setForm({ ...form, sgst_amount: Number(e.target.value) || 0 })} />
                    </FieldRow>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <FieldRow label="IGST Rate %">
                      <NumericInput step="0.01" className={monoInputCls} value={form.igst_rate} onChange={(e) => setForm({ ...form, igst_rate: Number(e.target.value) || 0 })} />
                    </FieldRow>
                    <FieldRow label="IGST Amount">
                      <NumericInput step="0.01" className={monoInputCls} value={form.igst_amount} onChange={(e) => setForm({ ...form, igst_amount: Number(e.target.value) || 0 })} />
                    </FieldRow>
                  </div>
                </div>
              </div>

              <ERPFinancialSummary
                title="Proforma Billing Summary"
                rows={[
                  { label: 'Material Value', value: formatINR(form.total_material_value) },
                  { label: 'Taxable Base', value: formatINR(taxableAmount(form)), emphasis: 'ocean' },
                  { label: 'Total GST', value: formatINR(form.cgst_amount + form.sgst_amount + form.igst_amount) },
                  { label: 'Lorry & Bank', value: formatINR(form.lorry_hire + form.bank_charges + form.additional_tax) },
                  { label: 'Discount', value: formatINR(form.discount), emphasis: 'muted' },
                ]}
                totalLabel="Net Payable"
                totalValue={formatINR(form.net_amount)}
              />
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="pf-sec-5"
            stepNumber={5}
            tone="lavender"
            icon={<ClipboardCheck className="w-3.5 h-3.5" />}
            title="Remarks, HO Authorisation & Record Browse"
            subtitle="Delivery pass remarks, HO clearance, and previous/next record browsing"
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <FieldRow label="Remarks">
                  <input className={inputCls} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
                </FieldRow>
                <FieldRow label="Delete Reason">
                  <input className={inputCls} value={form.delete_reason} onChange={(e) => setForm({ ...form, delete_reason: e.target.value })} />
                </FieldRow>
              </div>

              <div className="pt-2 border-t border-[var(--velora-border)] flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--velora-ink)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.authorised_by_ho}
                    onChange={(e) => setForm({ ...form, authorised_by_ho: e.target.checked })}
                    className="rounded border-[var(--velora-border-strong)] accent-[#E6324B]"
                  />
                  Authorised by HO
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (rows.length === 0) return;
                      const target = idx <= 0 ? rows.length - 1 : idx - 1;
                      populateRecord(rows[target], target);
                    }}
                    className="velora-btn-outline"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (rows.length === 0) return;
                      const target = idx >= rows.length - 1 || idx === -1 ? 0 : idx + 1;
                      populateRecord(rows[target], target);
                    }}
                    className="velora-btn-outline"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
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
                Are you sure you want to delete proforma invoice <span className="font-semibold text-[var(--velora-coral)]">{String(confirmDelete.prof_inv_no || confirmDelete.id)}</span>? This action cannot be undone.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="velora-btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteDelete}
                  disabled={busy}
                  className="velora-btn-primary"
                >
                  {busy ? 'Deleting...' : 'Delete Proforma'}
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
// 4. TAX INVOICE ENTRY (GH/26-27/XXXX & EXP/26-27/XXXX)
// ============================================================================
const HIDDEN_DISPATCH_KEYS = new Set([
  'consignment_no',
  'consignment_date',
  'ar_no',
  'ar_date',
  'shipping_state_code',
  'colour_code',
]);

const REUSABLE_TRANSPORT_KEYS = [
  'transporter_name',
  'transporter_address',
  'transporter_gstin',
  'transport_mode',
  'vehicle_no',
  'destination',
  'shipping_pin',
  'distance_km',
] as const;

function pickReusableTransport(source?: Record<string, unknown> | null): InvoiceDispatchDetails | null {
  if (!source) return null;
  const picked: InvoiceDispatchDetails = {};
  let hasAny = false;
  for (const key of REUSABLE_TRANSPORT_KEYS) {
    const val = source[key];
    if (typeof val === 'string' && val.trim()) {
      picked[key] = val.trim();
      hasAny = true;
    }
  }
  return hasAny ? picked : null;
}

const readOnlyInputCls = 'velora-readonly-input font-sans';
const readOnlyMonoInputCls = 'velora-readonly-input';

export function TaxInvoiceEntryPage({ onNavigate }: VeloraPageProps) {
  const { notify, can } = useAuth();
  const { lookups, error: lookupsError, reload: reloadLookups } = useVeloraLookups();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [nextLocalNo, setNextLocalNo] = useState('GH/26-27/0430');
  const [nextGovernmentNo, setNextGovernmentNo] = useState('JC/26-27/0001');
  const [nextExportNo, setNextExportNo] = useState('EXP/26-27/0007');
  const [idx, setIdx] = useState<number>(-1);
  const [busy, setBusy] = useState(false);
  const [above50L, setAbove50L] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit' | 'view' | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Record<string, unknown> | null>(null);
  const [lookupModal, setLookupModal] = useState<LookupSpec>(null);
  const [lastDispatchDefaults, setLastDispatchDefaults] = useState<InvoiceDispatchDetails | null>(null);
  const [savedOriginalUnits, setSavedOriginalUnits] = useState<{
    packing_unit: string;
    quantity_unit: string;
    unit_name: string;
  } | null>(null);
  const [manualMaterialOverride, setManualMaterialOverride] = useState(false);
  const [manualTaxableOverride, setManualTaxableOverride] = useState(false);
  const [manualPShtOverride, setManualPShtOverride] = useState(false);
  const [manualTcsOverride, setManualTcsOverride] = useState(false);
  const [manualGrossOverride, setManualGrossOverride] = useState(false);
  const [manualFobOverride, setManualFobOverride] = useState(false);

  const savedTransporters = useMemo(() => {
    const byName = new Map<string, { id: string; code: string; name: string; address: string; gstin: string }>();
    for (const t of lookups?.transporters || []) {
      const name = String(t.name || '').trim();
      if (!name) continue;
      byName.set(name.toLowerCase(), {
        id: String(t.id),
        code: String(t.code || 'TRN'),
        name,
        address: String(t.address || ''),
        gstin: String(t.gstin || ''),
      });
    }
    for (const r of [...rows].reverse()) {
      const name = String(r.transporter_name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const addr = String(r.transporter_address || '').trim();
      const gstin = String(r.transporter_gstin || '').trim();
      const existing = byName.get(key);
      if (!existing) {
        byName.set(key, { id: `row-trn-${byName.size + 1}`, code: 'SAVED', name, address: addr, gstin });
      } else {
        if (!existing.address && addr) existing.address = addr;
        if (!existing.gstin && gstin) existing.gstin = gstin;
      }
    }
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [lookups?.transporters, rows]);

  const classifiedUnitSets = useMemo(
    () =>
      buildClassifiedUnitSets(
        [...(lookups?.unit_master || []), ...(lookups?.units_of_measure || [])],
        PACKING_UNITS,
        TAX_INVOICE_QUANTITY_UNITS
      ),
    [lookups?.unit_master, lookups?.units_of_measure]
  );

  const activeMeasurementUnits = classifiedUnitSets.measurementUnits;
  const activePhysicalPackingUnits = classifiedUnitSets.physicalUnits;

  const defaultMeasurementUnit = useMemo(
    () => activeMeasurementUnits.find((u) => /^(meter|metre|mtr)/i.test(u)) || activeMeasurementUnits[0] || 'Meter',
    [activeMeasurementUnits]
  );

  const defaultPhysicalUnit = useMemo(
    () => activePhysicalPackingUnits.find((u) => /^bales?$/i.test(u)) || activePhysicalPackingUnits[0] || 'Bales',
    [activePhysicalPackingUnits]
  );

  const getTodayIsoDate = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const blankForm = (docNo: string, channel = 'Local', presetDispatch?: InvoiceDispatchDetails | null) => {
    const today = getTodayIsoDate();
    return {
      id: '',
      dispatch_details: {
        ...(presetDispatch || {}),
        transport_mode: channel === 'Local' ? 'Road' : (presetDispatch?.transport_mode || ''),
        consignment_date: today,
        ar_date: today,
      } as InvoiceDispatchDetails,
      remarks: '',
      sale_channel: channel,
      document_number: docNo,
      is_nafed: false,
      invoice_date: today,
      lorry_pass_no: '',
      lorry_pass_date: today,
      proforma_inv_no: '',
      proforma_inv_date: '',
      our_bill: '',
      party_contract_no: '',
      party_contract_date: '',
      our_contract_no: '',
      our_contract_date: today,
    pcso_no: '',
    order_qlty: '',
    pcso_date: '',
    allocation_no: '',
    customer_id: '',
    party_name: '',
    party_gstin: '',
    party_state_code: '',
    party_address: '',
    party_city: '',
    party_state: '',
    shipping_party_name: '',
    shipping_address: '',
    broker_name: '',
    broker_gstin: '',
    broker_state_code: '',
    product_id: '',
    quality_name: '',
    quality_type: 'Actual' as QualityCalculationType,
    quality_weight_per_bale: 0,
    hsn_code: '63051040',
    packing_code: '',
    packing_name: '',
    packing_qty: 0,
    packing_unit: defaultMeasurementUnit,
    no_of_unit: 0,
    unit_name: defaultPhysicalUnit,
    quantity_myp: 0,
    quantity_unit: defaultMeasurementUnit,
    net_weight_mt: 0,
    p_sht_unit: 'MT' as 'MT' | 'Kg',
    p_sht_input: 0,
    p_sht_mt: 0,
    gross_weight_mt: 0,
    p_sht_value: 0,
    rate_value: 0,
    rate_type_pct: 100,
    rate_basis: 'Auto' as RateBasis,
    material_value: 0,
    handling_charge_type: channel === 'Local' ? 'By Road' : '',
    handling_charge_val: 0,
    other_charges_sign: '+',
    other_charges_val: 0,
    total_dollar: 0,
    conversion_rate: 1,
    branding_charge_ps: 0,
    discount_amount: 0,
    fob_value: 0,
    taxable_value_inr: 0,
    gst_percent: channel === 'Export' ? 0 : 5,
    cgst_pct: 0,
    cgst_inr: 0,
    sgst_pct: 0,
    sgst_inr: 0,
    igst_pct: 0,
    igst_inr: 0,
    tcs_amount: 0,
    total_invoice_inr: 0,
      is_misc: false,
    };
  };

  const [form, setForm] = useState(() => blankForm('GH/26-27/0430', 'Local'));

  const resolveQualityWeightPerBale = (productId?: string, qualityName?: string): number => {
    const list = (lookups?.qualities?.length ? lookups.qualities : lookups?.products) || [];
    const pid = String(productId || '').trim();
    const qName = String(qualityName || '').trim().toLowerCase();
    const match =
      (pid ? list.find((item) => String(item.id) === pid || String(item.code) === pid) : undefined) ||
      (qName ? list.find((item) => String(item.name || '').trim().toLowerCase() === qName) : undefined);
    if (!match) return 0;
    const explicit = Number(match.weight_ton_per_bale || 0);
    if (explicit > 0) return explicit;
    return computeQualityWeightPerBaleMt({
      unit: match.unit,
      unitPerBale: match.unit_per_bale,
      gsm: match.gsm,
      width: match.width,
    });
  };

  const getNextDocNoForChannel = (
    channel: string,
    nums?: { nextLocalNo: string; nextGovernmentNo: string; nextExportNo: string }
  ) => {
    const local = nums?.nextLocalNo ?? nextLocalNo;
    const govt = nums?.nextGovernmentNo ?? nextGovernmentNo;
    const exp = nums?.nextExportNo ?? nextExportNo;
    if (channel === 'Export') return exp;
    if (channel === 'Government') return govt;
    return local;
  };

  const loadData = async () => {
    const res = await apiGet<{
      rows: Array<Record<string, unknown>>;
      nextLocalNo: string;
      nextGovernmentNo?: string;
      nextExportNo: string;
      lastDispatch?: Record<string, unknown> | null;
    }>('/velora/tax-invoices');
    const fetchedRows = res.rows || [];
    const localNo = res.nextLocalNo || 'GH/26-27/0430';
    const govtNo = res.nextGovernmentNo || 'JC/26-27/0001';
    const exportNo = res.nextExportNo || 'EXP/26-27/0007';
    let preset = pickReusableTransport(res.lastDispatch || null);
    if (!preset) {
      for (let i = fetchedRows.length - 1; i >= 0; i--) {
        const candidate = pickReusableTransport(fetchedRows[i]);
        if (candidate) {
          preset = candidate;
          break;
        }
      }
    }
    setRows(fetchedRows);
    setNextLocalNo(localNo);
    setNextGovernmentNo(govtNo);
    setNextExportNo(exportNo);
    setLastDispatchDefaults((prev) => preset || prev);
    if (idx === -1) {
      setManualMaterialOverride(false);
      setManualTaxableOverride(false);
      setManualPShtOverride(false);
      setManualTcsOverride(false);
      setManualGrossOverride(false);
      setManualFobOverride(false);
      setForm(blankForm(localNo, 'Local', preset));
    }
    return { rows: fetchedRows, nextLocalNo: localNo, nextGovernmentNo: govtNo, nextExportNo: exportNo, preset };
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (form.id || idx !== -1) return;
    setForm((prev) => {
      const nextPack = measurementSelectOptions.includes(prev.packing_unit) ? prev.packing_unit : defaultMeasurementUnit;
      const nextQty = measurementSelectOptions.includes(prev.quantity_unit) ? prev.quantity_unit : nextPack;
      const nextPhys = physicalUnitSelectOptions.includes(prev.unit_name) ? prev.unit_name : defaultPhysicalUnit;
      if (nextPack === prev.packing_unit && nextQty === prev.quantity_unit && nextPhys === prev.unit_name) {
        return prev;
      }
      return {
        ...prev,
        packing_unit: nextPack,
        quantity_unit: nextQty,
        unit_name: nextPhys,
      };
    });
  }, [form.id, idx, defaultMeasurementUnit, defaultPhysicalUnit, activeMeasurementUnits, activePhysicalPackingUnits]);

  const recalcInvoice = (
    next: typeof form,
    _buyerAbove50L = above50L,
    preserveStoredGross = false,
    options?: {
      manualMaterialValue?: boolean;
      preserveManualMaterial?: boolean;
      manualPShtValue?: boolean;
      manualTaxableValue?: boolean;
      preserveManualTaxable?: boolean;
      manualTcsValue?: boolean;
      preserveManualTcs?: boolean;
      manualGrossWeight?: boolean;
      preserveManualGross?: boolean;
      manualFobValue?: boolean;
      preserveManualFob?: boolean;
    }
  ) => {
    const netWt = Number(next.net_weight_mt || 0);
    const pShtMt = Number(next.p_sht_mt || 0);
    const keepManualGross = Boolean(
      preserveStoredGross || options?.manualGrossWeight || (options?.preserveManualGross && manualGrossOverride)
    );
    const grossWt = keepManualGross
      ? Math.max(0, roundDecimal(Number(next.gross_weight_mt) || 0, 3))
      : roundDecimal(netWt + pShtMt, 3);
    const packingQty = Number(next.packing_qty || 0);
    const noOfUnit = Number(next.no_of_unit || 0);
    const qtyMyp = Math.max(0, Number.isFinite(Number(next.quantity_myp)) ? Number(next.quantity_myp) : 0);
    const handlingType = String(next.handling_charge_type || '');
    const handlingVal = computeTaxInvoiceHandlingCharge(handlingType, qtyMyp, next.handling_charge_val);
    const brandingPrice = computeTaxInvoiceBrandingPrice(next.sale_channel, qtyMyp);
    const rate = Number(next.rate_value || 0);
    const custRecord = next.customer_id
      ? lookups?.customers.find((c) => c.id === next.customer_id)
      : undefined;
    const valuation = computeTaxInvoiceMaterialValuation({
      rateBasis: next.rate_basis,
      customerRateBasis: custRecord?.rate_basis,
      qualityType: next.quality_type,
      packingCode: next.packing_code,
      packingName: next.packing_name,
      packingQty,
      packingUnit: next.packing_unit,
      noOfUnit,
      unitName: next.unit_name,
      quantityMyp: qtyMyp,
      quantityUnit: next.quantity_unit || next.packing_unit,
      netWeightMt: netWt,
      pShtMt,
      rateValue: rate,
      rateTypePct: Number(next.rate_type_pct || 100),
      saleChannel: next.sale_channel,
      totalDollar: Number(next.total_dollar || 0),
      conversionRate: Number(next.conversion_rate || 1),
    });
    const hasAutoMatVal = (next.sale_channel === 'Export' && Number(next.total_dollar || 0) > 0) || rate > 0;
    const keepManualMaterial = Boolean(
      options?.manualMaterialValue || (options?.preserveManualMaterial && manualMaterialOverride)
    );
    const matVal = keepManualMaterial
      ? Math.max(0, roundDecimal(Number(next.material_value) || 0, 2))
      : hasAutoMatVal
      ? valuation.materialValue
      : 0;

    const pShtVal = options?.manualPShtValue
      ? Math.max(0, roundDecimal(Number(next.p_sht_value) || 0, 2))
      : rate > 0
      ? valuation.pShtValue
      : 0;

    const otherSigned = next.other_charges_sign === '-' ? -Number(next.other_charges_val || 0) : Number(next.other_charges_val || 0);
    const keepManualTaxable = options?.manualTaxableValue || (options?.preserveManualTaxable && manualTaxableOverride);
    const taxable = keepManualTaxable
      ? Math.max(0, roundDecimal(Number(next.taxable_value_inr) || 0, 2))
      : computeTaxInvoiceTaxableAmount({
          materialValue: matVal,
          handlingCharge: handlingVal,
          brandingCharge: brandingPrice,
          otherChargesSigned: otherSigned,
          discountAmount: Number(next.discount_amount || 0),
        });

    const keepManualFob = Boolean(options?.manualFobValue || (options?.preserveManualFob && manualFobOverride));
    const fobVal = keepManualFob
      ? Math.max(0, roundDecimal(Number(next.fob_value) || 0, 2))
      : computeTaxInvoiceFobValue(next.total_dollar, next.conversion_rate);

    const gstSplit = computeTaxInvoiceGstSplit({
      saleChannel: next.sale_channel,
      buyerStateCode: next.party_state_code,
      gstPercent: next.gst_percent,
      taxableAmount: taxable,
      tcsAmount: next.tcs_amount,
      above50L: false,
    });

    return {
      ...next,
      quality_type: valuation.qualityType,
      gross_weight_mt: grossWt,
      handling_charge_val: handlingVal,
      branding_charge_ps: brandingPrice,
      material_value: matVal,
      p_sht_value: pShtVal,
      fob_value: fobVal,
      taxable_value_inr: taxable,
      gst_percent: gstSplit.gstPercent,
      cgst_pct: gstSplit.cgstPct,
      cgst_inr: gstSplit.cgstAmt,
      sgst_pct: gstSplit.sgstPct,
      sgst_inr: gstSplit.sgstAmt,
      igst_pct: gstSplit.igstPct,
      igst_inr: gstSplit.igstAmt,
      tcs_amount: gstSplit.tcsAmt,
      total_invoice_inr: gstSplit.totalInvoiceAmt,
    };
  };

  const populateRecord = (r: Record<string, unknown>, newIdx: number) => {
    setIdx(newIdx);
    const ch = String(r.sale_channel || 'Domestic');
    const mappedChannel = ch === 'Domestic' ? 'Local' : ch;
    const cgstPct = Number(r.cgst_pct || 0);
    const sgstPct = Number(r.sgst_pct || 0);
    const igstPct = Number(r.igst_pct || 0);
    const savedDispatch = readInvoiceDispatchDetails(r);
    const buyerStateCode = normalizeBuyerStateCode(r.party_state_code ?? (r.party_gstin ? String(r.party_gstin).slice(0, 2) : ''));
    if (!savedDispatch.shipping_state_code && buyerStateCode) {
      savedDispatch.shipping_state_code = buyerStateCode;
    }
    const partyName = String(r.party_name || '');
    const packingUnit = String(r.packing_unit || r.quantity_unit || 'Meter');
    const quantityUnit = String(r.quantity_unit || packingUnit);
    const unitName = String(r.unit_name || 'Bales');
    const packingQty = Number(r.packing_qty || 0);
    const noOfUnit = Number(r.no_of_unit || 0);
    const quantityMyp = Number(r.quantity_myp || roundDecimal(packingQty * noOfUnit, 3));
    const pShtMt = Number(r.p_sht_mt || 0);
    const handlingType = String(r.handling_charge_type || '');
    const handlingVal = computeTaxInvoiceHandlingCharge(handlingType, quantityMyp, r.handling_charge_val);
    const brandingPrice = computeTaxInvoiceBrandingPrice(mappedChannel, quantityMyp);
    const matVal = Number(r.material_value || r.gross_value_inr || 0);
    const otherSigned = String(r.other_charges_sign || '+') === '-' ? -Number(r.other_charges_val || 0) : Number(r.other_charges_val || 0);
    const discAmt = Number(r.discount_amount || r.discount_value_inr || 0);
    const expectedTaxable = computeTaxInvoiceTaxableAmount({
      materialValue: matVal,
      handlingCharge: handlingVal,
      brandingCharge: brandingPrice,
      otherChargesSigned: otherSigned,
      discountAmount: discAmt,
    });
    const storedTaxable = roundDecimal(Math.max(0, Number(r.taxable_value_inr || 0)), 2);
    const loadedGstPct = mappedChannel === 'Export' ? 0 : roundDecimal(cgstPct + sgstPct + igstPct, 2);
    const storedTcs = roundDecimal(Math.max(0, Number(r.tcs_amount || 0)), 2);
    const isBuyer50L = Boolean(r.is_above_50l);
    const gstSplit = computeTaxInvoiceGstSplit({
      saleChannel: mappedChannel,
      buyerStateCode,
      gstPercent: loadedGstPct,
      taxableAmount: storedTaxable,
      tcsAmount: storedTcs,
      above50L: false,
    });
    const expectedAutoTcs =
      isBuyer50L && mappedChannel !== 'Export'
        ? roundDecimal((storedTaxable + gstSplit.totalGstAmt) * 0.001, 2)
        : 0;

    setSavedOriginalUnits({
      packing_unit: packingUnit,
      quantity_unit: quantityUnit,
      unit_name: unitName,
    });
    const storedRate = Number(r.rate_value || r.rate_per_mt || 0);
    const storedNetWt = Number(r.net_weight_mt || r.billed_qty_mt || 0);
    const autoGrossWt = roundDecimal(storedNetWt + pShtMt, 3);
    const storedGrossWt =
      r.gross_weight_mt !== undefined && r.gross_weight_mt !== null && r.gross_weight_mt !== ''
        ? Math.max(0, roundDecimal(Number(r.gross_weight_mt) || 0, 3))
        : autoGrossWt;
    const loadedTotalDollar = Number(r.total_dollar || 0);
    const loadedConvRate = Number(r.conversion_rate || r.exchange_rate || 1);
    const autoFob = computeTaxInvoiceFobValue(loadedTotalDollar, loadedConvRate);
    const storedFob =
      r.fob_value !== undefined && r.fob_value !== null && r.fob_value !== ''
        ? Math.max(0, roundDecimal(Number(r.fob_value) || 0, 2))
        : autoFob;
    const isFxAuto = mappedChannel === 'Export' && loadedTotalDollar > 0;
    setAbove50L(isBuyer50L);
    setManualMaterialOverride(storedRate === 0 && matVal > 0 && !isFxAuto);
    setManualPShtOverride(true);
    setManualTaxableOverride(Math.abs(storedTaxable - expectedTaxable) > 0.01);
    setManualTcsOverride(storedTcs > 0);
    setManualGrossOverride(Math.abs(storedGrossWt - autoGrossWt) > 0.0005);
    setManualFobOverride(Math.abs(storedFob - autoFob) > 0.01);
    setIsDirty(false);
    setForm({
      id: String(r.id || ''),
      dispatch_details: savedDispatch,
      remarks: String(r.remarks || ''),
      sale_channel: mappedChannel,
      document_number: String(r.document_number || ''),
      is_nafed: Boolean(r.is_nafed),
      invoice_date: String(r.invoice_date || ''),
      lorry_pass_no: String(r.lorry_pass_no || ''),
      lorry_pass_date: String(r.lorry_pass_date || ''),
      proforma_inv_no: String(r.proforma_inv_no || ''),
      proforma_inv_date: String(r.proforma_inv_date || ''),
      our_bill: String(r.our_bill || ''),
      party_contract_no: String(r.party_contract_no || ''),
      party_contract_date: String(r.party_contract_date || ''),
      our_contract_no: String(r.our_contract_no || ''),
      our_contract_date: String(r.our_contract_date || ''),
      pcso_no: String(r.pcso_no || ''),
      order_qlty: String(r.order_qlty || ''),
      pcso_date: String(r.pcso_date || ''),
      allocation_no: String(r.allocation_no || ''),
      customer_id: String(r.customer_id || ''),
      party_name: partyName,
      party_gstin: String(r.party_gstin || ''),
      party_state_code: buyerStateCode,
      party_address: String(r.party_address || ''),
      party_city: String(r.party_city || ''),
      party_state: String(r.party_state || ''),
      shipping_party_name: partyName,
      shipping_address: String(r.shipping_address || ''),
      broker_name: String(r.broker_name || ''),
      broker_gstin: String(r.broker_gstin || ''),
      broker_state_code: String(r.broker_state_code || ''),
      product_id: String(r.product_id || ''),
      quality_name: String(r.quality_name || r.prod_name || ''),
      quality_type: resolveTaxInvoiceQualityType(r.quality_type, r.packing_code, r.packing_name),
      quality_weight_per_bale: resolveQualityWeightPerBale(String(r.product_id || ''), String(r.quality_name || r.prod_name || '')),
      hsn_code: String(r.hsn_code || '63051040'),
      packing_code: String(r.packing_code || ''),
      packing_name: String(r.packing_name || ''),
      packing_qty: packingQty,
      packing_unit: packingUnit,
      no_of_unit: noOfUnit,
      unit_name: unitName,
      quantity_myp: quantityMyp,
      quantity_unit: quantityUnit,
      net_weight_mt: storedNetWt,
      p_sht_unit: 'MT',
      p_sht_input: pShtMt,
      p_sht_mt: pShtMt,
      gross_weight_mt: storedGrossWt,
      p_sht_value: Number(r.p_sht_value || 0),
      rate_value: Number(r.rate_value || r.rate_per_mt || 0),
      rate_type_pct: Number(r.rate_type_pct || 100),
      rate_basis: normalizeRateBasis(r.rate_basis),
      material_value: matVal,
      handling_charge_type: handlingType,
      handling_charge_val: handlingVal,
      other_charges_sign: String(r.other_charges_sign || '+'),
      other_charges_val: Number(r.other_charges_val || 0),
      total_dollar: loadedTotalDollar,
      conversion_rate: loadedConvRate,
      branding_charge_ps: brandingPrice,
      discount_amount: discAmt,
      fob_value: storedFob,
      taxable_value_inr: storedTaxable,
      gst_percent: gstSplit.gstPercent,
      cgst_pct: gstSplit.cgstPct,
      cgst_inr: gstSplit.cgstAmt,
      sgst_pct: gstSplit.sgstPct,
      sgst_inr: gstSplit.sgstAmt,
      igst_pct: gstSplit.igstPct,
      igst_inr: gstSplit.igstAmt,
      tcs_amount: gstSplit.tcsAmt,
      total_invoice_inr: gstSplit.totalInvoiceAmt,
      is_misc: Boolean(r.is_misc),
    });
  };

  const measurementSelectOptions = useMemo(() => {
    const opts = [...activeMeasurementUnits];
    if (form.id && savedOriginalUnits) {
      if (savedOriginalUnits.packing_unit && !opts.includes(savedOriginalUnits.packing_unit)) {
        opts.push(savedOriginalUnits.packing_unit);
      }
      if (savedOriginalUnits.quantity_unit && !opts.includes(savedOriginalUnits.quantity_unit)) {
        opts.push(savedOriginalUnits.quantity_unit);
      }
    }
    return opts;
  }, [activeMeasurementUnits, form.id, savedOriginalUnits]);

  const physicalUnitSelectOptions = useMemo(() => {
    const opts = [...activePhysicalPackingUnits];
    if (form.id && savedOriginalUnits?.unit_name && !opts.includes(savedOriginalUnits.unit_name)) {
      opts.push(savedOriginalUnits.unit_name);
    }
    return opts;
  }, [activePhysicalPackingUnits, form.id, savedOriginalUnits]);

  const handleSaveAction = async (submitMode: 'save' | 'save_new' | 'save_close' | 'draft' = 'save') => {
    if (!form.party_name.trim() || !form.quality_name.trim()) {
      notify('error', 'Party Name and Quality Name are required.');
      return;
    }
    if (!Number.isFinite(form.packing_qty) || form.packing_qty < 0) {
      notify('error', 'Packing must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(form.no_of_unit) || form.no_of_unit < 0) {
      notify('error', 'No. of Unit must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(form.quantity_myp) || form.quantity_myp < 0) {
      notify('error', 'Quantity (MYP) must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(form.net_weight_mt) || form.net_weight_mt < 0 || !Number.isFinite(form.p_sht_mt) || form.p_sht_mt < 0) {
      notify('error', 'Net Weight and P/SHT must be valid non-negative weights.');
      return;
    }
    if (!measurementSelectOptions.includes(form.packing_unit)) {
      notify('error', `Packing Unit must be an active unit (${activeMeasurementUnits.join(', ')}).`);
      return;
    }
    if (form.quantity_unit !== form.packing_unit) {
      notify('error', 'Packing Unit and Quantity Unit must match.');
      return;
    }
    if (!physicalUnitSelectOptions.includes(form.unit_name)) {
      notify('error', `Unit must be an active packing unit (${activePhysicalPackingUnits.join(', ')}).`);
      return;
    }
    if (form.dispatch_details.colour_code && !(GOVERNMENT_COLOUR_CODES as readonly string[]).includes(form.dispatch_details.colour_code)) {
      notify('error', 'Colour Code / PCSO must be one of the approved colour options.');
      return;
    }

    const normalizedForm = recalcInvoice(form, above50L, false, {
      preserveManualMaterial: true,
      preserveManualTaxable: true,
      preserveManualTcs: true,
      preserveManualGross: true,
      preserveManualFob: true,
    });
    const { quality_weight_per_bale: _qwb, ...formFields } = normalizedForm;
    const payload = {
      ...formFields,
      quantity_unit: normalizedForm.packing_unit,
      shipping_party_name: normalizedForm.party_name,
      gross_weight_mt: roundDecimal(Math.max(0, Number(normalizedForm.gross_weight_mt || 0)), 3),
      handling_charge_val: computeTaxInvoiceHandlingCharge(
        normalizedForm.handling_charge_type,
        normalizedForm.quantity_myp,
        normalizedForm.handling_charge_val
      ),
      branding_charge_ps: computeTaxInvoiceBrandingPrice(normalizedForm.sale_channel, normalizedForm.quantity_myp),
    };

    setBusy(true);
    try {
      if (form.id) {
        await apiPut(`/velora/tax-invoices/${form.id}`, payload);
        notify('success', `Tax Invoice ${form.document_number} updated.`);
      } else {
        const created = await apiPost<Record<string, unknown>>('/velora/tax-invoices', payload);
        notify('success', `Tax Invoice ${String(created.document_number)} posted.`);
      }
      const savedTransport = pickReusableTransport(form.dispatch_details);
      if (savedTransport) {
        setLastDispatchDefaults(savedTransport);
      }
      setIsDirty(false);
      const loaded = await loadData();
      await reloadLookups();
      if (submitMode === 'save_new') {
        const ch = form.sale_channel;
        const nextDoc = getNextDocNoForChannel(ch, loaded);
        const nextPreset = savedTransport || loaded.preset || lastDispatchDefaults;
        setSavedOriginalUnits(null);
        setManualMaterialOverride(false);
        setManualTaxableOverride(false);
        setManualPShtOverride(false);
        setManualTcsOverride(false);
        setManualGrossOverride(false);
        setManualFobOverride(false);
        setForm(blankForm(nextDoc, ch, nextPreset));
        setIdx(-1);
      } else {
        setFormMode(null);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save Tax Invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSaveAction('save');
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete?.id) return;
    setBusy(true);
    try {
      await apiDelete(`/velora/tax-invoices/${confirmDelete.id}`);
      notify('success', `Tax Invoice ${String(confirmDelete.document_number)} deleted.`);
      setConfirmDelete(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete Tax Invoice.');
    } finally {
      setBusy(false);
    }
  };

  const kpis = useMemo(() => {
    let totalWt = 0;
    let totalTaxable = 0;
    let totalInv = 0;
    let localCnt = 0;
    let exportCnt = 0;
    for (const r of rows) {
      totalWt += Number(r.net_weight_mt || r.billed_qty_mt || 0);
      totalTaxable += Number(r.taxable_value_inr || 0);
      totalInv += Number(r.total_invoice_inr || 0);
      const ch = String(r.sale_channel || '').toLowerCase();
      if (ch.includes('export')) exportCnt++;
      else localCnt++;
    }
    return {
      totalWt: roundDecimal(totalWt, 3),
      totalTaxable: roundDecimal(totalTaxable, 2),
      totalInv: roundDecimal(totalInv, 2),
      localCnt,
      exportCnt,
    };
  }, [rows]);

  const taxInvoiceColumns: TableColumnDef[] = useMemo(() => [
    { key: 'document_number', label: 'Tax Inv No.' },
    { key: 'invoice_date', label: 'Date', type: 'date' },
    { key: 'sale_channel', label: 'Channel', type: 'status' },
    { key: 'allocation_no', label: 'Allocation No.' },
    { key: 'party_name', label: 'Party Name' },
    { key: 'shipping_party_name', label: 'Shipping Party Name' },
    { key: 'quality_name', label: 'Quality' },
    { key: 'quality_type', label: 'Quality Type' },
    { key: 'packing_qty', label: 'Packing', type: 'number' },
    { key: 'packing_unit', label: 'Packing Unit' },
    { key: 'no_of_unit', label: 'No. of Unit', type: 'number' },
    { key: 'unit_name', label: 'Unit' },
    { key: 'quantity_myp', label: 'Quantity', type: 'number' },
    { key: 'quantity_unit', label: 'Quantity Unit' },
    { key: 'net_weight_mt', label: 'Net Wt (MT)', type: 'number', summable: true },
    { key: 'p_sht_mt', label: 'P/SHT (MT)', type: 'number' },
    { key: 'gross_weight_mt', label: 'Gross Wt (MT)', type: 'number', summable: true },
    { key: 'handling_charge_type', label: 'Transport Type' },
    { key: 'handling_charge_val', label: 'Handling (₹)', type: 'currency' },
    { key: 'branding_charge_ps', label: 'Branding (₹)', type: 'currency' },
    { key: 'taxable_value_inr', label: 'Taxable (₹)', type: 'currency', summable: true },
    { key: 'total_invoice_inr', label: 'Total Invoice (₹)', type: 'currency', summable: true },
    ...invoiceDispatchFields.map((field) => ({ key: field.key, label: field.label })),
    { key: 'remarks', label: 'Remarks' },
  ], []);

  const canAdd = can('VELORA_TAX_INVOICE', 'add');
  const canEdit = can('VELORA_TAX_INVOICE', 'edit');
  const canDelete = can('VELORA_TAX_INVOICE', 'delete');

  const applyPcsoRecord = (r: Record<string, unknown>, explicitPcsoNo?: string) => {
    const pcsoNo = explicitPcsoNo !== undefined ? explicitPcsoNo : String(r.jco_indent_number || '');
    const pcsoProductId = String(r.product_id || '').trim();
    const pcsoQualityName = String(r.product_name || r.quality_name || '').trim();
    const rawBales = r.allocated_bales ?? r.quantity;
    const hasBales =
      rawBales !== undefined &&
      rawBales !== null &&
      rawBales !== '' &&
      Number.isFinite(Number(rawBales)) &&
      Number(rawBales) >= 0;
    const pcsoBales = hasBales ? Number(rawBales) : undefined;
    const rawRate = r.rate_per_mt_inr ?? r.price;
    const hasRate =
      rawRate !== undefined &&
      rawRate !== null &&
      rawRate !== '' &&
      Number.isFinite(Number(rawRate)) &&
      Number(rawRate) >= 0;
    const pcsoRate = hasRate ? Number(rawRate) : undefined;
    const rawColour = String(r.colour_code || '').trim().toLowerCase();
    const matchedColour = GOVERNMENT_COLOUR_CODES.find((c) => c.toLowerCase() === rawColour);
    const qualityList = (lookups?.qualities?.length ? lookups.qualities : lookups?.products) || [];
    const qualityMatch =
      (pcsoProductId
        ? qualityList.find((item) => String(item.id) === pcsoProductId || String(item.code) === pcsoProductId)
        : undefined) ||
      (pcsoQualityName
        ? qualityList.find((item) => String(item.name || '').trim().toLowerCase() === pcsoQualityName.toLowerCase())
        : undefined);
    const wtPerBale = resolveQualityWeightPerBale(pcsoProductId, pcsoQualityName);
    const baleUnit = physicalUnitSelectOptions.find((u) => isBaleUnit(u));

    setIsDirty(true);
    setManualMaterialOverride(false);
    setManualTaxableOverride(false);
    if (wtPerBale > 0 && pcsoBales !== undefined) {
      setManualGrossOverride(false);
    }

    setForm((p) => {
      const nextNoOfUnit = pcsoBales !== undefined ? pcsoBales : p.no_of_unit;
      const nextRate = pcsoRate !== undefined ? pcsoRate : p.rate_value;
      const nextProductId = pcsoProductId || p.product_id;
      const nextQualityName = pcsoQualityName || p.quality_name;
      const nextOrderQlty = pcsoQualityName || p.order_qlty;
      const nextHsn = qualityMatch?.hsn_code ? String(qualityMatch.hsn_code) : p.hsn_code;
      const nextUnitName = pcsoBales !== undefined && baleUnit ? baleUnit : p.unit_name;
      const nextWeightPerBale = wtPerBale > 0 ? wtPerBale : p.quality_weight_per_bale;
      const shouldRecalcWeights = nextWeightPerBale > 0 && pcsoBales !== undefined;
      const nextNetWt = shouldRecalcWeights
        ? computeNetWeightFromQualityBales(nextWeightPerBale, nextNoOfUnit)
        : p.net_weight_mt;
      const nextPShtMt =
        shouldRecalcWeights && !manualPShtOverride
          ? computeDefaultPShtMt(nextNetWt)
          : p.p_sht_mt;
      const nextPackingQty = Number(p.packing_qty || 0);
      const nextQtyMyp =
        nextPackingQty > 0 && pcsoBales !== undefined
          ? roundDecimal(nextPackingQty * nextNoOfUnit, 3)
          : p.quantity_myp;

      return recalcInvoice(
        {
          ...p,
          pcso_no: pcsoNo,
          order_qlty: nextOrderQlty,
          pcso_date: String(r.order_date || p.pcso_date || ''),
          product_id: nextProductId,
          quality_name: nextQualityName,
          quality_weight_per_bale: nextWeightPerBale,
          hsn_code: nextHsn,
          no_of_unit: nextNoOfUnit,
          unit_name: nextUnitName,
          quantity_myp: nextQtyMyp,
          net_weight_mt: nextNetWt,
          p_sht_mt: nextPShtMt,
          p_sht_input: p.p_sht_unit === 'Kg' ? roundDecimal(nextPShtMt * 1000, 2) : nextPShtMt,
          rate_value: nextRate,
          dispatch_details: matchedColour
            ? { ...p.dispatch_details, colour_code: matchedColour }
            : p.dispatch_details,
        },
        above50L,
        false,
        {
          preserveManualGross: !shouldRecalcWeights,
          preserveManualFob: true,
        }
      );
    });
  };

  const updatePSht = (inputVal: number, unit: 'MT' | 'Kg') => {
    const safeInput = Number.isFinite(inputVal) && inputVal >= 0 ? inputVal : 0;
    const convertedMt = unit === 'Kg' ? roundDecimal(safeInput / 1000, 4) : roundDecimal(safeInput, 4);
    setIsDirty(true);
    setManualPShtOverride(true);
    setManualGrossOverride(false);
    setForm((p) =>
      recalcInvoice(
        {
          ...p,
          p_sht_unit: unit,
          p_sht_input: safeInput,
          p_sht_mt: convertedMt,
          p_sht_value: convertedMt === 0 ? 0 : p.p_sht_value,
        },
        above50L,
        false,
        { preserveManualMaterial: true, preserveManualTaxable: true, preserveManualFob: true }
      )
    );
  };

  return (
    <div className="space-y-4">
      <DashboardHeader
        title="Tax Invoice Management"
        subtitle="Manage statutory GST Tax Invoices, export billing, transport dispatch details, and register"
        recordCount={rows.length}
        onNewEntry={() => {
          setIdx(-1);
          setSavedOriginalUnits(null);
          setAbove50L(false);
          setManualMaterialOverride(false);
          setManualTaxableOverride(false);
          setManualPShtOverride(false);
          setManualTcsOverride(false);
          setManualGrossOverride(false);
          setManualFobOverride(false);
          setForm(blankForm(nextLocalNo, 'Local', lastDispatchDefaults));
          setIsDirty(false);
          setFormMode('create');
        }}
        newEntryLabel="+ New Tax Invoice"
        onRefresh={loadData}
        isRefreshing={busy}
      />

      <DashboardKpis
        items={[
          {
            label: 'Total Invoices',
            value: rows.length,
            subtext: `${kpis.localCnt} Local / ${kpis.exportCnt} Export`,
            tone: 'brand',
            icon: <FileSpreadsheet className="w-4 h-4 text-[#E6324B]" />,
          },
          {
            label: 'Total Billed Weight',
            value: `${kpis.totalWt.toLocaleString('en-IN', { minimumFractionDigits: 3 })} MT`,
            subtext: 'Dispatched finished goods',
            tone: 'info',
            icon: <Layers className="w-4 h-4 text-sky-600" />,
          },
          {
            label: 'Taxable Turnover',
            value: formatINR(kpis.totalTaxable),
            subtext: 'Excluding taxes & cess',
            tone: 'success',
            icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
          },
          {
            label: 'Gross Invoice Value',
            value: formatINR(kpis.totalInv),
            subtext: 'Total GST invoiced amount',
            tone: 'warning',
            icon: <Filter className="w-4 h-4 text-amber-600" />,
          },
        ]}
      />

      <EnterpriseTable
        data={rows}
        columns={taxInvoiceColumns}
        searchable={true}
        exportable={true}
        exportFilename="Tax_Invoices"
        rowActions={[
          {
            label: 'View',
            icon: <Eye className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateRecord(r, rows.findIndex((x) => x.id === r.id));
              setFormMode('view');
            },
          },
          {
            label: 'Edit',
            icon: <Edit className="w-3.5 h-3.5" />,
            onClick: (r) => {
              populateRecord(r, rows.findIndex((x) => x.id === r.id));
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
        title="Tax Invoice Entry"
        subtitle="Local, government and export invoices · Press F11 in lookup fields to select a record."
        mode={formMode || 'create'}
        isDirty={isDirty}
        onClose={() => setFormMode(null)}
        onSave={() => handleSaveAction('save')}
        onSaveAndNew={() => handleSaveAction('save_new')}
        onReset={() => {
          setSavedOriginalUnits(null);
          setManualMaterialOverride(false);
          setManualTaxableOverride(false);
          setManualPShtOverride(false);
          setManualTcsOverride(false);
          setManualGrossOverride(false);
          setManualFobOverride(false);
          setForm(blankForm(nextLocalNo, 'Local'));
          setIsDirty(false);
        }}
        busy={busy}
        disabled={formMode === 'view'}
      >
        <ERPSectionNav
          items={[
            { id: 'tx-sec-1', step: 1, label: 'Invoice & Refs' },
            { id: 'tx-sec-2', step: 2, label: 'Party & Broker' },
            { id: 'tx-sec-3', step: 3, label: 'Quality & Packing' },
            { id: 'tx-sec-4', step: 4, label: 'Weight & Branding' },
            { id: 'tx-sec-5', step: 5, label: 'Pricing & GST' },
            { id: 'tx-sec-6', step: 6, label: 'Dispatch & C.N.' },
          ]}
        />
        <fieldset disabled={formMode === 'view'} className="space-y-3">

          <ERPFormSection
            id="tx-sec-1"
            stepNumber={1}
            tone="coral"
            icon={<FileText className="w-3.5 h-3.5" />}
            title="Invoice Header, Contract & PCSO References"
            subtitle="Channel, statutory invoice numbering, lorry pass, proforma & PCSO F11 linkages"
            rightSlot={
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-teal-700 dark:text-teal-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.is_nafed}
                  onChange={(e) => { setIsDirty(true); setForm({ ...form, is_nafed: e.target.checked }); }}
                  className="rounded border-[var(--velora-border-strong)] accent-[#167FA8]"
                />
                Is Nafed
              </label>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Sale Type" className="lg:col-span-3">
                <select
                  className={inputCls}
                  value={form.sale_channel}
                  onChange={(e) => {
                    const ch = e.target.value;
                    const doc = form.id ? form.document_number : getNextDocNoForChannel(ch);
                    setIsDirty(true);
                    setManualTaxableOverride(false);
                    setForm((p) =>
                      recalcInvoice(
                        {
                          ...p,
                          sale_channel: ch,
                          document_number: doc,
                          gst_percent: ch === 'Export' ? 0 : p.sale_channel === 'Export' ? 5 : p.gst_percent,
                          handling_charge_type:
                            ch === 'Local' && !p.handling_charge_type ? 'By Road' : p.handling_charge_type,
                          dispatch_details:
                            ch === 'Local'
                              ? { ...p.dispatch_details, transport_mode: 'Road' }
                              : p.dispatch_details,
                        },
                        above50L,
                        false,
                        {
                          preserveManualMaterial: true,
                          preserveManualTcs: true,
                          preserveManualGross: true,
                          preserveManualFob: true,
                        }
                      )
                    );
                  }}
                >
                  <option value="Local">Local</option>
                  <option value="Government">Government</option>
                  <option value="Export">Export</option>
                </select>
              </FieldRow>

              <FieldRow label="Tax Invoice No." className="lg:col-span-3">
                <input className={monoInputCls} value={form.document_number} onChange={(e) => { setIsDirty(true); setForm({ ...form, document_number: e.target.value }); }} />
              </FieldRow>

              <FieldRow label="Date" className="lg:col-span-2">
                <input type="date" className={monoInputCls} value={form.invoice_date} onChange={(e) => { setIsDirty(true); setForm({ ...form, invoice_date: e.target.value }); }} />
              </FieldRow>

              <FieldRow label="Lorry Pass No." className="lg:col-span-2">
                <input className={monoInputCls} value={form.lorry_pass_no} onChange={(e) => { setIsDirty(true); setForm({ ...form, lorry_pass_no: e.target.value }); }} />
              </FieldRow>

              <FieldRow label="Lorry Pass Date" className="lg:col-span-2">
                <input type="date" className={monoInputCls} value={form.lorry_pass_date} onChange={(e) => { setIsDirty(true); setForm({ ...form, lorry_pass_date: e.target.value }); }} />
              </FieldRow>

              <FieldRow label="Proforma Invoice No." className="lg:col-span-4">
                <F11TriggerInput
                  compactTag
                  value={form.proforma_inv_no}
                  onChange={(v) => { setIsDirty(true); setForm({ ...form, proforma_inv_no: v }); }}
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Proforma Invoices',
                      rows: (lookups?.proformas || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'prof_inv_no', label: 'Prof. Inv. No.' },
                        { key: 'prof_inv_date', label: 'Date' },
                        { key: 'party_name', label: 'Party' },
                        { key: 'quality_name', label: 'Quality' },
                        { key: 'net_weight_mt', label: 'Net Wt' },
                      ],
                      onSelect: (r) => {
                        const cust = lookups?.customers.find((c) => c.id === r.customer_id);
                        const is50L = Boolean(cust?.is_above_50l);
                        setAbove50L(is50L);
                        setIsDirty(true);
                        const profDetails = readProformaDetails(r.details);
                        const profDispatch = readInvoiceDispatchDetails(profDetails);
                        const buyerStateCode = normalizeBuyerStateCode(cust?.gst_state_code || (cust?.gstin ? cust.gstin.slice(0, 2) : ''));
                        const partyName = String(r.party_name || '');
                        const rawQtyUnit = String(r.qty_uom || 'Bales');
                        const mappedUnit = activePhysicalPackingUnits.includes(rawQtyUnit) ? rawQtyUnit : (activePhysicalPackingUnits[0] || 'Bales');
                        const noOfUnitVal = Number(r.quantity || 0);
                        setManualMaterialOverride(false);
                        setManualTaxableOverride(false);
                        setManualPShtOverride(false);
                        setManualTcsOverride(false);
                        setManualGrossOverride(false);
                        setManualFobOverride(false);
                        setForm((p) => {
                          const packQtyVal = Number(profDetails.packing_quantity || p.packing_qty || 0);
                          const netWtVal = Number(r.net_weight_mt || 0);
                          const autoPShtMt = computeDefaultPShtMt(netWtVal);
                          return recalcInvoice(
                            {
                              ...p,
                              dispatch_details: {
                                ...p.dispatch_details,
                                ...profDispatch,
                                consignment_date: profDispatch.consignment_date || p.dispatch_details.consignment_date || getTodayIsoDate(),
                                ar_date: profDispatch.ar_date || p.dispatch_details.ar_date || getTodayIsoDate(),
                                shipping_state_code: profDispatch.shipping_state_code || buyerStateCode || p.dispatch_details.shipping_state_code || '',
                              },
                              proforma_inv_no: String(r.prof_inv_no || ''),
                              proforma_inv_date: String(r.prof_inv_date || ''),
                              our_contract_no: String(r.our_contract_no || ''),
                              our_contract_date: String(r.contract_date || ''),
                              allocation_no: String(r.allocation_no || p.allocation_no || ''),
                              customer_id: String(r.customer_id || ''),
                              party_name: partyName,
                              party_gstin: String(cust?.gstin || ''),
                              party_state_code: buyerStateCode,
                              party_address: String(r.party_address || cust?.address || ''),
                              party_city: String(r.city || ''),
                              party_state: String(r.state || ''),
                              shipping_party_name: partyName,
                              shipping_address: String(r.shipping_address || ''),
                              broker_name: String(r.broker_name || ''),
                              product_id: String(r.product_id || ''),
                              quality_name: String(r.quality_name || ''),
                              quality_type: resolveTaxInvoiceQualityType(undefined, r.packing_code, r.packing_name),
                              quality_weight_per_bale: resolveQualityWeightPerBale(String(r.product_id || ''), String(r.quality_name || '')),
                              packing_code: String(r.packing_code || ''),
                              packing_name: String(r.packing_name || ''),
                              packing_qty: packQtyVal,
                              no_of_unit: noOfUnitVal,
                              unit_name: mappedUnit,
                              quantity_myp: roundDecimal(packQtyVal * noOfUnitVal, 3),
                              net_weight_mt: netWtVal,
                              p_sht_mt: autoPShtMt,
                              p_sht_input: p.p_sht_unit === 'Kg' ? roundDecimal(autoPShtMt * 1000, 2) : autoPShtMt,
                              rate_value: Number(r.rate || 0),
                              rate_basis: normalizeRateBasis(cust?.rate_basis || r.rate_basis),
                            },
                            is50L
                          );
                        });
                      },
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Proforma Date" className="lg:col-span-2">
                <input type="date" className={monoInputCls} value={form.proforma_inv_date} onChange={(e) => { setIsDirty(true); setForm({ ...form, proforma_inv_date: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="Our Bill" className="lg:col-span-3">
                <input className={monoInputCls} value={form.our_bill} onChange={(e) => { setIsDirty(true); setForm({ ...form, our_bill: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="Allocation Number (Head Office)" className="lg:col-span-3">
                <input
                  type="text"
                  aria-label="Allocation Number"
                  className={monoInputCls}
                  value={form.allocation_no}
                  placeholder="Head Office Allocation No."
                  onChange={(e) => {
                    setIsDirty(true);
                    setForm({ ...form, allocation_no: e.target.value });
                  }}
                />
              </FieldRow>

              <FieldRow label="Contract No." className="lg:col-span-3">
                <input className={monoInputCls} value={form.party_contract_no} onChange={(e) => { setIsDirty(true); setForm({ ...form, party_contract_no: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-3">
                <input type="date" className={monoInputCls} value={form.party_contract_date} onChange={(e) => { setIsDirty(true); setForm({ ...form, party_contract_date: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="Our Contract No." className="lg:col-span-3">
                <input className={monoInputCls} value={form.our_contract_no} onChange={(e) => { setIsDirty(true); setForm({ ...form, our_contract_no: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="Date" className="lg:col-span-3">
                <input type="date" className={monoInputCls} value={form.our_contract_date} onChange={(e) => { setIsDirty(true); setForm({ ...form, our_contract_date: e.target.value }); }} />
              </FieldRow>

              <FieldRow label="PCSO No" className="lg:col-span-4">
                <F11TriggerInput
                  compactTag
                  value={form.pcso_no}
                  onChange={(v) => {
                    const trimmed = v.trim().toLowerCase();
                    const matchedPcso = trimmed
                      ? (lookups?.pcsos || []).find(
                          (item) => String(item.jco_indent_number || '').trim().toLowerCase() === trimmed
                        )
                      : undefined;
                    if (matchedPcso) {
                      applyPcsoRecord(matchedPcso, v);
                    } else {
                      setIsDirty(true);
                      setForm((p) => ({ ...p, pcso_no: v }));
                    }
                  }}
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'PCSO Orders',
                      rows: (lookups?.pcsos || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'jco_indent_number', label: 'PCSO No' },
                        { key: 'order_date', label: 'Date' },
                        { key: 'quality_type', label: 'Qlt Type' },
                        { key: 'product_name', label: 'Quality' },
                        { key: 'allocated_bales', label: 'Bales' },
                        { key: 'rate_per_mt_inr', label: 'Price' },
                      ],
                      onSelect: (r) => applyPcsoRecord(r),
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Order Qlty" className="lg:col-span-5">
                <input className={inputCls} value={form.order_qlty} onChange={(e) => { setIsDirty(true); setForm({ ...form, order_qlty: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="PCSO Date" className="lg:col-span-3">
                <input type="date" className={monoInputCls} value={form.pcso_date} onChange={(e) => { setIsDirty(true); setForm({ ...form, pcso_date: e.target.value }); }} />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="tx-sec-2"
            stepNumber={2}
            tone="ocean"
            icon={<Building2 className="w-3.5 h-3.5" />}
            title="Party, Consignee (Auto-Synced) & Broker Details"
            subtitle="Buyer selection syncs Shipping Party Name cleanly; Party Address remains editable for invoice level"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Party Name" required className="lg:col-span-6">
                <F11TriggerInput
                  value={form.party_name}
                  onChange={(v) => {
                    setIsDirty(true);
                    setForm((p) => ({ ...p, party_name: v, shipping_party_name: v }));
                  }}
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Buyer / Party Master',
                      rows: (lookups?.customers || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Party Name' },
                        { key: 'gstin', label: 'GSTIN' },
                        { key: 'city', label: 'City' },
                        { key: 'state', label: 'State' },
                      ],
                      onSelect: (r) => {
                        const is50L = Boolean(r.is_above_50l);
                        const buyerStateCode = normalizeBuyerStateCode(r.gst_state_code || (r.gstin ? String(r.gstin).slice(0, 2) : ''));
                        const partyName = String(r.name || '');
                        const partyAddress = String(r.address || `${r.city || ''}, ${r.state || ''}`);
                        const partyBasis = normalizeRateBasis(r.rate_basis);
                        setAbove50L(is50L);
                        setManualTcsOverride(false);
                        setIsDirty(true);
                        setForm((p) => {
                          const baleUnit = physicalUnitSelectOptions.find((u) => isBaleUnit(u));
                          return recalcInvoice(
                            {
                              ...p,
                              customer_id: String(r.id),
                              party_name: partyName,
                              party_gstin: String(r.gstin || ''),
                              party_state_code: buyerStateCode,
                              party_address: partyAddress,
                              party_city: String(r.city || ''),
                              party_state: String(r.state || ''),
                              shipping_party_name: partyName,
                              shipping_address: partyAddress,
                              unit_name: partyBasis === 'Bale' && baleUnit ? baleUnit : p.unit_name,
                              rate_basis: partyBasis,
                              dispatch_details: {
                                ...p.dispatch_details,
                                shipping_state_code: buyerStateCode,
                              },
                            },
                            is50L,
                            false,
                            {
                              preserveManualMaterial: true,
                              preserveManualTaxable: true,
                              preserveManualGross: true,
                              preserveManualFob: true,
                            }
                          );
                        });
                      },
                    })
                  }
                />
              </FieldRow>

              <FieldRow label="Shipping Party Name (Auto-Synced · Read-Only)" className="lg:col-span-6">
                <input
                  readOnly
                  tabIndex={-1}
                  aria-label="Shipping Party Name"
                  className={readOnlyInputCls}
                  value={form.shipping_party_name}
                  placeholder="Matches Party Name automatically"
                />
              </FieldRow>

              <FieldRow label="Party Address (Invoice Level Editable)" className="lg:col-span-6">
                <textarea rows={2} className={inputCls} value={form.party_address} onChange={(e) => { setIsDirty(true); setForm({ ...form, party_address: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="Shipping Address" className="lg:col-span-6">
                <textarea rows={2} className={inputCls} value={form.shipping_address} onChange={(e) => { setIsDirty(true); setForm({ ...form, shipping_address: e.target.value }); }} />
              </FieldRow>

              <FieldRow label="Party GSTIN" className="lg:col-span-3">
                <input className={monoInputCls} value={form.party_gstin} onChange={(e) => { setIsDirty(true); setForm({ ...form, party_gstin: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="City" className="lg:col-span-3">
                <input className={inputCls} value={form.party_city} onChange={(e) => { setIsDirty(true); setForm({ ...form, party_city: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="State" className="lg:col-span-3">
                <input className={inputCls} value={form.party_state} onChange={(e) => { setIsDirty(true); setForm((p) => ({ ...p, party_state: e.target.value })); }} />
              </FieldRow>
              <FieldRow label="Buyer State Code" className="lg:col-span-3">
                <select
                  aria-label="Buyer State Code"
                  className={inputCls}
                  value={form.party_state_code}
                  onChange={(e) => {
                    const code = e.target.value;
                    setIsDirty(true);
                    setForm((p) => {
                      const shouldSyncShipping =
                        !p.dispatch_details.shipping_state_code ||
                        p.dispatch_details.shipping_state_code === p.party_state_code;
                      return recalcInvoice(
                        {
                          ...p,
                          party_state_code: code,
                          dispatch_details: shouldSyncShipping
                            ? { ...p.dispatch_details, shipping_state_code: code }
                            : p.dispatch_details,
                        },
                        above50L,
                        false,
                        {
                          preserveManualMaterial: true,
                          preserveManualTaxable: true,
                          preserveManualTcs: true,
                          preserveManualGross: true,
                          preserveManualFob: true,
                        }
                      );
                    });
                  }}
                >
                  <option value="">--Select Buyer State--</option>
                  {GST_STATE_CODES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </option>
                  ))}
                </select>
              </FieldRow>

              <FieldRow label="Shipping State Code" className="lg:col-span-3">
                <select
                  aria-label="Shipping State Code"
                  className={inputCls}
                  value={form.dispatch_details.shipping_state_code ?? ''}
                  onChange={(e) => {
                    const code = e.target.value;
                    setIsDirty(true);
                    setForm((p) => ({
                      ...p,
                      dispatch_details: { ...p.dispatch_details, shipping_state_code: code },
                    }));
                  }}
                >
                  <option value="">--Select Shipping State--</option>
                  {GST_STATE_CODES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </option>
                  ))}
                </select>
              </FieldRow>
              <FieldRow label="Broker Name" className="lg:col-span-4">
                <F11TriggerInput
                  value={form.broker_name}
                  onChange={(v) => { setIsDirty(true); setForm({ ...form, broker_name: v }); }}
                  onOpenLookup={() =>
                    setLookupModal({
                      title: 'Broker Master',
                      rows: (lookups?.brokers || []) as Array<Record<string, unknown>>,
                      columns: [
                        { key: 'code', label: 'Code' },
                        { key: 'name', label: 'Broker Name' },
                        { key: 'gstin', label: 'GSTIN' },
                        { key: 'state_code', label: 'State Code' },
                      ],
                      onSelect: (r) => {
                        setIsDirty(true);
                        setForm({
                          ...form,
                          broker_name: String(r.name),
                          broker_gstin: String(r.gstin || ''),
                          broker_state_code: String(r.state_code || ''),
                        });
                      },
                    })
                  }
                />
              </FieldRow>
              <FieldRow label="Broker GSTIN" className="lg:col-span-3">
                <input className={monoInputCls} value={form.broker_gstin} onChange={(e) => { setIsDirty(true); setForm({ ...form, broker_gstin: e.target.value }); }} />
              </FieldRow>
              <FieldRow label="Broker State Code" className="lg:col-span-2">
                <input className={monoInputCls} value={form.broker_state_code} onChange={(e) => { setIsDirty(true); setForm({ ...form, broker_state_code: e.target.value }); }} />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="tx-sec-3"
            stepNumber={3}
            tone="rose"
            icon={<Package className="w-3.5 h-3.5" />}
            title="Quality Specification, Packing & Synchronized 6-Field Units"
            subtitle="Buyer quality F11 lookup, HSN classification, and synced Packing / Quantity units"
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <FieldRow label="Quality Name" required className="lg:col-span-4">
                  <F11TriggerInput
                    value={form.quality_name}
                    onChange={(v) => {
                      setIsDirty(true);
                      setForm((p) => ({
                        ...p,
                        quality_name: v,
                        product_id: v.trim() === '' ? '' : p.product_id,
                        quality_weight_per_bale: v.trim() === '' ? 0 : p.quality_weight_per_bale,
                      }));
                    }}
                    onOpenLookup={() =>
                      setLookupModal({
                        title: 'Jute Quality / Product Master',
                        rows: ((lookups?.qualities?.length ? lookups.qualities : lookups?.products) || []) as Array<Record<string, unknown>>,
                        columns: [
                          { key: 'code', label: 'Quality ID' },
                          { key: 'name', label: 'Quality Name' },
                          { key: 'unit_per_bale', label: 'Unit / BALE' },
                          { key: 'unit', label: 'Unit' },
                          { key: 'gsm', label: 'GSM' },
                          { key: 'width', label: 'Width' },
                          { key: 'weight_ton_per_bale', label: 'Weight(Ton) / Bales' },
                          { key: 'hsn_code', label: 'HSN' },
                        ],
                        onSelect: (r) => {
                          const wtPerBale =
                            Number(r.weight_ton_per_bale || 0) > 0
                              ? Number(r.weight_ton_per_bale)
                              : computeQualityWeightPerBaleMt({
                                  unit: r.unit,
                                  unitPerBale: r.unit_per_bale,
                                  gsm: r.gsm,
                                  width: r.width,
                                });
                          setIsDirty(true);
                          setManualTaxableOverride(false);
                          if (wtPerBale > 0) setManualGrossOverride(false);
                          setForm((p) => {
                            const nextNetWt =
                              wtPerBale > 0
                                ? computeNetWeightFromQualityBales(wtPerBale, Number(p.no_of_unit || 0))
                                : p.net_weight_mt;
                            const nextPShtMt =
                              wtPerBale > 0 && !manualPShtOverride
                                ? computeDefaultPShtMt(nextNetWt)
                                : p.p_sht_mt;
                            return recalcInvoice(
                              {
                                ...p,
                                product_id: String(r.id),
                                quality_name: String(r.name),
                                quality_weight_per_bale: wtPerBale,
                                hsn_code: String(r.hsn_code || '63051040'),
                                rate_value: Number(r.standard_rate_inr || 0) > 0 ? Number(r.standard_rate_inr) : p.rate_value,
                                net_weight_mt: nextNetWt,
                                p_sht_mt: nextPShtMt,
                                p_sht_input: p.p_sht_unit === 'Kg' ? roundDecimal(nextPShtMt * 1000, 2) : nextPShtMt,
                              },
                              above50L,
                              false,
                              { preserveManualGross: wtPerBale <= 0, preserveManualFob: true }
                            );
                          });
                        },
                      })
                    }
                  />
                </FieldRow>
                <FieldRow label="Quality Type" className="lg:col-span-2">
                  <select
                    aria-label="Quality Type"
                    className={inputCls}
                    value={form.quality_type}
                    onChange={(e) => {
                      const nextQType: QualityCalculationType = e.target.value === 'Other' ? 'Other' : 'Actual';
                      setIsDirty(true);
                      setForm((p) => ({ ...p, quality_type: nextQType }));
                    }}
                  >
                    <option value="Actual">Actual</option>
                    <option value="Other">Other</option>
                  </select>
                </FieldRow>
                <FieldRow label="HSN Code" className="lg:col-span-2">
                  <input className={monoInputCls} value={form.hsn_code} onChange={(e) => { setIsDirty(true); setForm({ ...form, hsn_code: e.target.value }); }} />
                </FieldRow>
                <FieldRow label="Packing Master (F11)" className="lg:col-span-4">
                  <F11TriggerInput
                    compactTag
                    value={form.packing_name}
                    onChange={(v) => {
                      setIsDirty(true);
                      setForm((p) => ({
                        ...p,
                        packing_name: v,
                        packing_code: v.trim() === '' ? '' : p.packing_code,
                        quality_type: v.trim() === '' ? 'Actual' : p.quality_type,
                      }));
                    }}
                    onOpenLookup={() =>
                      setLookupModal({
                        title: 'Packing Master (F11)',
                        rows: ((lookups?.packing_master?.length ? lookups.packing_master : lookups?.packaging_types) || []) as Array<Record<string, unknown>>,
                        columns: [
                          { key: 'uom', label: 'UOM' },
                          { key: 'packing', label: 'PACKING' },
                          { key: 'qty', label: 'QTY' },
                        ],
                        onSelect: (r) => {
                          const rawUom = String(r.uom || '').trim().toLowerCase();
                          const nextUnit =
                            classifiedUnitSets.measurementMap.get(rawUom) ||
                            (rawUom === 'mtr' || rawUom.startsWith('met')
                              ? measurementSelectOptions.find((u) => u.toLowerCase().startsWith('met')) || form.packing_unit
                              : rawUom === 'pcs' || rawUom.startsWith('pie')
                              ? measurementSelectOptions.find((u) => u.toLowerCase().startsWith('pie')) || form.packing_unit
                              : rawUom === 'yds' || rawUom.startsWith('yar')
                              ? measurementSelectOptions.find((u) => u.toLowerCase().startsWith('yar')) || form.packing_unit
                              : measurementSelectOptions.find((u) => u.toLowerCase() === rawUom) || form.packing_unit);
                          const nextPackQty = Number(r.qty || 0);
                          setIsDirty(true);
                          setManualTaxableOverride(false);
                          setForm((p) =>
                            recalcInvoice(
                              {
                                ...p,
                                quality_type: 'Other',
                                packing_code: String(r.code || ''),
                                packing_name: String(r.packing || ''),
                                packing_qty: nextPackQty,
                                packing_unit: nextUnit,
                                quantity_unit: nextUnit,
                                quantity_myp: nextPackQty > 0 ? roundDecimal(nextPackQty * Number(p.no_of_unit || 0), 3) : p.quantity_myp,
                              },
                              above50L,
                              false,
                              { preserveManualGross: true, preserveManualFob: true }
                            )
                          );
                        },
                      })
                    }
                  />
                </FieldRow>
              </div>

              <div className="p-2.5 rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-alt)]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--velora-rose)]">
                    Packing × Units = Quantity (MYP)
                  </div>
                  <ErpBadge tone={isKgQuantityUnit(form.quantity_unit) ? 'ocean' : 'coral'}>
                    {isKgQuantityUnit(form.quantity_unit)
                      ? `${form.quality_type} · Yarn Mode ((Quantity / 1,000) × Rate)`
                      : `${form.quality_type} · Standard Mode ((Rate / 100) × Quantity)`}
                  </ErpBadge>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-12 gap-2">
                  <FieldRow label="Packing" className="lg:col-span-2">
                    <NumericInput
                      min={0}
                      step="any"
                      aria-label="Packing"
                      className={monoInputCls}
                      value={form.packing_qty}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        const safePack = Number.isFinite(val) && val >= 0 ? val : 0;
                        setIsDirty(true);
                        setManualTaxableOverride(false);
                        setForm((p) =>
                          recalcInvoice(
                            {
                              ...p,
                              packing_qty: safePack,
                              quantity_myp: safePack > 0 ? roundDecimal(safePack * Number(p.no_of_unit || 0), 3) : p.quantity_myp,
                            },
                            above50L,
                            false,
                            { preserveManualGross: true, preserveManualFob: true }
                          )
                        );
                      }}
                    />
                  </FieldRow>
                  <FieldRow label="Packing Unit" className="lg:col-span-2">
                    <select
                      aria-label="Packing Unit"
                      className={inputCls}
                      value={form.packing_unit}
                      onChange={(e) => {
                        const unitVal = e.target.value;
                        setIsDirty(true);
                        setManualTaxableOverride(false);
                        setForm((p) =>
                          recalcInvoice(
                            {
                              ...p,
                              packing_unit: unitVal,
                              quantity_unit: unitVal,
                            },
                            above50L,
                            false,
                            { preserveManualGross: true, preserveManualFob: true }
                          )
                        );
                      }}
                    >
                      {measurementSelectOptions.map((unit) => (
                        <option key={unit} value={unit}>{unit}</option>
                      ))}
                    </select>
                  </FieldRow>
                  <FieldRow label="No. of Unit" className="lg:col-span-2">
                    <NumericInput
                      min={0}
                      step="any"
                      aria-label="No. of Unit"
                      className={monoInputCls}
                      value={form.no_of_unit}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        const safeNo = Number.isFinite(val) && val >= 0 ? val : 0;
                        setIsDirty(true);
                        setManualTaxableOverride(false);
                        setForm((p) => {
                          const wtPerBale =
                            Number(p.quality_weight_per_bale || 0) > 0
                              ? Number(p.quality_weight_per_bale)
                              : resolveQualityWeightPerBale(p.product_id, p.quality_name);
                          const nextNetWt =
                            wtPerBale > 0
                              ? computeNetWeightFromQualityBales(wtPerBale, safeNo)
                              : p.net_weight_mt;
                          const nextPShtMt =
                            wtPerBale > 0 && !manualPShtOverride
                              ? computeDefaultPShtMt(nextNetWt)
                              : p.p_sht_mt;
                          if (wtPerBale > 0) setManualGrossOverride(false);
                          return recalcInvoice(
                            {
                              ...p,
                              quality_weight_per_bale: wtPerBale,
                              no_of_unit: safeNo,
                              quantity_myp: Number(p.packing_qty || 0) > 0 ? roundDecimal(Number(p.packing_qty || 0) * safeNo, 3) : p.quantity_myp,
                              net_weight_mt: nextNetWt,
                              p_sht_mt: nextPShtMt,
                              p_sht_input: p.p_sht_unit === 'Kg' ? roundDecimal(nextPShtMt * 1000, 2) : nextPShtMt,
                            },
                            above50L,
                            false,
                            { preserveManualGross: wtPerBale <= 0, preserveManualFob: true }
                          );
                        });
                      }}
                    />
                  </FieldRow>
                  <FieldRow label="Unit" className="lg:col-span-2">
                    <select
                      aria-label="Unit"
                      className={inputCls}
                      value={form.unit_name}
                      onChange={(e) => {
                        const unitVal = e.target.value;
                        const nextBasis: RateBasis = isBaleUnit(unitVal) ? 'Bale' : 'Weight';
                        setIsDirty(true);
                        setForm((p) =>
                          recalcInvoice(
                            { ...p, unit_name: unitVal, rate_basis: nextBasis },
                            above50L,
                            false,
                            {
                              preserveManualMaterial: true,
                              preserveManualTaxable: true,
                              preserveManualGross: true,
                              preserveManualFob: true,
                            }
                          )
                        );
                      }}
                    >
                      {physicalUnitSelectOptions.map((unit) => (
                        <option key={unit} value={unit}>{unit}</option>
                      ))}
                    </select>
                  </FieldRow>
                  <FieldRow label="Quantity (MYP)" className="lg:col-span-2">
                    <NumericInput
                      min={0}
                      step="any"
                      aria-label="Quantity"
                      className={calcInputCls}
                      value={form.quantity_myp}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setIsDirty(true);
                        setManualTaxableOverride(false);
                        setForm((p) =>
                          recalcInvoice(
                            { ...p, quantity_myp: Number.isFinite(val) && val >= 0 ? val : 0 },
                            above50L,
                            false,
                            { preserveManualGross: true, preserveManualFob: true }
                          )
                        );
                      }}
                    />
                  </FieldRow>
                  <FieldRow label="Quantity Unit" className="lg:col-span-2">
                    <select
                      aria-label="Quantity Unit"
                      className={inputCls}
                      value={form.quantity_unit}
                      onChange={(e) => {
                        const unitVal = e.target.value;
                        setIsDirty(true);
                        setManualTaxableOverride(false);
                        setForm((p) =>
                          recalcInvoice(
                            {
                              ...p,
                              packing_unit: unitVal,
                              quantity_unit: unitVal,
                            },
                            above50L,
                            false,
                            { preserveManualGross: true, preserveManualFob: true }
                          )
                        );
                      }}
                    >
                      {measurementSelectOptions.map((unit) => (
                        <option key={unit} value={unit}>{unit}</option>
                      ))}
                    </select>
                  </FieldRow>
                </div>
              </div>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="tx-sec-4"
            stepNumber={4}
            tone="ocean"
            icon={<Scale className="w-3.5 h-3.5" />}
            title="Weight Reconciliation & Government Branding"
            subtitle="Net weight, P/SHT tare conversion (0.75% auto, editable), editable Gross Weight, and fixed Government Branding rate"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <FieldRow label="Net Weight (M.T.)" className="lg:col-span-3">
                <NumericInput
                  min={0}
                  step="any"
                  aria-label="Net Weight (M.T.)"
                  className={monoInputCls}
                  value={form.net_weight_mt}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    const safeNet = Number.isFinite(val) && val >= 0 ? val : 0;
                    const autoPShtMt = computeDefaultPShtMt(safeNet);
                    setIsDirty(true);
                    setManualPShtOverride(false);
                    setManualGrossOverride(false);
                    setForm((p) =>
                      recalcInvoice(
                        {
                          ...p,
                          net_weight_mt: safeNet,
                          p_sht_mt: autoPShtMt,
                          p_sht_input: p.p_sht_unit === 'Kg' ? roundDecimal(autoPShtMt * 1000, 2) : autoPShtMt,
                        },
                        above50L,
                        false,
                        { preserveManualMaterial: true, preserveManualTaxable: true, preserveManualFob: true }
                      )
                    );
                  }}
                />
              </FieldRow>
              <FieldRow label={`P/Sht in ${form.p_sht_unit === 'Kg' ? `Kg (= ${Number(form.p_sht_mt || 0).toFixed(4)} M.T)` : 'M.T (0.75%)'}`} className="lg:col-span-3">
                <div className="flex gap-1.5 min-w-0">
                  <NumericInput
                    min={0}
                    step="any"
                    aria-label="P/SHT"
                    className={`${monoInputCls} flex-1 min-w-0`}
                    value={form.p_sht_input}
                    onChange={(e) => updatePSht(Number(e.target.value), form.p_sht_unit)}
                  />
                  <select
                    aria-label="P/SHT Unit"
                    className={`${inputCls} w-[76px] shrink-0`}
                    value={form.p_sht_unit}
                    onChange={(e) => updatePSht(form.p_sht_input, e.target.value as 'MT' | 'Kg')}
                  >
                    <option value="MT">M.T.</option>
                    <option value="Kg">Kg</option>
                  </select>
                </div>
              </FieldRow>
              <FieldRow label="Gross Weight (M.T.)" className="lg:col-span-3">
                <NumericInput
                  min={0}
                  step="0.001"
                  aria-label="Gross Weight (M.T.)"
                  className={monoInputCls}
                  value={form.gross_weight_mt}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    const safeGross = Number.isFinite(val) && val >= 0 ? val : 0;
                    setIsDirty(true);
                    setManualGrossOverride(true);
                    setForm((p) => ({ ...p, gross_weight_mt: safeGross }));
                  }}
                />
              </FieldRow>
              <FieldRow
                label={form.sale_channel === 'Government' ? 'Branding Price (₹) · Qty × 0.50' : 'Branding Price (₹)'}
                className="lg:col-span-3"
              >
                <NumericInput
                  step="0.01"
                  min={0}
                  readOnly
                  tabIndex={-1}
                  aria-label="Branding Price"
                  className={readOnlyMonoInputCls}
                  value={Number(form.branding_charge_ps || 0).toFixed(2)}
                />
              </FieldRow>
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="tx-sec-5"
            stepNumber={5}
            tone="coral"
            icon={<Calculator className="w-3.5 h-3.5" />}
            title="Commercial Pricing, Handling, GST Matrix & Summary"
            subtitle="Material valuation, transport handling modes, export FX, GST split, and invoice total"
          >
            <div className="space-y-3">
              <div className="grid grid-cols-2 lg:grid-cols-12 gap-2.5">
                <FieldRow label="Rate" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.rate_value}
                    onChange={(e) => {
                      setIsDirty(true);
                      setManualMaterialOverride(false);
                      setManualTaxableOverride(false);
                      setForm((p) =>
                        recalcInvoice({ ...p, rate_value: Number(e.target.value) || 0 }, above50L, false, {
                          preserveManualGross: true,
                          preserveManualFob: true,
                        })
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="Type (%)" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.rate_type_pct}
                    onChange={(e) => {
                      setIsDirty(true);
                      setManualMaterialOverride(false);
                      setManualTaxableOverride(false);
                      setForm((p) =>
                        recalcInvoice({ ...p, rate_type_pct: Number(e.target.value) || 100 }, above50L, false, {
                          preserveManualGross: true,
                          preserveManualFob: true,
                        })
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="Material Value" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.material_value}
                    onChange={(e) => {
                      setIsDirty(true);
                      setManualMaterialOverride(true);
                      setManualTaxableOverride(false);
                      setForm((p) =>
                        recalcInvoice({ ...p, material_value: Number(e.target.value) || 0 }, above50L, false, {
                          manualMaterialValue: true,
                          preserveManualGross: true,
                          preserveManualFob: true,
                        })
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="P/Sht Value" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.p_sht_value}
                    onChange={(e) => {
                      setIsDirty(true);
                      setForm((p) =>
                        recalcInvoice({ ...p, p_sht_value: Number(e.target.value) || 0 }, above50L, false, {
                          preserveManualMaterial: true,
                          manualPShtValue: true,
                          preserveManualTaxable: true,
                          preserveManualGross: true,
                          preserveManualFob: true,
                        })
                      );
                    }}
                  />
                </FieldRow>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <FieldRow label="Handling Charge (Mode & Rate ₹)" className="lg:col-span-5">
                  <div className="flex gap-1.5 min-w-0">
                    <select
                      aria-label="Transportation Type"
                      className={`${inputCls} flex-1 min-w-0`}
                      value={form.handling_charge_type}
                      onChange={(e) => {
                        const nextType = e.target.value;
                        setIsDirty(true);
                        setManualTaxableOverride(false);
                        setForm((p) =>
                          recalcInvoice({ ...p, handling_charge_type: nextType }, above50L, false, {
                            preserveManualMaterial: true,
                            preserveManualGross: true,
                            preserveManualFob: true,
                          })
                        );
                      }}
                    >
                      <option value="">--Select Transport Mode--</option>
                      <option value="By Rail">By Rail (₹20.16 / 100)</option>
                      <option value="By Container">By Container (₹21.54 / 100)</option>
                      <option value="By Road">By Road (₹0.00 Free)</option>
                    </select>
                    <NumericInput
                      step="0.01"
                      readOnly
                      tabIndex={-1}
                      aria-label="Handling Charge"
                      className={`${readOnlyMonoInputCls} w-[108px] shrink-0 text-right`}
                      value={Number(form.handling_charge_val || 0).toFixed(2)}
                    />
                  </div>
                </FieldRow>
                <FieldRow label="Other Charges" className="lg:col-span-3">
                  <div className="flex gap-1.5 min-w-0">
                    <select
                      aria-label="Other Charges Sign"
                      className={`${inputCls} w-[56px] shrink-0`}
                      value={form.other_charges_sign}
                      onChange={(e) => {
                        setIsDirty(true);
                        setManualTaxableOverride(false);
                        setForm((p) =>
                          recalcInvoice({ ...p, other_charges_sign: e.target.value }, above50L, false, {
                            preserveManualMaterial: true,
                            preserveManualGross: true,
                            preserveManualFob: true,
                          })
                        );
                      }}
                    >
                      <option value="+">+</option>
                      <option value="-">-</option>
                    </select>
                    <NumericInput
                      step="0.01"
                      aria-label="Other Charges Amount"
                      className={`${monoInputCls} flex-1 min-w-0`}
                      value={form.other_charges_val}
                      onChange={(e) => {
                        setIsDirty(true);
                        setManualTaxableOverride(false);
                        setForm((p) =>
                          recalcInvoice({ ...p, other_charges_val: Number(e.target.value) || 0 }, above50L, false, {
                            preserveManualMaterial: true,
                            preserveManualGross: true,
                            preserveManualFob: true,
                          })
                        );
                      }}
                    />
                  </div>
                </FieldRow>
                <FieldRow label="Total Dollar" className="lg:col-span-2">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.total_dollar}
                    onChange={(e) => {
                      setIsDirty(true);
                      setManualMaterialOverride(false);
                      setManualTaxableOverride(false);
                      setManualFobOverride(false);
                      setForm((p) =>
                        recalcInvoice({ ...p, total_dollar: Number(e.target.value) || 0 }, above50L, false, {
                          preserveManualGross: true,
                        })
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="Conversion Rate" className="lg:col-span-2">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.conversion_rate}
                    onChange={(e) => {
                      setIsDirty(true);
                      setManualMaterialOverride(false);
                      setManualTaxableOverride(false);
                      setManualFobOverride(false);
                      setForm((p) =>
                        recalcInvoice({ ...p, conversion_rate: Number(e.target.value) || 1 }, above50L, false, {
                          preserveManualGross: true,
                        })
                      );
                    }}
                  />
                </FieldRow>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-12 gap-2.5">
                <FieldRow label="Discount" className="lg:col-span-2">
                  <NumericInput
                    step="0.01"
                    className={monoInputCls}
                    value={form.discount_amount}
                    onChange={(e) => {
                      setIsDirty(true);
                      setManualTaxableOverride(false);
                      setForm((p) =>
                        recalcInvoice({ ...p, discount_amount: Number(e.target.value) || 0 }, above50L, false, {
                          preserveManualMaterial: true,
                          preserveManualGross: true,
                          preserveManualFob: true,
                        })
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="FOB Value" className="lg:col-span-2">
                  <NumericInput
                    step="0.01"
                    min={0}
                    aria-label="FOB Value"
                    className={monoInputCls}
                    value={form.fob_value}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setIsDirty(true);
                      setManualFobOverride(true);
                      setForm((p) => ({ ...p, fob_value: Number.isFinite(val) && val >= 0 ? val : 0 }));
                    }}
                  />
                </FieldRow>
                <FieldRow label="Taxable Amount (Rs.)" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    min={0}
                    aria-label="Taxable Amount (Rs.)"
                    className={monoInputCls}
                    value={form.taxable_value_inr}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setIsDirty(true);
                      setManualTaxableOverride(true);
                      setForm((p) =>
                        recalcInvoice(
                          { ...p, taxable_value_inr: Number.isFinite(val) && val >= 0 ? val : 0 },
                          above50L,
                          false,
                          {
                            preserveManualMaterial: true,
                            manualTaxableValue: true,
                            preserveManualTcs: true,
                            preserveManualGross: true,
                            preserveManualFob: true,
                          }
                        )
                      );
                    }}
                  />
                </FieldRow>
                <FieldRow label="GST Percent" className="lg:col-span-2">
                  <select
                    aria-label="GST Percent"
                    className={inputCls}
                    value={form.gst_percent}
                    onChange={(e) => {
                      setIsDirty(true);
                      setForm((p) =>
                        recalcInvoice(
                          { ...p, gst_percent: Number(e.target.value) || 0 },
                          above50L,
                          false,
                          {
                            preserveManualMaterial: true,
                            preserveManualTaxable: true,
                            preserveManualTcs: true,
                            preserveManualGross: true,
                            preserveManualFob: true,
                          }
                        )
                      );
                    }}
                  >
                    <option value={0}>0% (Export)</option>
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={18}>18%</option>
                  </select>
                </FieldRow>
                <FieldRow label="TCS Amount" className="lg:col-span-3">
                  <NumericInput
                    step="0.01"
                    min={0}
                    aria-label="TCS Amount"
                    className={monoInputCls}
                    value={form.tcs_amount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const safeTcs = Number.isFinite(val) && val >= 0 ? roundDecimal(val, 2) : 0;
                      setIsDirty(true);
                      setManualTcsOverride(true);
                      setForm((p) =>
                        recalcInvoice(
                          { ...p, tcs_amount: safeTcs },
                          above50L,
                          false,
                          {
                            preserveManualMaterial: true,
                            preserveManualTaxable: true,
                            manualTcsValue: true,
                            preserveManualGross: true,
                            preserveManualFob: true,
                          }
                        )
                      );
                    }}
                  />
                </FieldRow>
              </div>

              {/* GST Split Matrix */}
              <div className="rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-alt)] p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--velora-ocean)] mb-2">
                  GST Tax Split Matrix ({form.gst_percent}% · {Number(form.tcs_amount || 0) > 0 ? 'TCS Applied' : 'Standard'})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
                  <FieldRow label="CGST (%) / Amt." className="lg:col-span-3">
                    <div className="flex gap-1.5 min-w-0">
                      <NumericInput
                        step="0.01"
                        readOnly
                        tabIndex={-1}
                        aria-label="CGST Percent"
                        className={`${readOnlyMonoInputCls} w-[68px] shrink-0`}
                        value={form.cgst_pct}
                      />
                      <NumericInput
                        step="0.01"
                        readOnly
                        tabIndex={-1}
                        aria-label="CGST Amount"
                        className={`${readOnlyMonoInputCls} flex-1 min-w-0`}
                        value={Number(form.cgst_inr || 0).toFixed(2)}
                      />
                    </div>
                  </FieldRow>
                  <FieldRow label="SGST (%) / Amt." className="lg:col-span-3">
                    <div className="flex gap-1.5 min-w-0">
                      <NumericInput
                        step="0.01"
                        readOnly
                        tabIndex={-1}
                        aria-label="SGST Percent"
                        className={`${readOnlyMonoInputCls} w-[68px] shrink-0`}
                        value={form.sgst_pct}
                      />
                      <NumericInput
                        step="0.01"
                        readOnly
                        tabIndex={-1}
                        aria-label="SGST Amount"
                        className={`${readOnlyMonoInputCls} flex-1 min-w-0`}
                        value={Number(form.sgst_inr || 0).toFixed(2)}
                      />
                    </div>
                  </FieldRow>
                  <FieldRow label="IGST (%) / Amt." className="lg:col-span-3">
                    <div className="flex gap-1.5 min-w-0">
                      <NumericInput
                        step="0.01"
                        readOnly
                        tabIndex={-1}
                        aria-label="IGST Percent"
                        className={`${readOnlyMonoInputCls} w-[68px] shrink-0`}
                        value={form.igst_pct}
                      />
                      <NumericInput
                        step="0.01"
                        readOnly
                        tabIndex={-1}
                        aria-label="IGST Amount"
                        className={`${readOnlyMonoInputCls} flex-1 min-w-0`}
                        value={Number(form.igst_inr || 0).toFixed(2)}
                      />
                    </div>
                  </FieldRow>
                  <FieldRow label="Total Invoice Amount (Rs.)" className="lg:col-span-3">
                    <NumericInput
                      step="0.01"
                      readOnly
                      tabIndex={-1}
                      aria-label="Total Invoice Amount (Rs.)"
                      className={`${calcInputCls} text-[var(--velora-coral)]`}
                      value={Number(form.total_invoice_inr || 0).toFixed(2)}
                    />
                  </FieldRow>
                </div>
              </div>

              <ERPFinancialSummary
                title="Tax Invoice Financial Summary"
                rows={[
                  { label: 'Material Value', value: formatINR(form.material_value) },
                  {
                    label: 'Addl. Charges',
                    value: formatINR(
                      roundDecimal(
                        Number(form.handling_charge_val || 0) +
                          (Number(form.material_value || 0) > 0 ? Number(form.branding_charge_ps || 0) : 0) +
                          (form.other_charges_sign === '-' ? -Number(form.other_charges_val || 0) : Number(form.other_charges_val || 0)) -
                          Number(form.discount_amount || 0),
                        2
                      )
                    ),
                  },
                  { label: 'Taxable Value', value: formatINR(form.taxable_value_inr), emphasis: 'ocean' },
                  {
                    label: 'Total GST',
                    value: formatINR(
                      roundDecimal(Number(form.cgst_inr || 0) + Number(form.sgst_inr || 0) + Number(form.igst_inr || 0), 2)
                    ),
                  },
                  { label: 'TCS Amount', value: formatINR(form.tcs_amount), emphasis: 'muted' },
                ]}
                totalLabel="Total Invoice Value"
                totalValue={formatINR(form.total_invoice_inr)}
              />
            </div>
          </ERPFormSection>

          <ERPFormSection
            id="tx-sec-6"
            stepNumber={6}
            tone="lavender"
            icon={<Truck className="w-3.5 h-3.5" />}
            title="Dispatch & Transport"
            subtitle="Consignment, AR3/AR4 and PCSO details"
            rightSlot={
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--velora-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.is_misc}
                  onChange={(e) => { setIsDirty(true); setForm({ ...form, is_misc: e.target.checked }); }}
                  className="rounded border-[var(--velora-border-strong)] accent-[#E6324B]"
                />
                Misc. Sales Invoice (for Process Misc IRN)
              </label>
            }
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <FieldRow label="C.N. Number" className="lg:col-span-3">
                  <input
                    aria-label="C.N. Number"
                    className={monoInputCls}
                    value={form.dispatch_details.consignment_no ?? ''}
                    onChange={(e) => {
                      setIsDirty(true);
                      setForm((p) => ({
                        ...p,
                        dispatch_details: { ...p.dispatch_details, consignment_no: e.target.value },
                      }));
                    }}
                  />
                </FieldRow>
                <FieldRow label="C.N. Date" className="lg:col-span-2">
                  <input
                    type="date"
                    aria-label="C.N. Date"
                    className={monoInputCls}
                    value={form.dispatch_details.consignment_date ?? ''}
                    onChange={(e) => {
                      setIsDirty(true);
                      setForm((p) => ({
                        ...p,
                        dispatch_details: { ...p.dispatch_details, consignment_date: e.target.value },
                      }));
                    }}
                  />
                </FieldRow>
                <FieldRow label="AR3/AR4 Number" className="lg:col-span-2">
                  <input
                    aria-label="AR3/AR4 Number"
                    className={monoInputCls}
                    value={form.dispatch_details.ar_no ?? ''}
                    onChange={(e) => {
                      setIsDirty(true);
                      setForm((p) => ({
                        ...p,
                        dispatch_details: { ...p.dispatch_details, ar_no: e.target.value },
                      }));
                    }}
                  />
                </FieldRow>
                <FieldRow label="AR3/AR4 Date" className="lg:col-span-2">
                  <input
                    type="date"
                    aria-label="AR3/AR4 Date"
                    className={monoInputCls}
                    value={form.dispatch_details.ar_date ?? ''}
                    onChange={(e) => {
                      setIsDirty(true);
                      setForm((p) => ({
                        ...p,
                        dispatch_details: { ...p.dispatch_details, ar_date: e.target.value },
                      }));
                    }}
                  />
                </FieldRow>
                <FieldRow label="Colour Code / PCSO" className="lg:col-span-3">
                  <select
                    aria-label="Colour Code / PCSO"
                    className={inputCls}
                    value={form.dispatch_details.colour_code ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setIsDirty(true);
                      setForm((p) => ({
                        ...p,
                        dispatch_details: { ...p.dispatch_details, colour_code: val },
                      }));
                    }}
                  >
                    <option value="">--Select Colour Code--</option>
                    {GOVERNMENT_COLOUR_CODES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </FieldRow>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-alt)] px-2.5 py-1.5">
                <div className="text-[11px] text-[var(--velora-ink-muted)]">
                  <span className="font-semibold text-[var(--velora-ink)]">Transporter</span>{' '}
                  New entries use saved details. Press F11 in Transporter Name to choose another.
                </div>
                <div className="flex items-center gap-1.5">
                  {lastDispatchDefaults && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDirty(true);
                        setForm((p) => ({
                          ...p,
                          dispatch_details: { ...p.dispatch_details, ...lastDispatchDefaults },
                        }));
                      }}
                      className="velora-btn-outline h-7 px-2 text-[11px]"
                    >
                      Fill Last Transport
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsDirty(true);
                      setForm((p) => {
                        const nextDispatch = { ...p.dispatch_details };
                        for (const k of REUSABLE_TRANSPORT_KEYS) {
                          delete nextDispatch[k];
                        }
                        return { ...p, dispatch_details: nextDispatch };
                      });
                    }}
                    className="velora-btn-outline h-7 px-2 text-[11px]"
                  >
                    Clear Transport
                  </button>
                </div>
              </div>

              <datalist id="velora-saved-transporters">
                {savedTransporters.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.address ? `${t.name} — ${t.address}` : t.name}
                  </option>
                ))}
              </datalist>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {invoiceDispatchFields
                  .filter((field) => !HIDDEN_DISPATCH_KEYS.has(field.key))
                  .map((field) => {
                    const value = form.dispatch_details[field.key] ?? '';
                    const onChange = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
                      const nextValue = event.target.value;
                      setIsDirty(true);
                      setForm((current) => ({
                        ...current,
                        dispatch_details: { ...current.dispatch_details, [field.key]: nextValue },
                      }));
                    };
                    return (
                      <FieldRow key={field.key} label={field.label}>
                        {field.key === 'transporter_name' ? (
                          <F11TriggerInput
                            compactTag
                            ariaLabel={field.label}
                            listId="velora-saved-transporters"
                            placeholder="Type or F11 for saved transporter"
                            value={value}
                            onChange={(nextValue) => {
                              const match = savedTransporters.find(
                                (t) => t.name.toLowerCase() === nextValue.trim().toLowerCase()
                              );
                              setIsDirty(true);
                              setForm((current) => ({
                                ...current,
                                dispatch_details: {
                                  ...current.dispatch_details,
                                  transporter_name: match ? match.name : nextValue,
                                  ...(match?.address ? { transporter_address: match.address } : {}),
                                  ...(match?.gstin ? { transporter_gstin: match.gstin } : {}),
                                },
                              }));
                            }}
                            onOpenLookup={() =>
                              setLookupModal({
                                title: 'Saved Transporters',
                                rows: savedTransporters as Array<Record<string, unknown>>,
                                columns: [
                                  { key: 'code', label: 'Code' },
                                  { key: 'name', label: 'Transporter Name' },
                                  { key: 'address', label: 'Transporter Address' },
                                  { key: 'gstin', label: 'Transporter GSTIN' },
                                ],
                                onSelect: (r) => {
                                  setIsDirty(true);
                                  setForm((current) => ({
                                    ...current,
                                    dispatch_details: {
                                      ...current.dispatch_details,
                                      transporter_name: String(r.name || ''),
                                      transporter_address: String(r.address || current.dispatch_details.transporter_address || ''),
                                      transporter_gstin: String(r.gstin || current.dispatch_details.transporter_gstin || ''),
                                    },
                                  }));
                                },
                              })
                            }
                          />
                        ) : 'options' in field ? (
                          <select aria-label={field.label} className={inputCls} value={value} onChange={onChange}>
                            <option value="">Select</option>
                            {field.options.map((option) => <option key={option}>{option}</option>)}
                          </select>
                        ) : 'type' in field && field.type === 'number' ? (
                          <NumericInput aria-label={field.label} className={monoInputCls} value={value}
                            step="any"
                            onChange={onChange} />
                        ) : (
                          <input aria-label={field.label} className={monoInputCls} value={value}
                            type={'type' in field ? field.type : 'text'}
                            onChange={onChange} />
                        )}
                      </FieldRow>
                    );
                  })}
                <FieldRow label="Remarks" className="sm:col-span-2">
                  <textarea aria-label="Remarks" className={inputCls} rows={2} value={form.remarks}
                    onChange={(event) => { setIsDirty(true); setForm({ ...form, remarks: event.target.value }); }} />
                </FieldRow>
              </div>

              <div className="pt-2 border-t border-[var(--velora-border)] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[var(--velora-ink-muted)]">
                  Total Invoice Value:{' '}
                  <span className="font-mono font-bold tabular-nums text-[var(--velora-ink-strong)]">
                    {formatINR(form.total_invoice_inr)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (rows.length === 0) return;
                      const target = idx <= 0 ? rows.length - 1 : idx - 1;
                      populateRecord(rows[target], target);
                    }}
                    className="velora-btn-outline"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (rows.length === 0) return;
                      const target = idx >= rows.length - 1 || idx === -1 ? 0 : idx + 1;
                      populateRecord(rows[target], target);
                    }}
                    className="velora-btn-outline"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/velora/invoice-delete')}
                    className="velora-btn-outline !border-rose-300 dark:!border-rose-800 !text-rose-700 dark:!text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Screen
                  </button>
                </div>
              </div>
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
                Are you sure you want to delete Tax Invoice <span className="font-semibold text-[var(--velora-coral)]">{String(confirmDelete.document_number || confirmDelete.id)}</span>? This action cannot be undone.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="velora-btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteDelete}
                  disabled={busy}
                  className="velora-btn-primary"
                >
                  {busy ? 'Deleting...' : 'Delete Tax Invoice'}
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
