import React from 'react';
import { BookOpen, X } from 'lucide-react';

export interface ManualFolderRow {
  category: string;
  title: string;
  count: number;
  hint: string;
}

interface ReportManualModalProps {
  open: boolean;
  onClose: () => void;
  totalReports: number;
  folders: ManualFolderRow[];
  onOpenFolder?: (category: string) => void;
}

export function ReportManualModal({
  open,
  onClose,
  totalReports,
  folders,
  onOpenFolder,
}: ReportManualModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simple Report User Manual"
      className="fixed inset-0 z-50 velora-modal-backdrop flex items-center justify-center p-4 no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[var(--velora-surface)] border border-[var(--velora-border)] rounded-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 feather-accent-bar shrink-0" />

        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--velora-border)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-[var(--velora-ocean)] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--velora-ink)] truncate">
                Simple User Manual — Report Section
              </h2>
              <p className="text-xs text-[var(--velora-ink-muted)] truncate">
                Bally Jute Company Limited · Easy guide to all {totalReports} live reports
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="p-1.5 rounded-lg text-[var(--velora-ink-muted)] hover:bg-[var(--velora-surface-tint)] hover:text-[var(--velora-ink)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Manual Content */}
        <div className="overflow-y-auto px-5 py-4 space-y-5 text-xs text-[var(--velora-ink)]">
          {/* Section 1 */}
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-[var(--velora-coral)]">
              1. 3 Easy Ways to Find Any Report
            </h3>
            <ul className="space-y-1 pl-4 list-disc text-[var(--velora-ink-secondary)] leading-relaxed">
              <li>
                <b className="text-[var(--velora-ink)]">Most Used Reports (Fastest):</b> Click any of the 6 quick cards at the top (<i>Daily Sales</i>, <i>Pending Bills</i>, <i>Pending Contracts</i>, <i>Govt PCSO Orders</i>, <i>GST Sales Register</i>, <i>Daily Dispatch</i>).
              </li>
              <li>
                <b className="text-[var(--velora-ink)]">Search Box:</b> Type simple words like <code>sales</code>, <code>bills</code>, <code>gst</code>, <code>pcso</code>, <code>stock</code>, or <code>broker</code> — or click the quick word buttons right below the search bar.
              </li>
              <li>
                <b className="text-[var(--velora-ink)]">Topic Folders:</b> Open any of the {folders.length} topic folders below and click the report you want.
              </li>
            </ul>
          </section>

          {/* Section 2: Folder Table */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-[var(--velora-coral)]">
              2. What Is Inside Each Folder ({totalReports} Reports)
            </h3>
            <div className="overflow-x-auto border border-[var(--velora-border)] rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[var(--velora-surface-tint)] border-b border-[var(--velora-border)] text-[11px] uppercase text-[var(--velora-ink-secondary)]">
                    <th className="px-3 py-2 text-left font-bold">Folder Name</th>
                    <th className="px-2 py-2 text-center font-bold">Reports</th>
                    <th className="px-3 py-2 text-left font-bold">What Is Inside</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--velora-border)]/70">
                  {folders.map((f) => (
                    <tr
                      key={f.category}
                      onClick={() => {
                        if (onOpenFolder) {
                          onOpenFolder(f.category);
                          onClose();
                        }
                      }}
                      className={onOpenFolder ? 'cursor-pointer hover:bg-[var(--velora-rose-tint)]/60 transition-colors' : ''}
                    >
                      <td className="px-3 py-1.5 font-bold text-[var(--velora-ink)] whitespace-nowrap">{f.title}</td>
                      <td className="px-2 py-1.5 text-center font-mono font-semibold text-[var(--velora-ocean)]">{f.count}</td>
                      <td className="px-3 py-1.5 text-[var(--velora-ink-secondary)]">{f.hint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {onOpenFolder && (
              <p className="text-[11px] text-[var(--velora-ink-muted)]">
                Tip: Click any folder row above to open it directly.
              </p>
            )}
          </section>

          {/* Section 3 */}
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-[var(--velora-coral)]">
              3. How to Read &amp; Download an Open Report
            </h3>
            <ul className="space-y-1 pl-4 list-disc text-[var(--velora-ink-secondary)] leading-relaxed">
              <li>
                <b className="text-[var(--velora-ink)]">← Back to All Reports:</b> Takes you back to the Reports Home screen anytime.
              </li>
              <li>
                <b className="text-[var(--velora-ink)]">Quick Totals:</b> Shows key totals (Amount, MT, GST, Pending) automatically at the top.
              </li>
              <li>
                <b className="text-[var(--velora-ink)]">Show dates:</b> Pick <b>All Time</b>, <b>Today</b>, <b>This Month</b>, <b>This Year (FY)</b>, or choose custom dates and press <b>Apply</b>.
              </li>
              <li>
                <b className="text-[var(--velora-ink)]">3 Views:</b> Switch between <b>List</b> (full rows), <b>Summary</b> (group &amp; add up totals), and <b>Chart</b> (visual bar chart).
              </li>
              <li>
                <b className="text-[var(--velora-ink)]">Download / Print:</b> Inside <b>List</b> view, use the buttons on the top-right to export <b>Excel</b>, <b>PDF</b>, <b>CSV</b>, or <b>Print</b>.
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-[var(--velora-coral)]">
              4. Saving Reports &amp; Quick Help
            </h3>
            <ul className="space-y-1 pl-4 list-disc text-[var(--velora-ink-secondary)] leading-relaxed">
              <li>
                Click the <b className="text-[var(--velora-ink)]">Star (Add to Favorites)</b> button on any report to pin it under <b>Your Saved Reports</b>.
              </li>
              <li>
                Click <b className="text-[var(--velora-ink)]">Save View</b> to give a report a short custom name (example: <i>Monthly Pending Bills</i>).
              </li>
              <li>
                Seeing <i>&ldquo;No records found&rdquo;</i>? Click <b>All Time</b> first. If it is still empty, no entries exist in that module yet.
              </li>
              <li>
                Just entered a new bill or contract? Click the red <b className="text-[var(--velora-ink)]">Refresh</b> button inside the report.
              </li>
            </ul>
          </section>
        </div>

        {/* Footer */}
        <div className="flex justify-end px-5 py-3 border-t border-[var(--velora-border)] bg-[var(--velora-surface-tint)] shrink-0">
          <button type="button" onClick={onClose} className="velora-btn-primary text-xs px-4">
            Got It, Close Guide
          </button>
        </div>
      </div>
    </div>
  );
}
