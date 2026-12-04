import React from 'react';
import { CheckCircle2, Clock, FileSpreadsheet, IndianRupee, Layers, Package } from 'lucide-react';
import { formatINR, formatQuantity } from '../shared/formatters';

export interface DashboardKpiCardItem {
  label: string;
  value: string | number;
  sublabel?: string;
  subtext?: string;
  tone?: string;
  icon?: 'records' | 'quantity' | 'value' | 'status' | 'category' | React.ReactNode;
  variant?: 'coral' | 'aqua' | 'emerald' | 'amber' | 'slate';
}

interface DashboardKpisProps {
  cards?: DashboardKpiCardItem[];
  items?: DashboardKpiCardItem[];
  totalRecords?: number;
  totalQuantityMt?: number;
  quantityLabel?: string;
  totalValueInr?: number;
  valueLabel?: string;
  activeCount?: number;
  pendingCount?: number;
}

export function DashboardKpis({
  cards,
  items,
  totalRecords,
  totalQuantityMt,
  quantityLabel = 'Total Weight',
  totalValueInr,
  valueLabel = 'Total Value',
  activeCount,
  pendingCount,
}: DashboardKpisProps) {
  const displayItems = items || cards;
  // If explicit items/cards array provided, render those
  if (displayItems && displayItems.length > 0) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {displayItems.map((c, i) => (
          <div
            key={i}
            className="p-3.5 rounded-xl bg-white/90 dark:bg-[#1A1824]/90 border border-[#EBDCE2] dark:border-[#2D293E] shadow-2xs flex items-center justify-between gap-3"
          >
            <div>
              <div className="text-[11px] font-medium text-[#6E5F73] dark:text-[#A99BB0] uppercase tracking-wider">
                {c.label}
              </div>
              <div className="mt-0.5 text-lg font-bold font-mono text-[#1F1926] dark:text-white tabular-nums">
                {c.value}
              </div>
              {(c.subtext || c.sublabel) && (
                <div className="text-[10px] text-[#8E7E94] dark:text-[#7C6E83] mt-0.5">
                  {c.subtext || c.sublabel}
                </div>
              )}
            </div>
            <div className="p-2 rounded-lg bg-[#FAF0F3] dark:bg-[#252134] text-[#E6324B] dark:text-[#38BDF8] shrink-0">
              {React.isValidElement(c.icon) ? (
                c.icon
              ) : c.icon === 'quantity' ? (
                <Package className="w-4 h-4" />
              ) : c.icon === 'value' ? (
                <IndianRupee className="w-4 h-4" />
              ) : c.icon === 'status' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Otherwise construct standard 4-card metric grid
  const standardCards: DashboardKpiCardItem[] = [];

  if (totalRecords !== undefined) {
    standardCards.push({
      label: 'Total Records',
      value: totalRecords,
      sublabel: 'Recorded in register',
      icon: 'records',
    });
  }

  if (totalQuantityMt !== undefined && totalQuantityMt > 0) {
    standardCards.push({
      label: quantityLabel,
      value: `${formatQuantity(totalQuantityMt)} MT`,
      sublabel: 'Cumulative quantity',
      icon: 'quantity',
    });
  }

  if (totalValueInr !== undefined && totalValueInr > 0) {
    standardCards.push({
      label: valueLabel,
      value: formatINR(totalValueInr),
      sublabel: 'Aggregate financial value',
      icon: 'value',
    });
  }

  if (activeCount !== undefined || pendingCount !== undefined) {
    standardCards.push({
      label: 'Record Status',
      value: `${activeCount ?? 0} Active`,
      sublabel: pendingCount !== undefined ? `${pendingCount} Pending / Draft` : 'All entries verified',
      icon: 'status',
    });
  }

  if (standardCards.length === 0) return null;

  return (
    <div className={`grid grid-cols-2 md:grid-cols-${Math.min(4, Math.max(2, standardCards.length))} gap-3`}>
      {standardCards.map((c, i) => (
        <div
          key={i}
          className="p-3.5 rounded-xl bg-white/90 dark:bg-[#1A1824]/90 border border-[#EBDCE2] dark:border-[#2D293E] shadow-2xs flex items-center justify-between gap-3"
        >
          <div>
            <div className="text-[11px] font-medium text-[#6E5F73] dark:text-[#A99BB0] uppercase tracking-wider">
              {c.label}
            </div>
            <div className="mt-0.5 text-lg font-bold font-mono text-[#1F1926] dark:text-white tabular-nums">
              {c.value}
            </div>
            {c.sublabel && (
              <div className="text-[10px] text-[#8E7E94] dark:text-[#7C6E83] mt-0.5">
                {c.sublabel}
              </div>
            )}
          </div>
          <div className="p-2 rounded-lg bg-[#FAF0F3] dark:bg-[#252134] text-[#E6324B] dark:text-[#38BDF8] shrink-0">
            {c.icon === 'quantity' ? (
              <Package className="w-4 h-4" />
            ) : c.icon === 'value' ? (
              <IndianRupee className="w-4 h-4" />
            ) : c.icon === 'status' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Layers className="w-4 h-4" />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
