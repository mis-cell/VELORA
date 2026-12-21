import { proformaDetailFields, readProformaDetails } from '../../shared/proformaDetails';
import React, { useEffect, useState } from 'react';
import { Download, FileText, Printer, Trash2, Search, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { apiGet, apiPost, isStaticMode } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../shared/formatters';
import { ERPFormSection, ErpBadge } from '../../components/ErpFormPrimitives';
import {
  FieldRow,
  VeloraShellCard,
  downloadExcelCsv,
  downloadTextFile,
  inputCls,
  monoInputCls,
  toDisplayDate,
} from './VeloraShared';

// ============================================================================
// 14. PROFORMA INVOICE PRINT
// ============================================================================
export function ProformaPrintPage() {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [selectedId, setSelectedId] = useState('');

  useEffect(() => {
    void apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/proformas').then((res) => {
      const list = res.rows || [];
      setRows(list);
      if (list[0]) setSelectedId(String(list[0].id));
    });
  }, []);

  const selected = rows.find((r) => String(r.id) === selectedId) || rows[0];
  const details = readProformaDetails(selected?.details);

  return (
    <VeloraShellCard
      title="ProformaInvoice Print"
      subtitle="Printable Proforma Invoice Cum Delivery Instruction (Lorry Pass) for Bally Jute Company Limited."
      rightSlot={
        selected && (
          <button
            type="button"
            onClick={() => window.print()}
            className="velora-btn-primary h-8 px-3.5 text-xs no-print"
          >
            <Printer className="w-3.5 h-3.5" /> Print Lorry Pass
          </button>
        )
      }
    >
      <div className="space-y-3">
        <div className="no-print">
          <ERPFormSection
            stepNumber={1}
            title="Select Proforma Invoice for Lorry Pass Print"
            tone="ocean"
            icon={<Printer className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />}
          >
            <div className="max-w-lg">
              <FieldRow label="Proforma Invoice">
                <select className={inputCls} value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                  {rows.map((r) => (
                    <option key={String(r.id)} value={String(r.id)}>
                      {String(r.prof_inv_no)} · {String(r.party_name)} ({toDisplayDate(String(r.prof_inv_date))})
                    </option>
                  ))}
                </select>
              </FieldRow>
            </div>
          </ERPFormSection>
        </div>

        {selected && (
          <div className="border border-[var(--velora-border)] rounded-xl p-6 bg-[var(--velora-surface)] text-[var(--velora-ink)] space-y-4 text-xs">
            <div className="border-b border-[var(--velora-border)] pb-3 flex justify-between items-start">
              <div>
                <div className="text-base font-bold text-[var(--velora-ink-strong)]">BALLY JUTE COMPANY LIMITED</div>
                <div className="text-[var(--velora-ink-secondary)]">5, G. T. Road (North), Bally, Howrah – 711201, West Bengal</div>
                <div className="font-mono text-[11px] text-[var(--velora-ink-muted)]">GSTIN: 19AABCB1948E1Z6 · State Code: 19</div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold uppercase text-[var(--velora-primary)]">Proforma Invoice / Lorry Pass</div>
                <div className="font-mono font-bold text-sm text-[var(--velora-ink-strong)] mt-0.5">{String(selected.prof_inv_no)}</div>
                <div className="font-mono text-[var(--velora-ink-muted)]">Date: {toDisplayDate(String(selected.prof_inv_date))}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="font-bold text-[var(--velora-ink-secondary)]">Buyer / Party</div>
                <div className="font-semibold text-sm">{String(selected.party_name)}</div>
                <div>{String(selected.party_address || '')}</div>
                <div>{String(selected.city || '')}, {String(selected.state || '')}</div>
                <div>Broker: {String(selected.broker_name || 'Direct')}</div>
              </div>
              <div className="space-y-1 font-mono">
                <div>Sale Type: <span className="font-semibold">{String(selected.sale_type)}</span></div>
                <div>Our Contract: <span className="font-semibold">{String(selected.our_contract_no || '—')}</span></div>
                <div>Allocation No: <span className="font-semibold">{String(selected.allocation_no || '—')}</span></div>
                <div>S.D.O / P.D.O: <span className="font-semibold">{String(selected.sdo_no || '—')} / {String(selected.pdo_no || '—')}</span></div>
              </div>
            </div>

            <table className="w-full border border-[#EBDCE2] dark:border-[#2D293E] text-xs">
              <thead className="bg-[#FAF4F6] dark:bg-[#232032]">
                <tr>
                  <th className="px-3 py-2 text-left">Quality &amp; Packing</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Net Wt (MT)</th>
                  <th className="px-3 py-2 text-right">Gross Wt (MT)</th>
                  <th className="px-3 py-2 text-right">Rate</th>
                  <th className="px-3 py-2 text-right">Material Value</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="px-3 py-2">
                    <div className="font-semibold">{String(selected.quality_name)}</div>
                    <div className="text-[11px] text-[#6E5F73]">{String(selected.packing_name || '')}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{Number(selected.quantity || 0)} {String(selected.qty_uom || '')}</td>
                  <td className="px-3 py-2 text-right font-mono">{Number(selected.net_weight_mt || 0).toFixed(3)}</td>
                  <td className="px-3 py-2 text-right font-mono">{Number(selected.gross_weight_mt || 0).toFixed(3)}</td>
                  <td className="px-3 py-2 text-right font-mono">{formatINR(Number(selected.rate || 0))}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">{formatINR(Number(selected.total_material_value || 0))}</td>
                </tr>
              </tbody>
            </table>

            {selected.shipping_address ? <p><strong>Shipping Address</strong> {String(selected.shipping_address)}</p> : null}
            <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {proformaDetailFields.map(({ key, label }) => {
                const value = details[key];
                return value ? <div key={key}><dt className="font-semibold">{label}</dt><dd>{key === 'removal_at' ? value.replace('T', ' ') : value}</dd></div> : null;
              })}
            </dl>

            <div className="flex justify-end">
              <div className="w-64 space-y-1 font-mono text-xs">
                <div className="flex justify-between"><span>CGST ({Number(selected.cgst_rate || 0)}%):</span><span>{formatINR(Number(selected.cgst_amount || 0))}</span></div>
                <div className="flex justify-between"><span>SGST ({Number(selected.sgst_rate || 0)}%):</span><span>{formatINR(Number(selected.sgst_amount || 0))}</span></div>
                <div className="flex justify-between"><span>IGST ({Number(selected.igst_rate || 0)}%):</span><span>{formatINR(Number(selected.igst_amount || 0))}</span></div>
                <div className="flex justify-between"><span>Lorry Hire:</span><span>{formatINR(Number(selected.lorry_hire || 0))}</span></div>
                <div className="flex justify-between pt-1 border-t border-[#EBDCE2] dark:border-[#2D293E] font-bold text-sm">
                  <span>Net Amount:</span><span>{formatINR(Number(selected.net_amount || 0))}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </VeloraShellCard>
  );
}

// ============================================================================
// 15. TAX INVOICE PRINT (.TXT)
// ============================================================================
export function TaxInvoicePrintTxtPage() {
  const { notify } = useAuth();
  const [saleType, setSaleType] = useState<'Local' | 'Government' | 'Export'>('Local');
  const [invoiceRange, setInvoiceRange] = useState('');
  const [drivePrefix, setDrivePrefix] = useState('C:\\');
  const [fileName, setFileName] = useState('TAXINV1126');
  const [actionMode, setActionMode] = useState<'View' | 'Download'>('View');
  const [txtPreview, setTxtPreview] = useState('');
  const [count, setCount] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiGet<{ count: number; txtContent: string }>('/velora/print/tax-invoices', {
        saleType,
        range: invoiceRange,
      });
      setTxtPreview(res.txtContent || '');
      setCount(res.count);
      if (actionMode === 'Download') {
        downloadTextFile(`${fileName || 'TAXINV1126'}.TXT`, res.txtContent || '');
        notify('success', `Downloaded ${fileName}.TXT (${res.count} invoice(s)).`);
      } else {
        notify('success', `Loaded ${res.count} ${saleType} invoice(s) for preview.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to generate TXT print.');
    }
  };

  return (
    <VeloraShellCard
      title="Tax Invoice Print"
      subtitle="Generate formatted dot-matrix / plain .TXT Tax Invoice output for Local, Government or Export invoices."
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <ERPFormSection
          stepNumber={1}
          title="Dot-Matrix / Plain .TXT Output Parameters"
          subtitle="Select sales channel, invoice range, and output filename"
          tone="coral"
          icon={<FileText className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-12 flex flex-wrap items-center gap-5 text-xs font-semibold">
              <span className="velora-label !mb-0">Sale Type:</span>
              {(['Local', 'Government', 'Export'] as const).map((t) => (
                <label key={t} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" name="txtSaleType" checked={saleType === t} onChange={() => setSaleType(t)} className="accent-[#E6324B]" />
                  {t}
                </label>
              ))}
            </div>

            <FieldRow label="Invoice No Range (e.g 1,2,5,10-12)" className="md:col-span-5">
              <input className={monoInputCls} value={invoiceRange} onChange={(e) => setInvoiceRange(e.target.value)} placeholder="Leave blank for all, or e.g 1,2,5,10-12" />
            </FieldRow>

            <FieldRow label="Output File Name (.TXT)" className="md:col-span-4">
              <div className="flex items-center gap-1.5 min-w-0">
                <select className={`${monoInputCls} w-[72px] shrink-0`} value={drivePrefix} onChange={(e) => setDrivePrefix(e.target.value)}>
                  <option value="C:\">C:\</option>
                  <option value="D:\">D:\</option>
                </select>
                <input className={`${monoInputCls} flex-1 min-w-0`} value={fileName} onChange={(e) => setFileName(e.target.value)} />
                <span className="font-mono text-[11px] font-bold text-[var(--velora-ink-muted)] shrink-0">.TXT</span>
              </div>
            </FieldRow>

            <FieldRow label="Action" className="md:col-span-3">
              <div className="flex items-center gap-2">
                <select className={inputCls} value={actionMode} onChange={(e) => setActionMode(e.target.value as 'View' | 'Download')}>
                  <option value="View">View</option>
                  <option value="Download">Download</option>
                </select>
                <button type="submit" className="velora-btn-primary h-8 px-4 text-xs shrink-0">
                  Submit
                </button>
              </div>
            </FieldRow>
          </div>
        </ERPFormSection>

        {count !== null && (
          <ERPFormSection
            stepNumber={2}
            title={`${fileName}.TXT Output Preview (${count} invoice(s))`}
            tone="ocean"
            rightSlot={
              <button
                type="button"
                onClick={() => downloadTextFile(`${fileName || 'TAXINV1126'}.TXT`, txtPreview)}
                className="velora-btn-secondary h-7 px-3 text-[11px]"
              >
                <Download className="w-3 h-3" /> Download .TXT
              </button>
            }
          >
            <pre className="p-3.5 rounded-md bg-[#12101B] text-[#E6F4F1] font-mono text-[11px] overflow-x-auto max-h-[420px]">
              {txtPreview || 'No invoices matched the specified range.'}
            </pre>
          </ERPFormSection>
        )}
      </form>
    </VeloraShellCard>
  );
}

// ============================================================================
// 16. TAX INVOICE DELETE (200-CHAR REMARKS)
// ============================================================================
export function TaxInvoiceDeletePage() {
  const { notify } = useAuth();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [selectedId, setSelectedId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/tax-invoices');
    const list = res.rows || [];
    setRows(list);
    if (list.length > 0 && !list.some((x) => String(x.id) === selectedId)) {
      setSelectedId(String(list[0].id));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const selected = rows.find((r) => String(r.id) === selectedId);

  const handleDelete = async () => {
    if (!selected) return;
    if (!remarks.trim()) {
      notify('error', 'Mandatory delete remarks required (up to 200 characters).');
      return;
    }
    setBusy(true);
    try {
      await apiPost(`/velora/tax-invoices/${selected.id}/delete`, { remarks: remarks.trim() });
      notify('success', `Tax Invoice ${String(selected.document_number)} deleted with audit remarks.`);
      setRemarks('');
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete Tax Invoice.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <VeloraShellCard
      title="Tax Invoice Delete"
      subtitle="Select Tax Invoice from left register, review Tax Invoice Details, and enter mandatory 200-char audit remarks."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4">
          <ERPFormSection
            stepNumber={1}
            title="Tax Invoice Register"
            subtitle="Select invoice to audit-delete"
            tone="ocean"
          >
            <div className="border border-[var(--velora-border)] rounded-md overflow-hidden max-h-[420px] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)]">
                  <tr>
                    <th className="px-2.5 py-2">Tax Inv No</th>
                    <th className="px-2.5 py-2">Date</th>
                    <th className="px-2.5 py-2">Last Mod Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]">
                  {rows.map((r) => (
                    <tr
                      key={String(r.id)}
                      onClick={() => setSelectedId(String(r.id))}
                      className={`cursor-pointer ${
                        String(r.id) === selectedId
                          ? 'bg-[#167FA8] text-white'
                          : 'hover:bg-[var(--velora-rose-tint)]'
                      }`}
                    >
                      <td className="px-2.5 py-1.5 font-mono font-semibold">{String(r.document_number)}</td>
                      <td className="px-2.5 py-1.5 font-mono">{toDisplayDate(String(r.invoice_date))}</td>
                      <td className="px-2.5 py-1.5 font-mono text-[11px]">{String(r.last_mod_date || r.invoice_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ERPFormSection>
        </div>

        <div className="lg:col-span-8 space-y-3">
          <ERPFormSection
            stepNumber={2}
            title="Selected Tax Invoice Snapshot"
            tone="slate"
          >
            <div className="border border-[var(--velora-border)] rounded-md overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)]">
                  <tr>
                    <th className="px-2.5 py-2">Tax Inv No</th>
                    <th className="px-2.5 py-2">Buyer</th>
                    <th className="px-2.5 py-2 text-right">Gross Wt.</th>
                    <th className="px-2.5 py-2 text-right">Net Wt.</th>
                    <th className="px-2.5 py-2 text-right">Taxable Value</th>
                    <th className="px-2.5 py-2 text-right">Net Amt.</th>
                    <th className="px-2.5 py-2">Proforma Inv No</th>
                    <th className="px-2.5 py-2">Proforma Inv Date</th>
                  </tr>
                </thead>
                <tbody>
                  {selected ? (
                    <tr>
                      <td className="px-2.5 py-2 font-mono font-semibold text-[var(--velora-coral)]">{String(selected.document_number)}</td>
                      <td className="px-2.5 py-2">{String(selected.party_name || '')}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums">{Number(selected.gross_weight_mt || 0).toFixed(3)}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums">{Number(selected.net_weight_mt || selected.billed_qty_mt || 0).toFixed(3)}</td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums">{formatINR(Number(selected.taxable_value_inr || 0))}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold tabular-nums">{formatINR(Number(selected.total_invoice_inr || 0))}</td>
                      <td className="px-2.5 py-2 font-mono">{String(selected.proforma_inv_no || '—')}</td>
                      <td className="px-2.5 py-2 font-mono">{toDisplayDate(String(selected.proforma_inv_date || '')) || '—'}</td>
                    </tr>
                  ) : (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-[var(--velora-ink-muted)]">Select a Tax Invoice from the list.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </ERPFormSection>

          <ERPFormSection
            stepNumber={3}
            title="Mandatory Audit Deletion Reason"
            subtitle="Up to 200 characters stored permanently in deletion audit log"
            tone="coral"
            icon={<ShieldAlert className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
            rightSlot={
              <button
                type="button"
                disabled={busy || !selected}
                onClick={() => void handleDelete()}
                className="velora-btn-primary h-8 px-4 text-xs disabled:opacity-45"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Invoice
              </button>
            }
          >
            <div className="space-y-1.5">
              <FieldRow label="Remarks" required>
                <textarea
                  rows={3}
                  maxLength={200}
                  className={`${inputCls} !h-auto py-1.5`}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value.slice(0, 200))}
                  placeholder="Enter deletion reason for audit log..."
                />
              </FieldRow>
              <div className="text-[11px] font-mono font-semibold text-[var(--velora-ink-muted)]">
                Character Inserted : {remarks.length} of 200
              </div>
            </div>
          </ERPFormSection>
        </div>
      </div>
    </VeloraShellCard>
  );
}

// ============================================================================
// 17, 18, 19. PROCESS IRN / PROCESS MISC IRN / PROCESS DEBIT-CREDIT NOTE IRN
// ============================================================================
export function ProcessIrnPage({ mode }: { mode: 'invoice' | 'misc' | 'cdn' }) {
  const { notify } = useAuth();
  const [invDate, setInvDate] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [selectedId, setSelectedId] = useState('');
  const [irn, setIrn] = useState('');
  const [fileName, setFileName] = useState(
    mode === 'invoice' ? 'IRN_TAXINV' : mode === 'misc' ? 'IRN_MISC_SALES' : 'IRN_DEBIT_CREDIT'
  );
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/irn', {
      mode,
      date: mode === 'invoice' ? invDate : undefined,
      fromDate: mode !== 'invoice' ? fromDate : undefined,
      toDate: mode !== 'invoice' ? toDate : undefined,
    });
    setRows(res.rows || []);
    setSelectedId('');
    setIrn('');
  };

  useEffect(() => {
    void load();
  }, [mode]);

  const handleRecord = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId || !/^[a-f0-9]{64}$/i.test(irn.trim())) {
      notify('error', 'Select a document and enter the 64-character IRN issued by the portal.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/velora/irn/process', { mode, id: selectedId, irn_no: irn.trim() });
      notify('success', 'IRN recorded.');
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to record IRN.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    downloadExcelCsv(
      fileName || 'IRN_EXPORT',
      ['Invoice No', 'Date', 'Desc', 'Qty', 'UOM', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'TCS', 'Net Value', 'IRN Status', 'IRN'],
      rows.map((r) => [
        String(r.invoice_no || ''),
        String(r.inv_date || ''),
        String(r.description || ''),
        Number(r.qty || 0),
        String(r.uom || ''),
        Number(r.taxable_value || 0),
        Number(r.cgst || 0),
        Number(r.sgst || 0),
        Number(r.igst || 0),
        Number(r.tcs || 0),
        Number(r.net_value || 0),
        String(r.irn_status || r.status || ''),
        String(r.irn_no || ''),
      ])
    );
  };

  const titleMap = {
    invoice: 'IRN Process',
    misc: 'IRN Process - Misc. Sales',
    cdn: 'IRN Process - Debit Note / Credit Note',
  };

  return (
    <VeloraShellCard
      title={titleMap[mode]}
      subtitle="Generate the IRN on the Invoice Registration Portal, then record it against the matching document."
    >
      <div className="space-y-3">
        <ERPFormSection
          stepNumber={1}
          title="Filter Documents & Portal IRN Registration"
          subtitle="Load pending e-Invoice documents and record 64-character IRP hash"
          tone="coral"
          icon={<Search className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          rightSlot={
            <a href="https://einvoice.gst.gov.in/" target="_blank" rel="noreferrer" className="velora-btn-outline h-8 px-3 text-xs">
              Open GST e-Invoice Portal
            </a>
          }
        >
          <div className="space-y-3">
            {mode === 'invoice' ? (
              <div className="flex flex-wrap items-end gap-2.5">
                <FieldRow label="Tax Invoice Date (DD/MM/YYYY)" className="w-52">
                  <input
                    type="date"
                    className={monoInputCls}
                    value={invDate}
                    onChange={(e) => setInvDate(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void load();
                      }
                    }}
                  />
                </FieldRow>
                <button type="button" onClick={() => void load()} className="velora-btn-secondary h-8 px-4 text-xs">
                  Load Invoices
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-end gap-2.5">
                <FieldRow label="From Date (DD/MM/YYYY)" className="w-48">
                  <input type="date" className={monoInputCls} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
                </FieldRow>
                <FieldRow label="To Date (DD/MM/YYYY)" className="w-48">
                  <input type="date" className={monoInputCls} value={toDate} onChange={(e) => setToDate(e.target.value)} />
                </FieldRow>
                <button type="button" onClick={() => void load()} className="velora-btn-secondary h-8 px-4 text-xs">
                  Search
                </button>
              </div>
            )}

            <form onSubmit={handleRecord} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end pt-2 border-t border-[var(--velora-border)]">
              <FieldRow label="Document" required className="md:col-span-4">
                <select aria-label="Document" className={inputCls} value={selectedId} required onChange={(e) => {
                  const id = e.target.value;
                  setSelectedId(id);
                  setIrn(String(rows.find((row) => String(row.id) === id)?.irn_no || ''));
                }}>
                  <option value="">Select document</option>
                  {rows.map((row) => <option key={String(row.id)} value={String(row.id)}>{String(row.invoice_no)}</option>)}
                </select>
              </FieldRow>
              <FieldRow label="Portal-issued IRN (64-char hex)" required className="md:col-span-6">
                <input aria-label="Portal-issued IRN" className={monoInputCls} value={irn} required maxLength={64}
                  onChange={(e) => setIrn(e.target.value)} spellCheck={false} placeholder="Enter 64-character hex IRN from GST IRP..." />
              </FieldRow>
              <div className="md:col-span-2">
                <button type="submit" disabled={busy || !selectedId} className="velora-btn-primary w-full h-8 text-xs disabled:opacity-50">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Record IRN
                </button>
              </div>
            </form>
            {mode !== 'cdn' && selectedId && !isStaticMode() && (
              <InvoiceReview key={mode + selectedId} id={selectedId} mode={mode} />
            )}
          </div>
        </ERPFormSection>

        <ERPFormSection
          stepNumber={2}
          title="e-Invoice Register & Excel Export"
          subtitle={`${rows.length} document(s)`}
          tone="ocean"
          rightSlot={
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] px-2 py-1 rounded border border-[var(--velora-border)] bg-[var(--velora-surface)]">C:\</span>
              <input className={`${monoInputCls} w-36`} value={fileName} onChange={(e) => setFileName(e.target.value)} />
              <span className="font-mono text-[11px] text-[var(--velora-ink-muted)]">.xls</span>
              <button type="button" onClick={handleDownload} className="velora-btn-outline h-8 px-3 text-xs">
                <Download className="w-3.5 h-3.5" /> Download
              </button>
            </div>
          }
        >
          <div className="border border-[var(--velora-border)] rounded-md overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)]">
                <tr>
                  <th className="px-2.5 py-2">Invoice No</th>
                  <th className="px-2.5 py-2">Date</th>
                  <th className="px-2.5 py-2">Desc</th>
                  <th className="px-2.5 py-2 text-right">Qty</th>
                  <th className="px-2.5 py-2">UOM</th>
                  <th className="px-2.5 py-2 text-right">Taxable Value</th>
                  <th className="px-2.5 py-2 text-right">CGST</th>
                  <th className="px-2.5 py-2 text-right">SGST</th>
                  <th className="px-2.5 py-2 text-right">IGST</th>
                  <th className="px-2.5 py-2 text-right">TCS</th>
                  <th className="px-2.5 py-2 text-right">Net Value</th>
                  <th className="px-2.5 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--velora-border)]">
                {rows.map((r) => {
                  const id = String(r.id);
                  const st = String(r.irn_status || r.status || 'Pending');
                  return (
                    <tr key={id} className="hover:bg-[var(--velora-surface-tint)]">
                      <td className="px-2.5 py-1.5 font-mono font-semibold text-[var(--velora-ocean)]">{String(r.invoice_no)}</td>
                      <td className="px-2.5 py-1.5 font-mono">{toDisplayDate(String(r.inv_date))}</td>
                      <td className="px-2.5 py-1.5 truncate max-w-[200px]">{String(r.description || '')}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{Number(r.qty || 0)}</td>
                      <td className="px-2.5 py-1.5">{String(r.uom || '')}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{Number(r.taxable_value || 0).toFixed(2)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{Number(r.cgst || 0).toFixed(2)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{Number(r.sgst || 0).toFixed(2)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{Number(r.igst || 0).toFixed(2)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">{Number(r.tcs || 0).toFixed(2)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums">{Number(r.net_value || 0).toFixed(2)}</td>
                      <td className="px-2.5 py-1.5">
                        <ErpBadge tone={st.toLowerCase().includes('gen') || st.toLowerCase().includes('rec') ? 'success' : 'warning'}>
                          {st}
                        </ErpBadge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </ERPFormSection>
      </div>
    </VeloraShellCard>
  );
}

// ============================================================================
// 20. APPLY TDS / TCS (BUYER LIST)
// ============================================================================
export function ApplyTdsTcsPage() {
  const { notify } = useAuth();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [searchBuyer, setSearchBuyer] = useState('');
  const [flagFilter, setFlagFilter] = useState('Select');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedBuyerName, setSelectedBuyerName] = useState('');
  const [flagValue, setFlagValue] = useState<'TCS' | 'TDS' | 'None'>('None');
  const [fileName, setFileName] = useState('BUYER_TDS_TCS');
  const [busy, setBusy] = useState(false);

  const load = async (q = searchBuyer, flag = flagFilter) => {
    const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/velora/tds-tcs-buyers', {
      q,
      flag: flag === 'Select' ? undefined : flag,
    });
    setRows(res.rows || []);
  };

  useEffect(() => {
    void load('', 'Select');
  }, []);

  const handleSave = async () => {
    if (!selectedCustomerId) {
      notify('error', 'Click "Select" on a Buyer row first.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/velora/tds-tcs-buyers', { customer_id: selectedCustomerId, tds_tcs_flag: flagValue });
      notify('success', `Updated ${selectedBuyerName} to ${flagValue}.`);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save Buyer TDS/TCS.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <VeloraShellCard
      title="Buyer List — Apply TDS / TCS"
      subtitle="Company: Bally · Assign 206C(1H) TCS / 194Q TDS / None flags across Bally Jute buyers."
    >
      <div className="space-y-3">
        <ERPFormSection
          stepNumber={1}
          title="Buyer Tax Applicability Filter"
          subtitle="Company: Bally — Search and select buyers for 206C(1H) TCS / 194Q TDS"
          tone="ocean"
          rightSlot={<ErpBadge tone="ocean">Bally</ErpBadge>}
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <FieldRow label="Search Buyer" className="md:col-span-6">
              <input
                className={inputCls}
                value={searchBuyer}
                onChange={(e) => {
                  setSearchBuyer(e.target.value);
                  void load(e.target.value, flagFilter);
                }}
                placeholder="Buyer name or code..."
              />
            </FieldRow>
            <FieldRow label="Flag Filter" className="md:col-span-3">
              <select
                className={inputCls}
                value={flagFilter}
                onChange={(e) => {
                  setFlagFilter(e.target.value);
                  void load(searchBuyer, e.target.value);
                }}
              >
                <option value="Select">All Flags</option>
                <option value="TCS">TCS</option>
                <option value="TDS">TDS</option>
                <option value="None">None</option>
              </select>
            </FieldRow>
            <div className="md:col-span-3 flex items-center gap-1.5 justify-end">
              <input className={`${monoInputCls} w-32`} value={fileName} onChange={(e) => setFileName(e.target.value)} />
              <button
                type="button"
                onClick={() =>
                  downloadExcelCsv(
                    fileName || 'BUYER_TDS_TCS',
                    ['Buyer Code', 'Buyer Name', 'Cumulative Sale (INR)', 'TCS / TDS'],
                    rows.map((r) => [String(r.buyer_code), String(r.buyer_name), Number(r.sale || 0), String(r.tds_tcs_flag || 'None')])
                  )
                }
                className="velora-btn-outline h-8 px-3 text-xs shrink-0"
              >
                <Download className="w-3.5 h-3.5" /> Export
              </button>
            </div>
          </div>
        </ERPFormSection>

        <ERPFormSection
          stepNumber={2}
          title="Buyer Ledger & Assignment"
          subtitle={`${rows.length} buyer account(s) — select a row below to assign flag`}
          tone="coral"
        >
          <div className="space-y-3">
            <div className="border border-[var(--velora-border)] rounded-md overflow-hidden max-h-[340px] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)]">
                  <tr>
                    <th className="px-3 py-2">Buyer Code</th>
                    <th className="px-3 py-2">Buyer Name</th>
                    <th className="px-3 py-2 text-right">Sale</th>
                    <th className="px-3 py-2">TCS / TDS</th>
                    <th className="px-3 py-2">Select</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]">
                  {rows.map((r) => {
                    const flag = String(r.tds_tcs_flag || 'None');
                    return (
                      <tr key={String(r.id)} className={selectedCustomerId === String(r.id) ? 'bg-[var(--velora-rose-tint)]' : 'hover:bg-[var(--velora-surface-tint)]'}>
                        <td className="px-3 py-1.5 font-mono font-semibold">{String(r.buyer_code)}</td>
                        <td className="px-3 py-1.5 font-medium">{String(r.buyer_name)}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">{Number(r.sale || 0).toFixed(2)}</td>
                        <td className="px-3 py-1.5">
                          <ErpBadge tone={flag === 'TCS' ? 'coral' : flag === 'TDS' ? 'ocean' : 'neutral'}>{flag}</ErpBadge>
                        </td>
                        <td className="px-3 py-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCustomerId(String(r.id));
                              setSelectedBuyerName(String(r.buyer_name));
                              setFlagValue((flag as 'TCS' | 'TDS' | 'None'));
                            }}
                            className="text-[var(--velora-ocean)] hover:underline font-semibold"
                          >
                            Select
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-3 rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-tint)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="font-semibold">Selected Buyer: <span className="text-[var(--velora-coral)] font-bold">{selectedBuyerName || '—'}</span></span>
                {(['TCS', 'TDS', 'None'] as const).map((opt) => (
                  <label key={opt} className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input type="radio" name="tdsTcsFlag" checked={flagValue === opt} onChange={() => setFlagValue(opt)} className="accent-[#E6324B]" />
                    {opt}
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomerId('');
                    setSelectedBuyerName('');
                    setFlagValue('None');
                  }}
                  className="velora-btn-outline h-8 px-3 text-xs"
                >
                  Clear
                </button>
                <button type="button" disabled={busy} onClick={() => void handleSave()} className="velora-btn-primary h-8 px-4 text-xs">
                  Save Assignment
                </button>
              </div>
            </div>
          </div>
        </ERPFormSection>
      </div>
    </VeloraShellCard>
  );
}

// ============================================================================
// 21. TAX INVOICE PRINT WIN (MULTI-COPY PRINT PREVIEW)
// ============================================================================
const WIN_COPIES = [
  "ACCOUNT'S COPY",
  "ORIGINAL BUYER'S COPY",
  "TRANSPORTER'S COPY",
  'HEAD OFFICE COPY',
  'TRIPLICATE FOR ASSESSEE COPY',
  'QUADRUPLICATE FOR ASSESSEE COPY',
];

export function TaxInvoicePrintWinPage() {
  const { notify } = useAuth();
  const [saleType, setSaleType] = useState<'Local' | 'Government' | 'Export'>('Local');
  const [selectedCopies, setSelectedCopies] = useState<string[]>([
    "ACCOUNT'S COPY",
    "ORIGINAL BUYER'S COPY",
    "TRANSPORTER'S COPY",
    'HEAD OFFICE COPY',
  ]);
  const [invoiceRange, setInvoiceRange] = useState('');
  const [invoices, setInvoices] = useState<Array<Record<string, unknown>>>([]);

  const toggleCopy = (copy: string) => {
    setSelectedCopies((prev) => (prev.includes(copy) ? prev.filter((c) => c !== copy) : [...prev, copy]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCopies.length === 0) {
      notify('error', 'Select at least one Tax Invoice copy type.');
      return;
    }
    try {
      const res = await apiGet<{ invoices: Array<Record<string, unknown>> }>('/velora/print/tax-invoices', {
        saleType,
        range: invoiceRange,
      });
      setInvoices(res.invoices || []);
      notify('success', `Prepared ${res.invoices?.length || 0} invoice(s) × ${selectedCopies.length} copy type(s).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to prepare invoices.');
    }
  };

  return (
    <VeloraShellCard
      title="Tax Invoice Print Win"
      subtitle="Multi-copy Windows Tax Invoice Print across Local, Government and Export channels."
      rightSlot={
        invoices.length > 0 && (
          <button
            type="button"
            onClick={() => window.print()}
            className="velora-btn-primary h-8 px-3.5 text-xs no-print"
          >
            <Printer className="w-3.5 h-3.5" /> Print All Copies
          </button>
        )
      }
    >
      <div className="space-y-4">
        <form onSubmit={handleSubmit} className="no-print">
          <ERPFormSection
            stepNumber={1}
            title="Multi-Copy Windows Print Criteria"
            subtitle="Choose sales channel, statutory copy types, and invoice number range"
            tone="coral"
            icon={<Printer className="w-3.5 h-3.5 text-[var(--velora-coral)]" />}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-6 text-xs font-semibold">
                <span className="velora-label !mb-0">Sale Type:</span>
                {(['Local', 'Government', 'Export'] as const).map((t) => (
                  <label key={t} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="winSaleType" checked={saleType === t} onChange={() => setSaleType(t)} className="accent-[#E6324B]" />
                    {t}
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-2.5 rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface-tint)]">
                {WIN_COPIES.map((copy) => (
                  <label key={copy} className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input type="checkbox" checked={selectedCopies.includes(copy)} onChange={() => toggleCopy(copy)} className="accent-[#167FA8]" />
                    {copy}
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <FieldRow label="Invoice No Range (Blank for all, or e.g 1,2,5 OR 1-5)" className="md:col-span-6">
                  <input
                    className={monoInputCls}
                    value={invoiceRange}
                    onChange={(e) => setInvoiceRange(e.target.value)}
                    placeholder="Blank for all, or e.g 1,2,5 OR 1-5"
                  />
                </FieldRow>
                <div className="md:col-span-3">
                  <button type="submit" className="velora-btn-primary h-8 px-5 text-xs">
                    Prepare Print Copies
                  </button>
                </div>
              </div>
            </div>
          </ERPFormSection>
        </form>

        {invoices.length > 0 && (
          <div className="space-y-6">
            {invoices.map((inv) =>
              selectedCopies.map((copyLabel) => {
                const packingQty = Number(inv.packing_qty || 0);
                const packingUnit = String(inv.packing_unit || 'Meter');
                const quantityUnit = String(inv.quantity_unit || packingUnit || 'Meter');
                const quantityVal =
                  Number(inv.quantity_myp || 0) > 0
                    ? Number(inv.quantity_myp)
                    : Math.round(packingQty * Number(inv.no_of_unit || 0) * 1000) / 1000;
                const packingDisplay =
                  packingQty > 0
                    ? `${packingQty} ${packingUnit}${inv.packing_name ? ` (${String(inv.packing_name)})` : ''}`
                    : String(inv.packing_name || '—');
                const shippingParty = String(inv.shipping_party_name || inv.party_name || '');
                const buyerStateCode = String(inv.party_state_code || '—');
                const shippingStateCode = String(inv.shipping_state_code || inv.party_state_code || '—');
                return (
                  <div
                    key={`${String(inv.id)}-${copyLabel}`}
                    className="border border-[#DFCED6] dark:border-[#352F47] rounded-xl p-5 bg-white dark:bg-[#14121C] text-xs space-y-3 break-after-page"
                  >
                    <div className="flex justify-between items-start border-b border-[var(--velora-border)] pb-2.5">
                      <div>
                        <div className="text-sm font-bold text-[var(--velora-ink-strong)]">BALLY JUTE COMPANY LIMITED</div>
                        <div className="text-[var(--velora-ink-secondary)]">5, G. T. Road (North), Bally, Howrah – 711201, West Bengal</div>
                        <div className="font-mono text-[11px] text-[var(--velora-ink-muted)]">GSTIN: 19AABCB1948E1Z6 · State Code: 19</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] font-bold uppercase text-[var(--velora-primary)]">{copyLabel}</div>
                        <div className="font-mono font-bold text-sm text-[var(--velora-ink-strong)]">TAX INVOICE: {String(inv.document_number)}</div>
                        <div className="font-mono text-[var(--velora-ink-secondary)]">Date: {toDisplayDate(String(inv.invoice_date))}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-0.5">
                        <div className="font-bold text-[var(--velora-ink-secondary)]">Buyer / Party</div>
                        <div className="font-semibold text-[var(--velora-ink-strong)]">{String(inv.party_name || '')}</div>
                        <div>{String(inv.party_address || inv.cust_address || '')}</div>
                        <div className="font-mono text-[11px]">GSTIN: {String(inv.party_gstin || inv.cust_gstin || '—')}</div>
                        <div className="font-mono text-[11px]">Buyer State Code: {buyerStateCode}</div>
                      </div>

                      <div className="space-y-0.5">
                        <div className="font-bold text-[var(--velora-ink-secondary)]">Shipping / Consignee</div>
                        <div className="font-semibold text-[var(--velora-ink-strong)]">{shippingParty}</div>
                        <div>{String(inv.shipping_address || inv.party_address || inv.cust_address || '')}</div>
                        <div className="font-mono text-[11px]">Shipping State Code: {shippingStateCode}</div>
                        <div className="font-mono text-[11px]">Colour Code / PCSO: {String(inv.colour_code || '—')}</div>
                      </div>

                      <div className="font-mono text-[11px] space-y-0.5 md:text-right">
                        <div>Channel: {saleType}</div>
                        <div>Allocation No: {String(inv.allocation_no || '—')}</div>
                        <div>Contract: {String(inv.our_contract_no || '—')}</div>
                        <div>Lorry Pass: {String(inv.lorry_pass_no || '—')}</div>
                        <div>C.N.: {String(inv.consignment_no || '—')} {inv.consignment_date ? `(${toDisplayDate(String(inv.consignment_date))})` : ''}</div>
                        <div>AR3/AR4: {String(inv.ar_no || '—')} {inv.ar_date ? `(${toDisplayDate(String(inv.ar_date))})` : ''}</div>
                        <div>WayBill: {String(inv.waybill_no || 'Pending')}</div>
                      </div>
                    </div>

                    <div className="border-t border-b border-[var(--velora-border)] py-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-[11px]">
                      <div>
                        <span className="text-[var(--velora-ink-muted)] block">Quality / HSN</span>
                        <span className="font-semibold text-[var(--velora-ink-strong)]">
                          <FileText className="w-3.5 h-3.5 inline mr-1 text-[var(--velora-ocean)]" />
                          {String(inv.quality_name || inv.prod_name || '')} ({String(inv.hsn_code || inv.prod_hsn || '63051040')})
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--velora-ink-muted)] block">Packing · No. of Unit · Quantity</span>
                        <span className="font-semibold text-[var(--velora-ink-strong)]">
                          {packingDisplay} · {Number(inv.no_of_unit || 0)} {String(inv.unit_name || 'Bales')} · Qty: {quantityVal} {quantityUnit}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--velora-ink-muted)] block">Weight (Net + P/SHT = Gross)</span>
                        <span className="font-semibold text-[var(--velora-ink-strong)]">
                          {Number(inv.net_weight_mt || inv.billed_qty_mt || 0).toFixed(3)} + {Number(inv.p_sht_mt || 0).toFixed(3)} ={' '}
                          {Number(inv.gross_weight_mt || 0).toFixed(3)} M.T.
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--velora-ink-muted)] block">Transport &amp; Branding</span>
                        <span className="font-semibold text-[var(--velora-ink-strong)]">
                          {String(inv.handling_charge_type || '—')} ({formatINR(Number(inv.handling_charge_val || 0))}) · Branding:{' '}
                          {formatINR(Number(inv.branding_charge_ps || 0))}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11px]">
                      <div className="flex flex-wrap gap-4 text-[var(--velora-ink-secondary)]">
                        <span>Taxable: {formatINR(Number(inv.taxable_value_inr || 0))}</span>
                        <span>CGST: {formatINR(Number(inv.cgst_inr || 0))}</span>
                        <span>SGST: {formatINR(Number(inv.sgst_inr || 0))}</span>
                        <span>IGST: {formatINR(Number(inv.igst_inr || 0))}</span>
                        {Number(inv.tcs_amount || 0) > 0 && <span>TCS: {formatINR(Number(inv.tcs_amount || 0))}</span>}
                      </div>
                      <div className="font-bold text-sm text-[var(--velora-coral)]">Total: {formatINR(Number(inv.total_invoice_inr || 0))}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </VeloraShellCard>
  );
}


function InvoiceReview({ id, mode }: { id: string; mode: string }) {
  const [sellerPin, setSellerPin] = useState('');
  const [buyerPin, setBuyerPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<string[]>([]);
  const [json, setJson] = useState('');
  async function check() {
    setBusy(true);
    setJson('');
    setIssues([]);
    try {
      const result = await apiPost<{ issues: string[]; invoice: object | null }>(
        '/velora/irn/review', { id, mode, sellerPin, buyerPin }
      );
      setIssues(result.issues);
      if (result.invoice) setJson(JSON.stringify(result.invoice, null, 2));
    } catch (error) {
      setIssues([error instanceof Error ? error.message : 'Invoice check failed.']);
    } finally { setBusy(false); }
  }
  return (
    <section className="rounded-xl border border-[var(--velora-border)] p-4 space-y-3">
      <h3 className="font-bold text-sm">GST e-invoice review</h3>
      <p className="text-xs">Local checks only. For a single taxable B2B goods line with the same billing, shipping and supply state. Confirm the legal names, PINs and net price per MT. No data is submitted to the IRP.</p>
      <div className="flex flex-wrap items-end gap-3">
        <FieldRow label="Seller PIN">
          <input aria-label="Seller PIN" className={inputCls} inputMode="numeric" maxLength={6} disabled={busy} value={sellerPin}
            onChange={e => { setSellerPin(e.target.value); setJson(''); setIssues([]); }} />
        </FieldRow>
        <FieldRow label="Buyer billing PIN">
          <input aria-label="Buyer billing PIN" className={inputCls} inputMode="numeric" maxLength={6} disabled={busy} value={buyerPin}
            onChange={e => { setBuyerPin(e.target.value); setJson(''); setIssues([]); }} />
        </FieldRow>
        <button type="button" className="velora-btn-outline" disabled={busy} onClick={check}>{busy ? 'Checking…' : 'Check invoice'}</button>
      </div>
      {issues.length > 0 && <ul role="alert" className="list-disc pl-5 text-xs text-[var(--velora-coral)]">
        {issues.map(issue => <li key={issue}>{issue}</li>)}
      </ul>}
      {json && <>
        <p role="status" className="text-xs">Draft only. IRP acceptance and GSTIN validity are unverified.</p>
        <pre className="text-xs max-h-64 overflow-auto">{json}</pre>
        <button type="button" className="velora-btn-outline" onClick={() => downloadTextFile('invoice-review.json', json, 'application/json')}>Download draft JSON</button>
      </>}
    </section>
  );
}
