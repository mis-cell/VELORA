import crypto from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { query, quoteIdentifier, runInTransaction, type SqlParam } from '../db/connection.ts';
import { roundDecimal, safePercentage } from '../../shared/formatters.ts';
import { computeTaxInvoiceMaterialValuation, normalizeRateBasis } from '../../shared/uomCalculations.ts';
import { hasPermission, writeAuditLog, type AuthenticatedUser } from '../security/auth.ts';
import { computeExecutiveDashboard, computeStatisticalForecasts } from './analytics.ts';
import { ALL_50_MIS_REPORTS, generateMisReport } from './reports.ts';
import { saveInvoicePdfForUser, saveMisReportCsvForUser, saveMisReportPdfForUser, type GeneratedFileMeta } from './copilotPdf.ts';
import { getAuthorizedCapabilitiesForUser, SCREEN_GUIDES } from './copilotCapabilities.ts';

export type CopilotCardType = 'record' | 'choices' | 'report' | 'approval' | 'file' | 'proposal' | 'guide' | 'comparison';

export interface CopilotCard {
  id: string;
  type: CopilotCardType;
  title: string;
  subtitle?: string;
  badge?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  route?: string;
  routeLabel?: string;
  fields?: Array<{ label: string; value: string }>;
  rows?: Array<Record<string, unknown>>;
  columns?: string[];
  choices?: Array<{
    id: string;
    label: string;
    meta?: string;
    followUpPrompt: string;
  }>;
  files?: GeneratedFileMeta[];
  proposal?: CopilotProposalView;
  steps?: string[];
}

export interface CopilotProposalView {
  proposalId: string;
  actionType: string;
  moduleCode: string;
  title: string;
  summary: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'expired' | 'failed';
  expiresAt: string;
  preview: Record<string, unknown>;
  result?: {
    recordId?: string;
    documentNumber?: string;
    route?: string;
    file?: GeneratedFileMeta;
    pdfError?: string;
    retryPdfInvoiceId?: string;
  };
}

export interface CopilotToolContext {
  user: AuthenticatedUser;
  conversationId: string;
  ipAddress?: string;
  requestId?: string;
}

export interface CopilotToolResult {
  ok: boolean;
  code?: string;
  error?: string;
  summary: string;
  data?: unknown;
  cards?: CopilotCard[];
  files?: GeneratedFileMeta[];
  proposal?: CopilotProposalView;
  links?: Array<{ label: string; route: string }>;
}

function getTodayIST(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

function getMonthRange(offsetMonths = 0): { label: string; startDate: string; endDate: string } {
  const todayStr = getTodayIST();
  const [yStr, mStr] = todayStr.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + offsetMonths, 1));
  const year = d.getUTCFullYear();
  const monthIdx = d.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  const mm = String(monthIdx + 1).padStart(2, '0');
  const startDate = `${year}-${mm}-01`;
  const endDate = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
  const label = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { label, startDate, endDate };
}

