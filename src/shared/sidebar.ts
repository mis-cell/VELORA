import { getSubmoduleByCode, type ModuleGroupDef } from './modules.ts';

// Navigation order is independent of the permission groups used by administration.
const labels: Record<string, string> = {
  CONTRACTS_SALES: 'Sauda & Contract Register',
  VELORA_CONTRACT_UPLOAD: 'Import Sales Contracts',
  VELORA_PROFORMA_PRINT: 'Print Proforma / Lorry Pass',
  VELORA_INV_PRINT_TXT: 'Tax Invoice Print (TXT)',
  VELORA_INV_PRINT_WIN: 'Tax Invoice Print (Multi-copy)',
  VELORA_JC_TDS: 'TDS Received (GSTR-7)',
  VELORA_EXPORT_ARN: 'Export ARN Entry',
  FIN_INVOICES: 'Invoice & GST Register',
  BI_PERCENTAGES: 'KPI Percentages',
  BI_MIS_REPORTS: 'MIS Reports',
};

function stage(code: string, name: string, icon: string, ...items: string[]): ModuleGroupDef {
  return {
    code, name, icon, sectionLabel: name,
    submodules: items.map(key => {
      const item = getSubmoduleByCode(key);
      if (!item) throw new Error(`Unknown sidebar module: ${key}`);
      return { ...item, parentCode: code, name: labels[key] ?? item.name };
    }),
  };
}

export const SIDEBAR = [
  stage('EXEC', 'Dashboards & Worklist', 'LayoutDashboard',
    'EXEC_DASHBOARD', 'EXEC_COMMAND', 'BI_WORKFLOWS'),
  stage('MASTER', 'Master Data', 'Database',
    'MASTER_UNIT', 'MASTER_UOM', 'MASTER_GRADES', 'MASTER_PRODUCTS', 'MASTER_SPECS',
    'MASTER_PACKAGING', 'MASTER_GODOWNS', 'EXEC_TERRITORIES', 'MASTER_CUSTOMERS',
    'MASTER_BROKERS', 'MASTER_PRICE_COND', 'MASTER_PAY_TERMS', 'MASTER_COMM_TERMS'),
  stage('PLAN', 'Sales Planning & Rates', 'Tag',
    'EXEC_MARKET_INTEL', 'EXEC_FORECAST', 'EXEC_BUDGETS', 'EXEC_TARGETS',
    'PRICING_MARKET', 'FIN_COST_SHEET', 'PRICING_ENGINE', 'PRICING_DISCOUNTS'),
  stage('CRM', 'Enquiries & Quotations', 'Handshake',
    'CRM_LEADS', 'CRM_COMMUNICATIONS', 'CRM_ENQUIRIES', 'CRM_OPPORTUNITIES',
    'CRM_TENDERS', 'CRM_RFQS', 'CRM_SAMPLES', 'CRM_QUOTATIONS', 'CRM_NEGOTIATIONS'),
  stage('TRADE', 'Govt Orders & Exports', 'Globe',
    'GOV_JUTE_SMART', 'VELORA_PCSO_ENTRY', 'TRADE_GOVT', 'TRADE_PDLSC', 'TRADE_EXPORTS'),
  stage('ORDERS', 'Contracts & Orders', 'FileSignature',
    'VELORA_ALLOCATION', 'VELORA_CONTRACT', 'VELORA_CONTRACT_UPLOAD', 'CONTRACTS_SALES',
    'CONTRACTS_AMENDMENTS', 'CONTRACTS_ORDERS'),
  stage('PROD', 'Production Planning', 'Factory',
    'JUTE_PRODUCTS', 'PROD_CAPACITY', 'PROD_PLANS', 'PROD_MRP'),
  stage('QUALITY', 'Quality & Inspection', 'ShieldCheck',
    'QUAL_INSPECTIONS', 'QUAL_LAB', 'QUAL_CLAIMS'),
  stage('STOCK', 'Packing, Bales & Stock', 'Layers',
    'VELORA_PACK_STOCK', 'BALE_REGISTER', 'INV_STOCK', 'INV_RESERVATIONS'),
  stage('DELIVERY', 'Delivery Planning', 'Truck',
    'LOG_DELIVERY_ORDERS', 'LOG_FLEET', 'LOG_SCHEDULES', 'VELORA_PROFORMA', 'VELORA_PROFORMA_PRINT'),
  stage('BILLING', 'Tax Invoices & IRN', 'FileSpreadsheet',
    'VELORA_TAX_INVOICE', 'FIN_INVOICES', 'VELORA_PROCESS_IRN', 'VELORA_PROCESS_MISC_IRN',
    'VELORA_INV_PRINT_TXT', 'VELORA_INV_PRINT_WIN', 'VELORA_INV_DELETE'),
  stage('DISPATCH', 'Gate & Dispatch', 'Truck',
    'LOG_GATE_PASS', 'LOG_WEIGHBRIDGE', 'VELORA_WAYBILL', 'LOG_DISPATCHES',
    'VELORA_IW_ENTRY', 'VELORA_FREIGHT', 'VELORA_CONTAINER_RENT', 'VELORA_EXPORT_ARN'),
  stage('RETURNS', 'Returns & Adjustments', 'RotateCcw',
    'RET_EXCEPTIONS', 'RET_REPLACEMENTS', 'PRICING_RATE_DIFF', 'FIN_NOTES', 'VELORA_PROCESS_CDN_IRN'),
  stage('FINANCE', 'Collections & Brokerage', 'Receipt',
    'VELORA_APPLY_TDS_TCS', 'FIN_RECEIPTS', 'VELORA_JC_TDS', 'BROK_RULES', 'BROK_SETTLEMENTS'),
  stage('REPORTS', 'Reports & Documents', 'BarChart3',
    'BI_PERCENTAGES', 'BI_MIS_REPORTS', 'BI_DOCUMENTS'),
  stage('ADMIN', 'Administration', 'Shield',
    'ADMIN_DASHBOARD', 'ADMIN_ROLES', 'ADMIN_USERS', 'ADMIN_AUDIT', 'ADMIN_DB_VIEWER'),
];
