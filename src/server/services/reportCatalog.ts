export type MisReportCategory =
  | 'Sales Periodicals & Channel'
  | 'Allocations, Contracts & Orders'
  | 'Govt PCSO, PDLSC & Exports'
  | 'Customer & Broker MIS'
  | 'Product, Rate & Mill MIS'
  | 'Production, Pack Stock & Bales'
  | 'Dispatch, Gate & Logistics'
  | 'Quality, Claims & Returns'
  | 'Billing, GST & Statutory'
  | 'Finance, AR & Collections'
  | 'CRM Pipeline & Tenders'
  | 'Targets, Forecasts & Governance';

export interface MisReportMeta {
  id: number;
  code: string;
  name: string;
  category: MisReportCategory;
  description: string;
}

export interface MisColumn {
  key: string;
  label: string;
  type: 'text' | 'currency' | 'number' | 'percent' | 'date' | 'status';
  summable?: boolean;
}

export interface MisReportResult {
  meta: MisReportMeta;
  refreshedAt: string;
  columns: MisColumn[];
  rows: Array<Record<string, unknown>>;
  totals: Record<string, number>;
}

export const ALL_MIS_REPORTS: MisReportMeta[] = [
  // 1. Sales Periodicals & Channel
  { id: 171, code: 'R171', name: 'Daily Sales Report', category: 'Sales Periodicals & Channel', description: 'Day-wise posted sales invoices with qty, units, transport mode, taxable, GST, TCS and total bill.' },
  { id: 172, code: 'R172', name: 'Monthly Sales Report', category: 'Sales Periodicals & Channel', description: 'Month-wise revenue, MT volume, channel split, avg rate/MT, collections and MoM growth %.' },
  { id: 173, code: 'R173', name: 'Quarterly Sales Report', category: 'Sales Periodicals & Channel', description: 'Quarter-wise consolidated sales value, tonnage, channel mix, collections and QoQ growth %.' },
  { id: 174, code: 'R174', name: 'Annual Sales Report', category: 'Sales Periodicals & Channel', description: 'Year-wise consolidated tonnage, taxable value, GST, invoiced total and outstanding balance.' },
  { id: 210, code: 'R210', name: 'Domestic Sales Report', category: 'Sales Periodicals & Channel', description: 'Domestic/local invoices with buyer state, CGST/SGST vs IGST split, lorry pass and transport mode.' },
  { id: 211, code: 'R211', name: 'Export Sales Report', category: 'Sales Periodicals & Channel', description: 'Export invoices with currency, USD/FX value, conversion rate, FOB value and shipping bill.' },
  { id: 212, code: 'R212', name: 'Government Sales Report', category: 'Sales Periodicals & Channel', description: 'Government invoices linked to PCSO no, colour code, NAFED flag, branding and order quality.' },
  { id: 215, code: 'R215', name: 'Sales Growth & Realization Report', category: 'Sales Periodicals & Channel', description: 'Month-over-month volume growth %, value growth % and average realization (INR/MT) trend.' },
  { id: 221, code: 'R221', name: 'CEO Daily Commercial Flash', category: 'Sales Periodicals & Channel', description: 'Executive cross-module snapshot: invoiced, contracts, allocations, proformas, dispatches, receipts & claims.' },
  { id: 222, code: 'R222', name: 'State-Wise Sales & GST Summary', category: 'Sales Periodicals & Channel', description: 'Buyer state-wise invoice count, MT, taxable, CGST/SGST intra-WB, IGST inter-state and export value.' },
  { id: 223, code: 'R223', name: 'UOM & Packing Basis Sales Breakdown', category: 'Sales Periodicals & Channel', description: 'Sales breakdown across Rolls, Bales, Bags, Piece and Truss units with net MT and avg realization.' },

  // 2. Allocations, Contracts & Orders
  { id: 175, code: 'R175', name: 'Sales Contract Register', category: 'Allocations, Contracts & Orders', description: 'Master Sauda register with allocation link, buyer contract no, delivered/pending MT, fulfilment % & HO auth.' },
  { id: 176, code: 'R176', name: 'Pending Contract Report', category: 'Allocations, Contracts & Orders', description: 'All open contracts with pending MT > 0, balance value and days remaining to validity.' },
  { id: 177, code: 'R177', name: 'Overdue Contract Report', category: 'Allocations, Contracts & Orders', description: 'Open contracts past validity end date with overdue days and exposed pending value.' },
  { id: 178, code: 'R178', name: 'Contract Ageing Report', category: 'Allocations, Contracts & Orders', description: 'Open contract pending MT ageing brackets: 0–30, 31–60, 61–90 and 90+ days from booking date.' },
  { id: 179, code: 'R179', name: 'Contract Expiry Report', category: 'Allocations, Contracts & Orders', description: 'Contracts expiring within 60 days or already expired with urgency status.' },
  { id: 180, code: 'R180', name: 'Contract Amendment Report', category: 'Allocations, Contracts & Orders', description: 'Audit log of contract qty, rate and validity revisions with quantity and rate deltas.' },
  { id: 224, code: 'R224', name: 'Sales Allocation Register', category: 'Allocations, Contracts & Orders', description: 'Head Office allocations: broker, buyer, quality, packing, qty/UOM, converted qty, MT, basic/actual/rate per MT.' },
  { id: 225, code: 'R225', name: 'Pending Allocation & HO Auth Report', category: 'Allocations, Contracts & Orders', description: 'Allocations awaiting HO authorisation or not yet converted to a sales contract.' },
  { id: 226, code: 'R226', name: 'Proforma Invoice / Lorry Pass Register', category: 'Allocations, Contracts & Orders', description: 'Proformas with SDO/PDO, contract & allocation refs, NAFED flag, weights, lorry hire, GST and net amount.' },
  { id: 227, code: 'R227', name: 'Sales Order & Release Order Register', category: 'Allocations, Contracts & Orders', description: 'Release orders with credit check status, ATP stock status, ordered/delivered/open MT and value.' },
  { id: 228, code: 'R228', name: 'Allocation to Invoice Traceability', category: 'Allocations, Contracts & Orders', description: 'End-to-end commercial chain linking Allocation, Contract, Proforma and Tax Invoice references.' },
  { id: 229, code: 'R229', name: 'Contract Rate Difference Settlement', category: 'Allocations, Contracts & Orders', description: 'Contract rate adjustments: original vs revised rate, applicable MT, difference value and status.' },
  { id: 230, code: 'R230', name: 'Contract Cost Sheet Register', category: 'Allocations, Contracts & Orders', description: 'Expenditure breakdown per contract: raw jute, labour, overhead, freight, brokerage and cost/MT.' },

  // 3. Govt PCSO, PDLSC & Exports
  { id: 231, code: 'R231', name: 'Government PCSO Order Register', category: 'Govt PCSO, PDLSC & Exports', description: 'PCSO orders with JCO indent, agency, colour code, bales/bags/MT, extension date, ICALL/INOTE & PDLSC.' },
  { id: 232, code: 'R232', name: 'PCSO Agency & Colour-Code Summary', category: 'Govt PCSO, PDLSC & Exports', description: 'Govt obligations aggregated by agency and colour code (marka) with bales, bags, MT and fulfilment %.' },
  { id: 233, code: 'R233', name: '2026 PDLSC Supervision Register', category: 'Govt PCSO, PDLSC & Exports', description: 'Pre-dispatch loading supervision certificates: PCSO, INOTE, lot ref, bales, vehicle, seals and status.' },
  { id: 234, code: 'R234', name: 'Export Shipment & LC Register', category: 'Govt PCSO, PDLSC & Exports', description: 'Overseas shipments with country, port, incoterm, container, LC number/expiry, FX and INR value.' },
  { id: 235, code: 'R235', name: 'Export LUT / ARN Compliance Register', category: 'Govt PCSO, PDLSC & Exports', description: 'Active Export Letter of Undertaking ARN numbers and effective dates.' },

  // 4. Customer & Broker MIS
  { id: 181, code: 'R181', name: 'Customer Sales Report', category: 'Customer & Broker MIS', description: 'Customer-wise invoice count, billed MT, taxable, GST, total sales value and revenue share %.' },
  { id: 182, code: 'R182', name: 'Customer Outstanding Report', category: 'Customer & Broker MIS', description: 'Active debtors with outstanding balance > 0, oldest due date, overdue amount and max overdue days.' },
  { id: 183, code: 'R183', name: 'Customer Ledger Report', category: 'Customer & Broker MIS', description: 'Chronological debit/credit ledger across posted invoices, receipts and credit/debit notes.' },
  { id: 184, code: 'R184', name: 'Customer Credit Exposure Report', category: 'Customer & Broker MIS', description: 'Approved credit limits vs live exposure, available headroom, utilisation % and risk flag.' },
  { id: 185, code: 'R185', name: 'Broker Sales Report', category: 'Customer & Broker MIS', description: 'Broker-wise contracted MT, delivered MT, contract value, commission basis/rate and share %.' },
  { id: 186, code: 'R186', name: 'Broker Commission Report', category: 'Customer & Broker MIS', description: 'Commission accruals, eligible sales, TDS 5%, net payable and settlement status.' },
  { id: 187, code: 'R187', name: 'Broker Pending Contract Report', category: 'Customer & Broker MIS', description: 'Brokers with open pending contract quantities > 0, open contract count and balance value.' },
  { id: 236, code: 'R236', name: 'Dormant / Inactive Customer Report', category: 'Customer & Broker MIS', description: 'Active customers with zero posted invoices in the last 90 days and their last billing date.' },
  { id: 237, code: 'R237', name: 'TCS Above-50L Buyer Threshold Tracker', category: 'Customer & Broker MIS', description: 'Buyers at or approaching the INR 50 lakh cumulative turnover threshold with TCS billed.' },
  { id: 238, code: 'R238', name: 'Broker Commission Rules Register', category: 'Customer & Broker MIS', description: 'Brokerage rate rules by broker, product category, basis, eligibility stage and validity window.' },
  { id: 239, code: 'R239', name: 'NAFED & Institutional Sales Report', category: 'Customer & Broker MIS', description: 'All posted invoices flagged as NAFED or institutional Government channel supplies.' },

  // 5. Product, Rate & Mill MIS
  { id: 188, code: 'R188', name: 'Product-Wise Sales Report', category: 'Product, Rate & Mill MIS', description: 'SKU/quality sales tonnage, avg realization (INR/MT), revenue and share %.' },
  { id: 189, code: 'R189', name: 'Grade-Wise Sales Report', category: 'Product, Rate & Mill MIS', description: 'BIS and commercial jute grade sales mix, moisture spec, avg rate and share %.' },
  { id: 190, code: 'R190', name: 'Mill-Wise Sales Report', category: 'Product, Rate & Mill MIS', description: 'Mill-level contracts, invoiced MT, revenue, collected, outstanding and group share %.' },
  { id: 191, code: 'R191', name: 'Market Rate History Report', category: 'Product, Rate & Mill MIS', description: 'IJMA and exchange spot rate movements across jute products and market hubs.' },
  { id: 192, code: 'R192', name: 'Contract Rate Comparison Report', category: 'Product, Rate & Mill MIS', description: 'Booked contract rate vs benchmark rate with INR/MT variance and variance %.' },
  { id: 240, code: 'R240', name: 'Market Intelligence & Competitor Pricing', category: 'Product, Rate & Mill MIS', description: 'Competitor rates vs VELORA rates by jute category, grade, hub and market trend.' },
  { id: 241, code: 'R241', name: 'Active Discount & Rebate Schemes', category: 'Product, Rate & Mill MIS', description: 'Trade discounts, volume rebates, prompt payment and export incentive rules.' },
  { id: 242, code: 'R242', name: 'Quality Spec & HSN Master Report', category: 'Product, Rate & Mill MIS', description: 'Product master joined with technical GSM/width/length specs, grades, HSN and GST %.' },
  { id: 243, code: 'R243', name: 'Realization Variance vs Standard Rate', category: 'Product, Rate & Mill MIS', description: 'Actual invoiced rate/MT compared against product master standard rate and value impact.' },

  // 6. Production, Pack Stock & Bales
  { id: 193, code: 'R193', name: 'Production vs Sales Report', category: 'Production, Pack Stock & Bales', description: 'Mill production plans (MTO/MTS): target vs actual MT, ATP stock and achievement %.' },
  { id: 194, code: 'R194', name: 'Stock Availability Report', category: 'Production, Pack Stock & Bales', description: 'Finished goods batch stock: total, reserved, available MT, bales and QA status.' },
  { id: 244, code: 'R244', name: 'Daily Pack Stock Register', category: 'Production, Pack Stock & Bales', description: 'Daily packing entries: quality group, packing, unit qty, gross MT, P/Sht MT and quantity MYP.' },
  { id: 245, code: 'R245', name: 'Bale Management Register', category: 'Production, Pack Stock & Bales', description: 'Individual bale traceability: barcode, lot, press date/shift, bags, weights, godown, bin & lifecycle.' },
  { id: 246, code: 'R246', name: 'Godown-Wise Stock & Capacity Report', category: 'Production, Pack Stock & Bales', description: 'Godown capacity vs live stored bales and net MT with utilisation % and supervisor.' },
  { id: 247, code: 'R247', name: 'Stock Reservations & Locking Report', category: 'Production, Pack Stock & Bales', description: 'Transactional batch reservations linked to customers, contracts and sales orders.' },
  { id: 248, code: 'R248', name: 'Loom, Spindle & Press Capacity Report', category: 'Production, Pack Stock & Bales', description: 'Machine group capacity: units, available vs used MT, utilisation % and efficiency %.' },
  { id: 249, code: 'R249', name: 'Raw Jute & Packing MRP Requirements', category: 'Production, Pack Stock & Bales', description: 'Material requirements: required, stock, to-procure MT, estimated cost, PO ref and due date.' },

  // 7. Dispatch, Gate & Logistics
  { id: 195, code: 'R195', name: 'Daily Dispatch Report', category: 'Dispatch, Gate & Logistics', description: 'Mill dispatches with bales loaded, vehicle, LR number, planned/dispatched MT and POD status.' },
  { id: 196, code: 'R196', name: 'Vehicle & Transporter Report', category: 'Dispatch, Gate & Logistics', description: 'Transporter loads, tonnage moved, total freight, avg freight/MT and on-time delivery %.' },
  { id: 197, code: 'R197', name: 'Weighbridge Report', category: 'Dispatch, Gate & Logistics', description: 'Gross, tare, net and standard weights with tolerance variance % and operator audit.' },
  { id: 198, code: 'R198', name: 'Freight Analysis Report', category: 'Dispatch, Gate & Logistics', description: 'Agreed vs actual freight cost, variance INR, variance % and freight cost per MT.' },
  { id: 250, code: 'R250', name: 'Delivery Order (DO) Issuance Report', category: 'Dispatch, Gate & Logistics', description: 'DO register with ordered/allocated/dispatched/pending bales, MT, godown, valid until & status.' },
  { id: 251, code: 'R251', name: 'Delivery Schedule Adherence Report', category: 'Dispatch, Gate & Logistics', description: 'Planned vs dispatched MT schedules by priority, destination and due date status.' },
  { id: 252, code: 'R252', name: 'Mill Gate In/Out Security Pass Report', category: 'Dispatch, Gate & Logistics', description: 'Gate passes with vehicle, driver, bales, Invoice/E-Way/PDLSC check flags and seal no.' },
  { id: 253, code: 'R253', name: 'IW Entry & Container Reverse Report', category: 'Dispatch, Gate & Logistics', description: 'IW tax invoice and container invoice tracking with values and container reverse amount.' },
  { id: 254, code: 'R254', name: 'IW Freight Entry GST Report', category: 'Dispatch, Gate & Logistics', description: 'Freight invoice GST ledger: IW no, containers, taxable value, CGST, SGST and reverse value.' },
  { id: 255, code: 'R255', name: 'Pending POD & In-Transit Shipments', category: 'Dispatch, Gate & Logistics', description: 'Dispatches awaiting POD verification or currently in transit with ageing days.' },

  // 8. Quality, Claims & Returns
  { id: 199, code: 'R199', name: 'Quality Inspection Report', category: 'Quality, Claims & Returns', description: 'Pre-dispatch inspection outcomes: BIS standard, inspected/accepted/rejected MT and acceptance %.' },
  { id: 200, code: 'R200', name: 'Quality Rejection Report', category: 'Quality, Claims & Returns', description: 'Inspections with rejected tonnage > 0, rejection %, inspector and observations.' },
  { id: 201, code: 'R201', name: 'Weight Shortage Report', category: 'Quality, Claims & Returns', description: 'Dispatches with transit weight shortage > 0, shortage %, vehicle, transporter and LR.' },
  { id: 202, code: 'R202', name: 'Sales Return Report', category: 'Quality, Claims & Returns', description: 'Customer returns, approved/pending replacements, return value and root cause.' },
  { id: 256, code: 'R256', name: 'Laboratory Test & Moisture COA Report', category: 'Quality, Claims & Returns', description: 'Lab COA tests: moisture % vs max allowed, GSM, tensile strength, oil % and compliance.' },
  { id: 257, code: 'R257', name: 'Quality Claims & Moisture Deductions', category: 'Quality, Claims & Returns', description: 'Customer quality/moisture/short-weight claims, affected MT, claim value and CAPA status.' },
  { id: 258, code: 'R258', name: 'Customer Complaints & SLA Exceptions', category: 'Quality, Claims & Returns', description: 'Complaint tickets with category, severity, ticket age days, owner and resolution status.' },

  // 9. Billing, GST & Statutory
  { id: 203, code: 'R203', name: 'Sales Invoice Register', category: 'Billing, GST & Statutory', description: 'Complete statutory tax invoice register with lorry pass, contract, PCSO, GSTIN, taxes and status.' },
  { id: 204, code: 'R204', name: 'GST Sales Register (GSTR-1)', category: 'Billing, GST & Statutory', description: 'Party GSTIN, state code, HSN, taxable value, CGST, SGST, IGST, TCS and total invoice value.' },
  { id: 205, code: 'R205', name: 'E-Invoice (IRN) & E-Way Bill Compliance', category: 'Billing, GST & Statutory', description: 'Statutory compliance tracker showing IRN no, IRN status, E-Way bill no, status & action needed.' },
  { id: 209, code: 'R209', name: 'Credit & Debit Note Register', category: 'Billing, GST & Statutory', description: 'Posted credit/debit notes with taxable, GST, total value, IRN status and adjustment reason.' },
  { id: 259, code: 'R259', name: 'HSN-Wise GST Summary (GSTR-1 Table 12)', category: 'Billing, GST & Statutory', description: 'Summary grouped by HSN code with invoice count, MT, taxable, CGST, SGST, IGST and total value.' },
  { id: 260, code: 'R260', name: 'GSTR-7 / JC TDS Received Register', category: 'Billing, GST & Statutory', description: 'Monthly TDS received entries: group, GSTIN, taxable value, TDS CGST/SGST/IGST and total.' },
  { id: 261, code: 'R261', name: 'GST Readiness & Missing Data Audit', category: 'Billing, GST & Statutory', description: 'Posted invoices missing GSTIN, HSN, IRN or E-Way Bill reference for immediate rectification.' },
  { id: 262, code: 'R262', name: 'Cancelled & Deleted Invoices Audit', category: 'Billing, GST & Statutory', description: 'Audit register of deleted or cancelled tax invoices with reason, timestamp and value impact.' },
  { id: 263, code: 'R263', name: 'Misc Charges, Handling & Branding Report', category: 'Billing, GST & Statutory', description: 'Invoices carrying handling, branding, P/Sht, other charges, discounts or TCS components.' },

  // 10. Finance, AR & Collections
  { id: 206, code: 'R206', name: 'Payment Collection Report', category: 'Finance, AR & Collections', description: 'Cleared receipts by payment mode, bank ref, invoice ref, amount, allocated and unallocated.' },
  { id: 207, code: 'R207', name: 'Receivable Ageing Report', category: 'Finance, AR & Collections', description: 'Open invoice ageing across Current, 1–30, 31–60, 61–90 and 90+ days buckets.' },
  { id: 208, code: 'R208', name: 'Advance Payment & Unallocated Balance', category: 'Finance, AR & Collections', description: 'Advance and on-account receipts with open unallocated balance available for adjustment.' },
  { id: 264, code: 'R264', name: 'Payment Mode & Bank Realisation Summary', category: 'Finance, AR & Collections', description: 'Collection summary by mode (RTGS, NEFT, LC, Cheque, SWIFT) with share % and allocation.' },
  { id: 265, code: 'R265', name: 'Monthly Sales vs Collection Cashflow Gap', category: 'Finance, AR & Collections', description: 'Month-wise invoiced sales vs cleared receipts, net cashflow gap and collection efficiency %.' },
  { id: 266, code: 'R266', name: 'Overdue Invoices Priority Follow-Up', category: 'Finance, AR & Collections', description: 'Past-due open invoices sorted by overdue days and value with buyer phone and broker details.' },

  // 11. CRM Pipeline & Tenders
  { id: 213, code: 'R213', name: 'Tender Performance Report', category: 'CRM Pipeline & Tenders', description: 'Government & private tender bids with issuing authority, qty MT, bid rate, EMD and status.' },
  { id: 267, code: 'R267', name: 'Leads & Conversion Funnel Report', category: 'CRM Pipeline & Tenders', description: 'Prospect leads by segment, source, product interest, est MT/value, owner and status.' },
  { id: 268, code: 'R268', name: 'Sales Opportunities Pipeline Report', category: 'CRM Pipeline & Tenders', description: 'Pipeline opportunities with stage, probability %, expected value and weighted pipeline value.' },
  { id: 269, code: 'R269', name: 'Customer Enquiries & RFQ Tracker', category: 'CRM Pipeline & Tenders', description: 'Customer and broker enquiries with target rate, requested MT, delivery timeline and status.' },
  { id: 270, code: 'R270', name: 'Commercial Quotations Register', category: 'CRM Pipeline & Tenders', description: 'Quotations with revision, customer, broker, qty MT, rate/MT, discount %, freight and net value.' },
  { id: 271, code: 'R271', name: 'Price Negotiations Log', category: 'CRM Pipeline & Tenders', description: 'Round-by-round offered vs counter vs agreed rate with rate gap and negotiation outcome.' },
  { id: 272, code: 'R272', name: 'Product Samples & Approval Report', category: 'CRM Pipeline & Tenders', description: 'Dispatched jute samples with weight, courier AWB, lab ref, feedback and approval status.' },

  // 12. Targets, Forecasts & Governance
  { id: 214, code: 'R214', name: 'Sales Target vs Actual Report', category: 'Targets, Forecasts & Governance', description: 'Mill, product, broker and executive sales targets vs actual MT/INR and gap.' },
  { id: 216, code: 'R216', name: 'Sales Revenue Forecast Report', category: 'Targets, Forecasts & Governance', description: 'Statistical 3-month sales revenue projection with lower/upper 80% confidence interval.' },
  { id: 217, code: 'R217', name: 'Demand Tonnage Forecast Report', category: 'Targets, Forecasts & Governance', description: 'Statistical 3-month jute demand tonnage (MT) projection with confidence range.' },
  { id: 218, code: 'R218', name: 'Collection Cashflow Forecast Report', category: 'Targets, Forecasts & Governance', description: 'Projected 3-month cash inflow schedule combining OLS collection trend and open AR.' },
  { id: 219, code: 'R219', name: 'Unified Sales Exception Report', category: 'Targets, Forecasts & Governance', description: 'Consolidated alerts: overdue contracts, overdue AR, open claims, complaints & PDLSC holds.' },
  { id: 220, code: 'R220', name: 'Consolidated Corporate MIS Report', category: 'Targets, Forecasts & Governance', description: 'Group company & mill executive commercial summary (no profit margin calculations).' },
  { id: 273, code: 'R273', name: 'Sales Budget vs Actual Report', category: 'Targets, Forecasts & Governance', description: 'Approved sales budgets by category vs actual invoiced MT/INR, variance and achievement %.' },
  { id: 274, code: 'R274', name: 'HO Authorisation Pending Audit', category: 'Targets, Forecasts & Governance', description: 'Records pending Head Office authorisation across Allocations, Contracts and Proforma Invoices.' },
  { id: 275, code: 'R275', name: 'Customer & Broker KYC / GSTIN Audit', category: 'Targets, Forecasts & Governance', description: 'Active master records missing GSTIN, PAN, contact phone/email or with pending KYC status.' },
  { id: 276, code: 'R276', name: 'User Activity & Audit Trail Report', category: 'Targets, Forecasts & Governance', description: 'Recent system activity, approvals, edits, deletions and report executions across modules.' },
];

export const ALL_50_MIS_REPORTS = ALL_MIS_REPORTS;
