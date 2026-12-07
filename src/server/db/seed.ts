import crypto from 'node:crypto';
import { getDb, runInTransaction } from './connection.ts';
import { ALL_SUBMODULES, MODULE_TREE, PERMISSION_ACTIONS } from '../../shared/modules.ts';
import { hashPassword } from '../security/auth.ts';

const DEFAULT_ROLES = [
  { id: 'role-super-admin', code: 'SUPER_ADMIN', name: 'Super Administrator', description: 'Unrestricted enterprise governance and security control for Bally Jute Company Limited', is_system: 1, is_admin: 1 },
  { id: 'role-admin', code: 'ADMIN', name: 'Administrator', description: 'User, role, permission, Application Configuration and master data administration', is_system: 1, is_admin: 1 },
  { id: 'role-director', code: 'DIRECTOR', name: 'Director', description: 'Executive board visibility and high-value commercial approvals', is_system: 0, is_admin: 0 },
  { id: 'role-md', code: 'MANAGING_DIRECTOR', name: 'Managing Director', description: 'Mill-wide executive dashboard, budgets and final Sauda approvals', is_system: 0, is_admin: 0 },
  { id: 'role-gm', code: 'GENERAL_MANAGER', name: 'General Manager', description: 'Bally Jute Mill commercial and operational leadership with approval rights', is_system: 0, is_admin: 0 },
  { id: 'role-sales-mgr', code: 'SALES_MANAGER', name: 'Sales Manager', description: 'CRM, pricing, Sauda contracts, sales orders, JUTE-SMART PCSO and brokerage oversight', is_system: 0, is_admin: 0 },
  { id: 'role-sales-exec', code: 'SALES_EXECUTIVE', name: 'Sales Executive', description: 'Leads, enquiries, quotations, and Sauda preparation', is_system: 0, is_admin: 0 },
  { id: 'role-contract-exec', code: 'CONTRACT_EXECUTIVE', name: 'Contract Executive', description: 'Sales contracts (Sauda), amendments, release orders and fulfilment tracking', is_system: 0, is_admin: 0 },
  { id: 'role-dispatch-mgr', code: 'DISPATCH_MANAGER', name: 'Dispatch Manager', description: 'Delivery Orders, Bale allocation, PDLSC checks, Gate Pass, Weighbridge and Dispatches', is_system: 0, is_admin: 0 },
  { id: 'role-dispatch-exec', code: 'DISPATCH_EXECUTIVE', name: 'Dispatch Executive', description: 'Daily bale loading, weighment recording, Gate Pass and LR generation', is_system: 0, is_admin: 0 },
  { id: 'role-prod-mgr', code: 'PRODUCTION_MANAGER', name: 'Production Manager', description: 'MTO/MTS production plans, MRP and Bally Jute loom/spindle capacity planning', is_system: 0, is_admin: 0 },
  { id: 'role-inv-mgr', code: 'INVENTORY_MANAGER', name: 'Godown & Bale Manager', description: 'Godowns, Bale Register, barcodes/QR labels, finished goods batches and stock reservations', is_system: 0, is_admin: 0 },
  { id: 'role-qual-mgr', code: 'QUALITY_MANAGER', name: 'Quality Manager', description: 'Pre-dispatch inspection, BIS lab COA, ICALL/INOTE, PDLSC and moisture claims', is_system: 0, is_admin: 0 },
  { id: 'role-acc-mgr', code: 'ACCOUNTS_MANAGER', name: 'Accounts Manager', description: 'GST invoicing, receivables, collections, credit notes and brokerage settlement', is_system: 0, is_admin: 0 },
  { id: 'role-acc-exec', code: 'ACCOUNTS_EXECUTIVE', name: 'Accounts Executive', description: 'Invoice entry, customer receipt posting and ledger reconciliation', is_system: 0, is_admin: 0 },
  { id: 'role-export-mgr', code: 'EXPORT_MANAGER', name: 'Export Manager', description: 'Export orders, Letters of Credit, FX rates, ports and container planning', is_system: 0, is_admin: 0 },
  { id: 'role-mis-exec', code: 'MIS_EXECUTIVE', name: 'MIS Executive', description: '50 percentage KPIs, 50 MIS reports, forecasting and scheduled exports', is_system: 0, is_admin: 0 },
  { id: 'role-auditor', code: 'AUDITOR', name: 'Auditor', description: 'Read-only access across all operational modules, reports and audit trail', is_system: 0, is_admin: 0 },
  { id: 'role-readonly', code: 'READ_ONLY', name: 'Read-Only User', description: 'Restricted read-only access to assigned commercial dashboards and tables', is_system: 0, is_admin: 0 },
];

