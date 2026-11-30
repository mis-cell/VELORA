/**
 * Velora Enterprise Export Utilities — Bally Jute Company Limited
 * Real Excel (.xlsx), branded PDF (jsPDF + AutoTable), formula-safe CSV, and Print.
 */

import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateIN, sanitizeCsvCell } from '../shared/formatters';

export interface ExportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

export interface ExportOptions {
  title: string;
  companyName?: string;
  subtitle?: string;
  generatedBy?: string;
  fileName: string;
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
  totals?: Record<string, unknown>;
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '';
  return String(val);
}

export function exportToExcel(opts: ExportOptions): void {
  const company = opts.companyName || 'Velora · Bally Jute Company Limited — Enterprise Sales ERP';
  const generatedOn = formatDateIN(new Date().toISOString(), true);

  const headerRows: Array<Array<string | number>> = [
    [company],
    [opts.title],
    [opts.subtitle ? `${opts.subtitle}  |  Generated: ${generatedOn}` : `Generated: ${generatedOn}${opts.generatedBy ? `  |  By: ${opts.generatedBy}` : ''}`],
    [],
    opts.columns.map((c) => c.label),
  ];

  const dataRows = opts.rows.map((r) =>
    opts.columns.map((c) => {
      const val = r[c.key];
      if (typeof val === 'number') return val;
      const str = formatCellValue(val);
      return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    })
  );

  if (opts.totals && Object.keys(opts.totals).length > 0) {
    const totalRow = opts.columns.map((c, idx) => {
      if (idx === 0) return 'GRAND TOTAL';
      const tv = opts.totals?.[c.key];
      return tv !== undefined && tv !== null ? (typeof tv === 'number' ? tv : String(tv)) : '';
    });
    dataRows.push(totalRow);
  }

  const aoa = [...headerRows, ...dataRows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  ws['!cols'] = opts.columns.map((c, colIdx) => {
    let maxLen = c.label.length + 4;
    for (const r of dataRows) {
      const len = String(r[colIdx] ?? '').length + 2;
      if (len > maxLen) maxLen = Math.min(48, len);
    }
    return { wch: maxLen };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Velora Report');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  triggerBlobDownload(blob, opts.fileName.endsWith('.xlsx') ? opts.fileName : `${opts.fileName}.xlsx`);
}

export function exportToCsv(opts: ExportOptions): void {
  const lines: string[] = [];
  lines.push(opts.columns.map((c) => sanitizeCsvCell(c.label)).join(','));
  for (const r of opts.rows) {
    lines.push(opts.columns.map((c) => sanitizeCsvCell(r[c.key])).join(','));
  }
  if (opts.totals && Object.keys(opts.totals).length > 0) {
    lines.push(
      opts.columns
        .map((c, idx) => (idx === 0 ? 'GRAND TOTAL' : sanitizeCsvCell(opts.totals?.[c.key] ?? '')))
        .join(',')
    );
  }
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, opts.fileName.endsWith('.csv') ? opts.fileName : `${opts.fileName}.csv`);
}

export function exportToPdf(opts: ExportOptions): void {
  const orientation = opts.columns.length > 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedOn = formatDateIN(new Date().toISOString(), true);

  // Header band — Deep Plum Charcoal with Coral-Crimson accent rule
  doc.setFillColor(31, 25, 38);
  doc.rect(0, 0, pageWidth, 58, 'F');
  doc.setFillColor(230, 50, 75);
  doc.rect(0, 58, pageWidth, 2.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Velora', 36, 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(opts.companyName || 'Bally Jute Company Limited · Enterprise Sales ERP', 36, 42);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(opts.title, pageWidth - 36, 26, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Generated: ${generatedOn}${opts.generatedBy ? `  |  ${opts.generatedBy}` : ''}`, pageWidth - 36, 42, { align: 'right' });

  if (opts.subtitle) {
    doc.setTextColor(110, 95, 115);
    doc.setFontSize(9);
    doc.text(opts.subtitle, 36, 78);
  }

  const body = opts.rows.map((r) => opts.columns.map((c) => formatCellValue(r[c.key])));
  if (opts.totals && Object.keys(opts.totals).length > 0) {
    body.push(
      opts.columns.map((c, idx) => (idx === 0 ? 'GRAND TOTAL' : formatCellValue(opts.totals?.[c.key] ?? '')))
    );
  }

  autoTable(doc, {
    startY: opts.subtitle ? 88 : 76,
    head: [opts.columns.map((c) => c.label)],
    body,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 4, textColor: [31, 25, 38] },
    headStyles: { fillColor: [214, 40, 72], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [253, 246, 248] },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(87, 83, 78);
      doc.text('Velora · Bally Jute Company Limited · Confidential Commercial Document', 36, pageHeight - 20);
      doc.text(`Page ${data.pageNumber} of ${pageCount}`, pageWidth - 36, pageHeight - 20, { align: 'right' });
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;
  const pageHeight = doc.internal.pageSize.getHeight();
  if (finalY + 60 < pageHeight - 30) {
    doc.setDrawColor(214, 211, 204);
    doc.line(36, finalY + 42, 180, finalY + 42);
    doc.line(pageWidth - 180, finalY + 42, pageWidth - 36, finalY + 42);
    doc.setFontSize(8);
    doc.setTextColor(87, 83, 78);
    doc.text('Prepared By / Commercial Desk', 36, finalY + 54);
    doc.text('Authorised Signatory — Bally Jute Co. Ltd.', pageWidth - 180, finalY + 54);
  }

  doc.save(opts.fileName.endsWith('.pdf') ? opts.fileName : `${opts.fileName}.pdf`);
}

export function triggerPrint(): void {
  window.print();
}
