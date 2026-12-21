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
    <div className="register-heading flex flex-wrap items-center justify-between gap-2.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <h1 className="text-base font-bold text-[var(--velora-ink-strong)] tracking-tight leading-tight">{title}</h1>
          <span className="text-[11px] font-mono font-semibold text-[var(--velora-primary)] dark:text-[#93C5FD]">
            {displayCount} {displayCount === 1 ? 'record' : 'records'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[11.5px] text-[var(--velora-ink-muted)] leading-snug">
          {subtitle && (
            <>
              <span className="truncate max-w-[460px]">{subtitle}</span>
              <span className="text-[var(--velora-border-strong)]">·</span>
            </>
          )}
          <span className="font-semibold text-[var(--velora-ink-secondary)]">{companyName}</span>
          <span className="text-[var(--velora-border-strong)]">·</span>
          <span className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--velora-ocean)]">
            <Calendar className="w-3 h-3" />
            {financialYear}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {onRefresh && (
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={isRefreshing}
            className="velora-btn-outline p-1.5"
            title="Refresh records"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[var(--velora-coral)]' : ''}`} />
          </button>
        )}

        {rightSlot}

        {canCreate && handleNew && label && (
          <button
            type="button"
            onClick={handleNew}
            className="velora-btn-primary cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        )}
      </div>
    </div>
  );
}