function formatInr(val: unknown): string {
  return `₹${(Number(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function nextSequentialCode(
  table: string,
  col: string,
  prefix: string,
  digits = 4,
  client?: pg.PoolClient
): Promise<string> {
  const qTable = quoteIdentifier(table);
  const qCol = quoteIdentifier(col);
  const sql = `SELECT ${qCol} AS code FROM ${qTable} WHERE ${qCol} LIKE $1 ORDER BY ${qCol} DESC LIMIT 50`;
  const res = client
    ? await client.query<{ code: string }>(sql, [`${prefix}%`])
    : await query<{ code: string }>(sql, [`${prefix}%`]);
  let maxNum = 0;
  for (const r of res.rows) {
    const tail = String(r.code || '').split('/').pop() || '';
    const n = parseInt(tail, 10);
    if (!Number.isNaN(n) && n > maxNum) maxNum = n;
  }
  return `${prefix}${String(maxNum + 1).padStart(digits, '0')}`;
}

function hasAnyInvoiceView(user: AuthenticatedUser): boolean {
  return hasPermission(user, 'VELORA_TAX_INVOICE', 'view') || hasPermission(user, 'FIN_INVOICES', 'view');
}

function hasAnyInvoicePdf(user: AuthenticatedUser): boolean {
  return (
    hasAnyInvoiceView(user) &&
    (hasPermission(user, 'VELORA_TAX_INVOICE', 'export_pdf') ||
      hasPermission(user, 'FIN_INVOICES', 'export_pdf') ||
      hasPermission(user, 'VELORA_TAX_INVOICE', 'print') ||
      hasPermission(user, 'FIN_INVOICES', 'print'))
  );
}

function hasAnyInvoiceAdd(user: AuthenticatedUser): boolean {
  return hasPermission(user, 'VELORA_TAX_INVOICE', 'add') || hasPermission(user, 'FIN_INVOICES', 'add');
}

function hasAnyInvoiceDelete(user: AuthenticatedUser): boolean {
  return (
    hasPermission(user, 'VELORA_TAX_INVOICE', 'delete') ||
    hasPermission(user, 'VELORA_INV_DELETE', 'delete') ||
    hasPermission(user, 'FIN_INVOICES', 'delete')
  );
}

function denied(moduleCode: string, action: string): CopilotToolResult {
  return {
    ok: false,
    code: 'FORBIDDEN',
    error: `Permission denied: your role does not allow '${action}' on ${moduleCode}.`,
    summary: `You do not have '${action}' permission for ${moduleCode}.`,
  };
}

// =========================================================================
// READ & ANALYTICS HANDLERS
// =========================================================================

export async function handleGetCapabilityHelp(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  const schema = z.object({ topic: z.string().optional() });
  const args = schema.parse(rawArgs || {});
  const topic = (args.topic || '').toLowerCase();
  const caps = getAuthorizedCapabilitiesForUser(ctx.user);

  const cards: CopilotCard[] = [];
  if (topic.includes('weighbridge') || topic.includes('weigh')) {
    const g = SCREEN_GUIDES.weighbridge;
    cards.push({
      id: `guide-wb-${Date.now()}`,
      type: 'guide',
      title: g.title,
      badge: g.moduleCode,
      route: g.route,
      routeLabel: 'Open Weighbridge',
      steps: g.steps,
    });
  } else if (topic.includes('invoice') || topic.includes('bill')) {
    const g = SCREEN_GUIDES.tax_invoice;
    cards.push({
      id: `guide-inv-${Date.now()}`,
      type: 'guide',
      title: g.title,
      badge: g.moduleCode,
      route: g.route,
      routeLabel: 'Open Tax Invoice Entry',
      steps: g.steps,
    });
  } else if (topic.includes('bale') || topic.includes('lot')) {
    const g = SCREEN_GUIDES.bales;
    cards.push({
      id: `guide-bale-${Date.now()}`,
      type: 'guide',
      title: g.title,
      badge: g.moduleCode,
      route: g.route,
      routeLabel: 'Open Bale Register',
      steps: g.steps,
    });
  } else if (topic.includes('purchase') || topic.includes('supplier') || topic.includes('vendor')) {
    const g = SCREEN_GUIDES.purchases_gap;
    cards.push({
      id: `guide-gap-${Date.now()}`,
      type: 'guide',
      title: g.title,
      badge: 'ERP Scope Gap',
      tone: 'warning',
      route: hasPermission(ctx.user, 'PROD_MRP', 'view') ? g.route : undefined,
      routeLabel: 'Open Raw Jute MRP',
      steps: g.steps,
    });
  } else if (topic.includes('approval')) {
    const g = SCREEN_GUIDES.approvals;
    cards.push({
      id: `guide-appr-${Date.now()}`,
      type: 'guide',
      title: g.title,
      badge: g.moduleCode,
      route: g.route,
      routeLabel: 'Open Approvals',
      steps: g.steps,
    });
  }

  return {
    ok: true,
    summary: `Capabilities loaded (${caps.authorizedModules.length} authorized modules, timezone ${caps.conventions.timezone}, currency ${caps.conventions.currency}).`,
    data: caps,
    cards,
    links: cards.filter((c) => c.route).map((c) => ({ label: c.routeLabel || c.title, route: c.route! })),
  };
}

export async function handleGetPendingApprovals(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasPermission(ctx.user, 'BI_WORKFLOWS', 'view')) {
    return denied('BI_WORKFLOWS', 'view');
  }
  const schema = z.object({
    status: z.enum(['Pending Approval', 'Escalated', 'All']).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  });
  const args = schema.parse(rawArgs || {});
  const limit = args.limit ?? 20;
  const cIds = ctx.user.allowedCompanyIds;

  const params: SqlParam[] = [cIds];
  let statusWhere = `AND status IN ('Pending Approval', 'Escalated')`;
  let limitIdx = 2;
  if (args.status && args.status !== 'All') {
    statusWhere = `AND status = $2`;
    params.push(args.status);
    limitIdx = 3;
  }
  params.push(limit);

  const rowsRes = cIds.length
    ? await query<Record<string, unknown>>(
        `SELECT id, document_number, entity_type, entity_id, module_code, title, requested_by, amount_inr, quantity_mt,
                current_level, total_levels, approver_role, escalation_due_at, status, created_at
         FROM approval_requests
         WHERE company_id = ANY($1::text[]) ${statusWhere}
         ORDER BY created_at DESC LIMIT $${limitIdx}`,
        params
      )
    : { rows: [] as Record<string, unknown>[] };
  const rows = rowsRes.rows;

  const canDecide = hasPermission(ctx.user, 'BI_WORKFLOWS', 'approve') || hasPermission(ctx.user, 'BI_WORKFLOWS', 'reject');
  const cards: CopilotCard[] = rows.slice(0, 8).map((r) => ({
    id: `appr-${String(r.id)}`,
    type: 'approval',
    title: `${String(r.document_number)} — ${String(r.title)}`,
    subtitle: `Requested by ${String(r.requested_by)} · Approver Role: ${String(r.approver_role)}`,
    badge: String(r.status),
    tone: r.status === 'Escalated' ? 'danger' : 'warning',
    route: '/workflow/approvals',
    routeLabel: 'View in Approvals',
    fields: [
      { label: 'Amount', value: formatInr(r.amount_inr) },
      { label: 'Quantity', value: `${Number(r.quantity_mt || 0)} MT` },
      { label: 'Level', value: `${String(r.current_level)}/${String(r.total_levels)}` },
      { label: 'Role Assigned', value: String(r.approver_role) },
      ...(canDecide ? [{ label: 'Action', value: 'Ask me to approve or reject with remarks' }] : []),
    ],
  }));

  return {
    ok: true,
    summary: rows.length
      ? `Found ${rows.length} pending approval request(s) in your authorized scope.`
      : 'No pending or escalated approval requests found in your authorized scope.',
    data: { count: rows.length, rows, userRole: ctx.user.role_name, canDecide },
    cards,
    links: [{ label: 'Approvals & Worklist', route: '/workflow/approvals' }],
  };
}

export async function handleSearchCustomers(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  const canView =
    hasPermission(ctx.user, 'MASTER_CUSTOMERS', 'view') ||
    hasPermission(ctx.user, 'CONTRACTS_SALES', 'view') ||
    hasPermission(ctx.user, 'CONTRACTS_ORDERS', 'view') ||
    hasAnyInvoiceView(ctx.user);
  if (!canView) return denied('MASTER_CUSTOMERS', 'view');

  const schema = z.object({ query: z.string().min(1).max(120), limit: z.number().int().min(1).max(25).optional() });
  const args = schema.parse(rawArgs);
  const cIds = ctx.user.allowedCompanyIds;
  const q = `%${args.query.trim()}%`;
  const limit = args.limit ?? 15;

  const rowsRes = cIds.length
    ? await query<Record<string, unknown>>(
        `SELECT id, code, name, segment, state, gstin, gst_state_code, credit_limit_inr, credit_exposure_inr, status
         FROM customers
         WHERE company_id = ANY($1::text[])
           AND (LOWER(name) LIKE LOWER($2) OR LOWER(code) LIKE LOWER($2) OR LOWER(COALESCE(gstin,'')) LIKE LOWER($2))
         ORDER BY name ASC LIMIT $3`,
        [cIds, q, limit]
      )
    : { rows: [] as Record<string, unknown>[] };
  const rows = rowsRes.rows;

  const cards: CopilotCard[] = [];
  if (rows.length > 1) {
    cards.push({
      id: `cust-choices-${Date.now()}`,
      type: 'choices',
      title: `Multiple customers matched "${args.query}" (${rows.length})`,
      subtitle: 'Select the exact customer record you want to work with:',
      badge: `${rows.length} matches`,
      tone: 'info',
      route: '/master/customers',
      routeLabel: 'Customer Master',
      choices: rows.map((c, idx) => ({
        id: String(c.id),
        label: `${idx + 1}. ${String(c.name)} (${String(c.code)})`,
        meta: `${String(c.state || '—')} · GSTIN: ${String(c.gstin || '—')} · ${String(c.status)}`,
        followUpPrompt: `Use customer "${String(c.name)}" (ID ${String(c.id)})`,
      })),
    });
  } else if (rows.length === 1) {
    const c = rows[0];
    cards.push({
      id: `cust-${String(c.id)}`,
      type: 'record',
      title: `${String(c.name)} (${String(c.code)})`,
      badge: String(c.status),
      route: '/master/customers',
      routeLabel: 'Open Customer Master',
      fields: [
        { label: 'Segment', value: String(c.segment || '—') },
        { label: 'State', value: `${String(c.state || '—')} (${String(c.gst_state_code || '—')})` },
        { label: 'GSTIN', value: String(c.gstin || '—') },
        { label: 'Credit Exposure', value: `${formatInr(c.credit_exposure_inr)} / ${formatInr(c.credit_limit_inr)}` },
      ],
    });
  }

  return {
    ok: true,
    summary:
      rows.length === 0
        ? `No authorized customers matched "${args.query}".`
        : rows.length === 1
        ? `Matched customer ${String(rows[0].name)} (${String(rows[0].code)}).`
        : `Found ${rows.length} matching customers for "${args.query}". Please choose one.`,
    data: { count: rows.length, rows },
    cards,
    links: [{ label: 'Customer Master', route: '/master/customers' }],
  };
}

export async function handleSearchInvoices(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasAnyInvoiceView(ctx.user)) return denied('VELORA_TAX_INVOICE', 'view');

  const schema = z.object({
    invoiceNo: z.string().optional(),
    customerId: z.string().optional(),
    customerName: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    channel: z.enum(['Domestic', 'Government', 'Export']).optional(),
    limit: z.number().int().min(1).max(50).optional(),
    offset: z.number().int().min(0).optional(),
  });
  const args = schema.parse(rawArgs || {});
  const cIds = ctx.user.allowedCompanyIds;
  const limit = args.limit ?? 15;
  const offset = args.offset ?? 0;

  // Check if customerName matches multiple customers (ambiguity)
  if (!args.customerId && args.customerName && !args.invoiceNo && cIds.length) {
    const custMatchesRes = await query<Record<string, unknown>>(
      `SELECT id, code, name, state, gstin FROM customers
       WHERE company_id = ANY($1::text[]) AND LOWER(name) LIKE LOWER($2)
       ORDER BY name ASC LIMIT 10`,
      [cIds, `%${args.customerName.trim()}%`]
    );
    const custMatches = custMatchesRes.rows;

    if (custMatches.length > 1) {
      const card: CopilotCard = {
        id: `inv-cust-ambig-${Date.now()}`,
        type: 'choices',
        title: `Multiple customers matched "${args.customerName}"`,
        subtitle: 'Choose which customer you want to inspect invoices for:',
        badge: `${custMatches.length} customers`,
        tone: 'info',
        choices: custMatches.map((c, idx) => ({
          id: String(c.id),
          label: `${idx + 1}. ${String(c.name)} (${String(c.code)})`,
          meta: `${String(c.state || '—')} · GSTIN: ${String(c.gstin || '—')}`,
          followUpPrompt: `Show invoices for customer ${String(c.name)} (ID ${String(c.id)})`,
        })),
      };
      return {
        ok: true,
        code: 'AMBIGUOUS_CUSTOMER',
        summary: `Customer name "${args.customerName}" matched ${custMatches.length} records. Please select which customer you mean.`,
        data: { ambiguousCustomers: custMatches },
        cards: [card],
      };
    }
  }

  const where: string[] = [`si.company_id = ANY($1::text[])`, `COALESCE(si.is_deleted, 0) = 0`];
  const params: SqlParam[] = [cIds];
  let idx = 2;

  if (args.invoiceNo) {
    where.push(`LOWER(si.document_number) LIKE LOWER($${idx++})`);
    params.push(`%${args.invoiceNo.trim()}%`);
  }
  if (args.customerId) {
    where.push(`si.customer_id = $${idx++}`);
    params.push(args.customerId);
  } else if (args.customerName) {
    where.push(`(LOWER(COALESCE(si.party_name, cust.name, '')) LIKE LOWER($${idx++}))`);
    params.push(`%${args.customerName.trim()}%`);
  }
  if (args.startDate) {
    where.push(`si.invoice_date >= $${idx++}`);
    params.push(args.startDate);
  }
  if (args.endDate) {
    where.push(`si.invoice_date <= $${idx++}`);
    params.push(args.endDate);
  }
  if (args.channel) {
    where.push(`si.sale_channel = $${idx++}`);
    params.push(args.channel);
  }

  const [totalRes, rowsRes] = await Promise.all([
    query<{ cnt: number; total_inr: number }>(
      `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(si.total_invoice_inr), 0)::double precision AS total_inr
       FROM sales_invoices si
       LEFT JOIN customers cust ON cust.id = si.customer_id
       WHERE ${where.join(' AND ')}`,
      params
    ),
    query<Record<string, unknown>>(
      `SELECT si.id, si.document_number, si.invoice_date, si.sale_channel, si.customer_id,
              COALESCE(NULLIF(si.party_name,''), cust.name) AS customer_name,
              COALESCE(NULLIF(si.quality_name,''), prod.name) AS product_name,
              COALESCE(si.net_weight_mt, si.billed_qty_mt) AS qty_mt,
              si.taxable_value_inr, si.cgst_inr, si.sgst_inr, si.igst_inr, si.tcs_amount,
              si.total_invoice_inr, si.outstanding_inr, si.status, si.sales_order_id, si.contract_id
       FROM sales_invoices si
       LEFT JOIN customers cust ON cust.id = si.customer_id
       LEFT JOIN products prod ON prod.id = si.product_id
       WHERE ${where.join(' AND ')}
       ORDER BY si.invoice_date DESC, si.created_at DESC
       LIMIT $${idx++} OFFSET $${idx++}`,
      [...params, limit, offset]
    ),
  ]);
  const totalRow = totalRes.rows[0] || { cnt: 0, total_inr: 0 };
  const rows = rowsRes.rows;

  const cards: CopilotCard[] = [];
  if (rows.length > 0) {
    cards.push({
      id: `inv-list-${Date.now()}`,
      type: 'report',
      title: `Tax Invoices (${rows.length} of ${totalRow.cnt})`,
      subtitle: `Filtered Total: ${formatInr(totalRow.total_inr)}`,
      badge: `${totalRow.cnt} total`,
      route: '/velora/tax-invoice',
      routeLabel: 'Open Tax Invoices',
      columns: ['Invoice No', 'Date', 'Customer', 'Channel', 'Qty MT', 'Total', 'Status'],
      rows: rows.map((r) => ({
        id: r.id,
        'Invoice No': r.document_number,
        Date: r.invoice_date,
        Customer: r.customer_name,
        Channel: r.sale_channel,
        'Qty MT': Number(r.qty_mt || 0).toFixed(3),
        Total: formatInr(r.total_invoice_inr),
        Status: r.status,
      })),
    });
  }

  return {
    ok: true,
    summary:
      rows.length > 0
        ? `Found ${totalRow.cnt} invoice(s) totalling ${formatInr(totalRow.total_inr)}.`
        : 'No matching tax invoices found.',
    data: { total: totalRow.cnt, totalInr: totalRow.total_inr, offset, limit, rows },
    cards,
    links: [
      { label: 'Tax Invoice Entry', route: '/velora/tax-invoice' },
      { label: 'Sales Invoices & GST', route: '/finance/invoices' },
    ],
  };
}

export async function handlePrepareInvoicePdf(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasAnyInvoicePdf(ctx.user)) {
    return denied('VELORA_TAX_INVOICE', 'export_pdf');
  }
  const schema = z.object({
    invoiceId: z.string().optional(),
    invoiceNo: z.string().optional(),
    customerId: z.string().optional(),
    customerName: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    latest: z.boolean().optional(),
  });
  const args = schema.parse(rawArgs || {});
  const cIds = ctx.user.allowedCompanyIds;

  let targetInvoiceId = args.invoiceId;

  if (!targetInvoiceId && args.invoiceNo) {
    const exactRes = await query<Record<string, unknown>>(
      `SELECT id, document_number, invoice_date, total_invoice_inr, COALESCE(NULLIF(party_name,''), (SELECT name FROM customers c WHERE c.id = sales_invoices.customer_id)) AS customer_name
       FROM sales_invoices
       WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 AND LOWER(document_number) = LOWER($2)`,
      [cIds, args.invoiceNo.trim()]
    );
    const exact = exactRes.rows[0];

    if (exact) {
      targetInvoiceId = String(exact.id);
    } else {
      const fuzzyRes = await query<Record<string, unknown>>(
        `SELECT id, document_number, invoice_date, total_invoice_inr, COALESCE(NULLIF(party_name,''), (SELECT name FROM customers c WHERE c.id = sales_invoices.customer_id)) AS customer_name
         FROM sales_invoices
         WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0 AND LOWER(document_number) LIKE LOWER($2)
         ORDER BY invoice_date DESC LIMIT 10`,
        [cIds, `%${args.invoiceNo.trim()}%`]
      );
      const fuzzy = fuzzyRes.rows;

      if (fuzzy.length === 1) {
        targetInvoiceId = String(fuzzy[0].id);
      } else if (fuzzy.length > 1) {
        return {
          ok: true,
          code: 'AMBIGUOUS_INVOICE',
          summary: `Multiple invoices matched "${args.invoiceNo}". Please choose which invoice PDF to generate:`,
          data: { matches: fuzzy },
          cards: [
            {
              id: `inv-pdf-choices-${Date.now()}`,
              type: 'choices',
              title: `Select Invoice for PDF (${fuzzy.length} matches)`,
              tone: 'info',
              choices: fuzzy.map((inv, idx) => ({
                id: String(inv.id),
                label: `${idx + 1}. ${String(inv.document_number)} — ${String(inv.customer_name || '—')}`,
                meta: `Date: ${String(inv.invoice_date)} · Total: ${formatInr(inv.total_invoice_inr)}`,
                followUpPrompt: `Download PDF for invoice ${String(inv.document_number)} (ID ${String(inv.id)})`,
              })),
            },
          ],
        };
      }
    }
  }

  if (!targetInvoiceId && (args.customerId || args.customerName)) {
    let resolvedCustId = args.customerId;
    if (!resolvedCustId && args.customerName) {
      const custMatchesRes = await query<Record<string, unknown>>(
        `SELECT id, code, name, state FROM customers
         WHERE company_id = ANY($1::text[]) AND LOWER(name) LIKE LOWER($2)
         ORDER BY name ASC LIMIT 10`,
        [cIds, `%${args.customerName.trim()}%`]
      );
      const custMatches = custMatchesRes.rows;

      if (custMatches.length > 1) {
        return {
          ok: true,
          code: 'AMBIGUOUS_CUSTOMER',
          summary: `Customer "${args.customerName}" matched ${custMatches.length} records. Please pick the right customer:`,
          data: { matches: custMatches },
          cards: [
            {
              id: `cust-pdf-ambig-${Date.now()}`,
              type: 'choices',
              title: `Multiple customers matched "${args.customerName}"`,
              tone: 'info',
              choices: custMatches.map((c, idx) => ({
                id: String(c.id),
                label: `${idx + 1}. ${String(c.name)} (${String(c.code)})`,
                meta: String(c.state || ''),
                followUpPrompt: `Find the latest invoice for customer "${String(c.name)}" (ID ${String(c.id)}) and download it as a PDF`,
              })),
            },
          ],
        };
      }
      if (custMatches.length === 1) {
        resolvedCustId = String(custMatches[0].id);
      }
    }

    const where: string[] = [`si.company_id = ANY($1::text[])`, `COALESCE(si.is_deleted, 0) = 0`];
    const params: SqlParam[] = [cIds];
    let idx = 2;
    if (resolvedCustId) {
      where.push(`si.customer_id = $${idx++}`);
      params.push(resolvedCustId);
    } else if (args.customerName) {
      where.push(`LOWER(COALESCE(si.party_name, cust.name, '')) LIKE LOWER($${idx++})`);
      params.push(`%${args.customerName.trim()}%`);
    }
    if (args.startDate) {
      where.push(`si.invoice_date >= $${idx++}`);
      params.push(args.startDate);
    }
    if (args.endDate) {
      where.push(`si.invoice_date <= $${idx++}`);
      params.push(args.endDate);
    }

    const invMatchesRes = await query<Record<string, unknown>>(
      `SELECT si.id, si.document_number, si.invoice_date, si.total_invoice_inr, si.status,
              COALESCE(NULLIF(si.party_name,''), cust.name) AS customer_name
       FROM sales_invoices si
       LEFT JOIN customers cust ON cust.id = si.customer_id
       WHERE ${where.join(' AND ')}
       ORDER BY si.invoice_date DESC, si.created_at DESC LIMIT 10`,
      params
    );
    const invMatches = invMatchesRes.rows;

    if (invMatches.length === 0) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error: 'No authorized invoices found matching those criteria.',
        summary: 'No matching invoices found to export as PDF.',
      };
    }

    if (args.latest || invMatches.length === 1) {
      targetInvoiceId = String(invMatches[0].id);
    } else {
      return {
        ok: true,
        code: 'AMBIGUOUS_INVOICE',
        summary: `Found ${invMatches.length} matching invoices. Select one to generate the PDF:`,
        data: { matches: invMatches },
        cards: [
          {
            id: `inv-select-${Date.now()}`,
            type: 'choices',
            title: `Select Invoice (${invMatches.length} matches)`,
            tone: 'info',
            choices: invMatches.map((inv, idx) => ({
              id: String(inv.id),
              label: `${idx + 1}. ${String(inv.document_number)} — ${String(inv.customer_name || '—')}`,
              meta: `Date: ${String(inv.invoice_date)} · Total: ${formatInr(inv.total_invoice_inr)} · ${String(inv.status)}`,
              followUpPrompt: `Download PDF for invoice ${String(inv.document_number)} (ID ${String(inv.id)})`,
            })),
          },
        ],
      };
    }
  }

  if (!targetInvoiceId) {
    return {
      ok: false,
      code: 'MISSING_INPUT',
      error: 'Please specify an invoice number or customer name.',
      summary: 'Please provide an invoice number or customer name so I can locate the invoice PDF.',
    };
  }

  try {
    const file = await saveInvoicePdfForUser(targetInvoiceId, ctx.user);
    const invRes = await query<Record<string, unknown>>(
      `SELECT si.id, si.document_number, si.invoice_date, si.total_invoice_inr, si.status, si.sale_channel,
              COALESCE(NULLIF(si.party_name,''), cust.name) AS customer_name
       FROM sales_invoices si LEFT JOIN customers cust ON cust.id = si.customer_id
       WHERE si.id = $1`,
      [targetInvoiceId]
    );
    const inv = invRes.rows[0] || {};

    const card: CopilotCard = {
      id: `file-inv-${file.fileId}`,
      type: 'file',
      title: `Invoice PDF Ready: ${String(inv.document_number)}`,
      subtitle: `${String(inv.customer_name || 'Customer')} · ${String(inv.invoice_date)} · ${formatInr(inv.total_invoice_inr)}`,
      badge: 'PDF Ready',
      tone: 'success',
      route: '/velora/tax-invoice',
      routeLabel: 'Open Tax Invoices',
      fields: [
        { label: 'Invoice No', value: String(inv.document_number) },
        { label: 'Customer', value: String(inv.customer_name || '—') },
        { label: 'Date', value: String(inv.invoice_date) },
        { label: 'Total', value: formatInr(inv.total_invoice_inr) },
      ],
      files: [file],
    };

    return {
      ok: true,
      summary: `Prepared private PDF for invoice ${String(inv.document_number)} (${formatInr(inv.total_invoice_inr)}).`,
      data: { invoice: inv, file },
      cards: [card],
      files: [file],
      links: [{ label: 'Tax Invoice Entry', route: '/velora/tax-invoice' }],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to generate invoice PDF.';
    return {
      ok: false,
      code: msg.includes('Access denied') ? 'FORBIDDEN' : 'PDF_ERROR',
      error: msg,
      summary: msg,
    };
  }
}

export async function handleSearchSalesOrders(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  const canView =
    hasPermission(ctx.user, 'CONTRACTS_ORDERS', 'view') ||
    hasAnyInvoiceView(ctx.user);
  if (!canView) return denied('CONTRACTS_ORDERS', 'view');

  const schema = z.object({
    orderNo: z.string().optional(),
    customerName: z.string().optional(),
    openOnly: z.boolean().optional(),
    limit: z.number().int().min(1).max(30).optional(),
  });
  const args = schema.parse(rawArgs || {});
  const cIds = ctx.user.allowedCompanyIds;

  const where: string[] = [`so.company_id = ANY($1::text[])`];
  const params: SqlParam[] = [cIds];
  let idx = 2;

  if (args.orderNo) {
    where.push(`LOWER(so.document_number) LIKE LOWER($${idx++})`);
    params.push(`%${args.orderNo.trim()}%`);
  }
  if (args.customerName) {
    where.push(`LOWER(cu.name) LIKE LOWER($${idx++})`);
    params.push(`%${args.customerName.trim()}%`);
  }
  if (args.openOnly) {
    where.push(`so.status NOT IN ('Completed', 'Cancelled')`);
  }

  const rowsRes = await query<Record<string, unknown>>(
    `SELECT so.id, so.document_number, so.order_type, so.order_date, so.requested_delivery_date,
            so.customer_id, cu.name AS customer_name, so.product_id, p.name AS product_name,
            so.ordered_qty_mt, so.delivered_qty_mt, so.open_qty_mt, so.rate_per_mt, so.order_value_inr,
            so.credit_check_status, so.status,
            COALESCE((SELECT SUM(COALESCE(si.billed_qty_mt, si.net_weight_mt))
                      FROM sales_invoices si
                      WHERE si.sales_order_id = so.id AND COALESCE(si.is_deleted, 0) = 0), 0)::double precision AS invoiced_qty_mt
     FROM sales_orders so
     JOIN customers cu ON cu.id = so.customer_id
     JOIN products p ON p.id = so.product_id
     WHERE ${where.join(' AND ')}
     ORDER BY so.order_date DESC LIMIT $${idx}`,
    [...params, args.limit ?? 15]
  );
  const rows = rowsRes.rows;

  const enriched: Array<Record<string, any>> = rows.map((r) => {
    const remaining = roundDecimal(Math.max(0, Number(r.ordered_qty_mt) - Number(r.invoiced_qty_mt)), 3);
    return { ...r, remaining_qty_mt: remaining };
  });

  const cards: CopilotCard[] = enriched.slice(0, 5).map((r) => ({
    id: `so-${String(r.id)}`,
    type: 'record',
    title: `${String(r.document_number)} — ${String(r.customer_name)}`,
    subtitle: `${String(r.product_name)} · ${String(r.order_type)}`,
    badge: String(r.status),
    route: '/contracts/sales-orders',
    routeLabel: 'Open Sales Orders',
    fields: [
      { label: 'Order Date', value: String(r.order_date) },
      { label: 'Ordered', value: `${Number(r.ordered_qty_mt).toFixed(3)} MT` },
      { label: 'Invoiced', value: `${Number(r.invoiced_qty_mt).toFixed(3)} MT` },
      { label: 'Remaining', value: `${Number(r.remaining_qty_mt).toFixed(3)} MT` },
      { label: 'Rate/MT', value: formatInr(r.rate_per_mt) },
      { label: 'Credit Check', value: String(r.credit_check_status) },
    ],
  }));

  return {
    ok: true,
    summary: enriched.length ? `Found ${enriched.length} sales order(s).` : 'No matching sales orders found.',
    data: { count: enriched.length, rows: enriched },
    cards,
    links: [{ label: 'Sales & Release Orders', route: '/contracts/sales-orders' }],
  };
}

export async function handleFindBaleAndHistory(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasPermission(ctx.user, 'BALE_REGISTER', 'view') && !hasPermission(ctx.user, 'INV_STOCK', 'view')) {
    return denied('BALE_REGISTER', 'view');
  }
  const schema = z.object({ query: z.string().min(1).max(120) });
  const args = schema.parse(rawArgs);
  const cIds = ctx.user.allowedCompanyIds;
  const q = `%${args.query.trim()}%`;

  const balesRes = await query<Record<string, unknown>>(
    `SELECT b.*, p.name AS product_name, p.code AS product_code,
            g.code AS godown_code, g.name AS godown_name,
            batch.batch_number,
            go.document_number AS pcso_number, go.agency_name,
            do_tbl.document_number AS do_number, do_tbl.do_date, do_tbl.status AS do_status,
            dsp.document_number AS dispatch_number, dsp.dispatch_date, dsp.vehicle_number, dsp.lr_number, dsp.pod_status, dsp.status AS dispatch_status
     FROM bales b
     LEFT JOIN products p ON p.id = b.product_id
     LEFT JOIN godowns g ON g.id = b.godown_id
     LEFT JOIN inventory_batches batch ON batch.id = b.batch_id
     LEFT JOIN government_orders go ON go.id = b.government_order_id
     LEFT JOIN delivery_orders do_tbl ON do_tbl.id = b.delivery_order_id
     LEFT JOIN dispatches dsp ON dsp.id = b.dispatch_id
     WHERE b.company_id = ANY($1::text[])
       AND (LOWER(b.document_number) LIKE LOWER($2) OR LOWER(b.lot_number) LIKE LOWER($2) OR LOWER(b.barcode_qr) LIKE LOWER($2))
     ORDER BY b.press_date DESC LIMIT 20`,
    [cIds, q]
  );
  const bales = balesRes.rows;

  if (bales.length === 0) {
    return {
      ok: true,
      summary: `No bales or lot records matched "${args.query}" in your authorized scope.`,
      data: { count: 0, bales: [], timeline: [] },
    };
  }

  const primary = bales[0];
  const timeline: Array<{ stage: string; date: string; detail: string; status: string }> = [
    {
      stage: '1. Baling Press',
      date: String(primary.press_date || '—'),
      detail: `${String(primary.document_number)} (Lot ${String(primary.lot_number)}) pressed on ${String(primary.press_machine)} (${String(primary.press_shift)}) · Net ${Number(primary.net_weight_kg || 0)} kg`,
      status: 'Pressed',
    },
    {
      stage: '2. Godown Storage',
      date: String(primary.press_date || '—'),
      detail: `${String(primary.godown_name || primary.godown_id || 'Assigned Godown')} · Bin ${String(primary.bin_location)}`,
      status: String(primary.stock_status),
    },
    {
      stage: '3. Quality Inspection',
      date: String(primary.press_date || '—'),
      detail: `Inspection status: ${String(primary.inspection_status)}`,
      status: String(primary.inspection_status),
    },
  ];

  if (primary.pcso_number) {
    timeline.push({
      stage: '4. Govt PCSO Allocation',
      date: 'Linked',
      detail: `${String(primary.pcso_number)} (${String(primary.agency_name || 'Agency')})`,
      status: 'Allocated',
    });
  }
  if (primary.do_number) {
    timeline.push({
      stage: '5. Delivery Order',
      date: String(primary.do_date || '—'),
      detail: `${String(primary.do_number)}`,
      status: String(primary.do_status || 'Issued'),
    });
  }
  if (primary.dispatch_number) {
    timeline.push({
      stage: '6. Dispatch & POD',
      date: String(primary.dispatch_date || '—'),
      detail: `${String(primary.dispatch_number)} · Vehicle ${String(primary.vehicle_number || '—')} · LR ${String(primary.lr_number || '—')}`,
      status: String(primary.pod_status || primary.dispatch_status || 'Dispatched'),
    });

    if (primary.dispatch_id) {
      const gpsRes = await query<Record<string, unknown>>(
        `SELECT document_number, pass_type, pass_date, status, entry_time, exit_time FROM gate_passes WHERE dispatch_id = $1`,
        [String(primary.dispatch_id)]
      );
      for (const gp of gpsRes.rows) {
        timeline.push({
          stage: '7. Gate Pass',
          date: String(gp.pass_date || '—'),
          detail: `${String(gp.document_number)} (${String(gp.pass_type)})`,
          status: String(gp.status),
        });
      }
    }
  }

  // Also include audit_logs for matched bale IDs
  const auditRes = await query<Record<string, unknown>>(
    `SELECT created_at, username, action, document_number, result
     FROM audit_logs
     WHERE record_id = $1 OR LOWER(COALESCE(document_number,'')) = LOWER($2)
     ORDER BY created_at ASC LIMIT 15`,
    [String(primary.id), String(primary.document_number)]
  );
  const auditRows = auditRes.rows;

  const card: CopilotCard = {
    id: `bale-${String(primary.id)}`,
    type: 'record',
    title: `Bale ${String(primary.document_number)} · Lot ${String(primary.lot_number)}`,
    subtitle: `${String(primary.product_name || '—')} · QR ${String(primary.barcode_qr)}`,
    badge: String(primary.stock_status),
    tone: primary.stock_status === 'Dispatched' || primary.stock_status === 'Delivered' ? 'success' : 'info',
    route: '/inventory/bales',
    routeLabel: 'Open Bale Register',
    fields: [
      { label: 'Godown / Bin', value: `${String(primary.godown_name || '—')} (${String(primary.bin_location)})` },
      { label: 'Weights (Kg)', value: `Gross ${primary.gross_weight_kg} / Tare ${primary.tare_weight_kg} / Net ${primary.net_weight_kg}` },
      { label: 'Inspection', value: String(primary.inspection_status) },
      { label: 'Matches in Lot', value: `${bales.length} bale(s)` },
    ],
    columns: ['Stage', 'Date', 'Detail', 'Status'],
    rows: timeline.map((t) => ({ Stage: t.stage, Date: t.date, Detail: t.detail, Status: t.status })),
  };

  return {
    ok: true,
    summary: `Found ${bales.length} bale record(s) matching "${args.query}". Primary record ${String(primary.document_number)} (Lot ${String(primary.lot_number)}) is currently "${String(primary.stock_status)}".`,
    data: { count: bales.length, bales, primary, timeline, auditLogs: auditRows },
    cards: [card],
    links: [{ label: 'Bale Register & Labels', route: '/inventory/bales' }],
  };
}

export async function handleGetWeighbridgeRecords(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasPermission(ctx.user, 'LOG_WEIGHBRIDGE', 'view')) {
    return denied('LOG_WEIGHBRIDGE', 'view');
  }
  const schema = z.object({
    dateFilter: z.string().optional(),
    vehicleNumber: z.string().optional(),
    limit: z.number().int().min(1).max(50).optional(),
  });
  const args = schema.parse(rawArgs || {});
  const cIds = ctx.user.allowedCompanyIds;

  const where: string[] = [`w.company_id = ANY($1::text[])`];
  const params: SqlParam[] = [cIds];
  let idx = 2;

  let effectiveDateFilter = args.dateFilter;
  if (effectiveDateFilter?.toLowerCase() === 'today') {
    effectiveDateFilter = getTodayIST();
  }
  if (effectiveDateFilter) {
    where.push(`SUBSTR(w.weighment_time, 1, 10) = $${idx++}`);
    params.push(effectiveDateFilter);
  }
  if (args.vehicleNumber) {
    where.push(`LOWER(w.vehicle_number) LIKE LOWER($${idx++})`);
    params.push(`%${args.vehicleNumber.trim()}%`);
  }

  const rowsRes = await query<Record<string, unknown>>(
    `SELECT w.*, d.document_number AS dispatch_doc
     FROM weighbridge_records w
     LEFT JOIN dispatches d ON d.id = w.dispatch_id
     WHERE ${where.join(' AND ')}
     ORDER BY w.weighment_time DESC LIMIT $${idx}`,
    [...params, args.limit ?? 25]
  );
  const rows = rowsRes.rows;

  const totalNetKg = rows.reduce((sum, r) => sum + (Number(r.net_weight_kg) || 0), 0);
  const alerts = rows.filter((r) => Number(r.within_tolerance) === 0).length;

  const cards: CopilotCard[] = rows.length
    ? [
        {
          id: `wb-list-${Date.now()}`,
          type: 'report',
          title: effectiveDateFilter ? `Weighbridge Entries (${effectiveDateFilter})` : 'Weighbridge Entries',
          subtitle: `${rows.length} record(s) · Net Total ${(totalNetKg / 1000).toFixed(3)} MT · ${alerts} out-of-tolerance`,
          badge: alerts > 0 ? `${alerts} variance alert` : 'OK',
          tone: alerts > 0 ? 'warning' : 'success',
          route: '/logistics/weighbridge',
          routeLabel: 'Open Weighbridge',
          columns: ['WB Doc', 'Time', 'Vehicle', 'Gross Kg', 'Tare Kg', 'Net Kg', 'Var %', 'Status'],
          rows: rows.map((r) => ({
            'WB Doc': r.document_number,
            Time: String(r.weighment_time).slice(0, 16),
            Vehicle: r.vehicle_number,
            'Gross Kg': Number(r.gross_weight_kg).toLocaleString('en-IN'),
            'Tare Kg': Number(r.tare_weight_kg).toLocaleString('en-IN'),
            'Net Kg': Number(r.net_weight_kg).toLocaleString('en-IN'),
            'Var %': `${Number(r.variance_pct).toFixed(2)}%`,
            Status: Number(r.within_tolerance) === 1 ? 'Within Tol.' : 'Out of Tol.',
          })),
        },
      ]
    : [];

  return {
    ok: true,
    summary: rows.length
      ? `Found ${rows.length} weighbridge entry(ies)${effectiveDateFilter ? ` on ${effectiveDateFilter}` : ''}, totalling ${(totalNetKg / 1000).toFixed(3)} MT net weight (${alerts} tolerance alert(s)).`
      : `No weighbridge entries found${effectiveDateFilter ? ` for ${effectiveDateFilter}` : ''}.`,
    data: { count: rows.length, dateFilter: effectiveDateFilter || null, totalNetKg, alerts, rows },
    cards,
    links: [{ label: 'Weighbridge & Variance', route: '/logistics/weighbridge' }],
  };
}

export async function handleCompareSalesPeriods(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  const canView =
    hasPermission(ctx.user, 'EXEC_DASHBOARD', 'view') ||
    hasPermission(ctx.user, 'BI_PERCENTAGES', 'view') ||
    hasPermission(ctx.user, 'BI_MIS_REPORTS', 'view');
  if (!canView) return denied('EXEC_DASHBOARD', 'view');

  const schema = z.object({
    currentStart: z.string().optional(),
    currentEnd: z.string().optional(),
    previousStart: z.string().optional(),
    previousEnd: z.string().optional(),
  });
  const args = schema.parse(rawArgs || {});

  const currDefault = getMonthRange(0);
  const prevDefault = getMonthRange(-1);
  const currStart = args.currentStart || currDefault.startDate;
  const currEnd = args.currentEnd || currDefault.endDate;
  const prevStart = args.previousStart || prevDefault.startDate;
  const prevEnd = args.previousEnd || prevDefault.endDate;

  const cIds = ctx.user.allowedCompanyIds;

  const sumPeriod = async (start: string, end: string) => {
    const res = await query<{ invoice_count: number; total_inr: number; taxable_inr: number; qty_mt: number }>(
      `SELECT COUNT(*)::int AS invoice_count,
              COALESCE(SUM(total_invoice_inr), 0)::double precision AS total_inr,
              COALESCE(SUM(taxable_value_inr), 0)::double precision AS taxable_inr,
              COALESCE(SUM(COALESCE(net_weight_mt, billed_qty_mt)), 0)::double precision AS qty_mt
       FROM sales_invoices
       WHERE company_id = ANY($1::text[]) AND COALESCE(is_deleted, 0) = 0
         AND invoice_date >= $2 AND invoice_date <= $3`,
      [cIds, start, end]
    );
    return res.rows[0] || { invoice_count: 0, total_inr: 0, taxable_inr: 0, qty_mt: 0 };
  };

  const [currentTotals, previousTotals, customerBreakdownRes, productBreakdownRes] = await Promise.all([
    sumPeriod(currStart, currEnd),
    sumPeriod(prevStart, prevEnd),
    query<{ customer_name: string; current_inr: number; previous_inr: number }>(
      `SELECT COALESCE(NULLIF(si.party_name,''), cu.name, 'Unknown Customer') AS customer_name,
              COALESCE(SUM(CASE WHEN si.invoice_date >= $1 AND si.invoice_date <= $2 THEN si.total_invoice_inr ELSE 0 END), 0)::double precision AS current_inr,
              COALESCE(SUM(CASE WHEN si.invoice_date >= $3 AND si.invoice_date <= $4 THEN si.total_invoice_inr ELSE 0 END), 0)::double precision AS previous_inr
       FROM sales_invoices si
       LEFT JOIN customers cu ON cu.id = si.customer_id
       WHERE si.company_id = ANY($5::text[]) AND COALESCE(si.is_deleted, 0) = 0
         AND ((si.invoice_date >= $1 AND si.invoice_date <= $2) OR (si.invoice_date >= $3 AND si.invoice_date <= $4))
       GROUP BY customer_name`,
      [currStart, currEnd, prevStart, prevEnd, cIds]
    ),
    query<{ product_name: string; current_inr: number; previous_inr: number }>(
      `SELECT COALESCE(NULLIF(si.quality_name,''), p.name, 'Unknown Product') AS product_name,
              COALESCE(SUM(CASE WHEN si.invoice_date >= $1 AND si.invoice_date <= $2 THEN si.total_invoice_inr ELSE 0 END), 0)::double precision AS current_inr,
              COALESCE(SUM(CASE WHEN si.invoice_date >= $3 AND si.invoice_date <= $4 THEN si.total_invoice_inr ELSE 0 END), 0)::double precision AS previous_inr
       FROM sales_invoices si
       LEFT JOIN products p ON p.id = si.product_id
       WHERE si.company_id = ANY($5::text[]) AND COALESCE(si.is_deleted, 0) = 0
         AND ((si.invoice_date >= $1 AND si.invoice_date <= $2) OR (si.invoice_date >= $3 AND si.invoice_date <= $4))
       GROUP BY product_name`,
      [currStart, currEnd, prevStart, prevEnd, cIds]
    ),
  ]);

  const diffInr = roundDecimal(currentTotals.total_inr - previousTotals.total_inr, 2);
  const pctChange = safePercentage(diffInr, previousTotals.total_inr);
  const customerBreakdown = customerBreakdownRes.rows;

  const customerDeltas = customerBreakdown
    .map((r) => ({
      name: r.customer_name,
      currentInr: roundDecimal(r.current_inr, 2),
      previousInr: roundDecimal(r.previous_inr, 2),
      deltaInr: roundDecimal(r.current_inr - r.previous_inr, 2),
    }))
    .sort((a, b) => a.deltaInr - b.deltaInr);

  const productBreakdown = productBreakdownRes.rows;

  const productDeltas = productBreakdown
    .map((r) => ({
      name: r.product_name,
      currentInr: roundDecimal(r.current_inr, 2),
      previousInr: roundDecimal(r.previous_inr, 2),
      deltaInr: roundDecimal(r.current_inr - r.previous_inr, 2),
    }))
    .sort((a, b) => a.deltaInr - b.deltaInr);

  const card: CopilotCard = {
    id: `cmp-sales-${Date.now()}`,
    type: 'comparison',
    title: 'Sales Period Comparison (INR, Asia/Kolkata)',
    subtitle: `${currStart}..${currEnd} vs ${prevStart}..${prevEnd}`,
    badge: pctChange !== null ? `${pctChange >= 0 ? '+' : ''}${pctChange.toFixed(1)}%` : 'No prior base',
    tone: diffInr < 0 ? 'warning' : 'success',
    route: '/executive/dashboard',
    routeLabel: 'Open Executive Dashboard',
    fields: [
      { label: `Current (${currDefault.label})`, value: `${formatInr(currentTotals.total_inr)} (${currentTotals.invoice_count} inv, ${currentTotals.qty_mt.toFixed(2)} MT)` },
      { label: `Previous (${prevDefault.label})`, value: `${formatInr(previousTotals.total_inr)} (${previousTotals.invoice_count} inv, ${previousTotals.qty_mt.toFixed(2)} MT)` },
      { label: 'Net Variance', value: `${diffInr >= 0 ? '+' : ''}${formatInr(diffInr)}` },
    ],
    columns: ['Customer', 'Current', 'Previous', 'Delta'],
    rows: customerDeltas.slice(0, 6).map((c) => ({
      Customer: c.name,
      Current: formatInr(c.currentInr),
      Previous: formatInr(c.previousInr),
      Delta: `${c.deltaInr >= 0 ? '+' : ''}${formatInr(c.deltaInr)}`,
    })),
  };

  return {
    ok: true,
    summary: `Sales for ${currStart} to ${currEnd} are ${formatInr(currentTotals.total_inr)} (${currentTotals.invoice_count} invoices) vs ${formatInr(previousTotals.total_inr)} (${previousTotals.invoice_count} invoices) in ${prevStart} to ${prevEnd} (delta ${formatInr(diffInr)}${pctChange !== null ? `, ${pctChange.toFixed(1)}%` : ''}).`,
    data: {
      currency: 'INR',
      timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
      currentPeriod: { start: currStart, end: currEnd, ...currentTotals },
      previousPeriod: { start: prevStart, end: prevEnd, ...previousTotals },
      diffInr,
      pctChange,
      topCustomerContributors: customerDeltas.slice(0, 8),
      topProductContributors: productDeltas.slice(0, 8),
    },
    cards: [card],
    links: [
      { label: 'Executive Dashboard', route: '/executive/dashboard' },
      { label: 'MIS Reports Studio', route: '/analytics/mis-reports' },
    ],
  };
}

export async function handleRunMisReport(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasPermission(ctx.user, 'BI_MIS_REPORTS', 'view')) {
    return denied('BI_MIS_REPORTS', 'view');
  }
  const schema = z.object({
    reportQuery: z.string().min(1),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    exportFormat: z.enum(['none', 'pdf', 'csv']).optional(),
  });
  const args = schema.parse(rawArgs);
  const q = args.reportQuery.trim().toLowerCase();

  let matched = ALL_50_MIS_REPORTS.find((r) => r.code.toLowerCase() === q);
  if (!matched) {
    matched = ALL_50_MIS_REPORTS.find((r) => r.name.toLowerCase().includes(q) || q.includes(r.name.toLowerCase()));
  }
  if (!matched && q.includes('monthly') && q.includes('sales')) {
    matched = ALL_50_MIS_REPORTS.find((r) => r.code === 'R172');
  }
  if (!matched) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      error: `No MIS report matched "${args.reportQuery}".`,
      summary: `I could not find an MIS report matching "${args.reportQuery}".`,
    };
  }

  const companyId = ctx.user.default_company_id || ctx.user.allowedCompanyIds[0] || 'comp-bjcl';
  const millId = ctx.user.default_mill_id || ctx.user.allowedMillIds[0] || 'mill-bally';

  const result = await generateMisReport(matched.code, {
    companyIds: ctx.user.allowedCompanyIds,
    millIds: ctx.user.allowedMillIds,
    startDate: args.startDate,
    endDate: args.endDate,
  });

  const files: GeneratedFileMeta[] = [];
  const format = args.exportFormat || 'pdf';
  if (format === 'pdf') {
    if (!hasPermission(ctx.user, 'BI_MIS_REPORTS', 'export_pdf') && !hasPermission(ctx.user, 'BI_MIS_REPORTS', 'print')) {
      return denied('BI_MIS_REPORTS', 'export_pdf');
    }
    files.push(await saveMisReportPdfForUser(result, ctx.user, companyId, millId));
  } else if (format === 'csv') {
    if (!hasPermission(ctx.user, 'BI_MIS_REPORTS', 'export_csv')) {
      return denied('BI_MIS_REPORTS', 'export_csv');
    }
    files.push(await saveMisReportCsvForUser(result, ctx.user, companyId, millId));
  }

  const displayCols = result.columns.slice(0, 6);
  const formattedRows = result.rows.slice(0, 10).map((row) => {
    const obj: Record<string, unknown> = {};
    for (const col of displayCols) {
      obj[col.label] = row[col.key];
    }
    return obj;
  });

  const card: CopilotCard = {
    id: `mis-${result.meta.code}-${Date.now()}`,
    type: 'report',
    title: `${result.meta.code}: ${result.meta.name}`,
    subtitle: `${result.rows.length} rows · Filters: ${args.startDate || 'All dates'} to ${args.endDate || 'Present'}`,
    badge: result.meta.category,
    route: '/analytics/mis-reports',
    routeLabel: 'Open in MIS Studio',
    fields: Object.entries(result.totals || {}).slice(0, 4).map(([k, v]) => ({ label: k, value: Number(v).toLocaleString('en-IN') })),
    columns: displayCols.map((c) => c.label),
    rows: formattedRows,
    files: files.length ? files : undefined,
  };

  return {
    ok: true,
    summary: `Prepared ${result.meta.code} (${result.meta.name}) with ${result.rows.length} row(s)${files.length ? ` and ${format.toUpperCase()} export ready` : ''}.`,
    data: {
      code: result.meta.code,
      name: result.meta.name,
      totals: result.totals,
      rowCount: result.rows.length,
      previewRows: result.rows.slice(0, 10),
    },
    cards: [card],
    files,
    links: [{ label: '50 MIS Reports Studio', route: '/analytics/mis-reports' }],
  };
}

export async function handleGetExecutiveKpis(
  _rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasPermission(ctx.user, 'EXEC_DASHBOARD', 'view')) {
    return denied('EXEC_DASHBOARD', 'view');
  }
  const scope = { companyIds: ctx.user.allowedCompanyIds, millIds: ctx.user.allowedMillIds };
  const dashboard = await computeExecutiveDashboard(scope);
  const forecasts = hasPermission(ctx.user, 'EXEC_FORECAST', 'view') ? await computeStatisticalForecasts(scope) : null;
  return {
    ok: true,
    summary: 'Loaded executive KPIs scoped to your authorized companies and mills.',
    data: { dashboard, forecasts },
    links: [{ label: 'Executive Dashboard', route: '/executive/dashboard' }],
  };
}

export async function handleGetJuteSmartStatus(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasPermission(ctx.user, 'GOV_JUTE_SMART', 'view') && !hasPermission(ctx.user, 'TRADE_GOVT', 'view')) {
    return denied('GOV_JUTE_SMART', 'view');
  }
  const schema = z.object({ limit: z.number().int().min(1).max(30).optional() });
  const args = schema.parse(rawArgs || {});
  const cIds = ctx.user.allowedCompanyIds;

  const rowsRes = await query<Record<string, unknown>>(
    `SELECT g.id, g.document_number, g.jco_indent_number, g.agency_name, g.order_date,
            g.allocated_bales, g.dispatched_bales, g.pdlsc_status, g.status, p.name AS product_name
     FROM government_orders g
     LEFT JOIN products p ON p.id = g.product_id
     WHERE g.company_id = ANY($1::text[]) AND COALESCE(g.is_deleted, 0) = 0
     ORDER BY g.order_date DESC LIMIT $2`,
    [cIds, args.limit ?? 15]
  );
  const rows = rowsRes.rows;

  return {
    ok: true,
    summary: `Found ${rows.length} government PCSO order(s) in your authorized scope.`,
    data: { count: rows.length, rows },
    links: [{ label: 'Govt PCSO & 2026 PDLSC Desk', route: '/trade/jute-smart' }],
  };
}

export async function handleGetDocumentFlow(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  const canView =
    hasPermission(ctx.user, 'CONTRACTS_SALES', 'view') ||
    hasPermission(ctx.user, 'CONTRACTS_ORDERS', 'view') ||
    hasPermission(ctx.user, 'LOG_DISPATCHES', 'view') ||
    hasAnyInvoiceView(ctx.user);
  if (!canView) return denied('CONTRACTS_ORDERS', 'view');

  const schema = z.object({ documentNumber: z.string().min(1) });
  const args = schema.parse(rawArgs);
  const cIds = ctx.user.allowedCompanyIds;
  const docNo = args.documentNumber.trim();

  let contractId: string | null = null;
  const scRes = await query<{ id: string; company_id: string }>(`SELECT id, company_id FROM sales_contracts WHERE document_number = $1`, [docNo]);
  if (scRes.rows[0]) contractId = scRes.rows[0].id;
  if (!contractId) {
    const soRes = await query<{ contract_id: string | null; company_id: string }>(`SELECT contract_id, company_id FROM sales_orders WHERE document_number = $1`, [docNo]);
    if (soRes.rows[0]) contractId = soRes.rows[0].contract_id;
  }
  if (!contractId) {
    const invRes = await query<{ contract_id: string | null; company_id: string }>(`SELECT contract_id, company_id FROM sales_invoices WHERE document_number = $1 AND COALESCE(is_deleted,0)=0`, [docNo]);
    if (invRes.rows[0]) contractId = invRes.rows[0].contract_id;
  }

  if (!contractId) {
    return { ok: false, code: 'NOT_FOUND', error: `No linked contract flow found for document ${docNo}.`, summary: `No contract document flow found for ${docNo}.` };
  }
  const contractRes = await query<Record<string, unknown>>(`SELECT * FROM sales_contracts WHERE id = $1`, [contractId]);
  const contract = contractRes.rows[0];
  if (!contract || !cIds.includes(String(contract.company_id))) {
    return denied('CONTRACTS_SALES', 'view');
  }
  const [ordersRes, invoicesRes] = await Promise.all([
    query(`SELECT document_number, order_date, ordered_qty_mt, status FROM sales_orders WHERE contract_id = $1`, [contractId]),
    query(`SELECT document_number, invoice_date, total_invoice_inr, status FROM sales_invoices WHERE contract_id = $1 AND COALESCE(is_deleted,0)=0`, [contractId]),
  ]);
  const orders = ordersRes.rows;
  const invoices = invoicesRes.rows;

  return {
    ok: true,
    summary: `Loaded document flow for ${docNo} under contract ${String(contract.document_number)} (${orders.length} order(s), ${invoices.length} invoice(s)).`,
    data: { contract, orders, invoices },
    links: [{ label: 'Sales Contracts', route: '/contracts/sales-contracts' }],
  };
}

// =========================================================================
// TWO-PHASE MUTATION PROPOSALS & DETERMINISTIC CONFIRMATION EXECUTOR
// =========================================================================

function formatProposalView(row: Record<string, unknown>): CopilotProposalView {
  return {
    proposalId: String(row.id),
    actionType: String(row.action_type),
    moduleCode: String(row.module_code),
    title: String(row.title),
    summary: String(row.summary),
    status: String(row.status) as CopilotProposalView['status'],
    expiresAt: String(row.expires_at),
    preview: JSON.parse(String(row.preview_json || '{}')) as Record<string, unknown>,
    result: row.executed_result_json ? (JSON.parse(String(row.executed_result_json)) as CopilotProposalView['result']) : undefined,
  };
}

export async function handleProposeCreateInvoiceFromOrder(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasAnyInvoiceAdd(ctx.user)) {
    return denied('VELORA_TAX_INVOICE', 'add');
  }

  const schema = z.object({
    salesOrderId: z.string().optional(),
    orderNo: z.string().optional(),
    quantityMt: z.number().positive().optional(),
    packingQty: z.number().nonnegative().optional(),
    noOfUnit: z.number().nonnegative().optional(),
    unitName: z.string().optional(),
    packingUnit: z.string().optional(),
    rateBasis: z.string().optional(),
    rateUom: z.string().optional(),
    invoiceDate: z.string().optional(),
    remarks: z.string().max(400).optional(),
  });
  const args = schema.parse(rawArgs || {});
  const cIds = ctx.user.allowedCompanyIds;

  let orderRow: Record<string, unknown> | undefined;
  if (args.salesOrderId) {
    orderRow = (await query<Record<string, unknown>>(`SELECT * FROM sales_orders WHERE id = $1`, [args.salesOrderId])).rows[0];
  } else if (args.orderNo) {
    orderRow = (await query<Record<string, unknown>>(`SELECT * FROM sales_orders WHERE LOWER(document_number) = LOWER($1)`, [args.orderNo.trim()])).rows[0];
    if (!orderRow) {
      const fuzzyRes = await query<Record<string, unknown>>(
        `SELECT id, document_number, order_date, ordered_qty_mt, status, customer_id
         FROM sales_orders WHERE company_id = ANY($1::text[]) AND LOWER(document_number) LIKE LOWER($2) LIMIT 5`,
        [cIds, `%${args.orderNo.trim()}%`]
      );
      const fuzzy = fuzzyRes.rows;
      if (fuzzy.length === 1) {
        orderRow = (await query<Record<string, unknown>>(`SELECT * FROM sales_orders WHERE id = $1`, [String(fuzzy[0].id)])).rows[0];
      } else if (fuzzy.length > 1) {
        return {
          ok: true,
          code: 'AMBIGUOUS_ORDER',
          summary: `Multiple sales orders matched "${args.orderNo}". Please select one:`,
          cards: [
            {
              id: `so-choices-${Date.now()}`,
              type: 'choices',
              title: 'Select Sales Order',
              tone: 'info',
              choices: fuzzy.map((o, idx) => ({
                id: String(o.id),
                label: `${idx + 1}. ${String(o.document_number)}`,
                meta: `${String(o.order_date)} · ${Number(o.ordered_qty_mt)} MT · ${String(o.status)}`,
                followUpPrompt: `Create an invoice from sales order ${String(o.document_number)} (ID ${String(o.id)})`,
              })),
            },
          ],
        };
      }
    }
  } else {
    return {
      ok: false,
      code: 'MISSING_INPUT',
      error: 'Please provide a Sales Order ID or Order Number.',
      summary: 'Which Sales Order number should I use to prepare the invoice preview?',
    };
  }

  if (!orderRow) {
    return { ok: false, code: 'NOT_FOUND', error: 'Sales Order not found.', summary: 'I could not find that Sales Order.' };
  }

  const companyId = String(orderRow.company_id);
  const millId = String(orderRow.mill_id);
  if (!cIds.includes(companyId)) {
    return denied('VELORA_TAX_INVOICE', 'add');
  }

  if (['Cancelled', 'On Hold'].includes(String(orderRow.status))) {
    return {
      ok: false,
      code: 'INELIGIBLE_ORDER',
      error: `Sales Order ${String(orderRow.document_number)} is "${String(orderRow.status)}" and cannot be invoiced.`,
      summary: `Sales Order ${String(orderRow.document_number)} has status "${String(orderRow.status)}", so an invoice cannot be created.`,
    };
  }
  if (String(orderRow.credit_check_status) === 'Blocked') {
    return {
      ok: false,
      code: 'CREDIT_BLOCKED',
      error: `Sales Order ${String(orderRow.document_number)} is credit-blocked.`,
      summary: `Sales Order ${String(orderRow.document_number)} is blocked on credit check and requires credit override before invoicing.`,
    };
  }

  const invAggRes = await query<{ cnt: number; invoiced_mt: number }>(
    `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(COALESCE(billed_qty_mt, net_weight_mt)), 0)::double precision AS invoiced_mt
     FROM sales_invoices WHERE sales_order_id = $1 AND COALESCE(is_deleted, 0) = 0`,
    [String(orderRow.id)]
  );
  const invAgg = invAggRes.rows[0] || { cnt: 0, invoiced_mt: 0 };

  const orderedMt = Number(orderRow.ordered_qty_mt || 0);
  const alreadyInvoicedMt = roundDecimal(Number(invAgg.invoiced_mt || 0), 3);
  const remainingMt = roundDecimal(Math.max(0, orderedMt - alreadyInvoicedMt), 3);

  if (remainingMt <= 0.0001) {
    return {
      ok: false,
      code: 'ALREADY_INVOICED',
      error: `Sales Order ${String(orderRow.document_number)} is already fully invoiced (${alreadyInvoicedMt.toFixed(3)} / ${orderedMt.toFixed(3)} MT).`,
      summary: `Sales Order ${String(orderRow.document_number)} has 0.000 MT remaining to invoice (${alreadyInvoicedMt.toFixed(3)} MT already invoiced across ${invAgg.cnt} invoice(s)).`,
    };
  }

  const requestedMt = roundDecimal(args.quantityMt ?? remainingMt, 3);
  if (requestedMt > remainingMt + 0.001) {
    return {
      ok: false,
      code: 'EXCEEDS_REMAINING',
      error: `Requested quantity (${requestedMt.toFixed(3)} MT) exceeds remaining eligible quantity (${remainingMt.toFixed(3)} MT).`,
      summary: `Requested ${requestedMt.toFixed(3)} MT exceeds the remaining ${remainingMt.toFixed(3)} MT available on ${String(orderRow.document_number)}.`,
    };
  }

  const [companyRes, customerRes, productRes, contractRes] = await Promise.all([
    query<Record<string, unknown>>(`SELECT * FROM companies WHERE id = $1`, [companyId]),
    query<Record<string, unknown>>(`SELECT * FROM customers WHERE id = $1`, [String(orderRow.customer_id)]),
    query<Record<string, unknown>>(`SELECT * FROM products WHERE id = $1`, [String(orderRow.product_id)]),
    orderRow.contract_id
      ? query<Record<string, unknown>>(`SELECT * FROM sales_contracts WHERE id = $1`, [String(orderRow.contract_id)])
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]);
  const company = companyRes.rows[0] || {};
  const customer = customerRes.rows[0] || {};
  const product = productRes.rows[0] || {};
  const contract = contractRes.rows[0];

  const orderType = String(orderRow.order_type || 'Direct Order');
  const saleChannel =
    orderType === 'Export Order' ? 'Export' : orderType === 'Government Release' ? 'Government' : 'Domestic';
  const prefix = saleChannel === 'Export' ? 'EXP/26-27/' : saleChannel === 'Government' ? 'JC/26-27/' : 'GH/26-27/';
  const projectedDocNo = await nextSequentialCode('sales_invoices', 'document_number', prefix, 4);

  const invoiceDate = args.invoiceDate || getTodayIST();
  const ratePerMt = Number(orderRow.rate_per_mt || product.standard_rate_inr || 0);
  const packingQty = args.packingQty ?? 0;
  const noOfUnit = args.noOfUnit ?? Number(orderRow.secondary_qty || 0);
  const unitName = args.unitName || String(orderRow.secondary_uom || 'Bales');
  const packingUnit = args.packingUnit || 'Meter';

  const rateBasis = args.rateBasis ? normalizeRateBasis(args.rateBasis) : normalizeRateBasis(customer?.rate_basis);
  const valuation = computeTaxInvoiceMaterialValuation({
    rateBasis,
    customerRateBasis: customer?.rate_basis,
    rateUom: args.rateUom,
    packingQty,
    packingUnit,
    noOfUnit,
    unitName,
    quantityMyp: packingQty > 0 ? roundDecimal(packingQty * noOfUnit, 3) : requestedMt,
    netWeightMt: requestedMt,
    pShtMt: 0,
    rateValue: ratePerMt,
    rateTypePct: 100,
    saleChannel,
  });
  const materialValue = valuation.materialValue;
  const discountPct = Number(contract?.discount_pct || 0);
  const discountAmount = roundDecimal(materialValue * (discountPct / 100), 2);
  const brandingCharge = saleChannel === 'Government' ? 50 : 0;
  const taxableValue = roundDecimal(materialValue - discountAmount + brandingCharge, 2);

  const gstPct = saleChannel === 'Export' ? 0 : Number(product.gst_rate_pct ?? 5);
  const companyState = String(company?.state || 'West Bengal').toLowerCase();
  const buyerState = String(customer?.state || '').toLowerCase();
  const buyerStateCode = String(customer?.gst_state_code || '');
  const isIntraState = saleChannel !== 'Export' && (buyerState === companyState || buyerStateCode === '19');

  const cgstPct = isIntraState ? roundDecimal(gstPct / 2, 2) : 0;
  const sgstPct = isIntraState ? roundDecimal(gstPct / 2, 2) : 0;
  const igstPct = saleChannel === 'Export' || isIntraState ? 0 : gstPct;

  const cgstInr = roundDecimal(taxableValue * (cgstPct / 100), 2);
  const sgstInr = roundDecimal(taxableValue * (sgstPct / 100), 2);
  const igstInr = roundDecimal(taxableValue * (igstPct / 100), 2);

  const applyTcs = Number(customer?.is_above_50l || 0) === 1 || String(customer?.tds_tcs_flag || '') === 'TCS';
  const tcsAmount = applyTcs && saleChannel !== 'Export' ? roundDecimal(taxableValue * 0.001, 2) : 0;
  const totalInvoiceInr = roundDecimal(taxableValue + cgstInr + sgstInr + igstInr + tcsAmount, 2);

  const preview: Record<string, unknown> = {
    salesOrderNo: String(orderRow.document_number),
    customerName: String(customer?.name || ''),
    customerGstin: String(customer?.gstin || '—'),
    customerState: `${String(customer?.state || '—')} (${buyerStateCode || '—'})`,
    productName: String(product?.name || ''),
    hsnCode: String(product?.hsn_code || '63051040'),
    saleChannel,
    projectedInvoiceNo: projectedDocNo,
    invoiceDate,
    orderedQtyMt: orderedMt,
    alreadyInvoicedMt,
    invoiceQtyMt: requestedMt,
    remainingAfterMt: roundDecimal(remainingMt - requestedMt, 3),
    ratePerMt,
    materialValue,
    discountAmount,
    brandingCharge,
    taxableValue,
    cgstInr,
    sgstInr,
    igstInr,
    tcsAmount,
    totalInvoiceInr,
    taxType: saleChannel === 'Export' ? 'Zero-Rated Export' : isIntraState ? `Intra-State CGST ${cgstPct}% + SGST ${sgstPct}%` : `Inter-State IGST ${igstPct}%`,
  };

  const payload = {
    salesOrderId: String(orderRow.id),
    companyId,
    millId,
    financialYearId: String(orderRow.financial_year_id || 'fy-2627'),
    saleChannel,
    prefix,
    invoiceDate,
    quantityMt: requestedMt,
    packingQty,
    packingUnit,
    noOfUnit,
    unitName,
    rateBasis,
    rateUom: valuation.effectiveRateUom,
    ratePerMt,
    materialValue,
    discountAmount,
    brandingCharge,
    taxableValue,
    cgstPct,
    sgstPct,
    igstPct,
    cgstInr,
    sgstInr,
    igstInr,
    tcsAmount,
    totalInvoiceInr,
    remarks: args.remarks || `Created via Velora Copilot from Sales Order ${String(orderRow.document_number)}`,
  };

  const snapshot = {
    orderStatus: String(orderRow.status),
    orderedQtyMt: orderedMt,
    alreadyInvoicedMt,
    creditCheckStatus: String(orderRow.credit_check_status),
    orderUpdatedAt: String(orderRow.updated_at || ''),
    existingInvoiceCount: invAgg.cnt,
  };

  const proposalId = `prop-${crypto.randomUUID()}`;
  const idempotencyKey = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const title = `Create Tax Invoice from ${String(orderRow.document_number)}`;
  const summary = `Prepare ${saleChannel} Tax Invoice for ${String(customer?.name)} (${requestedMt.toFixed(3)} MT @ ${formatInr(ratePerMt)}/MT) = ${formatInr(totalInvoiceInr)}`;

  const insPropRes = await query<Record<string, unknown>>(
    `INSERT INTO copilot_action_proposals (
      id, conversation_id, user_id, company_id, mill_id, action_type, module_code, permission_action,
      title, summary, target_entity_type, target_entity_id, payload_json, preview_json, snapshot_json,
      status, idempotency_key, expires_at, created_at
    ) VALUES ($1, $2, $3, $4, $5, 'create_invoice_from_order', 'VELORA_TAX_INVOICE', 'add', $6, $7, 'sales_orders', $8, $9, $10, $11, 'pending', $12, $13, CURRENT_TIMESTAMP)
    RETURNING *`,
    [
      proposalId,
      ctx.conversationId,
      ctx.user.id,
      companyId,
      millId,
      title,
      summary,
      String(orderRow.id),
      JSON.stringify(payload),
      JSON.stringify(preview),
      JSON.stringify(snapshot),
      idempotencyKey,
      expiresAt,
    ]
  );

  const proposal = formatProposalView(insPropRes.rows[0]);

  const card: CopilotCard = {
    id: `card-${proposalId}`,
    type: 'proposal',
    title,
    subtitle: `${String(customer?.name)} · ${requestedMt.toFixed(3)} MT · ${preview.taxType}`,
    badge: 'Confirmation Required',
    tone: 'warning',
    route: '/velora/tax-invoice',
    routeLabel: 'Tax Invoice Entry',
    fields: [
      { label: 'Sales Order', value: String(orderRow.document_number) },
      { label: 'Quantity', value: `${requestedMt.toFixed(3)} MT (Remaining ${remainingMt.toFixed(3)} MT)` },
      { label: 'Taxable Value', value: formatInr(taxableValue) },
      { label: 'GST + TCS', value: formatInr(cgstInr + sgstInr + igstInr + tcsAmount) },
      { label: 'Invoice Total', value: formatInr(totalInvoiceInr) },
    ],
    proposal,
  };

  return {
    ok: true,
    summary: `Preview ready: ${summary}. Please confirm below to save the invoice and generate its PDF.`,
    data: { proposal },
    proposal,
    cards: [card],
  };
}

export async function handleProposeWeighbridgeReading(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasPermission(ctx.user, 'LOG_WEIGHBRIDGE', 'add')) {
    return denied('LOG_WEIGHBRIDGE', 'add');
  }
  const schema = z.object({
    vehicleNumber: z.string().min(3),
    grossWeightKg: z.number().positive(),
    tareWeightKg: z.number().nonnegative(),
    standardWeightKg: z.number().nonnegative().optional(),
    tolerancePct: z.number().positive().max(10).optional(),
    dispatchId: z.string().optional(),
  });
  const args = schema.parse(rawArgs);
  if (args.tareWeightKg > args.grossWeightKg) {
    return {
      ok: false,
      code: 'INVALID_WEIGHTS',
      error: 'Tare weight cannot exceed gross weight.',
      summary: 'Tare weight cannot exceed gross weight.',
    };
  }

  const companyId = ctx.user.default_company_id || ctx.user.allowedCompanyIds[0] || 'comp-bjcl';
  const millId = ctx.user.default_mill_id || ctx.user.allowedMillIds[0] || 'mill-bally';
  const net = roundDecimal(args.grossWeightKg - args.tareWeightKg, 2);
  const std = roundDecimal(args.standardWeightKg ?? net, 2);
  const varianceKg = roundDecimal(net - std, 2);
  const variancePct = safePercentage(varianceKg, std) ?? 0;
  const tolPct = args.tolerancePct ?? 1.5;
  const withinTol = Math.abs(variancePct) <= tolPct ? 1 : 0;

  const proposalId = `prop-${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const preview = {
    vehicleNumber: args.vehicleNumber.toUpperCase(),
    grossWeightKg: args.grossWeightKg,
    tareWeightKg: args.tareWeightKg,
    netWeightKg: net,
    standardWeightKg: std,
    varianceKg,
    variancePct: roundDecimal(variancePct, 2),
    withinTolerance: withinTol === 1,
    tolerancePct: tolPct,
  };
  const payload = { ...preview, dispatchId: args.dispatchId || null, companyId, millId };

  const insPropRes = await query<Record<string, unknown>>(
    `INSERT INTO copilot_action_proposals (
      id, conversation_id, user_id, company_id, mill_id, action_type, module_code, permission_action,
      title, summary, target_entity_type, target_entity_id, payload_json, preview_json, snapshot_json,
      status, idempotency_key, expires_at, created_at
    ) VALUES ($1, $2, $3, $4, $5, 'create_weighbridge_reading', 'LOG_WEIGHBRIDGE', 'add', $6, $7, 'weighbridge_records', NULL, $8, $9, '{}', 'pending', $10, $11, CURRENT_TIMESTAMP)
    RETURNING *`,
    [
      proposalId,
      ctx.conversationId,
      ctx.user.id,
      companyId,
      millId,
      `Record Weighbridge Entry (${preview.vehicleNumber})`,
      `Vehicle ${preview.vehicleNumber}: Net ${net.toLocaleString('en-IN')} kg (${withinTol ? 'Within Tolerance' : 'Variance Alert'})`,
      JSON.stringify(payload),
      JSON.stringify(preview),
      crypto.randomUUID(),
      expiresAt,
    ]
  );

  const proposal = formatProposalView(insPropRes.rows[0]);
  return {
    ok: true,
    summary: `Weighbridge reading preview prepared for ${preview.vehicleNumber} (Net ${net} kg). Please confirm to save.`,
    data: { proposal },
    proposal,
    cards: [
      {
        id: `card-${proposalId}`,
        type: 'proposal',
        title: `Record Weighbridge: ${preview.vehicleNumber}`,
        badge: withinTol ? 'Within Tolerance' : 'Variance Alert',
        tone: withinTol ? 'warning' : 'danger',
        fields: [
          { label: 'Gross / Tare', value: `${args.grossWeightKg} / ${args.tareWeightKg} kg` },
          { label: 'Net Weight', value: `${net} kg` },
          { label: 'Variance', value: `${varianceKg} kg (${roundDecimal(variancePct, 2)}%)` },
        ],
        proposal,
      },
    ],
  };
}

