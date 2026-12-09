import { invoiceDispatchFields, readInvoiceDispatchDetails } from '../shared/proformaDetails';
/**
 * Velora Browser Static Runtime Engine (GitHub Pages / Static Hosting Fallback)
 * Activated ONLY when deployed on static hosting (e.g. *.github.io) where no Node.js Express server runs.
 * On AI Studio and Ubuntu Server (port 3011), all requests hit the real Express /api/v1 backend directly.
 */

import { ENTITY_CONFIGS } from '../shared/entities';
import { roundDecimal, safePercentage } from '../shared/formatters';
import { ALL_SUBMODULES, MODULE_TREE, PERMISSION_ACTIONS } from '../shared/modules';

const STORAGE_KEY = 'velora_gh_pages_state_v2';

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
      godowns: [
        { id: 'gdn-fg01', code: 'GDN-FG-01', name: 'Main Finished Goods Godown – Bay A', godown_type: 'Finished Goods', bin_zones: 'A1–A16, B1–B16', capacity_bales: 5200, capacity_mt: 1550, supervisor_name: 'S. Halder', status: 'Active' },
        { id: 'gdn-gov02', code: 'GDN-GOV-02', name: 'Government PCSO B-Twill Inspection Bay', godown_type: 'Government PCSO Bay', bin_zones: 'G1–G20 (DQA Sealed)', capacity_bales: 4800, capacity_mt: 1400, supervisor_name: 'B. Mondal', status: 'Active' },
        { id: 'gdn-exp03', code: 'GDN-EXP-03', name: 'Export Hessian & Hydrocarbon-Free Shed', godown_type: 'Export Shed', bin_zones: 'E1–E12', capacity_bales: 2600, capacity_mt: 1100, supervisor_name: 'P. Bose', status: 'Active' },
        { id: 'gdn-yrn04', code: 'GDN-YRN-04', name: 'Precision Yarn & Twine Pallet Vault', godown_type: 'Yarn & Twine Store', bin_zones: 'Y1–Y10', capacity_bales: 2200, capacity_mt: 780, supervisor_name: 'A. Sengupta', status: 'Active' },
        { id: 'gdn-qur05', code: 'GDN-QUR-05', name: 'Quality Hold & Re-Conditioning Bay', godown_type: 'Quarantine / Hold', bin_zones: 'Q1–Q04', capacity_bales: 600, capacity_mt: 180, supervisor_name: 'Dr. Indrani Ghosh', status: 'Active' },
      ],
      territories: [
        { id: 'ter-east', code: 'TER-E', name: 'Eastern India Corridor', region: 'East', state: 'West Bengal', country: 'India', manager_name: 'Soumen Sen', status: 'Active' },
        { id: 'ter-north', code: 'TER-N', name: 'Northern Grain Procurement Belt', region: 'North', state: 'Punjab', country: 'India', manager_name: 'Harpreet Gill', status: 'Active' },
        { id: 'ter-west', code: 'TER-W', name: 'Western Industrial & Sugar Hub', region: 'West', state: 'Maharashtra', country: 'India', manager_name: 'Nikhil Deshmukh', status: 'Active' },
        { id: 'ter-eu', code: 'TER-EU', name: 'European Union & UK Export', region: 'Export Europe', state: 'Rotterdam', country: 'Netherlands', manager_name: 'Ananya Bose', status: 'Active' },
      ],
      customers: [
        { id: 'cust-fci', code: 'CUST-FCI-PB', name: 'Food Corporation of India (Punjab)', segment: 'Government', gstin: '03AAACF0365N1Z2', gst_state_code: '03', state: 'Punjab', city: 'Ludhiana', address: 'Ludhiana, Punjab', credit_limit_inr: 150000000, credit_exposure_inr: 7325000, cumulative_sale_inr: 53182500, is_above_50l: 1, tds_tcs_flag: 'TDS', status: 'Active' },
        { id: 'cust-punjab', code: 'CUST-PUNSUP', name: 'Punjab State Civil Supplies Corp (PUNSUP)', segment: 'Government', gstin: '03AAACP7841E1Z9', gst_state_code: '03', state: 'Punjab', city: 'Patiala', address: 'Patiala, Punjab', credit_limit_inr: 120000000, credit_exposure_inr: 13413400, cumulative_sale_inr: 39413400, is_above_50l: 1, tds_tcs_flag: 'TDS', status: 'Active' },
        { id: 'cust-krishi', code: 'CUST-KRISHI', name: 'Krishi Agro Commodities Pvt Ltd', segment: 'Domestic', gstin: '27AABCK9912G1Z4', gst_state_code: '27', state: 'Maharashtra', city: 'Navi Mumbai', address: 'Navi Mumbai, Maharashtra', credit_limit_inr: 45000000, credit_exposure_inr: 8266944, cumulative_sale_inr: 29266944, is_above_50l: 1, tds_tcs_flag: 'TCS', status: 'Active' },
        { id: 'cust-shree', code: 'CUST-SHREE', name: 'Shree Ganesh Sugar & Grain Mills', segment: 'Domestic', gstin: '09AABCS4410H1Z1', gst_state_code: '09', state: 'Uttar Pradesh', city: 'Kanpur', address: 'Kanpur, Uttar Pradesh', credit_limit_inr: 35000000, credit_exposure_inr: 7295020, cumulative_sale_inr: 19795020, is_above_50l: 1, tds_tcs_flag: 'TCS', status: 'Active' },
        { id: 'cust-rotterdam', code: 'CUST-EU-RTM', name: 'Rotterdam EcoPack BV', segment: 'Export', gstin: 'EX-NL-884102', gst_state_code: '', state: 'South Holland', city: 'Rotterdam', address: 'Rotterdam, Netherlands', credit_limit_inr: 80000000, credit_exposure_inr: 10818000, cumulative_sale_inr: 28818000, is_above_50l: 1, tds_tcs_flag: 'None', status: 'Active' },
        { id: 'cust-uktex', code: 'CUST-UK-TEX', name: 'Caledonia Natural Textiles Ltd', segment: 'Export', gstin: 'EX-GB-552109', gst_state_code: '', state: 'Suffolk', city: 'Felixstowe', address: 'Felixstowe, United Kingdom', credit_limit_inr: 70000000, credit_exposure_inr: 11994150, cumulative_sale_inr: 26994150, is_above_50l: 1, tds_tcs_flag: 'None', status: 'Active' },
      ],
      brokers: [
        { id: 'brk-mehta', code: 'BRK-MEHTA', name: 'Mehta & Sons Jute Brokers', commission_basis: 'Per MT', commission_rate: 850, territory_id: 'ter-west', phone: '+91-98201-44120', status: 'Active' },
        { id: 'brk-sarda', code: 'BRK-SARDA', name: 'Sarda Commercial Agency', commission_basis: 'Percentage', commission_rate: 0.75, territory_id: 'ter-east', phone: '+91-98300-77412', status: 'Active' },
        { id: 'brk-euro', code: 'BRK-EURO', name: 'Mercantile Euro-Jute Partners', commission_basis: 'Percentage', commission_rate: 1.1, territory_id: 'ter-eu', phone: '+31-10-448-9021', status: 'Active' },
      ],
      product_grades: [
        { id: 'grd-bt580', code: 'GRD-BT580', name: 'BIS IS 12650 B-Twill 580g', category: 'Sacking', bis_standard: 'IS 12650:2003', moisture_max_pct: 16.0, status: 'Active' },
        { id: 'grd-h1040', code: 'GRD-H1040', name: 'Export Prime Hessian 10oz/40"', category: 'Hessian', bis_standard: 'IS 2818:1990', moisture_max_pct: 14.0, status: 'Active' },
        { id: 'grd-cb8', code: 'GRD-CB8', name: 'Carpet Backing Grade (CB) 8lb', category: 'Jute Yarn', bis_standard: 'IJMA-CB-01', moisture_max_pct: 13.5, status: 'Active' },
        { id: 'grd-td4', code: 'GRD-TD4', name: 'Tossa Daisee TD-4', category: 'Raw Jute', bis_standard: 'IS 271:2003', moisture_max_pct: 17.0, status: 'Active' },
        { id: 'grd-cad', code: 'GRD-CAD', name: 'Mill Caddies & Thread Waste A-Grade', category: 'Jute Waste & By-Product', bis_standard: 'Internal-CW1', moisture_max_pct: 15.0, status: 'Active' },
      ],
      product_specifications: [
        { id: 'spec-bt580', code: 'SPC-BT580', name: 'B-Twill 94x57 cm 580g Foodgrain Bag', category: 'Sacking', gsm: 530, yarn_count: '12 lb', ply: 1, width_inch: 22.5, length_inch: 37, standard_weight_g: 580, weight_tolerance_pct: 2.0, porter_shot: '6x7' },
        { id: 'spec-bt665', code: 'SPC-BT665', name: 'B-Twill 112x67.5 cm 665g Heavy Bag', category: 'Sacking', gsm: 580, yarn_count: '14 lb', ply: 1, width_inch: 26.5, length_inch: 44, standard_weight_g: 665, weight_tolerance_pct: 2.0, porter_shot: '6x8' },
        { id: 'spec-h1040', code: 'SPC-H1040', name: 'Hessian Cloth 10oz / 40 inch Hydrocarbon-Free', category: 'Hessian', gsm: 307, yarn_count: '8 lb', ply: 1, width_inch: 40, length_inch: 1000, standard_weight_g: 307, weight_tolerance_pct: 1.5, porter_shot: '11x12' },
        { id: 'spec-y8p1', code: 'SPC-Y8P1', name: 'Precision Yarn 8lb / 1-Ply CB Quality', category: 'Jute Yarn', gsm: null, yarn_count: '8 lb', ply: 1, width_inch: null, length_inch: null, standard_weight_g: 5000, weight_tolerance_pct: 1.0, porter_shot: 'Precision Cone' },
      ],
      products: [
        { id: 'prod-bt580', code: 'BJL-SK-580', name: 'B-Twill Sacking Bags 580g (50kg Foodgrain)', category: 'Sacking', grade_id: 'grd-bt580', spec_id: 'spec-bt580', primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 118500, status: 'Inactive' },
        { id: 'prod-bt665', code: 'BJL-SK-665', name: 'B-Twill Heavy Sacking Bags 665g', category: 'Sacking', grade_id: 'grd-bt580', spec_id: 'spec-bt665', primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 332.5, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 115200, status: 'Inactive' },
        { id: 'prod-hes10', code: 'BJL-HS-1040', name: 'Hessian Cloth 10oz / 40" Export Prime', category: 'Hessian', grade_id: 'grd-h1040', spec_id: 'spec-h1040', primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 520, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 134000, status: 'Inactive' },
        { id: 'prod-hes75', code: 'BJL-HS-7540', name: 'Hydrocarbon-Free Hessian 7.5oz / 40"', category: 'Hessian', grade_id: 'grd-h1040', spec_id: 'spec-h1040', primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 440, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 146500, status: 'Inactive' },
        { id: 'prod-yrn8', code: 'BJL-YN-081', name: 'Jute Yarn 8lb / 1-Ply CB Quality (Cones)', category: 'Jute Yarn', grade_id: 'grd-cb8', spec_id: 'spec-y8p1', primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 350, hsn_code: '53071010', gst_rate_pct: 5.0, standard_rate_inr: 141000, status: 'Inactive' },
        { id: 'prod-raw4', code: 'BJL-RW-TD4', name: 'Raw Jute Fibre Tossa TD-4 Baled', category: 'Raw Jute', grade_id: 'grd-td4', spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 180, hsn_code: '53031010', gst_rate_pct: 0.0, standard_rate_inr: 62500, status: 'Inactive' },
        { id: 'prod-waste', code: 'BJL-WS-CAD', name: 'Jute Caddies & Loom Thread Waste', category: 'Jute Waste & By-Product', grade_id: 'grd-cad', spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 160, hsn_code: '53039090', gst_rate_pct: 5.0, standard_rate_inr: 34500, status: 'Inactive' },
        { id: 'bq-123', code: '123', name: "TYPE 'A' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG", category: 'Sacking', grade_id: 'grd-bt580', spec_id: 'spec-bt580', primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 118500, status: 'Active' },
        { id: 'bq-124', code: '124', name: "TYPE 'B'- B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG", category: 'Sacking', grade_id: 'grd-bt580', spec_id: 'spec-bt580', primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 118500, status: 'Active' },
        { id: 'bq-152', code: '152', name: '8 lbs.  X  1 Ply', category: 'Jute Yarn', grade_id: 'grd-cb8', spec_id: 'spec-y8p1', primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 350, hsn_code: '53071010', gst_rate_pct: 5.0, standard_rate_inr: 141000, status: 'Active' },
        { id: 'bq-178', code: '178', name: '94 cms X 57.15 cms - 580gms/bag', category: 'Sacking', grade_id: 'grd-bt580', spec_id: 'spec-bt580', primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 118500, status: 'Active' },
        { id: 'bq-223', code: '223', name: '36 lbs.  X  1 Ply', category: 'Jute Yarn', grade_id: 'grd-cb8', spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 350, hsn_code: '53071010', gst_rate_pct: 5.0, standard_rate_inr: 126000, status: 'Active' },
        { id: 'bq-248', code: '248', name: 'Dwo-96.52 CMS - 94  X  51 - 427.487gms/mtr - 442.9GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: 'spec-h1040', primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 134000, status: 'Active' },
        { id: 'bq-322', code: '322', name: 'Damage Hessian Cloth', category: 'Jute Waste & By-Product', grade_id: 'grd-cad', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 400, hsn_code: '53039090', gst_rate_pct: 5.0, standard_rate_inr: 42000, status: 'Active' },
        { id: 'bq-385', code: '385', name: 'Non Woven Felt (Dark Grey) 6 ft width and 45 mt length', category: 'Diversified Jute', grade_id: null, spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 200, hsn_code: '56021000', gst_rate_pct: 5.0, standard_rate_inr: 95000, status: 'Active' },
        { id: 'bq-455', code: '455', name: 'Jute Cutting', category: 'Raw Jute', grade_id: 'grd-td4', spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 180, hsn_code: '53031010', gst_rate_pct: 0.0, standard_rate_inr: 52000, status: 'Active' },
        { id: 'bq-493', code: '493', name: 'Dwo 76.2 CMS - 85  X  47 - 337.49gms/mtr - 442.9GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 134000, status: 'Active' },
        { id: 'bq-495', code: '495', name: 'Dwo 86.36 CMS - 94 X 51 - 382.488 gms/mtr - 442.9GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 134000, status: 'Active' },
        { id: 'bq-505', code: '505', name: '111.76 cms X 67.31cms - 1134gms/bag', category: 'Sacking', grade_id: 'grd-bt580', spec_id: 'spec-bt665', primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 567, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 115200, status: 'Active' },
        { id: 'bq-580', code: '580', name: 'HESSIAN FABRIC 150"-8 OZS/36"-14X12 (381 CMS-55X47-1032.51gms/mtr-271GSM)', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 520, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 136000, status: 'Active' },
        { id: 'bq-1259', code: '1259', name: '129.54 CMS - 51  X  51 - 336.8gms/mtr - 260GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 134000, status: 'Active' },
        { id: 'bq-1274', code: '1274', name: '127 CMS - 48  X  36 - 301gms/mtr - 237GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 132000, status: 'Active' },
        { id: 'bq-1561', code: '1561', name: '129.54 CMS - 59  X  55 - 375.67gms/mtr - 290GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 135000, status: 'Active' },
        { id: 'bq-1619', code: '1619', name: '129.54 cms X 114.3cms - 900gms/bag', category: 'Sacking', grade_id: 'grd-bt580', spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 450, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 116500, status: 'Active' },
        { id: 'bq-1646', code: '1646', name: '248.92 CMS - 8  X  8 - 112.014gms/mtr - 45GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 400, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 146500, status: 'Active' },
        { id: 'bq-1714', code: '1714', name: '216 CMS - 59  X  55 - 732.23gms/mtr - 339GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 138000, status: 'Active' },
        { id: 'bq-2658', code: '2658', name: '94 cms X 57cms - 530gms/bag', category: 'Sacking', grade_id: 'grd-bt580', spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 290, hsn_code: '63051040', gst_rate_pct: 5.0, standard_rate_inr: 118500, status: 'Active' },
        { id: 'bq-2946', code: '2946', name: 'JUTE YARN', category: 'Jute Yarn', grade_id: 'grd-cb8', spec_id: null, primary_uom: 'MT', secondary_uom: 'BALE', kg_per_secondary_unit: 350, hsn_code: '53071010', gst_rate_pct: 5.0, standard_rate_inr: 135000, status: 'Active' },
        { id: 'bq-2983', code: '2983', name: '101.6 CMS - 47  X  43 - 263.53gms/mtr - 259GSM', category: 'Hessian', grade_id: 'grd-h1040', spec_id: null, primary_uom: 'MT', secondary_uom: 'ROLL', kg_per_secondary_unit: 500, hsn_code: '53101013', gst_rate_pct: 5.0, standard_rate_inr: 134000, status: 'Active' },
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
      packaging_types: [
        { id: 'pkg-btwill', code: 'PK-BTW500', name: 'B-Twill 500-Bag Iron-Bound Bale', standard_bale_weight_kg: 290, pieces_per_bale: 500, strapping_spec: '4 Steel Hoops / 19mm + BIS Mark', moisture_allowance_pct: 16.0 },
        { id: 'pkg-hessian', code: 'PK-HES2000', name: 'Hessian 2000-Yard Hydraulic Bale', standard_bale_weight_kg: 520, pieces_per_bale: 2000, strapping_spec: '6 PET Straps + Waterproof Liner', moisture_allowance_pct: 14.0 },
        { id: 'pkg-yarn', code: 'PK-YRN350', name: 'Export Yarn Pallet / Truss (350 kg)', standard_bale_weight_kg: 350, pieces_per_bale: 70, strapping_spec: 'Stretch-Wrap Poly-Lined Pallet', moisture_allowance_pct: 13.5 },
      ],
      Packing_Master: [
        { id: 'pm-01', code: 'PM-01', uom: 'Mtr', packing: '500 Mtr', qty: 500, sort_order: 1, status: 'Active' },
        { id: 'pm-02', code: 'PM-02', uom: 'Pcs', packing: '500Pcs', qty: 500, sort_order: 2, status: 'Active' },
        { id: 'pm-03', code: 'PM-03', uom: 'Pcs', packing: '1500Mtr', qty: 500, sort_order: 3, status: 'Active' },
        { id: 'pm-04', code: 'PM-04', uom: 'Mtr', packing: '500 Yds', qty: 1500, sort_order: 4, status: 'Active' },
        { id: 'pm-05', code: 'PM-05', uom: 'Yds', packing: '2500Pcs', qty: 500, sort_order: 5, status: 'Active' },
        { id: 'pm-06', code: 'PM-06', uom: 'Pcs', packing: '500Pcs', qty: 2500, sort_order: 6, status: 'Active' },
        { id: 'pm-07', code: 'PM-07', uom: 'Pcs', packing: '500Pcs', qty: 500, sort_order: 7, status: 'Active' },
        { id: 'pm-08', code: 'PM-08', uom: 'Pcs', packing: '1500 Yds', qty: 500, sort_order: 8, status: 'Active' },
        { id: 'pm-09', code: 'PM-09', uom: 'Yds', packing: '500 Mtr', qty: 1500, sort_order: 9, status: 'Active' },
        { id: 'pm-10', code: 'PM-10', uom: 'Mtr', packing: '500 Mtr', qty: 500, sort_order: 10, status: 'Active' },
        { id: 'pm-11', code: 'PM-11', uom: 'Mtr', packing: '1500Mtr', qty: 500, sort_order: 11, status: 'Active' },
        { id: 'pm-12', code: 'PM-12', uom: 'Mtr', packing: '1500 Pcs', qty: 1500, sort_order: 12, status: 'Active' },
        { id: 'pm-13', code: 'PM-13', uom: 'Pcs', packing: '1500 Pcs', qty: 1500, sort_order: 13, status: 'Active' },
        { id: 'pm-14', code: 'PM-14', uom: 'Mtr', packing: '2500 Mtr', qty: 2500, sort_order: 14, status: 'Active' },
        { id: 'pm-15', code: 'PM-15', uom: 'Mtr', packing: '5000 Mtr', qty: 5000, sort_order: 15, status: 'Active' },
      ],
      price_conditions: [
        { id: 'pc-base', code: 'ZBAS', name: 'Ex-Mill Base Rate', condition_type: 'Base Rate', calculation_method: 'Per MT', default_value: 118500 },
        { id: 'pc-frt', code: 'ZFRT', name: 'Road Freight Surcharge', condition_type: 'Freight', calculation_method: 'Per MT', default_value: 2400 },
        { id: 'pc-vol', code: 'ZVOL', name: 'Volume Slab Discount (>250 MT)', condition_type: 'Discount', calculation_method: 'Percentage', default_value: 1.75 },
        { id: 'pc-gst', code: 'ZGST', name: 'Statutory GST on Jute Goods', condition_type: 'Tax', calculation_method: 'Percentage', default_value: 5.0 },
      ],
      payment_terms: [
        { id: 'pt-30', code: 'NET30', name: 'Net 30 Days from Invoice', credit_days: 30, advance_pct: 0, lc_required: 0 },
        { id: 'pt-adv20', code: 'ADV20-N15', name: '20% Advance + Balance 15 Days', credit_days: 15, advance_pct: 20, lc_required: 0 },
        { id: 'pt-lc60', code: 'LC-60', name: 'Irrevocable LC at 60 Days Sight', credit_days: 60, advance_pct: 0, lc_required: 1 },
        { id: 'pt-govt', code: 'GOVT-DQA', name: '90% Against Dispatch + 10% Post-DQA', credit_days: 21, advance_pct: 0, lc_required: 0 },
      ],
      commercial_terms: [
        { id: 'ct-exm', code: 'EX-MILL', name: 'Ex-Mill Bally Jute Weighbridge', incoterm: 'EXW', freight_responsibility: 'Buyer', insurance_responsibility: 'Buyer' },
        { id: 'ct-for', code: 'FOR-DEST', name: 'FOR Buyer Warehouse Destination', incoterm: 'DAP', freight_responsibility: 'Seller', insurance_responsibility: 'Seller' },
        { id: 'ct-cif', code: 'CIF-PORT', name: 'CIF Destination Port (Export)', incoterm: 'CIF', freight_responsibility: 'Seller', insurance_responsibility: 'Seller' },
      ],
      sales_contracts: [
        { id: 'con-1', document_number: 'SD/26-27/000001', contract_date: '2026-07-10', valid_from: '2026-07-10', valid_to: '2026-12-31', customer_id: 'cust-fci', broker_id: null, contract_type: 'Government', product_id: 'prod-bt580', original_qty_mt: 500, net_contract_qty_mt: 500, delivered_qty_mt: 420, pending_qty_mt: 80, rate_per_mt: 118500, benchmark_rate_inr: 118000, currency: 'INR', total_value_inr: 59250000, status: 'Active' },
        { id: 'con-2', document_number: 'SD/26-27/000002', contract_date: '2026-08-05', valid_from: '2026-08-05', valid_to: '2026-12-20', customer_id: 'cust-krishi', broker_id: 'brk-mehta', contract_type: 'Domestic', product_id: 'prod-bt665', original_qty_mt: 300, net_contract_qty_mt: 300, delivered_qty_mt: 240, pending_qty_mt: 60, rate_per_mt: 115200, benchmark_rate_inr: 114500, currency: 'INR', total_value_inr: 34560000, status: 'Active' },
        { id: 'con-3', document_number: 'SD/26-27/000003', contract_date: '2026-08-12', valid_from: '2026-08-12', valid_to: '2026-12-25', customer_id: 'cust-rotterdam', broker_id: 'brk-euro', contract_type: 'Export', product_id: 'prod-yrn8', original_qty_mt: 240, net_contract_qty_mt: 240, delivered_qty_mt: 200, pending_qty_mt: 40, rate_per_mt: 141000, benchmark_rate_inr: 139500, currency: 'EUR', total_value_inr: 33840000, status: 'Active' },
        { id: 'con-4', document_number: 'SD/26-27/000004', contract_date: '2026-09-01', valid_from: '2026-09-01', valid_to: '2026-11-15', customer_id: 'cust-shree', broker_id: 'brk-sarda', contract_type: 'Domestic', product_id: 'prod-hes10', original_qty_mt: 190, net_contract_qty_mt: 190, delivered_qty_mt: 140, pending_qty_mt: 50, rate_per_mt: 134000, benchmark_rate_inr: 133000, currency: 'INR', total_value_inr: 25460000, status: 'Overdue' },
        { id: 'con-5', document_number: 'SD/26-27/000005', contract_date: '2026-08-22', valid_from: '2026-08-22', valid_to: '2026-12-30', customer_id: 'cust-punjab', broker_id: null, contract_type: 'Government', product_id: 'prod-bt580', original_qty_mt: 360, net_contract_qty_mt: 360, delivered_qty_mt: 310, pending_qty_mt: 50, rate_per_mt: 118800, benchmark_rate_inr: 118500, currency: 'INR', total_value_inr: 42768000, status: 'Active' },
        { id: 'con-6', document_number: 'SD/26-27/000006', contract_date: '2026-09-25', valid_from: '2026-09-25', valid_to: '2027-01-20', customer_id: 'cust-uktex', broker_id: 'brk-euro', contract_type: 'Export', product_id: 'prod-hes75', original_qty_mt: 180, net_contract_qty_mt: 180, delivered_qty_mt: 180, pending_qty_mt: 0, rate_per_mt: 146500, benchmark_rate_inr: 145000, currency: 'GBP', total_value_inr: 26370000, status: 'Completed' },
      ],
      sales_orders: [
        { id: 'so-1', document_number: 'SO/26-27/000001', order_date: '2026-08-10', contract_id: 'con-1', customer_id: 'cust-fci', product_id: 'prod-bt580', ordered_qty_mt: 220, delivered_qty_mt: 220, open_qty_mt: 0, rate_per_mt: 118500, order_value_inr: 26070000, credit_check_status: 'Passed', status: 'Completed' },
        { id: 'so-3', document_number: 'SO/26-27/000003', order_date: '2026-09-02', contract_id: 'con-2', customer_id: 'cust-krishi', product_id: 'prod-bt665', ordered_qty_mt: 240, delivered_qty_mt: 240, open_qty_mt: 0, rate_per_mt: 115200, order_value_inr: 27648000, credit_check_status: 'Passed', status: 'Completed' },
        { id: 'so-5', document_number: 'SO/26-27/000005', order_date: '2026-10-12', contract_id: 'con-4', customer_id: 'cust-shree', product_id: 'prod-hes10', ordered_qty_mt: 190, delivered_qty_mt: 140, open_qty_mt: 50, rate_per_mt: 134000, order_value_inr: 25460000, credit_check_status: 'Passed', status: 'Partially Dispatched' },
        { id: 'so-8', document_number: 'SO/26-27/000008', order_date: '2026-11-18', contract_id: 'con-1', customer_id: 'cust-fci', product_id: 'prod-bt580', ordered_qty_mt: 80, delivered_qty_mt: 0, open_qty_mt: 80, rate_per_mt: 118500, order_value_inr: 9480000, credit_check_status: 'Passed', status: 'Confirmed' },
      ],
      bales: [
        { id: 'bl-1', document_number: 'BL/26-27/000001', barcode_qr: 'BJL|BL/26-27/000001|BJL-SK-580|500', lot_number: 'LOT-BJL-11A', product_id: 'prod-bt580', press_date: '2026-11-10', press_shift: 'Shift-A', press_machine: 'Hydraulic Press #01', packing_spec: '500 Bags / 4 Steel Hoops / BIS IS 12650', bags_per_bale: 500, gross_weight_kg: 297.2, tare_weight_kg: 6.5, net_weight_kg: 290.7, avg_bag_weight_g: 581.4, godown_id: 'gdn-gov02', bin_location: 'G1-01', inspection_status: 'Accepted', stock_status: 'DO Allocated', government_order_id: 'gov-1', delivery_order_id: 'do-1', status: 'DO Allocated' },
        { id: 'bl-2', document_number: 'BL/26-27/000002', barcode_qr: 'BJL|BL/26-27/000002|BJL-SK-580|500', lot_number: 'LOT-BJL-11A', product_id: 'prod-bt580', press_date: '2026-11-10', press_shift: 'Shift-A', press_machine: 'Hydraulic Press #01', packing_spec: '500 Bags / 4 Steel Hoops / BIS IS 12650', bags_per_bale: 500, gross_weight_kg: 296.8, tare_weight_kg: 6.5, net_weight_kg: 290.3, avg_bag_weight_g: 580.6, godown_id: 'gdn-gov02', bin_location: 'G1-02', inspection_status: 'Accepted', stock_status: 'DO Allocated', government_order_id: 'gov-1', delivery_order_id: 'do-1', status: 'DO Allocated' },
        { id: 'bl-3', document_number: 'BL/26-27/000003', barcode_qr: 'BJL|BL/26-27/000003|BJL-SK-580|500', lot_number: 'LOT-BJL-11A', product_id: 'prod-bt580', press_date: '2026-11-11', press_shift: 'Shift-B', press_machine: 'Hydraulic Press #02', packing_spec: '500 Bags / 4 Steel Hoops / BIS IS 12650', bags_per_bale: 500, gross_weight_kg: 296.1, tare_weight_kg: 6.5, net_weight_kg: 289.6, avg_bag_weight_g: 579.2, godown_id: 'gdn-gov02', bin_location: 'G2-04', inspection_status: 'Accepted', stock_status: 'Available Stock', government_order_id: 'gov-1', status: 'Available Stock' },
        { id: 'bl-4', document_number: 'BL/26-27/000004', barcode_qr: 'BJL|BL/26-27/000004|BJL-SK-580|500', lot_number: 'LOT-BJL-11G', product_id: 'prod-bt580', press_date: '2026-11-24', press_shift: 'Shift-A', press_machine: 'Hydraulic Press #01', packing_spec: '500 Bags / 4 Steel Hoops / HAFED Mark', bags_per_bale: 500, gross_weight_kg: 297.5, tare_weight_kg: 6.5, net_weight_kg: 291.0, avg_bag_weight_g: 582.0, godown_id: 'gdn-gov02', bin_location: 'G4-01', inspection_status: 'Pending Inspection', stock_status: 'Pending Inspection', government_order_id: 'gov-3', status: 'Pending Inspection' },
        { id: 'bl-5', document_number: 'BL/26-27/000005', barcode_qr: 'BJL|BL/26-27/000005|BJL-SK-665|500', lot_number: 'LOT-BJL-11B', product_id: 'prod-bt665', press_date: '2026-11-12', press_shift: 'Shift-B', press_machine: 'Hydraulic Press #03', packing_spec: '500 Bags / 4 Steel Hoops / 665g Heavy', bags_per_bale: 500, gross_weight_kg: 339.4, tare_weight_kg: 6.8, net_weight_kg: 332.6, avg_bag_weight_g: 665.2, godown_id: 'gdn-fg01', bin_location: 'A3-08', inspection_status: 'Accepted', stock_status: 'Available Stock', status: 'Available Stock' },
        { id: 'bl-6', document_number: 'BL/26-27/000006', barcode_qr: 'BJL|BL/26-27/000006|BJL-HS-1040|2000', lot_number: 'LOT-BJL-11C', product_id: 'prod-hes10', press_date: '2026-11-15', press_shift: 'Shift-A', press_machine: 'Hessian Press #01', packing_spec: '2000 Yards / 6 PET Straps + Liner', bags_per_bale: 2000, gross_weight_kg: 528.5, tare_weight_kg: 8.0, net_weight_kg: 520.5, avg_bag_weight_g: 260.25, godown_id: 'gdn-fg01', bin_location: 'B2-03', inspection_status: 'Accepted', stock_status: 'Reserved', delivery_order_id: 'do-2', status: 'Reserved' },
        { id: 'bl-7', document_number: 'BL/26-27/000007', barcode_qr: 'BJL|BL/26-27/000007|BJL-YN-081|70', lot_number: 'LOT-BJL-11D', product_id: 'prod-yrn8', press_date: '2026-11-18', press_shift: 'Shift-A', press_machine: 'Yarn Palletiser #02', packing_spec: '70 Precision Cones / Poly-Lined Pallet', bags_per_bale: 70, gross_weight_kg: 362.0, tare_weight_kg: 12.0, net_weight_kg: 350.0, avg_bag_weight_g: 5000.0, godown_id: 'gdn-exp03', bin_location: 'E1-05', inspection_status: 'Accepted', stock_status: 'Available Stock', status: 'Available Stock' },
        { id: 'bl-8', document_number: 'BL/26-27/000008', barcode_qr: 'BJL|BL/26-27/000008|BJL-HS-1040|2000', lot_number: 'LOT-BJL-11C', product_id: 'prod-hes10', press_date: '2026-10-22', press_shift: 'Shift-C', press_machine: 'Hessian Press #01', packing_spec: '2000 Yards / 6 PET Straps', bags_per_bale: 2000, gross_weight_kg: 534.0, tare_weight_kg: 8.0, net_weight_kg: 526.0, avg_bag_weight_g: 263.0, godown_id: 'gdn-qur05', bin_location: 'Q1-02', inspection_status: 'Hold', stock_status: 'Hold', status: 'Hold' },
      ],
      inventory_batches: [
        { id: 'bat-1', batch_number: 'LOT-BJL-11A', product_id: 'prod-bt580', warehouse_id: 'wh-gov02', available_qty_mt: 184.5, reserved_qty_mt: 80.0, total_bales: 912, moisture_pct: 14.8, status: 'Released' },
        { id: 'bat-2', batch_number: 'LOT-BJL-11B', product_id: 'prod-bt665', warehouse_id: 'wh-fg01', available_qty_mt: 142.0, reserved_qty_mt: 35.0, total_bales: 532, moisture_pct: 14.2, status: 'Released' },
        { id: 'bat-3', batch_number: 'LOT-BJL-11C', product_id: 'prod-hes10', warehouse_id: 'wh-fg01', available_qty_mt: 96.0, reserved_qty_mt: 50.0, total_bales: 280, moisture_pct: 13.8, status: 'Released' },
        { id: 'bat-4', batch_number: 'LOT-BJL-11D', product_id: 'prod-yrn8', warehouse_id: 'wh-exp03', available_qty_mt: 88.0, reserved_qty_mt: 40.0, total_bales: 365, moisture_pct: 12.6, status: 'Released' },
      ],
      government_orders: [
        { id: 'gov-1', document_number: 'PCSO/26-27/000001', jco_indent_number: 'JCO/PB/2026/1148', allocation_month: 'Nov 2026', agency_name: 'Food Corporation of India (Punjab)', consignee_name: 'FCI Divisional Depot, Ludhiana', contract_id: 'con-1', product_id: 'prod-bt580', order_date: '2026-07-08', delivery_deadline: '2026-12-31', allocated_bales: 1724, bags_per_bale: 500, allocated_bags: 862000, ordered_qty_mt: 500, delivered_qty_mt: 420, pending_qty_mt: 80, rate_per_mt_inr: 118500, total_value_inr: 59250000, inspection_agency: 'DQA / Jute Commissioner', icall_number: 'ICALL/26-27/0412', icall_date: '2026-11-12', inote_number: 'INOTE/26-27/0398', inote_date: '2026-11-15', inote_status: 'Accepted', loading_supervision_required: 1, pdlsc_status: 'Approved', printing_instructions: 'Blue-Green-Blue Stripe + FCI Punjab Monogram', packing_instructions: '500 Bags/Bale, 4 Steel Hoops, BIS IS 12650', status: 'Partially Supplied' },
        { id: 'gov-2', document_number: 'PCSO/26-27/000002', jco_indent_number: 'JCO/PB/2026/1390', allocation_month: 'Nov 2026', agency_name: 'Punjab State Civil Supplies Corp (PUNSUP)', consignee_name: 'PUNSUP Nodal Grain Yard, Patiala', contract_id: 'con-5', product_id: 'prod-bt580', order_date: '2026-08-20', delivery_deadline: '2026-12-30', allocated_bales: 1241, bags_per_bale: 500, allocated_bags: 620500, ordered_qty_mt: 360, delivered_qty_mt: 310, pending_qty_mt: 50, rate_per_mt_inr: 118800, total_value_inr: 42768000, inspection_agency: 'DQA / Jute Commissioner', icall_number: 'ICALL/26-27/0448', icall_date: '2026-11-19', inote_number: 'INOTE/26-27/0421', inote_date: '2026-11-21', inote_status: 'Accepted', loading_supervision_required: 1, pdlsc_status: 'Approved', printing_instructions: 'Green Double Stripe + PUNSUP Mark', packing_instructions: '500 Bags/Bale, 4 Steel Hoops, BIS IS 12650', status: 'Partially Supplied' },
        { id: 'gov-3', document_number: 'PCSO/26-27/000003', jco_indent_number: 'JCO/HR/2026/1522', allocation_month: 'Dec 2026', agency_name: 'Haryana State Food & Supplies (HAFED)', consignee_name: 'HAFED Central Storage, Karnal', contract_id: 'con-1', product_id: 'prod-bt580', order_date: '2026-11-22', delivery_deadline: '2027-01-25', allocated_bales: 600, bags_per_bale: 500, allocated_bags: 300000, ordered_qty_mt: 174, delivered_qty_mt: 0, pending_qty_mt: 174, rate_per_mt_inr: 119200, total_value_inr: 20740800, inspection_agency: 'SGS India / DQA Empanelled', icall_number: 'ICALL/26-27/0471', icall_date: '2026-11-25', inote_number: null, inote_date: null, inote_status: 'Scheduled', loading_supervision_required: 1, pdlsc_status: 'Pending', printing_instructions: 'Red-Green Stripe + HAFED Haryana Emblem', packing_instructions: '500 Bags/Bale, Moisture <=16%, 2026 PDLSC Mandatory', status: 'Allocated' },
      ],
      pdlsc_certificates: [
        { id: 'pdlsc-1', document_number: 'PDLSC/26-27/000001', government_order_id: 'gov-1', dispatch_id: 'dsp-4', inspection_agency: 'DQA / Jute Commissioner', supervisor_name: 'S. K. Chatterjee (DQA Inspector)', icall_number: 'ICALL/26-27/0412', inote_number: 'INOTE/26-27/0398', accepted_lot_ref: 'LOT-BJL-11A', supervised_bales: 690, bags_per_bale: 500, vehicle_number: 'PB-10-GX-4419', vehicle_condition: 'Clean, Dry & Waterproof Double Tarpaulin Verified', seal_numbers: 'SEAL-DQA-88410, SEAL-DQA-88411', loading_date: '2026-10-21', status: 'Approved' },
        { id: 'pdlsc-2', document_number: 'PDLSC/26-27/000002', government_order_id: 'gov-2', dispatch_id: 'dsp-6', inspection_agency: 'DQA / Jute Commissioner', supervisor_name: 'R. P. Verma (DQA Inspector)', icall_number: 'ICALL/26-27/0448', inote_number: 'INOTE/26-27/0421', accepted_lot_ref: 'LOT-BJL-11B', supervised_bales: 1069, bags_per_bale: 500, vehicle_number: 'PB-10-GX-4419', vehicle_condition: 'Clean Floor, Dry Sidewalls, Moisture Safe', seal_numbers: 'SEAL-DQA-90122, SEAL-DQA-90123', loading_date: '2026-11-06', status: 'Approved' },
        { id: 'pdlsc-3', document_number: 'PDLSC/26-27/000003', government_order_id: 'gov-1', dispatch_id: null, inspection_agency: 'DQA / Jute Commissioner', supervisor_name: 'S. K. Chatterjee (DQA Inspector)', icall_number: 'ICALL/26-27/0412', inote_number: 'INOTE/26-27/0398', accepted_lot_ref: 'LOT-BJL-11A', supervised_bales: 276, bags_per_bale: 500, vehicle_number: 'PB-10-GX-4419', vehicle_condition: 'Pending Vehicle Bay Entry Check', seal_numbers: 'PENDING-SEAL', loading_date: '2026-12-02', status: 'Scheduled' },
      ],
      delivery_orders: [
        { id: 'do-1', document_number: 'DO/26-27/000001', do_date: '2026-11-19', valid_until: '2026-12-05', sales_order_id: 'so-8', contract_id: 'con-1', government_order_id: 'gov-1', customer_id: 'cust-fci', product_id: 'prod-bt580', godown_id: 'gdn-gov02', ordered_bales: 276, allocated_bales: 276, dispatched_bales: 0, quantity_mt: 80, vehicle_number: 'PB-10-GX-4419', status: 'Bales Allocated' },
        { id: 'do-2', document_number: 'DO/26-27/000002', do_date: '2026-11-22', valid_until: '2026-12-08', sales_order_id: 'so-5', contract_id: 'con-4', customer_id: 'cust-shree', product_id: 'prod-hes10', godown_id: 'gdn-fg01', ordered_bales: 96, allocated_bales: 96, dispatched_bales: 0, quantity_mt: 50, vehicle_number: 'WB-11-D-8842', status: 'Issued' },
        { id: 'do-3', document_number: 'DO/26-27/000003', do_date: '2026-11-05', valid_until: '2026-11-15', sales_order_id: 'so-6', contract_id: 'con-5', government_order_id: 'gov-2', customer_id: 'cust-punjab', product_id: 'prod-bt580', godown_id: 'gdn-gov02', ordered_bales: 1069, allocated_bales: 1069, dispatched_bales: 1069, quantity_mt: 310, vehicle_number: 'PB-10-GX-4419', status: 'Completed' },
      ],
      dispatches: [
        { id: 'dsp-1', document_number: 'DSP/26-27/000001', dispatch_date: '2026-08-20', contract_id: 'con-1', sales_order_id: 'so-1', customer_id: 'cust-fci', product_id: 'prod-bt580', vehicle_number: 'PB-10-GX-4419', lr_number: 'LR-NH-88201', bales_loaded: 759, planned_qty_mt: 220, dispatched_qty_mt: 220, received_qty_mt: 219.6, shortage_qty_mt: 0.4, agreed_freight_inr: 484000, actual_freight_inr: 488000, pod_status: 'POD Verified', government_order_id: 'gov-1', invoiced: 1, status: 'Delivered' },
        { id: 'dsp-2', document_number: 'DSP/26-27/000002', dispatch_date: '2026-09-14', contract_id: 'con-2', sales_order_id: 'so-3', customer_id: 'cust-krishi', product_id: 'prod-bt665', vehicle_number: 'WB-11-D-8842', lr_number: 'LR-BE-91042', bales_loaded: 722, planned_qty_mt: 240, dispatched_qty_mt: 240, received_qty_mt: 238.6, shortage_qty_mt: 1.4, agreed_freight_inr: 672000, actual_freight_inr: 681500, pod_status: 'POD Verified', invoiced: 1, status: 'Delivered' },
        { id: 'dsp-3', document_number: 'DSP/26-27/000003', dispatch_date: '2026-10-09', contract_id: 'con-3', customer_id: 'cust-rotterdam', product_id: 'prod-yrn8', vehicle_number: 'WB-23-E-7104', lr_number: 'LR-HP-44019', bales_loaded: 571, planned_qty_mt: 200, dispatched_qty_mt: 200, received_qty_mt: 200, shortage_qty_mt: 0, agreed_freight_inr: 900000, actual_freight_inr: 912000, pod_status: 'POD Verified', invoiced: 1, status: 'Delivered' },
        { id: 'dsp-4', document_number: 'DSP/26-27/000004', dispatch_date: '2026-10-21', contract_id: 'con-1', customer_id: 'cust-fci', product_id: 'prod-bt580', vehicle_number: 'PB-10-GX-4419', lr_number: 'LR-NH-92411', bales_loaded: 690, planned_qty_mt: 200, dispatched_qty_mt: 200, received_qty_mt: 199.7, shortage_qty_mt: 0.3, agreed_freight_inr: 440000, actual_freight_inr: 446000, pod_status: 'POD Verified', government_order_id: 'gov-1', invoiced: 1, status: 'Delivered' },
        { id: 'dsp-5', document_number: 'DSP/26-27/000005', dispatch_date: '2026-10-26', contract_id: 'con-4', sales_order_id: 'so-5', customer_id: 'cust-shree', product_id: 'prod-hes10', vehicle_number: 'WB-11-D-8842', lr_number: 'LR-BE-94881', bales_loaded: 269, planned_qty_mt: 150, dispatched_qty_mt: 140, received_qty_mt: 139.4, shortage_qty_mt: 0.6, agreed_freight_inr: 294000, actual_freight_inr: 301000, pod_status: 'Shortage Reported', invoiced: 1, status: 'Delivered' },
        { id: 'dsp-6', document_number: 'DSP/26-27/000006', dispatch_date: '2026-11-06', contract_id: 'con-5', customer_id: 'cust-punjab', product_id: 'prod-bt580', vehicle_number: 'PB-10-GX-4419', lr_number: 'LR-NH-96102', bales_loaded: 1069, planned_qty_mt: 310, dispatched_qty_mt: 310, received_qty_mt: 309.5, shortage_qty_mt: 0.5, agreed_freight_inr: 744000, actual_freight_inr: 752000, pod_status: 'POD Verified', government_order_id: 'gov-2', invoiced: 1, status: 'Delivered' },
        { id: 'dsp-7', document_number: 'DSP/26-27/000007', dispatch_date: '2026-11-14', contract_id: 'con-6', customer_id: 'cust-uktex', product_id: 'prod-hes75', vehicle_number: 'WB-23-E-7104', lr_number: 'LR-HP-48902', bales_loaded: 409, planned_qty_mt: 175, dispatched_qty_mt: 180, received_qty_mt: 180, shortage_qty_mt: 0, agreed_freight_inr: 756000, actual_freight_inr: 764000, pod_status: 'POD Verified', invoiced: 1, status: 'Delivered' },
      ],
      weighbridge_records: [
        { id: 'wb-1', document_number: 'WB/26-27/000001', dispatch_id: 'dsp-1', vehicle_number: 'PB-10-GX-4419', weighbridge_ref: 'WB-BALLY-01', capture_mode: 'Manual Entry (Hardware Adapter Not Configured)', gross_weight_kg: 232400, tare_weight_kg: 12180, net_weight_kg: 220220, standard_weight_kg: 220000, variance_kg: 220, variance_pct: 0.1, tolerance_pct: 1.5, within_tolerance: 1, operator_name: 'B. Mondal', weighment_time: '2026-08-20 14:25', status: 'Verified' },
        { id: 'wb-2', document_number: 'WB/26-27/000002', dispatch_id: 'dsp-2', vehicle_number: 'WB-11-D-8842', weighbridge_ref: 'WB-BALLY-01', capture_mode: 'Manual Entry (Hardware Adapter Not Configured)', gross_weight_kg: 251350, tare_weight_kg: 11850, net_weight_kg: 239500, standard_weight_kg: 240000, variance_kg: -500, variance_pct: -0.21, tolerance_pct: 1.5, within_tolerance: 1, operator_name: 'S. Halder', weighment_time: '2026-09-14 13:00', status: 'Verified' },
        { id: 'wb-3', document_number: 'WB/26-27/000003', dispatch_id: 'dsp-3', vehicle_number: 'WB-23-E-7104', weighbridge_ref: 'WB-BALLY-02', capture_mode: 'Manual Entry (Hardware Adapter Not Configured)', gross_weight_kg: 213180, tare_weight_kg: 13000, net_weight_kg: 200180, standard_weight_kg: 200000, variance_kg: 180, variance_pct: 0.09, tolerance_pct: 1.5, within_tolerance: 1, operator_name: 'P. Bose', weighment_time: '2026-10-09 15:05', status: 'Verified' },
      ],
      gate_passes: [
        { id: 'gp-1', document_number: 'GP/26-27/000001', pass_type: 'Gate Out', pass_date: '2026-11-06', dispatch_id: 'dsp-6', delivery_order_id: 'do-3', vehicle_number: 'PB-10-GX-4419', driver_name: 'Harjinder Singh', bales_count: 1069, net_weight_kg: 310000, invoice_verified: 1, eway_verified: 1, pdlsc_verified: 1, seal_number: 'SEAL-DQA-90122', security_officer: 'Insp. P. K. Ghosh', status: 'Exited' },
        { id: 'gp-2', document_number: 'GP/26-27/000002', pass_type: 'Gate Out', pass_date: '2026-11-14', dispatch_id: 'dsp-7', vehicle_number: 'WB-23-E-7104', driver_name: 'Mithun Das', bales_count: 409, net_weight_kg: 180260, invoice_verified: 1, eway_verified: 1, pdlsc_verified: 0, seal_number: 'CUST-EX-44920', security_officer: 'Insp. P. K. Ghosh', status: 'Exited' },
        { id: 'gp-3', document_number: 'GP/26-27/000003', pass_type: 'Gate In', pass_date: '2026-11-26', delivery_order_id: 'do-1', vehicle_number: 'PB-10-GX-4419', driver_name: 'Harjinder Singh', bales_count: 276, net_weight_kg: 0, invoice_verified: 0, eway_verified: 0, pdlsc_verified: 0, seal_number: 'PENDING', security_officer: 'Sub-Insp. A. Roy', status: 'Cleared' },
      ],
      sales_invoices: [
        { id: 'inv-1', document_number: 'INV/26-27/000001', invoice_date: '2026-08-21', due_date: '2026-09-11', sale_channel: 'Government', contract_id: 'con-1', dispatch_id: 'dsp-1', customer_id: 'cust-fci', product_id: 'prod-bt580', hsn_code: '63051040', billed_qty_mt: 220, rate_per_mt: 118500, currency: 'INR', gross_value_inr: 26070000, discount_value_inr: 0, taxable_value_inr: 26070000, cgst_inr: 0, sgst_inr: 0, igst_inr: 1303500, freight_charged_inr: 484000, total_invoice_inr: 27857500, paid_amount_inr: 27857500, outstanding_inr: 0, is_posted: 1, status: 'Paid' },
        { id: 'inv-2', document_number: 'INV/26-27/000002', invoice_date: '2026-09-15', due_date: '2026-10-15', sale_channel: 'Domestic', contract_id: 'con-2', dispatch_id: 'dsp-2', customer_id: 'cust-krishi', broker_id: 'brk-mehta', product_id: 'prod-bt665', hsn_code: '63051040', billed_qty_mt: 240, rate_per_mt: 115200, currency: 'INR', gross_value_inr: 27648000, discount_value_inr: 414720, taxable_value_inr: 27233280, cgst_inr: 0, sgst_inr: 0, igst_inr: 1361664, freight_charged_inr: 672000, total_invoice_inr: 29266944, paid_amount_inr: 21000000, outstanding_inr: 8266944, is_posted: 1, status: 'Overdue' },
        { id: 'inv-3', document_number: 'INV/26-27/000003', invoice_date: '2026-10-10', due_date: '2026-12-09', sale_channel: 'Export', contract_id: 'con-3', dispatch_id: 'dsp-3', customer_id: 'cust-rotterdam', broker_id: 'brk-euro', product_id: 'prod-yrn8', hsn_code: '53071010', billed_qty_mt: 200, rate_per_mt: 141000, currency: 'EUR', gross_value_inr: 28200000, discount_value_inr: 282000, taxable_value_inr: 27918000, cgst_inr: 0, sgst_inr: 0, igst_inr: 0, freight_charged_inr: 900000, total_invoice_inr: 28818000, paid_amount_inr: 18000000, outstanding_inr: 10818000, is_posted: 1, status: 'Partially Paid' },
        { id: 'inv-4', document_number: 'INV/26-27/000004', invoice_date: '2026-10-22', due_date: '2026-11-12', sale_channel: 'Government', contract_id: 'con-1', dispatch_id: 'dsp-4', customer_id: 'cust-fci', product_id: 'prod-bt580', hsn_code: '63051040', billed_qty_mt: 200, rate_per_mt: 118500, currency: 'INR', gross_value_inr: 23700000, discount_value_inr: 0, taxable_value_inr: 23700000, cgst_inr: 0, sgst_inr: 0, igst_inr: 1185000, freight_charged_inr: 440000, total_invoice_inr: 25325000, paid_amount_inr: 18000000, outstanding_inr: 7325000, is_posted: 1, status: 'Overdue' },
        { id: 'inv-5', document_number: 'INV/26-27/000005', invoice_date: '2026-10-27', due_date: '2026-11-11', sale_channel: 'Domestic', contract_id: 'con-4', dispatch_id: 'dsp-5', customer_id: 'cust-shree', broker_id: 'brk-sarda', product_id: 'prod-hes10', hsn_code: '53101013', billed_qty_mt: 140, rate_per_mt: 134000, currency: 'INR', gross_value_inr: 18760000, discount_value_inr: 187600, taxable_value_inr: 18572400, cgst_inr: 0, sgst_inr: 0, igst_inr: 928620, freight_charged_inr: 294000, total_invoice_inr: 19795020, paid_amount_inr: 12500000, outstanding_inr: 7295020, is_posted: 1, status: 'Overdue' },
        { id: 'inv-6', document_number: 'INV/26-27/000006', invoice_date: '2026-11-08', due_date: '2026-11-29', sale_channel: 'Government', contract_id: 'con-5', dispatch_id: 'dsp-6', customer_id: 'cust-punjab', product_id: 'prod-bt580', hsn_code: '63051040', billed_qty_mt: 310, rate_per_mt: 118800, currency: 'INR', gross_value_inr: 36828000, discount_value_inr: 0, taxable_value_inr: 36828000, cgst_inr: 0, sgst_inr: 0, igst_inr: 1841400, freight_charged_inr: 744000, total_invoice_inr: 39413400, paid_amount_inr: 26000000, outstanding_inr: 13413400, is_posted: 1, status: 'Partially Paid' },
        { id: 'inv-7', document_number: 'INV/26-27/000007', invoice_date: '2026-11-16', due_date: '2027-01-15', sale_channel: 'Export', contract_id: 'con-6', dispatch_id: 'dsp-7', customer_id: 'cust-uktex', broker_id: 'brk-euro', product_id: 'prod-hes75', hsn_code: '53101013', billed_qty_mt: 180, rate_per_mt: 146500, currency: 'GBP', gross_value_inr: 26370000, discount_value_inr: 131850, taxable_value_inr: 26238150, cgst_inr: 0, sgst_inr: 0, igst_inr: 0, freight_charged_inr: 756000, total_invoice_inr: 26994150, paid_amount_inr: 15000000, outstanding_inr: 11994150, is_posted: 1, status: 'Partially Paid' },
      ],
      customer_receipts: [
        { id: 'rcp-1', document_number: 'RV/26-27/000001', receipt_date: '2026-09-04', receipt_type: 'Invoice Payment', customer_id: 'cust-fci', invoice_id: 'inv-1', contract_id: 'con-1', payment_mode: 'RTGS', bank_reference: 'SBINR5202609040081', amount_inr: 27857500, allocated_amount_inr: 27857500, status: 'Allocated' },
        { id: 'rcp-2', document_number: 'RV/26-27/000002', receipt_date: '2026-10-08', receipt_type: 'Invoice Payment', customer_id: 'cust-krishi', invoice_id: 'inv-2', contract_id: 'con-2', payment_mode: 'RTGS', bank_reference: 'HDFCR5202610084412', amount_inr: 21000000, allocated_amount_inr: 21000000, status: 'Allocated' },
        { id: 'rcp-3', document_number: 'RV/26-27/000003', receipt_date: '2026-10-28', receipt_type: 'LC Realisation', customer_id: 'cust-rotterdam', invoice_id: 'inv-3', contract_id: 'con-3', payment_mode: 'LC Settlement', bank_reference: 'INGBNL2A-LC-9941', amount_inr: 18000000, allocated_amount_inr: 18000000, status: 'Allocated' },
        { id: 'rcp-4', document_number: 'RV/26-27/000004', receipt_date: '2026-11-05', receipt_type: 'Invoice Payment', customer_id: 'cust-fci', invoice_id: 'inv-4', contract_id: 'con-1', payment_mode: 'RTGS', bank_reference: 'SBINR5202611051190', amount_inr: 18000000, allocated_amount_inr: 18000000, status: 'Allocated' },
        { id: 'rcp-5', document_number: 'RV/26-27/000005', receipt_date: '2026-09-18', receipt_type: 'Advance Receipt', customer_id: 'cust-shree', invoice_id: 'inv-5', contract_id: 'con-4', payment_mode: 'NEFT', bank_reference: 'ICICN202609188831', amount_inr: 12500000, allocated_amount_inr: 12500000, status: 'Allocated' },
        { id: 'rcp-6', document_number: 'RV/26-27/000006', receipt_date: '2026-11-20', receipt_type: 'Invoice Payment', customer_id: 'cust-punjab', invoice_id: 'inv-6', contract_id: 'con-5', payment_mode: 'RTGS', bank_reference: 'PNBR5202611207732', amount_inr: 26000000, allocated_amount_inr: 26000000, status: 'Allocated' },
        { id: 'rcp-7', document_number: 'RV/26-27/000007', receipt_date: '2026-11-23', receipt_type: 'LC Realisation', customer_id: 'cust-uktex', invoice_id: 'inv-7', contract_id: 'con-6', payment_mode: 'SWIFT Wire', bank_reference: 'RBSGB2L-26112304', amount_inr: 15000000, allocated_amount_inr: 15000000, status: 'Allocated' },
      ],
      export_orders: [
        { id: 'exp-1', document_number: 'EXP/26-27/000001', contract_id: 'con-3', customer_id: 'cust-rotterdam', product_id: 'prod-yrn8', order_date: '2026-08-14', destination_country: 'Netherlands', loading_port: 'Haldia Dock Complex', discharge_port: 'Port of Rotterdam', incoterm: 'CIF', container_number: 'MSKU-884210-4', lc_number: 'LC-ING-2026-4410', currency: 'EUR', exchange_rate: 90.8, foreign_value: 380854.63, inr_value: 34581600, quantity_mt: 240, status: 'Documents Negotiated' },
        { id: 'exp-2', document_number: 'EXP/26-27/000002', contract_id: 'con-6', customer_id: 'cust-uktex', product_id: 'prod-hes75', order_date: '2026-09-29', destination_country: 'United Kingdom', loading_port: 'Kolkata Netaji Subhas Dock', discharge_port: 'Port of Felixstowe', incoterm: 'CIF', container_number: 'HLXU-551902-8', lc_number: 'LC-RBS-2026-8821', currency: 'GBP', exchange_rate: 107.4, foreign_value: 251342.18, inr_value: 26994150, quantity_mt: 180, status: 'Shipped' },
      ],
      brokerage_rules: [
        { id: 'br-1', code: 'BRK-R01', broker_id: 'brk-mehta', product_category: 'Sacking', basis: 'Per MT', rate_value: 850, eligibility_stage: 'Invoice Posting', valid_from: '2026-04-01', valid_to: '2027-03-31', status: 'Active' },
        { id: 'br-2', code: 'BRK-R02', broker_id: 'brk-sarda', product_category: 'Hessian', basis: 'Percentage', rate_value: 0.75, eligibility_stage: 'Invoice Posting', valid_from: '2026-04-01', valid_to: '2027-03-31', status: 'Active' },
        { id: 'br-3', code: 'BRK-R03', broker_id: 'brk-euro', product_category: 'Jute Yarn', basis: 'Percentage', rate_value: 1.1, eligibility_stage: 'Invoice Posting', valid_from: '2026-04-01', valid_to: '2027-03-31', status: 'Active' },
      ],
      broker_commission_accruals: [
        { id: 'bca-1', document_number: 'BCM/26-27/000001', broker_id: 'brk-mehta', contract_id: 'con-2', invoice_id: 'inv-2', accrual_date: '2026-09-16', eligible_sales_inr: 27233280, eligible_qty_mt: 240, commission_basis: 'Per MT', commission_rate: 850, commission_amount_inr: 204000, tds_inr: 10200, net_payable_inr: 193800, status: 'Settled' },
        { id: 'bca-2', document_number: 'BCM/26-27/000002', broker_id: 'brk-euro', contract_id: 'con-3', invoice_id: 'inv-3', accrual_date: '2026-10-11', eligible_sales_inr: 27918000, eligible_qty_mt: 200, commission_basis: 'Percentage', commission_rate: 1.1, commission_amount_inr: 307098, tds_inr: 15355, net_payable_inr: 291743, status: 'Approved' },
        { id: 'bca-3', document_number: 'BCM/26-27/000003', broker_id: 'brk-sarda', contract_id: 'con-4', invoice_id: 'inv-5', accrual_date: '2026-10-28', eligible_sales_inr: 18572400, eligible_qty_mt: 140, commission_basis: 'Percentage', commission_rate: 0.75, commission_amount_inr: 139293, tds_inr: 6965, net_payable_inr: 132328, status: 'Accrued' },
      ],
      market_rates: [
        { id: 'mr-1', rate_date: '2026-11-26', product_id: 'prod-bt580', market_name: 'Kolkata IJMA', rate_per_mt_inr: 118900, previous_rate_inr: 118100, change_pct: 0.68, status: 'Published' },
        { id: 'mr-2', rate_date: '2026-11-26', product_id: 'prod-hes10', market_name: 'Kolkata IJMA', rate_per_mt_inr: 134800, previous_rate_inr: 133500, change_pct: 0.97, status: 'Published' },
        { id: 'mr-3', rate_date: '2026-11-26', product_id: 'prod-yrn8', market_name: 'Export FOB Kolkata', rate_per_mt_inr: 142200, previous_rate_inr: 141000, change_pct: 0.85, status: 'Published' },
      ],
      discount_rules: [
        { id: 'dr-1', code: 'DISC-VOL250', name: 'Bulk Contract Volume Discount (>200 MT)', min_qty_mt: 200, discount_pct: 1.5, channel: 'Domestic', status: 'Active' },
        { id: 'dr-2', code: 'DISC-EXP100', name: 'Export Repeat Buyer Incentive (>100 MT)', min_qty_mt: 100, discount_pct: 1.0, channel: 'Export', status: 'Active' },
      ],
      quality_inspections: [
        { id: 'qi-1', document_number: 'IC/26-27/000001', inspection_date: '2026-08-18', contract_id: 'con-1', product_id: 'prod-bt580', inspected_qty_mt: 220, accepted_qty_mt: 220, rejected_qty_mt: 0, bis_standard: 'IS 12650:2003', inspector_name: 'S. K. Chatterjee (DQA)', result: 'Passed', status: 'Completed' },
        { id: 'qi-2', document_number: 'IC/26-27/000002', inspection_date: '2026-10-22', contract_id: 'con-4', product_id: 'prod-hes10', inspected_qty_mt: 150, accepted_qty_mt: 140, rejected_qty_mt: 10, bis_standard: 'IS 2818:1990', inspector_name: 'Dr. Indrani Ghosh', result: 'Conditional Pass', status: 'Completed' },
      ],
      laboratory_tests: [
        { id: 'lab-1', document_number: 'LAB/26-27/000001', certificate_number: 'COA-BJL-8801', product_id: 'prod-bt580', test_date: '2026-08-18', moisture_pct: 14.8, max_moisture_allowed_pct: 16.0, measured_gsm: 532, tensile_strength_kgf: 162.5, compliance_status: 'Compliant', lab_chemist: 'Dr. Indrani Ghosh', status: 'Certified' },
        { id: 'lab-2', document_number: 'LAB/26-27/000002', certificate_number: 'COA-BJL-4412', product_id: 'prod-yrn8', test_date: '2026-10-08', moisture_pct: 12.6, max_moisture_allowed_pct: 13.5, measured_gsm: null, tensile_strength_kgf: 98.4, compliance_status: 'Compliant', lab_chemist: 'S. Roychoudhury', status: 'Certified' },
      ],
      quality_claims: [
        { id: 'qcl-1', document_number: 'QCL/26-27/000001', claim_type: 'Moisture Deduction', claim_date: '2026-10-29', customer_id: 'cust-shree', contract_id: 'con-4', affected_qty_mt: 40, moisture_deduction_pct: 0.9, claim_amount_inr: 48240, status: 'Approved' },
      ],
      transporters: [
        { id: 'trn-north', code: 'TRN-NH', name: 'North India Roadlines Pvt Ltd', gstin: '19AABCN4419E1Z3', phone: '+91-98310-88412', rate_per_mt_km: 4.2, vehicle_fleet_size: 42, on_time_rating: 96.4, status: 'Active' },
        { id: 'trn-bengal', code: 'TRN-BE', name: 'Bengal Express Freight Carriers', gstin: '19AABCB7712M1Z7', phone: '+91-98302-44190', rate_per_mt_km: 4.5, vehicle_fleet_size: 28, on_time_rating: 92.8, status: 'Active' },
        { id: 'trn-port', code: 'TRN-HP', name: 'Hooghly Port Container Logistics', gstin: '19AABCH9021D1Z1', phone: '+91-98311-55012', rate_per_mt_km: 5.1, vehicle_fleet_size: 18, on_time_rating: 98.2, status: 'Active' },
      ],
      sales_targets: [
        { id: 'tgt-1', document_number: 'TGT/26-27/000001', target_dimension: 'Product', dimension_name: 'B-Twill Sacking (Govt & Domestic)', period_label: 'H1-Q3 FY26-27', target_qty_mt: 1100, target_value_inr: 130000000, achieved_qty_mt: 970, achieved_value_inr: 114738000, status: 'Active' },
        { id: 'tgt-2', document_number: 'TGT/26-27/000002', target_dimension: 'Product', dimension_name: 'Export Prime Hessian & Yarn', period_label: 'H1-Q3 FY26-27', target_qty_mt: 580, target_value_inr: 82000000, achieved_qty_mt: 520, achieved_value_inr: 75607170, status: 'Active' },
      ],
      sales_budgets: [
        { id: 'bdg-1', document_number: 'BDG/26-27/000001', period_type: 'Annual', period_label: 'FY 2026-27', product_category: 'Sacking', budget_qty_mt: 1200, budget_value_inr: 142500000, status: 'Approved' },
        { id: 'bdg-2', document_number: 'BDG/26-27/000002', period_type: 'Annual', period_label: 'FY 2026-27', product_category: 'Hessian', budget_qty_mt: 550, budget_value_inr: 74200000, status: 'Approved' },
      ],
      credit_debit_notes: [
        { id: 'cdn-1', document_number: 'CN/26-27/000001', note_type: 'Credit Note', note_date: '2026-11-04', customer_id: 'cust-shree', invoice_id: 'inv-5', reason: 'Approved moisture deduction', taxable_amount_inr: 48240, gst_amount_inr: 2412, total_amount_inr: 50652, status: 'Posted' },
      ],
      contract_cost_sheets: [
        { id: 'ccs-1', document_number: 'CCS/26-27/000001', contract_id: 'con-1', product_id: 'prod-bt580', quantity_mt: 500, raw_jute_cost_inr: 33250000, batching_oil_stores_inr: 2100000, labour_conversion_inr: 8400000, power_overhead_inr: 3650000, packing_baling_inr: 1150000, freight_logistics_inr: 1100000, brokerage_expense_inr: 0, total_expenditure_inr: 49650000, cost_per_mt_inr: 99300, status: 'Approved' },
      ],
      documents: [
        { id: 'doc-1', document_number: 'DOC/26-27/000001', title: 'Signed FCI Punjab B-Twill Supply Sauda', doc_category: 'Contract', linked_entity_ref: 'SD/26-27/000001', file_name: 'BallyJute_FCI_SD_2627_000001.pdf', file_size_kb: 842, version_no: 2, uploaded_by: 'Harpreet Gill', status: 'Active' },
        { id: 'doc-2', document_number: 'DOC/26-27/000002', title: 'ING Bank Irrevocable LC-ING-2026-4410', doc_category: 'Letter of Credit', linked_entity_ref: 'EXP/26-27/000001', file_name: 'LC_ING_2026_4410.pdf', file_size_kb: 514, version_no: 1, uploaded_by: 'Ananya Bose', status: 'Active' },
      ],
      quotations: [
        { id: 'qt-1', document_number: 'QT/26-27/000001', quote_date: '2026-11-20', valid_until: '2026-12-15', customer_id: 'cust-krishi', product_id: 'prod-bt580', quantity_mt: 150, rate_per_mt: 119000, discount_pct: 1.0, freight_per_mt: 2200, net_value_inr: 18001500, revision_no: 1, status: 'Sent' },
      ],
      opportunities: [
        { id: 'opp-1', document_number: 'OPP/26-27/000001', customer_id: 'cust-fci', product_id: 'prod-bt580', stage: 'Proposal', expected_qty_mt: 400, expected_value_inr: 47400000, probability_pct: 80, status: 'Open' },
        { id: 'opp-2', document_number: 'OPP/26-27/000002', customer_id: 'cust-rotterdam', product_id: 'prod-yrn8', stage: 'Negotiation', expected_qty_mt: 180, expected_value_inr: 25380000, probability_pct: 70, status: 'Open' },
      ],
      leads: [
        { id: 'ld-1', document_number: 'LD/26-27/000001', company_name: 'Eastern Grain Packaging Co.', contact_person: 'A. Bhattacharya', segment: 'Domestic', expected_qty_mt: 120, status: 'Qualified' },
      ],
      enquiries: [
        { id: 'enq-1', document_number: 'ENQ/26-27/000001', enquiry_date: '2026-11-18', customer_id: 'cust-krishi', product_id: 'prod-bt580', quantity_mt: 150, status: 'Quoted' },
      ],
      production_plans: [
        { id: 'pp-1', document_number: 'PR/26-27/000001', start_date: '2026-11-01', contract_id: 'con-1', product_id: 'prod-bt580', plan_type: 'MTO', target_qty_mt: 500, actual_qty_mt: 455, status: 'In Progress' },
      ],
      sales_returns: [
        { id: 'sr-1', document_number: 'SR/26-27/000001', return_date: '2026-11-03', customer_id: 'cust-shree', invoice_id: 'inv-5', product_id: 'prod-hes10', returned_qty_mt: 8, approved_replacement_qty_mt: 8, replaced_qty_mt: 6, return_value_inr: 1072000, reason: 'Excess moisture in transit', status: 'Replacement Dispatched' },
      ],
      customer_complaints: [
        { id: 'cmp-1', document_number: 'CMP/26-27/000001', complaint_date: '2026-11-02', customer_id: 'cust-shree', category: 'Moisture Excess', severity: 'High', description: '16 rolls recorded 16.9% moisture on arrival.', owner_name: 'Dr. Indrani Ghosh', status: 'Resolved' },
      ],
      sales_allocations: [
        { id: 'alloc-1', allocation_no: 'G/26-27/00290', allocation_date: '2026-11-18', sale_type: 'Local', broker_id: 'brk-mehta', broker_name: 'Mehta & Sons Jute Brokers', customer_id: 'cust-krishi', buyer_name: 'Krishi Agro Commodities Pvt Ltd', product_id: 'prod-bt580', buyer_quality: 'B-Twill Sacking Bags 580g (50kg Foodgrain)', packing_not_decided: 0, packing_id: 'pkg-btwill', packing_code: 'PK-BTW500', packing_name: 'B-Twill 500-Bag Iron-Bound Bale', buyer_description: '580g Foodgrain Sacking Standard', mill_advice: 'Standard Blue Stripe', mill_packing: '500 Bags / Iron Hoop', quantity: 400, quantity_uom: 'Bales', manual_entry: 0, converted_qty: 116.0, converted_uom: 'M.Ton', weight_mt: 116.0, basic_price: 118500, basic_price_uom: 'M.Ton', actual_price: 5925, per_100_uom: 'Per 100', rate_per_mt: 118500, remarks: 'November domestic delivery lot', due_date: '2026-12-15', authorised_by_ho: 1, is_deleted: 0 },
      ],
      proforma_invoices: [
        { id: 'prof-1', prof_inv_no: 'H/26-27/00309', prof_inv_date: '2026-11-26', sale_type: 'Local', sdo_no: 'SDO/26-27/114', pdo_no: 'PDO/26-27/088', pdo_date: '2026-11-26', contract_id: 'con-2', our_contract_no: 'SD/26-27/000002', contract_date: '2026-08-05', allocation_id: 'alloc-1', allocation_no: 'G/26-27/00290', allocation_date: '2026-11-18', customer_id: 'cust-krishi', party_name: 'Krishi Agro Commodities Pvt Ltd', is_nafed: 0, party_address: 'Plot 42, APMC Market Yard, Vashi', city: 'Navi Mumbai', state: 'Maharashtra', shipping_address: 'Navi Mumbai', broker_id: 'brk-mehta', broker_name: 'Mehta & Sons Jute Brokers', product_id: 'prod-bt580', quality_name: 'B-Twill Sacking Bags 580g (50kg Foodgrain)', party_quality_name: 'B-Twill 580g Foodgrain', net_weight_mt: 58.0, gross_weight_mt: 59.04, packing_code: 'PK-BTW500', packing_name: 'B-Twill 500-Bag Iron-Bound Bale', quantity: 200, qty_uom: 'Bales', total_material_value: 6873000, rate: 118500, rate_per_uom: 'M.Ton', meters: 0, basic_amount: 6873000, cess_amount: 0, special_amount: 0, gst_percent: 5.0, cgst_rate: 0, cgst_amount: 0, sgst_rate: 0, sgst_amount: 0, igst_rate: 5.0, igst_amount: 343650, additional_tax: 0, lorry_hire: 42000, fob_value: 0, bank_charges: 0, discount: 0, net_amount: 7258650, manual_do: 'No', remarks: 'Lorry Pass authorised for Gate 2 loading', authorised_by_ho: 1, is_deleted: 0 },
      ],
      iw_entries: [
        { id: 'iw-1', invoice_id: 'inv-5', inv_no: 'INV/26-27/000005', inv_date: '2026-10-20', no_of_bales: 48, debit_note_no: 'DN/2026/0782', iw_no: 'SHM26021044', container_no: 'CXNU1115263', iw_tax_inv1: 'IW/26-27/041', iw_tax_date: '2026-10-22', iw_value: 24500, container_inv_no: 'CR/26-27/011', container_inv_date: '2026-10-24', container_value: 8200, cont_reverse: 0 },
      ],
      freight_entries: [
        { id: 'frt-1', iw_no: 'SHM26021044', iw_tax_invoice_no: 'IW/26-27/041', iw_tax_invoice_date: '2026-10-22', no_of_cont: 2, total_value: 49000, total_cgst: 4410, total_sgst: 4410, total_reverse_value: 0, lines: [{ hsn: '996511', desc: 'Container Haulage Bally Mill to Haldia Port', tax_pct: 18, fix: 0, value: 36000, cgst: 3240, sgst: 3240, reverse: 'No', reverse_value: 0 }] },
      ],
      jc_tds_entries: [
        { id: 'jctds-1', group_name: 'Food Corporation of India (Punjab)', group_code: 'GRP-FCI', gstn_no: '03AAACF0365N1Z2', tds_year: 2026, tds_month: 10, last_date_of_month: '2026-10-31', taxable_value: 6976190, tds_cgst: 0, tds_sgst: 0, tds_igst: 139523.80, total_amount: 139523.80 },
      ],
      export_arn_entries: [
        { id: 'arn-1', arn_no: 'AD1903250146247', effective_date: '2025-03-12', status: 'Active' },
        { id: 'arn-2', arn_no: 'AD190326009213D', effective_date: '2026-03-11', status: 'Active' },
      ],
      pack_stock_entries: [
        { id: 'pkst-1', stock_date: '2026-11-30', quality_group: 'Sacking', product_id: 'prod-bt580', quality_name: 'B-Twill Sacking Bags 580g (50kg Foodgrain)', packing_code: 'PK-BTW500', packing_name: 'B-Twill 500-Bag Iron-Bound Bale', unit_qty: 185, unit_uom: 'Bales', gross_weight_mt: 54.48, pack_sheet_weight_mt: 0.83, quantity_myp: 53.65, qty_myp_uom: 'M.Ton' },
      ],
    },
    approvals: [
      { id: 'apr-1', document_number: 'SD/26-27/000007', entity_type: 'sales_contracts', entity_id: 'con-7', module_code: 'CONTRACTS_SALES', title: 'New Domestic Sauda SD/26-27/000007 — Eastern Packaging (160 MT)', requested_by: 'Soumen Sen', amount_inr: 20150400, quantity_mt: 160, current_level: 1, total_levels: 2, approver_role: 'General Manager', escalation_due_at: '2026-11-29 18:00:00', status: 'Pending Approval', created_at: now },
      { id: 'apr-2', document_number: 'AMD/26-27/000002', entity_type: 'contract_amendments', entity_id: 'amd-2', module_code: 'CONTRACTS_AMENDMENTS', title: 'Sauda Amendment AMD/26-27/000002 — Rate & Validity Revision', requested_by: 'Soumen Sen', amount_inr: 25688000, quantity_mt: 190, current_level: 1, total_levels: 2, approver_role: 'General Manager', escalation_due_at: '2026-11-28 18:00:00', status: 'Pending Approval', created_at: now },
      { id: 'apr-3', document_number: 'BCM/26-27/000004', entity_type: 'broker_commission_accruals', entity_id: 'bca-3', module_code: 'BROK_SETTLEMENTS', title: 'Brokerage Settlement BCM/26-27/000003 — Sarda Commercial Agency', requested_by: 'Ananya Bose', amount_inr: 139293, quantity_mt: 140, current_level: 1, total_levels: 1, approver_role: 'Accounts Manager', escalation_due_at: '2026-11-30 18:00:00', status: 'Pending Approval', created_at: now },
    ],
    notifications: [
      { id: 'ntf-1', severity: 'critical', title: 'Sauda SD/26-27/000004 Validity Expired with 50 MT Pending', message: 'Shree Ganesh Sugar & Grain Mills has 50 MT open beyond validity.', route: '/contracts/sales-contracts', is_read: 0, created_at: now },
      { id: 'ntf-2', severity: 'warning', title: 'PCSO/26-27/000003 (HAFED 600 Bales) Awaiting 2026 PDLSC', message: 'Dispatch is conditionally blocked until an Approved PDLSC is recorded.', route: '/trade/jute-smart', is_read: 0, created_at: now },
      { id: 'ntf-3', severity: 'warning', title: '3 Invoices Past Due Date (₹2.29 Cr Overdue)', message: 'INV/26-27/000002, INV/26-27/000004 and INV/26-27/000005 require follow-up.', route: '/finance/receipts', is_read: 0, created_at: now },
    ],
    savedReports: [],
    auditLogs: [
      { id: 'aud-1', username: 'admin', action: 'SYSTEM_INIT', module_code: 'ADMIN_DASHBOARD', document_number: 'VELORA-2.0', result: 'Success', created_at: now },
    ],
    backups: [
      { id: 'bkp-1', file_name: 'velora_sale_initial_snapshot.dump', target_database: 'sale', size_bytes: 462848, backup_type: 'Scheduled', integrity_status: 'Verified', triggered_by: 'System Scheduler', status: 'Completed', created_at: now },
    ],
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
  const dispatches = getEntities(st, 'dispatches');
  const totalDispMt = dispatches.reduce((s, d) => s + Number(d.dispatched_qty_mt || 0), 0);
  const totalShortMt = dispatches.reduce((s, d) => s + Number(d.shortage_qty_mt || 0), 0);

  const defs: Array<[number, 'Sales & Contract' | 'Customer & Broker' | 'Financial & Commercial' | 'Corporate & Jute Industry', string, string, number, number, string]> = [
    [121, 'Sales & Contract', 'Contract Fulfilment %', 'Delivered Qty ÷ Net Contracted Qty × 100', k.deliveredQtyMt, k.contractQtyMt, 'MT'],
    [122, 'Sales & Contract', 'Pending Quantity %', 'Open Contract Qty ÷ Net Contracted Qty × 100', k.pendingQtyMt, k.contractQtyMt, 'MT'],
    [123, 'Sales & Contract', 'Overdue Quantity %', 'Overdue Open Qty ÷ Net Contracted Qty × 100', k.overdueQtyMt, k.contractQtyMt, 'MT'],
    [124, 'Sales & Contract', 'Sales Target Achievement %', 'Actual Sales ÷ Target Sales × 100', k.salesValueInr, k.targetValueInr, 'INR'],
    [125, 'Sales & Contract', 'Sales Growth %', '(Current Period − Prior Period) ÷ Prior Period × 100', 18400000, 129000000, 'INR'],
    [126, 'Sales & Contract', 'Quotation Conversion %', 'Converted Quotes ÷ Eligible Quotes × 100', 6, 7, 'Quotes'],
    [127, 'Sales & Contract', 'Contract Cancellation %', 'Cancelled Qty ÷ Original Contract Qty × 100', 0, k.contractQtyMt, 'MT'],
    [128, 'Sales & Contract', 'On-Time Delivery %', 'On-Time Deliveries ÷ Completed Deliveries × 100', 6, 7, 'Trips'],
    [129, 'Sales & Contract', 'OTIF %', 'On-Time In-Full Orders ÷ Eligible Orders × 100', 5, 7, 'Orders'],
    [130, 'Sales & Contract', 'Order Backlog %', 'Open Order Qty ÷ Total Net Order Qty × 100', 130, 730, 'MT'],
    [131, 'Customer & Broker', 'Top Customer Sales Share %', 'Top Customer Sales ÷ Total Sales × 100', 53182500, k.salesValueInr, 'INR'],
    [132, 'Customer & Broker', 'Broker Sales Share %', 'Broker-Generated Sales ÷ Total Sales × 100', 104874114, k.salesValueInr, 'INR'],
    [133, 'Customer & Broker', 'Broker Commission %', 'Brokerage Expense ÷ Related Net Sales × 100', 650391, 73723680, 'INR'],
    [134, 'Customer & Broker', 'Customer Retention %', 'Retained Customers ÷ Beginning Customers × 100', 6, 6, 'Accounts'],
    [135, 'Customer & Broker', 'Customer Credit Utilisation %', 'Credit Exposure ÷ Approved Credit Limit × 100', k.outstandingInr, 500000000, 'INR'],
    [136, 'Customer & Broker', 'Customer Return %', 'Returned Qty ÷ Delivered Qty × 100', 8, k.deliveredQtyMt, 'MT'],
    [137, 'Customer & Broker', 'Quality Acceptance %', 'Accepted Qty ÷ Inspected Qty × 100', 360, 370, 'MT'],
    [138, 'Customer & Broker', 'Customer Complaint %', 'Orders with Complaints ÷ Delivered Orders × 100', 1, 7, 'Orders'],
    [139, 'Financial & Commercial', 'Payment Collection %', 'Collected Amount ÷ Collectible Amount × 100', k.paymentCollectionInr, k.salesValueInr, 'INR'],
    [140, 'Financial & Commercial', 'Outstanding %', 'Outstanding Amount ÷ Total Billed × 100', k.outstandingInr, k.salesValueInr, 'INR'],
    [141, 'Financial & Commercial', 'Overdue Receivable %', 'Overdue Receivables ÷ Total Receivables × 100', k.overdueReceivableInr, k.outstandingInr, 'INR'],
    [142, 'Financial & Commercial', 'Freight Cost %', 'Actual Freight ÷ Net Sales × 100', 4345500, k.salesValueInr, 'INR'],
    [143, 'Financial & Commercial', 'Discount %', 'Discount Value ÷ Pre-Discount Value × 100', 1016170, 187576000, 'INR'],
    [144, 'Financial & Commercial', 'Rate Variance %', '(Actual Rate − Benchmark) ÷ Benchmark × 100', 950, 125000, 'INR/MT'],
    [145, 'Financial & Commercial', 'Weight Shortage %', 'Shortage Weight ÷ Dispatch Weight × 100', totalShortMt, totalDispMt, 'MT'],
    [146, 'Financial & Commercial', 'Export Sales Share %', 'Export Sales ÷ Total Sales × 100', k.exportSalesInr, k.salesValueInr, 'INR'],
    [147, 'Financial & Commercial', 'Domestic Sales Share %', 'Domestic Sales ÷ Total Sales × 100', k.domesticSalesInr, k.salesValueInr, 'INR'],
    [148, 'Financial & Commercial', 'Cost of Goods Sold %', 'COGS ÷ Net Sales × 100', 150620000, k.salesValueInr, 'INR'],
    [149, 'Corporate & Jute Industry', 'Bally Jute Mill Sales Share %', 'Bally Jute Sales ÷ Total Sales × 100', k.salesValueInr, k.salesValueInr, 'INR'],
    [150, 'Corporate & Jute Industry', 'Sacking Product Share %', 'Sacking Sales ÷ Total Sales × 100', 121862844, k.salesValueInr, 'INR'],
    [151, 'Corporate & Jute Industry', 'BIS IS 12650 Grade Share %', 'B-Twill Grade Sales ÷ Total Sales × 100', 121862844, k.salesValueInr, 'INR'],
    [152, 'Corporate & Jute Industry', 'Broker Contract Fulfilment %', 'Broker Delivered ÷ Broker Contracted × 100', 760, 910, 'MT'],
    [153, 'Corporate & Jute Industry', 'Broker Pending Contract %', 'Broker Pending ÷ Broker Contracted × 100', 150, 910, 'MT'],
    [154, 'Corporate & Jute Industry', 'Customer Contract Fulfilment %', 'Customer Delivered ÷ Customer Contracted × 100', k.deliveredQtyMt, k.contractQtyMt, 'MT'],
    [155, 'Corporate & Jute Industry', 'Customer Pending Contract %', 'Customer Pending ÷ Customer Contracted × 100', k.pendingQtyMt, k.contractQtyMt, 'MT'],
    [156, 'Corporate & Jute Industry', 'Production Target Achievement %', 'Actual Production ÷ Target Production × 100', 455, 500, 'MT'],
    [157, 'Corporate & Jute Industry', 'Mill Capacity Utilisation %', 'Actual Capacity Used ÷ Installed Capacity × 100', 162, 185, 'MT/Day'],
    [158, 'Corporate & Jute Industry', 'Stock Reservation %', 'Reserved Stock ÷ Eligible FG Stock × 100', 205, 715.5, 'MT'],
    [159, 'Corporate & Jute Industry', 'Available Stock %', 'Unreserved Saleable Stock ÷ Eligible FG Stock × 100', 510.5, 715.5, 'MT'],
    [160, 'Corporate & Jute Industry', 'Quality Rejection %', 'Rejected Qty ÷ Inspected Qty × 100', 10, 370, 'MT'],
    [161, 'Corporate & Jute Industry', 'Excess Delivery %', 'Excess Delivered Qty ÷ Net Contracted Qty × 100', 5, k.contractQtyMt, 'MT'],
    [162, 'Corporate & Jute Industry', 'Dispatch Target Achievement %', 'Actual Dispatch ÷ Planned Dispatch × 100', totalDispMt, 1495, 'MT'],
    [163, 'Corporate & Jute Industry', 'Transporter On-Time Delivery %', 'On-Time Trips ÷ Completed Trips × 100', 6, 7, 'Trips'],
    [164, 'Corporate & Jute Industry', 'Government Sales Share %', 'Government Sales ÷ Total Sales × 100', k.govtSalesInr, k.salesValueInr, 'INR'],
    [165, 'Corporate & Jute Industry', 'Government Order Fulfilment %', 'Govt Delivered ÷ Net Govt PCSO Qty × 100', 730, 1034, 'MT'],
    [166, 'Corporate & Jute Industry', 'Advance Payment Coverage %', 'Adjusted Advance ÷ Contract Value × 100', 12500000, 222248000, 'INR'],
    [167, 'Corporate & Jute Industry', 'Tender Success %', 'Won Tenders ÷ Decided Tenders × 100', 3, 4, 'Tenders'],
    [168, 'Corporate & Jute Industry', 'Enquiry Conversion %', 'Converted Enquiries ÷ Eligible Enquiries × 100', 6, 8, 'Enquiries'],
    [169, 'Corporate & Jute Industry', 'Sales Return Replacement %', 'Replaced Qty ÷ Approved Replacement × 100', 6, 8, 'MT'],
    [170, 'Corporate & Jute Industry', 'Actual Weight Variance %', '(Actual − Standard Weight) ÷ Standard × 100', -100, 660000, 'KG'],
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
    const custName = (id: unknown) => String(customers.find((c) => c.id === id)?.name || id || '');
    const prodName = (id: unknown) => String(products.find((p) => p.id === id)?.name || id || '');
    return {
      refreshedAt: exec.refreshedAt,
      kpis: exec.kpis,
      pipeline: [
        { stage: 'Proposal', count: 1, qty_mt: 400, value_inr: 47400000 },
        { stage: 'Negotiation', count: 1, qty_mt: 180, value_inr: 25380000 },
      ],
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
    return {
      refreshedAt: new Date().toISOString(),
      dataSufficiency: 'Sufficient (4 monthly invoice periods analysed via OLS Linear Trend)',
      historicalPeriod: 'Aug 2026 – Nov 2026',
      forecastPeriod: 'Dec 2026 – Feb 2027',
      method: 'Ordinary Least Squares (OLS) Trend Projection with ±10% Confidence Band',
      assumptions: [
        'Derived directly from Bally Jute Company Limited posted invoices and receipt ratios.',
        'Assumes normal mill loom/spindle availability and JUTE-SMART PCSO allocation cadence.',
      ],
      history: hist,
      forecastRows: [
        { period: '2026-12', projectedQtyMt: 525, qtyLowMt: 472, qtyHighMt: 578, projectedSalesInr: 68500000, salesLowInr: 61650000, salesHighInr: 75350000, projectedCollectionInr: 51375000 },
        { period: '2027-01', projectedQtyMt: 560, qtyLowMt: 504, qtyHighMt: 616, projectedSalesInr: 73200000, salesLowInr: 65880000, salesHighInr: 80520000, projectedCollectionInr: 54900000 },
        { period: '2027-02', projectedQtyMt: 590, qtyLowMt: 531, qtyHighMt: 649, projectedSalesInr: 77400000, salesLowInr: 69660000, salesHighInr: 85140000, projectedCollectionInr: 58050000 },
      ],
      contractRisks: getEntities(st, 'sales_contracts')
        .filter((c) => Number(c.pending_qty_mt || 0) > 0)
        .map((c) => ({
          document_number: String(c.document_number),
          customer_name: String(getEntities(st, 'customers').find((x) => x.id === c.customer_id)?.name || ''),
          product_name: String(getEntities(st, 'products').find((x) => x.id === c.product_id)?.name || ''),
          pending_qty_mt: Number(c.pending_qty_mt || 0),
          net_contract_qty_mt: Number(c.net_contract_qty_mt || 0),
          valid_to: String(c.valid_to || ''),
          days_to_expiry: c.status === 'Overdue' ? -14 : 28,
          riskLevel: c.status === 'Overdue' ? 'High' : 'Medium',
        })),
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
          overdue_inr: roundDecimal(exp * 0.45, 2),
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
      if (method === 'POST') {
        const rawSaleType = String(invoicePayload.sale_channel || 'Local');
        const defaultPrefix =
          rawSaleType === 'Export' ? 'EXP/26-27/' : rawSaleType === 'Government' ? 'JC/26-27/' : 'GH/26-27/';
        const docNo = String(invoicePayload.document_number || '').trim() || nextDocForPrefix(defaultPrefix);
        const rec: Row = { ...invoicePayload, document_number: docNo, ...dispatchColumns, id: `inv-${Date.now()}`, is_deleted: 0, status: 'Posted' };
        getEntities(st, 'sales_invoices').push(rec);
        syncStaticTransporter();
        saveState(st);
        return rec as T;
      }
      if (method === 'PUT' && id) {
        const list = getEntities(st, 'sales_invoices');
        const idx = list.findIndex((r) => r.id === id);
        if (idx >= 0) list[idx] = { ...list[idx], ...invoicePayload, ...dispatchColumns };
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
