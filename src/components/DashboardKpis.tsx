import React from 'react';
import { CheckCircle2, FileSpreadsheet, IndianRupee, Layers, Package } from 'lucide-react';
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

  const supplied = items || cards;
  const metrics = supplied?.length ? supplied : standardCards;
  if (!metrics.length) return null;

  return (
    <div className="metric-grid">
      {metrics.map((card, index) => {
        const Icon = card.icon === 'quantity' ? Package
          : card.icon === 'value' ? IndianRupee
          : card.icon === 'status' ? CheckCircle2
          : card.icon === 'category' ? Layers : FileSpreadsheet;
        return (
          <div key={index} className="metric-card" data-tone={card.variant}>
            <div className="metric-title">
              <span className="metric-symbol" aria-hidden="true">
                {React.isValidElement(card.icon) ? card.icon : <Icon size={18} />}
              </span>
              {card.label}
            </div>
            <div className="metric-number">{card.value}</div>
            {(card.subtext || card.sublabel) && (
              <div className="metric-caption">{card.subtext || card.sublabel}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
