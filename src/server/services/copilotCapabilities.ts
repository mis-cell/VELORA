import { getSubmoduleByRoute, ALL_SUBMODULES } from '../../shared/modules.ts';
import { hasPermission, type AuthenticatedUser } from '../security/auth.ts';

export interface CapabilityModuleInfo {
  area: string;
  moduleCodes: string[];
  route: string;
  screenName: string;
  supportedLookups: string[];
  supportedReportsAndExports: string[];
  supportedActions: string[];
  gaps: string[];
}

export const ERP_CAPABILITY_MAP: CapabilityModuleInfo[] = [
  {
    area: 'Sales, Contracts, Orders, Invoices & Customers',
    moduleCodes: ['MASTER_CUSTOMERS', 'CONTRACTS_SALES', 'CONTRACTS_ORDERS', 'VELORA_ALLOCATION', 'VELORA_CONTRACT', 'VELORA_PROFORMA', 'VELORA_TAX_INVOICE', 'FIN_INVOICES', 'VELORA_INV_DELETE'],
    route: '/velora/tax-invoice',
    screenName: 'Tax Invoice Entry / Sales & Release Orders (SO)',
    supportedLookups: [
      'Customer search & disambiguation',
      'Sales Contract (Sauda) & Sales Order (SO) lookup with remaining un-invoiced MT',
      'End-to-end SAP-style Document Flow trace (Enquiry -> RFQ -> Quotation -> Contract -> SO -> Plan -> Inspection -> Dispatch -> Invoice)',
      'Existing Tax Invoice search & details',
    ],
    supportedReportsAndExports: ['Private A4 Tax Invoice PDF download', 'Sales & Outstanding MIS reports (R171-R175, R180, R195)'],
    supportedActions: [
      'Prepare and create a saved Tax Invoice from a Sales Order or direct customer input (with preview + confirmation)',
      'Soft-delete / void a Tax Invoice with mandatory audit reason (with preview + confirmation)',
    ],
    gaps: ['Payment receipt creation / credit-debit note posting from Copilot chat are read-only; use Billing, AR routes directly.'],
  },
  {
    area: 'Purchases & Suppliers',
    moduleCodes: ['PROD_MRP'],
    route: '/production/mrp',
    screenName: 'Raw Jute & Packing MRP (Material Requirements)',
    supportedLookups: ['Raw jute fibre, batching oil, and steel hoop material requirement status (MRP) if PROD_MRP view permission is granted'],
    supportedReportsAndExports: [],
    supportedActions: [],
    gaps: [
      'Velora ERP does not have a Purchases, Purchase Order (PO), Vendor, or Supplier master module.',
      'Only internal Raw Jute & Packing MRP (/production/mrp) is implemented.',
    ],
  },
  {
    area: 'Inventory, Bale Management & Traceability',
    moduleCodes: ['BALE_REGISTER', 'INV_STOCK', 'VELORA_PACK_STOCK'],
    route: '/inventory/bales',
    screenName: 'Bale Register & Labels (BL) / Finished Goods & Batches',
    supportedLookups: [
      'Find bale or lot by barcode QR, BL document number, or lot number (e.g. BL-2407 / LOT-...)',
      'Full lifecycle trace: Press date/shift -> Quality Inspection -> Godown/Bin -> Delivery Order -> PDLSC -> Dispatch -> Invoice -> Gate Pass',
      'Godown finished-goods batch stock & Pack Stock entries',
    ],
    supportedReportsAndExports: ['Bale register & stock reports via MIS Studio'],
    supportedActions: [],
    gaps: ['Direct godown bin transfers or new bale creation should be performed in Bale Register (/inventory/bales).'],
  },
  {
    area: 'Weighbridge & Gate Logistics',
    moduleCodes: ['LOG_WEIGHBRIDGE', 'LOG_DISPATCHES', 'LOG_DELIVERY_ORDERS', 'LOG_GATE_PASS'],
    route: '/logistics/weighbridge',
    screenName: 'Weighbridge & Variance (WB)',
    supportedLookups: ['Search weighbridge records by date (e.g. today), vehicle number, WB document number, or tolerance status'],
    supportedReportsAndExports: ['Weighbridge Variance MIS report'],
    supportedActions: ['Record a new manual Weighbridge reading (gross/tare/standard weight, tolerance variance calculation) with preview + confirmation'],
    gaps: ['Live hardware RS-232 weighbridge port polling is not enabled; manual entry captures standard WB readings.'],
  },
  {
    area: 'Government JUTE-SMART & 2026 PDLSC Compliance',
    moduleCodes: ['GOV_JUTE_SMART', 'TRADE_GOVT', 'TRADE_PDLSC', 'VELORA_PCSO_ENTRY'],
    route: '/trade/jute-smart',
    screenName: 'Govt PCSO & 2026 PDLSC Desk',
    supportedLookups: ['PCSO indent allocations (FCI/PUNSUP/State Agencies), loading supervision requirements, PDLSC certificate status, and blocked dispatches'],
    supportedReportsAndExports: ['Govt PCSO & PDLSC MIS report'],
    supportedActions: [],
    gaps: ['Direct PDLSC loading supervision certificate issuance is managed inside /trade/jute-smart and /trade/pdlsc.'],
  },
  {
    area: 'Workflow Approvals',
    moduleCodes: ['BI_WORKFLOWS'],
    route: '/workflow/approvals',
    screenName: 'Approvals & Worklist',
    supportedLookups: ['View pending, escalated, or decided approval requests scoped to company/mill and role'],
    supportedReportsAndExports: [],
    supportedActions: ['Approve or Reject a pending workflow approval request (with preview + confirmation)'],
    gaps: [],
  },
  {
    area: 'MIS Reports, Executive KPIs, Forecasting & Pricing',
    moduleCodes: ['EXEC_DASHBOARD', 'EXEC_FORECAST', 'BI_PERCENTAGES', 'BI_MIS_REPORTS', 'PRICING_ENGINE'],
    route: '/analytics/mis-reports',
    screenName: '50 MIS Reports Studio / Executive Dashboard',
    supportedLookups: [
      'Executive KPI summary (monthly/overall sales, dispatch velocity, collections, open contracts)',
      'Month-over-month sales comparison with deterministic customer & product contribution breakdown',
      'Run any authorized MIS Report (R171-R220, including R172 Monthly Sales Report)',
    ],
    supportedReportsAndExports: ['PDF and CSV export of MIS Reports via private download links'],
    supportedActions: [],
    gaps: [],
  },
  {
    area: 'User & Administrative Settings',
    moduleCodes: ['ADMIN_DASHBOARD', 'ADMIN_USERS', 'ADMIN_ROLES', 'ADMIN_DB_VIEWER', 'ADMIN_AUDIT'],
    route: '/admin/overview',
    screenName: 'Admin & App Configuration',
    supportedLookups: ['Current user profile, timezone (Asia/Kolkata), base currency (INR), company/mill scope, and granted permissions'],
    supportedReportsAndExports: [],
    supportedActions: [],
    gaps: ['User creation, role matrix edits, and clean-slate database purge must be done inside Admin screens.'],
  },
];

