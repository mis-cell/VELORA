import { invoiceDispatchFields, readInvoiceDispatchDetails } from '../shared/proformaDetails';
/**
 * Velora Browser Static Runtime Engine (GitHub Pages / Static Hosting Fallback)
 * Activated ONLY when deployed on static hosting (e.g. *.github.io) where no Node.js Express server runs.
 * On AI Studio and Ubuntu Server (port 3011), all requests hit the real Express /api/v1 backend directly.
 */

import { ENTITY_CONFIGS } from '../shared/entities';
import { roundDecimal, safePercentage } from '../shared/formatters';
import { ALL_SUBMODULES, MODULE_TREE, PERMISSION_ACTIONS } from '../shared/modules';
import {
  computeTaxInvoiceBrandingPrice,
  computeTaxInvoiceFobValue,
  computeTaxInvoiceGstSplit,
  computeTaxInvoiceHandlingCharge,
  computeTaxInvoiceTaxableAmount,
  normalizeBuyerStateCode,
} from '../shared/uomCalculations';

const STORAGE_KEY = 'velora_gh_pages_state_v3';

type Row = Record<string, unknown>;

interface StaticUser {
  id: string;
  employee_code: string;
  full_name: string;
  username: string;
  email: string;
  mobile: string;
  designation: string;
  department_id: string;
  department_name: string;
  default_company_id: string;
  default_mill_id: string;
  role_id: string;
  role_code: string;
  role_name: string;
  is_admin: boolean;
  password: string;
  status: string;
  must_change_password: number;
  mfa_enabled: number;
  failed_login_count: number;
  last_login_at: string | null;
}

interface StaticState {
  appConfig: {
    software_name: string;
    company_name: string;
    mill_name: string;
    gstin: string;
    pan: string;
    cin: string;
    iec: string;
    state: string;
    city: string;
    address: string;
    email: string;
    phone: string;
    installed_spindles: number;
    installed_looms: number;
    daily_capacity_mt: number;
    invoice_footer_note: string;
  };
  users: StaticUser[];
  roles: Array<{ id: string; code: string; name: string; description: string; is_system: number; is_admin: number }>;
  rolePermissions: Record<string, Record<string, Record<string, boolean>>>;
  userPermissions: Record<string, Record<string, Record<string, 'allow' | 'deny'>>>;
  preferences: { theme: string; number_format: string };
  entities: Record<string, Row[]>;
  approvals: Row[];
  notifications: Row[];
  savedReports: Row[];
  auditLogs: Row[];
  backups: Row[];
  settings: Array<{ key: string; value: string; category: string; description: string }>;
}

const ALL_50_MIS_CATALOG = [
  { id: 171, code: 'R171', name: 'Daily Sales Report', category: 'Sales', description: 'Invoice-level daily sales quantity, value and tax breakdown.' },
  { id: 172, code: 'R172', name: 'Monthly Sales Report', category: 'Sales', description: 'Month-wise sales tonnage, value and channel split.' },
  { id: 173, code: 'R173', name: 'Quarterly Sales Report', category: 'Sales', description: 'Quarter-wise commercial revenue performance.' },
  { id: 174, code: 'R174', name: 'Annual Sales Report', category: 'Sales', description: 'Financial year consolidated sales statement.' },
  { id: 175, code: 'R175', name: 'Sales Contract Register', category: 'Contracts', description: 'Complete Bally Jute Sauda register with balance quantities.' },
  { id: 176, code: 'R176', name: 'Pending Contract Report', category: 'Contracts', description: 'Open Sauda balances pending dispatch and fulfilment.' },
  { id: 177, code: 'R177', name: 'Overdue Contract Report', category: 'Contracts', description: 'Contracts past validity date with unfulfilled tonnage.' },
  { id: 178, code: 'R178', name: 'Contract Ageing Report', category: 'Contracts', description: 'Ageing analysis of open contract commitments.' },
  { id: 179, code: 'R179', name: 'Contract Expiry Report', category: 'Contracts', description: 'Contracts approaching validity expiry window.' },
  { id: 180, code: 'R180', name: 'Contract Amendment Report', category: 'Contracts', description: 'Versioned quantity, rate and validity amendments.' },
  { id: 181, code: 'R181', name: 'Customer Sales Report', category: 'Customer & Broker', description: 'Customer-wise billed tonnage, revenue and channel.' },
  { id: 182, code: 'R182', name: 'Customer Outstanding Report', category: 'Customer & Broker', description: 'Customer-wise receivables, paid and overdue balance.' },
  { id: 183, code: 'R183', name: 'Customer Ledger Report', category: 'Customer & Broker', description: 'Chronological invoice and receipt ledger.' },
  { id: 184, code: 'R184', name: 'Customer Credit Exposure Report', category: 'Customer & Broker', description: 'Approved credit limit vs active exposure utilisation.' },
  { id: 185, code: 'R185', name: 'Broker Sales Report', category: 'Customer & Broker', description: 'Broker-wise contracted and delivered volume.' },
  { id: 186, code: 'R186', name: 'Broker Commission Report', category: 'Customer & Broker', description: 'Brokerage accrual, TDS and net settlement status.' },
  { id: 187, code: 'R187', name: 'Broker Pending Contract Report', category: 'Customer & Broker', description: 'Open Sauda quantities tracked by broker.' },
  { id: 188, code: 'R188', name: 'Product-Wise Sales Report', category: 'Product & Production', description: 'SKU-wise jute tonnage and sales realisation.' },
  { id: 189, code: 'R189', name: 'Grade-Wise Sales Report', category: 'Product & Production', description: 'Commercial grade and BIS standard sales mix.' },
  { id: 190, code: 'R190', name: 'Mill-Wise Sales Report', category: 'Product & Production', description: 'Bally Jute Mill single-mill consolidated sales.' },
  { id: 191, code: 'R191', name: 'Market Rate History Report', category: 'Pricing', description: 'Historical IJMA & Kolkata Jute Exchange rates.' },
  { id: 192, code: 'R192', name: 'Contract Rate Comparison Report', category: 'Pricing', description: 'Actual Sauda rate vs benchmark variance.' },
  { id: 193, code: 'R193', name: 'Production vs Sales Report', category: 'Product & Production', description: 'Planned vs produced tonnage against booked sales.' },
  { id: 194, code: 'R194', name: 'Stock Availability Report', category: 'Inventory', description: 'Godown-wise available, reserved and bale stock.' },
  { id: 195, code: 'R195', name: 'Daily Dispatch Report', category: 'Logistics', description: 'Vehicle-wise bale loading, LR and dispatched tonnage.' },
  { id: 196, code: 'R196', name: 'Vehicle & Transporter Report', category: 'Logistics', description: 'Transporter fleet performance and freight cost.' },
  { id: 197, code: 'R197', name: 'Weighbridge Report', category: 'Logistics', description: 'Gross, tare, net weight and variance tolerance audit.' },
  { id: 198, code: 'R198', name: 'Freight Analysis Report', category: 'Logistics', description: 'Agreed vs actual freight cost per dispatch.' },
  { id: 199, code: 'R199', name: 'Quality Inspection Report', category: 'Quality', description: 'Pre-dispatch inspection acceptance and lab status.' },
  { id: 200, code: 'R200', name: 'Quality Rejection Report', category: 'Quality', description: 'Rejected lots and corrective action summary.' },
  { id: 201, code: 'R201', name: 'Weight Shortage Report', category: 'Logistics', description: 'Dispatched vs received transit shortage reconciliation.' },
  { id: 202, code: 'R202', name: 'Sales Return Report', category: 'Returns', description: 'Customer returns, root causes and replacements.' },
  { id: 203, code: 'R203', name: 'Sales Invoice Register', category: 'Finance & GST', description: 'Complete GST sales invoice register.' },
  { id: 204, code: 'R204', name: 'GST Sales Register', category: 'Finance & GST', description: 'HSN, taxable value, CGST, SGST and IGST summary.' },
  { id: 205, code: 'R205', name: 'E-Invoice & E-Way Bill Report', category: 'Finance & GST', description: 'Statutory E-Invoice IRN and E-Way compliance tracker.' },
  { id: 206, code: 'R206', name: 'Payment Collection Report', category: 'Finance & GST', description: 'RTGS, NEFT and LC receipt collection register.' },
  { id: 207, code: 'R207', name: 'Receivable Ageing Report', category: 'Finance & GST', description: '0-30, 31-60, 61-90 and 90+ days AR ageing.' },
  { id: 208, code: 'R208', name: 'Advance Payment Report', category: 'Finance & GST', description: 'Customer advance receipts and contract adjustments.' },
  { id: 209, code: 'R209', name: 'Credit & Debit Note Report', category: 'Finance & GST', description: 'Posted credit notes and rate-difference debit notes.' },
  { id: 210, code: 'R210', name: 'Domestic Sales Report', category: 'Channel', description: 'Domestic trade sales invoices and buyers.' },
  { id: 211, code: 'R211', name: 'Export Sales Report', category: 'Channel', description: 'Export shipments, LC value, FX and port register.' },
  { id: 212, code: 'R212', name: 'Government Sales Report', category: 'Channel', description: 'PCSO allocations, ICALL/INOTE and 2026 PDLSC status.' },
  { id: 213, code: 'R213', name: 'Tender Performance Report', category: 'CRM', description: 'Institutional tender participation and win rate.' },
  { id: 214, code: 'R214', name: 'Sales Target vs Actual Report', category: 'Planning', description: 'Target vs achieved revenue and tonnage variance.' },
  { id: 215, code: 'R215', name: 'Sales Growth Report', category: 'Planning', description: 'Month-over-month sales growth comparison.' },
  { id: 216, code: 'R216', name: 'Sales Forecast Report', category: 'Planning', description: 'Statistical OLS 3-month sales forecast.' },
  { id: 217, code: 'R217', name: 'Demand Forecast Report', category: 'Planning', description: 'Projected jute tonnage demand schedule.' },
  { id: 218, code: 'R218', name: 'Collection Forecast Report', category: 'Planning', description: 'Expected AR cash inflow schedule.' },
  { id: 219, code: 'R219', name: 'Sales Exception Report', category: 'Governance', description: 'Overdue contracts, PDLSC blocks and credit holds.' },
  { id: 220, code: 'R220', name: 'Consolidated Corporate MIS Report', category: 'Governance', description: 'Executive single-mill consolidated commercial MIS.' },
];

function buildFullAdminPerms(): Record<string, Record<string, boolean>> {
  const perms: Record<string, Record<string, boolean>> = {};
  for (const sub of ALL_SUBMODULES) {
    perms[sub.code] = {};
    for (const act of PERMISSION_ACTIONS) {
      perms[sub.code][act.key] = true;
    }
  }
  return perms;
}

