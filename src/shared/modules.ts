/**
 * Velora Enterprise Module & Permission Registry
 * Exclusively designed for Bally Jute Company Limited (Single-Mill Architecture).
 * Company Master, Mill Master, Inter-Mill Transfers, and Intercompany Sales removed.
 * Supports Multiple Godowns, Bale Management, Delivery Orders, Gate Passes & 2026 JUTE-SMART PDLSC.
 */

export const PERMISSION_ACTIONS = [
  { key: 'access', label: 'Access', short: 'Acc' },
  { key: 'view', label: 'View', short: 'View' },
  { key: 'add', label: 'Add', short: 'Add' },
  { key: 'edit', label: 'Edit', short: 'Edit' },
  { key: 'update', label: 'Update', short: 'Upd' },
  { key: 'delete', label: 'Delete', short: 'Del' },
  { key: 'approve', label: 'Approve', short: 'Appr' },
  { key: 'reject', label: 'Reject', short: 'Rej' },
  { key: 'cancel', label: 'Cancel', short: 'Canc' },
  { key: 'reopen', label: 'Reopen', short: 'Reop' },
  { key: 'close', label: 'Close', short: 'Clos' },
  { key: 'print', label: 'Print', short: 'Prnt' },
  { key: 'export_excel', label: 'Export Excel', short: 'XLSX' },
  { key: 'export_pdf', label: 'Export PDF', short: 'PDF' },
  { key: 'export_csv', label: 'Export CSV', short: 'CSV' },
  { key: 'import', label: 'Import', short: 'Imp' },
  { key: 'download_attachment', label: 'Download Attachment', short: 'DlAtt' },
  { key: 'upload_attachment', label: 'Upload Attachment', short: 'UlAtt' },
  { key: 'view_audit', label: 'View Audit History', short: 'Audit' },
  { key: 'view_financial', label: 'View Financial Info', short: 'Fin' },
  { key: 'bulk_update', label: 'Bulk Update', short: 'BUpd' },
  { key: 'bulk_delete', label: 'Bulk Delete', short: 'BDel' },
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number]['key'];

export interface SubmoduleDef {
  code: string;
  name: string;
  parentCode: string;
  route: string;
  requirements: number[];
  entityKey?: string;
  description: string;
  isAdminOnly?: boolean;
}

export interface ModuleGroupDef {
  code: string;
  name: string;
  sectionLabel: string;
  icon: string;
  isAdminOnly?: boolean;
  submodules: SubmoduleDef[];
}