export const SCREEN_GUIDES: Record<string, { title: string; route: string; moduleCode: string; steps: string[] }> = {
  weighbridge: {
    title: 'Enter a New Weighbridge Reading',
    route: '/logistics/weighbridge',
    moduleCode: 'LOG_WEIGHBRIDGE',
    steps: [
      'Open Logistics -> Weighbridge & Variance (WB) (/logistics/weighbridge).',
      'Click "Record Weighment" (or "New Entry").',
      'Enter Vehicle Number, Gross Weight (Kg), Tare Weight (Kg), and Standard Weight (Kg) — or optionally link an active Dispatch.',
      'Velora automatically computes Net Weight = Gross - Tare, Variance (Kg / %), and Tolerance status (default 1.5%).',
      'Or ask Velora Copilot directly: e.g. "Record a weighbridge reading for WB-01-AB-1234 with gross 24500 kg, tare 8500 kg, standard 16000 kg" — Copilot will validate, preview, and ask you to confirm.',
    ],
  },
  tax_invoice: {
    title: 'Create a Tax Invoice',
    route: '/velora/tax-invoice',
    moduleCode: 'VELORA_TAX_INVOICE',
    steps: [
      'Open Sales Transactions -> Tax Invoice Entry (/velora/tax-invoice).',
      'Choose Sale Channel (Local -> GH/26-27/..., Government -> JC/26-27/..., Export -> EXP/26-27/...).',
      'Use F11 on Party/Customer, Quality/Product, Allocation, or Saved Transporter fields to auto-fill master & dispatch details.',
      'Enter Packing & No. of Units (or 0 Packing for Actual weight billing) and Rate; Material Value, P/Sht Value, GST, and TCS calculate automatically.',
      'Save the invoice, or ask Velora Copilot to prepare an invoice from a Sales Order with preview & PDF download.',
    ],
  },
  bales: {
    title: 'Track Bales & Lot Movement History',
    route: '/inventory/bales',
    moduleCode: 'BALE_REGISTER',
    steps: [
      'Open Production & Inventory -> Bale Register & Labels (BL) (/inventory/bales).',
      'Search by Bale Document No (e.g. BL-2407), Barcode QR, or Lot Number.',
      'Inspect pressing shift/date, godown/bin, inspection status, Delivery Order, PDLSC, Dispatch, and Gate Pass links.',
    ],
  },
  approvals: {
    title: 'Review & Decide Pending Approvals',
    route: '/workflow/approvals',
    moduleCode: 'BI_WORKFLOWS',
    steps: [
      'Open Analytics & Workflow -> Approvals & Worklist (/workflow/approvals).',
      'Filter by Pending Approval / Escalated requests and review the document number, amount, and requester.',
      'Use Approve or Reject with decision remarks, or ask Copilot "What approvals are waiting for me?" and confirm decisions here.',
    ],
  },
  purchases_gap: {
    title: 'Purchases / Suppliers Clarification',
    route: '/production/mrp',
    moduleCode: 'PROD_MRP',
    steps: [
      'Velora ERP focuses on Jute Mill Sales, Contracts/Sauda, Production/Bales, Govt JUTE-SMART PDLSC, Dispatch, and Billing.',
      'A Purchases / Suppliers / Purchase Order (PO) module is not implemented in this ERP.',
      'For raw jute, batching oil, and packing hoop demand requirements, check Production & Inventory -> Raw Jute & Packing MRP (/production/mrp) if authorized.',
    ],
  },
};