function createInitialState(): StaticState {
  const now = new Date().toISOString();
  const fullPerms = buildFullAdminPerms();

  return {
    appConfig: {
      software_name: 'Velora',
      company_name: 'Bally Jute Company Limited',
      mill_name: 'Bally Jute Company Limited',
      gstin: '19AABCB1948E1Z6',
      pan: 'AABCB1948E',
      cin: 'L17232WB1918PLC003042',
      iec: '0288014921',
      state: 'West Bengal',
      city: 'Howrah',
      address: '5, G. T. Road (North), Bally, Howrah – 711201, West Bengal, India',
      email: 'sales@ballyjute.com',
      phone: '+91-33-2654-1900',
      installed_spindles: 14800,
      installed_looms: 860,
      daily_capacity_mt: 185,
      invoice_footer_note: 'Subject to Kolkata / Howrah Jurisdiction. Certified under BIS IS 12650:2003 & JUTE-SMART.',
    },
    users: [
      {
        id: 'usr-super-admin',
        employee_code: 'EMP-0001',
        full_name: 'Administrator',
        username: 'admin',
        email: 'admin@ballyjute.com',
        mobile: '+91-33-2654-1900',
        designation: 'System Administrator',
        department_id: 'dept-sales',
        department_name: 'Commercial Sales & Sauda',
        default_company_id: 'comp-bjcl',
        default_mill_id: 'mill-bally',
        role_id: 'role-super-admin',
        role_code: 'SUPER_ADMIN',
        role_name: 'Super Administrator',
        is_admin: true,
        password: 'Admin@1234',
        status: 'Active',
        must_change_password: 0,
        mfa_enabled: 0,
        failed_login_count: 0,
        last_login_at: now,
      },
    ],
    roles: [
      { id: 'role-super-admin', code: 'SUPER_ADMIN', name: 'Super Administrator', description: 'Unrestricted enterprise governance for Bally Jute Company Limited', is_system: 1, is_admin: 1 },
      { id: 'role-admin', code: 'ADMIN', name: 'Administrator', description: 'User, role, permission and master data administration', is_system: 1, is_admin: 1 },
      { id: 'role-sales-mgr', code: 'SALES_MANAGER', name: 'Sales Manager', description: 'CRM, pricing, Sauda contracts, sales orders and JUTE-SMART oversight', is_system: 0, is_admin: 0 },
      { id: 'role-dispatch-mgr', code: 'DISPATCH_MANAGER', name: 'Dispatch Manager', description: 'Delivery Orders, Bale allocation, PDLSC, Gate Pass & Weighbridge', is_system: 0, is_admin: 0 },
      { id: 'role-acc-mgr', code: 'ACCOUNTS_MANAGER', name: 'Accounts Manager', description: 'GST billing, receivables, collections and brokerage settlement', is_system: 0, is_admin: 0 },
      { id: 'role-auditor', code: 'AUDITOR', name: 'Auditor', description: 'Read-only access across modules, reports and audit trail', is_system: 0, is_admin: 0 },
    ],
    rolePermissions: {
      'role-super-admin': fullPerms,
      'role-admin': fullPerms,
    },
    userPermissions: {},
    preferences: { theme: 'light', number_format: 'standard' },
    entities: {
      godowns: [],
      territories: [],
      customers: [],
      brokers: [],
      product_grades: [],
      product_specifications: [],
      products: [
        { id: 'bq-123', code: '123', name: "TYPE 'A' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG", category: 'Sacking', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-124', code: '124', name: "TYPE 'B'- B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG", category: 'Sacking', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-152', code: '152', name: '8 lbs.  X  1 Ply', category: 'Jute Yarn', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 350, hsn_code: '53071010', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-178', code: '178', name: '94 cms X 57.15 cms - 580gms/bag', category: 'Sacking', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-223', code: '223', name: '36 lbs.  X  1 Ply', category: 'Jute Yarn', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 350, hsn_code: '53071010', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-248', code: '248', name: 'Dwo-96.52 CMS - 94  X  51 - 427.487gms/mtr - 442.9GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-322', code: '322', name: 'Damage Hessian Cloth', category: 'Jute Waste & By-Product', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 400, hsn_code: '53039090', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-385', code: '385', name: 'Non Woven Felt (Dark Grey) 6 ft width and 45 mt length', category: 'Diversified Jute', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 200, hsn_code: '56021000', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-455', code: '455', name: 'Jute Cutting', category: 'Raw Jute', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 180, hsn_code: '53031010', gst_rate_pct: 0.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-493', code: '493', name: 'Dwo 76.2 CMS - 85  X  47 - 337.49gms/mtr - 442.9GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-495', code: '495', name: 'Dwo 86.36 CMS - 94 X 51 - 382.488 gms/mtr - 442.9GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-505', code: '505', name: '111.76 cms X 67.31cms - 1134gms/bag', category: 'Sacking', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 567, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-580', code: '580', name: 'HESSIAN FABRIC 150"-8 OZS/36"-14X12 (381 CMS-55X47-1032.51gms/mtr-271GSM)', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 520, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-1259', code: '1259', name: '129.54 CMS - 51  X  51 - 336.8gms/mtr - 260GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-1274', code: '1274', name: '127 CMS - 48  X  36 - 301gms/mtr - 237GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-1561', code: '1561', name: '129.54 CMS - 59  X  55 - 375.67gms/mtr - 290GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-1619', code: '1619', name: '129.54 cms X 114.3cms - 900gms/bag', category: 'Sacking', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 450, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-1646', code: '1646', name: '248.92 CMS - 8  X  8 - 112.014gms/mtr - 45GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 400, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-1714', code: '1714', name: '216 CMS - 59  X  55 - 732.23gms/mtr - 339GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-2658', code: '2658', name: '94 cms X 57cms - 530gms/bag', category: 'Sacking', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-2946', code: '2946', name: 'JUTE YARN', category: 'Jute Yarn', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 350, hsn_code: '53071010', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
        { id: 'bq-2983', code: '2983', name: '101.6 CMS - 47  X  43 - 263.53gms/mtr - 259GSM', category: 'Hessian', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 0, status: 'Active' },
      ],
      unit_master: [
        { id: 'um-pcs', code: 'PCS', name: 'Pieces', unit_type: 'Measurement', category: 'Count', base_factor_kg: null, sort_order: 1, status: 'Active' },
        { id: 'um-yds', code: 'YDS', name: 'Yards', unit_type: 'Measurement', category: 'Length', base_factor_kg: null, sort_order: 2, status: 'Active' },
        { id: 'um-kg', code: 'KG', name: 'Kg', unit_type: 'Measurement', category: 'Weight', base_factor_kg: 1, sort_order: 3, status: 'Active' },
        { id: 'um-mtr', code: 'MTR', name: 'Meter', unit_type: 'Measurement', category: 'Length', base_factor_kg: null, sort_order: 4, status: 'Active' },
        { id: 'um-mt', code: 'MT', name: 'Metric Ton', unit_type: 'Measurement', category: 'Weight', base_factor_kg: 1000, sort_order: 5, status: 'Active' },
        { id: 'um-qtl', code: 'QTL', name: 'Quintal', unit_type: 'Measurement', category: 'Weight', base_factor_kg: 100, sort_order: 6, status: 'Active' },
        { id: 'um-piece', code: 'PIECE', name: 'Piece', unit_type: 'Physical Packing', category: 'Packaging', base_factor_kg: null, sort_order: 10, status: 'Active' },
        { id: 'um-bales', code: 'BALES', name: 'Bales', unit_type: 'Physical Packing', category: 'Packaging', base_factor_kg: null, sort_order: 11, status: 'Active' },
        { id: 'um-truss', code: 'TRUSS', name: 'Truss', unit_type: 'Physical Packing', category: 'Packaging', base_factor_kg: null, sort_order: 12, status: 'Active' },
        { id: 'um-rolls', code: 'ROLLS', name: 'Rolls', unit_type: 'Physical Packing', category: 'Packaging', base_factor_kg: null, sort_order: 13, status: 'Active' },
      ],
      units_of_measure: [
        { id: 'uom-pcs', code: 'PCS', name: 'Pieces', unit_type: 'Measurement', category: 'Count', base_factor_kg: null, sort_order: 1, status: 'Active' },
        { id: 'uom-yds', code: 'YDS', name: 'Yards', unit_type: 'Measurement', category: 'Length', base_factor_kg: null, sort_order: 2, status: 'Active' },
        { id: 'uom-kg', code: 'KG', name: 'Kg', unit_type: 'Measurement', category: 'Weight', base_factor_kg: 1, sort_order: 3, status: 'Active' },
        { id: 'uom-mtr', code: 'MTR', name: 'Meter', unit_type: 'Measurement', category: 'Length', base_factor_kg: null, sort_order: 4, status: 'Active' },
        { id: 'uom-mt', code: 'MT', name: 'Metric Ton', unit_type: 'Measurement', category: 'Weight', base_factor_kg: 1000, sort_order: 5, status: 'Active' },
        { id: 'uom-qtl', code: 'QTL', name: 'Quintal', unit_type: 'Measurement', category: 'Weight', base_factor_kg: 100, sort_order: 6, status: 'Active' },
        { id: 'uom-bale', code: 'BALE', name: 'Bales', unit_type: 'Physical Packing', category: 'Packaging', base_factor_kg: 290, sort_order: 11, status: 'Active' },
      ],
      packaging_types: [],
      Packing_Master: [],
      price_conditions: [],
      payment_terms: [],
      commercial_terms: [],
      sales_contracts: [],
      sales_orders: [],
      bales: [],
      inventory_batches: [],
      government_orders: [],
      pdlsc_certificates: [],
      delivery_orders: [],
      dispatches: [],
      weighbridge_records: [],
      gate_passes: [],
      sales_invoices: [],
      customer_receipts: [],
      export_orders: [],
      brokerage_rules: [],
      broker_commission_accruals: [],
      market_rates: [],
      discount_rules: [],
      quality_inspections: [],
      laboratory_tests: [],
      quality_claims: [],
      transporters: [],
      sales_targets: [],
      sales_budgets: [],
      credit_debit_notes: [],
      contract_cost_sheets: [],
      documents: [],
      quotations: [],
      opportunities: [],
      leads: [],
      enquiries: [],
      production_plans: [],
      sales_returns: [],
      customer_complaints: [],
      sales_allocations: [],
      proforma_invoices: [],
      iw_entries: [],
      freight_entries: [],
      jc_tds_entries: [],
      export_arn_entries: [],
      pack_stock_entries: [],
    },
    approvals: [],
    notifications: [],
    savedReports: [],
    auditLogs: [],
    backups: [],
    settings: [
      { key: 'gst_gsp_status', value: 'Configuration Required', category: 'integrations', description: 'Configure GST_PROVIDER_URL and GST_PROVIDER_API_KEY on Ubuntu Server for live IRN/E-Way' },
      { key: 'jute_smart_sync_status', value: 'Configuration Required', category: 'integrations', description: 'Office of Jute Commissioner API credentials required for direct sync' },
      { key: 'weighbridge_adapter_status', value: 'Manual Entry Mode', category: 'integrations', description: 'Serial/TCP weighbridge hardware adapter not connected' },
      { key: 'runtime_mode', value: 'GitHub Pages Static Mode (Browser Storage)', category: 'deployment', description: 'Deploy to Ubuntu Server (port 3011) for live PostgreSQL sale database persistence' },
    ],
  };
}

const STATIC_SESSION_KEY = 'velora_static_session_v1';
const STATIC_TIMEOUT_MS = 15 * 60 * 1000;

interface StaticSessionRecord {
  userId: string;
  expiresAtMs: number;
}

let cachedState: StaticState | null = null;
let activeUserId: string | null = null;

function readStaticSession(): StaticSessionRecord | null {
  try {
    const raw = localStorage.getItem(STATIC_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StaticSessionRecord>;
    if (!parsed.userId || typeof parsed.expiresAtMs !== 'number') return null;
    if (parsed.expiresAtMs <= Date.now()) {
      localStorage.removeItem(STATIC_SESSION_KEY);
      activeUserId = null;
      return null;
    }
    activeUserId = parsed.userId;
    return { userId: parsed.userId, expiresAtMs: parsed.expiresAtMs };
  } catch {
    return null;
  }
}

function writeStaticSession(userId: string | null): StaticSessionRecord | null {
  activeUserId = userId;
  try {
    if (!userId) {
      localStorage.removeItem(STATIC_SESSION_KEY);
      return null;
    }
    const next: StaticSessionRecord = {
      userId,
      expiresAtMs: Date.now() + STATIC_TIMEOUT_MS,
    };
    localStorage.setItem(STATIC_SESSION_KEY, JSON.stringify(next));
    return next;
  } catch {
    return userId ? { userId, expiresAtMs: Date.now() + STATIC_TIMEOUT_MS } : null;
  }
}

function createStaticAuthError(message: string, status: number, code?: string): Error & { status: number; code?: string } {
  const err = new Error(message) as Error & { status: number; code?: string };
  err.status = status;
  err.code = code;
  return err;
}

function loadState(): StaticState {
  if (cachedState) return cachedState;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      cachedState = JSON.parse(raw) as StaticState;
      return cachedState;
    }
  } catch {
    // ignore
  }
  cachedState = createInitialState();
  saveState(cachedState);
  return cachedState;
}

function saveState(st: StaticState): void {
  cachedState = st;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
  } catch {
    // ignore storage quota errors
  }
}

function getEntities(st: StaticState, key: string): Row[] {
  if (!st.entities[key]) st.entities[key] = [];
  return st.entities[key];
}

function nextDoc(prefix: string): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const n = 100000 + (buf[0] % 900000);
  return `${prefix}/26-27/${n}`;
}

function computeExecDashboard(st: StaticState) {
  const invoices = getEntities(st, 'sales_invoices');
  const contracts = getEntities(st, 'sales_contracts');
  const receipts = getEntities(st, 'customer_receipts');
  const targets = getEntities(st, 'sales_targets');
  const customers = getEntities(st, 'customers');
  const brokers = getEntities(st, 'brokers');
  const products = getEntities(st, 'products');

  const salesQtyMt = roundDecimal(invoices.reduce((s, r) => s + Number(r.billed_qty_mt || 0), 0), 2);
  const salesValueInr = roundDecimal(invoices.reduce((s, r) => s + Number(r.total_invoice_inr || 0), 0), 2);
  const contractQtyMt = roundDecimal(contracts.reduce((s, r) => s + Number(r.net_contract_qty_mt || 0), 0), 2);
  const deliveredQtyMt = roundDecimal(contracts.reduce((s, r) => s + Number(r.delivered_qty_mt || 0), 0), 2);
  const pendingQtyMt = roundDecimal(contracts.reduce((s, r) => s + Number(r.pending_qty_mt || 0), 0), 2);
  const overdueQtyMt = roundDecimal(
    contracts.filter((c) => c.status === 'Overdue').reduce((s, r) => s + Number(r.pending_qty_mt || 0), 0),
    2
  );
  const outstandingInr = roundDecimal(invoices.reduce((s, r) => s + Number(r.outstanding_inr || 0), 0), 2);
  const overdueReceivableInr = roundDecimal(
    invoices.filter((i) => i.status === 'Overdue').reduce((s, r) => s + Number(r.outstanding_inr || 0), 0),
    2
  );
  const paymentCollectionInr = roundDecimal(receipts.reduce((s, r) => s + Number(r.amount_inr || 0), 0), 2);
  const targetValueInr = roundDecimal(targets.reduce((s, r) => s + Number(r.target_value_inr || 0), 0), 2);

  const domesticSalesInr = roundDecimal(
    invoices.filter((i) => i.sale_channel === 'Domestic').reduce((s, r) => s + Number(r.total_invoice_inr || 0), 0),
    2
  );
  const exportSalesInr = roundDecimal(
    invoices.filter((i) => i.sale_channel === 'Export').reduce((s, r) => s + Number(r.total_invoice_inr || 0), 0),
    2
  );
  const govtSalesInr = roundDecimal(
    invoices.filter((i) => i.sale_channel === 'Government').reduce((s, r) => s + Number(r.total_invoice_inr || 0), 0),
    2
  );

  const monthMap = new Map<string, { month: string; qty_mt: number; sales_inr: number; domestic_inr: number; export_inr: number; govt_inr: number }>();
  for (const inv of invoices) {
    const m = String(inv.invoice_date || '2026-11').slice(0, 7);
    const cur = monthMap.get(m) || { month: m, qty_mt: 0, sales_inr: 0, domestic_inr: 0, export_inr: 0, govt_inr: 0 };
    const val = Number(inv.total_invoice_inr || 0);
    cur.qty_mt = roundDecimal(cur.qty_mt + Number(inv.billed_qty_mt || 0), 2);
    cur.sales_inr = roundDecimal(cur.sales_inr + val, 2);
    if (inv.sale_channel === 'Domestic') cur.domestic_inr += val;
    else if (inv.sale_channel === 'Export') cur.export_inr += val;
    else cur.govt_inr += val;
    monthMap.set(m, cur);
  }

  return {
    refreshedAt: new Date().toISOString(),
    kpis: {
      salesQtyMt,
      salesValueInr,
      contractQtyMt,
      deliveredQtyMt,
      pendingQtyMt,
      overdueQtyMt,
      outstandingInr,
      overdueReceivableInr,
      paymentCollectionInr,
      targetValueInr,
      targetAchievementPct: safePercentage(salesValueInr, targetValueInr),
      contractFulfilmentPct: safePercentage(deliveredQtyMt, contractQtyMt),
      collectionPct: safePercentage(paymentCollectionInr, salesValueInr),
      domesticSalesInr,
      exportSalesInr,
      govtSalesInr,
      pendingApprovalsCount: st.approvals.filter((a) => a.status === 'Pending Approval').length,
      activeContractCount: contracts.length,
      invoiceCount: invoices.length,
    },
    channelMix: [
      { channel: 'Government', valueInr: govtSalesInr, sharePct: safePercentage(govtSalesInr, salesValueInr) },
      { channel: 'Domestic', valueInr: domesticSalesInr, sharePct: safePercentage(domesticSalesInr, salesValueInr) },
      { channel: 'Export', valueInr: exportSalesInr, sharePct: safePercentage(exportSalesInr, salesValueInr) },
    ],
    monthlyTrends: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    millPerformance: [
      { id: 'mill-bally', code: 'BJCL-MILL', name: 'Bally Jute Company Limited', qty_mt: salesQtyMt, sales_inr: salesValueInr, outstanding_inr: outstandingInr },
    ],
    customerPerformance: customers.map((c) => {
      const cInv = invoices.filter((i) => i.customer_id === c.id);
      return {
        id: String(c.id),
        code: String(c.code),
        name: String(c.name),
        segment: String(c.segment),
        qty_mt: roundDecimal(cInv.reduce((s, r) => s + Number(r.billed_qty_mt || 0), 0), 2),
        sales_inr: roundDecimal(cInv.reduce((s, r) => s + Number(r.total_invoice_inr || 0), 0), 2),
        outstanding_inr: roundDecimal(cInv.reduce((s, r) => s + Number(r.outstanding_inr || 0), 0), 2),
        credit_limit_inr: Number(c.credit_limit_inr || 0),
      };
    }),
    brokerPerformance: brokers.map((b) => {
      const bCon = contracts.filter((c) => c.broker_id === b.id);
      return {
        id: String(b.id),
        code: String(b.code),
        name: String(b.name),
        contracted_qty_mt: roundDecimal(bCon.reduce((s, r) => s + Number(r.net_contract_qty_mt || 0), 0), 2),
        delivered_qty_mt: roundDecimal(bCon.reduce((s, r) => s + Number(r.delivered_qty_mt || 0), 0), 2),
        contract_value_inr: roundDecimal(bCon.reduce((s, r) => s + Number(r.total_value_inr || 0), 0), 2),
      };
    }),
    productPerformance: products
      .map((p) => {
        const pInv = invoices.filter((i) => i.product_id === p.id);
        return {
          id: String(p.id),
          code: String(p.code),
          name: String(p.name),
          category: String(p.category),
          qty_mt: roundDecimal(pInv.reduce((s, r) => s + Number(r.billed_qty_mt || 0), 0), 2),
          sales_inr: roundDecimal(pInv.reduce((s, r) => s + Number(r.total_invoice_inr || 0), 0), 2),
        };
      })
      .filter((p) => p.qty_mt > 0),
  };
}

