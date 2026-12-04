import React from 'react';
import { Calendar, Plus, RefreshCw } from 'lucide-react';

export interface DashboardHeaderProps {
  title: string;
  count?: number;
  recordCount?: number;
  subtitle?: string;
  companyName?: string;
  financialYear?: string;
  newButtonLabel?: string;
  newEntryLabel?: string;
  onNewClick?: () => void;
  onNewEntry?: () => void;
  canCreate?: boolean;
  onRefresh?: (() => void) | (() => Promise<void>);
  isRefreshing?: boolean;
  rightSlot?: React.ReactNode;
}

export function DashboardHeader({
  title,
  count,
  recordCount,
  subtitle,
  companyName = 'Bally Jute Company Limited',
  financialYear = 'FY 2026-2027',
  newButtonLabel,
  newEntryLabel,
  onNewClick,
  onNewEntry,
  canCreate = true,
  onRefresh,
  isRefreshing,
  rightSlot,
}: DashboardHeaderProps) {
  const displayCount = recordCount ?? count ?? 0;
  const handleNew = onNewEntry ?? onNewClick;
  const label = newEntryLabel ?? newButtonLabel;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-bold text-[#1F1926] dark:text-white tracking-tight">{title}</h1>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
            {displayCount} {displayCount === 1 ? 'record' : 'records'}
          </span>
        </div>
        {subtitle && (
          <p className="text-xs text-[#6E5F73] dark:text-[#A99BB0] mt-0.5">{subtitle}</p>
        )}
        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[#6E5F73] dark:text-[#A99BB0]">
          <span className="font-medium text-[#3B3042] dark:text-[#E7D7DF]">{companyName}</span>
          <span className="text-[#C5B9CE] dark:text-[#4A435C]">•</span>
          <span className="inline-flex items-center gap-1 font-mono font-medium text-[#189AB4] dark:text-[#38BDF8]">
            <Calendar className="w-3.5 h-3.5" />
            {financialYear}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onRefresh && (
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={isRefreshing}
            className="p-2 rounded-lg border border-[#DFCED6] dark:border-[#352F47] hover:bg-white dark:hover:bg-[#252134] text-[#6E5F73] dark:text-[#A99BB0] transition-colors disabled:opacity-50"
            title="Refresh records"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#E6324B]' : ''}`} />
          </button>
        )}

        {rightSlot}

        {canCreate && handleNew && label && (
          <button
            type="button"
            onClick={handleNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold whitespace-nowrap shadow-xs hover:shadow transition-all shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{label}</span>
          </button>
        )}
      </div>
    </div>
  );
}