export async function handleProposeDecideApproval(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  const schema = z.object({
    approvalId: z.string().optional(),
    documentNumber: z.string().optional(),
    decision: z.enum(['Approved', 'Rejected']),
    remarks: z.string().max(300).optional(),
  });
  const args = schema.parse(rawArgs);
  const permAction = args.decision === 'Approved' ? 'approve' : 'reject';
  if (!hasPermission(ctx.user, 'BI_WORKFLOWS', permAction)) {
    return denied('BI_WORKFLOWS', permAction);
  }

  const cIds = ctx.user.allowedCompanyIds;
  let appr: Record<string, unknown> | undefined;
  if (args.approvalId) {
    appr = (await query<Record<string, unknown>>(`SELECT * FROM approval_requests WHERE id = $1`, [args.approvalId])).rows[0];
  } else if (args.documentNumber) {
    appr = (
      await query<Record<string, unknown>>(
        `SELECT * FROM approval_requests WHERE company_id = ANY($1::text[]) AND LOWER(document_number) = LOWER($2) AND status IN ('Pending Approval', 'Escalated') LIMIT 1`,
        [cIds, args.documentNumber.trim()]
      )
    ).rows[0];
  }
  if (!appr || !cIds.includes(String(appr.company_id))) {
    return { ok: false, code: 'NOT_FOUND', error: 'Pending approval request not found in your scope.', summary: 'No matching pending approval request found.' };
  }
  if (!['Pending Approval', 'Escalated'].includes(String(appr.status))) {
    return { ok: false, code: 'ALREADY_DECIDED', error: `Approval ${String(appr.document_number)} is already ${String(appr.status)}.`, summary: `This approval is already ${String(appr.status)}.` };
  }

  const proposalId = `prop-${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const companyId = String(appr.company_id);
  const millId = String(appr.mill_id || ctx.user.default_mill_id || 'mill-bally');
  const preview = {
    approvalId: String(appr.id),
    documentNumber: String(appr.document_number),
    title: String(appr.title),
    decision: args.decision,
    amountInr: Number(appr.amount_inr || 0),
    remarks: args.remarks || `${args.decision} via Velora Copilot`,
  };
  const snapshot = { status: String(appr.status), currentLevel: Number(appr.current_level) };

  const insPropRes = await query<Record<string, unknown>>(
    `INSERT INTO copilot_action_proposals (
      id, conversation_id, user_id, company_id, mill_id, action_type, module_code, permission_action,
      title, summary, target_entity_type, target_entity_id, payload_json, preview_json, snapshot_json,
      status, idempotency_key, expires_at, created_at
    ) VALUES ($1, $2, $3, $4, $5, 'decide_approval_request', 'BI_WORKFLOWS', $6, $7, $8, 'approval_requests', $9, $10, $11, $12, 'pending', $13, $14, CURRENT_TIMESTAMP)
    RETURNING *`,
    [
      proposalId,
      ctx.conversationId,
      ctx.user.id,
      companyId,
      millId,
      permAction,
      `${args.decision === 'Approved' ? 'Approve' : 'Reject'} ${String(appr.document_number)}`,
      `${args.decision} "${String(appr.title)}" (${formatInr(appr.amount_inr)})`,
      String(appr.id),
      JSON.stringify(preview),
      JSON.stringify(preview),
      JSON.stringify(snapshot),
      crypto.randomUUID(),
      expiresAt,
    ]
  );

  const proposal = formatProposalView(insPropRes.rows[0]);
  return {
    ok: true,
    summary: `Preview ready to ${args.decision.toLowerCase()} ${String(appr.document_number)}. Confirm to record this decision.`,
    data: { proposal },
    proposal,
    cards: [
      {
        id: `card-${proposalId}`,
        type: 'proposal',
        title: proposal.title,
        badge: 'Confirmation Required',
        tone: 'warning',
        fields: [
          { label: 'Document', value: String(appr.document_number) },
          { label: 'Decision', value: args.decision },
          { label: 'Amount', value: formatInr(appr.amount_inr) },
          { label: 'Remarks', value: preview.remarks },
        ],
        proposal,
      },
    ],
  };
}

export async function handleProposeDeleteInvoice(
  rawArgs: unknown,
  ctx: CopilotToolContext
): Promise<CopilotToolResult> {
  if (!hasAnyInvoiceDelete(ctx.user)) {
    return denied('VELORA_TAX_INVOICE', 'delete');
  }
  const schema = z.object({ invoiceId: z.string().optional(), invoiceNo: z.string().optional(), reason: z.string().min(3).max(200) });
  const args = schema.parse(rawArgs);
  const cIds = ctx.user.allowedCompanyIds;

  const inv = args.invoiceId
    ? (await query<Record<string, unknown>>(`SELECT * FROM sales_invoices WHERE id = $1 AND COALESCE(is_deleted, 0) = 0`, [args.invoiceId])).rows[0]
    : args.invoiceNo
    ? (
        await query<Record<string, unknown>>(
          `SELECT * FROM sales_invoices WHERE company_id = ANY($1::text[]) AND LOWER(document_number) = LOWER($2) AND COALESCE(is_deleted, 0) = 0`,
          [cIds, args.invoiceNo.trim()]
        )
      ).rows[0]
    : undefined;

  if (!inv || !cIds.includes(String(inv.company_id))) {
    return { ok: false, code: 'NOT_FOUND', error: 'Active Tax Invoice not found in your scope.', summary: 'Active Tax Invoice not found.' };
  }

  const proposalId = `prop-${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const preview = {
    invoiceId: String(inv.id),
    documentNumber: String(inv.document_number),
    invoiceDate: String(inv.invoice_date),
    totalInvoiceInr: Number(inv.total_invoice_inr || 0),
    reason: args.reason,
  };
  const snapshot = { isDeleted: Number(inv.is_deleted || 0), status: String(inv.status), totalInvoiceInr: Number(inv.total_invoice_inr || 0) };

  const insPropRes = await query<Record<string, unknown>>(
    `INSERT INTO copilot_action_proposals (
      id, conversation_id, user_id, company_id, mill_id, action_type, module_code, permission_action,
      title, summary, target_entity_type, target_entity_id, payload_json, preview_json, snapshot_json,
      status, idempotency_key, expires_at, created_at
    ) VALUES ($1, $2, $3, $4, $5, 'delete_tax_invoice', 'VELORA_TAX_INVOICE', 'delete', $6, $7, 'sales_invoices', $8, $9, $10, $11, 'pending', $12, $13, CURRENT_TIMESTAMP)
    RETURNING *`,
    [
      proposalId,
      ctx.conversationId,
      ctx.user.id,
      String(inv.company_id),
      String(inv.mill_id || 'mill-bally'),
      `Delete Tax Invoice ${String(inv.document_number)}`,
      `Soft-delete invoice ${String(inv.document_number)} (${formatInr(inv.total_invoice_inr)}) with reason: "${args.reason}"`,
      String(inv.id),
      JSON.stringify(preview),
      JSON.stringify(preview),
      JSON.stringify(snapshot),
      crypto.randomUUID(),
      expiresAt,
    ]
  );

  const proposal = formatProposalView(insPropRes.rows[0]);
  return {
    ok: true,
    summary: `Preview ready to delete invoice ${String(inv.document_number)}. Confirm to proceed.`,
    data: { proposal },
    proposal,
    cards: [{ id: `card-${proposalId}`, type: 'proposal', title: proposal.title, badge: 'Confirmation Required', tone: 'danger', proposal }],
  };
}

// =========================================================================
// CONFIRMATION & CANCELLATION EXECUTION (IDEMPOTENT + STALE CHECK)
// =========================================================================

export async function confirmActionProposal(
  proposalId: string,
  user: AuthenticatedUser,
  opts?: { ipAddress?: string; requestId?: string; forcePdfFailureForTest?: boolean }
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const propRes = await query<Record<string, unknown>>(`SELECT * FROM copilot_action_proposals WHERE id = $1`, [proposalId]);
  const row = propRes.rows[0];

  if (!row) {
    return { statusCode: 404, body: { error: 'Action proposal not found.' } };
  }
  if (String(row.user_id) !== user.id) {
    return { statusCode: 403, body: { error: 'You cannot confirm an action proposal created by another user.' } };
  }
  if (!user.allowedCompanyIds.includes(String(row.company_id))) {
    return { statusCode: 403, body: { error: 'Company authorization is no longer valid for this proposal.' } };
  }

  // Idempotent replay: already confirmed -> return exact stored result without executing again
  if (String(row.status) === 'confirmed') {
    return {
      statusCode: 200,
      body: {
        ok: true,
        idempotentReplay: true,
        proposal: formatProposalView(row),
      },
    };
  }
  if (String(row.status) === 'cancelled') {
    return { statusCode: 409, body: { error: 'This proposal was cancelled and cannot be executed.' } };
  }
  if (Date.now() > Date.parse(String(row.expires_at))) {
    await query(`UPDATE copilot_action_proposals SET status = 'expired' WHERE id = $1 AND status = 'pending'`, [proposalId]);
    return { statusCode: 409, body: { error: 'This confirmation proposal has expired. Please request a fresh preview.' } };
  }

  const actionType = String(row.action_type);
  const payload = JSON.parse(String(row.payload_json || '{}')) as Record<string, unknown>;
  const snapshot = JSON.parse(String(row.snapshot_json || '{}')) as Record<string, unknown>;

  // Recheck current user permission at confirmation time
  const hasPerm =
    actionType === 'create_invoice_from_order'
      ? hasAnyInvoiceAdd(user)
      : actionType === 'delete_tax_invoice'
      ? hasAnyInvoiceDelete(user)
      : hasPermission(user, String(row.module_code), String(row.permission_action) as Parameters<typeof hasPermission>[2]);

  if (!hasPerm) {
    return { statusCode: 403, body: { error: `Permission revoked: you no longer have permission to execute ${actionType}.` } };
  }

  if (actionType === 'create_invoice_from_order') {
    const orderId = String(payload.salesOrderId);
    const [orderRes, invAggRes] = await Promise.all([
      query<Record<string, unknown>>(`SELECT * FROM sales_orders WHERE id = $1`, [orderId]),
      query<{ cnt: number; invoiced_mt: number }>(
        `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(COALESCE(billed_qty_mt, net_weight_mt)), 0)::double precision AS invoiced_mt
         FROM sales_invoices WHERE sales_order_id = $1 AND COALESCE(is_deleted, 0) = 0`,
        [orderId]
      ),
    ]);
    const order = orderRes.rows[0];
    if (!order) {
      return { statusCode: 409, body: { error: 'Referenced Sales Order no longer exists. Please prepare a new preview.' } };
    }
    const invAgg = invAggRes.rows[0] || { cnt: 0, invoiced_mt: 0 };

    const stale =
      String(order.status) !== String(snapshot.orderStatus) ||
      Number(order.ordered_qty_mt) !== Number(snapshot.orderedQtyMt) ||
      Math.abs(Number(invAgg.invoiced_mt) - Number(snapshot.alreadyInvoicedMt)) > 0.001 ||
      Number(invAgg.cnt) !== Number(snapshot.existingInvoiceCount) ||
      String(order.credit_check_status) !== String(snapshot.creditCheckStatus);

    if (stale) {
      await query(`UPDATE copilot_action_proposals SET status = 'expired', error_message = 'Stale sales order state' WHERE id = $1`, [proposalId]);
      return {
        statusCode: 409,
        body: {
          error: 'Sales Order data changed after your preview was prepared. Please ask Copilot for an updated preview.',
          code: 'STALE_PROPOSAL',
        },
      };
    }

    const invoiceId = `inv-${crypto.randomUUID().slice(0, 8)}`;
    const invDate = String(payload.invoiceDate || getTodayIST());
    const qtyMt = Number(payload.quantityMt);
    const saleChannel = String(payload.saleChannel || 'Domestic');

    let docNo = '';
    try {
      docNo = await runInTransaction(async (tx) => {
        const guard = await tx.query(
          `UPDATE copilot_action_proposals SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP WHERE id = $1 AND status = 'pending'`,
          [proposalId]
        );
        if (guard.rowCount !== 1) {
          throw new Error('ALREADY_CONFIRMED_RACE');
        }

        const nextNo = await nextSequentialCode('sales_invoices', 'document_number', String(payload.prefix || 'GH/26-27/'), 4, tx);

        const [custTxRes, prodTxRes, conTxRes] = await Promise.all([
          tx.query<Record<string, unknown>>(`SELECT * FROM customers WHERE id = $1`, [String(order.customer_id)]),
          tx.query<Record<string, unknown>>(`SELECT * FROM products WHERE id = $1`, [String(order.product_id)]),
          order.contract_id
            ? tx.query<Record<string, unknown>>(`SELECT * FROM sales_contracts WHERE id = $1`, [String(order.contract_id)])
            : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
        ]);

        const customer = custTxRes.rows[0] || {};
        const product = prodTxRes.rows[0] || {};
        const contract = conTxRes.rows[0];

        await tx.query(
          `INSERT INTO sales_invoices (
            id, company_id, mill_id, financial_year_id, document_number, invoice_date, due_date, sale_channel,
            contract_id, sales_order_id, customer_id, broker_id, product_id, hsn_code,
            billed_qty_mt, rate_per_mt, currency, exchange_rate,
            gross_value_inr, discount_value_inr, taxable_value_inr, cgst_inr, sgst_inr, igst_inr,
            total_invoice_inr, paid_amount_inr, outstanding_inr, status, is_posted, created_by,
            party_name, party_gstin, party_state_code, party_address, party_city, party_state,
            shipping_party_name, shipping_address, our_contract_no, our_contract_date,
            quality_name, packing_qty, packing_unit, no_of_unit, unit_name, quantity_myp, quantity_unit,
            net_weight_mt, p_sht_mt, gross_weight_mt, p_sht_value, rate_value, rate_type_pct, rate_basis, rate_uom, material_value,
            branding_charge_ps, discount_amount, cgst_pct, sgst_pct, igst_pct, tcs_amount, last_mod_date, remarks, created_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
            $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, 0, $26, 'Posted', 1, $27,
            $28, $29, $30, $31, $32, $33, $34, $35, $36, $37,
            $38, $39, $40, $41, $42, $43, $44, $45, 0, $46, 0, $47, 100, $48, $49, $50,
            $51, $52, $53, $54, $55, $56, $57, $58, CURRENT_TIMESTAMP
          )`,
          [
            invoiceId,
            String(payload.companyId),
            String(payload.millId),
            String(payload.financialYearId || 'fy-2627'),
            nextNo,
            invDate,
            invDate,
            saleChannel,
            order.contract_id ? String(order.contract_id) : null,
            orderId,
            String(order.customer_id),
            order.broker_id ? String(order.broker_id) : null,
            String(order.product_id),
            String(product.hsn_code || '63051040'),
            qtyMt,
            Number(payload.ratePerMt),
            saleChannel === 'Export' ? 'USD' : 'INR',
            Number(order.exchange_rate || 1),
            Number(payload.materialValue),
            Number(payload.discountAmount),
            Number(payload.taxableValue),
            Number(payload.cgstInr),
            Number(payload.sgstInr),
            Number(payload.igstInr),
            Number(payload.totalInvoiceInr),
            Number(payload.totalInvoiceInr),
            user.username,
            String(customer.name || ''),
            customer.gstin ? String(customer.gstin) : null,
            customer.gst_state_code ? String(customer.gst_state_code) : null,
            customer.billing_address ? String(customer.billing_address) : null,
            customer.city ? String(customer.city) : null,
            customer.state ? String(customer.state) : null,
            String(customer.name || ''),
            customer.shipping_address ? String(customer.shipping_address) : customer.billing_address ? String(customer.billing_address) : null,
            contract?.document_number ? String(contract.document_number) : null,
            contract?.contract_date ? String(contract.contract_date) : null,
            String(product.name || ''),
            Number(payload.packingQty || 0),
            String(payload.packingUnit || 'Meter'),
            Number(payload.noOfUnit || 0),
            String(payload.unitName || 'Bales'),
            qtyMt,
            String(payload.packingUnit || 'Meter'),
            qtyMt,
            qtyMt,
            Number(payload.ratePerMt),
            String(payload.rateBasis || 'Auto'),
            payload.rateUom ? String(payload.rateUom) : null,
            Number(payload.materialValue),
            Number(payload.brandingCharge || 0),
            Number(payload.discountAmount || 0),
            Number(payload.cgstPct || 0),
            Number(payload.sgstPct || 0),
            Number(payload.igstPct || 0),
            Number(payload.tcsAmount || 0),
            `${invDate} ${new Date().toTimeString().slice(0, 5)}`,
            String(payload.remarks || ''),
          ]
        );

        const newInvoicedTotal = roundDecimal(Number(invAgg.invoiced_mt) + qtyMt, 3);
        const newOpen = roundDecimal(Math.max(0, Number(order.ordered_qty_mt) - newInvoicedTotal), 3);
        const newStatus = newOpen <= 0.001 ? 'Completed' : 'Partially Dispatched';
        await tx.query(
          `UPDATE sales_orders SET open_qty_mt = $1, status = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
          [newOpen, newStatus, orderId]
        );

        await tx.query(
          `UPDATE customers
           SET cumulative_sale_inr = COALESCE(cumulative_sale_inr, 0) + $1,
               credit_exposure_inr = COALESCE(credit_exposure_inr, 0) + $2,
               is_above_50l = CASE WHEN (COALESCE(cumulative_sale_inr, 0) + $3) >= 5000000 THEN 1 ELSE is_above_50l END
           WHERE id = $4`,
          [Number(payload.totalInvoiceInr), Number(payload.totalInvoiceInr), Number(payload.totalInvoiceInr), String(order.customer_id)]
        );
        return nextNo;
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CONFIRMED_RACE') {
        const latestRes = await query<Record<string, unknown>>(`SELECT * FROM copilot_action_proposals WHERE id = $1`, [proposalId]);
        return { statusCode: 200, body: { ok: true, idempotentReplay: true, proposal: formatProposalView(latestRes.rows[0]) } };
      }
      throw err;
    }

    await writeAuditLog({
      userId: user.id,
      username: user.username,
      action: 'CREATE',
      moduleCode: 'VELORA_TAX_INVOICE',
      recordId: invoiceId,
      documentNumber: docNo,
      companyId: String(payload.companyId),
      millId: String(payload.millId),
      newValue: { salesOrderId: orderId, quantityMt: qtyMt, totalInvoiceInr: payload.totalInvoiceInr, viaCopilot: true },
      ipAddress: opts?.ipAddress,
      requestId: opts?.requestId,
    });

    // Generate PDF AFTER commit; if PDF fails, invoice remains committed and retryable without duplicating the invoice
    let file: GeneratedFileMeta | undefined;
    let pdfError: string | undefined;
    try {
      if (opts?.forcePdfFailureForTest) {
        throw new Error('Simulated PDF rendering failure after invoice save.');
      }
      file = await saveInvoicePdfForUser(invoiceId, user);
    } catch (pdfErr) {
      pdfError = pdfErr instanceof Error ? pdfErr.message : 'PDF generation failed after invoice was saved.';
    }

    const resultPayload = {
      recordId: invoiceId,
      documentNumber: docNo,
      route: '/velora/tax-invoice',
      file,
      pdfError,
      retryPdfInvoiceId: pdfError ? invoiceId : undefined,
    };

    const updPropRes = await query<Record<string, unknown>>(
      `UPDATE copilot_action_proposals SET executed_result_json = $1, error_message = $2 WHERE id = $3 RETURNING *`,
      [JSON.stringify(resultPayload), pdfError || null, proposalId]
    );
    const invRowRes = await query<Record<string, unknown>>(`SELECT * FROM sales_invoices WHERE id = $1`, [invoiceId]);
    return {
      statusCode: 200,
      body: {
        ok: true,
        proposal: formatProposalView(updPropRes.rows[0]),
        invoice: invRowRes.rows[0],
        file,
        pdfError,
      },
    };
  }

  if (actionType === 'create_weighbridge_reading') {
    const id = crypto.randomUUID();
    let docNo = '';
    try {
      docNo = await runInTransaction(async (tx) => {
        const guard = await tx.query(
          `UPDATE copilot_action_proposals SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP WHERE id = $1 AND status = 'pending'`,
          [proposalId]
        );
        if (guard.rowCount !== 1) throw new Error('ALREADY_CONFIRMED_RACE');

        const nextNo = await nextSequentialCode('weighbridge_records', 'document_number', 'WB/26-27/', 4, tx);
        await tx.query(
          `INSERT INTO weighbridge_records (
            id, company_id, mill_id, document_number, dispatch_id, vehicle_number, weighbridge_ref, capture_mode,
            gross_weight_kg, tare_weight_kg, net_weight_kg, standard_weight_kg, variance_kg, variance_pct, tolerance_pct,
            within_tolerance, operator_name, weighment_time, status, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, 'WB-COPILOT-01', 'Copilot Confirmed Entry', $7, $8, $9, $10, $11, $12, $13, $14, $15, CURRENT_TIMESTAMP, 'Verified', CURRENT_TIMESTAMP)`,
          [
            id,
            String(payload.companyId),
            String(payload.millId),
            nextNo,
            payload.dispatchId ? String(payload.dispatchId) : null,
            String(payload.vehicleNumber),
            Number(payload.grossWeightKg),
            Number(payload.tareWeightKg),
            Number(payload.netWeightKg),
            Number(payload.standardWeightKg),
            Number(payload.varianceKg),
            Number(payload.variancePct),
            Number(payload.tolerancePct),
            payload.withinTolerance ? 1 : 0,
            user.full_name,
          ]
        );
        return nextNo;
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CONFIRMED_RACE') {
        const latestRes = await query<Record<string, unknown>>(`SELECT * FROM copilot_action_proposals WHERE id = $1`, [proposalId]);
        return { statusCode: 200, body: { ok: true, idempotentReplay: true, proposal: formatProposalView(latestRes.rows[0]) } };
      }
      throw err;
    }

    await writeAuditLog({
      userId: user.id,
      username: user.username,
      action: 'RECORD_WEIGHMENT',
      moduleCode: 'LOG_WEIGHBRIDGE',
      recordId: id,
      documentNumber: docNo,
      companyId: String(payload.companyId),
      millId: String(payload.millId),
      newValue: payload,
      ipAddress: opts?.ipAddress,
      requestId: opts?.requestId,
    });

    const resultPayload = { recordId: id, documentNumber: docNo, route: '/logistics/weighbridge' };
    const updPropRes = await query<Record<string, unknown>>(
      `UPDATE copilot_action_proposals SET executed_result_json = $1 WHERE id = $2 RETURNING *`,
      [JSON.stringify(resultPayload), proposalId]
    );
    return { statusCode: 200, body: { ok: true, proposal: formatProposalView(updPropRes.rows[0]) } };
  }

  if (actionType === 'decide_approval_request') {
    const approvalId = String(payload.approvalId);
    const decision = String(payload.decision);
    const remarks = String(payload.remarks || '');
    const apprRes = await query<Record<string, unknown>>(`SELECT * FROM approval_requests WHERE id = $1`, [approvalId]);
    const appr = apprRes.rows[0];
    if (!appr || String(appr.status) !== String(snapshot.status) || !['Pending Approval', 'Escalated'].includes(String(appr.status))) {
      await query(`UPDATE copilot_action_proposals SET status = 'expired', error_message = 'Stale approval state' WHERE id = $1`, [proposalId]);
      return { statusCode: 409, body: { error: 'Approval state changed since preview. Please refresh and try again.', code: 'STALE_PROPOSAL' } };
    }

    try {
      await runInTransaction(async (tx) => {
        const guard = await tx.query(
          `UPDATE copilot_action_proposals SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP WHERE id = $1 AND status = 'pending'`,
          [proposalId]
        );
        if (guard.rowCount !== 1) throw new Error('ALREADY_CONFIRMED_RACE');

        await tx.query(
          `UPDATE approval_requests SET status = $1, decision_by = $2, decision_at = CURRENT_TIMESTAMP, decision_remarks = $3 WHERE id = $4`,
          [decision, user.full_name, remarks, approvalId]
        );

        const entityType = String(appr.entity_type);
        const entityId = String(appr.entity_id);
        if (entityType === 'sales_contracts') {
          await tx.query(`UPDATE sales_contracts SET status = $1, approved_by = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3`, [
            decision === 'Approved' ? 'Approved' : 'Rejected',
            user.full_name,
            entityId,
          ]);
        } else if (entityType === 'contract_amendments') {
          await tx.query(`UPDATE contract_amendments SET status = $1, approved_by = $2 WHERE id = $3`, [decision, user.full_name, entityId]);
        } else if (entityType === 'broker_commission_accruals') {
          await tx.query(`UPDATE broker_commission_accruals SET status = $1 WHERE id = $2`, [
            decision === 'Approved' ? 'Approved' : 'Cancelled',
            entityId,
          ]);
        } else if (entityType === 'credit_debit_notes') {
          await tx.query(`UPDATE credit_debit_notes SET status = $1 WHERE id = $2`, [
            decision === 'Approved' ? 'Approved' : 'Rejected',
            entityId,
          ]);
        }
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CONFIRMED_RACE') {
        const latestRes = await query<Record<string, unknown>>(`SELECT * FROM copilot_action_proposals WHERE id = $1`, [proposalId]);
        return { statusCode: 200, body: { ok: true, idempotentReplay: true, proposal: formatProposalView(latestRes.rows[0]) } };
      }
      throw err;
    }

    await writeAuditLog({
      userId: user.id,
      username: user.username,
      action: `APPROVAL_${decision.toUpperCase()}`,
      moduleCode: String(appr.module_code),
      recordId: String(appr.entity_id),
      documentNumber: String(appr.document_number),
      companyId: String(appr.company_id),
      newValue: { decision, remarks },
      ipAddress: opts?.ipAddress,
      requestId: opts?.requestId,
    });

    const resultPayload = { recordId: approvalId, documentNumber: String(appr.document_number), route: '/workflow/approvals' };
    const updPropRes = await query<Record<string, unknown>>(
      `UPDATE copilot_action_proposals SET executed_result_json = $1 WHERE id = $2 RETURNING *`,
      [JSON.stringify(resultPayload), proposalId]
    );
    return { statusCode: 200, body: { ok: true, proposal: formatProposalView(updPropRes.rows[0]) } };
  }

  if (actionType === 'delete_tax_invoice') {
    const invoiceId = String(payload.invoiceId);
    const invRes = await query<Record<string, unknown>>(`SELECT * FROM sales_invoices WHERE id = $1`, [invoiceId]);
    const inv = invRes.rows[0];
    if (!inv || Number(inv.is_deleted || 0) !== Number(snapshot.isDeleted || 0)) {
      await query(`UPDATE copilot_action_proposals SET status = 'expired', error_message = 'Stale invoice state' WHERE id = $1`, [proposalId]);
      return { statusCode: 409, body: { error: 'Invoice state changed since preview.', code: 'STALE_PROPOSAL' } };
    }
    try {
      await runInTransaction(async (tx) => {
        const guard = await tx.query(
          `UPDATE copilot_action_proposals SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP WHERE id = $1 AND status = 'pending'`,
          [proposalId]
        );
        if (guard.rowCount !== 1) throw new Error('ALREADY_CONFIRMED_RACE');

        await tx.query(
          `UPDATE sales_invoices SET is_deleted = 1, delete_reason = $1, status = 'Cancelled', last_mod_date = CURRENT_TIMESTAMP WHERE id = $2`,
          [String(payload.reason), invoiceId]
        );
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CONFIRMED_RACE') {
        const latestRes = await query<Record<string, unknown>>(`SELECT * FROM copilot_action_proposals WHERE id = $1`, [proposalId]);
        return { statusCode: 200, body: { ok: true, idempotentReplay: true, proposal: formatProposalView(latestRes.rows[0]) } };
      }
      throw err;
    }

    await writeAuditLog({
      userId: user.id,
      username: user.username,
      action: 'DELETE',
      moduleCode: 'VELORA_TAX_INVOICE',
      recordId: invoiceId,
      documentNumber: String(inv.document_number),
      companyId: String(inv.company_id),
      reason: String(payload.reason),
      ipAddress: opts?.ipAddress,
      requestId: opts?.requestId,
    });

    const resultPayload = { recordId: invoiceId, documentNumber: String(inv.document_number), route: '/velora/invoice-delete' };
    const updPropRes = await query<Record<string, unknown>>(
      `UPDATE copilot_action_proposals SET executed_result_json = $1 WHERE id = $2 RETURNING *`,
      [JSON.stringify(resultPayload), proposalId]
    );
    return { statusCode: 200, body: { ok: true, proposal: formatProposalView(updPropRes.rows[0]) } };
  }

  return { statusCode: 400, body: { error: `Unsupported action type: ${actionType}` } };
}

export async function cancelActionProposal(
  proposalId: string,
  user: AuthenticatedUser
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const propRes = await query<Record<string, unknown>>(`SELECT * FROM copilot_action_proposals WHERE id = $1`, [proposalId]);
  const row = propRes.rows[0];
  if (!row) return { statusCode: 404, body: { error: 'Action proposal not found.' } };
  if (String(row.user_id) !== user.id) return { statusCode: 403, body: { error: 'Access denied.' } };
  if (String(row.status) === 'confirmed') {
    return { statusCode: 409, body: { error: 'Action was already confirmed and executed.' } };
  }
  const updRes = await query<Record<string, unknown>>(
    `UPDATE copilot_action_proposals SET status = 'cancelled' WHERE id = $1 RETURNING *`,
    [proposalId]
  );
  return { statusCode: 200, body: { ok: true, proposal: formatProposalView(updRes.rows[0]) } };
}
