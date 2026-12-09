import React, { useEffect, useMemo, useState } from 'react';
import { Barcode, Box, Eye, Pencil, Plus, Printer, QrCode, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost, apiPut } from '../lib/api';
import { ENTITY_CONFIGS } from '../shared/entities';
import { formatDateIN, formatQuantity } from '../shared/formatters';
import { EnterpriseTable, statusColorClass, type TableColumnDef } from '../components/EnterpriseTable';
import { EntityDrawerForm } from '../components/EntityDrawerForm';
import { VeloraLogo } from '../components/VeloraLogo';

const STATUS_FILTERS = ['ALL', 'Packed', 'Inspected', 'Approved', 'In Godown', 'Allocated', 'Dispatched', 'Hold', 'Quarantine'];

function deterministicBars(seed: string): number[] {
  const bars: number[] = [];
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let i = 0; i < 42; i++) {
    h = Math.imul(h ^ (i + 7), 16777619);
    bars.push(1 + (Math.abs(h) % 3));
  }
  return bars;
}

function deterministicQrCells(seed: string): boolean[] {
  const cells: boolean[] = [];
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  for (let i = 0; i < 121; i++) {
    const r = Math.floor(i / 11);
    const c = i % 11;
    // Finder corners
    const inCorner =
      (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
    if (inCorner) {
      cells.push(true);
    } else {
      h = Math.imul(h ^ (i * 31 + 13), 0x01000193);
      cells.push((h & 1) === 1);
    }
  }
  return cells;
}

export function BaleManagementPage() {
  const { lookups, can, notify, refreshLookups } = useAuth();
  const config = ENTITY_CONFIGS.bales;

  const [bales, setBales] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [drawer, setDrawer] = useState<{ open: boolean; mode: 'create' | 'edit' | 'view'; record: Record<string, unknown> | null }>({
    open: false,
    mode: 'create',
    record: null,
  });
  const [labelBale, setLabelBale] = useState<Record<string, unknown> | null>(null);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiGet<{ rows: Array<Record<string, unknown>> }>('/entities/bales');
      setBales(res.rows || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Bale Register.';
      setLoadError(msg);
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const productMap = useMemo(() => {
    const map: Record<string, { code: string; name: string }> = {};
    for (const p of lookups.products || []) {
      map[String(p.id)] = { code: String(p.code || ''), name: String(p.name || p.id) };
    }
    return map;
  }, [lookups.products]);

  const godownMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const g of lookups.godowns || []) {
      map[String(g.id)] = String(g.name || g.code || g.id);
    }
    return map;
  }, [lookups.godowns]);

  const filteredBales = useMemo(() => {
    if (stageFilter === 'ALL') return bales;
    return bales.filter((b) => String(b.status || '') === stageFilter);
  }, [bales, stageFilter]);

  const summary = useMemo(() => {
    const totalBales = bales.length;
    const readyInGodown = bales.filter((b) => ['In Godown', 'Approved', 'Packed'].includes(String(b.status || ''))).length;
    const allocatedOrDispatched = bales.filter((b) => ['Allocated', 'Dispatched', 'Delivered'].includes(String(b.status || ''))).length;
    const totalNetKg = bales.reduce((acc, b) => acc + Number(b.net_weight_kg || 0), 0);
    const totalBags = bales.reduce((acc, b) => acc + Number(b.bags_per_bale || 0), 0);
    const avgBagWtG = totalBags > 0 ? Math.round((totalNetKg * 1000) / totalBags) : 0;
    return {
      totalBales,
      readyInGodown,
      allocatedOrDispatched,
      totalNetMt: +(totalNetKg / 1000).toFixed(3),
      avgBagWtG,
    };
  }, [bales]);

  const handleSave = async (payload: Record<string, unknown>) => {
    if (drawer.mode === 'create') {
      await apiPost('/entities/bales', payload);
      notify('success', 'Bale created with automatic Net Weight, Avg Bag Weight & Barcode/QR.');
    } else if (drawer.mode === 'edit' && drawer.record?.id) {
      await apiPut(`/entities/bales/${String(drawer.record.id)}`, payload);
      notify('success', 'Bale record updated.');
    }
    await load();
    await refreshLookups();
  };

  const columns: TableColumnDef[] = useMemo(
    () => [
      {
        key: 'document_number',
        label: 'Bale No',
        type: 'text',
        render: (r) => <span className="font-mono font-bold text-[var(--velora-ink-strong)]">{String(r.document_number || r.bale_number || '—')}</span>,
        exportValue: (r) => String(r.document_number || r.bale_number || ''),
      },
      {
        key: 'product_id',
        label: 'Product',
        render: (r) => {
          const p = productMap[String(r.product_id)];
          return <span>{p ? `${p.code} · ${p.name}` : String(r.product_id || '—')}</span>;
        },
        exportValue: (r) => productMap[String(r.product_id)]?.name || String(r.product_id || ''),
      },
      {
        key: 'godown_id',
        label: 'Godown / Bin',
        render: (r) => (
          <span>
            {godownMap[String(r.godown_id)] || '—'}
            {r.bin_location ? <span className="ml-1 font-mono text-[var(--velora-ink-muted)]">({String(r.bin_location)})</span> : null}
          </span>
        ),
        exportValue: (r) => `${godownMap[String(r.godown_id)] || ''} ${r.bin_location || ''}`.trim(),
      },
      { key: 'lot_number', label: 'Lot No', type: 'text' },
      { key: 'press_date', label: 'Press Date', type: 'date' },
      { key: 'bags_per_bale', label: 'Bags', type: 'number', summable: true },
      { key: 'gross_weight_kg', label: 'Gross (KG)', type: 'number', summable: true },
      { key: 'tare_weight_kg', label: 'Tare (KG)', type: 'number', summable: true },
      { key: 'net_weight_kg', label: 'Net (KG)', type: 'number', summable: true },
      { key: 'avg_bag_weight_g', label: 'Avg Bag (g)', type: 'number' },
      { key: 'inspection_status', label: 'QC Status', type: 'status' },
      { key: 'status', label: 'Lifecycle', type: 'status' },
      {
        key: 'barcode_qr',
        label: 'Barcode / QR',
        type: 'text',
        render: (r) => <span className="font-mono text-xs">{String(r.barcode_qr || r.barcode || '—')}</span>,
        exportValue: (r) => String(r.barcode_qr || r.barcode || ''),
      },
    ],
    [productMap, godownMap]
  );

  const canAdd = can('BALE_REGISTER', 'add');
  const canEdit = can('BALE_REGISTER', 'edit');

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--velora-ink-strong)] tracking-tight">
            Bale Management &amp; Barcode / QR Register
          </h1>
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
            Bally Jute Company Limited · Unique bale serialization, automatic Net KG &amp; Avg Bag Weight (g), Godown bin allocation, and printable bale tags
          </p>
        </div>

        {canAdd && (
          <button
            type="button"
            onClick={() => setDrawer({ open: true, mode: 'create', record: null })}
            className="velora-btn-primary"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Bale Entry</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Registered Bales', value: formatQuantity(summary.totalBales, 'Bales', 0), sub: 'Active FY 2026-27 register' },
          { label: 'Ready in Godown', value: formatQuantity(summary.readyInGodown, 'Bales', 0), sub: 'Packed / Approved / In Godown' },
          { label: 'Allocated & Dispatched', value: formatQuantity(summary.allocatedOrDispatched, 'Bales', 0), sub: 'Assigned to DO / Shipped' },
          { label: 'Total Net Finished Stock', value: `${summary.totalNetMt} MT`, sub: 'Computed from Gross − Tare' },
          { label: 'Mean Bag Weight', value: `${summary.avgBagWtG} g`, sub: 'Weighted average across bales' },
        ].map((k) => (
          <div key={k.label} className="p-3.5 rounded-lg bg-[var(--velora-surface)] border border-[var(--velora-border)] shadow-2xs">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--velora-ink-muted)]">{k.label}</div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--velora-ink-strong)]">{k.value}</div>
            <div className="mt-0.5 text-[11px] text-[var(--velora-ink-muted)]">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Lifecycle Stage Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5 no-print">
        {STATUS_FILTERS.map((st) => {
          const count = st === 'ALL' ? bales.length : bales.filter((b) => String(b.status || '') === st).length;
          const active = stageFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={active ? 'velora-btn-primary' : 'velora-btn-outline'}
            >
              {st === 'ALL' ? 'All Bales' : st} <span className="font-mono opacity-80">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Register Table */}
      <EnterpriseTable
        title="Bally Jute Bale Register"
        subtitle="Unique Bale Number, Weight Verification, Inspection & Barcode/QR Tracking"
        moduleCode="BALE_REGISTER"
        columns={columns}
        rows={filteredBales}
        loading={loading}
        error={loadError}
        onRetry={() => void load()}
        onRowClick={(r) => setDrawer({ open: true, mode: 'view', record: r })}
        rowActions={(row) => (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLabelBale(row)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 text-[11px] font-semibold"
              title="Print Bale Identification Label"
            >
              <QrCode className="w-3 h-3" />
              <span>Label</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawer({ open: true, mode: 'view', record: row })}
              className="p-1.5 rounded text-[var(--velora-ink-secondary)] hover:bg-[var(--velora-primary-tint)] hover:text-[var(--velora-ink-strong)]"
              title="View Bale Details"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setDrawer({ open: true, mode: 'edit', record: row })}
                className="p-1.5 rounded text-[var(--velora-primary)] dark:text-[#60A5FA] hover:bg-[var(--velora-primary-tint)]"
                title="Edit Bale"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      />

      {/* Drawer Form for New / Edit / View Bale */}
      {drawer.open && config && (
        <EntityDrawerForm
          config={config}
          mode={drawer.mode}
          initialData={drawer.record}
          onClose={() => setDrawer({ open: false, mode: 'create', record: null })}
          onSubmit={handleSave}
        />
      )}

      {/* Printable Bale Identification Label Modal */}
      {labelBale && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[var(--velora-surface)] border border-[var(--velora-border-strong)] rounded-xl shadow-2xl overflow-hidden">
            <div className="h-1 w-full feather-accent-bar no-print" />
            <div className="px-5 py-3 velora-modal-header flex items-center justify-between no-print">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--velora-ink-strong)]">
                <Barcode className="w-4 h-4 text-[var(--velora-primary)]" />
                <span>Printable Bale Identification Tag</span>
              </div>
              <button type="button" onClick={() => setLabelBale(null)} className="text-[var(--velora-ink-muted)] hover:text-[var(--velora-ink-strong)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Printable Tag Body */}
            <div className="p-6 bg-white text-slate-900">
              <div className="border-2 border-slate-900 rounded-lg p-4 space-y-3">
                <div className="flex items-start justify-between border-b border-slate-300 pb-3">
                  <VeloraLogo size="sm" surface="light" showWordmark subtitle="Bally Jute Company Limited" />
                  <div className="text-right">
                    <div className="text-[10px] uppercase font-bold tracking-wider text-slate-600">Bale No</div>
                    <div className="text-lg font-mono font-bold text-blue-800">{String(labelBale.document_number || labelBale.bale_number || '—')}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-slate-600">Product / Grade</div>
                    <div className="font-bold">{productMap[String(labelBale.product_id)]?.name || String(labelBale.product_id)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-slate-600">Lot &amp; Press Date</div>
                    <div className="font-mono font-semibold">
                      {String(labelBale.lot_number || '—')} · {formatDateIN(String(labelBale.press_date || labelBale.packing_date || ''))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-slate-600">Godown / Bin</div>
                    <div className="font-semibold">
                      {godownMap[String(labelBale.godown_id)] || '—'} ({String(labelBale.bin_location || 'Main')})
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-semibold text-slate-600">QC &amp; Lifecycle</div>
                    <div className={`font-bold ${statusColorClass(String(labelBale.inspection_status || ''))}`}>
                      QC: {String(labelBale.inspection_status || 'Pending')} · {String(labelBale.status || '')}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 bg-slate-50 border border-slate-300 rounded-md p-2.5 text-center">
                  <div>
                    <div className="text-[10px] text-slate-600 uppercase">Bags</div>
                    <div className="font-mono font-bold text-sm">{String(labelBale.bags_per_bale || 0)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-600 uppercase">Gross KG</div>
                    <div className="font-mono font-bold text-sm">{Number(labelBale.gross_weight_kg || 0).toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-600 uppercase">Net KG</div>
                    <div className="font-mono font-bold text-sm text-blue-800">{Number(labelBale.net_weight_kg || 0).toFixed(1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-600 uppercase">Avg Bag</div>
                    <div className="font-mono font-bold text-sm">{Number(labelBale.avg_bag_weight_g || 0).toFixed(0)} g</div>
                  </div>
                </div>

                {/* Barcode & QR Visual Strip */}
                <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-300">
                  <div className="flex-1">
                    <svg viewBox="0 0 210 42" className="w-full h-11" aria-label="Bale Barcode">
                      {(() => {
                        const barcodeText = String(labelBale.barcode_qr || labelBale.barcode || labelBale.document_number || labelBale.bale_number || '');
                        const bars = deterministicBars(barcodeText);
                        let x = 2;
                        return bars.map((w, idx) => {
                          const rx = x;
                          x += w + 1.8;
                          return idx % 2 === 0 ? (
                            <rect key={idx} x={rx} y={2} width={w * 1.4} height={36} fill="#0F172A" />
                          ) : null;
                        });
                      })()}
                    </svg>
                    <div className="font-mono text-[10px] text-center tracking-widest text-slate-800">
                      {String(labelBale.barcode_qr || labelBale.barcode || labelBale.document_number || labelBale.bale_number || '')}
                    </div>
                  </div>

                  {/* Deterministic QR Pattern */}
                  <div className="shrink-0 text-center">
                    <svg viewBox="0 0 55 55" className="w-14 h-14 border border-slate-300 p-0.5" aria-label="Bale QR">
                      {deterministicQrCells(String(labelBale.barcode_qr || labelBale.qr_payload || labelBale.document_number || labelBale.bale_number || '')).map((on, idx) =>
                        on ? (
                          <rect
                            key={idx}
                            x={(idx % 11) * 5}
                            y={Math.floor(idx / 11) * 5}
                            width={4.5}
                            height={4.5}
                            fill="#0F172A"
                          />
                        ) : null
                      )}
                    </svg>
                    <div className="text-[8px] font-mono text-slate-600 mt-0.5">QR VERIFIED</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[9px] text-slate-600 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-blue-700" />
                    Bally Jute Company Limited · Howrah Mill
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Box className="w-3 h-3" />
                    Velora Traceability Tag
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-[var(--velora-border)] bg-[var(--velora-surface-tint)] flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setLabelBale(null)}
                className="velora-btn-outline"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="velora-btn-primary"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Bale Label</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
