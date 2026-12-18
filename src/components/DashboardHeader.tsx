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
    <div className="register-heading flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg font-bold text-[var(--velora-ink-strong)] tracking-tight">{title}</h1>
          <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-mono font-bold bg-[var(--velora-primary-tint)] text-[var(--velora-primary)] dark:text-[#93C5FD] border border-[var(--velora-primary)]/30">
            {displayCount} {displayCount === 1 ? 'record' : 'records'}
          </span>
        </div>
        {subtitle && (
          <p className="text-xs text-[var(--velora-ink-muted)] mt-0.5">{subtitle}</p>
        )}
        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[var(--velora-ink-muted)]">
          <span className="font-semibold text-[var(--velora-ink-secondary)]">{companyName}</span>
          <span className="text-[var(--velora-border-strong)]">•</span>
          <span className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--velora-ocean)]">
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
            className="velora-btn-outline p-2"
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
            <Plus className="w-4 h-4" />
            <span>{label}</span>
          </button>
        )}
      </div>
    </div>
  );
}
