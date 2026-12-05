import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Scale } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { formatDateIN, formatQuantity, roundDecimal, safePercentage } from '../shared/formatters';
import { ERPFormSection, ErpBadge } from '../components/ErpFormPrimitives';

interface WeighbridgeRecord {
  id: string;
  document_number: string;
  mill_name: string;
  dispatch_no?: string | null;
  customer_name?: string | null;
  vehicle_number: string;
  weighbridge_ref: string;
  capture_mode: string;
  gross_weight_kg: number;
  tare_weight_kg: number;
  net_weight_kg: number;
  standard_weight_kg: number;
  variance_kg: number;
  variance_pct: number;
  tolerance_pct: number;
  within_tolerance: number;
  operator_name: string;
  weighment_time: string;
  status: string;
}

export function WeighbridgeDesk() {
  const { lookups, selectedCompanyId, selectedMillId, can, notify } = useAuth();
  const [hardwareStatus, setHardwareStatus] = useState('Manual Entry Mode — Hardware Serial/TCP Weighbridge Adapter Not Configured');
  const [records, setRecords] = useState<WeighbridgeRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [dispatchId, setDispatchId] = useState('');
  const [vehicleNo, setVehicleNo] = useState('WB-11-D-8842');
  const [grossKg, setGrossKg] = useState(32450);
  const [tareKg, setTareKg] = useState(12480);
  const [standardKg, setStandardKg] = useState(20000);
  const [tolerancePct, setTolerancePct] = useState(1.5);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ hardwareStatus: string; records: WeighbridgeRecord[] }>('/weighbridge', {
        companyId: selectedCompanyId !== 'ALL' ? selectedCompanyId : undefined,
        millId: selectedMillId !== 'ALL' ? selectedMillId : undefined,
      });
      setHardwareStatus(res.hardwareStatus);
      setRecords(res.records || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanyId, selectedMillId]);

  const netKg = roundDecimal(Math.max(0, grossKg - tareKg), 2);
  const varianceKg = roundDecimal(netKg - standardKg, 2);
  const variancePct = safePercentage(varianceKg, standardKg, 3) ?? 0;
  const withinTol = Math.abs(variancePct) <= tolerancePct;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiPost('/weighbridge', {
        mill_id: 'mill-bally',
        dispatch_id: dispatchId || null,
        vehicle_number: vehicleNo,
        gross_weight_kg: grossKg,
        tare_weight_kg: tareKg,
        standard_weight_kg: standardKg,
        tolerance_pct: tolerancePct,
      });
      notify('success', 'Weighment slip recorded and variance verified.');
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to record weighment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--velora-ink-strong)] tracking-tight">
          Weighbridge &amp; Short-Weight Control Desk (Req #80, #58, #85)
        </h1>
        <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">
          Bally Jute Company Limited · Gross − Tare = Net calculation with automated standard vs actual weight tolerance alerting
        </p>
      </div>

      {/* Honest Hardware Integration Notice */}
      <div className="p-3 rounded-lg bg-[var(--velora-cyan-tint)] border border-[#167FA8]/30 flex items-start gap-2.5 text-xs text-[var(--velora-ink)]">
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-[var(--velora-ocean)]" />
        <div>
          <span className="font-semibold">Hardware Integration Status:</span> {hardwareStatus}. Configure mill serial/TCP bridge credentials before enabling automated scale polling.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {can('LOG_WEIGHBRIDGE', 'add') && (
          <form onSubmit={handleSubmit} className="lg:col-span-4">
            <ERPFormSection
              stepNumber="01"
              tone="coral"
              icon={<Scale className="w-4 h-4" />}
              title="Record Weighment Slip"
              badge={<ErpBadge tone="ocean">Bally Scale</ErpBadge>}
            >
              <div className="space-y-2.5 text-xs">
                <div>
                  <label className="velora-label">Linked Dispatch (Optional)</label>
                  <select
                    value={dispatchId}
                    onChange={(e) => setDispatchId(e.target.value)}
                    className="velora-input"
                  >
                    <option value="">Standalone Weighment</option>
                    {(lookups.dispatches || []).map((d) => (
                      <option key={String(d.id)} value={String(d.id)}>
                        {String(d.name)} ({String(d.dispatched_qty_mt)} MT)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="velora-label">Vehicle Number *</label>
                  <input
                    type="text"
                    required
                    value={vehicleNo}
                    onChange={(e) => setVehicleNo(e.target.value)}
                    className="velora-mono-input uppercase"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="velora-label">Gross Weight (KG)</label>
                    <input
                      type="number"
                      required
                      value={grossKg}
                      onChange={(e) => setGrossKg(Number(e.target.value))}
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Tare Weight (KG)</label>
                    <input
                      type="number"
                      required
                      value={tareKg}
                      onChange={(e) => setTareKg(Number(e.target.value))}
                      className="velora-mono-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="velora-label">Std Bale Weight (KG)</label>
                    <input
                      type="number"
                      required
                      value={standardKg}
                      onChange={(e) => setStandardKg(Number(e.target.value))}
                      className="velora-mono-input"
                    />
                  </div>
                  <div>
                    <label className="velora-label">Tolerance (± %)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={tolerancePct}
                      onChange={(e) => setTolerancePct(Number(e.target.value))}
                      className="velora-mono-input"
                    />
                  </div>
                </div>

                {/* Live Calculation Preview */}
                <div className="p-2.5 rounded-md bg-[var(--velora-calc-bg)] border border-[#167FA8]/30 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--velora-ink-secondary)]">Calculated Net Weight:</span>
                    <span className="font-mono font-bold text-[var(--velora-ink-strong)]">{formatQuantity(netKg, 'KG')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--velora-ink-secondary)]">Variance vs Standard:</span>
                    <span className={`font-mono font-semibold ${withinTol ? 'text-[var(--velora-ocean)]' : 'text-[var(--velora-coral)]'}`}>
                      {varianceKg > 0 ? '+' : ''}
                      {formatQuantity(varianceKg, 'KG')} ({variancePct.toFixed(2)}%)
                    </span>
                  </div>
                  <div className="pt-1 flex items-center gap-1.5 font-semibold">
                    {withinTol ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--velora-ocean)]" />
                        <span className="text-[var(--velora-ocean)]">Within Tolerance (±{tolerancePct}%)</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5 text-[var(--velora-coral)]" />
                        <span className="text-[var(--velora-coral)]">Tolerance Alert — Review Required</span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || netKg <= 0}
                  className="velora-btn-primary w-full"
                >
                  {submitting ? 'Saving Slip...' : 'Save Weighment Slip'}
                </button>
              </div>
            </ERPFormSection>
          </form>
        )}

        {/* Weighment History */}
        <div className={`${can('LOG_WEIGHBRIDGE', 'add') ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
          <ERPFormSection
            stepNumber="02"
            tone="ocean"
            title={`Bally Jute Weighment Register (${records.length})`}
            bodyClassName="p-0"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-muted)]">
                    <th className="px-3.5 py-2.5 text-left">Slip / Vehicle</th>
                    <th className="px-3.5 py-2.5 text-left">Dispatch / Customer</th>
                    <th className="px-3.5 py-2.5 text-right">Gross (KG)</th>
                    <th className="px-3.5 py-2.5 text-right">Tare (KG)</th>
                    <th className="px-3.5 py-2.5 text-right">Net (KG)</th>
                    <th className="px-3.5 py-2.5 text-right">Var %</th>
                    <th className="px-3.5 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[var(--velora-ink-muted)]">Loading weighment slips...</td>
                    </tr>
                  ) : (
                    records.map((r) => (
                      <tr key={r.id} className="hover:bg-[var(--velora-surface-tint)]/50">
                        <td className="px-3.5 py-2.5">
                          <div className="font-mono font-semibold text-[var(--velora-ink-strong)]">{r.document_number}</div>
                          <div className="font-mono text-[11px] text-[var(--velora-ink-muted)]">{r.vehicle_number} · {formatDateIN(r.weighment_time)}</div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-medium text-[var(--velora-ink-strong)]">{r.dispatch_no || 'Standalone'}</div>
                          <div className="text-[11px] text-[var(--velora-ink-muted)]">{r.customer_name || 'Bally Jute Mill Scale'}</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{formatQuantity(r.gross_weight_kg)}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{formatQuantity(r.tare_weight_kg)}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold">{formatQuantity(r.net_weight_kg)}</td>
                        <td className={`px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold ${r.within_tolerance ? 'text-[var(--velora-ocean)]' : 'text-[var(--velora-coral)]'}`}>
                          {r.variance_pct > 0 ? '+' : ''}
                          {Number(r.variance_pct).toFixed(2)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <ErpBadge tone={r.within_tolerance ? 'ocean' : 'danger'}>{r.status}</ErpBadge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </ERPFormSection>
        </div>
      </div>
    </div>
  );
}
