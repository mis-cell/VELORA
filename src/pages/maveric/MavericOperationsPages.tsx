import React, { useEffect, useState } from 'react';
import { Calculator, RefreshCw, Save, Search, Upload } from 'lucide-react';
import { apiGet, apiPost, apiPut } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatINR, roundDecimal } from '../../shared/formatters';
import {
  F11LookupModal,
  F11TriggerInput,
  FieldRow,
  MavericShellCard,
  inputCls,
  lastDayOfMonthIso,
  monoInputCls,
  toDisplayDate,
  useMavericLookups,
  type LookupColumn,
} from './MavericShared';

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
  const [searchQ, setSearchQ] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (q = searchQ) => {
    const res = await apiGet<{ rows: Array<{ id: string; taxinvoice_no: string; taxinvoice_date: string; waybill_no: string | null }> }>(
      '/maveric/waybills',
      q ? { q } : undefined
    );
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load('');
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taxInvNo.trim() || !waybillNo.trim()) {
      notify('error', 'Both Tax Invoice No and WayBill NO are required.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/maveric/waybills', { taxinvoice_no: taxInvNo.trim(), waybill_no: waybillNo.trim() });
      notify('success', `WayBill ${waybillNo.trim()} saved for ${taxInvNo.trim()}.`);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save WayBill.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MavericShellCard
      title="e-Way Bill Register"
      rightSlot={<a className="rounded-lg border px-4 py-2 font-semibold" href="https://ewaybillgst.gov.in/" target="_blank" rel="noreferrer">Open GST e-Way Bill Portal</a>}
      subtitle="Generate the e-Way Bill on the GST portal, then record its number against the matching tax invoice."
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <FieldRow label="Tax Invoice No" required className="md:col-span-5">
            <input
              className={monoInputCls}
              value={taxInvNo}
              onChange={(e) => setTaxInvNo(e.target.value)}
              placeholder="e.g. EXP/26-27/0001 or INV/26-27/000001"
            />
          </FieldRow>
          <FieldRow label="WayBill NO" required className="md:col-span-5">
            <input
              className={monoInputCls}
              value={waybillNo}
              aria-label="e-Way Bill number"
              inputMode="numeric"
              maxLength={12}
              pattern="[0-9]{12}"
              required
              onChange={(e) => setWaybillNo(e.target.value)}
              placeholder="Enter 12-digit E-Way Bill No."
            />
          </FieldRow>
          <div className="md:col-span-2 flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setTaxInvNo('');
                setWaybillNo('');
              }}
              className="px-3 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-semibold"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-[#EBDCE2] dark:border-[#2D293E] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-bold text-[#1F1926] dark:text-white">
            WayBill Details &nbsp; <span className="font-mono text-[#189AB4]">2026-2027</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#5A4C60] dark:text-[#C5B9CE]">Tax Invoice No Search</span>
            <input
              className={`${monoInputCls} w-56`}
              value={searchQ}
              onChange={(e) => {
                setSearchQ(e.target.value);
                void load(e.target.value);
              }}
              placeholder="Search invoice or waybill..."
            />
          </div>
        </div>

        <div className="border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
              <tr>
                <th className="px-3 py-2 w-16">SLNO#</th>
                <th className="px-3 py-2">TAXINVOICE NO</th>
                <th className="px-3 py-2">TAXINVOICE DATE</th>
                <th className="px-3 py-2">WAYBILL NO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
              {rows.map((r, i) => (
                <tr
                  key={r.id}
                  onClick={() => {
                    setTaxInvNo(r.taxinvoice_no);
                    setWaybillNo(r.waybill_no || '');
                  }}
                  className={`cursor-pointer hover:bg-[#FFF0F3] dark:hover:bg-[#261E2E] ${
                    taxInvNo === r.taxinvoice_no ? 'bg-[#FFF0F3]/80 dark:bg-[#2A1C28]' : ''
                  }`}
                >
                  <td className="px-3 py-2 font-mono">{i + 1}</td>
                  <td className="px-3 py-2 font-mono font-semibold text-[#189AB4] underline">{r.taxinvoice_no}</td>
                  <td className="px-3 py-2 font-mono">{toDisplayDate(r.taxinvoice_date)}</td>
                  <td className="px-3 py-2 font-mono font-semibold">{r.waybill_no || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </form>
    </MavericShellCard>
  );
}

// ============================================================================
// 6. CONTRACT UPLOAD (CSV / BATCH IMPORT)
// ============================================================================
export function ContractUploadPage() {
  const { notify } = useAuth();
  const [csvText, setCsvText] = useState(
    'our_contract_no,party_contract_no,contract_date,sale_type,party_name,quality_name,quantity_mt,rate_per_mt\nC/26-27/00301,PC/KRISHI/26-99,2026-12-01,Local,Krishi Agro Commodities Pvt Ltd,B-Twill Sacking Bags 580g,45.0,119200\nC/26-27/00302,PC/RTM/26-44,2026-12-02,Export,Rotterdam EcoPack BV,Hessian Cloth 10oz / 40" Export Prime,32.5,136500'
  );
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
      const res = await apiPost<{ importedCount: number; contractNumbers: string[] }>('/maveric/contracts/upload', {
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
    <MavericShellCard
      title="ContractUpload"
      subtitle="Batch import Sales Contracts from CSV file or spreadsheet paste directly into Bally Jute Sales Contract register."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-semibold cursor-pointer hover:bg-[#FAF4F6] dark:hover:bg-[#252134]">
            <Upload className="w-3.5 h-3.5 text-[#189AB4]" />
            <span>Load .CSV File</span>
            <input type="file" accept=".csv,.txt" onChange={handleFile} className="hidden" />
          </label>
          <button
            type="button"
            disabled={busy || previewRows.length === 0}
            onClick={() => void handleUpload()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" /> Upload {previewRows.length} Contract(s)
          </button>
        </div>

        <FieldRow label="CSV Data (our_contract_no, party_contract_no, contract_date, sale_type, party_name, quality_name, quantity_mt, rate_per_mt)">
          <textarea
            rows={5}
            className={`${monoInputCls} leading-relaxed`}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
          />
        </FieldRow>

        {resultMsg && (
          <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            {resultMsg}
          </div>
        )}

        <div className="border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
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
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
              {previewRows.map((r, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 font-mono font-semibold text-[#E6324B]">{r.our_contract_no}</td>
                  <td className="px-3 py-2 font-mono">{r.party_contract_no}</td>
                  <td className="px-3 py-2 font-mono">{r.contract_date}</td>
                  <td className="px-3 py-2">{r.sale_type}</td>
                  <td className="px-3 py-2">{r.party_name}</td>
                  <td className="px-3 py-2">{r.quality_name}</td>
                  <td className="px-3 py-2 text-right font-mono">{r.quantity_mt}</td>
                  <td className="px-3 py-2 text-right font-mono">{r.rate_per_mt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </MavericShellCard>
  );
}

// ============================================================================
// 7. PCSO ORDER ENTRY
// ============================================================================
export function PcsoOrderEntryPage() {
  const { notify } = useAuth();
  const { lookups } = useMavericLookups();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState(false);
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
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/maveric/pcso-orders');
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.jco_indent_number.trim()) {
      notify('error', 'PCSO No is required.');
      return;
    }
    setBusy(true);
    try {
      if (form.id) {
        await apiPut(`/maveric/pcso-orders/${form.id}`, form);
        notify('success', `PCSO ${form.jco_indent_number} updated.`);
      } else {
        await apiPost('/maveric/pcso-orders', form);
        notify('success', `PCSO ${form.jco_indent_number} saved.`);
      }
      setForm(blank());
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save PCSO.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <MavericShellCard
        title="PCSO Order Entry"
        subtitle="Exact MAVERIC PCSO Order Entry fields for Government B-Twill allocations, Indentor, Jute Linkage & Marka."
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <FieldRow label="PCSO No" required className="md:col-span-4">
              <input className={monoInputCls} value={form.jco_indent_number} onChange={(e) => setForm({ ...form, jco_indent_number: e.target.value })} />
            </FieldRow>
            <FieldRow label="PCSO Date" className="md:col-span-4">
              <input type="date" className={monoInputCls} value={form.order_date} onChange={(e) => setForm({ ...form, order_date: e.target.value })} />
            </FieldRow>
            <FieldRow label="Quantity" className="md:col-span-4">
              <input type="number" className={monoInputCls} value={form.allocated_bales} onChange={(e) => setForm({ ...form, allocated_bales: Number(e.target.value) || 0 })} />
            </FieldRow>

            <FieldRow label="Quality" className="md:col-span-8">
              <F11TriggerInput
                compactTag
                value={form.quality_name}
                onChange={(v) => setForm({ ...form, quality_name: v })}
                onOpenLookup={() =>
                  setLookupModal({
                    title: 'Jute Quality / Product Master',
                    rows: (lookups?.products || []) as Array<Record<string, unknown>>,
                    columns: [
                      { key: 'code', label: 'Code' },
                      { key: 'name', label: 'Quality Name' },
                      { key: 'standard_rate_inr', label: 'Std Rate' },
                    ],
                    onSelect: (r) => setForm({ ...form, product_id: String(r.id), quality_name: String(r.name), rate_per_mt_inr: Number(r.standard_rate_inr || 0) }),
                  })
                }
              />
            </FieldRow>
            <FieldRow label="Quality Type" className="md:col-span-4">
              <select className={inputCls} value={form.quality_type} onChange={(e) => setForm({ ...form, quality_type: e.target.value })}>
                <option value="">--Select--</option>
                <option value="A">TYPE &apos;A&apos;</option>
                <option value="B">TYPE &apos;B&apos;</option>
              </select>
            </FieldRow>

            <FieldRow label="Indentor" className="md:col-span-8">
              <input className={inputCls} value={form.indentor} onChange={(e) => setForm({ ...form, indentor: e.target.value })} />
            </FieldRow>
            <FieldRow label="Jute Linkage" className="md:col-span-4">
              <input className={inputCls} value={form.jute_linkage} onChange={(e) => setForm({ ...form, jute_linkage: e.target.value })} />
            </FieldRow>

            <FieldRow label="Agency" className="md:col-span-8">
              <input className={inputCls} value={form.agency_name} onChange={(e) => setForm({ ...form, agency_name: e.target.value })} />
            </FieldRow>
            <FieldRow label="Delivery Mode" className="md:col-span-4">
              <select className={inputCls} value={form.delivery_mode} onChange={(e) => setForm({ ...form, delivery_mode: e.target.value })}>
                <option value="">--Select--</option>
                <option value="Road">Road</option>
                <option value="Rail">Rail</option>
                <option value="Coastal">Coastal</option>
              </select>
            </FieldRow>

            <FieldRow label="Price" className="md:col-span-3">
              <input type="number" step="0.01" className={monoInputCls} value={form.rate_per_mt_inr} onChange={(e) => setForm({ ...form, rate_per_mt_inr: Number(e.target.value) || 0 })} />
            </FieldRow>
            <FieldRow label="Last Date of Despatch" className="md:col-span-4">
              <input type="date" className={monoInputCls} value={form.delivery_deadline} onChange={(e) => setForm({ ...form, delivery_deadline: e.target.value })} />
            </FieldRow>
            <FieldRow label="Extension Date" className="md:col-span-5">
              <input type="date" className={monoInputCls} value={form.extension_date} onChange={(e) => setForm({ ...form, extension_date: e.target.value })} />
            </FieldRow>

            <FieldRow label="Mill Name" className="md:col-span-12">
              <input className={inputCls} value={form.mill_name} onChange={(e) => setForm({ ...form, mill_name: e.target.value })} />
            </FieldRow>
            <FieldRow label="Colour Code (Marka)" className="md:col-span-12">
              <input className={inputCls} value={form.colour_code} onChange={(e) => setForm({ ...form, colour_code: e.target.value })} />
            </FieldRow>
          </div>

          <div className="flex justify-center gap-3 pt-2">
            <button type="submit" disabled={busy} className="px-5 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold">
              Save
            </button>
            <button type="button" onClick={() => setForm(blank())} className="px-5 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-semibold">
              Clear
            </button>
          </div>
        </form>

        <div className="mt-5 pt-3 border-t border-[#EBDCE2] dark:border-[#2D293E]">
          <div className="text-xs font-bold mb-2">Order Details</div>
          <div className="border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
                <tr>
                  <th className="px-3 py-2">PCSO</th>
                  <th className="px-3 py-2">PCSO Date</th>
                  <th className="px-3 py-2">Qlt. Type</th>
                  <th className="px-3 py-2">Quality Name</th>
                  <th className="px-3 py-2 text-right">Quantity</th>
                  <th className="px-3 py-2 text-right">Price</th>
                  <th className="px-3 py-2">VIEW</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
                {rows.map((r) => (
                  <tr key={String(r.id)} className="hover:bg-[#FFF0F3] dark:hover:bg-[#261E2E]">
                    <td className="px-3 py-2 font-mono font-semibold text-[#189AB4]">{String(r.jco_indent_number)}</td>
                    <td className="px-3 py-2 font-mono">{toDisplayDate(String(r.order_date))}</td>
                    <td className="px-3 py-2">{String(r.quality_type || 'B')}</td>
                    <td className="px-3 py-2 truncate max-w-[260px]">{String(r.quality_name || '')}</td>
                    <td className="px-3 py-2 text-right font-mono">{Number(r.allocated_bales || 0)}</td>
                    <td className="px-3 py-2 text-right font-mono">{Number(r.rate_per_mt_inr || 0).toFixed(2)}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() =>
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
                          })
                        }
                        className="text-[#189AB4] font-semibold underline"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </MavericShellCard>

      <F11LookupModal
        open={Boolean(lookupModal)}
        title={lookupModal?.title || ''}
        rows={lookupModal?.rows || []}
        columns={lookupModal?.columns || []}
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
  const { lookups } = useMavericLookups();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [iwNo, setIwNo] = useState('');
  const [invNo, setInvNo] = useState('');
  const [busy, setBusy] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/maveric/iw-entries', {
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
      await apiPost('/maveric/iw-entries/batch', { rows });
      notify('success', `Saved ${rows.length} ${mode === 'iw' ? 'IW' : 'Container Rent'} row(s).`);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Batch save failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MavericShellCard
      title={mode === 'iw' ? 'IW Entry' : 'Container Rent Entry'}
      subtitle={
        mode === 'iw'
          ? 'Inward Waybill / Export Container IW Tax Invoice tracking by invoice date range & IW No.'
          : 'Export Container Rent & Cont Reverse billing by IW No. (F11).'
      }
    >
      <div className="space-y-4">
        {mode === 'iw' ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <FieldRow label="Tax Inv From Date" className="md:col-span-3">
              <input type="date" className={monoInputCls} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </FieldRow>
            <FieldRow label="Tax Inv To Date" className="md:col-span-3">
              <input type="date" className={monoInputCls} value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </FieldRow>
            <FieldRow label="IW No" className="md:col-span-4">
              <input className={monoInputCls} value={iwNo} onChange={(e) => setIwNo(e.target.value)} />
            </FieldRow>
            <div className="md:col-span-2">
              <button type="button" onClick={() => void load()} className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#189AB4] text-white text-xs font-semibold">
                <Search className="w-3.5 h-3.5" /> Search
              </button>
            </div>
            <FieldRow label="Tax Invoice No Search" className="md:col-span-6">
              <input className={monoInputCls} value={invNo} onChange={(e) => setInvNo(e.target.value)} placeholder="Filter by Inv No..." />
            </FieldRow>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <FieldRow label="IW No" className="md:col-span-6">
              <F11TriggerInput
                compactTag
                value={iwNo}
                onChange={setIwNo}
                onOpenLookup={() => setLookupOpen(true)}
              />
            </FieldRow>
            <div className="md:col-span-2">
              <button type="button" onClick={() => void load()} className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#189AB4] text-white text-xs font-semibold">
                <Search className="w-3.5 h-3.5" /> Search
              </button>
            </div>
          </div>
        )}

        <div className="border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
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
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
              {rows.map((r, idx) => (
                <tr key={String(r.id)}>
                  {mode === 'container' && <td className="px-2.5 py-1.5 font-mono font-semibold text-[#189AB4]">{String(r.iw_no)}</td>}
                  <td className="px-2.5 py-1.5 font-mono font-semibold">{String(r.inv_no)}</td>
                  <td className="px-2.5 py-1.5 font-mono">{toDisplayDate(String(r.inv_date))}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono">{Number(r.no_of_bales || 0)}</td>
                  {mode === 'iw' && <td className="px-2.5 py-1.5 font-mono">{String(r.debit_note_no || '')}</td>}
                  {mode === 'iw' && <td className="px-2.5 py-1.5 font-mono text-[#189AB4]">{String(r.iw_no)}</td>}
                  <td className="px-2.5 py-1.5 font-mono">{String(r.container_no || '')}</td>
                  {mode === 'iw' ? (
                    <>
                      <td className="px-2 py-1"><input className={`${monoInputCls} min-w-[110px]`} value={String(r.iw_tax_inv1 || '')} onChange={(e) => updateCell(idx, 'iw_tax_inv1', e.target.value)} /></td>
                      <td className="px-2 py-1"><input type="date" className={monoInputCls} value={String(r.iw_tax_date || '')} onChange={(e) => updateCell(idx, 'iw_tax_date', e.target.value)} /></td>
                      <td className="px-2 py-1"><input type="number" className={`${monoInputCls} text-right min-w-[90px]`} value={Number(r.iw_value || 0)} onChange={(e) => updateCell(idx, 'iw_value', Number(e.target.value) || 0)} /></td>
                    </>
                  ) : (
                    <>
                      <td className="px-2 py-1"><input className={`${monoInputCls} min-w-[110px]`} value={String(r.container_inv_no || '')} onChange={(e) => updateCell(idx, 'container_inv_no', e.target.value)} /></td>
                      <td className="px-2 py-1"><input type="date" className={monoInputCls} value={String(r.container_inv_date || '')} onChange={(e) => updateCell(idx, 'container_inv_date', e.target.value)} /></td>
                      <td className="px-2 py-1"><input type="number" className={`${monoInputCls} text-right min-w-[90px]`} value={Number(r.container_value || 0)} onChange={(e) => updateCell(idx, 'container_value', Number(e.target.value) || 0)} /></td>
                      <td className="px-2 py-1"><input type="number" className={`${monoInputCls} text-right min-w-[90px]`} value={Number(r.cont_reverse || 0)} onChange={(e) => updateCell(idx, 'cont_reverse', Number(e.target.value) || 0)} /></td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-center gap-3">
          {mode === 'iw' && (
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 px-5 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveAll()}
            className="inline-flex items-center gap-1.5 px-5 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" /> Save
          </button>
        </div>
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
    </MavericShellCard>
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
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/maveric/freight-entries');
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

  const handleSave = async () => {
    if (!iwNo.trim() || !iwTaxInvNo.trim()) {
      notify('error', 'IW No and IW Tax Invoice No are required.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/maveric/freight-entries', {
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
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save Freight Entry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <MavericShellCard
        title="Freight Entry"
        subtitle="HSN-wise IW Freight billing with CGST, SGST, Reverse Charge & Calculate/Save."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <FieldRow label="IW No" className="md:col-span-4">
              <input className={monoInputCls} value={iwNo} onChange={(e) => setIwNo(e.target.value)} />
            </FieldRow>
            <FieldRow label="IW Tax Invoice No" className="md:col-span-4">
              <input className={monoInputCls} value={iwTaxInvNo} onChange={(e) => setIwTaxInvNo(e.target.value)} />
            </FieldRow>
            <FieldRow label="IW Tax Invoice Date" className="md:col-span-2">
              <input type="date" className={monoInputCls} value={iwTaxInvDate} onChange={(e) => setIwTaxInvDate(e.target.value)} />
            </FieldRow>
            <FieldRow label="No of Cont :" className="md:col-span-2">
              <input type="number" className={monoInputCls} value={noOfCont} onChange={(e) => setNoOfCont(Number(e.target.value) || 1)} />
            </FieldRow>
          </div>

          <div className="border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
                <tr>
                  <th className="px-2.5 py-2">HSN</th>
                  <th className="px-2.5 py-2">DESC</th>
                  <th className="px-2.5 py-2 text-right">Tax (%)</th>
                  <th className="px-2.5 py-2 text-right">Fix</th>
                  <th className="px-2.5 py-2 text-right">Value</th>
                  <th className="px-2.5 py-2 text-right">CGST</th>
                  <th className="px-2.5 py-2 text-right">SGST</th>
                  <th className="px-2.5 py-2">Reverse</th>
                  <th className="px-2.5 py-2 text-right">Reverse Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
                {lines.map((l, idx) => (
                  <tr key={idx}>
                    <td className="px-2 py-1"><input className={`${monoInputCls} w-24`} value={l.hsn} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, hsn: e.target.value } : x)))} /></td>
                    <td className="px-2 py-1"><input className={`${inputCls} min-w-[200px]`} value={l.desc} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, desc: e.target.value } : x)))} /></td>
                    <td className="px-2 py-1"><input type="number" className={`${monoInputCls} w-16 text-right`} value={l.tax_pct} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, tax_pct: Number(e.target.value) || 0 } : x)))} /></td>
                    <td className="px-2 py-1"><input type="number" className={`${monoInputCls} w-20 text-right`} value={l.fix} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, fix: Number(e.target.value) || 0 } : x)))} /></td>
                    <td className="px-2 py-1"><input type="number" className={`${monoInputCls} w-24 text-right`} value={l.value} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, value: Number(e.target.value) || 0 } : x)))} /></td>
                    <td className="px-2 py-1"><input type="number" className={`${monoInputCls} w-24 text-right`} value={l.cgst} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, cgst: Number(e.target.value) || 0 } : x)))} /></td>
                    <td className="px-2 py-1"><input type="number" className={`${monoInputCls} w-24 text-right`} value={l.sgst} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, sgst: Number(e.target.value) || 0 } : x)))} /></td>
                    <td className="px-2 py-1">
                      <select className={inputCls} value={l.reverse} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, reverse: e.target.value } : x)))}>
                        <option value="No">No</option>
                        <option value="Yes">Yes</option>
                      </select>
                    </td>
                    <td className="px-2 py-1"><input type="number" className={`${monoInputCls} w-24 text-right`} value={l.reverse_value} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, reverse_value: Number(e.target.value) || 0 } : x)))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-2 border-t border-[#EBDCE2] dark:border-[#2D293E]">
            <FieldRow label="Total Value :" className="md:col-span-3">
              <input readOnly className={monoInputCls} value={totalValue.toFixed(2)} />
            </FieldRow>
            <FieldRow label="Total CGST :" className="md:col-span-3">
              <input readOnly className={monoInputCls} value={totalCgst.toFixed(2)} />
            </FieldRow>
            <FieldRow label="Total SGST :" className="md:col-span-3">
              <input readOnly className={monoInputCls} value={totalSgst.toFixed(2)} />
            </FieldRow>
            <FieldRow label="Total Reverse Value :" className="md:col-span-3">
              <input readOnly className={monoInputCls} value={totalReverse.toFixed(2)} />
            </FieldRow>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                setLines((p) => [...p, { hsn: '996511', desc: '', tax_pct: 18, fix: 0, value: 0, cgst: 0, sgst: 0, reverse: 'No', reverse_value: 0 }])
              }
              className="px-3 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-semibold"
            >
              + Add HSN Line
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCalculate}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#189AB4] hover:bg-[#0E7490] text-white text-xs font-semibold"
              >
                <Calculator className="w-3.5 h-3.5" /> Calculate
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 px-5 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          </div>
        </div>
      </MavericShellCard>

      {savedList.length > 0 && (
        <div className="bg-white/95 dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#EBDCE2] dark:border-[#2D293E] text-xs font-bold">
            Saved Freight Entries ({savedList.length})
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
              <tr>
                <th className="px-3 py-2">IW No</th>
                <th className="px-3 py-2">IW Tax Invoice No</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2 text-right">Cont</th>
                <th className="px-3 py-2 text-right">Total Value</th>
                <th className="px-3 py-2 text-right">CGST</th>
                <th className="px-3 py-2 text-right">SGST</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
              {savedList.map((r) => (
                <tr key={String(r.id)}>
                  <td className="px-3 py-2 font-mono font-semibold text-[#189AB4]">{String(r.iw_no)}</td>
                  <td className="px-3 py-2 font-mono">{String(r.iw_tax_invoice_no)}</td>
                  <td className="px-3 py-2 font-mono">{toDisplayDate(String(r.iw_tax_invoice_date))}</td>
                  <td className="px-3 py-2 text-right font-mono">{Number(r.no_of_cont || 0)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatINR(Number(r.total_value || 0))}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatINR(Number(r.total_cgst || 0))}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatINR(Number(r.total_sgst || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 11. JC TDS (GSTR7) RECEIVED ENTRY
// ============================================================================
const GST_GROUPS = [
  { name: 'Food Corporation of India (Punjab)', code: 'GRP-FCI', gstn: '03AAACF0365N1Z2' },
  { name: 'PUNSUP Chandigarh', code: 'GRP-PUNSUP', gstn: '03AAACP7841E1Z9' },
  { name: 'HAFED Haryana', code: 'GRP-HAFED', gstn: '06AAACH1042B1Z7' },
  { name: 'West Bengal Essential Commodities Supply Corp', code: 'GRP-WBECSC', gstn: '19AAACW2210D1Z3' },
];

export function JcTdsPage() {
  const { notify } = useAuth();
  const [filterYear, setFilterYear] = useState(2026);
  const [filterMonth, setFilterMonth] = useState('');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState(false);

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
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/maveric/jc-tds', {
      year: filterYear,
      month: filterMonth || undefined,
    });
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.group_name || !form.gstn_no) {
      notify('error', 'Select a GST Group and GSTN No.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/maveric/jc-tds', form);
      notify('success', `JC TDS (GSTR7) entry saved for ${form.group_name}.`);
      setForm(blank());
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save TDS entry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MavericShellCard
      title="JC TDS (GSTR7) Received Entry"
      subtitle="Monthly Government GST TDS (GSTR-7) credit entry by GST Group, GSTN, Year & Month."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-3 pb-3 border-b border-[#EBDCE2] dark:border-[#2D293E]">
          <FieldRow label="Year" className="w-28">
            <input type="number" className={monoInputCls} value={filterYear} onChange={(e) => setFilterYear(Number(e.target.value) || 2026)} />
          </FieldRow>
          <FieldRow label="Month" className="w-44">
            <select className={inputCls} value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)}>
              <option value="">Select Month</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {new Date(2026, m - 1, 1).toLocaleString('en-IN', { month: 'long' })}
                </option>
              ))}
            </select>
          </FieldRow>
          <button type="button" onClick={() => void load()} className="px-4 py-1.5 rounded-lg bg-[#189AB4] text-white text-xs font-semibold">
            Search
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <FieldRow label="Group Name" className="md:col-span-7">
              <select
                className={inputCls}
                value={form.group_name}
                onChange={(e) => {
                  const g = GST_GROUPS.find((x) => x.name === e.target.value);
                  setForm({
                    ...form,
                    group_name: e.target.value,
                    group_code: g?.code || '',
                    gstn_no: g?.gstn || '',
                  });
                }}
              >
                <option value="">Select GST Group</option>
                {GST_GROUPS.map((g) => (
                  <option key={g.code} value={g.name}>{g.name}</option>
                ))}
              </select>
            </FieldRow>
            <FieldRow label="Group Code" className="md:col-span-5">
              <input readOnly className={monoInputCls} value={form.group_code} />
            </FieldRow>

            <FieldRow label="GSTN No" className="md:col-span-4">
              <input className={monoInputCls} value={form.gstn_no} onChange={(e) => setForm({ ...form, gstn_no: e.target.value })} />
            </FieldRow>
            <FieldRow label="Year" className="md:col-span-2">
              <input
                type="number"
                className={monoInputCls}
                value={form.tds_year}
                onChange={(e) => {
                  const y = Number(e.target.value) || 2026;
                  setForm({ ...form, tds_year: y, last_date_of_month: lastDayOfMonthIso(y, form.tds_month) });
                }}
              />
            </FieldRow>
            <FieldRow label="Month" className="md:col-span-3">
              <select
                className={inputCls}
                value={form.tds_month}
                onChange={(e) => {
                  const m = Number(e.target.value) || 1;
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
            <FieldRow label="Last Date of Month" className="md:col-span-3">
              <input readOnly className={monoInputCls} value={toDisplayDate(form.last_date_of_month)} />
            </FieldRow>

            <FieldRow label="Taxable Value (Rs.)" className="md:col-span-4">
              <input type="number" step="0.01" className={monoInputCls} value={form.taxable_value} onChange={(e) => setForm({ ...form, taxable_value: Number(e.target.value) || 0 })} />
            </FieldRow>
            <FieldRow label="TDS on CGST (Rs.)" className="md:col-span-4">
              <input
                type="number"
                step="0.01"
                className={monoInputCls}
                value={form.tds_cgst}
                onChange={(e) => {
                  const v = Number(e.target.value) || 0;
                  setForm({ ...form, tds_cgst: v, total_amount: roundDecimal(v + form.tds_sgst + form.tds_igst, 2) });
                }}
              />
            </FieldRow>
            <FieldRow label="TDS on SGST (Rs.)" className="md:col-span-4">
              <input
                type="number"
                step="0.01"
                className={monoInputCls}
                value={form.tds_sgst}
                onChange={(e) => {
                  const v = Number(e.target.value) || 0;
                  setForm({ ...form, tds_sgst: v, total_amount: roundDecimal(form.tds_cgst + v + form.tds_igst, 2) });
                }}
              />
            </FieldRow>

            <FieldRow label="TDS on IGST (Rs.)" className="md:col-span-4">
              <input
                type="number"
                step="0.01"
                className={monoInputCls}
                value={form.tds_igst}
                onChange={(e) => {
                  const v = Number(e.target.value) || 0;
                  setForm({ ...form, tds_igst: v, total_amount: roundDecimal(form.tds_cgst + form.tds_sgst + v, 2) });
                }}
              />
            </FieldRow>
            <FieldRow label="Total (Rs.)" className="md:col-span-4">
              <input type="number" step="0.01" className={`${monoInputCls} font-bold text-[#E6324B]`} value={form.total_amount} onChange={(e) => setForm({ ...form, total_amount: Number(e.target.value) || 0 })} />
            </FieldRow>
            <div className="md:col-span-4 flex items-end gap-2">
              <button type="submit" disabled={busy} className="px-5 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold">
                Save
              </button>
              <button type="button" onClick={() => setForm(blank())} className="px-5 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-semibold">
                Clear
              </button>
            </div>
          </div>
        </form>

        <div className="pt-2">
          <div className="text-xs font-bold text-right mb-2 text-[#189AB4]">Financial Year : 2026-2027 Details</div>
          <div className="border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
                <tr>
                  <th className="px-3 py-2">MonthLastDt</th>
                  <th className="px-3 py-2">GSTNO</th>
                  <th className="px-3 py-2">GST GROUP NAME</th>
                  <th className="px-3 py-2 text-right">TAXABLE VALUE</th>
                  <th className="px-3 py-2 text-right">TDS CGST</th>
                  <th className="px-3 py-2 text-right">TDS SGST</th>
                  <th className="px-3 py-2 text-right">TDS IGST</th>
                  <th className="px-3 py-2 text-right">TOTAL AMOUNT</th>
                  <th className="px-3 py-2">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
                {rows.map((r) => (
                  <tr key={String(r.id)}>
                    <td className="px-3 py-2 font-mono">{toDisplayDate(String(r.last_date_of_month))}</td>
                    <td className="px-3 py-2 font-mono">{String(r.gstn_no)}</td>
                    <td className="px-3 py-2">{String(r.group_name)}</td>
                    <td className="px-3 py-2 text-right font-mono">{Number(r.taxable_value || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono">{Number(r.tds_cgst || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono">{Number(r.tds_sgst || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono">{Number(r.tds_igst || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">{Number(r.total_amount || 0).toFixed(2)}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() =>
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
                          })
                        }
                        className="text-[#189AB4] underline font-semibold"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </MavericShellCard>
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
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<{ id: string; arn_no: string; effective_date: string }> }>('/maveric/export-arns');
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arnNo.trim() || !effDate.trim()) {
      notify('error', 'ARN No and Effective Date are required.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/maveric/export-arns', { id: editId || undefined, arn_no: arnNo.trim(), effective_date: effDate });
      notify('success', `ARN ${arnNo.trim().toUpperCase()} saved.`);
      setEditId('');
      setArnNo('');
      setEffDate('');
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save ARN.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MavericShellCard
      title="ARN NO Entry"
      subtitle="Export LUT / Application Reference Number (ARN) register and effective validity dates."
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end max-w-3xl mx-auto">
          <FieldRow label="ARN No" required className="md:col-span-7">
            <input className={monoInputCls} value={arnNo} onChange={(e) => setArnNo(e.target.value)} placeholder="e.g. AD190326009213D" />
          </FieldRow>
          <FieldRow label="Effective Date" required className="md:col-span-5">
            <input type="date" className={monoInputCls} value={effDate} onChange={(e) => setEffDate(e.target.value)} />
          </FieldRow>
          <div className="md:col-span-12 flex justify-center gap-3 pt-1">
            <button type="submit" disabled={busy} className="px-6 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold">
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setEditId('');
                setArnNo('');
                setEffDate('');
              }}
              className="px-6 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-semibold"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="max-w-xl mx-auto border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
              <tr>
                <th className="px-3 py-2">ARN NO</th>
                <th className="px-3 py-2">ARN DATE</th>
                <th className="px-3 py-2 w-20">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono font-semibold text-[#189AB4]">{r.arn_no}</td>
                  <td className="px-3 py-2 font-mono">{toDisplayDate(r.effective_date)}</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditId(r.id);
                        setArnNo(r.arn_no);
                        setEffDate(r.effective_date);
                      }}
                      className="text-[#189AB4] underline font-semibold"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </form>
    </MavericShellCard>
  );
}

// ============================================================================
// 13. PACK STOCK ENTRY
// ============================================================================
export function PackStockEntryPage() {
  const { notify } = useAuth();
  const { lookups } = useMavericLookups();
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
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/maveric/pack-stock');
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
      await apiPost('/maveric/pack-stock', form);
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
      <MavericShellCard
        title="Pack Stock Entry"
        subtitle="Daily packed finished goods stock entry by Quality Group, Quality (F11), Packing (F11), Gross & Pack Sheet Weight."
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <FieldRow label="Stock Date" className="md:col-span-4">
              <input type="date" className={monoInputCls} value={form.stock_date} onChange={(e) => setForm({ ...form, stock_date: e.target.value })} />
            </FieldRow>
            <FieldRow label="Quality Group" className="md:col-span-4">
              <select className={inputCls} value={form.quality_group} onChange={(e) => setForm({ ...form, quality_group: e.target.value })}>
                <option value="Sacking">Sacking</option>
                <option value="Hessian">Hessian</option>
                <option value="Jute Yarn">Jute Yarn</option>
                <option value="Raw Jute">Raw Jute</option>
              </select>
            </FieldRow>
            <div className="md:col-span-4" />

            <FieldRow label="Quality" required className="md:col-span-12">
              <F11TriggerInput
                value={form.quality_name}
                onChange={(v) => setForm({ ...form, quality_name: v })}
                onOpenLookup={() =>
                  setLookupModal({
                    title: 'Jute Quality / Product Master',
                    rows: (lookups?.products || []) as Array<Record<string, unknown>>,
                    columns: [
                      { key: 'code', label: 'Code' },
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
                    ],
                    onSelect: (r) => setForm({ ...form, packing_code: String(r.code), packing_name: String(r.name) }),
                  })
                }
              />
            </FieldRow>

            <FieldRow label="Unit" className="md:col-span-3">
              <div className="flex gap-1.5">
                <input type="number" className={monoInputCls} value={form.unit_qty} onChange={(e) => setForm({ ...form, unit_qty: Number(e.target.value) || 0 })} />
                <select className={`${inputCls} max-w-[95px]`} value={form.unit_uom} onChange={(e) => setForm({ ...form, unit_uom: e.target.value })}>
                  <option value="Bales">Bales</option>
                  <option value="Rolls">Rolls</option>
                  <option value="Bags">Bags</option>
                </select>
              </div>
            </FieldRow>

            <FieldRow label="Gross Weight (in M.Ton)" className="md:col-span-3">
              <input
                type="number"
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
              <input
                type="number"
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
              <div className="flex gap-1.5">
                <input type="number" step="0.001" className={monoInputCls} value={form.quantity_myp} onChange={(e) => setForm({ ...form, quantity_myp: Number(e.target.value) || 0 })} />
                <input className={`${inputCls} max-w-[95px]`} value={form.qty_myp_uom} onChange={(e) => setForm({ ...form, qty_myp_uom: e.target.value })} />
              </div>
            </FieldRow>

            <div className="md:col-span-4 flex items-end gap-2">
              <button type="submit" disabled={busy} className="px-5 py-1.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold">
                Save
              </button>
              <button type="button" onClick={() => setForm(blank())} className="px-5 py-1.5 rounded-lg border border-[#DFCED6] dark:border-[#352F47] text-xs font-semibold">
                Clear
              </button>
            </div>
          </div>
        </form>

        <div className="mt-4 border border-[#EBDCE2] dark:border-[#2D293E] rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#FAF4F6] dark:bg-[#232032] text-[#5A4C60] dark:text-[#C5B9CE]">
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
            <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#252134]">
              {rows.map((r) => (
                <tr key={String(r.id)}>
                  <td className="px-3 py-2 font-mono">{toDisplayDate(String(r.stock_date))}</td>
                  <td className="px-3 py-2">{String(r.quality_group)}</td>
                  <td className="px-3 py-2">{String(r.quality_name)}</td>
                  <td className="px-3 py-2">{String(r.packing_name || '—')}</td>
                  <td className="px-3 py-2 text-right font-mono">{Number(r.unit_qty || 0)}</td>
                  <td className="px-3 py-2">{String(r.unit_uom)}</td>
                  <td className="px-3 py-2 text-right font-mono">{Number(r.gross_weight_mt || 0).toFixed(3)}</td>
                  <td className="px-3 py-2 text-right font-mono">{Number(r.pack_sheet_weight_mt || 0).toFixed(3)}</td>
                  <td className="px-3 py-2">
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
                      className="text-[#189AB4] underline font-semibold"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </MavericShellCard>

      <F11LookupModal
        open={Boolean(lookupModal)}
        title={lookupModal?.title || ''}
        rows={lookupModal?.rows || []}
        columns={lookupModal?.columns || []}
        onSelect={(r) => lookupModal?.onSelect(r)}
        onClose={() => setLookupModal(null)}
      />
    </div>
  );
}
