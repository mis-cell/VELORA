import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Scale } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { formatDateIN, formatQuantity, roundDecimal, safePercentage } from '../shared/formatters';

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
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">
          Weighbridge &amp; Short-Weight Control Desk (Req #80, #58, #85)
        </h1>
        <p className="text-xs text-[#6E5F73] dark:text-[#8E7E94] mt-0.5">
          Bally Jute Company Limited · Gross − Tare = Net calculation with automated standard vs actual weight tolerance alerting
        </p>
      </div>

      {/* Honest Hardware Integration Notice */}
      <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
        <Info className="w-4 h-4 mt-0.5 shrink-0" />
        <div>
          <span className="font-semibold">Hardware Integration Status:</span> {hardwareStatus}. Configure mill serial/TCP bridge credentials before enabling automated scale polling.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {can('LOG_WEIGHBRIDGE', 'add') && (
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-4 p-5 rounded-xl bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] space-y-3.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm text-[#1F1926] dark:text-[#F6F3F8]">
                <Scale className="w-4 h-4 text-[#E6324B] dark:text-[#38BDF8]" />
                <span>Record Weighment Slip</span>
              </div>
              <span className="font-mono text-[10px] text-[#6E5F73]">Bally Mill Scale</span>
            </div>

            <div>
              <label className="block font-semibold mb-1">Linked Dispatch (Optional)</label>
              <select
                value={dispatchId}
                onChange={(e) => setDispatchId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926]"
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
              <label className="block font-semibold mb-1">Vehicle Number *</label>
              <input
                type="text"
                required
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] font-mono uppercase"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Gross Weight (KG)</label>
                <input
                  type="number"
                  required
                  value={grossKg}
                  onChange={(e) => setGrossKg(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tare Weight (KG)</label>
                <input
                  type="number"
                  required
                  value={tareKg}
                  onChange={(e) => setTareKg(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Std Bale Weight (KG)</label>
                <input
                  type="number"
                  required
                  value={standardKg}
                  onChange={(e) => setStandardKg(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tolerance (± %)</label>
                <input
                  type="number"
                  step="0.1"
                  value={tolerancePct}
                  onChange={(e) => setTolerancePct(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#2D293E] bg-white dark:bg-[#1F1926] font-mono"
                />
              </div>
            </div>

            {/* Live Calculation Preview */}
            <div className="p-3 rounded-lg bg-[#FDF6F7] dark:bg-[#1F1926] border border-[#EBDCE2] dark:border-[#2D293E] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#6E5F73]">Calculated Net Weight:</span>
                <span className="font-mono font-bold text-[#1F1926] dark:text-[#F6F3F8]">{formatQuantity(netKg, 'KG')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E5F73]">Variance vs Standard:</span>
                <span className={`font-mono font-semibold ${withinTol ? 'text-[#E6324B] dark:text-[#38BDF8]' : 'text-[#B91C1C] dark:text-red-400'}`}>
                  {varianceKg > 0 ? '+' : ''}
                  {formatQuantity(varianceKg, 'KG')} ({variancePct.toFixed(2)}%)
                </span>
              </div>
              <div className="pt-1 flex items-center gap-1.5 font-semibold">
                {withinTol ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#E6324B] dark:text-[#38BDF8]" />
                    <span className="text-[#E6324B] dark:text-[#38BDF8]">Within Tolerance (±{tolerancePct}%)</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-[#B91C1C]" />
                    <span className="text-[#B91C1C] dark:text-red-400">Tolerance Alert — Review Required</span>
                  </>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || netKg <= 0}
              className="w-full py-2.5 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white font-semibold disabled:opacity-50"
            >
              {submitting ? 'Saving Slip...' : 'Save Weighment Slip'}
            </button>
          </form>
        )}

        {/* Weighment History */}
        <div className={`${can('LOG_WEIGHBRIDGE', 'add') ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl overflow-hidden`}>
          <div className="px-5 py-3.5 border-b border-[#EBDCE2] dark:border-[#2D293E] font-bold text-sm text-[#1F1926] dark:text-[#F6F3F8]">
            Bally Jute Weighment Register ({records.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#FDF6F7] dark:bg-[#1F1926]/80 border-b border-[#EBDCE2] dark:border-[#2D293E] text-[11px] uppercase text-[#6E5F73]">
                  <th className="px-3.5 py-2.5 text-left">Slip / Vehicle</th>
                  <th className="px-3.5 py-2.5 text-left">Dispatch / Customer</th>
                  <th className="px-3.5 py-2.5 text-right">Gross (KG)</th>
                  <th className="px-3.5 py-2.5 text-right">Tare (KG)</th>
                  <th className="px-3.5 py-2.5 text-right">Net (KG)</th>
                  <th className="px-3.5 py-2.5 text-right">Var %</th>
                  <th className="px-3.5 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E7EC] dark:divide-[#2D293E]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#6E5F73]">Loading weighment slips...</td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3.5 py-2.5">
                        <div className="font-mono font-semibold text-[#1F1926] dark:text-[#F6F3F8]">{r.document_number}</div>
                        <div className="font-mono text-[11px] text-[#6E5F73]">{r.vehicle_number} · {formatDateIN(r.weighment_time)}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#1F1926] dark:text-[#F6F3F8]">{r.dispatch_no || 'Standalone'}</div>
                        <div className="text-[11px] text-[#6E5F73]">{r.customer_name || 'Bally Jute Mill Scale'}</div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono">{formatQuantity(r.gross_weight_kg)}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono">{formatQuantity(r.tare_weight_kg)}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-semibold">{formatQuantity(r.net_weight_kg)}</td>
                      <td className={`px-3.5 py-2.5 text-right font-mono font-semibold ${r.within_tolerance ? 'text-[#E6324B] dark:text-[#38BDF8]' : 'text-[#B91C1C] dark:text-red-400'}`}>
                        {r.variance_pct > 0 ? '+' : ''}
                        {Number(r.variance_pct).toFixed(2)}%
                      </td>
                      <td className={`px-3.5 py-2.5 text-right font-semibold ${r.within_tolerance ? 'text-[#E6324B] dark:text-[#38BDF8]' : 'text-[#B91C1C] dark:text-red-400'}`}>
                        {r.status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
