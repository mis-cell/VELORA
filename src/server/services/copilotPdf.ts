import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { query } from '../db/connection.ts';
import type { AuthenticatedUser } from '../security/auth.ts';
import { resolveTaxInvoiceRateBasis } from '../../shared/uomCalculations.ts';

export interface GeneratedFileMeta {
  fileId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  entityType: string | null;
  entityId: string | null;
  documentNumber?: string;
}

export function getPrivateCopilotUploadDir(): string {
  const baseDir = path.resolve(process.env.UPLOAD_DIRECTORY || './data/uploads');
  const copilotDir = path.join(baseDir, 'copilot-files');
  if (!fs.existsSync(copilotDir)) {
    fs.mkdirSync(copilotDir, { recursive: true });
  }
  return copilotDir;
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'document';
}

function formatDateIn(dateStr: unknown): string {
  if (!dateStr) return '—';
  const s = String(dateStr).slice(0, 10);
  const parts = s.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return s;
}

function formatMoney(amount: unknown, currency = 'INR'): string {
  const n = Number(amount) || 0;
  const formatted = n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency === 'USD' ? `USD ${formatted}` : `INR ${formatted}`;
}

function addPageFooters(doc: jsPDF, subtitle: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(230, 224, 228);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);
    doc.setFontSize(7.5);
    doc.setTextColor(115, 110, 120);
    doc.text(`Velora ERP • ${subtitle} • Generated ${new Date().toISOString().slice(0, 10)} (Asia/Kolkata)`, 14, pageHeight - 8);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }
}

async function registerGeneratedFile(params: {
  userId: string;
  companyId: string;
  millId: string;
  moduleCode: string;
  fileKind: string;
  entityType: string | null;
  entityId: string | null;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  documentNumber?: string;
}): Promise<GeneratedFileMeta> {
  const dir = getPrivateCopilotUploadDir();
  const fileId = `cf-${crypto.randomUUID()}`;
  const safeName = sanitizeFilename(params.filename);
  const diskFilename = `${fileId}_${safeName}`;
  const fullPath = path.join(dir, diskFilename);

  fs.writeFileSync(fullPath, params.buffer);

  await query(
    `INSERT INTO copilot_generated_files (
      id, user_id, company_id, mill_id, module_code, file_kind, entity_type, entity_id,
      filename, mime_type, storage_path, size_bytes, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CURRENT_TIMESTAMP)`,
    [
      fileId,
      params.userId,
      params.companyId,
      params.millId,
      params.moduleCode,
      params.fileKind,
      params.entityType,
      params.entityId,
      safeName,
      params.mimeType,
      fullPath,
      params.buffer.byteLength,
    ]
  );

  return {
    fileId,
    filename: safeName,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.byteLength,
    downloadUrl: `/api/v1/copilot/files/${fileId}/download`,
    entityType: params.entityType,
    entityId: params.entityId,
    documentNumber: params.documentNumber,
  };
}