export function getAuthorizedCapabilitiesForUser(user: AuthenticatedUser) {
  const authorizedModules = ALL_SUBMODULES.filter((sub) => hasPermission(user, sub.code, 'view') || hasPermission(user, sub.code, 'access')).map((sub) => ({
    code: sub.code,
    name: sub.name,
    route: sub.route,
    canAdd: hasPermission(user, sub.code, 'add'),
    canEdit: hasPermission(user, sub.code, 'edit'),
    canDelete: hasPermission(user, sub.code, 'delete'),
    canApprove: hasPermission(user, sub.code, 'approve'),
    canExportPdf: hasPermission(user, sub.code, 'export_pdf'),
  }));

  const availableAreas = ERP_CAPABILITY_MAP.map((area) => {
    const canAny = area.moduleCodes.some((c) => hasPermission(user, c, 'view') || hasPermission(user, c, 'access'));
    return {
      ...area,
      authorized: canAny,
    };
  });

  return {
    authorizedModules,
    areas: availableAreas,
    conventions: {
      timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
      currency: process.env.APP_CURRENCY || 'INR',
      dateFormat: 'DD-MM-YYYY (stored ISO YYYY-MM-DD)',
    },
  };
}

export function validateActiveRouteContext(route: unknown, user: AuthenticatedUser): { valid: boolean; route: string | null; moduleCode: string | null; moduleName: string | null } {
  if (typeof route !== 'string' || !route.startsWith('/')) {
    return { valid: false, route: null, moduleCode: null, moduleName: null };
  }
  const cleanRoute = route.split('?')[0].slice(0, 120);
  const sub = getSubmoduleByRoute(cleanRoute);
  if (!sub) {
    return { valid: false, route: null, moduleCode: null, moduleName: null };
  }
  const allowed = hasPermission(user, sub.code, 'view') || hasPermission(user, sub.code, 'access');
  if (!allowed) {
    return { valid: false, route: null, moduleCode: null, moduleName: null };
  }
  return { valid: true, route: sub.route, moduleCode: sub.code, moduleName: sub.name };
}