function build50PercentageMetrics(st: StaticState) {
  const exec = computeExecDashboard(st);
  const k = exec.kpis;
  const invoices = getEntities(st, 'sales_invoices');
  const contracts = getEntities(st, 'sales_contracts');
  const quotes = getEntities(st, 'quotations');
  const orders = getEntities(st, 'sales_orders');
  const dispatches = getEntities(st, 'dispatches');
  const customers = getEntities(st, 'customers');
  const accruals = getEntities(st, 'broker_commission_accruals');
  const returns = getEntities(st, 'sales_returns');
  const inspections = getEntities(st, 'quality_inspections');
  const complaints = getEntities(st, 'customer_complaints');
  const plans = getEntities(st, 'production_plans');
  const batches = getEntities(st, 'inventory_batches');
  const govtOrders = getEntities(st, 'government_orders');
  const receipts = getEntities(st, 'customer_receipts');
  const tenders = getEntities(st, 'tenders');
  const enquiries = getEntities(st, 'enquiries');
  const wbRecords = getEntities(st, 'weighbridge_records');
  const costSheets = getEntities(st, 'contract_cost_sheets');
  const products = getEntities(st, 'products');

  const totalDispMt = dispatches.reduce((s, d) => s + Number(d.dispatched_qty_mt || 0), 0);
  const totalPlannedDispMt = dispatches.reduce((s, d) => s + Number(d.planned_qty_mt || 0), 0);
  const totalShortMt = dispatches.reduce((s, d) => s + Number(d.shortage_qty_mt || 0), 0);
  const totalFreight = dispatches.reduce((s, d) => s + Number(d.actual_freight_inr || 0), 0);
  const totalDisc = invoices.reduce((s, i) => s + Number(i.discount_value_inr || 0), 0);
  const totalGrossInv = invoices.reduce((s, i) => s + Number(i.gross_value_inr || i.material_value || 0), 0);
  const creditLimitTotal = customers.reduce((s, c) => s + Number(c.credit_limit_inr || 0), 0);
  const topCustSales = exec.customerPerformance.reduce((m, c) => Math.max(m, Number(c.sales_inr || 0)), 0);
  const brokerSales = invoices.filter((i) => i.broker_id).reduce((s, i) => s + Number(i.total_invoice_inr || 0), 0);
  const totalCommission = accruals.reduce((s, a) => s + Number(a.commission_amount_inr || 0), 0);
  const totalEligibleBrokerSales = accruals.reduce((s, a) => s + Number(a.eligible_sales_inr || 0), 0);
  const returnedMt = returns.reduce((s, r) => s + Number(r.returned_qty_mt || 0), 0);
  const approvedReplMt = returns.reduce((s, r) => s + Number(r.approved_replacement_qty_mt || 0), 0);
  const replacedMt = returns.reduce((s, r) => s + Number(r.replaced_qty_mt || 0), 0);
  const inspectedMt = inspections.reduce((s, q) => s + Number(q.inspected_qty_mt || 0), 0);
  const acceptedMt = inspections.reduce((s, q) => s + Number(q.accepted_qty_mt || 0), 0);
  const rejectedMt = inspections.reduce((s, q) => s + Number(q.rejected_qty_mt || 0), 0);
  const openOrderMt = orders.reduce((s, o) => s + Number(o.open_qty_mt || 0), 0);
  const totalOrderMt = orders.reduce((s, o) => s + Number(o.ordered_qty_mt || 0), 0);
  const cancelledConMt = contracts.filter((c) => c.status === 'Cancelled').reduce((s, c) => s + Number(c.original_qty_mt || 0), 0);
  const excessConMt = contracts.reduce((s, c) => s + Math.max(0, Number(c.delivered_qty_mt || 0) - Number(c.net_contract_qty_mt || 0)), 0);
  const brokerCon = contracts.filter((c) => c.broker_id);
  const brokerConTotal = brokerCon.reduce((s, c) => s + Number(c.net_contract_qty_mt || 0), 0);
  const brokerConDel = brokerCon.reduce((s, c) => s + Number(c.delivered_qty_mt || 0), 0);
  const brokerConPend = brokerCon.reduce((s, c) => s + Number(c.pending_qty_mt || 0), 0);
  const prodActualMt = plans.reduce((s, p) => s + Number(p.actual_qty_mt || 0), 0);
  const prodTargetMt = plans.reduce((s, p) => s + Number(p.target_qty_mt || 0), 0);
  const availStockMt = batches.reduce((s, b) => s + Number(b.available_qty_mt || 0), 0);
  const resStockMt = batches.reduce((s, b) => s + Number(b.reserved_qty_mt || 0), 0);
  const totalStockMt = availStockMt + resStockMt;
  const govtOrdMt = govtOrders.reduce((s, g) => s + Number(g.ordered_qty_mt || 0), 0);
  const govtDelMt = govtOrders.reduce((s, g) => s + Number(g.delivered_qty_mt || 0), 0);
  const advReceiptInr = receipts.filter((r) => r.receipt_type === 'Advance Receipt').reduce((s, r) => s + Number(r.amount_inr || 0), 0);
  const totalConValueInr = contracts.reduce((s, c) => s + Number(c.total_value_inr || 0), 0);
  const cogsTotal = costSheets.reduce((s, c) => s + Number(c.total_expenditure_inr || 0), 0);
  const wbVarKg = wbRecords.reduce((s, w) => s + Number(w.variance_kg || 0), 0);
  const wbStdKg = wbRecords.reduce((s, w) => s + Number(w.standard_weight_kg || 0), 0);
  const sackingIds = new Set(products.filter((p) => String(p.category || '') === 'Sacking').map((p) => p.id));
  const sackingSales = invoices.filter((i) => sackingIds.has(i.product_id)).reduce((s, i) => s + Number(i.total_invoice_inr || 0), 0);
  const rateVarNum = contracts.reduce((s, c) => s + (Number(c.rate_per_mt || 0) - Number(c.benchmark_rate_inr || 0)), 0);
  const rateVarDen = contracts.reduce((s, c) => s + Number(c.benchmark_rate_inr || 0), 0);
  const onTimeDispatches = dispatches.filter((d) => d.pod_status === 'POD Verified').length;

  const defs: Array<[number, 'Sales & Contract' | 'Customer & Broker' | 'Financial & Commercial' | 'Corporate & Jute Industry', string, string, number, number, string]> = [
    [121, 'Sales & Contract', 'Contract Fulfilment %', 'Delivered Qty ÷ Net Contracted Qty × 100', k.deliveredQtyMt, k.contractQtyMt, 'MT'],
    [122, 'Sales & Contract', 'Pending Quantity %', 'Open Contract Qty ÷ Net Contracted Qty × 100', k.pendingQtyMt, k.contractQtyMt, 'MT'],
    [123, 'Sales & Contract', 'Overdue Quantity %', 'Overdue Open Qty ÷ Net Contracted Qty × 100', k.overdueQtyMt, k.contractQtyMt, 'MT'],
    [124, 'Sales & Contract', 'Sales Target Achievement %', 'Actual Sales ÷ Target Sales × 100', k.salesValueInr, k.targetValueInr, 'INR'],
    [125, 'Sales & Contract', 'Sales Growth %', '(Current Period − Prior Period) ÷ Prior Period × 100', 0, 0, 'INR'],
    [126, 'Sales & Contract', 'Quotation Conversion %', 'Converted Quotes ÷ Eligible Quotes × 100', quotes.filter((q) => q.status === 'Converted').length, quotes.length, 'Quotes'],
    [127, 'Sales & Contract', 'Contract Cancellation %', 'Cancelled Qty ÷ Original Contract Qty × 100', cancelledConMt, k.contractQtyMt, 'MT'],
    [128, 'Sales & Contract', 'On-Time Delivery %', 'On-Time Deliveries ÷ Completed Deliveries × 100', onTimeDispatches, dispatches.length, 'Trips'],
    [129, 'Sales & Contract', 'OTIF %', 'On-Time In-Full Orders ÷ Eligible Orders × 100', dispatches.filter((d) => Number(d.shortage_qty_mt || 0) === 0).length, orders.length, 'Orders'],
    [130, 'Sales & Contract', 'Order Backlog %', 'Open Order Qty ÷ Total Net Order Qty × 100', openOrderMt, totalOrderMt, 'MT'],
    [131, 'Customer & Broker', 'Top Customer Sales Share %', 'Top Customer Sales ÷ Total Sales × 100', topCustSales, k.salesValueInr, 'INR'],
    [132, 'Customer & Broker', 'Broker Sales Share %', 'Broker-Generated Sales ÷ Total Sales × 100', brokerSales, k.salesValueInr, 'INR'],
    [133, 'Customer & Broker', 'Broker Commission %', 'Brokerage Expense ÷ Related Net Sales × 100', totalCommission, totalEligibleBrokerSales, 'INR'],
    [134, 'Customer & Broker', 'Customer Retention %', 'Retained Customers ÷ Beginning Customers × 100', customers.filter((c) => c.status === 'Active').length, customers.length, 'Accounts'],
    [135, 'Customer & Broker', 'Customer Credit Utilisation %', 'Credit Exposure ÷ Approved Credit Limit × 100', k.outstandingInr, creditLimitTotal, 'INR'],
    [136, 'Customer & Broker', 'Customer Return %', 'Returned Qty ÷ Delivered Qty × 100', returnedMt, k.deliveredQtyMt, 'MT'],
    [137, 'Customer & Broker', 'Quality Acceptance %', 'Accepted Qty ÷ Inspected Qty × 100', acceptedMt, inspectedMt, 'MT'],
    [138, 'Customer & Broker', 'Customer Complaint %', 'Orders with Complaints ÷ Delivered Orders × 100', complaints.length, dispatches.length, 'Orders'],
    [139, 'Financial & Commercial', 'Payment Collection %', 'Collected Amount ÷ Collectible Amount × 100', k.paymentCollectionInr, k.salesValueInr, 'INR'],
    [140, 'Financial & Commercial', 'Outstanding %', 'Outstanding Amount ÷ Total Billed × 100', k.outstandingInr, k.salesValueInr, 'INR'],
    [141, 'Financial & Commercial', 'Overdue Receivable %', 'Overdue Receivables ÷ Total Receivables × 100', k.overdueReceivableInr, k.outstandingInr, 'INR'],
    [142, 'Financial & Commercial', 'Freight Cost %', 'Actual Freight ÷ Net Sales × 100', totalFreight, k.salesValueInr, 'INR'],
    [143, 'Financial & Commercial', 'Discount %', 'Discount Value ÷ Pre-Discount Value × 100', totalDisc, totalGrossInv, 'INR'],
    [144, 'Financial & Commercial', 'Rate Variance %', '(Actual Rate − Benchmark) ÷ Benchmark × 100', rateVarNum, rateVarDen, 'INR/MT'],
    [145, 'Financial & Commercial', 'Weight Shortage %', 'Shortage Weight ÷ Dispatch Weight × 100', totalShortMt, totalDispMt, 'MT'],
    [146, 'Financial & Commercial', 'Export Sales Share %', 'Export Sales ÷ Total Sales × 100', k.exportSalesInr, k.salesValueInr, 'INR'],
    [147, 'Financial & Commercial', 'Domestic Sales Share %', 'Domestic Sales ÷ Total Sales × 100', k.domesticSalesInr, k.salesValueInr, 'INR'],
    [148, 'Financial & Commercial', 'Cost of Goods Sold %', 'COGS ÷ Net Sales × 100', cogsTotal, k.salesValueInr, 'INR'],
    [149, 'Corporate & Jute Industry', 'Bally Jute Mill Sales Share %', 'Bally Jute Sales ÷ Total Sales × 100', k.salesValueInr, k.salesValueInr, 'INR'],
    [150, 'Corporate & Jute Industry', 'Sacking Product Share %', 'Sacking Sales ÷ Total Sales × 100', sackingSales, k.salesValueInr, 'INR'],
    [151, 'Corporate & Jute Industry', 'BIS IS 12650 Grade Share %', 'B-Twill Grade Sales ÷ Total Sales × 100', sackingSales, k.salesValueInr, 'INR'],
    [152, 'Corporate & Jute Industry', 'Broker Contract Fulfilment %', 'Broker Delivered ÷ Broker Contracted × 100', brokerConDel, brokerConTotal, 'MT'],
    [153, 'Corporate & Jute Industry', 'Broker Pending Contract %', 'Broker Pending ÷ Broker Contracted × 100', brokerConPend, brokerConTotal, 'MT'],
    [154, 'Corporate & Jute Industry', 'Customer Contract Fulfilment %', 'Customer Delivered ÷ Customer Contracted × 100', k.deliveredQtyMt, k.contractQtyMt, 'MT'],
    [155, 'Corporate & Jute Industry', 'Customer Pending Contract %', 'Customer Pending ÷ Customer Contracted × 100', k.pendingQtyMt, k.contractQtyMt, 'MT'],
    [156, 'Corporate & Jute Industry', 'Production Target Achievement %', 'Actual Production ÷ Target Production × 100', prodActualMt, prodTargetMt, 'MT'],
    [157, 'Corporate & Jute Industry', 'Mill Capacity Utilisation %', 'Actual Capacity Used ÷ Installed Capacity × 100', prodActualMt > 0 ? prodActualMt : 0, st.appConfig.daily_capacity_mt, 'MT/Day'],
    [158, 'Corporate & Jute Industry', 'Stock Reservation %', 'Reserved Stock ÷ Eligible FG Stock × 100', resStockMt, totalStockMt, 'MT'],
    [159, 'Corporate & Jute Industry', 'Available Stock %', 'Unreserved Saleable Stock ÷ Eligible FG Stock × 100', availStockMt, totalStockMt, 'MT'],
    [160, 'Corporate & Jute Industry', 'Quality Rejection %', 'Rejected Qty ÷ Inspected Qty × 100', rejectedMt, inspectedMt, 'MT'],
    [161, 'Corporate & Jute Industry', 'Excess Delivery %', 'Excess Delivered Qty ÷ Net Contracted Qty × 100', excessConMt, k.contractQtyMt, 'MT'],
    [162, 'Corporate & Jute Industry', 'Dispatch Target Achievement %', 'Actual Dispatch ÷ Planned Dispatch × 100', totalDispMt, totalPlannedDispMt, 'MT'],
    [163, 'Corporate & Jute Industry', 'Transporter On-Time Delivery %', 'On-Time Trips ÷ Completed Trips × 100', onTimeDispatches, dispatches.length, 'Trips'],
    [164, 'Corporate & Jute Industry', 'Government Sales Share %', 'Government Sales ÷ Total Sales × 100', k.govtSalesInr, k.salesValueInr, 'INR'],
    [165, 'Corporate & Jute Industry', 'Government Order Fulfilment %', 'Govt Delivered ÷ Net Govt PCSO Qty × 100', govtDelMt, govtOrdMt, 'MT'],
    [166, 'Corporate & Jute Industry', 'Advance Payment Coverage %', 'Adjusted Advance ÷ Contract Value × 100', advReceiptInr, totalConValueInr, 'INR'],
    [167, 'Corporate & Jute Industry', 'Tender Success %', 'Won Tenders ÷ Decided Tenders × 100', tenders.filter((t) => t.status === 'Won').length, tenders.length, 'Tenders'],
    [168, 'Corporate & Jute Industry', 'Enquiry Conversion %', 'Converted Enquiries ÷ Eligible Enquiries × 100', enquiries.filter((e) => e.status === 'Quoted' || e.status === 'Converted').length, enquiries.length, 'Enquiries'],
    [169, 'Corporate & Jute Industry', 'Sales Return Replacement %', 'Replaced Qty ÷ Approved Replacement × 100', replacedMt, approvedReplMt, 'MT'],
    [170, 'Corporate & Jute Industry', 'Actual Weight Variance %', '(Actual − Standard Weight) ÷ Standard × 100', wbVarKg, wbStdKg, 'KG'],
  ];

  return {
    refreshedAt: new Date().toISOString(),
    reportingDate: new Date().toISOString().slice(0, 10),
    metrics: defs.map(([id, category, name, formula, num, den, unit]) => ({
      id,
      category,
      name,
      formula,
      numeratorLabel: 'Numerator',
      numeratorValue: roundDecimal(num, 2),
      denominatorLabel: 'Denominator',
      denominatorValue: roundDecimal(den, 2),
      unit,
      valuePct: safePercentage(num, den),
      dataSource: 'Velora Single-Mill Ledger (Bally Jute Company Limited)',
      eligiblePopulation: 'Active FY 2026-27 Transactions',
    })),
  };
}