export const MODULE_TREE: ModuleGroupDef[] = [
  {
    code: 'EXEC',
    name: 'Dashboards & Planning',
    sectionLabel: 'Executive',
    icon: 'LayoutDashboard',
    submodules: [
      { code: 'EXEC_DASHBOARD', name: 'Executive Dashboard', parentCode: 'EXEC', route: '/executive/dashboard', requirements: [1], description: 'Real-time Bally Jute sales KPIs, dispatch velocity, and collection analytics.' },
      { code: 'EXEC_COMMAND', name: 'Operations Command Centre', parentCode: 'EXEC', route: '/executive/command-centre', requirements: [2], description: 'Centralised live monitoring of order-to-cash, exceptions, and worklist alerts.' },
      { code: 'EXEC_BUDGETS', name: 'Sales Budgets', parentCode: 'EXEC', route: '/executive/budgets', requirements: [3], entityKey: 'sales_budgets', description: 'Annual, quarterly and monthly sales budgets for Bally Jute.' },
      { code: 'EXEC_TARGETS', name: 'Sales Targets', parentCode: 'EXEC', route: '/executive/targets', requirements: [4], entityKey: 'sales_targets', description: 'Product, department, salesperson and broker-wise sales targets.' },
      { code: 'EXEC_FORECAST', name: 'Forecasting & Demand', parentCode: 'EXEC', route: '/executive/forecasting', requirements: [5, 6, 116], description: 'Statistical demand, sales, collection, and credit risk forecasting.' },
      { code: 'EXEC_MARKET_INTEL', name: 'Market Intelligence', parentCode: 'EXEC', route: '/executive/market-intelligence', requirements: [7], entityKey: 'market_intelligence', description: 'IJMA jute market movements and competitor price benchmarks.' },
      { code: 'EXEC_TERRITORIES', name: 'Territories & Destinations', parentCode: 'EXEC', route: '/executive/territories', requirements: [10], entityKey: 'territories', description: 'Region, state, country and delivery destination hierarchy.' },
    ],
  },
  {
    code: 'MAVERIC',
    name: 'Sales Transactions',
    sectionLabel: 'Transactions',
    icon: 'FileSpreadsheet',
    submodules: [
      { code: 'MAVERIC_ALLOCATION', name: 'Sales Allocation Entry', parentCode: 'MAVERIC', route: '/velora/sales-allocation', requirements: [36], description: 'Sales Allocation Entry (G/26-27/...) with F11 Broker, Buyer, Quality & Packing lookup.' },
      { code: 'MAVERIC_CONTRACT', name: 'Sales Contract Entry', parentCode: 'MAVERIC', route: '/velora/sales-contract', requirements: [36, 41], description: 'Sales Contract Entry (C/26-27/...) linked to Allocation No. (F11) and Packing (F11).' },
      { code: 'MAVERIC_PROFORMA', name: 'Proforma Invoice', parentCode: 'MAVERIC', route: '/velora/proforma-invoice', requirements: [87], description: 'Proforma Invoice Cum Delivery Instruction (Lorry Pass) (H/26-27/...).' },
      { code: 'MAVERIC_PROFORMA_PRINT', name: 'ProformaInvoice Print', parentCode: 'MAVERIC', route: '/velora/proforma-print', requirements: [87], description: 'Print and export Proforma Invoice Cum Delivery Instruction (Lorry Pass).' },
      { code: 'MAVERIC_TAX_INVOICE', name: 'Tax Invoice Entry', parentCode: 'MAVERIC', route: '/velora/tax-invoice', requirements: [87, 88, 89], description: 'Tax Invoice Entry for Local, Government and Export sales with F11 lookups and GST.' },
      { code: 'MAVERIC_WAYBILL', name: 'e-Way Bill', parentCode: 'MAVERIC', route: '/velora/waybill', requirements: [89], description: 'WayBill Entry and Tax Invoice WayBill register.' },
      { code: 'MAVERIC_CONTRACT_UPLOAD', name: 'ContractUpload', parentCode: 'MAVERIC', route: '/velora/contract-upload', requirements: [36], description: 'Batch CSV / spreadsheet Sales Contract upload and validation.' },
      { code: 'MAVERIC_PCSO_ENTRY', name: 'PCSO Order Entry', parentCode: 'MAVERIC', route: '/velora/pcso-order', requirements: [101], description: 'PCSO Order Entry with Quality (F11), Quality Type A/B, Delivery Mode & Marka.' },
      { code: 'MAVERIC_IW_ENTRY', name: 'IW Entry', parentCode: 'MAVERIC', route: '/velora/iw-entry', requirements: [87, 102], description: 'IW Entry register filtered by Tax Invoice Date range and IW No.' },
      { code: 'MAVERIC_CONTAINER_RENT', name: 'Container Rent Entry', parentCode: 'MAVERIC', route: '/velora/container-rent', requirements: [102, 107], description: 'Export Container Rent Entry by IW No. (F11) with Cont Reverse tracking.' },
      { code: 'MAVERIC_FREIGHT', name: 'Freight Entry', parentCode: 'MAVERIC', route: '/velora/freight-entry', requirements: [83, 102], description: 'IW Freight Entry with HSN lines, CGST/SGST calculation and Reverse Value.' },
      { code: 'MAVERIC_JC_TDS', name: 'TDS Receive Enrty(GSTR 7)', parentCode: 'MAVERIC', route: '/velora/jc-tds', requirements: [87, 101], description: 'JC TDS (GSTR7) Received Entry by GSTN, Year and Month.' },
      { code: 'MAVERIC_EXPORT_ARN', name: 'Export ARN NO Entry', parentCode: 'MAVERIC', route: '/velora/export-arn', requirements: [102], description: 'Export LUT / ARN No. and Effective Date master entry.' },
      { code: 'MAVERIC_INV_PRINT_TXT', name: 'Tax Invoice Print', parentCode: 'MAVERIC', route: '/velora/invoice-print-txt', requirements: [87], description: 'Tax Invoice Print to formatted .TXT view/download by invoice range.' },
      { code: 'MAVERIC_INV_DELETE', name: 'Tax Invoice Delete', parentCode: 'MAVERIC', route: '/velora/invoice-delete', requirements: [87], description: 'Tax Invoice Delete with mandatory 200-character audit remarks.' },
      { code: 'MAVERIC_PACK_STOCK', name: 'Pack Stock Entry', parentCode: 'MAVERIC', route: '/velora/pack-stock', requirements: [53, 55], description: 'Daily Pack Stock Entry by Quality Group, Quality (F11), Packing (F11) & MYP.' },
      { code: 'MAVERIC_PROCESS_IRN', name: 'Process IRN', parentCode: 'MAVERIC', route: '/velora/process-irn', requirements: [89], description: 'Record portal-issued IRNs against tax invoices and export the register.' },
      { code: 'MAVERIC_PROCESS_MISC_IRN', name: 'Process Misc IRN', parentCode: 'MAVERIC', route: '/velora/process-misc-irn', requirements: [89], description: 'Record portal-issued IRNs against miscellaneous sales invoices.' },
      { code: 'MAVERIC_PROCESS_CDN_IRN', name: 'Process Debit / Credit Note IRN', parentCode: 'MAVERIC', route: '/velora/process-cdn-irn', requirements: [89, 95], description: 'Record portal-issued IRNs against debit and credit notes.' },
      { code: 'MAVERIC_APPLY_TDS_TCS', name: 'Apply TDS / TCS', parentCode: 'MAVERIC', route: '/velora/apply-tds-tcs', requirements: [87], description: 'Buyer List cumulative sale threshold and TCS / TDS / None assignment.' },
      { code: 'MAVERIC_INV_PRINT_WIN', name: 'Tax Invoice Print Win', parentCode: 'MAVERIC', route: '/velora/invoice-print-win', requirements: [87], description: 'Multi-copy Tax Invoice Print Win (6 copy types & invoice number range).' },
    ],
  },
  {
    code: 'MASTER',
    name: 'Master Data',
    sectionLabel: 'Master Data',
    icon: 'Database',
    submodules: [
      { code: 'MASTER_CUSTOMERS', name: 'Customer & Consignee Master', parentCode: 'MASTER', route: '/master/customers', requirements: [11], entityKey: 'customers', description: 'Customer & consignee profiles, GSTIN, PAN, KYC and credit limits.' },
      { code: 'MASTER_BROKERS', name: 'Broker Master', parentCode: 'MASTER', route: '/master/brokers', requirements: [12], entityKey: 'brokers', description: 'Broker details, commission terms and assigned territories.' },
      { code: 'MASTER_PRODUCTS', name: 'Product & HSN Master', parentCode: 'MASTER', route: '/master/products', requirements: [13], entityKey: 'products', description: 'Yarn, hessian, sacking, B-Twill bags, raw jute and waste products.' },
      { code: 'MASTER_SPECS', name: 'Product Specifications', parentCode: 'MASTER', route: '/master/specifications', requirements: [14], entityKey: 'product_specifications', description: 'GSM, yarn count, ply, width, length, bag weight and tolerances.' },
      { code: 'MASTER_GRADES', name: 'Product Grades & BIS', parentCode: 'MASTER', route: '/master/grades', requirements: [15], entityKey: 'product_grades', description: 'Commercial grade and BIS/jute quality classifications.' },
      { code: 'MASTER_GODOWNS', name: 'Godown & Bin Master', parentCode: 'MASTER', route: '/master/godowns', requirements: [53], entityKey: 'godowns', description: 'Multiple finished goods godowns, PCSO bays, export sheds and bin locations.' },
      { code: 'MASTER_UNIT', name: 'Unit Master', parentCode: 'MASTER', route: '/master/units', requirements: [16], entityKey: 'unit_master', description: 'Measurement UOMs (Pieces, Yards, Kg, Meter) and Physical Packing Units (Piece, Bales, Truss, Rolls).' },
      { code: 'MASTER_UOM', name: 'UOM Master & Conversions', parentCode: 'MASTER', route: '/master/uom', requirements: [16], entityKey: 'units_of_measure', description: 'Standard UOMs (Pieces, Yards, Kg, Meter, MT, QTL) and weight conversion rules.' },
      { code: 'MASTER_PACKAGING', name: 'Packing Master', parentCode: 'MASTER', route: '/master/packaging', requirements: [17], entityKey: 'packaging_types', description: '500-bag iron-bound bales, trusses, export liners and moisture allowances.' },
      { code: 'MASTER_PRICE_COND', name: 'Price Conditions', parentCode: 'MASTER', route: '/master/price-conditions', requirements: [18], entityKey: 'price_conditions', description: 'Base rate, freight, discounts, GST and quality premiums.' },
      { code: 'MASTER_PAY_TERMS', name: 'Payment Terms', parentCode: 'MASTER', route: '/master/payment-terms', requirements: [19], entityKey: 'payment_terms', description: 'Advance, credit period, LC and government DQA settlement terms.' },
      { code: 'MASTER_COMM_TERMS', name: 'Delivery & Freight Terms', parentCode: 'MASTER', route: '/master/commercial-terms', requirements: [20], entityKey: 'commercial_terms', description: 'Ex-Mill, FOR Destination, FOB Kolkata and CIF export Incoterms.' },
    ],
  },
  {
    code: 'CRM',
    name: 'CRM & Quotation',
    sectionLabel: 'CRM',
    icon: 'Handshake',
    submodules: [
      { code: 'CRM_LEADS', name: 'Lead Entry & Assignment', parentCode: 'CRM', route: '/crm/leads', requirements: [21], entityKey: 'leads', description: 'New domestic, export and institutional buyer lead registration.' },
      { code: 'CRM_OPPORTUNITIES', name: 'Opportunities & Pipeline', parentCode: 'CRM', route: '/crm/opportunities', requirements: [22, 29], entityKey: 'opportunities', description: 'Stage-wise sales pipeline, quantity and conversion probability.' },
      { code: 'CRM_ENQUIRIES', name: 'Customer Enquiries', parentCode: 'CRM', route: '/crm/enquiries', requirements: [23], entityKey: 'enquiries', description: 'Direct customer and broker trade enquiries (ENQ/26-27/...).' },
      { code: 'CRM_RFQS', name: 'RFQ Processing', parentCode: 'CRM', route: '/crm/rfqs', requirements: [24], entityKey: 'rfqs', description: 'Request for quotation evaluation and commercial intake.' },
      { code: 'CRM_QUOTATIONS', name: 'Quotations (QT)', parentCode: 'CRM', route: '/crm/quotations', requirements: [25], entityKey: 'quotations', description: 'Commercial quotation preparation, revisions and Sauda conversion.' },
      { code: 'CRM_NEGOTIATIONS', name: 'Price Negotiations', parentCode: 'CRM', route: '/crm/negotiations', requirements: [26], entityKey: 'price_negotiations', description: 'Negotiated rate logs and counter-offer history.' },
      { code: 'CRM_SAMPLES', name: 'Sample Dispatch & Lab', parentCode: 'CRM', route: '/crm/samples', requirements: [27], entityKey: 'product_samples', description: 'Sample dispatch, lab verification and buyer sign-off.' },
      { code: 'CRM_COMMUNICATIONS', name: 'Visits & Follow-ups', parentCode: 'CRM', route: '/crm/communications', requirements: [28], entityKey: 'customer_communications', description: 'Customer visits, calls, emails and commercial correspondence.' },
      { code: 'CRM_TENDERS', name: 'Tender Management', parentCode: 'CRM', route: '/crm/tenders', requirements: [30], entityKey: 'tenders', description: 'Government JCI/JCO and private institutional tenders.' },
    ],
  },
  {
    code: 'CONTRACTS',
    name: 'Sauda, Orders & Rates',
    sectionLabel: 'Contracts & Pricing',
    icon: 'FileSignature',
    submodules: [
      { code: 'CONTRACTS_SALES', name: 'Sales Contract / Sauda (SD)', parentCode: 'CONTRACTS', route: '/contracts/sales-contracts', requirements: [36, 41, 42, 43], entityKey: 'sales_contracts', description: 'Sauda booking, fulfilment, balance tracking, renewal and closure.' },
      { code: 'CONTRACTS_AMENDMENTS', name: 'Contract Amendments', parentCode: 'CONTRACTS', route: '/contracts/amendments', requirements: [37], entityKey: 'contract_amendments', description: 'Versioned revisions of Sauda quantity, rate and validity.' },
      { code: 'CONTRACTS_ORDERS', name: 'Sales & Release Orders (SO)', parentCode: 'CONTRACTS', route: '/contracts/sales-orders', requirements: [39, 40], entityKey: 'sales_orders', description: 'Sauda release orders and direct sales orders with credit & ATP checks.' },
      { code: 'PRICING_ENGINE', name: 'Jute Commercial Calculator', parentCode: 'CONTRACTS', route: '/pricing/engine', requirements: [32], description: 'Dynamic pricing & PCS/Bales/Loose Bags/Standard MT/GST calculator.' },
      { code: 'PRICING_MARKET', name: 'Market Rate Register', parentCode: 'CONTRACTS', route: '/pricing/market-rates', requirements: [31, 34], entityKey: 'market_rates', description: 'Daily Kolkata Jute Exchange / IJMA market rate bulletin.' },
      { code: 'PRICING_DISCOUNTS', name: 'Discounts & Rebates', parentCode: 'CONTRACTS', route: '/pricing/discounts', requirements: [33], entityKey: 'discount_rules', description: 'Commercial trade discounts and volume rebate schemes.' },
      { code: 'PRICING_RATE_DIFF', name: 'Rate Difference Settlement', parentCode: 'CONTRACTS', route: '/pricing/rate-difference', requirements: [35], entityKey: 'contract_rate_adjustments', description: 'Original vs revised Sauda rate difference settlement.' },
    ],
  },
  {
    code: 'PROD_INV',
    name: 'Production, Bales & FG',
    sectionLabel: 'Production & Inventory',
    icon: 'Factory',
    submodules: [
      { code: 'BALE_REGISTER', name: 'Bale Register & Labels (BL)', parentCode: 'PROD_INV', route: '/inventory/bales', requirements: [53, 57, 58], entityKey: 'bales', description: 'Complete Bale Management with Barcode/QR, Gross/Tare/Net, Lifecycle & Printable Labels.' },
      { code: 'INV_STOCK', name: 'Finished Goods & Batches', parentCode: 'PROD_INV', route: '/inventory/batches', requirements: [53, 55, 57, 58], entityKey: 'inventory_batches', description: 'Godown-wise FG stock, lot traceability, and standard vs actual weight.' },
      { code: 'INV_RESERVATIONS', name: 'Stock Reservations', parentCode: 'PROD_INV', route: '/inventory/reservations', requirements: [54], entityKey: 'stock_reservations', description: 'Sales Order & PCSO stock locking and release.' },
      { code: 'PROD_PLANS', name: 'Production Coordination (PR)', parentCode: 'PROD_INV', route: '/production/plans', requirements: [45, 46, 47, 48, 51], entityKey: 'production_plans', description: 'MTO/MTS production requests, ATP availability and mill floor handover.' },
      { code: 'PROD_MRP', name: 'Raw Jute & Packing MRP', parentCode: 'PROD_INV', route: '/production/mrp', requirements: [49, 52], entityKey: 'material_requirements', description: 'Raw jute fibre, batching oil, and steel hoop packing requirements.' },
      { code: 'PROD_CAPACITY', name: 'Loom & Spindle Capacity', parentCode: 'PROD_INV', route: '/production/capacity', requirements: [50], entityKey: 'production_capacity', description: 'Bally Jute Mill spindle, loom and baling press capacity planning.' },
      { code: 'JUTE_PRODUCTS', name: 'Jute Product Workbench', parentCode: 'PROD_INV', route: '/jute/workbench', requirements: [59, 60, 61, 62, 63], description: 'Dedicated Sacking, Hessian, Yarn, Raw Jute & Caddies category desk.' },
    ],
  },
  {
    code: 'QUALITY',
    name: 'Quality & Inspection',
    sectionLabel: 'Quality',
    icon: 'ShieldCheck',
    submodules: [
      { code: 'QUAL_INSPECTIONS', name: 'Quality Inspections (IC)', parentCode: 'QUALITY', route: '/quality/inspections', requirements: [64, 65, 73], entityKey: 'quality_inspections', description: 'Pre-dispatch inspection and lot clearance against BIS tolerances.' },
      { code: 'QUAL_LAB', name: 'Lab Tests & BIS COA', parentCode: 'QUALITY', route: '/quality/lab-tests', requirements: [66, 67, 72], entityKey: 'laboratory_tests', description: 'Moisture %, tensile strength, GSM lab testing and BIS COA certificates.' },
      { code: 'QUAL_CLAIMS', name: 'Deviations, Claims & CAPA', parentCode: 'QUALITY', route: '/quality/claims', requirements: [68, 69, 70, 71, 74], entityKey: 'quality_claims', description: 'Quality deviations, moisture deductions, rejections and CAPA.' },
    ],
  },
  {
    code: 'TRADE',
    name: 'Govt JUTE-SMART & Export',
    sectionLabel: 'Government & Export',
    icon: 'Globe',
    submodules: [
      { code: 'GOV_JUTE_SMART', name: 'Govt PCSO & 2026 PDLSC Desk', parentCode: 'TRADE', route: '/trade/jute-smart', requirements: [101, 103, 104, 105], description: 'JUTE-SMART PCSO allocation, ICALL/INOTE, 2026 PDLSC Loading Supervision & Dispatch Control.' },
      { code: 'TRADE_GOVT', name: 'PCSO Order Register', parentCode: 'TRADE', route: '/trade/government', requirements: [101, 103, 104, 105], entityKey: 'government_orders', description: 'FCI, PUNSUP & State Agency PCSO indent register and fulfilment tracking.' },
      { code: 'TRADE_PDLSC', name: '2026 PDLSC Certificates', parentCode: 'TRADE', route: '/trade/pdlsc', requirements: [103, 105], entityKey: 'pdlsc_certificates', description: 'Pre-Dispatch Loading Supervision Certificates, seals & vehicle checks.' },
      { code: 'TRADE_EXPORTS', name: 'Export Sales, LC & Ports', parentCode: 'TRADE', route: '/trade/exports', requirements: [102, 106, 107, 108, 109], entityKey: 'export_orders', description: 'Overseas sales, multi-currency FX, Letters of Credit, containers & Kolkata/Haldia ports.' },
    ],
  },
  {
    code: 'LOGISTICS',
    name: 'DO, Dispatch, WB & Gate',
    sectionLabel: 'Logistics',
    icon: 'Truck',
    submodules: [
      { code: 'LOG_DELIVERY_ORDERS', name: 'Delivery Orders (DO)', parentCode: 'LOGISTICS', route: '/logistics/delivery-orders', requirements: [75, 76], entityKey: 'delivery_orders', description: 'Delivery Order issuance, godown bale allocation and loading authorisation.' },
      { code: 'LOG_SCHEDULES', name: 'Delivery & Dispatch Plans', parentCode: 'LOGISTICS', route: '/logistics/schedules', requirements: [75, 76], entityKey: 'delivery_schedules', description: 'Customer delivery schedules and daily mill dispatch planning.' },
      { code: 'LOG_DISPATCHES', name: 'Dispatches, LR & POD (DSP)', parentCode: 'LOGISTICS', route: '/logistics/dispatches', requirements: [81, 82, 83, 84, 86], entityKey: 'dispatches', description: 'Bale loading, LR/consignment, freight, POD & PDLSC compliance gate.' },
      { code: 'LOG_WEIGHBRIDGE', name: 'Weighbridge & Variance (WB)', parentCode: 'LOGISTICS', route: '/logistics/weighbridge', requirements: [80, 85], description: 'Gross/Tare/Net weighment, variance tolerance & short-weight settlement.' },
      { code: 'LOG_GATE_PASS', name: 'Gate In/Out & Security (GP)', parentCode: 'LOGISTICS', route: '/logistics/gate-passes', requirements: [78, 79], entityKey: 'gate_passes', description: 'Mill gate vehicle entry/exit, driver check, invoice/e-way/PDLSC clearance.' },
      { code: 'LOG_FLEET', name: 'Transporters & Fleet', parentCode: 'LOGISTICS', route: '/logistics/fleet', requirements: [77, 78, 79], entityKey: 'transporters', description: 'Transporter rate contracts, fleet size and on-time performance.' },
    ],
  },
  {
    code: 'FINANCE',
    name: 'Billing, AR, Brokerage & Cost',
    sectionLabel: 'Finance & Brokerage',
    icon: 'Receipt',
    submodules: [
      { code: 'FIN_INVOICES', name: 'Sales Invoices & GST (INV)', parentCode: 'FINANCE', route: '/finance/invoices', requirements: [87, 88, 89], entityKey: 'sales_invoices', description: 'GST billing, HSN, CGST/SGST/IGST, E-Invoice & E-Way Bill readiness.' },
      { code: 'FIN_RECEIPTS', name: 'Receivables & Collection (RV)', parentCode: 'FINANCE', route: '/finance/receipts', requirements: [90, 91, 92, 93, 94], entityKey: 'customer_receipts', description: 'Payment collection, advances, credit exposure & AR settlement.' },
      { code: 'FIN_NOTES', name: 'Credit & Debit Notes (CN/DN)', parentCode: 'FINANCE', route: '/finance/credit-debit-notes', requirements: [95], entityKey: 'credit_debit_notes', description: 'Commercial adjustments, rate differences and statutory reversals.' },
      { code: 'FIN_COST_SHEET', name: 'Sales Costing Sheets', parentCode: 'FINANCE', route: '/finance/cost-sheets', requirements: [96], entityKey: 'contract_cost_sheets', description: 'Raw jute, batching oil, conversion, packing and freight costing.' },
      { code: 'BROK_RULES', name: 'Brokerage Rules & Register', parentCode: 'FINANCE', route: '/brokerage/rules', requirements: [97, 98], entityKey: 'brokerage_rules', description: 'Per MT, bale, piece or % brokerage rate schedules.' },
      { code: 'BROK_SETTLEMENTS', name: 'Commission Settlement', parentCode: 'FINANCE', route: '/brokerage/settlements', requirements: [99, 100], entityKey: 'broker_commission_accruals', description: 'Commission accruals, TDS and broker settlement ledger.' },
      { code: 'RET_REPLACEMENTS', name: 'Sales Returns & Replacements', parentCode: 'FINANCE', route: '/returns/manage', requirements: [111], entityKey: 'sales_returns', description: 'Return authorisations, stock intake and replacement execution.' },
      { code: 'RET_EXCEPTIONS', name: 'Complaints & Exceptions', parentCode: 'FINANCE', route: '/returns/exceptions', requirements: [112, 113], entityKey: 'customer_complaints', description: 'Customer complaints, short-weight exceptions and SLA tracking.' },
    ],
  },
  {
    code: 'ANALYTICS',
    name: 'MIS, KPIs & Workflow',
    sectionLabel: 'Analytics & Workflow',
    icon: 'BarChart3',
    submodules: [
      { code: 'BI_PERCENTAGES', name: '50 Percentage Analytics', parentCode: 'ANALYTICS', route: '/analytics/percentages', requirements: Array.from({ length: 50 }, (_, i) => 121 + i), description: 'All 50 database-computed commercial, contract, financial & jute KPIs.' },
      { code: 'BI_MIS_REPORTS', name: '50 MIS Reports Studio', parentCode: 'ANALYTICS', route: '/analytics/mis-reports', requirements: Array.from({ length: 80 }, (_, i) => 171 + i), description: 'All 50 MIS reports with Pivot, Drill-Down, Charts, Excel/PDF/CSV export.' },
      { code: 'BI_WORKFLOWS', name: 'Approvals & Worklist', parentCode: 'ANALYTICS', route: '/workflow/approvals', requirements: [38, 117], description: 'Multi-level commercial approvals, maker-checker and escalation inbox.' },
      { code: 'BI_DOCUMENTS', name: 'Document Management Vault', parentCode: 'ANALYTICS', route: '/workflow/documents', requirements: [118], entityKey: 'documents', description: 'Centralised repository for contracts, invoices, LCs, PDLSC & lab COAs.' },
    ],
  },
  {
    code: 'ADMIN',
    name: 'Admin, Config & Security',
    sectionLabel: 'Administration',
    icon: 'Shield',
    isAdminOnly: true,
    submodules: [
      { code: 'ADMIN_DASHBOARD', name: 'Admin & App Configuration', parentCode: 'ADMIN', route: '/admin/overview', requirements: [119], isAdminOnly: true, description: 'Bally Jute protected Application Configuration, health, sessions & backups.' },
      { code: 'ADMIN_USERS', name: 'User Management', parentCode: 'ADMIN', route: '/admin/users', requirements: [119], isAdminOnly: true, description: 'Create/edit Bally Jute users, departments, roles, lockouts & sessions.' },
      { code: 'ADMIN_ROLES', name: 'Roles & Permission Matrix', parentCode: 'ADMIN', route: '/admin/permissions', requirements: [119, 250], isAdminOnly: true, description: 'Configurable roles and 22-action hierarchical module/submodule matrix.' },
      { code: 'ADMIN_DB_VIEWER', name: 'Database Table Viewer', parentCode: 'ADMIN', route: '/admin/database', requirements: [120], isAdminOnly: true, description: 'Read-only schema inspector and redacted record preview for Velora tables.' },
      { code: 'ADMIN_AUDIT', name: 'Audit Trail & Integration', parentCode: 'ADMIN', route: '/admin/audit', requirements: [120], isAdminOnly: true, description: 'Immutable activity log, PostgreSQL sale backup status & external connectors.' },
    ],
  },
];

export const ALL_SUBMODULES: SubmoduleDef[] = MODULE_TREE.flatMap((g) => g.submodules);

export function getSubmoduleByCode(code: string): SubmoduleDef | undefined {
  return ALL_SUBMODULES.find((s) => s.code === code);
}

export function getSubmoduleByRoute(route: string): SubmoduleDef | undefined {
  const normalized = route.replace(/^\/maveric\//, '/velora/');
  return ALL_SUBMODULES.find((s) => s.route === normalized);
}
