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

const KPI_CARD_THEMES = [
  {
    card: 'border-[var(--velora-border)] border-l-4 border-l-[#1D4ED8] bg-[var(--velora-surface)]',
    iconBox: 'bg-[#EFF6FF] dark:bg-[#172554] text-[#1D4ED8] dark:text-[#60A5FA] border border-[#BFDBFE] dark:border-[#1E3A8A]',
  },
  {
    card: 'border-[var(--velora-border)] border-l-4 border-l-[#0E7490] bg-[var(--velora-surface)]',
    iconBox: 'bg-[#F0F9FF] dark:bg-[#0F293A] text-[#0E7490] dark:text-[#38BDF8] border border-[#BAE6FD] dark:border-[#164E63]',
  },
  {
    card: 'border-[var(--velora-border)] border-l-4 border-l-[#047857] bg-[var(--velora-surface)]',
    iconBox: 'bg-[#ECFDF5] dark:bg-[#0D2B22] text-[#047857] dark:text-[#34D399] border border-[#A7F3D0] dark:border-[#065F46]',
  },
  {
    card: 'border-[var(--velora-border)] border-l-4 border-l-[#5B21B6] bg-[var(--velora-surface)]',
    iconBox: 'bg-[#F5F3FF] dark:bg-[#231C3A] text-[#5B21B6] dark:text-[#C4B5FD] border border-[#DDD6FE] dark:border-[#4C1D95]',
  },
];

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
  if (displayItems && displayItems.length > 0) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {displayItems.map((c, i) => {
          const t = KPI_CARD_THEMES[i % KPI_CARD_THEMES.length];
          return (
            <div
              key={i}
              className={`p-3 rounded-lg border shadow-2xs flex items-center justify-between gap-2.5 ${t.card}`}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[var(--velora-ink-secondary)] uppercase tracking-wider truncate">
                  {c.label}
                </div>
                <div className="mt-0.5 text-lg font-extrabold font-mono text-[var(--velora-ink-strong)] tabular-nums truncate">
                  {c.value}
                </div>
                {(c.subtext || c.sublabel) && (
                  <div className="text-[10.5px] font-medium text-[var(--velora-ink-secondary)] mt-0.5 truncate">
                    {c.subtext || c.sublabel}
                  </div>
                )}
              </div>
              <div className={`p-2 rounded-md shrink-0 ${t.iconBox}`}>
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
          );
        })}
      </div>
    );
  }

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
      {standardCards.map((c, i) => {
        const t = KPI_CARD_THEMES[i % KPI_CARD_THEMES.length];
        return (
          <div
            key={i}
            className={`p-3 rounded-lg border shadow-2xs flex items-center justify-between gap-2.5 ${t.card}`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[var(--velora-ink-secondary)] uppercase tracking-wider truncate">
                {c.label}
              </div>
              <div className="mt-0.5 text-lg font-extrabold font-mono text-[var(--velora-ink-strong)] tabular-nums truncate">
                {c.value}
              </div>
              {c.sublabel && (
                <div className="text-[10.5px] font-medium text-[var(--velora-ink-secondary)] mt-0.5 truncate">
                  {c.sublabel}
                </div>
              )}
            </div>
            <div className={`p-2 rounded-md shrink-0 ${t.iconBox}`}>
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
        );
      })}
    </div>
  );
}
