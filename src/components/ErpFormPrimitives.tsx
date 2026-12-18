import React from 'react';

export type SectionTone = 'coral' | 'ocean' | 'rose' | 'lavender' | 'slate';

const TONE_CLASS: Record<SectionTone, string> = {
  coral: 'velora-section--coral',
  ocean: 'velora-section--ocean',
  rose: 'velora-section--rose',
  lavender: 'velora-section--lavender',
  slate: 'velora-section--slate',
};

const STEP_BADGE_CLASS: Record<SectionTone, string> = {
  coral: 'bg-[#B91C1C] text-white',
  ocean: 'bg-[#1D4ED8] text-white',
  rose: 'bg-[#BE185D] text-white',
  lavender: 'bg-[#5B21B6] text-white',
  slate: 'bg-[#334155] text-white dark:bg-[#475569]',
};

export interface ERPFormSectionProps {
  id?: string;
  stepNumber?: number | string;
  title: string;
  subtitle?: string;
  tone?: SectionTone;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  rightSlot?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

export function ERPFormSection({
  id,
  stepNumber,
  title,
  subtitle,
  tone = 'coral',
  icon,
  badge,
  rightSlot,
  className = '',
  bodyClassName = '',
  children,
}: ERPFormSectionProps) {
  return (
    <section
      id={id}
      className={`velora-section ${TONE_CLASS[tone]} scroll-mt-14 ${className}`}
    >
      <div className="velora-section-header">
        <div className="flex items-center gap-2 min-w-0">
          {stepNumber !== undefined && (
            <span
              className={`inline-flex items-center justify-center w-5 h-5 rounded-[4px] text-[10px] font-mono font-bold shrink-0 ${STEP_BADGE_CLASS[tone]}`}
            >
              {stepNumber}
            </span>
          )}
          {icon && <span className="shrink-0 opacity-90">{icon}</span>}
          <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-[13.5px] font-extrabold tracking-tight truncate">{title}</h3>
            {subtitle && (
              <span className="text-[11.5px] font-medium text-[var(--velora-ink-secondary)] truncate">
                {subtitle}
              </span>
            )}
          </div>
          {badge}
        </div>
        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>
      <div className={`velora-section-body ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export interface ERPSectionNavItem {
  id: string;
  label: string;
  step?: number;
}

export function ERPSectionNav({
  items,
  activeId,
}: {
  items: ERPSectionNavItem[];
  activeId?: string;
}) {
  const nav = React.useRef<HTMLElement>(null);
  const [current, setCurrent] = React.useState(items[0]?.id);
  const sectionIds = JSON.stringify(items.map(item => item.id));
  React.useEffect(() => {
    const bar = nav.current;
    const pane = bar?.closest('.entry-scroll');
    if (!bar || !pane || activeId) return;
    const sections = (JSON.parse(sectionIds) as string[])
      .map(id => pane.querySelector<HTMLElement>('#' + CSS.escape(id)))
      .filter((el): el is HTMLElement => !!el);
    if (!sections.length) return;
    const update = () => {
      const edge = bar.getBoundingClientRect().bottom + 24;
      const atEnd = pane.scrollTop > 0 && pane.scrollHeight - pane.clientHeight - pane.scrollTop < 2;
      const index = sections.findIndex(el => el.getBoundingClientRect().top > edge);
      setCurrent(sections[atEnd || index < 0 ? sections.length - 1 : Math.max(0, index - 1)].id);
    };
    update();
    pane.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(pane);
    sections.forEach(section => observer.observe(section));
    return () => {
      observer.disconnect();
      pane.removeEventListener('scroll', update);
    };
  }, [sectionIds, activeId]);

  // Reveal the current step on narrow screens without scrolling the form itself.
  React.useEffect(() => {
    const bar = nav.current;
    const step = bar?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!bar || !step || bar.scrollWidth <= bar.clientWidth) return;
    const left = step.getBoundingClientRect().left - bar.getBoundingClientRect().left;
    if (left < 0 || left + step.offsetWidth > bar.clientWidth) {
      bar.scrollLeft += left - (bar.clientWidth - step.offsetWidth) / 2;
    }
  }, [current, activeId]);

  const scrollTo = (id: string) => {
    const el = nav.current?.closest('.entry-scroll')?.querySelector('#' + CSS.escape(id)) ?? document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <nav
      ref={nav}
      aria-label="Form sections"
      className="sticky top-0 z-10 -mx-1 px-2 py-1.5 rounded-md border border-[var(--velora-border)] bg-[var(--velora-surface)]/95 backdrop-blur-sm flex items-center gap-1.5 overflow-x-auto nav-scroll-clean shadow-2xs"
    >
      <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--velora-ink-secondary)] px-1 shrink-0">
        Sections
      </span>
      {items.map((item) => {
        const isActive = (activeId ?? current) === item.id;
        return (
          <button
            key={item.id}
            aria-current={isActive ? 'step' : undefined}
            type="button"
            onClick={() => scrollTo(item.id)}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap transition-colors shrink-0 ${
              isActive
                ? 'bg-[var(--velora-primary)] text-white'
                : 'bg-[var(--velora-surface-tint)] text-[var(--velora-ink-secondary)] hover:bg-[var(--velora-cyan-tint)] hover:text-[var(--velora-ocean)] border border-[var(--velora-border)]'
            }`}
          >
            {item.step !== undefined && (
              <span className="font-mono text-[10px] opacity-80">{item.step}.</span>
            )}
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export interface FinancialSummaryRow {
  label: string;
  value: string;
  emphasis?: 'ocean' | 'coral' | 'muted';
}

export function ERPFinancialSummary({
  title = 'Financial Summary',
  rows,
  totalLabel = 'Grand Total',
  totalValue,
  footnote,
  rightActions,
}: {
  title?: string;
  rows: FinancialSummaryRow[];
  totalLabel?: string;
  totalValue: string;
  footnote?: string;
  rightActions?: React.ReactNode;
}) {
  return (
    <div className="velora-summary-card">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--velora-border)]">
        <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--velora-ink-strong)]">
          {title}
        </span>
        {rightActions}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {rows.map((r) => (
          <div
            key={r.label}
            className="px-2.5 py-1.5 rounded border border-[var(--velora-border-strong)] bg-[var(--velora-surface)]/95"
          >
            <div className="text-[10.5px] font-bold text-[var(--velora-ink-secondary)] truncate">
              {r.label}
            </div>
            <div
              className={`text-xs font-mono font-bold tabular-nums mt-0.5 truncate ${
                r.emphasis === 'coral'
                  ? 'text-[var(--velora-coral)]'
                  : r.emphasis === 'ocean'
                  ? 'text-[var(--velora-ocean)]'
                  : r.emphasis === 'muted'
                  ? 'text-[var(--velora-ink-secondary)]'
                  : 'text-[var(--velora-ink-strong)]'
              }`}
            >
              {r.value}
            </div>
          </div>
        ))}
        <div className="px-2.5 py-1.5 rounded border border-[var(--velora-primary)]/50 bg-[var(--velora-primary-tint)] col-span-2 sm:col-span-1">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--velora-primary)] dark:text-[#93C5FD]">
            {totalLabel}
          </div>
          <div className="text-sm font-mono font-extrabold tabular-nums text-[var(--velora-ink-strong)] mt-0.5">
            {totalValue}
          </div>
        </div>
      </div>
      {footnote && (
        <div className="mt-2 text-[11px] font-medium text-[var(--velora-ink-secondary)]">{footnote}</div>
      )}
    </div>
  );
}

export type ErpBadgeTone =
  | 'coral'
  | 'ocean'
  | 'rose'
  | 'lavender'
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral';

const BADGE_CLASSES: Record<ErpBadgeTone, string> = {
  coral: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA] dark:bg-[#2A1219] dark:text-[#FDA4AF] dark:border-[#881337]',
  ocean: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[#172554] dark:text-[#93C5FD] dark:border-[#1E3A8A]',
  rose: 'bg-[#FDF2F8] text-[#9D174D] border-[#FBCFE8] dark:bg-[#2A1526] dark:text-[#F9A8D4] dark:border-[#831843]',
  lavender: 'bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE] dark:bg-[#231C3A] dark:text-[#C4B5FD] dark:border-[#4C1D95]',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
  warning: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
  danger: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800',
  neutral: 'bg-[var(--velora-surface-tint)] text-[var(--velora-ink-strong)] border-[var(--velora-border)]',
};

export function ErpBadge({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: ErpBadgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${BADGE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