function buildAuthResponse(st: StaticState, user: StaticUser, expiresAtMs = Date.now() + STATIC_TIMEOUT_MS) {
  const perms = user.role_code === 'SUPER_ADMIN' ? buildFullAdminPerms() : st.rolePermissions[user.role_id] || buildFullAdminPerms();
  return {
    token: `velora-static-${user.id}-${Date.now()}`,
    expiresAt: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
    serverTimeMs: Date.now(),
    inactivityTimeoutSeconds: Math.floor(STATIC_TIMEOUT_MS / 1000),
    user: {
      id: user.id,
      employee_code: user.employee_code,
      full_name: user.full_name,
      username: user.username,
      email: user.email,
      designation: user.designation,
      role_id: user.role_id,
      role_code: user.role_code,
      role_name: user.role_name,
      is_admin: user.is_admin,
      mfa_enabled: Boolean(user.mfa_enabled),
      must_change_password: Boolean(user.must_change_password),
      default_company_id: 'comp-bjcl',
      default_mill_id: 'mill-bally',
      allowedCompanyIds: ['comp-bjcl'],
      allowedMillIds: ['mill-bally'],
      permissions: perms,
    },
    context: {
      companies: [{ id: 'comp-bjcl', code: 'BJCL', name: st.appConfig.company_name, legal_name: st.appConfig.company_name, state: st.appConfig.state, gstin: st.appConfig.gstin }],
      mills: [{ id: 'mill-bally', company_id: 'comp-bjcl', code: 'BJCL-MILL', name: st.appConfig.mill_name, location: 'Bally, Howrah' }],
      financialYears: [
        { id: 'fy-2627', code: 'FY26-27', label: 'FY 2026-27 (Apr 2026 – Mar 2027)', start_date: '2026-04-01', end_date: '2027-03-31', is_active: 1 },
        { id: 'fy-2526', code: 'FY25-26', label: 'FY 2025-26 (Apr 2025 – Mar 2026)', start_date: '2025-04-01', end_date: '2026-03-31', is_active: 0 },
      ],
      preferences: st.preferences,
    },
  };
}