export function buildTaxInvoicePdfBuffer(
  inv: Record<string, unknown>,
  company: Record<string, unknown> | undefined,
  customer: Record<string, unknown> | undefined,
  product: Record<string, unknown> | undefined
): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const currency = String(inv.currency || (inv.sale_channel === 'Export' ? 'USD' : 'INR'));

  // Brand header band
  doc.setFillColor(31, 25, 38);
  doc.rect(0, 0, pageWidth, 27, 'F');
  doc.setFillColor(230, 50, 75);
  doc.rect(0, 27, pageWidth, 1.5, 'F');

  const companyName = String(company?.legal_name || company?.name || 'Velora Jute Mills');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(companyName, margin, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const compMeta = [
    company?.gstin ? `GSTIN: ${company.gstin}` : null,
    company?.pan ? `PAN: ${company.pan}` : null,
    company?.cin ? `CIN: ${company.cin}` : null,
    company?.state ? `State: ${company.state}` : null,
  ]
    .filter(Boolean)
    .join('  |  ');
  if (compMeta) {
    doc.text(compMeta, margin, 16.5);
  }
  if (company?.address) {
    const addrLines = doc.splitTextToSize(String(company.address), contentWidth - 48);
    doc.text(addrLines.slice(0, 2), margin, 21.5);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('TAX INVOICE', pageWidth - margin, 11, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(String(inv.document_number || ''), pageWidth - margin, 16.5, { align: 'right' });
  doc.text(`Status: ${String(inv.status || 'Posted')}`, pageWidth - margin, 21.5, { align: 'right' });

  // Metadata + Party details
  let y = 35;
  const leftColWidth = contentWidth * 0.52;
  const rightColWidth = contentWidth * 0.45;
  const rightX = margin + contentWidth * 0.55;

  const buyerName = String(inv.party_name || customer?.name || '—');
  const buyerGstin = String(inv.party_gstin || customer?.gstin || '—');
  const buyerState = String(inv.party_state || customer?.state || '—');
  const buyerStateCode = String(inv.party_state_code || customer?.gst_state_code || '—');
  const buyerAddress = String(inv.party_address || customer?.billing_address || '—');

  const consigneeName = String(inv.shipping_party_name || buyerName);
  const consigneeAddr = String(inv.shipping_address || customer?.shipping_address || buyerAddress);

  doc.setTextColor(31, 25, 38);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('BILLED TO (BUYER)', margin, y);
  doc.text('INVOICE DETAILS', rightX, y);

  y += 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(buyerName, margin, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  const buyerAddrLines = doc.splitTextToSize(`Address: ${buyerAddress}`, leftColWidth - 2);
  let leftY = y + 4.5;
  doc.text(`GSTIN: ${buyerGstin}  |  State: ${buyerState} (${buyerStateCode})`, margin, leftY);
  leftY += 4;
  doc.text(buyerAddrLines, margin, leftY);
  leftY += buyerAddrLines.length * 3.8 + 2;

  doc.setFont('helvetica', 'bold');
  doc.text('SHIPPED TO (CONSIGNEE):', margin, leftY);
  leftY += 4;
  doc.setFont('helvetica', 'normal');
  doc.text(consigneeName, margin, leftY);
  leftY += 3.8;
  const shipAddrLines = doc.splitTextToSize(consigneeAddr, leftColWidth - 2);
  doc.text(shipAddrLines, margin, leftY);
  leftY += shipAddrLines.length * 3.8;

  // Right column: Invoice metadata
  const metaRows: Array<[string, string]> = [
    ['Invoice No', String(inv.document_number || '—')],
    ['Invoice Date', formatDateIn(inv.invoice_date)],
    ['Due Date', formatDateIn(inv.due_date)],
    ['Sale Channel', String(inv.sale_channel || 'Domestic')],
    ['Contract Ref', String(inv.our_contract_no || inv.party_contract_no || inv.contract_id || '—')],
    ['PCSO / Order', String(inv.pcso_no || inv.sales_order_id || '—')],
    ['Allocation No', String(inv.allocation_no || '—')],
    ['IRN / Ack No', String(inv.irn || inv.ack_no || 'Pending / Not Generated')],
    ['E-Way Bill No', String(inv.eway_bill_no || inv.waybill_no || '—')],
  ];
  let rightY = y;
  doc.setFontSize(8);
  for (const [k, v] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.text(`${k}:`, rightX, rightY);
    doc.setFont('helvetica', 'normal');
    const vLines = doc.splitTextToSize(v, rightColWidth - 28);
    doc.text(vLines, rightX + 28, rightY);
    rightY += Math.max(4, vLines.length * 3.8);
  }

  const startTableY = Math.max(leftY, rightY) + 5;

  const qualityLabel = String(inv.quality_name || product?.name || 'Jute Product');
  const hsn = String(inv.hsn_code || product?.hsn_code || '63051040');
  const packingQty = Number(inv.packing_qty || 0);
  const packingUnit = String(inv.packing_unit || inv.quantity_unit || 'Meter');
  const noOfUnit = Number(inv.no_of_unit || 0);
  const unitName = String(inv.unit_name || 'Bales');
  const qtyMyp = Number(inv.quantity_myp || inv.billed_qty_mt || 0);
  const qtyUnit = String(inv.quantity_unit || packingUnit);
  const netWt = Number(inv.net_weight_mt ?? inv.billed_qty_mt ?? 0);
  const pShtMt = Number(inv.p_sht_mt || 0);
  const grossWt = Number(inv.gross_weight_mt ?? netWt + pShtMt);
  const rateVal = Number(inv.rate_value ?? inv.rate_per_mt ?? 0);
  const rateBasis = resolveTaxInvoiceRateBasis(inv.rate_basis, unitName);
  const rateUom = String(inv.rate_uom || '');
  const rateDisplay =
    rateBasis === 'Bale'
      ? `${rateVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ${unitName}`
      : `${rateVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ${rateUom || 'MT'}`;
  const matVal = Number(inv.material_value ?? inv.gross_value_inr ?? 0);
  const taxableVal = Number(inv.taxable_value_inr || 0);

  const packingDisplay =
    packingQty > 0
      ? `${packingQty} ${packingUnit} x ${noOfUnit} ${unitName}`
      : `Actual (${noOfUnit || qtyMyp} ${unitName})`;

  autoTable(doc, {
    startY: startTableY,
    head: [['Description / Quality', 'HSN', 'Packing / Units', 'Qty', 'Net Wt (MT)', 'P/Sht (MT)', 'Gross Wt (MT)', 'Rate', 'Taxable Value']],
    body: [
      [
        qualityLabel,
        hsn,
        packingDisplay,
        `${qtyMyp.toLocaleString('en-IN')} ${qtyUnit}`,
        netWt.toFixed(3),
        pShtMt.toFixed(3),
        grossWt.toFixed(3),
        rateDisplay,
        formatMoney(taxableVal, currency),
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 7.8, cellPadding: 2.2, textColor: [31, 25, 38], lineColor: [220, 214, 218] },
    headStyles: { fillColor: [214, 40, 72], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
  });

  const afterItemsY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || startTableY + 25) + 6;

  // Tax & financial summary table
  const chargesRows: Array<[string, string]> = [
    ['Material Value', formatMoney(matVal, currency)],
    ['P/Sht Value', formatMoney(inv.p_sht_value || 0, currency)],
    ['Handling Charge', formatMoney(inv.handling_charge_val || 0, currency)],
    ['Branding Charge', formatMoney(inv.branding_charge_ps || 0, currency)],
    ['Discount', formatMoney(inv.discount_amount ?? inv.discount_value_inr ?? 0, currency)],
    ['Taxable Value', formatMoney(taxableVal, currency)],
    [`CGST (${Number(inv.cgst_pct || 0)}%)`, formatMoney(inv.cgst_inr || 0, currency)],
    [`SGST (${Number(inv.sgst_pct || 0)}%)`, formatMoney(inv.sgst_inr || 0, currency)],
    [`IGST (${Number(inv.igst_pct || 0)}%)`, formatMoney(inv.igst_inr || 0, currency)],
    ['TCS Amount', formatMoney(inv.tcs_amount || 0, currency)],
    ['TOTAL INVOICE VALUE', formatMoney(inv.total_invoice_inr || 0, currency)],
    ['Paid Amount', formatMoney(inv.paid_amount_inr || 0, currency)],
    ['Outstanding Balance', formatMoney(inv.outstanding_inr ?? inv.total_invoice_inr ?? 0, currency)],
  ];

  autoTable(doc, {
    startY: afterItemsY,
    head: [['Charge / Tax Component', 'Amount']],
    body: chargesRows,
    margin: { left: pageWidth - margin - 88, right: margin },
    tableWidth: 88,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: [31, 25, 38], lineColor: [220, 214, 218] },
    headStyles: { fillColor: [31, 25, 38], textColor: 255, fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right' } },
    didParseCell(data) {
      if (data.row.index === 10) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [253, 240, 242];
      }
    },
  });

  // Dispatch / transport details on left side or below
  const dispatchLines: string[] = [];
  if (inv.transporter_name) dispatchLines.push(`Transporter: ${inv.transporter_name}`);
  if (inv.transporter_gstin) dispatchLines.push(`Transporter GSTIN: ${inv.transporter_gstin}`);
  if (inv.transporter_address) dispatchLines.push(`Transporter Address: ${inv.transporter_address}`);
  if (inv.vehicle_no) dispatchLines.push(`Vehicle No: ${inv.vehicle_no}`);
  if (inv.cn_lr_no) dispatchLines.push(`C.N. / LR No: ${inv.cn_lr_no}`);
  if (inv.destination) dispatchLines.push(`Destination: ${inv.destination}`);
  if (inv.remarks) dispatchLines.push(`Remarks: ${inv.remarks}`);

  if (dispatchLines.length > 0) {
    let dy = afterItemsY;
    doc.setFontSize(8.2);
    doc.setFont('helvetica', 'bold');
    doc.text('TRANSPORT & STATUTORY DISPATCH DETAILS', margin, dy + 3);
    dy += 7.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    for (const line of dispatchLines) {
      const wrapped = doc.splitTextToSize(line, contentWidth - 94);
      doc.text(wrapped, margin, dy);
      dy += wrapped.length * 3.8;
    }
  }

  addPageFooters(doc, `Tax Invoice ${String(inv.document_number || '')}`);
  return Buffer.from(doc.output('arraybuffer'));
}

export async function saveInvoicePdfForUser(invoiceId: string, user: AuthenticatedUser): Promise<GeneratedFileMeta> {
  const invRes = await query<Record<string, unknown>>(
    `SELECT * FROM sales_invoices WHERE id = $1 AND COALESCE(is_deleted, 0) = 0`,
    [invoiceId]
  );
  const inv = invRes.rows[0];

  if (!inv) {
    throw new Error('Tax invoice not found or has been deleted.');
  }
  const companyId = String(inv.company_id || '');
  const millId = String(inv.mill_id || user.default_mill_id || 'mill-bally');
  if (!user.allowedCompanyIds.includes(companyId)) {
    throw new Error('Access denied for this company invoice.');
  }

  const [companyRes, customerRes, productRes] = await Promise.all([
    query<Record<string, unknown>>(`SELECT * FROM companies WHERE id = $1`, [companyId]),
    inv.customer_id
      ? query<Record<string, unknown>>(`SELECT * FROM customers WHERE id = $1`, [String(inv.customer_id)])
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    inv.product_id
      ? query<Record<string, unknown>>(`SELECT * FROM products WHERE id = $1`, [String(inv.product_id)])
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]);

  const buffer = buildTaxInvoicePdfBuffer(inv, companyRes.rows[0], customerRes.rows[0], productRes.rows[0]);
  const docNo = String(inv.document_number || invoiceId);
  const filename = `${sanitizeFilename(docNo)}.pdf`;

  return registerGeneratedFile({
    userId: user.id,
    companyId,
    millId,
    moduleCode: 'VELORA_TAX_INVOICE',
    fileKind: 'tax_invoice_pdf',
    entityType: 'sales_invoices',
    entityId: invoiceId,
    filename,
    mimeType: 'application/pdf',
    buffer,
    documentNumber: docNo,
  });
}

export async function saveMisReportPdfForUser(
  report: {
    meta: { code: string; name: string; category: string };
    totals: Record<string, number>;
    columns: Array<{ key: string; label: string }>;
    rows: Array<Record<string, unknown>>;
  },
  user: AuthenticatedUser,
  companyId: string,
  millId: string
): Promise<GeneratedFileMeta> {
  const doc = new jsPDF({ orientation: report.columns.length > 5 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(31, 25, 38);
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setFillColor(230, 50, 75);
  doc.rect(0, 22, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(`Velora ERP — ${report.meta.code}: ${report.meta.name}`, 14, 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Category: ${report.meta.category} | Rows: ${report.rows.length}`, 14, 16.5);

  const summaryItems = Object.entries(report.totals || {}).map(([k, v]) => `${k}: ${Number(v).toLocaleString('en-IN')}`);
  let y = 29;
  if (summaryItems.length > 0) {
    doc.setTextColor(31, 25, 38);
    doc.setFontSize(8.5);
    const wrapped = doc.splitTextToSize(`Totals: ${summaryItems.join('   |   ')}`, pageWidth - 28);
    doc.text(wrapped, 14, y);
    y += wrapped.length * 4 + 3;
  }

  const headRow = report.columns.map((c) => c.label);
  const body = report.rows.slice(0, 500).map((row) =>
    report.columns.map((col) => {
      const val = row[col.key];
      return val === null || val === undefined ? '—' : String(val);
    })
  );

  autoTable(doc, {
    startY: y,
    head: [headRow],
    body: body.length > 0 ? body : [['No matching records found.']],
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [31, 25, 38], lineColor: [220, 214, 218] },
    headStyles: { fillColor: [214, 40, 72], textColor: 255, fontStyle: 'bold' },
  });

  addPageFooters(doc, `MIS Report ${report.meta.code}`);
  const buffer = Buffer.from(doc.output('arraybuffer'));
  return registerGeneratedFile({
    userId: user.id,
    companyId,
    millId,
    moduleCode: 'BI_MIS_REPORTS',
    fileKind: 'mis_report_pdf',
    entityType: 'mis_report',
    entityId: report.meta.code,
    filename: `${report.meta.code}_${sanitizeFilename(report.meta.name)}.pdf`,
    mimeType: 'application/pdf',
    buffer,
    documentNumber: report.meta.code,
  });
}

export async function saveMisReportCsvForUser(
  report: {
    meta: { code: string; name: string };
    columns: Array<{ key: string; label: string }>;
    rows: Array<Record<string, unknown>>;
  },
  user: AuthenticatedUser,
  companyId: string,
  millId: string
): Promise<GeneratedFileMeta> {
  const escapeCsv = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const header = report.columns.map((c) => escapeCsv(c.label)).join(',');
  const lines = report.rows.map((r) => report.columns.map((c) => escapeCsv(r[c.key])).join(','));
  const csv = '\uFEFF' + [header, ...lines].join('\r\n');
  const buffer = Buffer.from(csv, 'utf8');

  return registerGeneratedFile({
    userId: user.id,
    companyId,
    millId,
    moduleCode: 'BI_MIS_REPORTS',
    fileKind: 'mis_report_csv',
    entityType: 'mis_report',
    entityId: report.meta.code,
    filename: `${report.meta.code}_${sanitizeFilename(report.meta.name)}.csv`,
    mimeType: 'text/csv; charset=utf-8',
    buffer,
    documentNumber: report.meta.code,
  });
}