function syncModulesAndDefaultPermissions(): void {
  const db = getDb();

  const upsertMod = db.prepare(
    `INSERT INTO modules (code, parent_code, name, route, section_label, is_admin_only, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET
       parent_code = excluded.parent_code,
       name = excluded.name,
       route = excluded.route,
       section_label = excluded.section_label,
       is_admin_only = excluded.is_admin_only,
       sort_order = excluded.sort_order`
  );

  const validCodes = new Set<string>();
  let order = 1;
  for (const group of MODULE_TREE) {
    validCodes.add(group.code);
    upsertMod.run(group.code, null, group.name, null, group.sectionLabel, group.isAdminOnly ? 1 : 0, order++);
    for (const sub of group.submodules) {
      validCodes.add(sub.code);
      upsertMod.run(sub.code, group.code, sub.name, sub.route, group.sectionLabel, sub.isAdminOnly ? 1 : 0, order++);
    }
  }

  const existingModules = db.prepare(`SELECT code FROM modules`).all() as Array<{ code: string }>;
  const obsoleteCodes = existingModules.map((r) => r.code).filter((code) => !validCodes.has(code));
  if (obsoleteCodes.length > 0) {
    const migrateRolePerms = db.prepare(
      `INSERT OR IGNORE INTO role_permissions (id, role_id, module_code, action, granted, updated_at)
       SELECT lower(hex(randomblob(16))), role_id, ?, action, granted, updated_at
       FROM role_permissions WHERE module_code = ?`
    );
    const migrateUserPerms = db.prepare(
      `INSERT OR IGNORE INTO user_permissions (id, user_id, module_code, action, effect, updated_by, updated_at)
       SELECT lower(hex(randomblob(16))), user_id, ?, action, effect, updated_by, updated_at
       FROM user_permissions WHERE module_code = ?`
    );
    for (const oldCode of obsoleteCodes) {
      const underscoreIdx = oldCode.indexOf('_');
      if (underscoreIdx > 0) {
        const suffix = oldCode.slice(underscoreIdx);
        const target = ALL_SUBMODULES.find((s) => s.parentCode === 'VELORA' && s.code === `VELORA${suffix}`);
        if (target) {
          migrateRolePerms.run(target.code, oldCode);
          migrateUserPerms.run(target.code, oldCode);
        }
      }
    }
    const delMod = db.prepare(`DELETE FROM modules WHERE code = ?`);
    for (const oldCode of obsoleteCodes) {
      delMod.run(oldCode);
    }
  }

  const insertRole = db.prepare(
    `INSERT OR IGNORE INTO roles (id, code, name, description, is_system, is_admin, status) VALUES (?, ?, ?, ?, ?, ?, 'Active')`
  );
  for (const r of DEFAULT_ROLES) {
    insertRole.run(r.id, r.code, r.name, r.description, r.is_system, r.is_admin);
  }

  const rpCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM role_permissions`).get() as { cnt: number }).cnt;
  if (rpCount === 0) {
    const insertRp = db.prepare(
      `INSERT OR IGNORE INTO role_permissions (id, role_id, module_code, action, granted) VALUES (?, ?, ?, ?, 1)`
    );

    const grantSet = (roleId: string, moduleFilter: (code: string, parent: string) => boolean, actions: string[]) => {
      for (const sub of ALL_SUBMODULES) {
        if (!moduleFilter(sub.code, sub.parentCode)) continue;
        for (const act of actions) {
          insertRp.run(crypto.randomUUID(), roleId, sub.code, act);
        }
      }
    };

    const allActions = PERMISSION_ACTIONS.map((a) => a.key);
    const opsStandard = ['access', 'view', 'add', 'edit', 'update', 'print', 'export_excel', 'export_pdf', 'export_csv', 'upload_attachment', 'download_attachment'];
    const mgrActions = [...opsStandard, 'approve', 'reject', 'cancel', 'close', 'view_financial', 'view_audit'];
    const readActions = ['access', 'view', 'print', 'export_excel', 'export_pdf', 'export_csv', 'download_attachment'];

    grantSet('role-admin', () => true, allActions);
    grantSet('role-director', (_c, p) => p !== 'ADMIN', mgrActions);
    grantSet('role-md', (_c, p) => p !== 'ADMIN', mgrActions);
    grantSet('role-gm', (_c, p) => p !== 'ADMIN', mgrActions);
    grantSet('role-sales-mgr', (_c, p) => ['EXEC', 'VELORA', 'MASTER', 'CRM', 'CONTRACTS', 'TRADE', 'FINANCE', 'ANALYTICS'].includes(p), mgrActions);
    grantSet('role-sales-exec', (_c, p) => ['EXEC', 'VELORA', 'CRM', 'CONTRACTS'].includes(p), opsStandard);
    grantSet('role-contract-exec', (_c, p) => ['EXEC', 'VELORA', 'MASTER', 'CONTRACTS', 'TRADE'].includes(p), opsStandard);
    grantSet('role-dispatch-mgr', (_c, p) => ['EXEC', 'VELORA', 'LOGISTICS', 'PROD_INV', 'CONTRACTS', 'TRADE'].includes(p), mgrActions);
    grantSet('role-dispatch-exec', (_c, p) => ['LOGISTICS', 'PROD_INV'].includes(p), opsStandard);
    grantSet('role-prod-mgr', (_c, p) => ['EXEC', 'PROD_INV', 'QUALITY'].includes(p), mgrActions);
    grantSet('role-inv-mgr', (_c, p) => ['EXEC', 'MASTER', 'PROD_INV', 'LOGISTICS'].includes(p), mgrActions);
    grantSet('role-qual-mgr', (_c, p) => ['EXEC', 'QUALITY', 'PROD_INV', 'TRADE'].includes(p), mgrActions);
    grantSet('role-acc-mgr', (_c, p) => ['EXEC', 'VELORA', 'FINANCE', 'CONTRACTS', 'ANALYTICS'].includes(p), mgrActions);
    grantSet('role-acc-exec', (_c, p) => ['VELORA', 'FINANCE'].includes(p), [...opsStandard, 'view_financial']);
    grantSet('role-export-mgr', (_c, p) => ['EXEC', 'VELORA', 'TRADE', 'CONTRACTS', 'LOGISTICS', 'FINANCE', 'ANALYTICS'].includes(p), mgrActions);
    grantSet('role-mis-exec', (_c, p) => ['EXEC', 'ANALYTICS'].includes(p), [...readActions, 'view_financial']);
    grantSet('role-auditor', (_c, p) => p !== 'ADMIN', [...readActions, 'view_audit', 'view_financial']);
    grantSet('role-readonly', (c) => ['EXEC_DASHBOARD', 'CONTRACTS_SALES', 'BI_MIS_REPORTS'].includes(c), ['access', 'view']);
  } else {
    // Incremental permission sync for newly added modules on existing databases
    const insertRp = db.prepare(
      `INSERT OR IGNORE INTO role_permissions (id, role_id, module_code, action, granted) VALUES (?, ?, ?, ?, 1)`
    );
    const hasModRp = db.prepare(`SELECT COUNT(*) AS cnt FROM role_permissions WHERE module_code = ?`);
    const allActions = PERMISSION_ACTIONS.map((a) => a.key);
    const opsStandard = ['access', 'view', 'add', 'edit', 'update', 'print', 'export_excel', 'export_pdf', 'export_csv', 'upload_attachment', 'download_attachment'];
    const mgrActions = [...opsStandard, 'approve', 'reject', 'cancel', 'close', 'view_financial', 'view_audit'];
    const readActions = ['access', 'view', 'print', 'export_excel', 'export_pdf', 'export_csv', 'download_attachment'];

    for (const sub of ALL_SUBMODULES) {
      const cnt = (hasModRp.get(sub.code) as { cnt: number }).cnt;
      if (cnt > 0) continue;
      for (const act of allActions) insertRp.run(crypto.randomUUID(), 'role-admin', sub.code, act);
      if (sub.parentCode === 'VELORA' || sub.parentCode === 'MASTER') {
        for (const rId of ['role-director', 'role-md', 'role-gm', 'role-sales-mgr', 'role-dispatch-mgr', 'role-acc-mgr', 'role-export-mgr', 'role-inv-mgr']) {
          for (const act of mgrActions) insertRp.run(crypto.randomUUID(), rId, sub.code, act);
        }
        for (const rId of ['role-sales-exec', 'role-contract-exec', 'role-acc-exec']) {
          for (const act of opsStandard) insertRp.run(crypto.randomUUID(), rId, sub.code, act);
        }
        for (const act of [...readActions, 'view_audit', 'view_financial']) {
          insertRp.run(crypto.randomUUID(), 'role-auditor', sub.code, act);
        }
      }
    }
  }
}

function shouldSeedDemoData(): boolean {
  return process.env.VELORA_SEED_DEMO_DATA === 'true';
}

export function seedEnterpriseDatabase(): void {
  const db = getDb();
  syncModulesAndDefaultPermissions();
  const seedDemo = shouldSeedDemoData();

  const compCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM companies`).get() as { cnt: number }).cnt;
  if (compCount === 0) {
    runInTransaction((tx) => {
      // 1. Single Protected Organisation & Single Mill Record: Bally Jute Company Limited
      tx.prepare(
        `INSERT INTO companies (id, code, name, legal_name, gstin, pan, cin, state, city, address, base_currency, email, phone)
         VALUES
          ('comp-bjcl', 'BJCL', 'Bally Jute Company Limited', 'Bally Jute Company Limited', '19AABCB1948E1Z6', 'AABCB1948E', 'L17232WB1918PLC003042', 'West Bengal', 'Howrah', '5, G. T. Road (North), Bally, Howrah – 711201, West Bengal, India', 'INR', 'sales@ballyjute.com', '+91-33-2654-1900')`
      ).run();

      tx.prepare(
        `INSERT INTO mills (id, company_id, code, name, location, state, installed_spindles, installed_looms, daily_capacity_mt, mill_head)
         VALUES
          ('mill-bally', 'comp-bjcl', 'BJCL-MILL', 'Bally Jute Company Limited', 'Bally, Howrah (Hooghly Riverfront)', 'West Bengal', 14800, 860, 185.0, 'R. K. Banerjee')`
      ).run();

      // 2. Multiple Departments & Financial Years
      tx.prepare(
        `INSERT INTO departments (id, company_id, code, name, head_name)
         VALUES
          ('dept-sales', 'comp-bjcl', 'SLS', 'Commercial Sales & Sauda', 'Debashish Roy'),
          ('dept-govt', 'comp-bjcl', 'GOV', 'Government Supply & JUTE-SMART', 'Harpreet Gill'),
          ('dept-exp', 'comp-bjcl', 'EXP', 'International Export Desk', 'Ananya Bose'),
          ('dept-dispatch', 'comp-bjcl', 'DSP', 'Godown, Bale & Dispatch Logistics', 'Subir Mukherjee'),
          ('dept-prod', 'comp-bjcl', 'PRD', 'Mill Production & Baling Press', 'R. K. Banerjee'),
          ('dept-qa', 'comp-bjcl', 'QAL', 'Quality Control, BIS Lab & PDLSC', 'Dr. Indrani Ghosh'),
          ('dept-fin', 'comp-bjcl', 'FIN', 'GST Billing, AR & Finance', 'Pranabesh Dutta')`
      ).run();

      tx.prepare(
        `INSERT INTO financial_years (id, company_id, code, label, start_date, end_date, is_active, status)
         VALUES
          ('fy-2526', 'comp-bjcl', 'FY25-26', 'FY 2025-26 (Apr 2025 – Mar 2026)', '2025-04-01', '2026-03-31', 0, 'Closed'),
          ('fy-2627', 'comp-bjcl', 'FY26-27', 'FY 2026-27 (Apr 2026 – Mar 2027)', '2026-04-01', '2027-03-31', 1, 'Open')`
      ).run();

      if (seedDemo) {
        // 3. Multiple Godowns (Single Mill supports multiple Godowns & Bins)
        tx.prepare(
          `INSERT INTO godowns (id, company_id, mill_id, code, name, godown_type, bin_zones, capacity_bales, capacity_mt, supervisor_name)
           VALUES
            ('gdn-fg01', 'comp-bjcl', 'mill-bally', 'GDN-FG-01', 'Main Finished Goods Godown – Bay A', 'Finished Goods', 'A1–A16, B1–B16', 5200, 1550, 'S. Halder'),
            ('gdn-gov02', 'comp-bjcl', 'mill-bally', 'GDN-GOV-02', 'Government PCSO B-Twill Inspection Bay', 'Government PCSO Bay', 'G1–G20 (DQA Sealed)', 4800, 1400, 'B. Mondal'),
            ('gdn-exp03', 'comp-bjcl', 'mill-bally', 'GDN-EXP-03', 'Export Hessian & Hydrocarbon-Free Shed', 'Export Shed', 'E1–E12 (Moisture Controlled)', 2600, 1100, 'P. Bose'),
            ('gdn-yrn04', 'comp-bjcl', 'mill-bally', 'GDN-YRN-04', 'Precision Yarn & Twine Pallet Vault', 'Yarn & Twine Store', 'Y1–Y10', 2200, 780, 'A. Sengupta'),
            ('gdn-qur05', 'comp-bjcl', 'mill-bally', 'GDN-QUR-05', 'Quality Hold & Re-Conditioning Bay', 'Quarantine / Hold', 'Q1–Q04', 600, 180, 'Dr. Indrani Ghosh')`
        ).run();

        // Warehouses synced to Godowns for batch foreign keys
        tx.prepare(
          `INSERT INTO warehouses (id, company_id, mill_id, code, name, capacity_mt)
           VALUES
            ('wh-fg01', 'comp-bjcl', 'mill-bally', 'GDN-FG-01', 'Main Finished Goods Godown – Bay A', 1550),
            ('wh-gov02', 'comp-bjcl', 'mill-bally', 'GDN-GOV-02', 'Government PCSO B-Twill Inspection Bay', 1400),
            ('wh-exp03', 'comp-bjcl', 'mill-bally', 'GDN-EXP-03', 'Export Hessian & Hydrocarbon-Free Shed', 1100)`
        ).run();

        // 4. Territories
        tx.prepare(
          `INSERT INTO territories (id, company_id, code, name, region, state, country, manager_name)
           VALUES
            ('ter-east', 'comp-bjcl', 'TER-E', 'Eastern India Corridor', 'East', 'West Bengal', 'India', 'Soumen Sen'),
            ('ter-north', 'comp-bjcl', 'TER-N', 'Northern Grain Procurement Belt', 'North', 'Punjab', 'India', 'Harpreet Gill'),
            ('ter-west', 'comp-bjcl', 'TER-W', 'Western Industrial & Sugar Hub', 'West', 'Maharashtra', 'India', 'Nikhil Deshmukh'),
            ('ter-eu', 'comp-bjcl', 'TER-EU', 'European Union & UK Export', 'Export Europe', 'Rotterdam', 'Netherlands', 'Ananya Bose'),
            ('ter-na', 'comp-bjcl', 'TER-NA', 'North America & MENA Export', 'Export Global', 'New Jersey', 'United States', 'Vikramjit Das')`
        ).run();
      }

      // 5. UOMs, Unit Master, Packaging, Grades, Specs
      tx.prepare(
        `INSERT INTO units_of_measure (id, code, name, unit_type, category, base_factor_kg, is_product_specific, sort_order, status)
         VALUES
          ('uom-pcs', 'PCS', 'Pieces', 'Measurement', 'Count', NULL, 1, 1, 'Active'),
          ('uom-yds', 'YDS', 'Yards', 'Measurement', 'Length', NULL, 1, 2, 'Active'),
          ('uom-kg', 'KG', 'Kg', 'Measurement', 'Weight', 1, 0, 3, 'Active'),
          ('uom-mtr', 'MTR', 'Meter', 'Measurement', 'Length', NULL, 1, 4, 'Active'),
          ('uom-mt', 'MT', 'Metric Tonne', 'Measurement', 'Weight', 1000, 0, 5, 'Active'),
          ('uom-qtl', 'QTL', 'Quintal', 'Measurement', 'Weight', 100, 0, 6, 'Active'),
          ('uom-pkpcs', 'PK-PCS', 'Piece', 'Physical Packing', 'Packaging', NULL, 1, 10, 'Active'),
          ('uom-bale', 'BALE', 'Bales', 'Physical Packing', 'Packaging', NULL, 1, 11, 'Active'),
          ('uom-truss', 'TRUSS', 'Truss', 'Physical Packing', 'Packaging', NULL, 1, 12, 'Active'),
          ('uom-roll', 'ROLL', 'Rolls', 'Physical Packing', 'Packaging', NULL, 1, 13, 'Active'),
          ('uom-bdl', 'BDL', 'Bundle', 'Physical Packing', 'Packaging', NULL, 1, 14, 'Active'),
          ('uom-cone', 'CONE', 'Precision Yarn Cone', 'Physical Packing', 'Packaging', NULL, 1, 15, 'Active')`
      ).run();

      tx.prepare(
        `INSERT INTO packaging_types (id, code, name, standard_bale_weight_kg, pieces_per_bale, strapping_spec, moisture_allowance_pct)
         VALUES
          ('pkg-btwill', 'PK-BTW500', 'B-Twill 500-Bag Iron-Bound Bale', 290, 500, '4 Steel Hoops / 19mm + BIS Mark', 16.0),
          ('pkg-btwill665', 'PK-BTW665', 'Heavy B-Twill 500-Bag Bale (665g)', 332.5, 500, '4 Steel Hoops / 19mm', 16.0),
          ('pkg-hessian', 'PK-HES2000', 'Hessian 2000-Yard Hydraulic Bale', 520, 2000, '6 PET Straps + Waterproof Liner', 14.0),
          ('pkg-yarn', 'PK-YRN350', 'Export Yarn Pallet / Truss (350 kg)', 350, 70, 'Stretch-Wrap Poly-Lined Pallet', 13.5),
          ('pkg-raw', 'PK-RAW180', 'Pucca Raw Jute Bale (180 kg)', 180, 1, 'Jute Rope Bound Standard', 17.0)`
      ).run();

      tx.prepare(
        `INSERT INTO product_grades (id, code, name, category, bis_standard, moisture_max_pct, description)
         VALUES
          ('grd-bt580', 'GRD-BT580', 'BIS IS 12650 B-Twill 580g', 'Sacking', 'IS 12650:2003', 16.0, 'Foodgrain packaging sacking bag grade for FCI / PUNSUP / State Agencies'),
          ('grd-h1040', 'GRD-H1040', 'Export Prime Hessian 10oz/40"', 'Hessian', 'IS 2818:1990', 14.0, 'Bright export quality low-oil Hessian cloth'),
          ('grd-cb8', 'GRD-CB8', 'Carpet Backing Grade (CB) 8lb', 'Jute Yarn', 'IJMA-CB-01', 13.5, 'Precision wound knotless carpet backing yarn'),
          ('grd-td4', 'GRD-TD4', 'Tossa Daisee TD-4', 'Raw Jute', 'IS 271:2003', 17.0, 'Standard commercial raw jute fibre grade'),
          ('grd-cad', 'GRD-CAD', 'Mill Caddies & Thread Waste A-Grade', 'Jute Waste & By-Product', 'Internal-CW1', 15.0, 'Clean spinning/weaving caddies for felt & paper mills')`
      ).run();

      tx.prepare(
        `INSERT INTO product_specifications (id, code, name, category, gsm, yarn_count, ply, width_inch, length_inch, standard_weight_g, weight_tolerance_pct, porter_shot)
         VALUES
          ('spec-bt580', 'SPC-BT580', 'B-Twill 94x57 cm 580g Foodgrain Bag', 'Sacking', 530, '12 lb', 1, 22.5, 37.0, 580, 2.0, '6x7'),
          ('spec-bt665', 'SPC-BT665', 'B-Twill 112x67.5 cm 665g Heavy Bag', 'Sacking', 580, '14 lb', 1, 26.5, 44.0, 665, 2.0, '6x8'),
          ('spec-h1040', 'SPC-H1040', 'Hessian Cloth 10oz / 40 inch Hydrocarbon-Free', 'Hessian', 307, '8 lb', 1, 40.0, 1000.0, 307, 1.5, '11x12'),
          ('spec-y8p1', 'SPC-Y8P1', 'Precision Yarn 8lb / 1-Ply CB Quality', 'Jute Yarn', NULL, '8 lb', 1, NULL, NULL, 5000, 1.0, 'Precision Cone'),
          ('spec-y12p2', 'SPC-Y12P2', 'Sacking Twine / Yarn 12lb / 2-Ply', 'Jute Yarn', NULL, '12 lb', 2, NULL, NULL, 4500, 1.5, '2-Ply Twisted'),
          ('spec-td4', 'SPC-TD4', 'Raw Jute Tossa TD-4 Balings', 'Raw Jute', NULL, NULL, NULL, NULL, NULL, 180000, 2.5, 'Standard Cut')`
      ).run();

      // 6. Buyer Quality / Jute Product Master (19 approved Buyer Qualities active; legacy sample SKUs only in demo mode)
      if (seedDemo) {
        tx.prepare(
          `INSERT INTO products (id, company_id, code, name, category, grade_id, spec_id, primary_uom, secondary_uom, kg_per_secondary_unit, hsn_code, gst_rate_pct, standard_rate_inr, status)
           VALUES
            ('prod-bt580', 'comp-bjcl', 'BJL-SK-580', 'B-Twill Sacking Bags 580g (50kg Foodgrain)', 'Sacking', 'grd-bt580', 'spec-bt580', 'MT', 'BALE', 290, '63051040', 5.0, 118500, 'Inactive'),
            ('prod-bt665', 'comp-bjcl', 'BJL-SK-665', 'B-Twill Heavy Sacking Bags 665g', 'Sacking', 'grd-bt580', 'spec-bt665', 'MT', 'BALE', 332.5, '63051040', 5.0, 115200, 'Inactive'),
            ('prod-hes10', 'comp-bjcl', 'BJL-HS-1040', 'Hessian Cloth 10oz / 40" Export Prime', 'Hessian', 'grd-h1040', 'spec-h1040', 'MT', 'ROLL', 520, '53101013', 5.0, 134000, 'Inactive'),
            ('prod-hes75', 'comp-bjcl', 'BJL-HS-7540', 'Hydrocarbon-Free Hessian 7.5oz / 40"', 'Hessian', 'grd-h1040', 'spec-h1040', 'MT', 'ROLL', 440, '53101013', 5.0, 146500, 'Inactive'),
            ('prod-yrn8', 'comp-bjcl', 'BJL-YN-081', 'Jute Yarn 8lb / 1-Ply CB Quality (Cones)', 'Jute Yarn', 'grd-cb8', 'spec-y8p1', 'MT', 'BALE', 350, '53071010', 5.0, 141000, 'Inactive'),
            ('prod-yrn12', 'comp-bjcl', 'BJL-YN-122', 'Jute Yarn 12lb / 2-Ply Commercial Twine', 'Jute Yarn', 'grd-cb8', 'spec-y12p2', 'MT', 'BALE', 320, '53072000', 5.0, 126000, 'Inactive'),
            ('prod-raw4', 'comp-bjcl', 'BJL-RW-TD4', 'Raw Jute Fibre Tossa TD-4 Baled', 'Raw Jute', 'grd-td4', 'spec-td4', 'MT', 'BALE', 180, '53031010', 0.0, 62500, 'Inactive'),
            ('prod-waste', 'comp-bjcl', 'BJL-WS-CAD', 'Jute Caddies & Loom Thread Waste', 'Jute Waste & By-Product', 'grd-cad', NULL, 'MT', 'BALE', 160, '53039090', 5.0, 34500, 'Inactive')`
        ).run();
      }
      const buyerQualitySeed: Array<[string, string, string, string, string | null, string | null, string, string, number, string, number, number]> = [
        ['bq-123', '123', "TYPE 'A' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG", 'Sacking', 'grd-bt580', 'spec-bt580', 'MT', 'BALE', 290, '63051040', 5.0, 118500],
        ['bq-124', '124', "TYPE 'B'- B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG", 'Sacking', 'grd-bt580', 'spec-bt580', 'MT', 'BALE', 290, '63051040', 5.0, 118500],
        ['bq-152', '152', '8 lbs.  X  1 Ply', 'Jute Yarn', 'grd-cb8', 'spec-y8p1', 'MT', 'BALE', 350, '53071010', 5.0, 141000],
        ['bq-178', '178', '94 cms X 57.15 cms - 580gms/bag', 'Sacking', 'grd-bt580', 'spec-bt580', 'MT', 'BALE', 290, '63051040', 5.0, 118500],
        ['bq-223', '223', '36 lbs.  X  1 Ply', 'Jute Yarn', 'grd-cb8', null, 'MT', 'BALE', 350, '53071010', 5.0, 126000],
        ['bq-248', '248', 'Dwo-96.52 CMS - 94  X  51 - 427.487gms/mtr - 442.9GSM', 'Hessian', 'grd-h1040', 'spec-h1040', 'MT', 'ROLL', 500, '53101013', 5.0, 134000],
        ['bq-322', '322', 'Damage Hessian Cloth', 'Jute Waste & By-Product', 'grd-cad', null, 'MT', 'ROLL', 400, '53039090', 5.0, 42000],
        ['bq-385', '385', 'Non Woven Felt (Dark Grey) 6 ft width and 45 mt length', 'Diversified Jute', null, null, 'MT', 'ROLL', 200, '56021000', 5.0, 95000],
        ['bq-455', '455', 'Jute Cutting', 'Raw Jute', 'grd-td4', null, 'MT', 'BALE', 180, '53031010', 0.0, 52000],
        ['bq-493', '493', 'Dwo 76.2 CMS - 85  X  47 - 337.49gms/mtr - 442.9GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 134000],
        ['bq-495', '495', 'Dwo 86.36 CMS - 94 X 51 - 382.488 gms/mtr - 442.9GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 134000],
        ['bq-505', '505', '111.76 cms X 67.31cms - 1134gms/bag', 'Sacking', 'grd-bt580', 'spec-bt665', 'MT', 'BALE', 567, '63051040', 5.0, 115200],
        ['bq-580', '580', 'HESSIAN FABRIC 150"-8 OZS/36"-14X12 (381 CMS-55X47-1032.51gms/mtr-271GSM)', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 520, '53101013', 5.0, 136000],
        ['bq-1259', '1259', '129.54 CMS - 51  X  51 - 336.8gms/mtr - 260GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 134000],
        ['bq-1274', '1274', '127 CMS - 48  X  36 - 301gms/mtr - 237GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 132000],
        ['bq-1561', '1561', '129.54 CMS - 59  X  55 - 375.67gms/mtr - 290GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 135000],
        ['bq-1619', '1619', '129.54 cms X 114.3cms - 900gms/bag', 'Sacking', 'grd-bt580', null, 'MT', 'BALE', 450, '63051040', 5.0, 116500],
        ['bq-1646', '1646', '248.92 CMS - 8  X  8 - 112.014gms/mtr - 45GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 400, '53101013', 5.0, 146500],
        ['bq-1714', '1714', '216 CMS - 59  X  55 - 732.23', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 138000],
      ];
      const insertBq = tx.prepare(
        `INSERT INTO products (id, company_id, code, name, category, grade_id, spec_id, primary_uom, secondary_uom, kg_per_secondary_unit, hsn_code, gst_rate_pct, standard_rate_inr, status)
         VALUES (?, 'comp-bjcl', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
      );
      for (const row of buyerQualitySeed) insertBq.run(...row);

      // 7. Payment, Commercial, Price Conditions & Currencies
      tx.prepare(
        `INSERT INTO payment_terms (id, code, name, credit_days, advance_pct, lc_required, description)
         VALUES
          ('pt-30', 'NET30', 'Net 30 Days from Invoice', 30, 0, 0, 'Standard domestic corporate credit term'),
          ('pt-adv20', 'ADV20-N15', '20% Advance + Balance 15 Days', 15, 20, 0, 'Advance backed domestic commercial trade'),
          ('pt-lc60', 'LC-60', 'Irrevocable LC at 60 Days Sight', 60, 0, 1, 'International export Letter of Credit settlement'),
          ('pt-govt', 'GOVT-DQA', '90% Against Dispatch + 10% Post-DQA', 21, 0, 0, 'Government JUTE-SMART / FCI institutional settlement')`
      ).run();

      tx.prepare(
        `INSERT INTO commercial_terms (id, code, name, incoterm, freight_responsibility, insurance_responsibility, description)
         VALUES
          ('ct-exm', 'EX-MILL', 'Ex-Mill Bally Jute Weighbridge', 'EXW', 'Buyer', 'Buyer', 'Delivery at Bally Jute Mill weighbridge gate'),
          ('ct-for', 'FOR-DEST', 'FOR Buyer Warehouse Destination', 'DAP', 'Seller', 'Seller', 'Freight paid delivery to buyer depot'),
          ('ct-cif', 'CIF-PORT', 'CIF Destination Port (Export)', 'CIF', 'Seller', 'Seller', 'Cost, Insurance & Freight to discharge port'),
          ('ct-fob', 'FOB-KOL', 'FOB Kolkata / Haldia Port', 'FOB', 'Seller to Port', 'Buyer', 'Free on board vessel at Kolkata/Haldia')`
      ).run();

      tx.prepare(
        `INSERT INTO price_conditions (id, code, name, condition_type, calculation_method, default_value)
         VALUES
          ('pc-base', 'ZBAS', 'Ex-Mill Base Rate', 'Base Rate', 'Per MT', 118500),
          ('pc-frt', 'ZFRT', 'Road Freight Surcharge', 'Freight', 'Per MT', 2400),
          ('pc-vol', 'ZVOL', 'Volume Slab Discount (>250 MT)', 'Discount', 'Percentage', 1.75),
          ('pc-hc', 'ZHCF', 'Hydrocarbon-Free Export Premium', 'Premium', 'Per MT', 8500),
          ('pc-gst', 'ZGST', 'Statutory GST on Jute Goods', 'Tax', 'Percentage', 5.0)`
      ).run();

      tx.prepare(
        `INSERT INTO currencies (code, name, symbol, exchange_rate_to_inr, effective_date)
         VALUES
          ('INR', 'Indian Rupee', '₹', 1.0, '2026-11-26'),
          ('USD', 'US Dollar', '$', 84.35, '2026-11-26'),
          ('EUR', 'Euro', '€', 90.80, '2026-11-26'),
          ('GBP', 'British Pound Sterling', '£', 107.40, '2026-11-26')`
      ).run();

      if (seedDemo) {
        // 8. Customers & Brokers (Domestic, Government, Export — all under Bally Jute Company Limited)
        tx.prepare(
        `INSERT INTO customers (id, company_id, code, name, segment, gstin, pan, kyc_status, territory_id, city, state, country, contact_person, email, phone, payment_term_id, credit_limit_inr, credit_exposure_inr, sales_executive, retained_from_prior_fy)
         VALUES
          ('cust-fci', 'comp-bjcl', 'CUS-001', 'Food Corporation of India (Punjab Region)', 'Government', '03AAACF0365N1Z4', 'AAACF0365N', 'Verified', 'ter-north', 'Chandigarh', 'Punjab', 'India', 'Rajeshwar Sharma', 'procurement@fci-pb.gov.in', '+91-172-2601204', 'pt-govt', 120000000, 28500000, 'Harpreet Gill', 1),
          ('cust-punjab', 'comp-bjcl', 'CUS-002', 'Punjab State Civil Supplies Corp (PUNSUP)', 'Government', '03AAACP4182D1Z9', 'AAACP4182D', 'Verified', 'ter-north', 'Ludhiana', 'Punjab', 'India', 'Gurpreet Kaur', 'jute@punsup.gov.in', '+91-161-2440912', 'pt-govt', 85000000, 14200000, 'Harpreet Gill', 1),
          ('cust-krishi', 'comp-bjcl', 'CUS-003', 'Krishi Agro Commodities Pvt Ltd', 'Domestic', '27AABCK8821M1Z1', 'AABCK8821M', 'Verified', 'ter-west', 'Mumbai', 'Maharashtra', 'India', 'Sanjay Kulkarni', 'buying@krishiagro.in', '+91-22-40881920', 'pt-30', 35000000, 16800000, 'Nikhil Deshmukh', 1),
          ('cust-shree', 'comp-bjcl', 'CUS-004', 'Shree Ganesh Sugar & Grain Mills Ltd', 'Domestic', '09AAACS5912L1Z7', 'AAACS5912L', 'Verified', 'ter-north', 'Kanpur', 'Uttar Pradesh', 'India', 'Manoj Agarwal', 'stores@shreeganeshmills.in', '+91-512-2304115', 'pt-adv20', 28000000, 11400000, 'Soumen Sen', 1),
          ('cust-eastern', 'comp-bjcl', 'CUS-005', 'Eastern Packaging & Gunny Traders', 'Domestic', '19AABCE7731Q1Z3', 'AABCE7731Q', 'Verified', 'ter-east', 'Kolkata', 'West Bengal', 'India', 'Pradip Khandelwal', 'desk@easterngunny.in', '+91-33-22687712', 'pt-30', 22000000, 18900000, 'Soumen Sen', 1),
          ('cust-rotterdam', 'comp-bjcl', 'CUS-006', 'Rotterdam EcoPack Fibre BV', 'Export', NULL, NULL, 'Verified', 'ter-eu', 'Rotterdam', 'South Holland', 'Netherlands', 'Hendrik van Dijk', 'sourcing@ecopack-nl.eu', '+31-10-489-2210', 'pt-lc60', 60000000, 21400000, 'Ananya Bose', 1),
          ('cust-uktex', 'comp-bjcl', 'CUS-007', 'Caledonia Natural Textiles Ltd', 'Export', NULL, NULL, 'Verified', 'ter-eu', 'Dundee', 'Scotland', 'United Kingdom', 'Eleanor MacLeod', 'orders@caledoniatex.co.uk', '+44-1382-612090', 'pt-lc60', 48000000, 12600000, 'Ananya Bose', 1),
          ('cust-atlantic', 'comp-bjcl', 'CUS-008', 'Atlantic Geotextiles & Rugs Inc', 'Export', NULL, NULL, 'Verified', 'ter-na', 'Newark', 'New Jersey', 'United States', 'Daniel Mercer', 'imports@atlanticgeo.us', '+1-973-555-0194', 'pt-lc60', 55000000, 15200000, 'Vikramjit Das', 0)`
      ).run();

      tx.prepare(
        `INSERT INTO brokers (id, company_id, code, name, territory_id, gstin, pan, contact_person, email, phone, commission_basis, commission_rate, settlement_trigger)
         VALUES
          ('brk-ghosh', 'comp-bjcl', 'BRK-01', 'B. N. Ghosh & Sons Jute Brokers', 'ter-east', '19AABFG4410E1Z8', 'AABFG4410E', 'Subhajit Ghosh', 'trade@bnghoshbrokers.in', '+91-33-22426011', 'Percentage', 0.85, 'Invoice Posting'),
          ('brk-mehta', 'comp-bjcl', 'BRK-02', 'Mehta Commercial Fibre Agency', 'ter-west', '27AADFM2098H1Z4', 'AADFM2098H', 'Kiran Mehta', 'kiran@mehtafibre.in', '+91-22-23418802', 'Per MT', 850, 'Invoice Posting'),
          ('brk-sarda', 'comp-bjcl', 'BRK-03', 'Sarda Brothers Gunny Exchange', 'ter-north', '09AAAFS9120P1Z1', 'AAAFS9120P', 'Ramesh Sarda', 'desk@sardagunny.in', '+91-512-2319904', 'Percentage', 0.75, 'Payment Collection'),
          ('brk-euro', 'comp-bjcl', 'BRK-04', 'Mercantile Euro-Jute Associates', 'ter-eu', '19AAEFM7822K1Z6', 'AAEFM7822K', 'Siddharth Kapoor', 'siddharth@eurojute.in', '+91-33-22813309', 'Percentage', 1.10, 'Invoice Posting')`
      ).run();

      // 9. Transporters & Vehicles
      tx.prepare(
        `INSERT INTO transporters (id, company_id, code, name, gstin, contact_person, phone, rate_per_mt_km, vehicle_fleet_size, on_time_rating)
         VALUES
          ('trn-bengal', 'comp-bjcl', 'TRN-01', 'Bengal Express Roadlines Pvt Ltd', '19AABCB9012M1Z2', 'Tapas Mandal', '+91-98301-44210', 4.4, 28, 95.5),
          ('trn-north', 'comp-bjcl', 'TRN-02', 'Northern Highway Freight Carriers', '03AAACN5541R1Z9', 'Balwinder Singh', '+91-98140-88321', 4.8, 42, 91.2),
          ('trn-port', 'comp-bjcl', 'TRN-03', 'Haldia Port Container Logistics', '19AADCH3391L1Z4', 'Arindam Pal', '+91-98312-19044', 5.2, 18, 97.4)`
      ).run();

      tx.prepare(
        `INSERT INTO vehicles (id, company_id, transporter_id, vehicle_number, vehicle_type, capacity_mt, driver_name, driver_phone, fitness_valid_until)
         VALUES
          ('veh-1', 'comp-bjcl', 'trn-bengal', 'WB-11-D-8842', '14-Wheeler Covered Truck', 25, 'Raju Yadav', '+91-98304-11223', '2027-08-31'),
          ('veh-2', 'comp-bjcl', 'trn-north', 'PB-10-GX-4419', '16-Wheeler Trailer', 30, 'Harjinder Singh', '+91-98152-90312', '2027-05-15'),
          ('veh-3', 'comp-bjcl', 'trn-port', 'WB-23-E-7104', '40ft Container Prime Mover', 28, 'Mithun Das', '+91-98319-55410', '2027-11-30')`
      ).run();

      // 10. Inventory Batches (Godown-wise inside Bally Jute Mill)
      tx.prepare(
        `INSERT INTO inventory_batches (id, company_id, mill_id, warehouse_id, batch_number, lot_number, product_id, grade_id, manufactured_date, total_qty_mt, reserved_qty_mt, available_qty_mt, blocked_qty_mt, bales_count, standard_weight_kg, actual_weight_kg, quality_status)
         VALUES
          ('bat-1', 'comp-bjcl', 'mill-bally', 'wh-gov02', 'BTH/26-27/0001', 'LOT-BJL-11A', 'prod-bt580', 'grd-bt580', '2026-11-10', 320, 145, 175, 0, 1103, 320000, 320640, 'Approved'),
          ('bat-2', 'comp-bjcl', 'mill-bally', 'wh-fg01', 'BTH/26-27/0002', 'LOT-BJL-11B', 'prod-bt665', 'grd-bt580', '2026-11-12', 240, 110, 130, 0, 722, 240000, 239410, 'Approved'),
          ('bat-3', 'comp-bjcl', 'mill-bally', 'wh-fg01', 'BTH/26-27/0003', 'LOT-BJL-11C', 'prod-hes10', 'grd-h1040', '2026-11-15', 185, 65, 112, 8, 356, 185000, 185320, 'Approved'),
          ('bat-4', 'comp-bjcl', 'mill-bally', 'wh-exp03', 'BTH/26-27/0004', 'LOT-BJL-11D', 'prod-yrn8', 'grd-cb8', '2026-11-18', 210, 95, 115, 0, 600, 210000, 210180, 'Approved'),
          ('bat-5', 'comp-bjcl', 'mill-bally', 'wh-exp03', 'BTH/26-27/0005', 'LOT-BJL-11E', 'prod-hes75', 'grd-h1040', '2026-11-20', 140, 48, 92, 0, 318, 140000, 139720, 'Approved'),
          ('bat-6', 'comp-bjcl', 'mill-bally', 'wh-fg01', 'BTH/26-27/0006', 'LOT-BJL-11F', 'prod-raw4', 'grd-td4', '2026-11-19', 260, 40, 220, 0, 1444, 260000, 260500, 'Approved'),
          ('bat-7', 'comp-bjcl', 'mill-bally', 'wh-fg01', 'BTH/26-27/0007', 'LOT-BJL-11W', 'prod-waste', 'grd-cad', '2026-11-21', 75, 15, 60, 0, 468, 75000, 74880, 'Approved')`
      ).run();

      // 11. CRM Pipeline
      tx.prepare(
        `INSERT INTO leads (id, company_id, document_number, company_name, contact_name, email, phone, segment, source, product_interest, estimated_qty_mt, estimated_value_inr, assigned_to, status)
         VALUES
          ('lead-1', 'comp-bjcl', 'LD/26-27/000001', 'Haryana State Warehousing Corp', 'V. K. Malik', 'procure@hswc.in', '+91-172-2561099', 'Government', 'JUTE-SMART Portal', 'B-Twill 580g Foodgrain Bags', 450, 53325000, 'Harpreet Gill', 'Qualified'),
          ('lead-2', 'comp-bjcl', 'LD/26-27/000002', 'Nordic Eco-Carpet Weaving AB', 'Lars Lindqvist', 'lars@nordiccarpet.se', '+46-8-5012-900', 'Export', 'Domotex Trade Show', 'Jute Yarn 8lb / 1-Ply CB', 180, 25380000, 'Ananya Bose', 'Converted'),
          ('lead-3', 'comp-bjcl', 'LD/26-27/000003', 'Deccan Coffee & Spice Exporters', 'Raghavendra Rao', 'packing@deccanspice.in', '+91-80-26641122', 'Domestic', 'Broker Referral', 'Hydrocarbon-Free Hessian Bags', 120, 17580000, 'Nikhil Deshmukh', 'Contacted')`
      ).run();

      tx.prepare(
        `INSERT INTO opportunities (id, company_id, document_number, lead_id, customer_id, title, product_id, stage, probability_pct, expected_qty_mt, expected_value_inr, expected_close_date, owner_name, status)
         VALUES
          ('opp-1', 'comp-bjcl', 'OPP/26-27/000001', 'lead-1', 'cust-fci', 'Rabi Season B-Twill 580g PCSO Allocation', 'prod-bt580', 'Negotiation', 80, 500, 59250000, '2026-12-15', 'Harpreet Gill', 'Open'),
          ('opp-2', 'comp-bjcl', 'OPP/26-27/000002', 'lead-2', 'cust-rotterdam', 'Q1 European Prime Hessian Contract', 'prod-hes75', 'Closed Won', 100, 220, 32230000, '2026-11-10', 'Ananya Bose', 'Won'),
          ('opp-3', 'comp-bjcl', 'OPP/26-27/000003', 'lead-3', 'cust-krishi', 'Western Sugar Mill Sacking Supply', 'prod-bt665', 'Quotation', 60, 280, 32256000, '2026-12-28', 'Nikhil Deshmukh', 'Open')`
      ).run();

      tx.prepare(
        `INSERT INTO enquiries (id, company_id, mill_id, document_number, enquiry_date, customer_id, broker_id, product_id, quantity_mt, target_rate_inr, delivery_timeline, converted_to_quote, status, remarks)
         VALUES
          ('enq-1', 'comp-bjcl', 'mill-bally', 'ENQ/26-27/000001', '2026-07-02', 'cust-fci', NULL, 'prod-bt580', 480, 118500, 'Aug-Oct 2026', 1, 'Converted', 'FCI Kharif foodgrain indent'),
          ('enq-2', 'comp-bjcl', 'mill-bally', 'ENQ/26-27/000002', '2026-07-18', 'cust-krishi', 'brk-mehta', 'prod-bt665', 320, 115000, 'Aug-Nov 2026', 1, 'Converted', 'West India agro packing requirement'),
          ('enq-3', 'comp-bjcl', 'mill-bally', 'ENQ/26-27/000003', '2026-08-05', 'cust-rotterdam', 'brk-euro', 'prod-yrn8', 240, 141500, 'Sep-Nov 2026', 1, 'Converted', 'European carpet backing yarn lot'),
          ('enq-4', 'comp-bjcl', 'mill-bally', 'ENQ/26-27/000004', '2026-09-10', 'cust-shree', 'brk-sarda', 'prod-hes10', 190, 133500, 'Oct-Dec 2026', 1, 'Converted', 'Sugar packaging hessian cloth'),
          ('enq-5', 'comp-bjcl', 'mill-bally', 'ENQ/26-27/000005', '2026-11-12', 'cust-atlantic', NULL, 'prod-hes75', 160, 147000, 'Jan-Feb 2027', 0, 'Open', 'US geotextile hydrocarbon-free order')`
      ).run();

      tx.prepare(
        `INSERT INTO rfqs (id, company_id, document_number, enquiry_id, customer_id, product_id, rfq_date, due_date, requested_qty_mt, specification_notes, status)
         VALUES
          ('rfq-1', 'comp-bjcl', 'RFQ/26-27/000001', 'enq-1', 'cust-fci', 'prod-bt580', '2026-07-03', '2026-07-08', 480, 'Strict BIS IS 12650:2003 with green-blue-green stripe', 'Quoted'),
          ('rfq-2', 'comp-bjcl', 'RFQ/26-27/000002', 'enq-3', 'cust-rotterdam', 'prod-yrn8', '2026-08-06', '2026-08-12', 240, 'Moisture <= 13.5%, Oil <= 1.2% Hydrocarbon-Free', 'Quoted'),
          ('rfq-3', 'comp-bjcl', 'RFQ/26-27/000003', 'enq-2', 'cust-krishi', 'prod-bt665', '2026-07-19', '2026-07-24', 320, 'Heavy B-Twill 665g FOR Mumbai Depot', 'Quoted')`
      ).run();

      tx.prepare(
        `INSERT INTO quotations (id, company_id, mill_id, document_number, revision_no, enquiry_id, rfq_id, customer_id, broker_id, product_id, quote_date, valid_until, quantity_mt, rate_per_mt, currency, exchange_rate, discount_pct, freight_per_mt, net_value_inr, status)
         VALUES
          ('qt-1', 'comp-bjcl', 'mill-bally', 'QT/26-27/000001', 1, 'enq-1', 'rfq-1', 'cust-fci', NULL, 'prod-bt580', '2026-07-05', '2026-07-25', 480, 118500, 'INR', 1.0, 0, 2200, 57936000, 'Converted'),
          ('qt-2', 'comp-bjcl', 'mill-bally', 'QT/26-27/000002', 2, 'enq-2', 'rfq-3', 'cust-krishi', 'brk-mehta', 'prod-bt665', '2026-07-21', '2026-08-10', 320, 115200, 'INR', 1.0, 1.5, 2800, 37207040, 'Converted'),
          ('qt-3', 'comp-bjcl', 'mill-bally', 'QT/26-27/000003', 1, 'enq-3', 'rfq-2', 'cust-rotterdam', 'brk-euro', 'prod-yrn8', '2026-08-09', '2026-08-30', 240, 141000, 'EUR', 90.8, 1.0, 4500, 34581600, 'Converted'),
          ('qt-4', 'comp-bjcl', 'mill-bally', 'QT/26-27/000004', 1, 'enq-4', NULL, 'cust-shree', 'brk-sarda', 'prod-hes10', '2026-09-12', '2026-10-05', 190, 134000, 'INR', 1.0, 1.0, 2100, 25604400, 'Converted'),
          ('qt-5', 'comp-bjcl', 'mill-bally', 'QT/26-27/000005', 1, NULL, NULL, 'cust-eastern', 'brk-ghosh', 'prod-yrn12', '2026-11-14', '2026-12-10', 150, 126500, 'INR', 1.0, 1.25, 1400, 18947812.5, 'Sent')`
      ).run();

      tx.prepare(
        `INSERT INTO price_negotiations (id, company_id, quotation_id, customer_id, round_no, negotiation_date, offered_rate_inr, customer_counter_rate_inr, agreed_rate_inr, negotiated_by, status, remarks)
         VALUES
          ('neg-1', 'comp-bjcl', 'qt-2', 'cust-krishi', 2, '2026-07-23', 116500, 114200, 115200, 'Nikhil Deshmukh', 'Agreed', 'Closed with 1.5% volume slab discount for 320 MT'),
          ('neg-2', 'comp-bjcl', 'qt-3', 'cust-rotterdam', 1, '2026-08-11', 142500, 140000, 141000, 'Ananya Bose', 'Agreed', 'Agreed CIF Rotterdam at INR 1,41,000 eqv EUR')`
      ).run();

      tx.prepare(
        `INSERT INTO product_samples (id, company_id, mill_id, document_number, customer_id, product_id, dispatch_date, sample_qty_kg, courier_ref, lab_report_ref, customer_feedback, status)
         VALUES
          ('smp-1', 'comp-bjcl', 'mill-bally', 'SMP/26-27/000001', 'cust-rotterdam', 'prod-yrn8', '2026-08-02', 12, 'DHL-884120931', 'LAB/26-27/000003', 'Approved — knotless winding meets EU loom spec', 'Approved'),
          ('smp-2', 'comp-bjcl', 'mill-bally', 'SMP/26-27/000002', 'cust-atlantic', 'prod-hes75', '2026-11-16', 18, 'FEDEX-7723019', 'LAB/26-27/000005', 'Under tensile review at Newark lab', 'Testing')`
      ).run();

      tx.prepare(
        `INSERT INTO customer_communications (id, company_id, customer_id, comm_date, channel, subject, summary, owner_name, follow_up_date, status)
         VALUES
          ('com-1', 'comp-bjcl', 'cust-fci', '2026-11-18', 'Meeting', 'Rabi PCSO Delivery & PDLSC Supervision Schedule', 'Confirmed weekly 60 MT B-Twill dispatch cadence from Bally Jute Godown GDN-GOV-02.', 'Harpreet Gill', '2026-12-01', 'Logged'),
          ('com-2', 'comp-bjcl', 'cust-rotterdam', '2026-11-22', 'Email', 'LC Amendment & Vessel Booking', 'Buyer confirmed Maersk feeder slot for Dec 5 sailing from Haldia.', 'Ananya Bose', '2026-11-29', 'Logged')`
      ).run();

      tx.prepare(
        `INSERT INTO tenders (id, company_id, document_number, tender_ref, issuing_authority, tender_type, product_id, submission_date, tender_qty_mt, bid_rate_inr, emd_amount_inr, status, remarks)
         VALUES
          ('tnd-1', 'comp-bjcl', 'TND/26-27/000001', 'JCO/2026-27/KHARIF/041', 'Office of the Jute Commissioner (GoI)', 'Government', 'prod-bt580', '2026-06-20', 480, 118500, 1200000, 'Awarded', 'Awarded full 480 MT allocation for FCI Punjab'),
          ('tnd-2', 'comp-bjcl', 'TND/26-27/000002', 'PUNSUP/2026-27/SACK/19', 'Punjab State Civil Supplies Corp', 'Government', 'prod-bt580', '2026-08-14', 360, 118800, 900000, 'Awarded', 'Awarded 360 MT for Bally Jute Company Limited'),
          ('tnd-3', 'comp-bjcl', 'TND/26-27/000003', 'NAFED/2026-27/BG/088', 'NAFED India', 'Government', 'prod-bt665', '2026-09-25', 250, 117900, 625000, 'Lost', 'L2 by Rs 450/MT against competitor bid'),
          ('tnd-4', 'comp-bjcl', 'TND/26-27/000004', 'JCO/2026-27/RABI/102', 'Office of the Jute Commissioner (GoI)', 'Government', 'prod-bt580', '2026-11-15', 520, 119200, 1300000, 'Under Evaluation', 'Technical bid qualified; price bid opening Dec 2')`
      ).run();

      // 12. Market Rates, Market Intelligence & Discount Rules
      tx.prepare(
        `INSERT INTO market_rates (id, company_id, rate_date, product_id, grade_id, market_name, rate_per_mt_inr, previous_rate_inr, change_pct, source)
         VALUES
          ('mr-1', 'comp-bjcl', '2026-11-26', 'prod-bt580', 'grd-bt580', 'Kolkata IJMA Spot', 119200, 118400, 0.68, 'IJMA Daily Bulletin'),
          ('mr-2', 'comp-bjcl', '2026-11-26', 'prod-hes10', 'grd-h1040', 'Kolkata Gunny Exchange', 135400, 134100, 0.97, 'Gunny Trades Association'),
          ('mr-3', 'comp-bjcl', '2026-11-26', 'prod-yrn8', 'grd-cb8', 'Export FOB Kolkata Index', 142200, 140800, 0.99, 'Jute Export Council'),
          ('mr-4', 'comp-bjcl', '2026-11-26', 'prod-raw4', 'grd-td4', 'Cossipore Raw Jute Hub', 63100, 62400, 1.12, 'JCI Market Watch')`
      ).run();

      tx.prepare(
        `INSERT INTO market_intelligence (id, company_id, record_date, product_category, grade_name, competitor_name, market_hub, competitor_rate_inr, velora_rate_inr, trend, notes)
         VALUES
          ('mi-1', 'comp-bjcl', '2026-11-24', 'Sacking', 'B-Twill 580g', 'Ganges Jute Works', 'Kolkata IJMA', 119800, 118500, 'Bullish', 'Strong Rabi procurement tightening Nov-Dec loom slots'),
          ('mi-2', 'comp-bjcl', '2026-11-25', 'Jute Yarn', '8lb 1-Ply CB', 'Bangladesh Export Mills Index', 'Dhaka / Chittagong FOB', 139400, 141000, 'Stable', 'Bally Jute commands quality premium for low-oil knotless cones')`
      ).run();

      tx.prepare(
        `INSERT INTO discount_rules (id, company_id, code, name, rule_type, min_qty_mt, discount_pct, valid_from, valid_to)
         VALUES
          ('dr-1', 'comp-bjcl', 'DSC-VOL250', 'Bulk Sacking Contract Slab (>250 MT)', 'Volume Rebate', 250, 1.50, '2026-04-01', '2027-03-31'),
          ('dr-2', 'comp-bjcl', 'DSC-PP07', 'Prompt Payment Within 7 Days', 'Prompt Payment', 50, 0.75, '2026-04-01', '2027-03-31'),
          ('dr-3', 'comp-bjcl', 'DSC-EXP-LC', 'Confirmed Export LC Incentive', 'Export Incentive', 150, 1.00, '2026-04-01', '2027-03-31')`
      ).run();

      // 13. Sales Contracts / Sauda (FY Slash Numbering: SD/26-27/000001)
      tx.prepare(
        `INSERT INTO sales_contracts (
          id, company_id, mill_id, financial_year_id, document_number, external_ref, quotation_id,
          contract_date, valid_from, valid_to, customer_id, broker_id, sales_executive, contract_type,
          product_id, grade_id, original_qty_mt, amended_qty_mt, cancelled_qty_mt, net_contract_qty_mt,
          delivered_qty_mt, pending_qty_mt, uom, rate_per_mt, benchmark_rate_inr, currency, exchange_rate,
          discount_pct, freight_per_mt, tax_pct, total_value_inr, payment_term_id, commercial_term_id,
          delivery_location, qty_tolerance_pct, brokerage_rate, brokerage_basis, status, version, created_by, approved_by
        ) VALUES
          ('con-1', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SD/26-27/000001', 'FCI-PB-2026-881', 'qt-1', '2026-07-08', '2026-07-10', '2026-12-31', 'cust-fci', NULL, 'Harpreet Gill', 'Government', 'prod-bt580', 'grd-bt580', 480, 20, 0, 500, 420, 80, 'MT', 118500, 118000, 'INR', 1.0, 0, 2200, 5.0, 60350000, 'pt-govt', 'ct-for', 'Ludhiana FCI Depot', 5.0, 0, 'Percentage', 'Partially Completed', 2, 'Harpreet Gill', 'General Manager'),
          ('con-2', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SD/26-27/000002', 'KAC-PO-4491', 'qt-2', '2026-07-25', '2026-07-26', '2026-12-15', 'cust-krishi', 'brk-mehta', 'Nikhil Deshmukh', 'Domestic', 'prod-bt665', 'grd-bt580', 320, 0, 20, 300, 240, 60, 'MT', 115200, 114500, 'INR', 1.0, 1.5, 2800, 5.0, 34881600, 'pt-30', 'ct-for', 'Navi Mumbai Agro Park', 5.0, 850, 'Per MT', 'Partially Completed', 1, 'Nikhil Deshmukh', 'General Manager'),
          ('con-3', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SD/26-27/000003', 'NL-ECO-2026-19', 'qt-3', '2026-08-12', '2026-08-15', '2026-12-20', 'cust-rotterdam', 'brk-euro', 'Ananya Bose', 'Export', 'prod-yrn8', 'grd-cb8', 240, 0, 0, 240, 200, 40, 'MT', 141000, 139800, 'EUR', 90.8, 1.0, 4500, 0.0, 34581600, 'pt-lc60', 'ct-cif', 'Port of Rotterdam, NL', 3.0, 1.1, 'Percentage', 'Partially Completed', 1, 'Ananya Bose', 'Managing Director'),
          ('con-4', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SD/26-27/000004', 'SGSM-8902', 'qt-4', '2026-09-15', '2026-09-16', '2026-11-15', 'cust-shree', 'brk-sarda', 'Soumen Sen', 'Domestic', 'prod-hes10', 'grd-h1040', 190, 0, 0, 190, 140, 50, 'MT', 134000, 133000, 'INR', 1.0, 1.0, 2100, 5.0, 25604400, 'pt-adv20', 'ct-exm', 'Kanpur Industrial Area', 5.0, 0.75, 'Percentage', 'Active', 1, 'Soumen Sen', 'Sales Manager'),
          ('con-5', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SD/26-27/000005', 'PUNSUP-IND-19', NULL, '2026-08-20', '2026-08-22', '2026-12-30', 'cust-punjab', NULL, 'Harpreet Gill', 'Government', 'prod-bt580', 'grd-bt580', 360, 0, 0, 360, 310, 50, 'MT', 118800, 118200, 'INR', 1.0, 0, 2400, 5.0, 43632000, 'pt-govt', 'ct-for', 'Patiala Grain Yard', 5.0, 0, 'Percentage', 'Partially Completed', 1, 'Harpreet Gill', 'Managing Director'),
          ('con-6', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SD/26-27/000006', 'UK-CAL-774', NULL, '2026-09-28', '2026-10-01', '2027-01-31', 'cust-uktex', 'brk-euro', 'Ananya Bose', 'Export', 'prod-hes75', 'grd-h1040', 180, 0, 0, 180, 180, 0, 'MT', 146500, 145000, 'GBP', 107.4, 0.5, 4200, 0.0, 26994150, 'pt-lc60', 'ct-cif', 'Port of Felixstowe, UK', 3.0, 1.1, 'Percentage', 'Completed', 1, 'Ananya Bose', 'Managing Director'),
          ('con-7', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SD/26-27/000007', 'EPGT-26-412', NULL, '2026-11-20', '2026-11-25', '2027-02-28', 'cust-eastern', 'brk-ghosh', 'Soumen Sen', 'Domestic', 'prod-yrn12', 'grd-cb8', 160, 0, 0, 160, 0, 160, 'MT', 126000, 125200, 'INR', 1.0, 1.0, 1200, 5.0, 20150400, 'pt-30', 'ct-exm', 'Howrah Wholesale Yard', 5.0, 0.85, 'Percentage', 'Pending Approval', 1, 'Soumen Sen', NULL)`
      ).run();

      // Contract Amendments & Rate Adjustments
      tx.prepare(
        `INSERT INTO contract_amendments (id, company_id, document_number, contract_id, amendment_no, amendment_date, previous_qty_mt, new_qty_mt, previous_rate, new_rate, previous_valid_to, new_valid_to, reason, status, created_by, approved_by)
         VALUES
          ('amd-1', 'comp-bjcl', 'AMD/26-27/000001', 'con-1', 1, '2026-09-05', 480, 500, 118500, 118500, '2026-11-30', '2026-12-31', 'FCI additional Kharif bale indent (+20 MT) and validity extension', 'Approved', 'Harpreet Gill', 'General Manager'),
          ('amd-2', 'comp-bjcl', 'AMD/26-27/000002', 'con-4', 1, '2026-11-22', 190, 190, 134000, 135200, '2026-11-15', '2026-12-20', 'Validity extension with raw jute escalation adjustment', 'Pending Approval', 'Soumen Sen', NULL)`
      ).run();

      tx.prepare(
        `INSERT INTO contract_rate_adjustments (id, company_id, document_number, contract_id, adjustment_date, original_rate_inr, revised_rate_inr, applicable_qty_mt, difference_value_inr, reason, status)
         VALUES
          ('cra-1', 'comp-bjcl', 'CRA/26-27/000001', 'con-2', '2026-10-12', 115200, 116400, 60, 72000, 'TD-4 raw fibre cost escalation clause invoked for balance 60 MT', 'Approved')`
      ).run();

      // 14. Sales Orders
      tx.prepare(
        `INSERT INTO sales_orders (
          id, company_id, mill_id, financial_year_id, document_number, order_type, contract_id,
          order_date, requested_delivery_date, customer_id, broker_id, product_id,
          ordered_qty_mt, delivered_qty_mt, open_qty_mt, secondary_qty, secondary_uom,
          rate_per_mt, currency, exchange_rate, order_value_inr, credit_check_status,
          stock_status, delivered_on_time, delivered_in_full, status, created_by
        ) VALUES
          ('so-1', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/26-27/000001', 'Government Release', 'con-1', '2026-07-15', '2026-08-25', 'cust-fci', NULL, 'prod-bt580', 220, 220, 0, 759, 'BALE', 118500, 'INR', 1.0, 26070000, 'Passed', 'Reserved', 1, 1, 'Completed', 'Harpreet Gill'),
          ('so-2', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/26-27/000002', 'Government Release', 'con-1', '2026-09-12', '2026-10-28', 'cust-fci', NULL, 'prod-bt580', 200, 200, 0, 690, 'BALE', 118500, 'INR', 1.0, 23700000, 'Passed', 'Reserved', 1, 1, 'Completed', 'Harpreet Gill'),
          ('so-3', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/26-27/000003', 'Contract Release', 'con-2', '2026-08-04', '2026-09-20', 'cust-krishi', 'brk-mehta', 'prod-bt665', 240, 240, 0, 722, 'BALE', 115200, 'INR', 1.0, 27648000, 'Passed', 'Reserved', 1, 1, 'Completed', 'Nikhil Deshmukh'),
          ('so-4', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/26-27/000004', 'Export Order', 'con-3', '2026-08-22', '2026-10-15', 'cust-rotterdam', 'brk-euro', 'prod-yrn8', 200, 200, 0, 571, 'BALE', 141000, 'EUR', 90.8, 28200000, 'Passed', 'Reserved', 1, 1, 'Completed', 'Ananya Bose'),
          ('so-5', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/26-27/000005', 'Contract Release', 'con-4', '2026-09-22', '2026-10-30', 'cust-shree', 'brk-sarda', 'prod-hes10', 190, 140, 50, 365, 'ROLL', 134000, 'INR', 1.0, 25460000, 'Passed', 'Production Allocated', 0, 0, 'Partially Dispatched', 'Soumen Sen'),
          ('so-6', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/26-27/000006', 'Government Release', 'con-5', '2026-09-02', '2026-11-12', 'cust-punjab', NULL, 'prod-bt580', 310, 310, 0, 1069, 'BALE', 118800, 'INR', 1.0, 36828000, 'Passed', 'Reserved', 1, 1, 'Completed', 'Harpreet Gill'),
          ('so-7', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/26-27/000007', 'Export Order', 'con-6', '2026-10-03', '2026-11-18', 'cust-uktex', 'brk-euro', 'prod-hes75', 180, 180, 0, 409, 'ROLL', 146500, 'GBP', 107.4, 26370000, 'Passed', 'Reserved', 1, 1, 'Completed', 'Ananya Bose'),
          ('so-8', 'comp-bjcl', 'mill-bally', 'fy-2627', 'SO/26-27/000008', 'Government Release', 'con-1', '2026-11-18', '2026-12-18', 'cust-fci', NULL, 'prod-bt580', 80, 0, 80, 276, 'BALE', 118500, 'INR', 1.0, 9480000, 'Passed', 'Reserved', NULL, NULL, 'Ready for Dispatch', 'Harpreet Gill')`
      ).run();

      // 15. Production Plans, MRP, Capacity & Stock Reservations
      tx.prepare(
        `INSERT INTO production_plans (id, company_id, mill_id, document_number, plan_type, contract_id, sales_order_id, product_id, plan_period, target_qty_mt, actual_qty_mt, atp_qty_mt, start_date, end_date, status)
         VALUES
          ('pp-1', 'comp-bjcl', 'mill-bally', 'PR/26-27/000001', 'Make-to-Order', 'con-1', 'so-1', 'prod-bt580', 'Nov 2026', 450, 428, 175, '2026-11-01', '2026-11-30', 'In Progress'),
          ('pp-2', 'comp-bjcl', 'mill-bally', 'PR/26-27/000002', 'Make-to-Order', 'con-5', 'so-6', 'prod-bt580', 'Nov 2026', 380, 365, 130, '2026-11-01', '2026-11-30', 'Completed'),
          ('pp-3', 'comp-bjcl', 'mill-bally', 'PR/26-27/000003', 'Make-to-Order', 'con-3', 'so-4', 'prod-yrn8', 'Nov 2026', 240, 232, 115, '2026-11-01', '2026-11-30', 'In Progress'),
          ('pp-4', 'comp-bjcl', 'mill-bally', 'PR/26-27/000004', 'Make-to-Stock', NULL, NULL, 'prod-hes10', 'Nov 2026', 180, 166, 112, '2026-11-05', '2026-11-30', 'In Progress')`
      ).run();

      tx.prepare(
        `INSERT INTO material_requirements (id, company_id, mill_id, document_number, production_plan_id, material_name, material_grade, required_qty_mt, available_stock_mt, procurement_qty_mt, estimated_cost_inr, procurement_ref, required_by_date, status)
         VALUES
          ('mrp-1', 'comp-bjcl', 'mill-bally', 'MRP/26-27/000001', 'pp-1', 'Raw Jute Tossa Fibre', 'TD-4 / TD-5 Mix', 475, 290, 185, 11562500, 'PO-RAW-9012', '2026-12-05', 'Ordered'),
          ('mrp-2', 'comp-bjcl', 'mill-bally', 'MRP/26-27/000002', 'pp-3', 'Rice Bran Emulsion (Hydrocarbon-Free)', 'Export Grade RBO', 18, 12, 6, 780000, 'PO-OIL-4410', '2026-12-03', 'Planned')`
      ).run();

      tx.prepare(
        `INSERT INTO production_capacity (id, company_id, mill_id, period_label, machine_group, machine_count, available_capacity_mt, used_capacity_mt, efficiency_pct)
         VALUES
          ('cap-1', 'comp-bjcl', 'mill-bally', 'Nov 2026', 'Sacking Circular & Flat Loom Shed A', 540, 1150, 1024, 89.0),
          ('cap-2', 'comp-bjcl', 'mill-bally', 'Nov 2026', 'Hessian & Broad Loom Shed B', 320, 740, 652, 88.1),
          ('cap-3', 'comp-bjcl', 'mill-bally', 'Nov 2026', 'Precision Mackroll Spinning & Baling Press', 290, 640, 568, 88.8)`
      ).run();

      tx.prepare(
        `INSERT INTO stock_reservations (id, company_id, mill_id, document_number, batch_id, contract_id, sales_order_id, customer_id, reserved_qty_mt, reserved_bales, reserved_date, expires_on, status)
         VALUES
          ('res-1', 'comp-bjcl', 'mill-bally', 'RES/26-27/000001', 'bat-1', 'con-1', 'so-8', 'cust-fci', 80, 276, '2026-11-18', '2026-12-20', 'Active'),
          ('res-2', 'comp-bjcl', 'mill-bally', 'RES/26-27/000002', 'bat-3', 'con-4', 'so-5', 'cust-shree', 50, 96, '2026-11-20', '2026-12-15', 'Active'),
          ('res-3', 'comp-bjcl', 'mill-bally', 'RES/26-27/000003', 'bat-4', 'con-3', 'so-4', 'cust-rotterdam', 40, 114, '2026-11-21', '2026-12-18', 'Active')`
      ).run();

      // 16. Quality Inspections, Lab Tests & Claims
      tx.prepare(
        `INSERT INTO quality_inspections (id, company_id, mill_id, document_number, inspection_date, contract_id, sales_order_id, batch_id, customer_id, product_id, inspected_qty_mt, accepted_qty_mt, rejected_qty_mt, bis_standard, inspector_name, result, remarks)
         VALUES
          ('qi-1', 'comp-bjcl', 'mill-bally', 'IC/26-27/000001', '2026-08-18', 'con-1', 'so-1', 'bat-1', 'cust-fci', 'prod-bt580', 225, 220, 5, 'IS 12650:2003', 'Dr. Indrani Ghosh', 'Passed', '5 MT re-sorted for seam stitch tolerance'),
          ('qi-2', 'comp-bjcl', 'mill-bally', 'IC/26-27/000002', '2026-09-12', 'con-2', 'so-3', 'bat-2', 'cust-krishi', 'prod-bt665', 245, 240, 5, 'IS 12650:2003', 'A. Chakraborty', 'Passed', 'Weight & breaking load verified'),
          ('qi-3', 'comp-bjcl', 'mill-bally', 'IC/26-27/000003', '2026-10-08', 'con-3', 'so-4', 'bat-4', 'cust-rotterdam', 'prod-yrn8', 204, 200, 4, 'IJMA-CB-01', 'Dr. Indrani Ghosh', 'Passed', 'Export COA issued; oil content <1.1%'),
          ('qi-4', 'comp-bjcl', 'mill-bally', 'IC/26-27/000004', '2026-10-22', 'con-4', 'so-5', 'bat-3', 'cust-shree', 'prod-hes10', 148, 140, 8, 'IS 2818:1990', 'A. Chakraborty', 'Conditional Pass', '8 MT quarantined for moisture 16.9%'),
          ('qi-5', 'comp-bjcl', 'mill-bally', 'IC/26-27/000005', '2026-11-10', 'con-6', 'so-7', 'bat-5', 'cust-uktex', 'prod-hes75', 180, 180, 0, 'IS 2818:1990', 'Dr. Indrani Ghosh', 'Passed', 'Zero-defect export batch')`
      ).run();

      tx.prepare(
        `INSERT INTO laboratory_tests (id, company_id, mill_id, document_number, certificate_number, inspection_id, batch_id, product_id, test_date, moisture_pct, max_moisture_allowed_pct, measured_gsm, tensile_strength_kgf, oil_content_pct, compliance_status, lab_chemist)
         VALUES
          ('lab-1', 'comp-bjcl', 'mill-bally', 'LAB/26-27/000001', 'COA-BJL-8801', 'qi-1', 'bat-1', 'prod-bt580', '2026-08-18', 14.8, 16.0, 532, 162.5, 2.9, 'Compliant', 'Dr. Indrani Ghosh'),
          ('lab-2', 'comp-bjcl', 'mill-bally', 'LAB/26-27/000002', 'COA-BJL-4412', 'qi-3', 'bat-4', 'prod-yrn8', '2026-10-08', 12.6, 13.5, NULL, 98.4, 0.95, 'Compliant', 'S. Roychoudhury'),
          ('lab-3', 'comp-bjcl', 'mill-bally', 'LAB/26-27/000003', 'COA-BJL-8894', 'qi-4', 'bat-3', 'prod-hes10', '2026-10-22', 16.9, 16.0, 309, 124.0, 2.4, 'Deviation', 'Dr. Indrani Ghosh')`
      ).run();

      tx.prepare(
        `INSERT INTO quality_claims (id, company_id, mill_id, document_number, claim_type, claim_date, customer_id, contract_id, affected_qty_mt, moisture_deduction_pct, claim_amount_inr, root_cause, corrective_action, status)
         VALUES
          ('qcl-1', 'comp-bjcl', 'mill-bally', 'QCL/26-27/000001', 'Moisture Deduction', '2026-10-29', 'cust-shree', 'con-4', 40, 0.9, 48240, 'Monsoon humidity spike in finishing bay B', 'Installed dehumidifier & extended conditioning dwell by 4 hrs', 'Approved'),
          ('qcl-2', 'comp-bjcl', 'mill-bally', 'QCL/26-27/000002', 'Short Weight', '2026-09-26', 'cust-krishi', 'con-2', 1.4, 0, 161280, 'Transit tarpaulin moisture evaporation loss', 'Added moisture barrier liner on long-haul West India dispatches', 'Settled')`
      ).run();

      // 17. Government Orders (PCSO + ICALL + INOTE + 2026 Loading Supervision)
      tx.prepare(
        `INSERT INTO government_orders (
          id, company_id, mill_id, document_number, jco_indent_number, allocation_month, agency_name, consignee_name,
          contract_id, product_id, order_date, delivery_deadline, allocated_bales, bags_per_bale, allocated_bags,
          ordered_qty_mt, delivered_qty_mt, pending_qty_mt, rate_per_mt_inr, total_value_inr, inspection_agency,
          icall_number, icall_date, inote_number, inote_date, inote_status, loading_supervision_required, pdlsc_status,
          printing_instructions, packing_instructions, status
        ) VALUES
          ('gov-1', 'comp-bjcl', 'mill-bally', 'PCSO/26-27/000001', 'JCO/PB/2026/1148', 'Nov 2026', 'Food Corporation of India (Punjab)', 'FCI Divisional Depot, Ludhiana', 'con-1', 'prod-bt580', '2026-07-08', '2026-12-31', 1724, 500, 862000, 500, 420, 80, 118500, 59250000, 'DQA / Jute Commissioner', 'ICALL/26-27/0412', '2026-11-12', 'INOTE/26-27/0398', '2026-11-15', 'Accepted', 1, 'Approved', 'Blue-Green-Blue Stripe + FCI Punjab Monogram', '500 Bags/Bale, 4 Steel Hoops, BIS IS 12650', 'Partially Supplied'),
          ('gov-2', 'comp-bjcl', 'mill-bally', 'PCSO/26-27/000002', 'JCO/PB/2026/1390', 'Nov 2026', 'Punjab State Civil Supplies Corp (PUNSUP)', 'PUNSUP Nodal Grain Yard, Patiala', 'con-5', 'prod-bt580', '2026-08-20', '2026-12-30', 1241, 500, 620500, 360, 310, 50, 118800, 42768000, 'DQA / Jute Commissioner', 'ICALL/26-27/0448', '2026-11-19', 'INOTE/26-27/0421', '2026-11-21', 'Accepted', 1, 'Approved', 'Green Double Stripe + PUNSUP Mark', '500 Bags/Bale, 4 Steel Hoops, BIS IS 12650', 'Partially Supplied'),
          ('gov-3', 'comp-bjcl', 'mill-bally', 'PCSO/26-27/000003', 'JCO/HR/2026/1522', 'Dec 2026', 'Haryana State Food & Supplies (HAFED)', 'HAFED Central Storage, Karnal', 'con-1', 'prod-bt580', '2026-11-22', '2027-01-25', 600, 500, 300000, 174, 0, 174, 119200, 20740800, 'SGS India / DQA Empanelled', 'ICALL/26-27/0471', '2026-11-25', NULL, NULL, 'Scheduled', 1, 'Pending', 'Red-Green Stripe + HAFED Haryana Emblem', '500 Bags/Bale, Moisture <=16%, 2026 PDLSC Mandatory', 'Allocated')`
      ).run();

      // 18. Delivery Orders (DO/26-27/...)
      tx.prepare(
        `INSERT INTO delivery_orders (
          id, company_id, mill_id, document_number, do_date, valid_until, sales_order_id, contract_id, government_order_id,
          customer_id, product_id, godown_id, ordered_bales, allocated_bales, dispatched_bales, quantity_mt, transporter_id, vehicle_number, status, remarks, created_by
        ) VALUES
          ('do-1', 'comp-bjcl', 'mill-bally', 'DO/26-27/000001', '2026-11-19', '2026-12-05', 'so-8', 'con-1', 'gov-1', 'cust-fci', 'prod-bt580', 'gdn-gov02', 276, 276, 0, 80, 'trn-north', 'PB-10-GX-4419', 'Bales Allocated', 'Accepted DQA Lot LOT-BJL-11A ready for PDLSC loading supervision', 'Subir Mukherjee'),
          ('do-2', 'comp-bjcl', 'mill-bally', 'DO/26-27/000002', '2026-11-22', '2026-12-08', 'so-5', 'con-4', NULL, 'cust-shree', 'prod-hes10', 'gdn-fg01', 96, 96, 0, 50, 'trn-bengal', 'WB-11-D-8842', 'Issued', 'Balance 50 MT domestic Hessian release order', 'Subir Mukherjee'),
          ('do-3', 'comp-bjcl', 'mill-bally', 'DO/26-27/000003', '2026-11-05', '2026-11-15', 'so-6', 'con-5', 'gov-2', 'cust-punjab', 'prod-bt580', 'gdn-gov02', 1069, 1069, 1069, 310, 'trn-north', 'PB-10-GX-4419', 'Completed', 'Completed PUNSUP dispatch under PDLSC/26-27/000002', 'Subir Mukherjee')`
      ).run();

      // 19. Delivery Schedules, Dispatches & Weighbridge Records
      tx.prepare(
        `INSERT INTO delivery_schedules (id, company_id, mill_id, document_number, contract_id, sales_order_id, customer_id, product_id, scheduled_date, planned_qty_mt, dispatched_qty_mt, destination, priority, status)
         VALUES
          ('ds-1', 'comp-bjcl', 'mill-bally', 'DS/26-27/000001', 'con-1', 'so-8', 'cust-fci', 'prod-bt580', '2026-12-02', 80, 0, 'Ludhiana FCI Depot', 'High', 'Scheduled'),
          ('ds-2', 'comp-bjcl', 'mill-bally', 'DS/26-27/000002', 'con-4', 'so-5', 'cust-shree', 'prod-hes10', '2026-11-28', 50, 0, 'Kanpur Industrial Area', 'Urgent', 'Delayed'),
          ('ds-3', 'comp-bjcl', 'mill-bally', 'DS/26-27/000003', 'con-3', 'so-4', 'cust-rotterdam', 'prod-yrn8', '2026-12-04', 40, 0, 'Haldia Container Terminal', 'High', 'Loading')`
      ).run();

      tx.prepare(
        `INSERT INTO dispatches (
          id, company_id, mill_id, financial_year_id, document_number, dispatch_date,
          contract_id, sales_order_id, customer_id, product_id, batch_id, transporter_id,
          vehicle_number, lr_number, gate_entry_time, gate_exit_time, bales_loaded,
          planned_qty_mt, dispatched_qty_mt, received_qty_mt, shortage_qty_mt, excess_qty_mt,
          agreed_freight_inr, actual_freight_inr, expected_delivery_date, actual_delivery_date,
          delivered_on_time, pod_status, government_order_id, delivery_order_id, invoiced, status, created_by
        ) VALUES
          ('dsp-1', 'comp-bjcl', 'mill-bally', 'fy-2627', 'DSP/26-27/000001', '2026-08-20', 'con-1', 'so-1', 'cust-fci', 'prod-bt580', 'bat-1', 'trn-north', 'PB-10-GX-4419', 'LR-NH-88201', '2026-08-20 08:15', '2026-08-20 14:40', 759, 220, 220, 219.6, 0.4, 0, 484000, 488000, '2026-08-25', '2026-08-24', 1, 'POD Verified', 'gov-1', NULL, 1, 'Delivered', 'Subir Mukherjee'),
          ('dsp-2', 'comp-bjcl', 'mill-bally', 'fy-2627', 'DSP/26-27/000002', '2026-09-14', 'con-2', 'so-3', 'cust-krishi', 'prod-bt665', 'bat-2', 'trn-bengal', 'WB-11-D-8842', 'LR-BE-91042', '2026-09-14 07:30', '2026-09-14 13:15', 722, 240, 240, 238.6, 1.4, 0, 672000, 681500, '2026-09-20', '2026-09-19', 1, 'POD Verified', NULL, NULL, 1, 'Delivered', 'Subir Mukherjee'),
          ('dsp-3', 'comp-bjcl', 'mill-bally', 'fy-2627', 'DSP/26-27/000003', '2026-10-09', 'con-3', 'so-4', 'cust-rotterdam', 'prod-yrn8', 'bat-4', 'trn-port', 'WB-23-E-7104', 'LR-HP-44019', '2026-10-09 09:00', '2026-10-09 15:20', 571, 200, 200, 200, 0, 0, 900000, 912000, '2026-10-15', '2026-10-14', 1, 'POD Verified', NULL, NULL, 1, 'Delivered', 'Ananya Bose'),
          ('dsp-4', 'comp-bjcl', 'mill-bally', 'fy-2627', 'DSP/26-27/000004', '2026-10-21', 'con-1', 'so-2', 'cust-fci', 'prod-bt580', 'bat-1', 'trn-north', 'PB-10-GX-4419', 'LR-NH-92411', '2026-10-21 08:10', '2026-10-21 14:55', 690, 200, 200, 199.7, 0.3, 0, 440000, 446000, '2026-10-28', '2026-10-27', 1, 'POD Verified', 'gov-1', NULL, 1, 'Delivered', 'Subir Mukherjee'),
          ('dsp-5', 'comp-bjcl', 'mill-bally', 'fy-2627', 'DSP/26-27/000005', '2026-10-26', 'con-4', 'so-5', 'cust-shree', 'prod-hes10', 'bat-3', 'trn-bengal', 'WB-11-D-8842', 'LR-BE-94881', '2026-10-26 10:00', '2026-10-26 16:40', 269, 150, 140, 139.4, 0.6, 0, 294000, 301000, '2026-10-30', '2026-11-02', 0, 'Shortage Reported', NULL, NULL, 1, 'Delivered', 'Subir Mukherjee'),
          ('dsp-6', 'comp-bjcl', 'mill-bally', 'fy-2627', 'DSP/26-27/000006', '2026-11-06', 'con-5', 'so-6', 'cust-punjab', 'prod-bt580', 'bat-2', 'trn-north', 'PB-10-GX-4419', 'LR-NH-96102', '2026-11-06 07:45', '2026-11-06 13:50', 1069, 310, 310, 309.5, 0.5, 0, 744000, 752000, '2026-11-12', '2026-11-11', 1, 'POD Verified', 'gov-2', 'do-3', 1, 'Delivered', 'Subir Mukherjee'),
          ('dsp-7', 'comp-bjcl', 'mill-bally', 'fy-2627', 'DSP/26-27/000007', '2026-11-14', 'con-6', 'so-7', 'cust-uktex', 'prod-hes75', 'bat-5', 'trn-port', 'WB-23-E-7104', 'LR-HP-48902', '2026-11-14 08:20', '2026-11-14 14:15', 409, 175, 180, 180, 0, 5, 756000, 764000, '2026-11-18', '2026-11-17', 1, 'POD Verified', NULL, NULL, 1, 'Delivered', 'Ananya Bose')`
      ).run();

      // 20. 2026 JUTE-SMART PDLSC (Pre-Dispatch Loading Supervision Certificates)
      tx.prepare(
        `INSERT INTO pdlsc_certificates (
          id, company_id, mill_id, document_number, government_order_id, dispatch_id, inspection_agency,
          supervisor_name, icall_number, inote_number, accepted_lot_ref, supervised_bales, bags_per_bale,
          vehicle_number, vehicle_condition, seal_numbers, loading_date, status, remarks, created_by
        ) VALUES
          ('pdlsc-1', 'comp-bjcl', 'mill-bally', 'PDLSC/26-27/000001', 'gov-1', 'dsp-4', 'DQA / Jute Commissioner', 'S. K. Chatterjee (DQA Inspector)', 'ICALL/26-27/0412', 'INOTE/26-27/0398', 'LOT-BJL-11A', 690, 500, 'PB-10-GX-4419', 'Clean, Dry & Waterproof Double Tarpaulin Verified', 'SEAL-DQA-88410, SEAL-DQA-88411', '2026-10-21', 'Approved', 'All 690 bales verified against accepted INOTE lot; loaded under DQA supervision.', 'Dr. Indrani Ghosh'),
          ('pdlsc-2', 'comp-bjcl', 'mill-bally', 'PDLSC/26-27/000002', 'gov-2', 'dsp-6', 'DQA / Jute Commissioner', 'R. P. Verma (DQA Inspector)', 'ICALL/26-27/0448', 'INOTE/26-27/0421', 'LOT-BJL-11B', 1069, 500, 'PB-10-GX-4419', 'Clean Floor, Dry Sidewalls, Moisture Safe', 'SEAL-DQA-90122, SEAL-DQA-90123', '2026-11-06', 'Approved', 'PUNSUP 1,069 bales tally matched 100%; tarpaulin sealed.', 'Dr. Indrani Ghosh'),
          ('pdlsc-3', 'comp-bjcl', 'mill-bally', 'PDLSC/26-27/000003', 'gov-1', NULL, 'DQA / Jute Commissioner', 'S. K. Chatterjee (DQA Inspector)', 'ICALL/26-27/0412', 'INOTE/26-27/0398', 'LOT-BJL-11A', 276, 500, 'PB-10-GX-4419', 'Pending Vehicle Bay Entry Check', 'PENDING-SEAL', '2026-12-02', 'Scheduled', 'Scheduled loading supervision for balance 80 MT (276 bales) under DO/26-27/000001.', 'Dr. Indrani Ghosh')`
      ).run();

      // 21. Bale Management Register (BL/26-27/000001..000008 across lifecycle stages)
      tx.prepare(
        `INSERT INTO bales (
          id, company_id, mill_id, document_number, barcode_qr, lot_number, batch_id, product_id,
          press_date, press_shift, press_machine, packing_spec, bags_per_bale,
          gross_weight_kg, tare_weight_kg, net_weight_kg, avg_bag_weight_g,
          godown_id, bin_location, inspection_status, stock_status, government_order_id, delivery_order_id, dispatch_id, remarks, status
        ) VALUES
          ('bl-1', 'comp-bjcl', 'mill-bally', 'BL/26-27/000001', 'BJL|BL/26-27/000001|BJL-SK-580|500', 'LOT-BJL-11A', 'bat-1', 'prod-bt580', '2026-11-10', 'Shift-A', 'Hydraulic Press #01', '500 Bags / 4 Steel Hoops / BIS IS 12650', 500, 297.2, 6.5, 290.7, 581.4, 'gdn-gov02', 'G1-01', 'Accepted', 'DO Allocated', 'gov-1', 'do-1', NULL, 'FCI Punjab allocated bale — DQA INOTE/26-27/0398 accepted', 'DO Allocated'),
          ('bl-2', 'comp-bjcl', 'mill-bally', 'BL/26-27/000002', 'BJL|BL/26-27/000002|BJL-SK-580|500', 'LOT-BJL-11A', 'bat-1', 'prod-bt580', '2026-11-10', 'Shift-A', 'Hydraulic Press #01', '500 Bags / 4 Steel Hoops / BIS IS 12650', 500, 296.8, 6.5, 290.3, 580.6, 'gdn-gov02', 'G1-02', 'Accepted', 'DO Allocated', 'gov-1', 'do-1', NULL, 'FCI Punjab allocated bale — ready for PDLSC loading', 'DO Allocated'),
          ('bl-3', 'comp-bjcl', 'mill-bally', 'BL/26-27/000003', 'BJL|BL/26-27/000003|BJL-SK-580|500', 'LOT-BJL-11A', 'bat-1', 'prod-bt580', '2026-11-11', 'Shift-B', 'Hydraulic Press #02', '500 Bags / 4 Steel Hoops / BIS IS 12650', 500, 296.1, 6.5, 289.6, 579.2, 'gdn-gov02', 'G2-04', 'Accepted', 'Available Stock', 'gov-1', NULL, NULL, 'Accepted DQA lot available in PCSO bay', 'Available Stock'),
          ('bl-4', 'comp-bjcl', 'mill-bally', 'BL/26-27/000004', 'BJL|BL/26-27/000004|BJL-SK-580|500', 'LOT-BJL-11G', 'bat-1', 'prod-bt580', '2026-11-24', 'Shift-A', 'Hydraulic Press #01', '500 Bags / 4 Steel Hoops / HAFED Mark', 500, 297.5, 6.5, 291.0, 582.0, 'gdn-gov02', 'G4-01', 'Pending Inspection', 'Pending Inspection', 'gov-3', NULL, NULL, 'Awaiting SGS/DQA inspection under ICALL/26-27/0471', 'Pending Inspection'),
          ('bl-5', 'comp-bjcl', 'mill-bally', 'BL/26-27/000005', 'BJL|BL/26-27/000005|BJL-SK-665|500', 'LOT-BJL-11B', 'bat-2', 'prod-bt665', '2026-11-12', 'Shift-B', 'Hydraulic Press #03', '500 Bags / 4 Steel Hoops / 665g Heavy', 500, 339.4, 6.8, 332.6, 665.2, 'gdn-fg01', 'A3-08', 'Accepted', 'Available Stock', NULL, NULL, NULL, 'Domestic heavy B-Twill available stock', 'Available Stock'),
          ('bl-6', 'comp-bjcl', 'mill-bally', 'BL/26-27/000006', 'BJL|BL/26-27/000006|BJL-HS-1040|2000', 'LOT-BJL-11C', 'bat-3', 'prod-hes10', '2026-11-15', 'Shift-A', 'Hessian Press #01', '2000 Yards / 6 PET Straps + Liner', 2000, 528.5, 8.0, 520.5, 260.25, 'gdn-fg01', 'B2-03', 'Accepted', 'Reserved', NULL, 'do-2', NULL, 'Reserved for Shree Ganesh Sugar Mills DO/26-27/000002', 'Reserved'),
          ('bl-7', 'comp-bjcl', 'mill-bally', 'BL/26-27/000007', 'BJL|BL/26-27/000007|BJL-YN-081|70', 'LOT-BJL-11D', 'bat-4', 'prod-yrn8', '2026-11-18', 'Shift-A', 'Yarn Palletiser #02', '70 Precision Cones / Poly-Lined Export Pallet', 70, 362.0, 12.0, 350.0, 5000.0, 'gdn-exp03', 'E1-05', 'Accepted', 'Available Stock', NULL, NULL, NULL, 'Export Rotterdam EcoPack ready lot', 'Available Stock'),
          ('bl-8', 'comp-bjcl', 'mill-bally', 'BL/26-27/000008', 'BJL|BL/26-27/000008|BJL-HS-1040|2000', 'LOT-BJL-11C', 'bat-3', 'prod-hes10', '2026-10-22', 'Shift-C', 'Hessian Press #01', '2000 Yards / 6 PET Straps', 2000, 534.0, 8.0, 526.0, 263.0, 'gdn-qur05', 'Q1-02', 'Hold', 'Hold', NULL, NULL, NULL, 'Moisture 16.9% — held in Quarantine Bay Q1-02 for re-conditioning', 'Hold')`
      ).run();

      // 22. Gate Management (GP/26-27/...)
      tx.prepare(
        `INSERT INTO gate_passes (
          id, company_id, mill_id, document_number, pass_type, pass_date, dispatch_id, delivery_order_id,
          vehicle_number, driver_name, driver_license, driver_phone, transporter_id, bales_count, net_weight_kg,
          invoice_verified, eway_verified, pdlsc_verified, seal_number, security_officer, entry_time, exit_time, status, remarks
        ) VALUES
          ('gp-1', 'comp-bjcl', 'mill-bally', 'GP/26-27/000001', 'Gate Out', '2026-11-06', 'dsp-6', 'do-3', 'PB-10-GX-4419', 'Harjinder Singh', 'PB10-2016-88412', '+91-98152-90312', 'trn-north', 1069, 310000, 1, 1, 1, 'SEAL-DQA-90122', 'Insp. P. K. Ghosh', '2026-11-06 07:45', '2026-11-06 13:50', 'Exited', 'Invoice, E-Way Bill and PDLSC/26-27/000002 verified at Bally Main Gate'),
          ('gp-2', 'comp-bjcl', 'mill-bally', 'GP/26-27/000002', 'Gate Out', '2026-11-14', 'dsp-7', NULL, 'WB-23-E-7104', 'Mithun Das', 'WB23-2018-44901', '+91-98319-55410', 'trn-port', 409, 180260, 1, 1, 0, 'CUST-EX-44920', 'Insp. P. K. Ghosh', '2026-11-14 08:20', '2026-11-14 14:15', 'Exited', 'Export Container HLXU-551902-8 cleared for Kolkata Netaji Subhas Dock'),
          ('gp-3', 'comp-bjcl', 'mill-bally', 'GP/26-27/000003', 'Gate In', '2026-11-26', NULL, 'do-1', 'PB-10-GX-4419', 'Harjinder Singh', 'PB10-2016-88412', '+91-98152-90312', 'trn-north', 276, 0, 0, 0, 0, 'PENDING', 'Sub-Insp. A. Roy', '2026-11-26 09:10', NULL, 'Cleared', 'Empty vehicle tare checked and positioned at Bay GDN-GOV-02 for FCI loading')`
      ).run();

      // 23. Weighbridge Records
      tx.prepare(
        `INSERT INTO weighbridge_records (id, company_id, mill_id, document_number, dispatch_id, vehicle_number, weighbridge_ref, capture_mode, gross_weight_kg, tare_weight_kg, net_weight_kg, standard_weight_kg, variance_kg, variance_pct, tolerance_pct, within_tolerance, operator_name, weighment_time)
         VALUES
          ('wb-1', 'comp-bjcl', 'mill-bally', 'WB/26-27/000001', 'dsp-1', 'PB-10-GX-4419', 'WB-BALLY-01', 'Manual Entry (Hardware Adapter Not Configured)', 232400, 12180, 220220, 220000, 220, 0.10, 1.5, 1, 'B. Mondal', '2026-08-20 14:25'),
          ('wb-2', 'comp-bjcl', 'mill-bally', 'WB/26-27/000002', 'dsp-2', 'WB-11-D-8842', 'WB-BALLY-01', 'Manual Entry (Hardware Adapter Not Configured)', 251350, 11850, 239500, 240000, -500, -0.21, 1.5, 1, 'S. Halder', '2026-09-14 13:00'),
          ('wb-3', 'comp-bjcl', 'mill-bally', 'WB/26-27/000003', 'dsp-3', 'WB-23-E-7104', 'WB-BALLY-02', 'Manual Entry (Hardware Adapter Not Configured)', 213180, 13000, 200180, 200000, 180, 0.09, 1.5, 1, 'P. Bose', '2026-10-09 15:05'),
          ('wb-4', 'comp-bjcl', 'mill-bally', 'WB/26-27/000004', 'dsp-5', 'WB-11-D-8842', 'WB-BALLY-01', 'Manual Entry (Hardware Adapter Not Configured)', 151120, 11800, 139320, 140000, -680, -0.49, 1.5, 1, 'B. Mondal', '2026-10-26 16:20'),
          ('wb-5', 'comp-bjcl', 'mill-bally', 'WB/26-27/000005', 'dsp-7', 'WB-23-E-7104', 'WB-BALLY-02', 'Manual Entry (Hardware Adapter Not Configured)', 193360, 13100, 180260, 180000, 260, 0.14, 1.5, 1, 'P. Bose', '2026-11-14 14:00')`
      ).run();

      // 24. Sales Invoices (INV/26-27/...)
      tx.prepare(
        `INSERT INTO sales_invoices (
          id, company_id, mill_id, financial_year_id, document_number, invoice_date, due_date,
          sale_channel, contract_id, sales_order_id, dispatch_id, customer_id, broker_id, product_id,
          hsn_code, billed_qty_mt, rate_per_mt, currency, exchange_rate, gross_value_inr,
          discount_value_inr, taxable_value_inr, cgst_inr, sgst_inr, igst_inr, freight_charged_inr,
          total_invoice_inr, paid_amount_inr, outstanding_inr, cogs_inr, is_posted, status, created_by
        ) VALUES
          ('inv-1', 'comp-bjcl', 'mill-bally', 'fy-2627', 'INV/26-27/000001', '2026-08-21', '2026-09-11', 'Government', 'con-1', 'so-1', 'dsp-1', 'cust-fci', NULL, 'prod-bt580', '63051040', 220, 118500, 'INR', 1.0, 26070000, 0, 26070000, 0, 0, 1303500, 484000, 27857500, 27857500, 0, 21120000, 1, 'Paid', 'Pranabesh Dutta'),
          ('inv-2', 'comp-bjcl', 'mill-bally', 'fy-2627', 'INV/26-27/000002', '2026-09-15', '2026-10-15', 'Domestic', 'con-2', 'so-3', 'dsp-2', 'cust-krishi', 'brk-mehta', 'prod-bt665', '63051040', 240, 115200, 'INR', 1.0, 27648000, 414720, 27233280, 0, 0, 1361664, 672000, 29266944, 21000000, 8266944, 22320000, 1, 'Overdue', 'Pranabesh Dutta'),
          ('inv-3', 'comp-bjcl', 'mill-bally', 'fy-2627', 'INV/26-27/000003', '2026-10-10', '2026-12-09', 'Export', 'con-3', 'so-4', 'dsp-3', 'cust-rotterdam', 'brk-euro', 'prod-yrn8', '53071010', 200, 141000, 'EUR', 90.8, 28200000, 282000, 27918000, 0, 0, 0, 900000, 28818000, 18000000, 10818000, 22400000, 1, 'Partially Paid', 'Ananya Bose'),
          ('inv-4', 'comp-bjcl', 'mill-bally', 'fy-2627', 'INV/26-27/000004', '2026-10-22', '2026-11-12', 'Government', 'con-1', 'so-2', 'dsp-4', 'cust-fci', NULL, 'prod-bt580', '63051040', 200, 118500, 'INR', 1.0, 23700000, 0, 23700000, 0, 0, 1185000, 440000, 25325000, 18000000, 7325000, 19200000, 1, 'Overdue', 'Pranabesh Dutta'),
          ('inv-5', 'comp-bjcl', 'mill-bally', 'fy-2627', 'INV/26-27/000005', '2026-10-27', '2026-11-11', 'Domestic', 'con-4', 'so-5', 'dsp-5', 'cust-shree', 'brk-sarda', 'prod-hes10', '53101013', 140, 134000, 'INR', 1.0, 18760000, 187600, 18572400, 0, 0, 928620, 294000, 19795020, 12500000, 7295020, 15120000, 1, 'Overdue', 'Pranabesh Dutta'),
          ('inv-6', 'comp-bjcl', 'mill-bally', 'fy-2627', 'INV/26-27/000006', '2026-11-08', '2026-11-29', 'Government', 'con-5', 'so-6', 'dsp-6', 'cust-punjab', NULL, 'prod-bt580', '63051040', 310, 118800, 'INR', 1.0, 36828000, 0, 36828000, 0, 0, 1841400, 744000, 39413400, 26000000, 13413400, 29760000, 1, 'Partially Paid', 'Pranabesh Dutta'),
          ('inv-7', 'comp-bjcl', 'mill-bally', 'fy-2627', 'INV/26-27/000007', '2026-11-16', '2027-01-15', 'Export', 'con-6', 'so-7', 'dsp-7', 'cust-uktex', 'brk-euro', 'prod-hes75', '53101013', 180, 146500, 'GBP', 107.4, 26370000, 131850, 26238150, 0, 0, 0, 756000, 26994150, 15000000, 11994150, 20700000, 1, 'Partially Paid', 'Ananya Bose')`
      ).run();

      // 25. Customer Receipts (RV/26-27/...)
      tx.prepare(
        `INSERT INTO customer_receipts (id, company_id, mill_id, financial_year_id, document_number, receipt_date, receipt_type, customer_id, invoice_id, contract_id, payment_mode, bank_reference, amount_inr, allocated_amount_inr, unallocated_amount_inr, status, remarks, created_by)
         VALUES
          ('rcp-1', 'comp-bjcl', 'mill-bally', 'fy-2627', 'RV/26-27/000001', '2026-09-04', 'Invoice Payment', 'cust-fci', 'inv-1', 'con-1', 'RTGS', 'SBINR5202609040081', 27857500, 27857500, 0, 'Allocated', 'Full settlement of INV/26-27/000001', 'Pranabesh Dutta'),
          ('rcp-2', 'comp-bjcl', 'mill-bally', 'fy-2627', 'RV/26-27/000002', '2026-10-08', 'Invoice Payment', 'cust-krishi', 'inv-2', 'con-2', 'RTGS', 'HDFCR5202610084412', 21000000, 21000000, 0, 'Allocated', 'Part payment against INV/26-27/000002', 'Pranabesh Dutta'),
          ('rcp-3', 'comp-bjcl', 'mill-bally', 'fy-2627', 'RV/26-27/000003', '2026-10-28', 'LC Realisation', 'cust-rotterdam', 'inv-3', 'con-3', 'LC Settlement', 'INGBNL2A-LC-9941', 18000000, 18000000, 0, 'Allocated', 'First tranche LC negotiation realised', 'Ananya Bose'),
          ('rcp-4', 'comp-bjcl', 'mill-bally', 'fy-2627', 'RV/26-27/000004', '2026-11-05', 'Invoice Payment', 'cust-fci', 'inv-4', 'con-1', 'RTGS', 'SBINR5202611051190', 18000000, 18000000, 0, 'Allocated', '90% dispatch tranche cleared', 'Pranabesh Dutta'),
          ('rcp-5', 'comp-bjcl', 'mill-bally', 'fy-2627', 'RV/26-27/000005', '2026-09-18', 'Advance Receipt', 'cust-shree', 'inv-5', 'con-4', 'NEFT', 'ICICN202609188831', 12500000, 12500000, 0, 'Allocated', 'Contract advance adjusted against INV/26-27/000005', 'Pranabesh Dutta'),
          ('rcp-6', 'comp-bjcl', 'mill-bally', 'fy-2627', 'RV/26-27/000006', '2026-11-20', 'Invoice Payment', 'cust-punjab', 'inv-6', 'con-5', 'RTGS', 'PNBR5202611207732', 26000000, 26000000, 0, 'Allocated', 'PUNSUP first release tranche', 'Pranabesh Dutta'),
          ('rcp-7', 'comp-bjcl', 'mill-bally', 'fy-2627', 'RV/26-27/000007', '2026-11-23', 'LC Realisation', 'cust-uktex', 'inv-7', 'con-6', 'SWIFT Wire', 'RBSGB2L-26112304', 15000000, 15000000, 0, 'Allocated', 'UK LC sight realisation', 'Ananya Bose')`
      ).run();

      // 26. Credit/Debit Notes, Cost Sheets & Brokerage
      tx.prepare(
        `INSERT INTO credit_debit_notes (id, company_id, mill_id, document_number, note_type, note_date, customer_id, invoice_id, reason, taxable_amount_inr, gst_amount_inr, total_amount_inr, status, created_by)
         VALUES
          ('cdn-1', 'comp-bjcl', 'mill-bally', 'CN/26-27/000001', 'Credit Note', '2026-11-04', 'cust-shree', 'inv-5', 'Approved contractual moisture deduction (0.9% on 40 MT)', 48240, 2412, 50652, 'Posted', 'Pranabesh Dutta'),
          ('cdn-2', 'comp-bjcl', 'mill-bally', 'DN/26-27/000001', 'Debit Note', '2026-10-18', 'cust-krishi', 'inv-2', 'Raw jute escalation rate adjustment on 60 MT', 72000, 3600, 75600, 'Approved', 'Pranabesh Dutta')`
      ).run();

      tx.prepare(
        `INSERT INTO contract_cost_sheets (id, company_id, mill_id, document_number, contract_id, product_id, quantity_mt, raw_jute_cost_inr, batching_oil_stores_inr, labour_conversion_inr, power_overhead_inr, packing_baling_inr, freight_logistics_inr, brokerage_expense_inr, total_expenditure_inr, cost_per_mt_inr)
         VALUES
          ('ccs-1', 'comp-bjcl', 'mill-bally', 'CCS/26-27/000001', 'con-1', 'prod-bt580', 500, 33250000, 2100000, 8400000, 3650000, 1150000, 1100000, 0, 49650000, 99300),
          ('ccs-2', 'comp-bjcl', 'mill-bally', 'CCS/26-27/000002', 'con-3', 'prod-yrn8', 240, 17520000, 1680000, 4620000, 1980000, 840000, 1080000, 368518, 28088518, 117035.49)`
      ).run();

      tx.prepare(
        `INSERT INTO brokerage_rules (id, company_id, code, broker_id, product_category, basis, rate_value, eligibility_stage, valid_from, valid_to)
         VALUES
          ('br-1', 'comp-bjcl', 'BRK-R01', 'brk-mehta', 'Sacking', 'Per MT', 850, 'Invoice Posting', '2026-04-01', '2027-03-31'),
          ('br-2', 'comp-bjcl', 'BRK-R02', 'brk-sarda', 'Hessian', 'Percentage', 0.75, 'Invoice Posting', '2026-04-01', '2027-03-31'),
          ('br-3', 'comp-bjcl', 'BRK-R03', 'brk-euro', 'Jute Yarn', 'Percentage', 1.10, 'Invoice Posting', '2026-04-01', '2027-03-31'),
          ('br-4', 'comp-bjcl', 'BRK-R04', 'brk-ghosh', 'Jute Yarn', 'Percentage', 0.85, 'Invoice Posting', '2026-04-01', '2027-03-31')`
      ).run();

      tx.prepare(
        `INSERT INTO broker_commission_accruals (id, company_id, document_number, broker_id, contract_id, invoice_id, accrual_date, eligible_sales_inr, eligible_qty_mt, commission_basis, commission_rate, commission_amount_inr, tds_inr, net_payable_inr, paid_date, payment_ref, status)
         VALUES
          ('bca-1', 'comp-bjcl', 'BCM/26-27/000001', 'brk-mehta', 'con-2', 'inv-2', '2026-09-16', 27233280, 240, 'Per MT', 850, 204000, 10200, 193800, '2026-10-12', 'NEFT-BRK-1102', 'Settled'),
          ('bca-2', 'comp-bjcl', 'BCM/26-27/000002', 'brk-euro', 'con-3', 'inv-3', '2026-10-11', 27918000, 200, 'Percentage', 1.10, 307098, 15355, 291743, NULL, NULL, 'Approved'),
          ('bca-3', 'comp-bjcl', 'BCM/26-27/000003', 'brk-sarda', 'con-4', 'inv-5', '2026-10-28', 18572400, 140, 'Percentage', 0.75, 139293, 6965, 132328, NULL, NULL, 'Accrued'),
          ('bca-4', 'comp-bjcl', 'BCM/26-27/000004', 'brk-euro', 'con-6', 'inv-7', '2026-11-17', 26238150, 180, 'Percentage', 1.10, 288620, 14431, 274189, NULL, NULL, 'Accrued')`
      ).run();

      // 27. Export Orders
      tx.prepare(
        `INSERT INTO export_orders (id, company_id, mill_id, document_number, contract_id, customer_id, product_id, order_date, destination_country, loading_port, discharge_port, incoterm, container_type, container_number, shipping_line, vessel_etd, lc_number, lc_bank, lc_expiry_date, currency, exchange_rate, foreign_value, inr_value, quantity_mt, shipping_bill_no, status)
         VALUES
          ('exp-1', 'comp-bjcl', 'mill-bally', 'EXP/26-27/000001', 'con-3', 'cust-rotterdam', 'prod-yrn8', '2026-08-14', 'Netherlands', 'Haldia Dock Complex', 'Port of Rotterdam', 'CIF', '40ft HC', 'MSKU-884210-4', 'Maersk Line', '2026-10-14', 'LC-ING-2026-4410', 'ING Bank Amsterdam', '2026-12-25', 'EUR', 90.8, 380854.63, 34581600, 240, 'SB-KOL-992104', 'Documents Negotiated'),
          ('exp-2', 'comp-bjcl', 'mill-bally', 'EXP/26-27/000002', 'con-6', 'cust-uktex', 'prod-hes75', '2026-09-29', 'United Kingdom', 'Kolkata Netaji Subhas Dock', 'Port of Felixstowe', 'CIF', '40ft HC', 'HLXU-551902-8', 'Hapag-Lloyd', '2026-11-17', 'LC-RBS-2026-8821', 'Royal Bank of Scotland', '2027-01-20', 'GBP', 107.4, 251342.18, 26994150, 180, 'SB-KOL-998412', 'Shipped')`
      ).run();

      // 28. Sales Returns, Complaints, Budgets, Targets, Approvals, Notifications, Documents
      tx.prepare(
        `INSERT INTO sales_returns (id, company_id, mill_id, document_number, return_date, customer_id, invoice_id, contract_id, product_id, returned_qty_mt, approved_replacement_qty_mt, replaced_qty_mt, return_value_inr, reason, inspection_result, status)
         VALUES
          ('sr-1', 'comp-bjcl', 'mill-bally', 'SR/26-27/000001', '2026-11-03', 'cust-shree', 'inv-5', 'con-4', 'prod-hes10', 8, 8, 6, 1072000, 'Excess moisture on 16 bales during transit rain', 'Confirmed Moisture >16.8%', 'Replacement Dispatched')`
      ).run();

      tx.prepare(
        `INSERT INTO customer_complaints (id, company_id, mill_id, document_number, complaint_date, customer_id, sales_order_id, category, severity, description, resolution_notes, owner_name, status)
         VALUES
          ('cmp-1', 'comp-bjcl', 'mill-bally', 'CMP/26-27/000001', '2026-11-02', 'cust-shree', 'so-5', 'Moisture Excess', 'High', '16 rolls of Hessian 10oz/40" recorded 16.9% moisture on arrival at Kanpur.', 'Issued Credit Note CN/26-27/000001 and dispatched replacement bales.', 'Dr. Indrani Ghosh', 'Resolved'),
          ('cmp-2', 'comp-bjcl', 'mill-bally', 'CMP/26-27/000002', '2026-09-25', 'cust-krishi', 'so-3', 'Short Weight', 'Medium', '1.4 MT weight shortage across 12 trucks at Navi Mumbai weighbridge.', 'Settled via freight & short weight reconciliation.', 'Subir Mukherjee', 'Closed')`
      ).run();

      tx.prepare(
        `INSERT INTO sales_budgets (id, company_id, mill_id, financial_year_id, document_number, period_type, period_label, product_category, budget_qty_mt, budget_value_inr)
         VALUES
          ('bdg-1', 'comp-bjcl', 'mill-bally', 'fy-2627', 'BDG/26-27/000001', 'Annual', 'FY 2026-27', 'Sacking', 1200, 142500000),
          ('bdg-2', 'comp-bjcl', 'mill-bally', 'fy-2627', 'BDG/26-27/000002', 'Annual', 'FY 2026-27', 'Hessian', 550, 74200000),
          ('bdg-3', 'comp-bjcl', 'mill-bally', 'fy-2627', 'BDG/26-27/000003', 'Annual', 'FY 2026-27', 'Jute Yarn', 520, 74800000)`
      ).run();

      tx.prepare(
        `INSERT INTO sales_targets (id, company_id, mill_id, financial_year_id, document_number, target_dimension, dimension_name, period_label, target_qty_mt, target_value_inr, achieved_qty_mt, achieved_value_inr)
         VALUES
          ('tgt-1', 'comp-bjcl', 'mill-bally', 'fy-2627', 'TGT/26-27/000001', 'Product', 'B-Twill Sacking (Govt & Domestic)', 'H1-Q3 FY26-27', 1100, 130000000, 970, 114738000),
          ('tgt-2', 'comp-bjcl', 'mill-bally', 'fy-2627', 'TGT/26-27/000002', 'Product', 'Export Prime Hessian & Yarn', 'H1-Q3 FY26-27', 580, 82000000, 520, 75607170),
          ('tgt-3', 'comp-bjcl', 'mill-bally', 'fy-2627', 'TGT/26-27/000003', 'Employee', 'Harpreet Gill (Govt Desk)', 'H1-Q3 FY26-27', 800, 95000000, 730, 92595900),
          ('tgt-4', 'comp-bjcl', 'mill-bally', 'fy-2627', 'TGT/26-27/000004', 'Employee', 'Ananya Bose (Export Desk)', 'H1-Q3 FY26-27', 420, 60000000, 380, 55812150)`
      ).run();

      tx.prepare(
        `INSERT INTO approval_requests (id, company_id, mill_id, document_number, entity_type, entity_id, module_code, title, requested_by, amount_inr, quantity_mt, current_level, total_levels, approver_role, escalation_due_at, status)
         VALUES
          ('apr-1', 'comp-bjcl', 'mill-bally', 'SD/26-27/000007', 'sales_contracts', 'con-7', 'CONTRACTS_SALES', 'New Domestic Sauda SD/26-27/000007 — Eastern Packaging (160 MT)', 'Soumen Sen', 20150400, 160, 1, 2, 'General Manager', '2026-11-29 18:00:00', 'Pending Approval'),
          ('apr-2', 'comp-bjcl', 'mill-bally', 'AMD/26-27/000002', 'contract_amendments', 'amd-2', 'CONTRACTS_AMENDMENTS', 'Sauda Amendment AMD/26-27/000002 — Rate & Validity Revision for SD/26-27/000004', 'Soumen Sen', 25688000, 190, 1, 2, 'General Manager', '2026-11-28 18:00:00', 'Pending Approval'),
          ('apr-3', 'comp-bjcl', 'mill-bally', 'BCM/26-27/000004', 'broker_commission_accruals', 'bca-4', 'BROK_SETTLEMENTS', 'Export Brokerage Settlement BCM/26-27/000004 — Mercantile Euro-Jute', 'Ananya Bose', 288620, 180, 1, 1, 'Accounts Manager', '2026-11-30 18:00:00', 'Pending Approval')`
      ).run();

      tx.prepare(
        `INSERT INTO notifications (id, company_id, alert_type, severity, title, message, route)
         VALUES
          ('ntf-1', 'comp-bjcl', 'Overdue Sauda', 'critical', 'Sauda SD/26-27/000004 Validity Expired with 50 MT Pending', 'Shree Ganesh Sugar & Grain Mills has 50 MT open beyond 15-11-2026 validity. Amendment AMD/26-27/000002 awaits approval.', '/contracts/sales-contracts'),
          ('ntf-2', 'comp-bjcl', 'JUTE-SMART PDLSC', 'warning', 'PCSO/26-27/000003 (HAFED 600 Bales) Awaiting INOTE & 2026 PDLSC', 'Dispatch is conditionally blocked until accepted INOTE and Loading Supervision Certificate are recorded.', '/trade/jute-smart'),
          ('ntf-3', 'comp-bjcl', 'Overdue Receivable', 'warning', '3 Invoices Past Due Date (₹2.29 Cr Overdue)', 'INV/26-27/000002, INV/26-27/000004 and INV/26-27/000005 require collection follow-up.', '/finance/receipts'),
          ('ntf-4', 'comp-bjcl', 'Pending Approval', 'info', '3 Commercial Approvals Pending Action', 'SD/26-27/000007, AMD/26-27/000002 and BCM/26-27/000004 are awaiting authorised sign-off.', '/workflow/approvals')`
      ).run();

        tx.prepare(
          `INSERT INTO documents (id, company_id, document_number, title, doc_category, linked_entity_type, linked_entity_ref, file_name, mime_type, file_size_kb, version_no, uploaded_by)
           VALUES
            ('doc-1', 'comp-bjcl', 'DOC/26-27/000001', 'Signed FCI Punjab B-Twill Supply Sauda', 'Contract', 'sales_contracts', 'SD/26-27/000001', 'BallyJute_FCI_SD_2627_000001.pdf', 'application/pdf', 842, 2, 'Harpreet Gill'),
            ('doc-2', 'comp-bjcl', 'DOC/26-27/000002', 'ING Bank Irrevocable Letter of Credit LC-ING-2026-4410', 'Letter of Credit', 'export_orders', 'EXP/26-27/000001', 'LC_ING_2026_4410.pdf', 'application/pdf', 514, 1, 'Ananya Bose'),
            ('doc-3', 'comp-bjcl', 'DOC/26-27/000003', 'BIS Lab Certificate COA-BJL-8801 (B-Twill 580g)', 'Lab Certificate', 'laboratory_tests', 'LAB/26-27/000001', 'COA_BJL_8801.pdf', 'application/pdf', 296, 1, 'Dr. Indrani Ghosh')`
        ).run();
      }

      // 29. Protected Single-Mill Application Configuration & Settings
      tx.prepare(
        `INSERT INTO application_settings (key, value, category, description, updated_by)
         VALUES
          ('company_brand_name', 'Velora', 'branding', 'Primary Enterprise ERP Application Name', 'system'),
          ('company_legal_name', 'Bally Jute Company Limited', 'organization', 'Registered single-mill legal company name', 'system'),
          ('mill_name', 'Bally Jute Company Limited', 'organization', 'Dedicated manufacturing mill name', 'system'),
          ('mill_address', '5, G. T. Road (North), Bally, Howrah – 711201, West Bengal, India', 'organization', 'Registered mill & factory address', 'system'),
          ('company_gstin', '19AABCB1948E1Z6', 'organization', 'Statutory West Bengal GSTIN (State Code 19)', 'system'),
          ('company_pan', 'AABCB1948E', 'organization', 'Permanent Account Number (PAN)', 'system'),
          ('company_cin', 'L17232WB1918PLC003042', 'organization', 'Corporate Identity Number (CIN)', 'system'),
          ('company_iec', '0288014921', 'organization', 'Importer-Exporter Code (IEC)', 'system'),
          ('invoice_footer_note', 'Subject to Kolkata / Howrah Jurisdiction. Certified under BIS IS 12650:2003 & JUTE-SMART.', 'organization', 'Default statutory footer printed on GST invoices', 'system'),
          ('default_timezone', 'Asia/Kolkata', 'regional', 'Default reporting timezone', 'system'),
          ('default_currency', 'INR', 'regional', 'Base corporate accounting currency', 'system'),
          ('default_date_format', 'DD-MM-YYYY', 'regional', 'Indian business date format', 'system'),
          ('gst_gsp_status', 'Configuration Required', 'integrations', 'Requires GST_PROVIDER_URL and GST_PROVIDER_API_KEY for live IRN/E-Way generation', 'system'),
          ('jute_smart_sync_status', 'Configuration Required', 'integrations', 'JUTE-SMART direct API sync requires Office of Jute Commissioner API credentials', 'system'),
          ('weighbridge_adapter_status', 'Manual Entry Mode', 'integrations', 'Serial/TCP weighbridge hardware adapter not connected', 'system'),
          ('smtp_delivery_status', 'Configuration Required', 'integrations', 'Configure SMTP_HOST, SMTP_USER and SMTP_PASSWORD for email delivery', 'system'),
          ('lockout_max_attempts', '5', 'security', 'Failed login attempts before automatic 15-minute account lock', 'system'),
          ('session_timeout_minutes', '15', 'security', 'Default interactive session timeout in minutes', 'system')`
      ).run();

      if (seedDemo) {
        tx.prepare(
          `INSERT INTO backup_history (id, file_name, target_database, size_bytes, backup_type, integrity_status, triggered_by, status)
           VALUES
            ('bkp-1', 'velora_sale_initial_snapshot.db', 'sale', 462848, 'Scheduled', 'Verified', 'System Scheduler', 'Completed')`
        ).run();
      }
    });
  }

  // Idempotent VELORA Transaction Parity Seed (only when VELORA_SEED_DEMO_DATA=true)
  const allocCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM sales_allocations`).get() as { cnt: number }).cnt;
  if (seedDemo && allocCount === 0) {
    runInTransaction((tx) => {
      // Enrich customers with VELORA TDS/TCS, Above-50L & GST state code fields
      tx.prepare(`UPDATE customers SET gst_state_code = substr(gstin, 1, 2) WHERE gst_state_code IS NULL AND gstin IS NOT NULL AND length(gstin) >= 2`).run();
      tx.prepare(`UPDATE customers SET address = city || ', ' || state WHERE address IS NULL`).run();
      tx.prepare(
        `UPDATE customers SET cumulative_sale_inr = COALESCE(NULLIF(cumulative_sale_inr, 0), credit_exposure_inr),
                              is_above_50l = CASE WHEN COALESCE(NULLIF(cumulative_sale_inr, 0), credit_exposure_inr) >= 5000000 THEN 1 ELSE 0 END,
                              tds_tcs_flag = CASE WHEN segment = 'Government' THEN 'TDS' WHEN segment = 'Domestic' THEN 'TCS' ELSE 'None' END`
      ).run();

      // Enrich existing invoices with VELORA fields if missing
      tx.prepare(
        `UPDATE sales_invoices SET
          net_weight_mt = CASE WHEN net_weight_mt = 0 THEN billed_qty_mt ELSE net_weight_mt END,
          gross_weight_mt = CASE WHEN gross_weight_mt = 0 THEN ROUND(billed_qty_mt * 1.018, 3) ELSE gross_weight_mt END,
          material_value = CASE WHEN material_value = 0 THEN gross_value_inr ELSE material_value END,
          rate_value = CASE WHEN rate_value = 0 THEN rate_per_mt ELSE rate_value END,
          no_of_unit = CASE WHEN no_of_unit = 0 THEN ROUND(billed_qty_mt / 0.29, 0) ELSE no_of_unit END,
          cgst_pct = CASE WHEN cgst_inr > 0 AND cgst_pct = 0 THEN 2.5 ELSE cgst_pct END,
          sgst_pct = CASE WHEN sgst_inr > 0 AND sgst_pct = 0 THEN 2.5 ELSE sgst_pct END,
          igst_pct = CASE WHEN igst_inr > 0 AND igst_pct = 0 THEN 5.0 ELSE igst_pct END,
          last_mod_date = COALESCE(last_mod_date, invoice_date || ' 11:54 AM')`
      ).run();

      // Seed Sales Allocations (G/26-27/...)
      tx.prepare(
        `INSERT OR IGNORE INTO sales_allocations (
          id, company_id, mill_id, allocation_no, allocation_date, sale_type, broker_id, broker_name,
          customer_id, buyer_name, product_id, buyer_quality, packing_not_decided, packing_id, packing_code, packing_name,
          buyer_description, mill_advice, mill_packing, quantity, quantity_uom, manual_entry, converted_qty, converted_uom,
          weight_mt, basic_price, basic_price_uom, actual_price, per_100_uom, rate_per_mt,
          remarks, due_date, authorised_by_ho, created_by
        ) VALUES
          ('alloc-1', 'comp-bjcl', 'mill-bally', 'G/26-27/00290', '2026-11-18', 'Local', 'brk-mehta', 'Mehta Commercial Fibre Agency',
           'cust-krishi', 'Krishi Agro Commodities Pvt Ltd', 'prod-bt580', 'B-Twill Sacking Bags 580g (50kg Foodgrain)', 0, 'pkg-btwill', 'PK-BTW500', 'B-Twill 500-Bag Iron-Bound Bale',
           '580g Foodgrain Sacking Standard', 'Standard Blue Stripe', '500 Bags / Iron Hoop', 400, 'Bales', 0, 116.0, 'M.Ton',
           116.0, 118500, 'M.Ton', 5925, 'Per 100', 118500, 'November domestic delivery lot', '2026-12-15', 1, 'admin'),
          ('alloc-2', 'comp-bjcl', 'mill-bally', 'G/26-27/00291', '2026-11-24', 'Export', 'brk-euro', 'Mercantile Euro-Jute Associates',
           'cust-rotterdam', 'Rotterdam EcoPack Fibre BV', 'prod-hes10', 'Hessian Cloth 10oz / 40" Export Prime', 0, 'pkg-hessian', 'PK-HES2000', 'Hessian 2000-Yard Hydraulic Bale',
           'EU Food-Grade Hessian 10oz/40"', 'Hydrocarbon-free batching oil', 'Export Poly-Wrapped Roll', 200, 'Rolls', 0, 104.0, 'M.Ton',
           104.0, 134000, 'M.Ton', 6968, 'Per 100', 134000, 'FOB Kolkata containerised shipment', '2026-12-28', 1, 'admin'),
          ('alloc-3', 'comp-bjcl', 'mill-bally', 'G/26-27/00292', '2026-12-01', 'Government', 'brk-sarda', 'Sarda Brothers Gunny Exchange',
           'cust-fci', 'Food Corporation of India (Punjab Region)', 'prod-bt580', 'B-Twill Sacking Bags 580g (50kg Foodgrain)', 0, 'pkg-btwill', 'PK-BTW500', 'B-Twill 500-Bag Iron-Bound Bale',
           'FCI Rabi Procurement Packaging', 'BIS IS 12650 DQA Stamped', '500 Bags / Bale', 500, 'Bales', 0, 145.0, 'M.Ton',
           145.0, 118500, 'M.Ton', 5925, 'Per 100', 118500, 'PCSO linked allocation', '2026-12-30', 1, 'admin')`
      ).run();

      // Seed Proforma Invoices (H/26-27/...)
      tx.prepare(
        `INSERT OR IGNORE INTO proforma_invoices (
          id, company_id, mill_id, prof_inv_no, prof_inv_date, sale_type, sdo_no, pdo_no, pdo_date,
          contract_id, our_contract_no, contract_date, allocation_id, allocation_no, allocation_date,
          customer_id, party_name, is_nafed, party_address, city, state, shipping_address,
          broker_id, broker_name, product_id, quality_name, party_quality_name,
          net_weight_mt, gross_weight_mt, packing_code, packing_name, quantity, qty_uom,
          total_material_value, rate, rate_per_uom, meters, basic_amount, cess_amount, special_amount,
          gst_percent, cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount,
          additional_tax, lorry_hire, fob_value, bank_charges, discount, net_amount,
          manual_do, remarks, authorised_by_ho, created_by
        ) VALUES
          ('prof-1', 'comp-bjcl', 'mill-bally', 'H/26-27/00309', '2026-11-26', 'Local', 'SDO/26-27/114', 'PDO/26-27/088', '2026-11-26',
           'con-2', 'SD/26-27/000002', '2026-07-25', 'alloc-1', 'G/26-27/00290', '2026-11-18',
           'cust-krishi', 'Krishi Agro Commodities Pvt Ltd', 0, 'Plot 42, APMC Market Yard, Vashi', 'Mumbai', 'Maharashtra', 'Navi Mumbai Agro Park',
           'brk-mehta', 'Mehta Commercial Fibre Agency', 'prod-bt580', 'B-Twill Sacking Bags 580g (50kg Foodgrain)', 'B-Twill 580g Foodgrain',
           58.0, 59.04, 'PK-BTW500', 'B-Twill 500-Bag Iron-Bound Bale', 200, 'Bales',
           6873000, 118500, 'M.Ton', 0, 6873000, 0, 0,
           5.0, 0, 0, 0, 0, 5.0, 343650,
           0, 42000, 0, 0, 0, 7258650,
           'No', 'Lorry Pass authorised for Gate 2 loading', 1, 'admin'),
          ('prof-2', 'comp-bjcl', 'mill-bally', 'H/26-27/00310', '2026-12-01', 'Export', 'SDO/26-27/118', 'PDO/26-27/092', '2026-12-01',
           'con-3', 'SD/26-27/000003', '2026-08-12', 'alloc-2', 'G/26-27/00291', '2026-11-24',
           'cust-rotterdam', 'Rotterdam EcoPack Fibre BV', 0, 'Maasvlakte Logistics Park, Gate 7', 'Rotterdam', 'South Holland', 'Kolkata Dock System — Haldia Berth 4',
           'brk-euro', 'Mercantile Euro-Jute Associates', 'prod-hes10', 'Hessian Cloth 10oz / 40" Export Prime', 'Hessian 10oz/40" HC-Free',
           52.0, 52.85, 'PK-HES2000', 'Hessian 2000-Yard Hydraulic Bale', 100, 'Rolls',
           6968000, 134000, 'M.Ton', 91440, 6968000, 0, 0,
           0, 0, 0, 0, 0, 0, 0,
           0, 0, 6968000, 0, 0, 6968000,
           'No', 'Export LUT container loading instruction', 1, 'admin')`
      ).run();

      // Seed IW & Container Rent Entries
      tx.prepare(
        `INSERT OR IGNORE INTO iw_entries (
          id, company_id, mill_id, invoice_id, inv_no, inv_date, no_of_bales, debit_note_no, iw_no, container_no,
          iw_tax_inv1, iw_tax_date, iw_value, container_inv_no, container_inv_date, container_value, cont_reverse
        ) VALUES
          ('iw-1', 'comp-bjcl', 'mill-bally', 'inv-5', 'INV/26-27/000005', '2026-10-20', 48, 'DN/2026/0782', 'SHM26021044', 'CXNU1115263',
           'IW/26-27/041', '2026-10-22', 24500, 'CR/26-27/011', '2026-10-24', 8200, 0),
          ('iw-2', 'comp-bjcl', 'mill-bally', 'inv-5', 'INV/26-27/000005', '2026-10-20', 48, 'DN/2026/0783', 'SHM26021044', 'CXNU1535179',
           'IW/26-27/042', '2026-10-22', 24500, 'CR/26-27/012', '2026-10-24', 8200, 0),
          ('iw-3', 'comp-bjcl', 'mill-bally', 'inv-6', 'INV/26-27/000006', '2026-11-12', 65, 'DN/2026/0791', 'SHM26021970', 'CXNU1982578',
           '', '', 0, '', '', 0, 0)`
      ).run();

      // Seed Freight Entries
      tx.prepare(
        `INSERT OR IGNORE INTO freight_entries (
          id, company_id, iw_no, iw_tax_invoice_no, iw_tax_invoice_date, no_of_cont,
          total_value, total_cgst, total_sgst, total_reverse_value, lines_json
        ) VALUES
          ('frt-1', 'comp-bjcl', 'SHM26021044', 'IW/26-27/041', '2026-10-22', 2,
           49000, 4410, 4410, 0,
           '[{"hsn":"996511","desc":"Container Haulage Bally Mill to Haldia Port","tax_pct":18,"fix":0,"value":36000,"cgst":3240,"sgst":3240,"reverse":"No","reverse_value":0},{"hsn":"996719","desc":"Terminal Handling & THC","tax_pct":18,"fix":0,"value":13000,"cgst":1170,"sgst":1170,"reverse":"No","reverse_value":0}]')`
      ).run();

      // Seed JC TDS (GSTR 7) Entries
      tx.prepare(
        `INSERT OR IGNORE INTO jc_tds_entries (
          id, company_id, group_name, group_code, gstn_no, tds_year, tds_month, last_date_of_month,
          taxable_value, tds_cgst, tds_sgst, tds_igst, total_amount
        ) VALUES
          ('jctds-1', 'comp-bjcl', 'Food Corporation of India (Punjab)', 'GRP-FCI', '03AAACF0365N1Z2', 2026, 10, '2026-10-31',
           6976190, 0, 0, 139523.80, 139523.80),
          ('jctds-2', 'comp-bjcl', 'PUNSUP Chandigarh', 'GRP-PUNSUP', '03AAACP7841E1Z9', 2026, 11, '2026-11-30',
           12774667, 0, 0, 255493.34, 255493.34)`
      ).run();

      // Seed Export ARN No Entries
      tx.prepare(
        `INSERT OR IGNORE INTO export_arn_entries (id, company_id, arn_no, effective_date, status)
         VALUES
          ('arn-1', 'comp-bjcl', 'AD1903250146247', '2025-03-12', 'Active'),
          ('arn-2', 'comp-bjcl', 'AD190326009213D', '2026-03-11', 'Active')`
      ).run();

      // Seed Pack Stock Entries
      tx.prepare(
        `INSERT OR IGNORE INTO pack_stock_entries (
          id, company_id, stock_date, quality_group, product_id, quality_name, packing_code, packing_name,
          unit_qty, unit_uom, gross_weight_mt, pack_sheet_weight_mt, quantity_myp, qty_myp_uom
        ) VALUES
          ('pkst-1', 'comp-bjcl', '2026-11-30', 'Sacking', 'prod-bt580', 'B-Twill Sacking Bags 580g (50kg Foodgrain)', 'PK-BTW500', 'B-Twill 500-Bag Iron-Bound Bale',
           185, 'Bales', 54.48, 0.83, 53.65, 'M.Ton'),
          ('pkst-2', 'comp-bjcl', '2026-11-30', 'Hessian', 'prod-hes10', 'Hessian Cloth 10oz / 40" Export Prime', 'PK-HES2000', 'Hessian 2000-Yard Hydraulic Bale',
           92, 'Rolls', 48.62, 0.78, 47.84, 'M.Ton')`
      ).run();
    });
  }

  // Idempotent Unit Master seed (only when empty so user edits/deactivations persist across restarts)
  const unitMasterCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM unit_master`).get() as { cnt: number }).cnt;
  if (unitMasterCount === 0) {
    runInTransaction((tx) => {
      tx.prepare(
        `INSERT OR IGNORE INTO unit_master (id, code, name, unit_type, category, base_factor_kg, sort_order, status)
         VALUES
          ('um-pcs', 'PCS', 'Pieces', 'Measurement', 'Count', NULL, 1, 'Active'),
          ('um-yds', 'YDS', 'Yards', 'Measurement', 'Length', NULL, 2, 'Active'),
          ('um-kg', 'KG', 'Kg', 'Measurement', 'Weight', 1, 3, 'Active'),
          ('um-mtr', 'MTR', 'Meter', 'Measurement', 'Length', NULL, 4, 'Active'),
          ('um-mt', 'MT', 'Metric Tonne', 'Measurement', 'Weight', 1000, 5, 'Active'),
          ('um-qtl', 'QTL', 'Quintal', 'Measurement', 'Weight', 100, 6, 'Active'),
          ('um-piece', 'PIECE', 'Piece', 'Physical Packing', 'Packaging', NULL, 10, 'Active'),
          ('um-bales', 'BALES', 'Bales', 'Physical Packing', 'Packaging', NULL, 11, 'Active'),
          ('um-truss', 'TRUSS', 'Truss', 'Physical Packing', 'Packaging', NULL, 12, 'Active'),
          ('um-rolls', 'ROLLS', 'Rolls', 'Physical Packing', 'Packaging', NULL, 13, 'Active')`
      ).run();
    });
  }

  // One-time UOM Master v2 reconciliation for pre-existing databases (preserves subsequent user edits/deactivations)
  const uomV2Setting = db
    .prepare(`SELECT value FROM application_settings WHERE key = 'uom_v2_reconciled'`)
    .get() as { value: string } | undefined;
  if (!uomV2Setting) {
    runInTransaction((tx) => {
      tx.prepare(`UPDATE units_of_measure SET name = 'Pieces', unit_type = 'Measurement', sort_order = 1 WHERE id = 'uom-pcs' AND name IN ('Pieces / Bags', 'Pieces')`).run();
      tx.prepare(`UPDATE units_of_measure SET name = 'Kg', unit_type = 'Measurement', sort_order = 3 WHERE id = 'uom-kg' AND name IN ('Kilogram', 'Kg')`).run();
      tx.prepare(`UPDATE units_of_measure SET name = 'Meter', unit_type = 'Measurement', sort_order = 4 WHERE id = 'uom-mtr' AND name IN ('Metre / Yard', 'Meter')`).run();
      tx.prepare(`UPDATE units_of_measure SET unit_type = 'Measurement', sort_order = 5 WHERE id = 'uom-mt'`).run();
      tx.prepare(`UPDATE units_of_measure SET unit_type = 'Measurement', sort_order = 6 WHERE id = 'uom-qtl'`).run();
      tx.prepare(`UPDATE units_of_measure SET name = 'Bales', unit_type = 'Physical Packing', sort_order = 11 WHERE id = 'uom-bale' AND name LIKE '%Bale%'`).run();
      tx.prepare(`UPDATE units_of_measure SET name = 'Rolls', unit_type = 'Physical Packing', sort_order = 13 WHERE id = 'uom-roll' AND name LIKE '%Roll%'`).run();
      tx.prepare(`UPDATE units_of_measure SET name = 'Bundle', unit_type = 'Physical Packing', sort_order = 14 WHERE id = 'uom-bdl' AND name LIKE '%Bundle%'`).run();
      tx.prepare(`UPDATE units_of_measure SET unit_type = 'Physical Packing', sort_order = 15 WHERE id = 'uom-cone'`).run();
      tx.prepare(`INSERT OR IGNORE INTO units_of_measure (id, code, name, unit_type, category, base_factor_kg, is_product_specific, sort_order, status) VALUES ('uom-yds', 'YDS', 'Yards', 'Measurement', 'Length', NULL, 1, 2, 'Active')`).run();
      tx.prepare(`INSERT OR IGNORE INTO units_of_measure (id, code, name, unit_type, category, base_factor_kg, is_product_specific, sort_order, status) VALUES ('uom-pkpcs', 'PK-PCS', 'Piece', 'Physical Packing', 'Packaging', NULL, 1, 10, 'Active')`).run();
      tx.prepare(`INSERT OR IGNORE INTO units_of_measure (id, code, name, unit_type, category, base_factor_kg, is_product_specific, sort_order, status) VALUES ('uom-truss', 'TRUSS', 'Truss', 'Physical Packing', 'Packaging', NULL, 1, 12, 'Active')`).run();
      tx.prepare(
        `INSERT OR REPLACE INTO application_settings (key, value, category, description, updated_by)
         VALUES ('uom_v2_reconciled', '1', 'system', 'Units & UOM Master v2 reconciled with Pieces, Yards, Kg, Meter', 'system')`
      ).run();
    });
  }

  // One-time Buyer Quality Master v1 reconciliation for pre-existing databases
  const bqSetting = db
    .prepare(`SELECT value FROM application_settings WHERE key = 'buyer_quality_v1_reconciled'`)
    .get() as { value: string } | undefined;
  if (!bqSetting) {
    const buyerQualities: Array<[string, string, string, string, string | null, string | null, string, string, number, string, number, number]> = [
      ['bq-123', '123', "TYPE 'A' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG", 'Sacking', 'grd-bt580', 'spec-bt580', 'MT', 'BALE', 290, '63051040', 5.0, 118500],
      ['bq-124', '124', "TYPE 'B'- B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG", 'Sacking', 'grd-bt580', 'spec-bt580', 'MT', 'BALE', 290, '63051040', 5.0, 118500],
      ['bq-152', '152', '8 lbs.  X  1 Ply', 'Jute Yarn', 'grd-cb8', 'spec-y8p1', 'MT', 'BALE', 350, '53071010', 5.0, 141000],
      ['bq-178', '178', '94 cms X 57.15 cms - 580gms/bag', 'Sacking', 'grd-bt580', 'spec-bt580', 'MT', 'BALE', 290, '63051040', 5.0, 118500],
      ['bq-223', '223', '36 lbs.  X  1 Ply', 'Jute Yarn', 'grd-cb8', null, 'MT', 'BALE', 350, '53071010', 5.0, 126000],
      ['bq-248', '248', 'Dwo-96.52 CMS - 94  X  51 - 427.487gms/mtr - 442.9GSM', 'Hessian', 'grd-h1040', 'spec-h1040', 'MT', 'ROLL', 500, '53101013', 5.0, 134000],
      ['bq-322', '322', 'Damage Hessian Cloth', 'Jute Waste & By-Product', 'grd-cad', null, 'MT', 'ROLL', 400, '53039090', 5.0, 42000],
      ['bq-385', '385', 'Non Woven Felt (Dark Grey) 6 ft width and 45 mt length', 'Diversified Jute', null, null, 'MT', 'ROLL', 200, '56021000', 5.0, 95000],
      ['bq-455', '455', 'Jute Cutting', 'Raw Jute', 'grd-td4', null, 'MT', 'BALE', 180, '53031010', 0.0, 52000],
      ['bq-493', '493', 'Dwo 76.2 CMS - 85  X  47 - 337.49gms/mtr - 442.9GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 134000],
      ['bq-495', '495', 'Dwo 86.36 CMS - 94 X 51 - 382.488 gms/mtr - 442.9GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 134000],
      ['bq-505', '505', '111.76 cms X 67.31cms - 1134gms/bag', 'Sacking', 'grd-bt580', 'spec-bt665', 'MT', 'BALE', 567, '63051040', 5.0, 115200],
      ['bq-580', '580', 'HESSIAN FABRIC 150"-8 OZS/36"-14X12 (381 CMS-55X47-1032.51gms/mtr-271GSM)', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 520, '53101013', 5.0, 136000],
      ['bq-1259', '1259', '129.54 CMS - 51  X  51 - 336.8gms/mtr - 260GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 134000],
      ['bq-1274', '1274', '127 CMS - 48  X  36 - 301gms/mtr - 237GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 132000],
      ['bq-1561', '1561', '129.54 CMS - 59  X  55 - 375.67gms/mtr - 290GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 135000],
      ['bq-1619', '1619', '129.54 cms X 114.3cms - 900gms/bag', 'Sacking', 'grd-bt580', null, 'MT', 'BALE', 450, '63051040', 5.0, 116500],
      ['bq-1646', '1646', '248.92 CMS - 8  X  8 - 112.014gms/mtr - 45GSM', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 400, '53101013', 5.0, 146500],
      ['bq-1714', '1714', '216 CMS - 59  X  55 - 732.23', 'Hessian', 'grd-h1040', null, 'MT', 'ROLL', 500, '53101013', 5.0, 138000],
    ];
    runInTransaction((tx) => {
      tx.prepare(
        `UPDATE products SET status = 'Inactive'
         WHERE id IN ('prod-bt580','prod-bt665','prod-hes10','prod-hes75','prod-yrn8','prod-yrn12','prod-raw4','prod-waste')`
      ).run();
      const findProductByCode = tx.prepare(`SELECT id FROM products WHERE code = ?`);
      const updateProductByCode = tx.prepare(
        `UPDATE products SET name = ?, category = ?, grade_id = ?, spec_id = ?, primary_uom = ?, secondary_uom = ?,
                             kg_per_secondary_unit = ?, hsn_code = ?, gst_rate_pct = ?, standard_rate_inr = ?, status = 'Active'
         WHERE id = ?`
      );
      const upsertBq = tx.prepare(
        `INSERT INTO products (id, company_id, code, name, category, grade_id, spec_id, primary_uom, secondary_uom, kg_per_secondary_unit, hsn_code, gst_rate_pct, standard_rate_inr, status)
         VALUES (?, 'comp-bjcl', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
         ON CONFLICT(id) DO UPDATE SET
           code = excluded.code,
           name = excluded.name,
           category = excluded.category,
           grade_id = excluded.grade_id,
           spec_id = excluded.spec_id,
           primary_uom = excluded.primary_uom,
           secondary_uom = excluded.secondary_uom,
           kg_per_secondary_unit = excluded.kg_per_secondary_unit,
           hsn_code = excluded.hsn_code,
           gst_rate_pct = excluded.gst_rate_pct,
           standard_rate_inr = excluded.standard_rate_inr,
           status = 'Active'`
      );
      for (const row of buyerQualities) {
        const existingCode = findProductByCode.get(row[1]) as { id: string } | undefined;
        if (existingCode && existingCode.id !== row[0]) {
          updateProductByCode.run(row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10], row[11], existingCode.id);
        } else {
          upsertBq.run(...row);
        }
      }
      tx.prepare(
        `INSERT OR REPLACE INTO application_settings (key, value, category, description, updated_by)
         VALUES ('buyer_quality_v1_reconciled', '1', 'system', 'Buyer Quality Master reconciled with 19 approved buyer quality IDs', 'system')`
      ).run();
    });
  }


  // Provision default Super Administrator (Admin / Admin@1234, overrideable via VELORA_ADMIN_PASSWORD)
  const adminPass = (process.env.VELORA_ADMIN_PASSWORD || 'Admin@1234').trim();
  const existingAdmin = db
    .prepare(`SELECT id FROM users WHERE role_id = 'role-super-admin' LIMIT 1`)
    .get() as { id: string } | undefined;

  if (!existingAdmin) {
    const { hash, salt } = hashPassword(adminPass);
    const adminId = 'usr-super-admin';
    db.prepare(
      `INSERT INTO users (
        id, employee_code, full_name, username, email, mobile, designation,
        department_id, default_company_id, default_mill_id, role_id,
        password_hash, password_salt, status
      ) VALUES (?, 'EMP-0001', 'Administrator', 'admin', 'admin@ballyjute.com', '+91-33-2654-1900', 'System Administrator',
        'dept-sales', 'comp-bjcl', 'mill-bally', 'role-super-admin', ?, ?, 'Active')`
    ).run(adminId, hash, salt);
    db.prepare(`INSERT OR IGNORE INTO user_company_access (user_id, company_id) SELECT ?, id FROM companies`).run(adminId);
    db.prepare(`INSERT OR IGNORE INTO user_mill_access (user_id, mill_id) SELECT ?, id FROM mills`).run(adminId);
  } else if (process.env.VELORA_ADMIN_PASSWORD) {
    const { hash, salt } = hashPassword(adminPass);
    db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?`).run(
      hash,
      salt,
      existingAdmin.id
    );
  }
}

export const DUMMY_DATA_TABLES = [
  'audit_logs',
  'login_attempts',
  'permission_change_logs',
  'password_reset_tokens',
  'backup_history',
  'saved_reports',
  'notifications',
  'approval_requests',
  'documents',
  'sales_returns',
  'customer_complaints',
  'sales_budgets',
  'sales_targets',
  'broker_commission_accruals',
  'brokerage_rules',
  'contract_cost_sheets',
  'credit_debit_notes',
  'customer_receipts',
  'iw_entries',
  'freight_entries',
  'jc_tds_entries',
  'export_arn_entries',
  'pack_stock_entries',
  'proforma_invoices',
  'sales_allocations',
  'sales_invoices',
  'weighbridge_records',
  'gate_passes',
  'bales',
  'pdlsc_certificates',
  'dispatches',
  'delivery_schedules',
  'delivery_orders',
  'export_orders',
  'quality_claims',
  'laboratory_tests',
  'quality_inspections',
  'stock_transfers',
  'stock_reservations',
  'inventory_batches',
  'material_requirements',
  'production_capacity',
  'production_plans',
  'government_orders',
  'sales_orders',
  'contract_mill_allocations',
  'contract_rate_adjustments',
  'contract_amendments',
  'sales_contracts',
  'price_negotiations',
  'quotations',
  'rfqs',
  'enquiries',
  'opportunities',
  'leads',
  'product_samples',
  'customer_communications',
  'tenders',
  'market_rates',
  'market_intelligence',
  'discount_rules',
  'vehicles',
  'transporters',
  'brokers',
  'customers',
  'godowns',
  'warehouses',
  'territories',
] as const;

export function purgeDummyData(): Record<string, number> {
  const db = getDb();
  const existingTables = new Set(
    (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as Array<{ name: string }>).map(
      (r) => r.name
    )
  );
  const deletedCounts: Record<string, number> = {};

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const table of DUMMY_DATA_TABLES) {
      if (!existingTables.has(table)) continue;
      const res = db.prepare(`DELETE FROM "${table}"`).run();
      if (res.changes > 0) {
        deletedCounts[table] = Number(res.changes);
      }
    }

    if (existingTables.has('products')) {
      const res = db
        .prepare(
          `DELETE FROM products WHERE id IN ('prod-bt580','prod-bt665','prod-hes10','prod-hes75','prod-yrn8','prod-yrn12','prod-raw4','prod-waste')`
        )
        .run();
      if (res.changes > 0) {
        deletedCounts.products_sample_skus = Number(res.changes);
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }

  return deletedCounts;
}