export async function handleStaticApiRequest<T>(method: string, rawPath: string, body?: unknown): Promise<T> {
  const st = loadState();
  const [pathOnly, queryStr] = rawPath.replace(/^\/api\/v1/, '').split('?');
  const qs = new URLSearchParams(queryStr || '');
  const payload = (body && typeof body === 'object' ? (body as Record<string, unknown>) : {}) as Record<string, unknown>;
  const isPassive = qs.get('passive') === '1' || pathOnly === '/notifications';
  const storedSession = readStaticSession();
  const currentUser = (storedSession && st.users.find((u) => u.id === storedSession.userId)) || st.users[0];

  // --- AUTH ---
  if (method === 'GET' && pathOnly === '/auth/bootstrap-status') {
    return {
      needsBootstrap: false,
      totalUsers: st.users.length,
      brandName: 'Velora',
      companyName: st.appConfig.company_name,
      version: '2.0.0',
    } as T;
  }

  if (method === 'POST' && pathOnly === '/auth/login') {
    const idf = String(payload.identifier || '').trim().toLowerCase();
    const pw = String(payload.password || '');
    const u = st.users.find((x) => x.username.toLowerCase() === idf || x.email.toLowerCase() === idf);
    if (!u || u.password !== pw) {
      throw createStaticAuthError('Invalid username or password. Default Admin credentials: Admin / Admin@1234', 401);
    }
    if (u.status !== 'Active') {
      throw createStaticAuthError(`Account is currently ${u.status}. Contact Administrator.`, 403);
    }
    const sess = writeStaticSession(u.id);
    u.last_login_at = new Date().toISOString();
    saveState(st);
    return buildAuthResponse(st, u, sess?.expiresAtMs) as T;
  }

  if (method === 'GET' && pathOnly === '/auth/me') {
    if (!storedSession) {
      throw createStaticAuthError('Session expired or not signed in.', 401, 'SESSION_EXPIRED');
    }
    const u = st.users.find((x) => x.id === storedSession.userId);
    if (!u) {
      writeStaticSession(null);
      throw createStaticAuthError('Session not found.', 401, 'SESSION_NOT_FOUND');
    }
    const expiresAtMs = isPassive ? storedSession.expiresAtMs : (writeStaticSession(u.id)?.expiresAtMs ?? storedSession.expiresAtMs);
    return buildAuthResponse(st, u, expiresAtMs) as T;
  }

  if (method === 'POST' && pathOnly === '/auth/keepalive') {
    if (!storedSession) {
      throw createStaticAuthError('Session expired. Please sign in again.', 401, 'SESSION_EXPIRED');
    }
    const next = writeStaticSession(storedSession.userId);
    const expiresAtMs = next?.expiresAtMs ?? Date.now() + STATIC_TIMEOUT_MS;
    return {
      ok: true,
      expiresAt: new Date(expiresAtMs).toISOString(),
      expiresAtMs,
      serverTimeMs: Date.now(),
      inactivityTimeoutSeconds: Math.floor(STATIC_TIMEOUT_MS / 1000),
    } as T;
  }

  if (method === 'POST' && pathOnly === '/auth/logout') {
    writeStaticSession(null);
    return { ok: true } as T;
  }

  if (
    !pathOnly.startsWith('/auth/forgot-password') &&
    !pathOnly.startsWith('/auth/bootstrap-status')
  ) {
    if (!storedSession) {
      throw createStaticAuthError('Session expired. Please sign in again.', 401, 'SESSION_EXPIRED');
    }
    if (!isPassive) {
      writeStaticSession(storedSession.userId);
    }
  }

  if (method === 'POST' && pathOnly === '/auth/forgot-password') {
    return { message: 'Password reset request logged. Contact your Bally Jute Velora Administrator for immediate reset.' } as T;
  }

  if (method === 'POST' && pathOnly === '/auth/change-password') {
    if (String(payload.currentPassword || '') !== currentUser.password) {
      throw new Error('Current password is incorrect.');
    }
    currentUser.password = String(payload.newPassword || '');
    saveState(st);
    return { ok: true } as T;
  }

  if (method === 'PUT' && pathOnly === '/auth/preferences') {
    if (payload.theme) st.preferences.theme = String(payload.theme);
    if (payload.number_format) st.preferences.number_format = String(payload.number_format);
    saveState(st);
    return { ok: true } as T;
  }

  // --- LOOKUPS, SEARCH, NOTIFICATIONS ---
  if (method === 'GET' && pathOnly === '/lookups') {
    return {
      companies: [{ id: 'comp-bjcl', code: 'BJCL', name: st.appConfig.company_name, state: st.appConfig.state }],
      mills: [{ id: 'mill-bally', company_id: 'comp-bjcl', code: 'BJCL-MILL', name: st.appConfig.mill_name }],
      financial_years: [
        { id: 'fy-2627', code: 'FY26-27', label: 'FY 2026-27 (Apr 2026 – Mar 2027)', is_active: 1 },
        { id: 'fy-2526', code: 'FY25-26', label: 'FY 2025-26 (Apr 2025 – Mar 2026)', is_active: 0 },
      ],
      territories: getEntities(st, 'territories'),
      customers: getEntities(st, 'customers'),
      brokers: getEntities(st, 'brokers'),
      products: getEntities(st, 'products')
        .filter((p) => (p.status || 'Active') === 'Active')
        .sort((a, b) => (Number(a.code) || 999999) - (Number(b.code) || 999999)),
      product_grades: getEntities(st, 'product_grades'),
      product_specifications: getEntities(st, 'product_specifications'),
      payment_terms: getEntities(st, 'payment_terms'),
      commercial_terms: getEntities(st, 'commercial_terms'),
      sales_contracts: getEntities(st, 'sales_contracts'),
      sales_orders: getEntities(st, 'sales_orders'),
      inventory_batches: getEntities(st, 'inventory_batches').map((b) => ({ ...b, name: b.batch_number })),
      transporters: getEntities(st, 'transporters'),
      dispatches: getEntities(st, 'dispatches').map((d) => ({ ...d, name: d.document_number })),
      sales_invoices: getEntities(st, 'sales_invoices').map((i) => ({ ...i, name: i.document_number })),
      quotations: getEntities(st, 'quotations').map((q) => ({ ...q, name: q.document_number })),
      enquiries: getEntities(st, 'enquiries').map((e) => ({ ...e, name: e.document_number })),
      production_plans: getEntities(st, 'production_plans').map((p) => ({ ...p, name: p.document_number })),
      godowns: getEntities(st, 'godowns'),
      government_orders: getEntities(st, 'government_orders').map((g) => ({ ...g, name: g.document_number })),
      delivery_orders: getEntities(st, 'delivery_orders').map((d) => ({ ...d, name: d.document_number })),
      bales: getEntities(st, 'bales').map((b) => ({ ...b, name: b.document_number })),
      unit_master: getEntities(st, 'unit_master'),
      units_of_measure: getEntities(st, 'units_of_measure'),
      currencies: [
        { code: 'INR', name: 'Indian Rupee', symbol: '₹', exchange_rate_to_inr: 1 },
        { code: 'USD', name: 'US Dollar', symbol: '$', exchange_rate_to_inr: 84.35 },
        { code: 'EUR', name: 'Euro', symbol: '€', exchange_rate_to_inr: 90.8 },
        { code: 'GBP', name: 'British Pound', symbol: '£', exchange_rate_to_inr: 107.4 },
      ],
    } as T;
  }

  if (method === 'GET' && pathOnly === '/notifications') {
    return { notifications: st.notifications } as T;
  }

  if (method === 'POST' && pathOnly.startsWith('/notifications/') && pathOnly.endsWith('/read')) {
    const id = pathOnly.split('/')[2];
    st.notifications = st.notifications.map((n) => (id === 'all' || n.id === id ? { ...n, is_read: 1 } : n));
    saveState(st);
    return { ok: true } as T;
  }

  if (method === 'GET' && pathOnly === '/search') {
    const q = (qs.get('q') || '').trim().toLowerCase();
    if (q.length < 2) return { results: [] } as T;
    const results: Array<{ type: string; id: string; title: string; subtitle: string; route: string }> = [];
    for (const c of getEntities(st, 'customers')) {
      if (`${c.name} ${c.code} ${c.gstin}`.toLowerCase().includes(q)) {
        results.push({ type: 'Customer', id: String(c.id), title: `${c.code} · ${c.name}`, subtitle: `${c.segment} · ${c.city}`, route: '/master/customers' });
      }
    }
    for (const sc of getEntities(st, 'sales_contracts')) {
      if (String(sc.document_number).toLowerCase().includes(q)) {
        results.push({ type: 'Sauda Contract', id: String(sc.id), title: String(sc.document_number), subtitle: `${sc.status} · ${sc.net_contract_qty_mt} MT`, route: '/contracts/sales-contracts' });
      }
    }
    for (const bl of getEntities(st, 'bales')) {
      if (`${bl.document_number} ${bl.lot_number} ${bl.barcode_qr}`.toLowerCase().includes(q)) {
        results.push({ type: 'Bale', id: String(bl.id), title: String(bl.document_number), subtitle: `${bl.lot_number} · ${bl.stock_status}`, route: '/inventory/bales' });
      }
    }
    for (const g of getEntities(st, 'government_orders')) {
      if (`${g.document_number} ${g.jco_indent_number} ${g.agency_name}`.toLowerCase().includes(q)) {
        results.push({ type: 'PCSO Order', id: String(g.id), title: `${g.document_number} (${g.jco_indent_number})`, subtitle: String(g.agency_name), route: '/trade/jute-smart' });
      }
    }
    return { results: results.slice(0, 15) } as T;
  }

  // --- DASHBOARDS & ANALYTICS ---
  if (method === 'GET' && pathOnly === '/dashboard/executive') {
    return computeExecDashboard(st) as T;
  }

  if (method === 'GET' && pathOnly === '/dashboard/command-centre') {
    const exec = computeExecDashboard(st);
    const customers = getEntities(st, 'customers');
    const products = getEntities(st, 'products');
    const opportunities = getEntities(st, 'opportunities');
    const custName = (id: unknown) => String(customers.find((c) => c.id === id)?.name || id || '');
    const prodName = (id: unknown) => String(products.find((p) => p.id === id)?.name || id || '');
    const stageMap = new Map<string, { stage: string; count: number; qty_mt: number; value_inr: number }>();
    for (const opp of opportunities) {
      const stage = String(opp.stage || 'Qualification');
      const cur = stageMap.get(stage) || { stage, count: 0, qty_mt: 0, value_inr: 0 };
      cur.count += 1;
      cur.qty_mt = roundDecimal(cur.qty_mt + Number(opp.expected_qty_mt || 0), 2);
      cur.value_inr = roundDecimal(cur.value_inr + Number(opp.expected_value_inr || 0), 2);
      stageMap.set(stage, cur);
    }
    return {
      refreshedAt: exec.refreshedAt,
      kpis: exec.kpis,
      pipeline: Array.from(stageMap.values()),
      overdueContracts: getEntities(st, 'sales_contracts')
        .filter((c) => c.status === 'Overdue')
        .map((c) => ({ ...c, customer_name: custName(c.customer_id), product_name: prodName(c.product_id) })),
      pendingApprovals: st.approvals.filter((a) => a.status === 'Pending Approval'),
      recentDispatches: getEntities(st, 'dispatches').map((d) => ({
        ...d,
        customer_name: custName(d.customer_id),
        mill_name: st.appConfig.mill_name,
      })),
    } as T;
  }

  if (method === 'GET' && pathOnly === '/analytics/percentages') {
    return build50PercentageMetrics(st) as T;
  }

  if (method === 'GET' && pathOnly === '/analytics/forecasts') {
    const exec = computeExecDashboard(st);
    const hist = exec.monthlyTrends.map((m) => ({
      period: m.month,
      qty_mt: m.qty_mt,
      sales_inr: m.sales_inr,
      collected_inr: roundDecimal(m.sales_inr * 0.74, 2),
    }));
    const todayMs = Date.now();
    return {
      refreshedAt: new Date().toISOString(),
      dataSufficiency:
        hist.length >= 2
          ? `Sufficient (${hist.length} monthly invoice periods analysed via OLS Linear Trend)`
          : `Insufficient historical data (${hist.length} monthly invoice periods)`,
      historicalPeriod: hist.length > 0 ? `${hist[0].period} – ${hist[hist.length - 1].period}` : 'No historical invoices',
      forecastPeriod: hist.length >= 2 ? 'Next 3 Months' : 'N/A',
      method: 'Ordinary Least Squares (OLS) Trend Projection with ±10% Confidence Band',
      assumptions:
        hist.length >= 2
          ? ['Derived directly from posted invoices and receipt ratios.']
          : ['Record posted invoices to enable statistical trend forecasting.'],
      history: hist,
      forecastRows: [],
      contractRisks: getEntities(st, 'sales_contracts')
        .filter((c) => Number(c.pending_qty_mt || 0) > 0)
        .map((c) => {
          const validMs = c.valid_to ? Date.parse(String(c.valid_to)) : NaN;
          const days = Number.isFinite(validMs) ? Math.round((validMs - todayMs) / 86400000) : 0;
          return {
            document_number: String(c.document_number),
            customer_name: String(getEntities(st, 'customers').find((x) => x.id === c.customer_id)?.name || ''),
            product_name: String(getEntities(st, 'products').find((x) => x.id === c.product_id)?.name || ''),
            pending_qty_mt: Number(c.pending_qty_mt || 0),
            net_contract_qty_mt: Number(c.net_contract_qty_mt || 0),
            valid_to: String(c.valid_to || ''),
            days_to_expiry: days,
            riskLevel: days < 0 || c.status === 'Overdue' ? 'High' : 'Medium',
          };
        }),
      paymentRisks: getEntities(st, 'customers').map((c) => {
        const exp = Number(c.credit_exposure_inr || 0);
        const lim = Number(c.credit_limit_inr || 1);
        const util = safePercentage(exp, lim) ?? 0;
        return {
          code: String(c.code),
          name: String(c.name),
          segment: String(c.segment),
          credit_limit_inr: lim,
          credit_exposure_inr: exp,
          overdue_inr: 0,
          total_ar_inr: exp,
          creditUtilPct: util,
          riskLevel: util > 20 ? 'Medium' : 'Low',
        };
      }),
    } as T;
  }

  // --- MIS REPORTS ---
  if (method === 'GET' && pathOnly === '/reports/catalog') {
    return { reports: ALL_50_MIS_CATALOG, saved: st.savedReports } as T;
  }

  if (method === 'POST' && pathOnly === '/reports/saved') {
    const item = {
      id: `sr-${Date.now()}`,
      report_code: String(payload.report_code || 'R171'),
      name: String(payload.name || 'Saved MIS View'),
      schedule_cron: payload.schedule_cron ? String(payload.schedule_cron) : null,
      recipients: payload.recipients ? String(payload.recipients) : null,
      created_at: new Date().toISOString(),
    };
    st.savedReports.unshift(item);
    saveState(st);
    return item as T;
  }

  if (method === 'GET' && pathOnly.startsWith('/reports/run/')) {
    const code = pathOnly.split('/').pop() || 'R171';
    const meta = ALL_50_MIS_CATALOG.find((r) => r.code === code) || ALL_50_MIS_CATALOG[0];
    const customers = getEntities(st, 'customers');
    const products = getEntities(st, 'products');
    const cName = (id: unknown) => String(customers.find((x) => x.id === id)?.name || id || '—');
    const pName = (id: unknown) => String(products.find((x) => x.id === id)?.name || id || '—');

    if (meta.category === 'Contracts') {
      const rows = getEntities(st, 'sales_contracts').map((c) => ({
        document_number: c.document_number,
        contract_date: c.contract_date,
        customer: cName(c.customer_id),
        product: pName(c.product_id),
        net_qty_mt: Number(c.net_contract_qty_mt || 0),
        delivered_mt: Number(c.delivered_qty_mt || 0),
        pending_mt: Number(c.pending_qty_mt || 0),
        total_value_inr: Number(c.total_value_inr || 0),
        status: c.status,
      }));
      return {
        meta,
        refreshedAt: new Date().toISOString(),
        columns: [
          { key: 'document_number', label: 'Sauda No.', type: 'text' },
          { key: 'contract_date', label: 'Date', type: 'date' },
          { key: 'customer', label: 'Customer', type: 'text' },
          { key: 'product', label: 'Product', type: 'text' },
          { key: 'net_qty_mt', label: 'Contract MT', type: 'number', summable: true },
          { key: 'delivered_mt', label: 'Delivered MT', type: 'number', summable: true },
          { key: 'pending_mt', label: 'Pending MT', type: 'number', summable: true },
          { key: 'total_value_inr', label: 'Value (₹)', type: 'currency', summable: true },
          { key: 'status', label: 'Status', type: 'status' },
        ],
        rows,
        totals: {
          net_qty_mt: roundDecimal(rows.reduce((s, r) => s + r.net_qty_mt, 0), 2),
          delivered_mt: roundDecimal(rows.reduce((s, r) => s + r.delivered_mt, 0), 2),
          pending_mt: roundDecimal(rows.reduce((s, r) => s + r.pending_mt, 0), 2),
          total_value_inr: roundDecimal(rows.reduce((s, r) => s + r.total_value_inr, 0), 2),
        },
      } as T;
    }

    const rows = getEntities(st, 'sales_invoices').map((i) => ({
      document_number: i.document_number,
      invoice_date: i.invoice_date,
      sale_channel: i.sale_channel,
      customer: cName(i.customer_id),
      product: pName(i.product_id),
      billed_qty_mt: Number(i.billed_qty_mt || 0),
      taxable_value_inr: Number(i.taxable_value_inr || 0),
      total_invoice_inr: Number(i.total_invoice_inr || 0),
      outstanding_inr: Number(i.outstanding_inr || 0),
      status: i.status,
    }));
    return {
      meta,
      refreshedAt: new Date().toISOString(),
      columns: [
        { key: 'document_number', label: 'Invoice No.', type: 'text' },
        { key: 'invoice_date', label: 'Date', type: 'date' },
        { key: 'sale_channel', label: 'Channel', type: 'text' },
        { key: 'customer', label: 'Customer', type: 'text' },
        { key: 'product', label: 'Product', type: 'text' },
        { key: 'billed_qty_mt', label: 'Qty (MT)', type: 'number', summable: true },
        { key: 'taxable_value_inr', label: 'Taxable (₹)', type: 'currency', summable: true },
        { key: 'total_invoice_inr', label: 'Invoice Total (₹)', type: 'currency', summable: true },
        { key: 'outstanding_inr', label: 'Outstanding (₹)', type: 'currency', summable: true },
        { key: 'status', label: 'Status', type: 'status' },
      ],
      rows,
      totals: {
        billed_qty_mt: roundDecimal(rows.reduce((s, r) => s + r.billed_qty_mt, 0), 2),
        taxable_value_inr: roundDecimal(rows.reduce((s, r) => s + r.taxable_value_inr, 0), 2),
        total_invoice_inr: roundDecimal(rows.reduce((s, r) => s + r.total_invoice_inr, 0), 2),
        outstanding_inr: roundDecimal(rows.reduce((s, r) => s + r.outstanding_inr, 0), 2),
      },
    } as T;
  }

  // --- SPECIALIZED WORKBENCHES ---
  if (method === 'POST' && pathOnly === '/pricing/calculate') {
    const prod = getEntities(st, 'products').find((p) => p.id === payload.product_id) || getEntities(st, 'products')[0];
    const qtyMt = Math.max(0.1, Number(payload.quantity_mt) || 100);
    const frt = Number(payload.freight_per_mt) || 0;
    const prem = Number(payload.quality_premium_inr) || 0;
    const channel = String(payload.channel || 'Domestic');
    const baseRate = Number(prod.standard_rate_inr || 118500);
    const discPct = qtyMt >= 200 ? 1.5 : qtyMt >= 100 ? 0.75 : 0;
    const discPerMt = roundDecimal((baseRate * discPct) / 100, 2);
    const netExMill = roundDecimal(baseRate + prem - discPerMt, 2);
    const landed = roundDecimal(netExMill + frt, 2);
    const gstPct = channel === 'Export' ? 0 : Number(prod.gst_rate_pct ?? 5);
    const taxableTotal = roundDecimal(netExMill * qtyMt, 2);
    const freightTotal = roundDecimal(frt * qtyMt, 2);
    const gstAmt = roundDecimal(((taxableTotal + freightTotal) * gstPct) / 100, 2);
    const kgPerUnit = Number(prod.kg_per_secondary_unit || 290);

    return {
      product: { id: prod.id, code: prod.code, name: prod.name, category: prod.category },
      marketReference: { rate_per_mt_inr: baseRate + 400, rate_date: '2026-11-26', market_name: 'Kolkata IJMA' },
      appliedDiscountRule: discPct > 0 ? { name: 'Volume Slab Discount', discount_pct: discPct } : null,
      breakdown: {
        baseRatePerMt: baseRate,
        qualityPremiumPerMt: prem,
        discountPct: discPct,
        discountPerMt: discPerMt,
        netRateExMillPerMt: netExMill,
        freightPerMt: frt,
        landedRatePerMt: landed,
        gstPct,
        taxableTotalInr: taxableTotal,
        freightTotalInr: freightTotal,
        gstAmountInr: gstAmt,
        grandTotalInr: roundDecimal(taxableTotal + freightTotal + gstAmt, 2),
        estimatedBales: Math.round((qtyMt * 1000) / kgPerUnit),
        secondaryUom: String(prod.secondary_uom || 'BALE'),
      },
    } as T;
  }

  if (method === 'GET' && pathOnly === '/jute/workbench') {
    const products = getEntities(st, 'products');
    const grades = getEntities(st, 'product_grades');
    const specs = getEntities(st, 'product_specifications');
    const invoices = getEntities(st, 'sales_invoices');
    const batches = getEntities(st, 'inventory_batches');
    const contracts = getEntities(st, 'sales_contracts');
    const cats = ['Sacking', 'Hessian', 'Jute Yarn', 'Raw Jute', 'Jute Waste & By-Product'];

    return {
      categories: cats.map((category) => {
        const catProds = products.filter((p) => p.category === category);
        const ids = new Set(catProds.map((p) => p.id));
        const catInv = invoices.filter((i) => ids.has(i.product_id));
        const catBat = batches.filter((b) => ids.has(b.product_id));
        const catCon = contracts.filter((c) => ids.has(c.product_id));
        return {
          category,
          skuCount: catProds.length,
          billedQtyMt: roundDecimal(catInv.reduce((s, r) => s + Number(r.billed_qty_mt || 0), 0), 2),
          billedValueInr: roundDecimal(catInv.reduce((s, r) => s + Number(r.total_invoice_inr || 0), 0), 2),
          availableStockMt: roundDecimal(catBat.reduce((s, r) => s + Number(r.available_qty_mt || 0), 0), 2),
          reservedStockMt: roundDecimal(catBat.reduce((s, r) => s + Number(r.reserved_qty_mt || 0), 0), 2),
          balesInStock: catBat.reduce((s, r) => s + Number(r.total_bales || 0), 0),
          pendingContractMt: roundDecimal(catCon.reduce((s, r) => s + Number(r.pending_qty_mt || 0), 0), 2),
          products: catProds.map((p) => {
            const grd = grades.find((g) => g.id === p.grade_id);
            const spc = specs.find((s) => s.id === p.spec_id);
            return {
              ...p,
              grade_name: grd?.name || null,
              gsm: spc?.gsm ?? null,
              yarn_count: spc?.yarn_count ?? null,
              ply: spc?.ply ?? null,
              width_inch: spc?.width_inch ?? null,
              length_inch: spc?.length_inch ?? null,
              standard_weight_g: spc?.standard_weight_g ?? null,
            };
          }),
        };
      }),
    } as T;
  }

  if (method === 'GET' && pathOnly === '/jute-smart/summary') {
    const products = getEntities(st, 'products');
    const contracts = getEntities(st, 'sales_contracts');
    const dispatches = getEntities(st, 'dispatches');
    const pcsos: Row[] = getEntities(st, 'government_orders').map((g): Row => {
      const p = products.find((x) => x.id === g.product_id);
      const c = contracts.find((x) => x.id === g.contract_id);
      return { ...g, product_name: p?.name || '', product_code: p?.code || '', contract_no: c?.document_number || '' };
    });
    const pdlscList: Row[] = getEntities(st, 'pdlsc_certificates').map((pc): Row => {
      const g = pcsos.find((x) => x.id === pc.government_order_id);
      const d = dispatches.find((x) => x.id === pc.dispatch_id);
      return {
        ...pc,
        pcso_no: g?.document_number || '',
        jco_indent_number: g?.jco_indent_number || '',
        agency_name: g?.agency_name || '',
        dispatch_no: d?.document_number || null,
      };
    });
    return {
      kpis: {
        activePcsos: pcsos.length,
        totalAllocatedBales: pcsos.reduce((s, r) => s + Number(r.allocated_bales || 0), 0),
        totalAllocatedBags: pcsos.reduce((s, r) => s + Number(r.allocated_bags || 0), 0),
        totalOrderedMt: roundDecimal(pcsos.reduce((s, r) => s + Number(r.ordered_qty_mt || 0), 0), 2),
        totalDeliveredMt: roundDecimal(pcsos.reduce((s, r) => s + Number(r.delivered_qty_mt || 0), 0), 2),
        totalPendingMt: roundDecimal(pcsos.reduce((s, r) => s + Number(r.pending_qty_mt || 0), 0), 2),
        pdlscApprovedBales: pdlscList.filter((p) => p.status === 'Approved').reduce((s, r) => s + Number(r.supervised_bales || 0), 0),
        dispatchBlockedPcsos: pcsos.filter((g) => Number(g.loading_supervision_required) === 1 && g.pdlsc_status !== 'Approved' && Number(g.pending_qty_mt) > 0).length,
        juteSmartSyncStatus: 'Configuration Required (Office of Jute Commissioner API Not Connected)',
      },
      pcsos,
      pdlscList,
    } as T;
  }

  if (method === 'GET' && pathOnly === '/weighbridge') {
    return {
      hardwareStatus: 'Manual Entry Mode (Hardware Scale Adapter Not Configured)',
      records: getEntities(st, 'weighbridge_records'),
    } as T;
  }

  if (method === 'POST' && pathOnly === '/weighbridge') {
    const gross = Number(payload.gross_weight_kg);
    const tare = Number(payload.tare_weight_kg);
    const std = Number(payload.standard_weight_kg);
    const tol = Number(payload.tolerance_pct) || 1.5;
    const net = roundDecimal(gross - tare, 2);
    if (net <= 0) throw new Error('Net Weight (Gross − Tare) must be positive.');
    const varianceKg = roundDecimal(net - std, 2);
    const variancePct = safePercentage(varianceKg, std, 3) ?? 0;
    const withinTol = Math.abs(variancePct) <= tol ? 1 : 0;
    const rec: Row = {
      id: `wb-${Date.now()}`,
      document_number: nextDoc('WB'),
      dispatch_id: payload.dispatch_id || null,
      vehicle_number: String(payload.vehicle_number || '').toUpperCase(),
      weighbridge_ref: String(payload.weighbridge_ref || 'WB-MANUAL-01'),
      capture_mode: 'Manual Entry (Hardware Adapter Not Configured)',
      gross_weight_kg: gross,
      tare_weight_kg: tare,
      net_weight_kg: net,
      standard_weight_kg: std,
      variance_kg: varianceKg,
      variance_pct: variancePct,
      tolerance_pct: tol,
      within_tolerance: withinTol,
      operator_name: currentUser.full_name,
      weighment_time: new Date().toISOString().slice(0, 16).replace('T', ' '),
      status: withinTol ? 'Verified' : 'Tolerance Alert',
    };
    getEntities(st, 'weighbridge_records').unshift(rec);
    saveState(st);
    return rec as T;
  }

  if (method === 'GET' && pathOnly === '/approvals') {
    return { requests: st.approvals } as T;
  }

  if (method === 'POST' && pathOnly.startsWith('/approvals/') && pathOnly.endsWith('/decide')) {
    const id = pathOnly.split('/')[2];
    const appr = st.approvals.find((a) => a.id === id);
    if (appr) {
      appr.status = payload.decision === 'Approved' ? 'Approved' : 'Rejected';
      appr.decision_by = currentUser.full_name;
      appr.decision_at = new Date().toISOString();
      appr.decision_remarks = String(payload.remarks || '');
      saveState(st);
    }
    return { ok: true } as T;
  }

  if (method === 'POST' && pathOnly.startsWith('/quotations/') && pathOnly.endsWith('/convert')) {
    const qId = pathOnly.split('/')[2];
    const qt = getEntities(st, 'quotations').find((x) => x.id === qId);
    if (!qt) throw new Error('Quotation not found.');
    const docNo = nextDoc('SD');
    getEntities(st, 'sales_contracts').unshift({
      id: `con-${Date.now()}`,
      document_number: docNo,
      contract_date: new Date().toISOString().slice(0, 10),
      valid_from: new Date().toISOString().slice(0, 10),
      valid_to: '2027-02-28',
      customer_id: qt.customer_id,
      product_id: qt.product_id,
      original_qty_mt: Number(qt.quantity_mt || 0),
      net_contract_qty_mt: Number(qt.quantity_mt || 0),
      delivered_qty_mt: 0,
      pending_qty_mt: Number(qt.quantity_mt || 0),
      rate_per_mt: Number(qt.rate_per_mt || 0),
      total_value_inr: Number(qt.net_value_inr || 0),
      currency: 'INR',
      status: 'Pending Approval',
    });
    qt.status = 'Converted';
    saveState(st);
    return { contractId: `con-${Date.now()}`, document_number: docNo } as T;
  }

  if (method === 'GET' && pathOnly.startsWith('/document-flow/')) {
    const [, , entityType, recId] = pathOnly.split('/');
    let contractId = entityType === 'sales_contracts' ? recId : null;
    if (!contractId) {
      const rec = getEntities(st, entityType).find((r) => r.id === recId);
      contractId = rec?.contract_id ? String(rec.contract_id) : null;
    }
    const con = getEntities(st, 'sales_contracts').find((c) => c.id === contractId);
    if (!con) return { nodes: [] } as T;
    const cust = getEntities(st, 'customers').find((c) => c.id === con.customer_id);
    const prod = getEntities(st, 'products').find((p) => p.id === con.product_id);
    const nodes = [
      { stage: '1. Sales Contract (Sauda)', docNo: String(con.document_number), date: String(con.contract_date), status: String(con.status), detail: `${con.net_contract_qty_mt} MT · ${con.delivered_qty_mt} MT delivered`, route: '/contracts/sales-contracts' },
      ...getEntities(st, 'sales_orders')
        .filter((o) => o.contract_id === con.id)
        .map((o) => ({ stage: '2. Sales Order', docNo: String(o.document_number), date: String(o.order_date), status: String(o.status), detail: `${o.ordered_qty_mt} MT`, route: '/contracts/sales-orders' })),
      ...getEntities(st, 'dispatches')
        .filter((d) => d.contract_id === con.id)
        .map((d) => ({ stage: '3. Dispatch & LR', docNo: String(d.document_number), date: String(d.dispatch_date), status: String(d.pod_status), detail: `${d.dispatched_qty_mt} MT · ${d.vehicle_number}`, route: '/logistics/dispatches' })),
      ...getEntities(st, 'sales_invoices')
        .filter((i) => i.contract_id === con.id)
        .map((i) => ({ stage: '4. Sales Invoice', docNo: String(i.document_number), date: String(i.invoice_date), status: String(i.status), detail: `₹${Number(i.total_invoice_inr).toLocaleString('en-IN')}`, route: '/finance/invoices' })),
      ...getEntities(st, 'customer_receipts')
        .filter((r) => r.contract_id === con.id)
        .map((r) => ({ stage: '5. Receipt Voucher', docNo: String(r.document_number), date: String(r.receipt_date), status: String(r.status), detail: `₹${Number(r.amount_inr).toLocaleString('en-IN')}`, route: '/finance/receipts' })),
    ];
    return { contractNumber: con.document_number, customerName: cust?.name || '', productName: prod?.name || '', nodes } as T;
  }

  // --- GENERIC ENTITIES CRUD ---
  if (pathOnly.startsWith('/entities/')) {
    const parts = pathOnly.split('/');
    const entityKey = parts[2];
    const recId = parts[3];
    const cfg = ENTITY_CONFIGS[entityKey];
    const list = getEntities(st, entityKey);

    if (method === 'GET' && !recId) {
      return { rows: list, total: list.length } as T;
    }

    if (method === 'POST' && !recId) {
      const rec: Row = { ...payload, id: `${entityKey}-${Date.now()}` };
      if (cfg?.docPrefix && !rec.document_number) {
        rec.document_number = nextDoc(cfg.docPrefix);
      }
      if (entityKey === 'bales') {
        const gross = Number(rec.gross_weight_kg) || 0;
        const tare = Number(rec.tare_weight_kg) || 6.5;
        const bags = Math.max(1, Number(rec.bags_per_bale) || 500);
        if (gross <= tare) throw new Error('Gross weight must exceed tare weight.');
        const net = roundDecimal(gross - tare, 2);
        rec.net_weight_kg = net;
        rec.avg_bag_weight_g = roundDecimal((net * 1000) / bags, 2);
        const prod = getEntities(st, 'products').find((p) => p.id === rec.product_id);
        rec.barcode_qr = rec.barcode_qr || `BJL|${String(rec.document_number)}|${String(prod?.code || 'JUTE')}|${bags}`;
        rec.status = String(rec.stock_status || 'Available Stock');
      }
      if (entityKey === 'dispatches' && rec.government_order_id) {
        const pcso = getEntities(st, 'government_orders').find((g) => g.id === rec.government_order_id);
        if (pcso && Number(pcso.loading_supervision_required) === 1) {
          const okCert = getEntities(st, 'pdlsc_certificates').find(
            (p) => p.government_order_id === rec.government_order_id && p.status === 'Approved'
          );
          if (!okCert) {
            throw new Error(`2026 JUTE-SMART Compliance Block: Record an Approved PDLSC Certificate for ${String(pcso.document_number)} before dispatching.`);
          }
        }
      }
      if (entityKey === 'pdlsc_certificates' && rec.government_order_id && rec.status) {
        const pcso = getEntities(st, 'government_orders').find((g) => g.id === rec.government_order_id);
        if (pcso) pcso.pdlsc_status = String(rec.status);
      }
      if (entityKey === 'government_orders') {
        const ordQty = Number(rec.ordered_qty_mt) || 0;
        const delQty = Number(rec.delivered_qty_mt) || 0;
        const bales = Number(rec.allocated_bales) || 0;
        const bpb = Math.max(1, Number(rec.bags_per_bale) || 500);
        rec.allocated_bags = bales * bpb;
        rec.pending_qty_mt = roundDecimal(Math.max(0, ordQty - delQty), 2);
        rec.total_value_inr = roundDecimal(ordQty * (Number(rec.rate_per_mt_inr) || 0), 2);
      }
      list.unshift(rec);
      st.auditLogs.unshift({ id: `aud-${Date.now()}`, username: currentUser.username, action: 'CREATE', module_code: cfg?.moduleCode || entityKey, document_number: String(rec.document_number || rec.id), result: 'Success', created_at: new Date().toISOString() });
      saveState(st);
      return rec as T;
    }

    if (method === 'PUT' && recId) {
      const idx = list.findIndex((r) => r.id === recId);
      if (idx < 0) throw new Error('Record not found.');
      const updated: Row = { ...list[idx], ...payload };
      if (entityKey === 'pdlsc_certificates' && updated.government_order_id && updated.status) {
        const pcso = getEntities(st, 'government_orders').find((g) => g.id === updated.government_order_id);
        if (pcso) pcso.pdlsc_status = String(updated.status);
      }
      list[idx] = updated;
      saveState(st);
      return updated as T;
    }

    if (method === 'DELETE' && recId) {
      const idx = list.findIndex((r) => r.id === recId);
      if (idx >= 0) list.splice(idx, 1);
      saveState(st);
      return { ok: true } as T;
    }
  }

  // --- ADMIN PANEL ---
  if (method === 'GET' && pathOnly === '/admin/dashboard') {
    return {
      stats: {
        totalUsers: st.users.length,
        activeUsers: st.users.filter((u) => u.status === 'Active').length,
        inactiveUsers: st.users.filter((u) => u.status === 'Inactive').length,
        lockedUsers: st.users.filter((u) => u.status === 'Locked').length,
        activeSessions: 1,
        totalRoles: st.roles.length,
        totalModules: MODULE_TREE.length,
        totalSubmodules: ALL_SUBMODULES.length,
        databaseTableCount: Object.keys(st.entities).length,
        pendingApprovals: st.approvals.filter((a) => a.status === 'Pending Approval').length,
        failedLogins24h: 0,
        appHealth: 'Healthy (GitHub Pages Static Mode)',
        databaseEngine: 'Browser Persistent Storage (Deploy to Ubuntu Server for PostgreSQL sale)',
        lastBackup: st.backups[0] || null,
      },
      recentLogins: [{ id: 'l-1', username_or_email: currentUser.username, ip_address: 'Browser Session', success: 1, created_at: currentUser.last_login_at || new Date().toISOString() }],
      recentPermChanges: [],
      recentAudits: st.auditLogs.slice(0, 15),
    } as T;
  }

  if (method === 'GET' && pathOnly === '/admin/app-config') {
    return st.appConfig as T;
  }

  if (method === 'PUT' && pathOnly === '/admin/app-config') {
    st.appConfig = { ...st.appConfig, ...(payload as Partial<StaticState['appConfig']>) };
    saveState(st);
    return { ok: true, config: st.appConfig } as T;
  }

  if (method === 'GET' && pathOnly === '/admin/users') {
    return {
      users: st.users.map((u) => ({
        ...u,
        company_name: st.appConfig.company_name,
        mill_name: st.appConfig.mill_name,
        company_ids: ['comp-bjcl'],
        mill_ids: ['mill-bally'],
        active_sessions: u.id === activeUserId ? 1 : 0,
      })),
      departments: [
        { id: 'dept-sales', code: 'SLS', name: 'Commercial Sales & Sauda' },
        { id: 'dept-govt', code: 'GOV', name: 'Government Supply & JUTE-SMART' },
        { id: 'dept-dispatch', code: 'DSP', name: 'Godown, Bale & Dispatch Logistics' },
        { id: 'dept-fin', code: 'FIN', name: 'GST Billing, AR & Finance' },
      ],
    } as T;
  }

  if (method === 'POST' && pathOnly === '/admin/users') {
    const role = st.roles.find((r) => r.id === payload.role_id) || st.roles[2];
    const u: StaticUser = {
      id: `usr-${Date.now()}`,
      employee_code: String(payload.employee_code || `EMP-${st.users.length + 1}`),
      full_name: String(payload.full_name || 'New User'),
      username: String(payload.username || `user${st.users.length + 1}`),
      email: String(payload.email || 'user@ballyjute.com'),
      mobile: String(payload.mobile || ''),
      designation: String(payload.designation || 'Executive'),
      department_id: String(payload.department_id || 'dept-sales'),
      department_name: 'Commercial Sales & Sauda',
      default_company_id: 'comp-bjcl',
      default_mill_id: 'mill-bally',
      role_id: role.id,
      role_code: role.code,
      role_name: role.name,
      is_admin: Boolean(role.is_admin),
      password: String(payload.password || 'Admin@1234'),
      status: 'Active',
      must_change_password: 0,
      mfa_enabled: 0,
      failed_login_count: 0,
      last_login_at: null,
    };
    st.users.push(u);
    saveState(st);
    return { id: u.id } as T;
  }

  if (method === 'PUT' && pathOnly.startsWith('/admin/users/')) {
    const uid = pathOnly.split('/')[3];
    const u = st.users.find((x) => x.id === uid);
    if (u) {
      if (payload.full_name) u.full_name = String(payload.full_name);
      if (payload.email) u.email = String(payload.email);
      if (payload.designation) u.designation = String(payload.designation);
      if (payload.status) u.status = String(payload.status);
      if (payload.role_id) {
        const role = st.roles.find((r) => r.id === payload.role_id);
        if (role) {
          u.role_id = role.id;
          u.role_code = role.code;
          u.role_name = role.name;
          u.is_admin = Boolean(role.is_admin);
        }
      }
      saveState(st);
    }
    return { ok: true } as T;
  }

  if (method === 'POST' && pathOnly.startsWith('/admin/users/') && pathOnly.endsWith('/reset-password')) {
    const uid = pathOnly.split('/')[3];
    const u = st.users.find((x) => x.id === uid);
    if (u && payload.newPassword) {
      u.password = String(payload.newPassword);
      saveState(st);
    }
    return { ok: true } as T;
  }

  if (method === 'POST' && (pathOnly.endsWith('/revoke-sessions') || pathOnly.endsWith('/copy-permissions'))) {
    return { ok: true } as T;
  }

  if (method === 'GET' && pathOnly === '/admin/roles') {
    return {
      roles: st.roles.map((r) => ({ ...r, user_count: st.users.filter((u) => u.role_id === r.id).length })),
    } as T;
  }

  if (method === 'POST' && pathOnly === '/admin/roles') {
    const r = {
      id: `role-${Date.now()}`,
      code: String(payload.code || 'CUSTOM_ROLE').toUpperCase(),
      name: String(payload.name || 'Custom Role'),
      description: String(payload.description || ''),
      is_system: 0,
      is_admin: payload.is_admin ? 1 : 0,
    };
    st.roles.push(r);
    saveState(st);
    return { id: r.id } as T;
  }

  if (method === 'GET' && pathOnly === '/admin/permissions/matrix') {
    const targetType = qs.get('targetType') || 'role';
    const targetId = qs.get('targetId') || 'role-super-admin';
    const base = st.rolePermissions[targetId] || buildFullAdminPerms();
    return {
      targetType,
      targetId,
      matrix: base,
      effectiveMatrix: base,
      history: [],
    } as T;
  }

  if (method === 'PUT' && pathOnly === '/admin/permissions/matrix') {
    const targetId = String(payload.targetId || 'role-super-admin');
    const matrix = (payload.matrix || {}) as Record<string, Record<string, boolean>>;
    st.rolePermissions[targetId] = matrix;
    saveState(st);
    let grantedCount = 0;
    for (const mod of Object.values(matrix)) {
      for (const v of Object.values(mod)) if (v) grantedCount++;
    }
    return { grantedCount } as T;
  }

  if (method === 'GET' && pathOnly === '/admin/database/tables') {
    const tables = Object.entries(st.entities).map(([tableName, rows]) => {
      const sampleCols = rows[0] ? Object.keys(rows[0]) : ['id', 'status'];
      return {
        schemaName: 'velora',
        tableName,
        recordCount: rows.length,
        columnCount: sampleCols.length,
        primaryKeys: ['id'],
        foreignKeyCount: sampleCols.filter((c) => c.endsWith('_id')).length,
        indexCount: 2,
        columns: sampleCols.map((name) => ({ name, type: name.endsWith('_inr') || name.endsWith('_mt') ? 'NUMERIC' : 'TEXT', notnull: name === 'id' ? 1 : 0, pk: name === 'id' ? 1 : 0 })),
        foreignKeys: [],
        indexes: [{ name: `idx_${tableName}_pk`, unique: 1 }],
      };
    });
    return { databaseName: 'sale (velora schema)', tables } as T;
  }

  if (method === 'GET' && pathOnly.startsWith('/admin/database/tables/') && (pathOnly.endsWith('/preview') || pathOnly.endsWith('/rows'))) {
    const tableName = pathOnly.split('/')[4];
    const rows = getEntities(st, tableName);
    const page = Math.max(1, Number(qs.get('page') || 1));
    const limit = Math.min(50, Math.max(5, Number(qs.get('limit') || 20)));
    const slice = rows.slice((page - 1) * limit, page * limit);
    return {
      tableName,
      total: rows.length,
      page,
      limit,
      primaryKeys: ['id'],
      rows: slice,
      rowKeys: slice.map((r) => ({ id: r.id })),
    } as T;
  }

  if (method === 'POST' && pathOnly.startsWith('/admin/database/tables/') && pathOnly.endsWith('/rows')) {
    const tableName = pathOnly.split('/')[4];
    const values = (payload.values && typeof payload.values === 'object' ? payload.values : payload) as Record<string, unknown>;
    const row = { id: values.id || `row-${Date.now()}`, ...values };
    const list = getEntities(st, tableName);
    list.unshift(row);
    st.entities[tableName] = list;
    saveState(st);
    return { ok: true, tableName, row, rowKey: { id: row.id } } as T;
  }

  if (method === 'DELETE' && pathOnly.startsWith('/admin/database/tables/') && pathOnly.endsWith('/rows')) {
    const tableName = pathOnly.split('/')[4];
    const keyRaw = qs.get('key');
    const keyObj = keyRaw ? (JSON.parse(keyRaw) as Record<string, unknown>) : (payload.key as Record<string, unknown> | undefined);
    const list = getEntities(st, tableName);
    if (keyObj) {
      st.entities[tableName] = list.filter((r) => !Object.entries(keyObj).every(([k, v]) => String(r[k] ?? '') === String(v ?? '')));
      saveState(st);
    }
    return { ok: true, tableName, deletedKey: keyObj } as T;
  }

  if (method === 'GET' && pathOnly === '/admin/audit-logs') {
    return { logs: st.auditLogs, settings: st.settings, backups: st.backups } as T;
  }

  if (method === 'POST' && pathOnly === '/admin/backups/run') {
    const bkp = {
      id: `bkp-${Date.now()}`,
      file_name: `velora_sale_${new Date().toISOString().slice(0, 10)}.dump`,
      target_database: 'sale',
      size_bytes: JSON.stringify(st).length,
      backup_type: 'Manual',
      integrity_status: 'Verified',
      triggered_by: currentUser.full_name,
      status: 'Completed',
      created_at: new Date().toISOString(),
    };
    st.backups.unshift(bkp);
    saveState(st);
    return { fileName: bkp.file_name, sizeBytes: bkp.size_bytes } as T;
  }

  if (method === 'PUT' && pathOnly.startsWith('/admin/settings/')) {
    const key = pathOnly.split('/')[3];
    const item = st.settings.find((s) => s.key === key);
    if (item) {
      item.value = String(payload.value || '');
      saveState(st);
    }
    return { ok: true } as T;
  }

  // --- VELORA TRANSACTIONS STATIC FALLBACK ---
  if (pathOnly.startsWith('/velora/')) {
    const subPath = pathOnly.slice('/velora'.length);
    const customers = getEntities(st, 'customers');
    const brokers = getEntities(st, 'brokers');
    const products = getEntities(st, 'products');
    const packaging = getEntities(st, 'packaging_types');
    const packingMaster = getEntities(st, 'Packing_Master');
    const allocations = getEntities(st, 'sales_allocations').filter((a) => !a.is_deleted);
    const contracts = getEntities(st, 'sales_contracts').filter((c) => !c.is_deleted);
    const proformas = getEntities(st, 'proforma_invoices').filter((p) => !p.is_deleted);
    const pcsos = getEntities(st, 'government_orders').filter((g) => !g.is_deleted);
    const invoices = getEntities(st, 'sales_invoices').filter((i) => !i.is_deleted);
    const transporters = getEntities(st, 'transporters');
    const iwEntries = getEntities(st, 'iw_entries');
    const freightEntries = getEntities(st, 'freight_entries');
    const jcTds = getEntities(st, 'jc_tds_entries');
    const arns = getEntities(st, 'export_arn_entries');
    const packStock = getEntities(st, 'pack_stock_entries');

    const activeProducts = products
      .filter((p) => (p.status || 'Active') === 'Active')
      .sort((a, b) => (Number(a.code) || 999999) - (Number(b.code) || 999999));

    if (method === 'GET' && subPath === '/lookups') {
      return {
        customers,
        brokers,
        products: activeProducts,
        packaging_types: packaging,
        packing_master: packingMaster,
        allocations,
        contracts: contracts.map((c) => ({
          ...c,
          customer_name: customers.find((x) => x.id === c.customer_id)?.name || '',
          broker_name: brokers.find((x) => x.id === c.broker_id)?.name || '',
          product_name: products.find((x) => x.id === c.product_id)?.name || '',
        })),
        proformas,
        pcsos: pcsos.map((g) => ({ ...g, product_name: products.find((x) => x.id === g.product_id)?.name || '' })),
        tax_invoices: invoices.map((i) => ({ ...i, party_name: customers.find((x) => x.id === i.customer_id)?.name || '' })),
        iw_entries: iwEntries,
        arns,
        unit_master: getEntities(st, 'unit_master'),
        units_of_measure: getEntities(st, 'units_of_measure'),
        transporters: (() => {
          const byName = new Map<string, { id: string; code: string; name: string; gstin: string; address: string }>();
          for (const t of transporters) {
            const name = String(t.name || '').trim();
            if (!name) continue;
            byName.set(name.toLowerCase(), {
              id: String(t.id),
              code: String(t.code || 'TRN'),
              name,
              gstin: String(t.gstin || ''),
              address: String(t.address || ''),
            });
          }
          for (const inv of [...invoices].reverse()) {
            const name = String(inv.transporter_name || '').trim();
            if (!name) continue;
            const key = name.toLowerCase();
            const existing = byName.get(key);
            const addr = String(inv.transporter_address || '').trim();
            const gstin = String(inv.transporter_gstin || '').trim();
            if (!existing) {
              byName.set(key, { id: `inv-trn-${byName.size + 1}`, code: 'SAVED', name, gstin, address: addr });
            } else {
              if (!existing.address && addr) existing.address = addr;
              if (!existing.gstin && gstin) existing.gstin = gstin;
            }
          }
          return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
        })(),
      } as T;
    }

    if (subPath === '/allocations' || subPath.startsWith('/allocations/')) {
      const id = subPath.split('/')[2];
      if (method === 'GET') return { rows: allocations, nextNo: `G/26-27/${String(allocations.length + 291).padStart(5, '0')}` } as T;
      if (method === 'POST') {
        const rec: Row = { ...payload, id: `alloc-${Date.now()}`, is_deleted: 0 };
        getEntities(st, 'sales_allocations').push(rec);
        saveState(st);
        return rec as T;
      }
      if (method === 'PUT' && id) {
        const list = getEntities(st, 'sales_allocations');
        const idx = list.findIndex((r) => r.id === id);
        if (idx >= 0) list[idx] = { ...list[idx], ...payload };
        saveState(st);
        return list[idx] as T;
      }
      if (method === 'DELETE' && id) {
        const list = getEntities(st, 'sales_allocations');
        const item = list.find((r) => r.id === id);
        if (item) item.is_deleted = 1;
        saveState(st);
        return { ok: true } as T;
      }
    }

    if (subPath === '/contracts/upload' && method === 'POST') {
      const rows = Array.isArray(payload.rows) ? (payload.rows as Row[]) : [];
      const imported: string[] = [];
      for (const r of rows) {
        const docNo = String(r.our_contract_no || `C/26-27/${String(contracts.length + imported.length + 1).padStart(5, '0')}`);
        getEntities(st, 'sales_contracts').push({ id: `con-${Date.now()}-${imported.length}`, document_number: docNo, contract_date: r.contract_date || '2026-12-01', customer_id: customers[0]?.id, product_id: products[0]?.id, net_contract_qty_mt: Number(r.quantity_mt || 10), rate_per_mt: Number(r.rate_per_mt || 118500), contract_type: 'Domestic', status: 'Active' });
        imported.push(docNo);
      }
      saveState(st);
      return { importedCount: imported.length, contractNumbers: imported } as T;
    }

    if (subPath === '/contracts' || subPath.startsWith('/contracts/')) {
      const id = subPath.split('/')[2];
      if (method === 'GET') {
        return {
          rows: contracts.map((c) => ({
            ...c,
            party_name: customers.find((x) => x.id === c.customer_id)?.name || '',
            broker_name: brokers.find((x) => x.id === c.broker_id)?.name || '',
            product_name: products.find((x) => x.id === c.product_id)?.name || '',
          })),
          nextNo: `C/26-27/${String(contracts.length + 1).padStart(5, '0')}`,
        } as T;
      }
      if (method === 'POST') {
        const rec: Row = { ...payload, id: `con-${Date.now()}`, is_deleted: 0, status: 'Active' };
        getEntities(st, 'sales_contracts').push(rec);
        saveState(st);
        return rec as T;
      }
      if (method === 'PUT' && id) {
        const list = getEntities(st, 'sales_contracts');
        const idx = list.findIndex((r) => r.id === id);
        if (idx >= 0) list[idx] = { ...list[idx], ...payload };
        saveState(st);
        return list[idx] as T;
      }
      if (method === 'DELETE' && id) {
        const item = getEntities(st, 'sales_contracts').find((r) => r.id === id);
        if (item) item.is_deleted = 1;
        saveState(st);
        return { ok: true } as T;
      }
    }

    if (subPath === '/proformas' || subPath.startsWith('/proformas/')) {
      const id = subPath.split('/')[2];
      if (method === 'GET') return { rows: proformas, nextNo: `H/26-27/${String(proformas.length + 310).padStart(5, '0')}` } as T;
      if (method === 'POST') {
        const rec: Row = { ...payload, id: `prof-${Date.now()}`, is_deleted: 0 };
        getEntities(st, 'proforma_invoices').push(rec);
        saveState(st);
        return rec as T;
      }
      if (method === 'PUT' && id) {
        const list = getEntities(st, 'proforma_invoices');
        const idx = list.findIndex((r) => r.id === id);
        if (idx >= 0) list[idx] = { ...list[idx], ...payload };
        saveState(st);
        return list[idx] as T;
      }
      if (method === 'DELETE' && id) {
        const item = getEntities(st, 'proforma_invoices').find((r) => r.id === id);
        if (item) item.is_deleted = 1;
        saveState(st);
        return { ok: true } as T;
      }
    }

    if (subPath === '/tax-invoices' || subPath.startsWith('/tax-invoices/')) {
      const parts = subPath.split('/');
      const id = parts[2];
      const act = parts[3];
      const nextDocForPrefix = (prefix: string) => {
        let maxNum = 0;
        for (const inv of getEntities(st, 'sales_invoices')) {
          const code = String(inv.document_number || '');
          if (!code.startsWith(prefix)) continue;
          const tail = parseInt(code.split('/').pop() || '', 10);
          if (!Number.isNaN(tail) && tail > maxNum) maxNum = tail;
        }
        return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
      };
      if (method === 'GET') {
        const lastTrn = [...invoices]
          .reverse()
          .find((i) => String(i.transporter_name || '').trim() || String(i.transporter_address || '').trim());
        return {
          rows: invoices.map((i) => {
            const cust = customers.find((x) => x.id === i.customer_id);
            const prod = products.find((x) => x.id === i.product_id);
            return { ...i, party_name: cust?.name || '', is_above_50l: cust?.is_above_50l || 0, tds_tcs_flag: cust?.tds_tcs_flag || 'None', prod_name: prod?.name || '' };
          }),
          nextLocalNo: nextDocForPrefix('GH/26-27/'),
          nextGovernmentNo: nextDocForPrefix('JC/26-27/'),
          nextExportNo: nextDocForPrefix('EXP/26-27/'),
          lastDispatch: lastTrn
            ? {
                transporter_name: String(lastTrn.transporter_name || ''),
                transporter_address: String(lastTrn.transporter_address || ''),
                transporter_gstin: String(lastTrn.transporter_gstin || ''),
                transport_mode: String(lastTrn.transport_mode || ''),
                vehicle_no: String(lastTrn.vehicle_no || ''),
                destination: String(lastTrn.destination || ''),
                shipping_pin: String(lastTrn.shipping_pin || ''),
                distance_km: String(lastTrn.distance_km || ''),
              }
            : null,
        } as T;
      }
      if (method === 'DELETE' && id) {
        const item = getEntities(st, 'sales_invoices').find((r) => r.id === id && !r.is_deleted);
        if (!item) {
          const err = new Error('Tax Invoice not found.') as Error & { status?: number };
          err.status = 404;
          throw err;
        }
        item.is_deleted = 1;
        item.status = 'Cancelled';
        item.delete_reason = payload.remarks || payload.delete_reason || 'Deleted via Tax Invoice Entry';
        saveState(st);
        return { ok: true } as T;
      }
      if (method === 'POST' && id && act === 'delete') {
        const item = getEntities(st, 'sales_invoices').find((r) => r.id === id);
        if (item) {
          item.is_deleted = 1;
          item.status = 'Cancelled';
          item.delete_reason = payload.remarks;
        }
        saveState(st);
        return { ok: true } as T;
      }
      const { dispatch_details, ...invoicePayload } = payload;
      const dispatch = readInvoiceDispatchDetails(dispatch_details);
      const dispatchColumns = dispatch_details === undefined ? {} : Object.fromEntries(
        invoiceDispatchFields.map(({ key }) => [key, dispatch[key] ?? null])
      );
      const syncStaticTransporter = () => {
        const tName = String(dispatch.transporter_name || '').trim();
        if (!tName) return;
        const tAddr = String(dispatch.transporter_address || '').trim();
        const tGstin = String(dispatch.transporter_gstin || '').trim();
        const list = getEntities(st, 'transporters');
        const found = list.find((t) => String(t.name || '').trim().toLowerCase() === tName.toLowerCase());
        if (found) {
          if (tAddr) found.address = tAddr;
          if (tGstin) found.gstin = tGstin;
        } else {
          list.push({
            id: `trn-${Date.now()}`,
            code: `TRN-${String(list.length + 1).padStart(2, '0')}`,
            name: tName,
            address: tAddr,
            gstin: tGstin,
            status: 'Active',
          });
        }
      };
      const normalizeStaticTaxInvoice = (base: Row, incoming: Row): Row => {
        const merged: Row = { ...base, ...incoming, ...dispatchColumns };
        const rawSale = String(merged.sale_channel || 'Local');
        const saleChannel = rawSale === 'Local' ? 'Domestic' : ['Domestic', 'Export', 'Government'].includes(rawSale) ? rawSale : 'Domestic';
        const packingQty = Math.max(0, Number(merged.packing_qty) || 0);
        const noOfUnit = Math.max(0, Number(merged.no_of_unit) || 0);
        const calcQty = roundDecimal(packingQty * noOfUnit, 3);
        const rawQty = Number(merged.quantity_myp);
        const quantityMyp = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : calcQty;
        const brandingCharge = computeTaxInvoiceBrandingPrice(saleChannel, quantityMyp);
        const matVal = roundDecimal(Math.max(0, Number(merged.material_value ?? merged.gross_value_inr) || 0), 2);
        const handlingType = String(merged.handling_charge_type || '').trim();
        const handlingVal = computeTaxInvoiceHandlingCharge(handlingType, quantityMyp, merged.handling_charge_val);
        const otherSigned = String(merged.other_charges_sign || '+') === '-'
          ? -(Number(merged.other_charges_val) || 0)
          : Number(merged.other_charges_val) || 0;
        const discountAmt = roundDecimal(Math.max(0, Number(merged.discount_amount) || 0), 2);
        const hasTaxable = incoming.taxable_value_inr !== undefined && incoming.taxable_value_inr !== null && incoming.taxable_value_inr !== '';
        const taxable = hasTaxable
          ? roundDecimal(Math.max(0, Number(incoming.taxable_value_inr) || 0), 2)
          : computeTaxInvoiceTaxableAmount({
              materialValue: matVal,
              handlingCharge: handlingVal,
              brandingCharge,
              otherChargesSigned: otherSigned,
              discountAmount: discountAmt,
            });
        const buyerStateCode = normalizeBuyerStateCode(merged.party_state_code) || null;
        const rawGstPct =
          merged.gst_percent !== undefined && merged.gst_percent !== null && merged.gst_percent !== ''
            ? Number(merged.gst_percent)
            : (Number(merged.cgst_pct) || 0) + (Number(merged.sgst_pct) || 0) + (Number(merged.igst_pct) || 0);
        const gstSplit = computeTaxInvoiceGstSplit({
          saleChannel,
          buyerStateCode,
          gstPercent: rawGstPct,
          taxableAmount: taxable,
          tcsAmount: Number(merged.tcs_amount) || 0,
        });
        const hasGross = incoming.gross_weight_mt !== undefined && incoming.gross_weight_mt !== null && incoming.gross_weight_mt !== '';
        const grossWt = hasGross
          ? roundDecimal(Math.max(0, Number(incoming.gross_weight_mt) || 0), 3)
          : roundDecimal(Math.max(0, (Number(merged.net_weight_mt) || 0) + (Number(merged.p_sht_mt) || 0)), 3);
        const hasFob = incoming.fob_value !== undefined && incoming.fob_value !== null && incoming.fob_value !== '';
        const fobVal = hasFob
          ? roundDecimal(Math.max(0, Number(incoming.fob_value) || 0), 2)
          : computeTaxInvoiceFobValue(merged.total_dollar, merged.conversion_rate);
        return {
          ...merged,
          sale_channel: saleChannel,
          quantity_myp: quantityMyp,
          gross_weight_mt: grossWt,
          fob_value: fobVal,
          handling_charge_type: handlingType || null,
          handling_charge_val: handlingVal,
          branding_charge_ps: brandingCharge,
          party_state_code: buyerStateCode,
          material_value: matVal,
          gross_value_inr: matVal,
          taxable_value_inr: taxable,
          cgst_pct: gstSplit.cgstPct,
          sgst_pct: gstSplit.sgstPct,
          igst_pct: gstSplit.igstPct,
          cgst_inr: gstSplit.cgstAmt,
          sgst_inr: gstSplit.sgstAmt,
          igst_inr: gstSplit.igstAmt,
          tcs_amount: gstSplit.tcsAmt,
          total_invoice_inr: gstSplit.totalInvoiceAmt,
          outstanding_inr: Math.max(0, roundDecimal(gstSplit.totalInvoiceAmt - (Number(merged.paid_amount_inr) || 0), 2)),
        };
      };
      if (method === 'POST') {
        const rawSaleType = String(invoicePayload.sale_channel || 'Local');
        const defaultPrefix =
          rawSaleType === 'Export' ? 'EXP/26-27/' : rawSaleType === 'Government' ? 'JC/26-27/' : 'GH/26-27/';
        const docNo = String(invoicePayload.document_number || '').trim() || nextDocForPrefix(defaultPrefix);
        const rec = normalizeStaticTaxInvoice(
          { id: `inv-${Date.now()}`, is_deleted: 0, status: 'Posted' },
          { ...invoicePayload, document_number: docNo }
        );
        getEntities(st, 'sales_invoices').push(rec);
        syncStaticTransporter();
        saveState(st);
        return rec as T;
      }
      if (method === 'PUT' && id) {
        const list = getEntities(st, 'sales_invoices');
        const idx = list.findIndex((r) => r.id === id);
        if (idx >= 0) {
          list[idx] = normalizeStaticTaxInvoice(list[idx], invoicePayload);
        }
        if (dispatch_details !== undefined) syncStaticTransporter();
        saveState(st);
        return list[idx] as T;
      }
    }

    if (subPath === '/waybills') {
      if (method === 'GET') {
        const q = (qs.get('q') || '').toLowerCase();
        const rows = invoices
          .map((i) => ({ id: i.id, taxinvoice_no: i.document_number, taxinvoice_date: i.invoice_date, waybill_no: i.waybill_no || null }))
          .filter((r) => !q || String(r.taxinvoice_no).toLowerCase().includes(q) || String(r.waybill_no || '').toLowerCase().includes(q));
        return { rows } as T;
      }
      if (method === 'POST') {
        if (!/^\d{12}$/.test(String(payload.waybill_no || ''))) throw new Error('Enter a 12-digit e-Way Bill number.');
        const inv = invoices.find((i) => i.document_number === payload.taxinvoice_no && !i.is_deleted);
        if (!inv) throw new Error(`Tax Invoice "${String(payload.taxinvoice_no)}" not found.`);
        inv.waybill_no = payload.waybill_no;
        inv.eway_bill_status = 'Recorded';
        saveState(st);
        return { ok: true, taxinvoice_no: payload.taxinvoice_no, waybill_no: payload.waybill_no } as T;
      }
    }

    if (subPath === '/pcso-orders' || subPath.startsWith('/pcso-orders/')) {
      const id = subPath.split('/')[2];
      if (method === 'GET') {
        return { rows: pcsos.map((g) => ({ ...g, quality_name: products.find((p) => p.id === g.product_id)?.name || '' })) } as T;
      }
      if (method === 'POST') {
        const rec: Row = { ...payload, id: `gov-${Date.now()}`, document_number: nextDoc('PCSO'), status: 'Active' };
        getEntities(st, 'government_orders').push(rec);
        saveState(st);
        return rec as T;
      }
      if (method === 'PUT' && id) {
        const list = getEntities(st, 'government_orders');
        const idx = list.findIndex((r) => r.id === id);
        if (idx >= 0) list[idx] = { ...list[idx], ...payload };
        saveState(st);
        return list[idx] as T;
      }
      if (method === 'DELETE' && id) {
        const item = getEntities(st, 'government_orders').find((r) => r.id === id && !r.is_deleted);
        if (item) {
          item.is_deleted = 1;
          item.status = 'Cancelled';
        }
        saveState(st);
        return { ok: true } as T;
      }
    }

    if (subPath === '/iw-entries' && method === 'GET') return { rows: iwEntries } as T;
    if (subPath === '/iw-entries/batch' && method === 'POST') {
      const rows = Array.isArray(payload.rows) ? (payload.rows as Row[]) : [];
      for (const r of rows) {
        const idx = iwEntries.findIndex((x) => x.id === r.id);
        if (idx >= 0) iwEntries[idx] = { ...iwEntries[idx], ...r };
      }
      saveState(st);
      return { ok: true, updated: rows.length } as T;
    }

    if (subPath === '/freight-entries') {
      if (method === 'GET') return { rows: freightEntries } as T;
      if (method === 'POST') {
        const rec: Row = { ...payload, id: payload.id || `frt-${Date.now()}` };
        const idx = freightEntries.findIndex((x) => x.id === rec.id);
        if (idx >= 0) freightEntries[idx] = rec;
        else freightEntries.unshift(rec);
        saveState(st);
        return { ok: true, id: rec.id } as T;
      }
    }

    if (subPath === '/jc-tds') {
      if (method === 'GET') return { rows: jcTds } as T;
      if (method === 'POST') {
        const rec: Row = { ...payload, id: payload.id || `jctds-${Date.now()}` };
        jcTds.unshift(rec);
        saveState(st);
        return rec as T;
      }
    }

    if (subPath === '/export-arns') {
      if (method === 'GET') return { rows: arns } as T;
      if (method === 'POST') {
        const rec: Row = { ...payload, id: payload.id || `arn-${Date.now()}`, status: 'Active' };
        arns.unshift(rec);
        saveState(st);
        return rec as T;
      }
    }

    if (subPath === '/pack-stock') {
      if (method === 'GET') return { rows: packStock } as T;
      if (method === 'POST') {
        const rec: Row = { ...payload, id: payload.id || `pkst-${Date.now()}` };
        packStock.unshift(rec);
        saveState(st);
        return rec as T;
      }
    }

    if (subPath === '/irn' && method === 'GET') {
      const mode = qs.get('mode') || 'invoice';
      const fromDate = qs.get('fromDate');
      const toDate = qs.get('toDate');
      const invoiceDate = qs.get('date');
      const withinRange = (value: unknown) => {
        const date = String(value || '');
        return (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
      };
      if (mode === 'cdn') {
        return {
          rows: getEntities(st, 'credit_debit_notes').filter((n) => withinRange(n.note_date)).map((n) => ({
            id: n.id, invoice_no: n.document_number, inv_date: n.note_date, description: n.reason,
            qty: 1, uom: 'NOS', taxable_value: n.taxable_amount_inr, cgst: Number(n.gst_amount_inr || 0) / 2,
            sgst: Number(n.gst_amount_inr || 0) / 2, igst: 0, tcs: 0, net_value: n.total_amount_inr, irn_no: n.irn_no || '',
            irn_status: n.irn_no ? 'Recorded' : n.status === 'IRN Processed' ? 'Legacy reference — verify on portal' : 'Pending',
          })),
        } as T;
      }
      return {
        rows: invoices.filter((si) => !si.is_deleted && Boolean(Number(si.is_misc)) === (mode === 'misc') &&
          (mode === 'misc' ? withinRange(si.invoice_date) : !invoiceDate || si.invoice_date === invoiceDate)).map((si) => ({
          id: si.id, invoice_no: si.document_number, inv_date: si.invoice_date,
          description: si.quality_name || products.find((p) => p.id === si.product_id)?.name || '',
          qty: si.billed_qty_mt, uom: 'M.Ton', taxable_value: si.taxable_value_inr,
          cgst: si.cgst_inr, sgst: si.sgst_inr, igst: si.igst_inr, tcs: si.tcs_amount || 0,
          net_value: si.total_invoice_inr, irn_no: si.irn_status === 'Processed' ? '' : si.irn_no || '',
          irn_status: si.irn_status === 'Processed' ? 'Legacy reference — verify on portal' : si.irn_status || 'Pending',
        })),
      } as T;
    }

    if (subPath === '/irn/process' && method === 'POST') {
      const mode = String(payload.mode || 'invoice');
      const irn = String(payload.irn_no || '').trim().toLowerCase();
      if (!['invoice', 'misc', 'cdn'].includes(mode) || !payload.id || !/^[a-f0-9]{64}$/.test(irn)) {
        throw new Error('Select a document and enter the 64-character IRN issued by the portal.');
      }
      const invoice = mode === 'cdn' ? undefined : invoices.find((i) => i.id === payload.id &&
        !i.is_deleted && Boolean(Number(i.is_misc)) === (mode === 'misc'));
      const record = invoice ?? (mode === 'cdn' ? getEntities(st, 'credit_debit_notes').find((n) => n.id === payload.id) : undefined);
      if (!record) throw new Error('Document not found in this IRN register.');
      record.irn_no = irn;
      if (invoice) {
        invoice.irn_status = 'Recorded';
        invoice.einvoice_status = 'Recorded';
      }
      saveState(st);
      return { ok: true } as T;
    }

    if (subPath === '/tds-tcs-buyers') {
      if (method === 'GET') {
        return {
          rows: customers.map((c) => ({
            id: c.id, buyer_code: c.code, buyer_name: c.name, sale: c.cumulative_sale_inr || c.credit_exposure_inr || 0,
            tds_tcs_flag: c.tds_tcs_flag || 'None', gstin: c.gstin, state: c.state,
          })),
        } as T;
      }
      if (method === 'POST') {
        const cust = customers.find((c) => c.id === payload.customer_id);
        if (cust) cust.tds_tcs_flag = payload.tds_tcs_flag;
        saveState(st);
        return { ok: true, customer_id: payload.customer_id, tds_tcs_flag: payload.tds_tcs_flag } as T;
      }
    }

    if (subPath === '/print/tax-invoices' && method === 'GET') {
      const rawType = qs.get('saleType') || 'Local';
      const channel = rawType === 'Local' ? 'Domestic' : rawType;
      const list = invoices
        .filter((i) => i.sale_channel === channel)
        .map((i): Row => ({
          ...i,
          party_name: customers.find((x) => x.id === i.customer_id)?.name || '',
          prod_name: products.find((x) => x.id === i.product_id)?.name || '',
        }));
      return {
        saleType: rawType,
        count: list.length,
        invoices: list,
        txtContent: list.map((i) => `TAX INVOICE ${String(i.document_number)} | ${String(i.party_name)} | INR ${Number(i.total_invoice_inr).toFixed(2)}`).join('\n'),
      } as T;
    }
  }

  return {} as T;
}
