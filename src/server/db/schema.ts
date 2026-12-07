import { invoiceDispatchFields } from '../../shared/proformaDetails.ts';
import { getDb } from './connection.ts';

export function initializeSchema(): void {
  const db = getDb();

  db.exec(`
    -- =========================================================================
    -- 8.1 SECURITY & ADMINISTRATION
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      legal_name TEXT NOT NULL,
      gstin TEXT,
      pan TEXT,
      cin TEXT,
      state TEXT NOT NULL DEFAULT 'West Bengal',
      city TEXT NOT NULL DEFAULT 'Kolkata',
      address TEXT,
      base_currency TEXT NOT NULL DEFAULT 'INR',
      email TEXT,
      phone TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mills (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'West Bengal',
      installed_spindles INTEGER NOT NULL DEFAULT 0,
      installed_looms INTEGER NOT NULL DEFAULT 0,
      daily_capacity_mt REAL NOT NULL DEFAULT 0,
      mill_head TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      head_name TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS financial_years (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      is_system INTEGER NOT NULL DEFAULT 0,
      is_admin INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      employee_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      mobile TEXT,
      designation TEXT,
      department_id TEXT REFERENCES departments(id),
      default_company_id TEXT REFERENCES companies(id),
      default_mill_id TEXT REFERENCES mills(id),
      role_id TEXT NOT NULL REFERENCES roles(id),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret TEXT,
      failed_login_count INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      account_expires_at TEXT,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'Locked')),
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS modules (
      code TEXT PRIMARY KEY,
      parent_code TEXT,
      name TEXT NOT NULL,
      route TEXT,
      section_label TEXT,
      is_admin_only INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      id TEXT PRIMARY KEY,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      module_code TEXT NOT NULL REFERENCES modules(code) ON DELETE CASCADE,
      action TEXT NOT NULL,
      granted INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(role_id, module_code, action)
    );

    CREATE TABLE IF NOT EXISTS user_permissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      module_code TEXT NOT NULL REFERENCES modules(code) ON DELETE CASCADE,
      action TEXT NOT NULL,
      effect TEXT NOT NULL CHECK (effect IN ('allow', 'deny')),
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, module_code, action)
    );

    CREATE TABLE IF NOT EXISTS permission_change_logs (
      id TEXT PRIMARY KEY,
      target_type TEXT NOT NULL CHECK (target_type IN ('role', 'user')),
      target_id TEXT NOT NULL,
      target_name TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_company_access (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, company_id)
    );

    CREATE TABLE IF NOT EXISTS user_mill_access (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mill_id TEXT NOT NULL REFERENCES mills(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, mill_id)
    );

    CREATE TABLE IF NOT EXISTS user_data_scopes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scope_type TEXT NOT NULL CHECK (scope_type IN ('territory', 'customer', 'broker', 'product_category', 'department', 'owner_only')),
      scope_value TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      ip_address TEXT,
      user_agent TEXT,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      id TEXT PRIMARY KEY,
      username_or_email TEXT NOT NULL,
      user_id TEXT REFERENCES users(id),
      ip_address TEXT,
      success INTEGER NOT NULL DEFAULT 0,
      failure_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reset_token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      username TEXT,
      action TEXT NOT NULL,
      module_code TEXT NOT NULL,
      record_id TEXT,
      document_number TEXT,
      company_id TEXT,
      mill_id TEXT,
      previous_value TEXT,
      new_value TEXT,
      ip_address TEXT,
      request_id TEXT,
      result TEXT NOT NULL DEFAULT 'SUCCESS',
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'light',
      number_format TEXT NOT NULL DEFAULT 'standard',
      dashboard_widgets TEXT,
      table_configs TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS application_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      description TEXT,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backup_history (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      target_database TEXT NOT NULL DEFAULT 'sale',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      backup_type TEXT NOT NULL DEFAULT 'Manual',
      integrity_status TEXT NOT NULL DEFAULT 'Verified',
      triggered_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Completed',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.2 ORGANISATION & MASTER DATA
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS territories (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      region TEXT NOT NULL,
      state TEXT,
      country TEXT NOT NULL DEFAULT 'India',
      manager_name TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS units_of_measure (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      unit_type TEXT NOT NULL DEFAULT 'Measurement' CHECK (unit_type IN ('Measurement', 'Physical Packing')),
      category TEXT NOT NULL CHECK (category IN ('Weight', 'Count', 'Length', 'Packaging')),
      base_factor_kg REAL,
      is_product_specific INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS unit_master (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      unit_type TEXT NOT NULL DEFAULT 'Measurement' CHECK (unit_type IN ('Measurement', 'Physical Packing')),
      category TEXT NOT NULL DEFAULT 'Count' CHECK (category IN ('Weight', 'Count', 'Length', 'Packaging')),
      base_factor_kg REAL,
      sort_order INTEGER NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS packaging_types (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      standard_bale_weight_kg REAL NOT NULL DEFAULT 0,
      pieces_per_bale INTEGER NOT NULL DEFAULT 0,
      strapping_spec TEXT,
      moisture_allowance_pct REAL NOT NULL DEFAULT 14.0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS product_grades (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      bis_standard TEXT,
      moisture_max_pct REAL NOT NULL DEFAULT 16.0,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS product_specifications (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      gsm REAL,
      yarn_count TEXT,
      ply INTEGER,
      width_inch REAL,
      length_inch REAL,
      standard_weight_g REAL,
      weight_tolerance_pct REAL NOT NULL DEFAULT 2.0,
      porter_shot TEXT,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Jute Yarn', 'Hessian', 'Sacking', 'Raw Jute', 'Jute Waste & By-Product', 'Diversified Jute')),
      grade_id TEXT REFERENCES product_grades(id),
      spec_id TEXT REFERENCES product_specifications(id),
      primary_uom TEXT NOT NULL DEFAULT 'MT',
      secondary_uom TEXT DEFAULT 'BALE',
      kg_per_secondary_unit REAL NOT NULL DEFAULT 500,
      hsn_code TEXT NOT NULL DEFAULT '53101013',
      gst_rate_pct REAL NOT NULL DEFAULT 5.0,
      standard_rate_inr REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_terms (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      credit_days INTEGER NOT NULL DEFAULT 0,
      advance_pct REAL NOT NULL DEFAULT 0,
      lc_required INTEGER NOT NULL DEFAULT 0,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS commercial_terms (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      incoterm TEXT,
      freight_responsibility TEXT NOT NULL DEFAULT 'Buyer',
      insurance_responsibility TEXT NOT NULL DEFAULT 'Buyer',
      description TEXT,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS price_conditions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      condition_type TEXT NOT NULL CHECK (condition_type IN ('Base Rate', 'Freight', 'Discount', 'Tax', 'Premium', 'Rebate')),
      calculation_method TEXT NOT NULL CHECK (calculation_method IN ('Percentage', 'Per MT', 'Per Bale', 'Fixed')),
      default_value REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS currencies (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      exchange_rate_to_inr REAL NOT NULL DEFAULT 1.0,
      effective_date TEXT NOT NULL DEFAULT (date('now')),
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      segment TEXT NOT NULL CHECK (segment IN ('Domestic', 'Export', 'Government', 'Intercompany')),
      gstin TEXT,
      pan TEXT,
      kyc_status TEXT NOT NULL DEFAULT 'Verified',
      territory_id TEXT REFERENCES territories(id),
      city TEXT,
      state TEXT NOT NULL DEFAULT 'West Bengal',
      country TEXT NOT NULL DEFAULT 'India',
      contact_person TEXT,
      email TEXT,
      phone TEXT,
      payment_term_id TEXT REFERENCES payment_terms(id),
      credit_limit_inr REAL NOT NULL DEFAULT 0,
      credit_exposure_inr REAL NOT NULL DEFAULT 0,
      is_credit_blocked INTEGER NOT NULL DEFAULT 0,
      sales_executive TEXT,
      retained_from_prior_fy INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS brokers (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      territory_id TEXT REFERENCES territories(id),
      gstin TEXT,
      pan TEXT,
      contact_person TEXT,
      email TEXT,
      phone TEXT,
      commission_basis TEXT NOT NULL DEFAULT 'Percentage' CHECK (commission_basis IN ('Percentage', 'Per MT', 'Per Bale', 'Per Piece', 'Fixed')),
      commission_rate REAL NOT NULL DEFAULT 0.75,
      settlement_trigger TEXT NOT NULL DEFAULT 'Invoice Posting',
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS document_number_sequences (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      doc_type TEXT NOT NULL,
      prefix TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      last_number INTEGER NOT NULL DEFAULT 0,
      UNIQUE(company_id, doc_type, financial_year)
    );

    -- =========================================================================
    -- 8.3 EXECUTIVE PLANNING, MARKET INTELLIGENCE & CRM
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS sales_budgets (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      financial_year_id TEXT REFERENCES financial_years(id),
      document_number TEXT NOT NULL UNIQUE,
      period_type TEXT NOT NULL CHECK (period_type IN ('Annual', 'Quarterly', 'Monthly')),
      period_label TEXT NOT NULL,
      product_category TEXT NOT NULL,
      budget_qty_mt REAL NOT NULL DEFAULT 0,
      budget_value_inr REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Approved',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sales_targets (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      financial_year_id TEXT REFERENCES financial_years(id),
      document_number TEXT NOT NULL UNIQUE,
      target_dimension TEXT NOT NULL CHECK (target_dimension IN ('Mill', 'Product', 'Employee', 'Broker')),
      dimension_name TEXT NOT NULL,
      period_label TEXT NOT NULL,
      target_qty_mt REAL NOT NULL DEFAULT 0,
      target_value_inr REAL NOT NULL DEFAULT 0,
      achieved_qty_mt REAL NOT NULL DEFAULT 0,
      achieved_value_inr REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS market_intelligence (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      record_date TEXT NOT NULL,
      product_category TEXT NOT NULL,
      grade_name TEXT NOT NULL,
      competitor_name TEXT NOT NULL,
      market_hub TEXT NOT NULL DEFAULT 'Kolkata IJMA',
      competitor_rate_inr REAL NOT NULL,
      velora_rate_inr REAL NOT NULL,
      trend TEXT NOT NULL CHECK (trend IN ('Bullish', 'Stable', 'Bearish')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      company_name TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      segment TEXT NOT NULL DEFAULT 'Domestic',
      source TEXT NOT NULL DEFAULT 'Direct Trade',
      product_interest TEXT NOT NULL,
      estimated_qty_mt REAL NOT NULL DEFAULT 0,
      estimated_value_inr REAL NOT NULL DEFAULT 0,
      assigned_to TEXT,
      status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Contacted', 'Qualified', 'Converted', 'Lost')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS opportunities (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      lead_id TEXT REFERENCES leads(id),
      customer_id TEXT REFERENCES customers(id),
      title TEXT NOT NULL,
      product_id TEXT REFERENCES products(id),
      stage TEXT NOT NULL DEFAULT 'Qualification' CHECK (stage IN ('Qualification', 'Specification', 'Quotation', 'Negotiation', 'Closed Won', 'Closed Lost')),
      probability_pct REAL NOT NULL DEFAULT 40,
      expected_qty_mt REAL NOT NULL DEFAULT 0,
      expected_value_inr REAL NOT NULL DEFAULT 0,
      expected_close_date TEXT,
      owner_name TEXT,
      status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      enquiry_date TEXT NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      broker_id TEXT REFERENCES brokers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      quantity_mt REAL NOT NULL,
      target_rate_inr REAL,
      delivery_timeline TEXT,
      converted_to_quote INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Quoted', 'Converted', 'Closed', 'Cancelled')),
      remarks TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rfqs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      enquiry_id TEXT REFERENCES enquiries(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      rfq_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      requested_qty_mt REAL NOT NULL,
      specification_notes TEXT,
      status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Evaluated', 'Quoted', 'Closed', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quotations (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      revision_no INTEGER NOT NULL DEFAULT 1,
      enquiry_id TEXT REFERENCES enquiries(id),
      rfq_id TEXT REFERENCES rfqs(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      broker_id TEXT REFERENCES brokers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      quote_date TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      quantity_mt REAL NOT NULL,
      rate_per_mt REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      exchange_rate REAL NOT NULL DEFAULT 1.0,
      discount_pct REAL NOT NULL DEFAULT 0,
      freight_per_mt REAL NOT NULL DEFAULT 0,
      net_value_inr REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Submitted', 'Sent', 'Negotiating', 'Converted', 'Expired', 'Rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS price_negotiations (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      quotation_id TEXT NOT NULL REFERENCES quotations(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      round_no INTEGER NOT NULL DEFAULT 1,
      negotiation_date TEXT NOT NULL,
      offered_rate_inr REAL NOT NULL,
      customer_counter_rate_inr REAL NOT NULL,
      agreed_rate_inr REAL,
      negotiated_by TEXT,
      status TEXT NOT NULL DEFAULT 'In Progress' CHECK (status IN ('In Progress', 'Agreed', 'Rejected')),
      remarks TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_samples (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      dispatch_date TEXT NOT NULL,
      sample_qty_kg REAL NOT NULL DEFAULT 5,
      courier_ref TEXT,
      lab_report_ref TEXT,
      customer_feedback TEXT,
      status TEXT NOT NULL DEFAULT 'Dispatched' CHECK (status IN ('Prepared', 'Dispatched', 'Testing', 'Approved', 'Rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_communications (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      comm_date TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('Email', 'Phone Call', 'Meeting', 'Trade Fair', 'Letter')),
      subject TEXT NOT NULL,
      summary TEXT NOT NULL,
      owner_name TEXT,
      follow_up_date TEXT,
      status TEXT NOT NULL DEFAULT 'Logged',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tenders (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      tender_ref TEXT NOT NULL,
      issuing_authority TEXT NOT NULL,
      tender_type TEXT NOT NULL CHECK (tender_type IN ('Government', 'Private', 'Export Institutional')),
      product_id TEXT REFERENCES products(id),
      submission_date TEXT NOT NULL,
      tender_qty_mt REAL NOT NULL,
      bid_rate_inr REAL NOT NULL,
      emd_amount_inr REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Draft', 'Submitted', 'Under Evaluation', 'Awarded', 'Lost', 'Cancelled')),
      remarks TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.4 PRICING & CONTRACTS & SALES ORDERS
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS market_rates (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      rate_date TEXT NOT NULL,
      product_id TEXT NOT NULL REFERENCES products(id),
      grade_id TEXT REFERENCES product_grades(id),
      market_name TEXT NOT NULL DEFAULT 'Kolkata Jute Exchange',
      rate_per_mt_inr REAL NOT NULL,
      previous_rate_inr REAL NOT NULL,
      change_pct REAL NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'IJMA Daily Bulletin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discount_rules (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      rule_type TEXT NOT NULL CHECK (rule_type IN ('Trade Discount', 'Volume Rebate', 'Prompt Payment', 'Export Incentive')),
      min_qty_mt REAL NOT NULL DEFAULT 0,
      discount_pct REAL NOT NULL DEFAULT 0,
      valid_from TEXT NOT NULL,
      valid_to TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sales_contracts (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      financial_year_id TEXT REFERENCES financial_years(id),
      document_number TEXT NOT NULL UNIQUE,
      external_ref TEXT,
      quotation_id TEXT REFERENCES quotations(id),
      contract_date TEXT NOT NULL,
      valid_from TEXT NOT NULL,
      valid_to TEXT NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      broker_id TEXT REFERENCES brokers(id),
      sales_executive TEXT NOT NULL,
      contract_type TEXT NOT NULL CHECK (contract_type IN ('Domestic', 'Export', 'Government', 'Intercompany')),
      product_id TEXT NOT NULL REFERENCES products(id),
      grade_id TEXT REFERENCES product_grades(id),
      original_qty_mt REAL NOT NULL,
      amended_qty_mt REAL NOT NULL DEFAULT 0,
      cancelled_qty_mt REAL NOT NULL DEFAULT 0,
      net_contract_qty_mt REAL NOT NULL,
      delivered_qty_mt REAL NOT NULL DEFAULT 0,
      pending_qty_mt REAL NOT NULL,
      uom TEXT NOT NULL DEFAULT 'MT',
      rate_per_mt REAL NOT NULL,
      benchmark_rate_inr REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'INR',
      exchange_rate REAL NOT NULL DEFAULT 1.0,
      discount_pct REAL NOT NULL DEFAULT 0,
      freight_per_mt REAL NOT NULL DEFAULT 0,
      tax_pct REAL NOT NULL DEFAULT 5.0,
      total_value_inr REAL NOT NULL,
      payment_term_id TEXT REFERENCES payment_terms(id),
      commercial_term_id TEXT REFERENCES commercial_terms(id),
      delivery_location TEXT,
      qty_tolerance_pct REAL NOT NULL DEFAULT 5.0,
      quality_tolerance_notes TEXT,
      brokerage_rate REAL NOT NULL DEFAULT 0.75,
      brokerage_basis TEXT NOT NULL DEFAULT 'Percentage',
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Submitted', 'Pending Approval', 'Approved', 'Active', 'On Hold', 'Partially Completed', 'Completed', 'Cancelled', 'Closed', 'Expired', 'Rejected')),
      version INTEGER NOT NULL DEFAULT 1,
      remarks TEXT,
      created_by TEXT,
      approved_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contract_amendments (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      contract_id TEXT NOT NULL REFERENCES sales_contracts(id),
      amendment_no INTEGER NOT NULL DEFAULT 1,
      amendment_date TEXT NOT NULL,
      previous_qty_mt REAL NOT NULL,
      new_qty_mt REAL NOT NULL,
      previous_rate REAL NOT NULL,
      new_rate REAL NOT NULL,
      previous_valid_to TEXT,
      new_valid_to TEXT,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Approval' CHECK (status IN ('Draft', 'Pending Approval', 'Approved', 'Rejected')),
      created_by TEXT,
      approved_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contract_rate_adjustments (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      contract_id TEXT NOT NULL REFERENCES sales_contracts(id),
      adjustment_date TEXT NOT NULL,
      original_rate_inr REAL NOT NULL,
      revised_rate_inr REAL NOT NULL,
      applicable_qty_mt REAL NOT NULL,
      difference_value_inr REAL NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Approval',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contract_mill_allocations (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      contract_id TEXT NOT NULL REFERENCES sales_contracts(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      allocated_qty_mt REAL NOT NULL,
      produced_qty_mt REAL NOT NULL DEFAULT 0,
      dispatched_qty_mt REAL NOT NULL DEFAULT 0,
      target_completion_date TEXT,
      status TEXT NOT NULL DEFAULT 'Allocated',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sales_orders (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      financial_year_id TEXT REFERENCES financial_years(id),
      document_number TEXT NOT NULL UNIQUE,
      order_type TEXT NOT NULL DEFAULT 'Contract Release' CHECK (order_type IN ('Contract Release', 'Direct Order', 'Export Order', 'Government Release')),
      contract_id TEXT REFERENCES sales_contracts(id),
      order_date TEXT NOT NULL,
      requested_delivery_date TEXT NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      broker_id TEXT REFERENCES brokers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      ordered_qty_mt REAL NOT NULL,
      delivered_qty_mt REAL NOT NULL DEFAULT 0,
      open_qty_mt REAL NOT NULL,
      secondary_qty REAL NOT NULL DEFAULT 0,
      secondary_uom TEXT DEFAULT 'BALE',
      rate_per_mt REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      exchange_rate REAL NOT NULL DEFAULT 1.0,
      order_value_inr REAL NOT NULL,
      credit_check_status TEXT NOT NULL DEFAULT 'Passed' CHECK (credit_check_status IN ('Passed', 'Blocked', 'Approved Override')),
      stock_status TEXT NOT NULL DEFAULT 'Available' CHECK (stock_status IN ('Available', 'Reserved', 'Production Allocated', 'Shortage')),
      delivered_on_time INTEGER,
      delivered_in_full INTEGER,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Submitted', 'Confirmed', 'In Production', 'Ready for Dispatch', 'Partially Dispatched', 'Completed', 'On Hold', 'Cancelled')),
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.5 PRODUCTION & INVENTORY
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS production_plans (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      plan_type TEXT NOT NULL CHECK (plan_type IN ('Make-to-Order', 'Make-to-Stock')),
      contract_id TEXT REFERENCES sales_contracts(id),
      sales_order_id TEXT REFERENCES sales_orders(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      plan_period TEXT NOT NULL,
      target_qty_mt REAL NOT NULL,
      actual_qty_mt REAL NOT NULL DEFAULT 0,
      atp_qty_mt REAL NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Draft', 'Scheduled', 'In Progress', 'Completed', 'On Hold')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS material_requirements (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      production_plan_id TEXT REFERENCES production_plans(id),
      material_name TEXT NOT NULL,
      material_grade TEXT NOT NULL,
      required_qty_mt REAL NOT NULL,
      available_stock_mt REAL NOT NULL DEFAULT 0,
      procurement_qty_mt REAL NOT NULL DEFAULT 0,
      estimated_cost_inr REAL NOT NULL DEFAULT 0,
      procurement_ref TEXT,
      required_by_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Planned',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS production_capacity (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      period_label TEXT NOT NULL,
      machine_group TEXT NOT NULL,
      machine_count INTEGER NOT NULL,
      available_capacity_mt REAL NOT NULL,
      used_capacity_mt REAL NOT NULL,
      efficiency_pct REAL NOT NULL DEFAULT 85.0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS warehouses (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      capacity_mt REAL NOT NULL DEFAULT 1000,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS inventory_batches (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      warehouse_id TEXT REFERENCES warehouses(id),
      batch_number TEXT NOT NULL UNIQUE,
      lot_number TEXT NOT NULL,
      product_id TEXT NOT NULL REFERENCES products(id),
      grade_id TEXT REFERENCES product_grades(id),
      manufactured_date TEXT NOT NULL,
      total_qty_mt REAL NOT NULL,
      reserved_qty_mt REAL NOT NULL DEFAULT 0,
      available_qty_mt REAL NOT NULL,
      blocked_qty_mt REAL NOT NULL DEFAULT 0,
      bales_count INTEGER NOT NULL DEFAULT 0,
      standard_weight_kg REAL NOT NULL DEFAULT 0,
      actual_weight_kg REAL NOT NULL DEFAULT 0,
      quality_status TEXT NOT NULL DEFAULT 'Approved' CHECK (quality_status IN ('Pending', 'Approved', 'Quarantined', 'Rejected')),
      status TEXT NOT NULL DEFAULT 'Available',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stock_reservations (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      batch_id TEXT NOT NULL REFERENCES inventory_batches(id),
      contract_id TEXT REFERENCES sales_contracts(id),
      sales_order_id TEXT REFERENCES sales_orders(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      reserved_qty_mt REAL NOT NULL,
      reserved_bales INTEGER NOT NULL DEFAULT 0,
      reserved_date TEXT NOT NULL,
      expires_on TEXT,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Dispatched', 'Released', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stock_transfers (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      from_mill_id TEXT NOT NULL REFERENCES mills(id),
      to_mill_id TEXT NOT NULL REFERENCES mills(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      batch_id TEXT REFERENCES inventory_batches(id),
      transfer_qty_mt REAL NOT NULL,
      transfer_date TEXT NOT NULL,
      received_date TEXT,
      vehicle_no TEXT,
      status TEXT NOT NULL DEFAULT 'In Transit' CHECK (status IN ('Draft', 'Dispatched', 'In Transit', 'Received', 'Cancelled')),
      remarks TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.6 QUALITY MANAGEMENT & COMPLIANCE
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS quality_inspections (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      inspection_date TEXT NOT NULL,
      contract_id TEXT REFERENCES sales_contracts(id),
      sales_order_id TEXT REFERENCES sales_orders(id),
      batch_id TEXT REFERENCES inventory_batches(id),
      customer_id TEXT REFERENCES customers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      inspected_qty_mt REAL NOT NULL,
      accepted_qty_mt REAL NOT NULL,
      rejected_qty_mt REAL NOT NULL DEFAULT 0,
      bis_standard TEXT DEFAULT 'IS 12650:2003',
      inspector_name TEXT NOT NULL,
      result TEXT NOT NULL CHECK (result IN ('Passed', 'Conditional Pass', 'Failed')),
      remarks TEXT,
      status TEXT NOT NULL DEFAULT 'Completed',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS laboratory_tests (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      certificate_number TEXT NOT NULL UNIQUE,
      inspection_id TEXT REFERENCES quality_inspections(id),
      batch_id TEXT REFERENCES inventory_batches(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      test_date TEXT NOT NULL,
      moisture_pct REAL NOT NULL,
      max_moisture_allowed_pct REAL NOT NULL DEFAULT 16.0,
      measured_gsm REAL,
      tensile_strength_kgf REAL,
      oil_content_pct REAL DEFAULT 2.8,
      compliance_status TEXT NOT NULL DEFAULT 'Compliant' CHECK (compliance_status IN ('Compliant', 'Deviation', 'Non-Compliant')),
      lab_chemist TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Certified',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quality_claims (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      claim_type TEXT NOT NULL CHECK (claim_type IN ('Moisture Deduction', 'Quality Deviation', 'Short Weight', 'Rejection', 'Tensile/GSM Claim')),
      claim_date TEXT NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      contract_id TEXT REFERENCES sales_contracts(id),
      dispatch_id TEXT,
      affected_qty_mt REAL NOT NULL,
      moisture_deduction_pct REAL NOT NULL DEFAULT 0,
      claim_amount_inr REAL NOT NULL DEFAULT 0,
      root_cause TEXT,
      corrective_action TEXT,
      status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Under Investigation', 'Approved', 'Settled', 'Rejected', 'Closed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.7 DELIVERY, DISPATCH & LOGISTICS
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS transporters (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      gstin TEXT,
      contact_person TEXT,
      phone TEXT,
      rate_per_mt_km REAL NOT NULL DEFAULT 4.5,
      vehicle_fleet_size INTEGER NOT NULL DEFAULT 10,
      on_time_rating REAL NOT NULL DEFAULT 94.0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      transporter_id TEXT REFERENCES transporters(id),
      vehicle_number TEXT NOT NULL UNIQUE,
      vehicle_type TEXT NOT NULL DEFAULT '12-Wheeler Truck',
      capacity_mt REAL NOT NULL DEFAULT 22,
      driver_name TEXT,
      driver_phone TEXT,
      fitness_valid_until TEXT,
      status TEXT NOT NULL DEFAULT 'Available',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_schedules (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      contract_id TEXT REFERENCES sales_contracts(id),
      sales_order_id TEXT REFERENCES sales_orders(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      scheduled_date TEXT NOT NULL,
      planned_qty_mt REAL NOT NULL,
      dispatched_qty_mt REAL NOT NULL DEFAULT 0,
      destination TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Urgent', 'High', 'Normal')),
      status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Loading', 'Dispatched', 'Delayed', 'Completed', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS dispatches (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      financial_year_id TEXT REFERENCES financial_years(id),
      document_number TEXT NOT NULL UNIQUE,
      dispatch_date TEXT NOT NULL,
      contract_id TEXT REFERENCES sales_contracts(id),
      sales_order_id TEXT REFERENCES sales_orders(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      batch_id TEXT REFERENCES inventory_batches(id),
      transporter_id TEXT REFERENCES transporters(id),
      vehicle_number TEXT NOT NULL,
      lr_number TEXT NOT NULL,
      gate_entry_time TEXT,
      gate_exit_time TEXT,
      bales_loaded INTEGER NOT NULL DEFAULT 0,
      planned_qty_mt REAL NOT NULL,
      dispatched_qty_mt REAL NOT NULL,
      received_qty_mt REAL,
      shortage_qty_mt REAL NOT NULL DEFAULT 0,
      excess_qty_mt REAL NOT NULL DEFAULT 0,
      agreed_freight_inr REAL NOT NULL DEFAULT 0,
      actual_freight_inr REAL NOT NULL DEFAULT 0,
      expected_delivery_date TEXT,
      actual_delivery_date TEXT,
      delivered_on_time INTEGER NOT NULL DEFAULT 1,
      pod_status TEXT NOT NULL DEFAULT 'In Transit' CHECK (pod_status IN ('Loading', 'Dispatched', 'In Transit', 'Delivered', 'POD Verified', 'Shortage Reported')),
      government_order_id TEXT,
      delivery_order_id TEXT,
      invoiced INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Dispatched' CHECK (status IN ('Draft', 'Loading', 'Dispatched', 'In Transit', 'Delivered', 'Closed', 'Cancelled')),
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS weighbridge_records (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      dispatch_id TEXT REFERENCES dispatches(id),
      vehicle_number TEXT NOT NULL,
      weighbridge_ref TEXT NOT NULL DEFAULT 'WB-MANUAL-01',
      capture_mode TEXT NOT NULL DEFAULT 'Manual Entry (Hardware Adapter Not Configured)',
      gross_weight_kg REAL NOT NULL CHECK (gross_weight_kg >= 0),
      tare_weight_kg REAL NOT NULL CHECK (tare_weight_kg >= 0),
      net_weight_kg REAL NOT NULL CHECK (net_weight_kg >= 0),
      standard_weight_kg REAL NOT NULL CHECK (standard_weight_kg >= 0),
      variance_kg REAL NOT NULL DEFAULT 0,
      variance_pct REAL NOT NULL DEFAULT 0,
      tolerance_pct REAL NOT NULL DEFAULT 1.5,
      within_tolerance INTEGER NOT NULL DEFAULT 1,
      operator_name TEXT NOT NULL,
      weighment_time TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'Verified',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.8 BILLING, TAXATION, FINANCE & BROKERAGE
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS sales_invoices (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      financial_year_id TEXT REFERENCES financial_years(id),
      document_number TEXT NOT NULL UNIQUE,
      invoice_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      sale_channel TEXT NOT NULL CHECK (sale_channel IN ('Domestic', 'Export', 'Government', 'Intercompany')),
      contract_id TEXT REFERENCES sales_contracts(id),
      sales_order_id TEXT REFERENCES sales_orders(id),
      dispatch_id TEXT UNIQUE REFERENCES dispatches(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      broker_id TEXT REFERENCES brokers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      hsn_code TEXT NOT NULL DEFAULT '53101013',
      billed_qty_mt REAL NOT NULL,
      rate_per_mt REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      exchange_rate REAL NOT NULL DEFAULT 1.0,
      gross_value_inr REAL NOT NULL,
      discount_value_inr REAL NOT NULL DEFAULT 0,
      taxable_value_inr REAL NOT NULL,
      cgst_inr REAL NOT NULL DEFAULT 0,
      sgst_inr REAL NOT NULL DEFAULT 0,
      igst_inr REAL NOT NULL DEFAULT 0,
      freight_charged_inr REAL NOT NULL DEFAULT 0,
      total_invoice_inr REAL NOT NULL,
      paid_amount_inr REAL NOT NULL DEFAULT 0,
      outstanding_inr REAL NOT NULL,
      cogs_inr REAL NOT NULL DEFAULT 0,
      einvoice_status TEXT NOT NULL DEFAULT 'Configuration Required (GSP Not Connected)',
      eway_bill_status TEXT NOT NULL DEFAULT 'Configuration Required (NIC Portal Not Connected)',
      is_posted INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Submitted', 'Posted', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled')),
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_receipts (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      financial_year_id TEXT REFERENCES financial_years(id),
      document_number TEXT NOT NULL UNIQUE,
      receipt_date TEXT NOT NULL,
      receipt_type TEXT NOT NULL DEFAULT 'Invoice Payment' CHECK (receipt_type IN ('Invoice Payment', 'Advance Receipt', 'LC Realisation', 'On-Account')),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      invoice_id TEXT REFERENCES sales_invoices(id),
      contract_id TEXT REFERENCES sales_contracts(id),
      payment_mode TEXT NOT NULL CHECK (payment_mode IN ('RTGS', 'NEFT', 'LC Settlement', 'Cheque', 'SWIFT Wire')),
      bank_reference TEXT NOT NULL,
      amount_inr REAL NOT NULL CHECK (amount_inr > 0),
      allocated_amount_inr REAL NOT NULL DEFAULT 0,
      unallocated_amount_inr REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Cleared' CHECK (status IN ('Draft', 'Cleared', 'Allocated', 'Reversed')),
      remarks TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS credit_debit_notes (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      note_type TEXT NOT NULL CHECK (note_type IN ('Credit Note', 'Debit Note')),
      note_date TEXT NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      invoice_id TEXT REFERENCES sales_invoices(id),
      reason TEXT NOT NULL,
      taxable_amount_inr REAL NOT NULL,
      gst_amount_inr REAL NOT NULL DEFAULT 0,
      total_amount_inr REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Approval' CHECK (status IN ('Draft', 'Pending Approval', 'Approved', 'Posted', 'Rejected')),
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contract_cost_sheets (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      contract_id TEXT NOT NULL REFERENCES sales_contracts(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      quantity_mt REAL NOT NULL,
      raw_jute_cost_inr REAL NOT NULL DEFAULT 0,
      batching_oil_stores_inr REAL NOT NULL DEFAULT 0,
      labour_conversion_inr REAL NOT NULL DEFAULT 0,
      power_overhead_inr REAL NOT NULL DEFAULT 0,
      packing_baling_inr REAL NOT NULL DEFAULT 0,
      freight_logistics_inr REAL NOT NULL DEFAULT 0,
      brokerage_expense_inr REAL NOT NULL DEFAULT 0,
      total_expenditure_inr REAL NOT NULL DEFAULT 0,
      cost_per_mt_inr REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Approved',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS brokerage_rules (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      code TEXT NOT NULL UNIQUE,
      broker_id TEXT NOT NULL REFERENCES brokers(id),
      product_category TEXT NOT NULL,
      basis TEXT NOT NULL CHECK (basis IN ('Percentage', 'Per MT', 'Per Bale', 'Per Piece', 'Fixed')),
      rate_value REAL NOT NULL,
      eligibility_stage TEXT NOT NULL DEFAULT 'Invoice Posting' CHECK (eligibility_stage IN ('Contract Booking', 'Dispatch', 'Invoice Posting', 'Payment Collection')),
      valid_from TEXT NOT NULL,
      valid_to TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS broker_commission_accruals (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      broker_id TEXT NOT NULL REFERENCES brokers(id),
      contract_id TEXT NOT NULL REFERENCES sales_contracts(id),
      invoice_id TEXT UNIQUE REFERENCES sales_invoices(id),
      accrual_date TEXT NOT NULL,
      eligible_sales_inr REAL NOT NULL,
      eligible_qty_mt REAL NOT NULL,
      commission_basis TEXT NOT NULL,
      commission_rate REAL NOT NULL,
      commission_amount_inr REAL NOT NULL,
      tds_inr REAL NOT NULL DEFAULT 0,
      net_payable_inr REAL NOT NULL,
      paid_date TEXT,
      payment_ref TEXT,
      status TEXT NOT NULL DEFAULT 'Accrued' CHECK (status IN ('Accrued', 'Approved', 'Settled', 'Adjusted', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.10 EXPORT, GOVERNMENT & INTERCOMPANY SALES
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS export_orders (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      contract_id TEXT REFERENCES sales_contracts(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      order_date TEXT NOT NULL,
      destination_country TEXT NOT NULL,
      loading_port TEXT NOT NULL DEFAULT 'Kolkata / Haldia Port',
      discharge_port TEXT NOT NULL,
      incoterm TEXT NOT NULL DEFAULT 'CIF',
      container_type TEXT NOT NULL DEFAULT '40ft HC',
      container_number TEXT,
      shipping_line TEXT,
      vessel_etd TEXT,
      lc_number TEXT,
      lc_bank TEXT,
      lc_expiry_date TEXT,
      currency TEXT NOT NULL DEFAULT 'USD',
      exchange_rate REAL NOT NULL DEFAULT 84.2,
      foreign_value REAL NOT NULL,
      inr_value REAL NOT NULL,
      quantity_mt REAL NOT NULL,
      shipping_bill_no TEXT,
      status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Draft', 'LC Awaited', 'Confirmed', 'Stuffing', 'Shipped', 'Documents Negotiated', 'Realised', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS government_orders (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      jco_indent_number TEXT NOT NULL UNIQUE,
      allocation_month TEXT NOT NULL DEFAULT 'Nov 2026',
      agency_name TEXT NOT NULL,
      consignee_name TEXT NOT NULL DEFAULT 'Regional Foodgrain Depot',
      contract_id TEXT REFERENCES sales_contracts(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      order_date TEXT NOT NULL,
      delivery_deadline TEXT NOT NULL,
      allocated_bales INTEGER NOT NULL,
      bags_per_bale INTEGER NOT NULL DEFAULT 500,
      allocated_bags INTEGER NOT NULL DEFAULT 0,
      ordered_qty_mt REAL NOT NULL,
      delivered_qty_mt REAL NOT NULL DEFAULT 0,
      pending_qty_mt REAL NOT NULL,
      rate_per_mt_inr REAL NOT NULL,
      total_value_inr REAL NOT NULL,
      inspection_agency TEXT NOT NULL DEFAULT 'DQA / Jute Commissioner',
      icall_number TEXT,
      icall_date TEXT,
      inote_number TEXT,
      inote_date TEXT,
      inote_status TEXT NOT NULL DEFAULT 'Pending' CHECK (inote_status IN ('Pending', 'Scheduled', 'Accepted', 'Conditional', 'Rejected')),
      loading_supervision_required INTEGER NOT NULL DEFAULT 1,
      pdlsc_status TEXT NOT NULL DEFAULT 'Pending' CHECK (pdlsc_status IN ('Not Required', 'Pending', 'Scheduled', 'Approved', 'Hold')),
      printing_instructions TEXT DEFAULT 'Green / Blue Stripe + Agency Monogram',
      packing_instructions TEXT DEFAULT '500 Bags/Bale, 4 Steel Hoops, BIS IS 12650',
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Allocated', 'Active', 'Partially Supplied', 'Completed', 'Extended', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.10B SINGLE-MILL GODOWNS, BALE REGISTER, DELIVERY ORDERS, GATE & PDLSC
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS godowns (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      godown_type TEXT NOT NULL DEFAULT 'Finished Goods' CHECK (godown_type IN ('Finished Goods', 'Government PCSO Bay', 'Export Shed', 'Yarn & Twine Store', 'Quarantine / Hold')),
      bin_zones TEXT NOT NULL DEFAULT 'A1–A12, B1–B12',
      capacity_bales INTEGER NOT NULL DEFAULT 4000,
      capacity_mt REAL NOT NULL DEFAULT 1200,
      supervisor_name TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bales (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      barcode_qr TEXT NOT NULL UNIQUE,
      lot_number TEXT NOT NULL,
      batch_id TEXT REFERENCES inventory_batches(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      press_date TEXT NOT NULL,
      press_shift TEXT NOT NULL DEFAULT 'Shift-A' CHECK (press_shift IN ('Shift-A', 'Shift-B', 'Shift-C')),
      press_machine TEXT NOT NULL DEFAULT 'Baling Press #01',
      packing_spec TEXT NOT NULL DEFAULT '500 Bags / 4 Steel Hoops',
      bags_per_bale INTEGER NOT NULL DEFAULT 500,
      gross_weight_kg REAL NOT NULL,
      tare_weight_kg REAL NOT NULL DEFAULT 6.5,
      net_weight_kg REAL NOT NULL,
      avg_bag_weight_g REAL NOT NULL,
      godown_id TEXT REFERENCES godowns(id),
      bin_location TEXT NOT NULL DEFAULT 'A1-01',
      inspection_status TEXT NOT NULL DEFAULT 'Pending Inspection' CHECK (inspection_status IN ('Pending Inspection', 'Accepted', 'Hold', 'Rejected')),
      stock_status TEXT NOT NULL DEFAULT 'Produced' CHECK (stock_status IN ('Produced', 'Pending Inspection', 'Accepted', 'Available Stock', 'Reserved', 'DO Allocated', 'Loaded', 'Dispatched', 'Delivered', 'Hold', 'Rejected')),
      government_order_id TEXT REFERENCES government_orders(id),
      delivery_order_id TEXT,
      dispatch_id TEXT REFERENCES dispatches(id),
      remarks TEXT,
      status TEXT NOT NULL DEFAULT 'Available Stock',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_orders (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      do_date TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      sales_order_id TEXT REFERENCES sales_orders(id),
      contract_id TEXT REFERENCES sales_contracts(id),
      government_order_id TEXT REFERENCES government_orders(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      godown_id TEXT REFERENCES godowns(id),
      ordered_bales INTEGER NOT NULL DEFAULT 0,
      allocated_bales INTEGER NOT NULL DEFAULT 0,
      dispatched_bales INTEGER NOT NULL DEFAULT 0,
      quantity_mt REAL NOT NULL,
      transporter_id TEXT REFERENCES transporters(id),
      vehicle_number TEXT,
      status TEXT NOT NULL DEFAULT 'Issued' CHECK (status IN ('Draft', 'Issued', 'Bales Allocated', 'Loading', 'Dispatched', 'Completed', 'Cancelled')),
      remarks TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gate_passes (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      pass_type TEXT NOT NULL DEFAULT 'Gate Out' CHECK (pass_type IN ('Gate In', 'Gate Out')),
      pass_date TEXT NOT NULL,
      dispatch_id TEXT REFERENCES dispatches(id),
      delivery_order_id TEXT REFERENCES delivery_orders(id),
      vehicle_number TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      driver_license TEXT,
      driver_phone TEXT,
      transporter_id TEXT REFERENCES transporters(id),
      bales_count INTEGER NOT NULL DEFAULT 0,
      net_weight_kg REAL NOT NULL DEFAULT 0,
      invoice_verified INTEGER NOT NULL DEFAULT 0,
      eway_verified INTEGER NOT NULL DEFAULT 0,
      pdlsc_verified INTEGER NOT NULL DEFAULT 0,
      seal_number TEXT,
      security_officer TEXT NOT NULL,
      entry_time TEXT,
      exit_time TEXT,
      status TEXT NOT NULL DEFAULT 'Cleared' CHECK (status IN ('Pending Check', 'Cleared', 'Exited', 'Hold', 'Cancelled')),
      remarks TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pdlsc_certificates (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      government_order_id TEXT NOT NULL REFERENCES government_orders(id),
      dispatch_id TEXT REFERENCES dispatches(id),
      inspection_agency TEXT NOT NULL DEFAULT 'DQA / Jute Commissioner',
      supervisor_name TEXT NOT NULL,
      icall_number TEXT,
      inote_number TEXT NOT NULL,
      accepted_lot_ref TEXT NOT NULL,
      supervised_bales INTEGER NOT NULL,
      bags_per_bale INTEGER NOT NULL DEFAULT 500,
      vehicle_number TEXT NOT NULL,
      vehicle_condition TEXT NOT NULL DEFAULT 'Clean, Dry & Waterproof Tarpaulin Verified',
      seal_numbers TEXT NOT NULL,
      loading_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Approved' CHECK (status IN ('Scheduled', 'In Progress', 'Approved', 'Hold', 'Rejected')),
      remarks TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS intercompany_transactions (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      seller_company_id TEXT NOT NULL REFERENCES companies(id),
      buyer_company_id TEXT NOT NULL REFERENCES companies(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      transaction_date TEXT NOT NULL,
      quantity_mt REAL NOT NULL,
      transfer_rate_inr REAL NOT NULL,
      total_value_inr REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Posted' CHECK (status IN ('Draft', 'Approved', 'Posted', 'Settled', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.11 RETURNS, COMPLAINTS, WORKFLOWS, DOCS, NOTIFICATIONS & REPORTS
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS sales_returns (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      return_date TEXT NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      invoice_id TEXT REFERENCES sales_invoices(id),
      contract_id TEXT REFERENCES sales_contracts(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      returned_qty_mt REAL NOT NULL,
      approved_replacement_qty_mt REAL NOT NULL DEFAULT 0,
      replaced_qty_mt REAL NOT NULL DEFAULT 0,
      return_value_inr REAL NOT NULL,
      reason TEXT NOT NULL,
      inspection_result TEXT DEFAULT 'Pending',
      status TEXT NOT NULL DEFAULT 'Requested' CHECK (status IN ('Requested', 'Authorized', 'Received', 'Replacement Dispatched', 'Credit Issued', 'Closed', 'Rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_complaints (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      document_number TEXT NOT NULL UNIQUE,
      complaint_date TEXT NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      sales_order_id TEXT REFERENCES sales_orders(id),
      category TEXT NOT NULL CHECK (category IN ('Delivery Delay', 'Quality Issue', 'Short Weight', 'Moisture Excess', 'Billing Discrepancy', 'Packaging Damage')),
      severity TEXT NOT NULL DEFAULT 'Medium' CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
      description TEXT NOT NULL,
      resolution_notes TEXT,
      owner_name TEXT,
      status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved', 'Closed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS approval_requests (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT REFERENCES mills(id),
      document_number TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      module_code TEXT NOT NULL,
      title TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      requested_by_id TEXT,
      amount_inr REAL NOT NULL DEFAULT 0,
      quantity_mt REAL NOT NULL DEFAULT 0,
      current_level INTEGER NOT NULL DEFAULT 1,
      total_levels INTEGER NOT NULL DEFAULT 2,
      approver_role TEXT NOT NULL DEFAULT 'General Manager',
      escalation_due_at TEXT,
      status TEXT NOT NULL DEFAULT 'Pending Approval' CHECK (status IN ('Pending Approval', 'Approved', 'Rejected', 'Escalated', 'Cancelled')),
      decision_by TEXT,
      decision_at TEXT,
      decision_remarks TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      company_id TEXT REFERENCES companies(id),
      user_id TEXT REFERENCES users(id),
      alert_type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical', 'success')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      route TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      document_number TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      doc_category TEXT NOT NULL CHECK (doc_category IN ('Contract', 'Invoice', 'Lab Certificate', 'Letter of Credit', 'Weighment Slip', 'LR / POD', 'Tender', 'KYC')),
      linked_entity_type TEXT,
      linked_entity_ref TEXT,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'application/pdf',
      file_size_kb INTEGER NOT NULL DEFAULT 120,
      version_no INTEGER NOT NULL DEFAULT 1,
      uploaded_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saved_reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      report_code TEXT NOT NULL,
      name TEXT NOT NULL,
      filters_json TEXT NOT NULL,
      columns_json TEXT,
      schedule_cron TEXT,
      recipients TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- 8.12 VELORA LEGACY SALES TRANSACTION TABLES (BALLY JUTE PARITY)
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS sales_allocations (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      allocation_no TEXT NOT NULL UNIQUE,
      allocation_date TEXT NOT NULL,
      sale_type TEXT NOT NULL DEFAULT 'Local' CHECK (sale_type IN ('Local', 'Government', 'Export')),
      broker_id TEXT REFERENCES brokers(id),
      broker_name TEXT,
      customer_id TEXT REFERENCES customers(id),
      buyer_name TEXT NOT NULL,
      product_id TEXT REFERENCES products(id),
      buyer_quality TEXT NOT NULL,
      packing_not_decided INTEGER NOT NULL DEFAULT 0,
      packing_id TEXT REFERENCES packaging_types(id),
      packing_code TEXT,
      packing_name TEXT,
      buyer_description TEXT,
      mill_advice TEXT,
      mill_packing TEXT,
      quantity REAL NOT NULL DEFAULT 0,
      quantity_uom TEXT NOT NULL DEFAULT 'Bales',
      manual_entry INTEGER NOT NULL DEFAULT 0,
      converted_qty REAL NOT NULL DEFAULT 0,
      converted_uom TEXT DEFAULT 'M.Ton',
      weight_mt REAL NOT NULL DEFAULT 0,
      basic_price REAL NOT NULL DEFAULT 0,
      basic_price_uom TEXT NOT NULL DEFAULT 'M.Ton',
      actual_price REAL NOT NULL DEFAULT 0,
      per_100_uom TEXT DEFAULT 'Per 100',
      rate_per_mt REAL NOT NULL DEFAULT 0,
      remarks TEXT,
      due_date TEXT,
      delete_reason TEXT,
      authorised_by_ho INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS proforma_invoices (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      prof_inv_no TEXT NOT NULL UNIQUE,
      prof_inv_date TEXT NOT NULL,
      sale_type TEXT NOT NULL DEFAULT 'Local' CHECK (sale_type IN ('Local', 'Government', 'Export')),
      sdo_no TEXT,
      pdo_no TEXT,
      pdo_date TEXT,
      contract_id TEXT REFERENCES sales_contracts(id),
      our_contract_no TEXT,
      contract_date TEXT,
      allocation_id TEXT REFERENCES sales_allocations(id),
      allocation_no TEXT,
      allocation_date TEXT,
      customer_id TEXT REFERENCES customers(id),
      party_name TEXT NOT NULL,
      is_nafed INTEGER NOT NULL DEFAULT 0,
      party_address TEXT,
      city TEXT,
      state TEXT,
      shipping_address TEXT,
      broker_id TEXT REFERENCES brokers(id),
      broker_name TEXT,
      product_id TEXT REFERENCES products(id),
      quality_name TEXT NOT NULL,
      party_quality_name TEXT,
      net_weight_mt REAL NOT NULL DEFAULT 0,
      gross_weight_mt REAL NOT NULL DEFAULT 0,
      packing_code TEXT,
      packing_name TEXT,
      quantity REAL NOT NULL DEFAULT 0,
      qty_uom TEXT DEFAULT 'Bales',
      total_material_value REAL NOT NULL DEFAULT 0,
      rate REAL NOT NULL DEFAULT 0,
      rate_per_uom TEXT DEFAULT 'Meters',
      meters REAL NOT NULL DEFAULT 0,
      basic_amount REAL NOT NULL DEFAULT 0,
      cess_amount REAL NOT NULL DEFAULT 0,
      special_amount REAL NOT NULL DEFAULT 0,
      gst_percent REAL NOT NULL DEFAULT 5.0,
      cgst_rate REAL NOT NULL DEFAULT 2.5,
      cgst_amount REAL NOT NULL DEFAULT 0,
      sgst_rate REAL NOT NULL DEFAULT 2.5,
      sgst_amount REAL NOT NULL DEFAULT 0,
      igst_rate REAL NOT NULL DEFAULT 0,
      igst_amount REAL NOT NULL DEFAULT 0,
      additional_tax REAL NOT NULL DEFAULT 0,
      lorry_hire REAL NOT NULL DEFAULT 0,
      fob_value REAL NOT NULL DEFAULT 0,
      bank_charges REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      net_amount REAL NOT NULL DEFAULT 0,
      manual_do TEXT NOT NULL DEFAULT 'No',
      remarks TEXT,
      delete_reason TEXT,
      authorised_by_ho INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS iw_entries (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      mill_id TEXT NOT NULL REFERENCES mills(id),
      invoice_id TEXT REFERENCES sales_invoices(id),
      inv_no TEXT NOT NULL,
      inv_date TEXT NOT NULL,
      no_of_bales INTEGER NOT NULL DEFAULT 0,
      debit_note_no TEXT,
      iw_no TEXT NOT NULL,
      container_no TEXT,
      iw_tax_inv1 TEXT,
      iw_tax_date TEXT,
      iw_value REAL NOT NULL DEFAULT 0,
      container_inv_no TEXT,
      container_inv_date TEXT,
      container_value REAL NOT NULL DEFAULT 0,
      cont_reverse REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS freight_entries (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      iw_no TEXT NOT NULL,
      iw_tax_invoice_no TEXT NOT NULL,
      iw_tax_invoice_date TEXT NOT NULL,
      no_of_cont INTEGER NOT NULL DEFAULT 1,
      total_value REAL NOT NULL DEFAULT 0,
      total_cgst REAL NOT NULL DEFAULT 0,
      total_sgst REAL NOT NULL DEFAULT 0,
      total_reverse_value REAL NOT NULL DEFAULT 0,
      lines_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS jc_tds_entries (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      group_name TEXT NOT NULL,
      group_code TEXT NOT NULL,
      gstn_no TEXT NOT NULL,
      tds_year INTEGER NOT NULL,
      tds_month INTEGER NOT NULL,
      last_date_of_month TEXT NOT NULL,
      taxable_value REAL NOT NULL DEFAULT 0,
      tds_cgst REAL NOT NULL DEFAULT 0,
      tds_sgst REAL NOT NULL DEFAULT 0,
      tds_igst REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS export_arn_entries (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      arn_no TEXT NOT NULL UNIQUE,
      effective_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pack_stock_entries (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES companies(id),
      stock_date TEXT NOT NULL,
      quality_group TEXT NOT NULL,
      product_id TEXT REFERENCES products(id),
      quality_name TEXT NOT NULL,
      packing_code TEXT,
      packing_name TEXT,
      unit_qty REAL NOT NULL DEFAULT 0,
      unit_uom TEXT NOT NULL DEFAULT 'Bales',
      gross_weight_mt REAL NOT NULL DEFAULT 0,
      pack_sheet_weight_mt REAL NOT NULL DEFAULT 0,
      quantity_myp REAL NOT NULL DEFAULT 0,
      qty_myp_uom TEXT DEFAULT 'M.Ton',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================================================================
    -- INDEXES FOR HIGH-SPEED ENTERPRISE QUERIES
    -- =========================================================================
    CREATE INDEX IF NOT EXISTS idx_contracts_company_mill ON sales_contracts(company_id, mill_id, status);
    CREATE INDEX IF NOT EXISTS idx_contracts_customer ON sales_contracts(customer_id);
    CREATE INDEX IF NOT EXISTS idx_contracts_broker ON sales_contracts(broker_id);
    CREATE INDEX IF NOT EXISTS idx_orders_contract ON sales_orders(contract_id);
    CREATE INDEX IF NOT EXISTS idx_orders_company ON sales_orders(company_id, mill_id, status);
    CREATE INDEX IF NOT EXISTS idx_dispatches_order ON dispatches(sales_order_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_company_date ON sales_invoices(company_id, invoice_date, status);
    CREATE INDEX IF NOT EXISTS idx_invoices_customer ON sales_invoices(customer_id);
    CREATE INDEX IF NOT EXISTS idx_receipts_customer ON customer_receipts(customer_id, receipt_date);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_approvals_status ON approval_requests(status, company_id);
    CREATE INDEX IF NOT EXISTS idx_bales_product_status ON bales(product_id, stock_status);
    CREATE INDEX IF NOT EXISTS idx_bales_godown ON bales(godown_id, bin_location);
    CREATE INDEX IF NOT EXISTS idx_do_order ON delivery_orders(sales_order_id, status);
    CREATE INDEX IF NOT EXISTS idx_gate_vehicle ON gate_passes(vehicle_number, pass_date);
    CREATE INDEX IF NOT EXISTS idx_pdlsc_govt ON pdlsc_certificates(government_order_id, status);
    CREATE INDEX IF NOT EXISTS idx_allocations_no ON sales_allocations(allocation_no);
    CREATE INDEX IF NOT EXISTS idx_proforma_no ON proforma_invoices(prof_inv_no);
    CREATE INDEX IF NOT EXISTS idx_iw_no ON iw_entries(iw_no, inv_no);
    CREATE INDEX IF NOT EXISTS idx_pack_stock_date ON pack_stock_entries(stock_date DESC);

    -- Velora Copilot persistent conversations, messages, proposals, and private files
    CREATE TABLE IF NOT EXISTS copilot_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT,
      mill_id TEXT,
      title TEXT NOT NULL DEFAULT 'New Conversation',
      active_route TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS copilot_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES copilot_conversations(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      structured_json TEXT,
      client_request_id TEXT,
      status TEXT NOT NULL DEFAULT 'done',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS copilot_action_proposals (
      id TEXT PRIMARY KEY,
      conversation_id TEXT REFERENCES copilot_conversations(id) ON DELETE SET NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL,
      mill_id TEXT NOT NULL,
      action_type TEXT NOT NULL,
      module_code TEXT NOT NULL,
      permission_action TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      target_entity_type TEXT,
      target_entity_id TEXT,
      payload_json TEXT NOT NULL,
      preview_json TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      idempotency_key TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      executed_result_json TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      confirmed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS copilot_generated_files (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company_id TEXT NOT NULL,
      mill_id TEXT NOT NULL,
      module_code TEXT NOT NULL,
      file_kind TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_copilot_conv_user ON copilot_conversations(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_copilot_msg_conv ON copilot_messages(conversation_id, seq ASC, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_copilot_prop_user ON copilot_action_proposals(user_id, status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_copilot_file_user ON copilot_generated_files(user_id, entity_type, entity_id);
  `);

  // Idempotent column migrations for existing Velora DBs to support full VELORA parity
  const ensureColumn = (tableName: string, colName: string, definition: string) => {
    const existing = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
    if (!existing.some((c) => c.name === colName)) {
      db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${definition}`);
    }
  };

  // Customers VELORA parity columns (TDS/TCS + Above 50L + GST State Code + Address + Rate Basis)
  ensureColumn('customers', 'tds_tcs_flag', `TEXT NOT NULL DEFAULT 'None'`);
  ensureColumn('customers', 'is_above_50l', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('customers', 'cumulative_sale_inr', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('customers', 'gst_state_code', `TEXT`);
  ensureColumn('customers', 'address', `TEXT`);
  ensureColumn('customers', 'rate_basis', `TEXT NOT NULL DEFAULT 'Auto'`);

  // Sales Contracts VELORA parity columns
  ensureColumn('sales_contracts', 'party_contract_no', `TEXT`);
  ensureColumn('sales_contracts', 'party_contract_date', `TEXT`);
  ensureColumn('sales_contracts', 'allocation_no', `TEXT`);
  ensureColumn('sales_contracts', 'allocation_date', `TEXT`);
  ensureColumn('sales_contracts', 'buyer_quality', `TEXT`);
  ensureColumn('sales_contracts', 'allocation_qty', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_contracts', 'allocation_uom', `TEXT DEFAULT 'Bales'`);
  ensureColumn('sales_contracts', 'meters', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_contracts', 'basic_price', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_contracts', 'basic_uom', `TEXT DEFAULT 'M.Ton'`);
  ensureColumn('sales_contracts', 'actual_rate', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_contracts', 'actual_uom', `TEXT DEFAULT 'Per 100'`);
  ensureColumn('sales_contracts', 'packing_code', `TEXT`);
  ensureColumn('sales_contracts', 'packing_name', `TEXT`);
  ensureColumn('sales_contracts', 'cont_weight_mt', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_contracts', 'cont_rate', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_contracts', 'rate_per_mt_actual', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_contracts', 'delete_reason', `TEXT`);
  ensureColumn('sales_contracts', 'authorised_by_ho', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('sales_contracts', 'is_deleted', `INTEGER NOT NULL DEFAULT 0`);

  // Sales Invoices VELORA Tax Invoice Entry, WayBill, IRN, & Print parity columns
  ensureColumn('sales_invoices', 'is_nafed', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'lorry_pass_no', `TEXT`);
  ensureColumn('sales_invoices', 'lorry_pass_date', `TEXT`);
  ensureColumn('sales_invoices', 'proforma_inv_no', `TEXT`);
  ensureColumn('sales_invoices', 'proforma_inv_date', `TEXT`);
  ensureColumn('sales_invoices', 'our_bill', `TEXT`);
  ensureColumn('sales_invoices', 'party_contract_no', `TEXT`);
  ensureColumn('sales_invoices', 'party_contract_date', `TEXT`);
  ensureColumn('sales_invoices', 'our_contract_no', `TEXT`);
  ensureColumn('sales_invoices', 'our_contract_date', `TEXT`);
  ensureColumn('sales_invoices', 'pcso_no', `TEXT`);
  ensureColumn('sales_invoices', 'order_qlty', `TEXT`);
  ensureColumn('sales_invoices', 'pcso_date', `TEXT`);
  ensureColumn('sales_invoices', 'party_gstin', `TEXT`);
  ensureColumn('sales_invoices', 'party_state_code', `TEXT`);
  ensureColumn('sales_invoices', 'party_address', `TEXT`);
  ensureColumn('sales_invoices', 'party_city', `TEXT`);
  ensureColumn('sales_invoices', 'party_state', `TEXT`);
  ensureColumn('sales_invoices', 'shipping_party_name', `TEXT`);
  ensureColumn('sales_invoices', 'shipping_address', `TEXT`);
  ensureColumn('sales_invoices', 'broker_name', `TEXT`);
  ensureColumn('sales_invoices', 'broker_gstin', `TEXT`);
  ensureColumn('sales_invoices', 'broker_state_code', `TEXT`);
  ensureColumn('sales_invoices', 'quality_name', `TEXT`);
  ensureColumn('sales_invoices', 'party_name', `TEXT`);
  ensureColumn('sales_invoices', 'packing_code', `TEXT`);
  ensureColumn('sales_invoices', 'packing_name', `TEXT`);
  ensureColumn('sales_invoices', 'packing_qty', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'packing_unit', `TEXT DEFAULT 'Meter'`);
  ensureColumn('sales_invoices', 'allocation_no', `TEXT`);
  ensureColumn('sales_invoices', 'no_of_unit', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'unit_name', `TEXT DEFAULT 'Bales'`);
  ensureColumn('sales_invoices', 'quantity_myp', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'quantity_unit', `TEXT DEFAULT 'Meter'`);
  ensureColumn('units_of_measure', 'unit_type', `TEXT NOT NULL DEFAULT 'Measurement'`);
  ensureColumn('units_of_measure', 'sort_order', `INTEGER NOT NULL DEFAULT 100`);
  ensureColumn('units_of_measure', 'created_at', `TEXT`);
  ensureColumn('units_of_measure', 'updated_at', `TEXT`);
  ensureColumn('unit_master', 'unit_type', `TEXT NOT NULL DEFAULT 'Measurement'`);
  ensureColumn('unit_master', 'sort_order', `INTEGER NOT NULL DEFAULT 100`);
  ensureColumn('unit_master', 'created_at', `TEXT`);
  ensureColumn('unit_master', 'updated_at', `TEXT`);
  ensureColumn('sales_invoices', 'net_weight_mt', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'p_sht_mt', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'gross_weight_mt', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'p_sht_value', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'rate_value', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'rate_type_pct', `REAL NOT NULL DEFAULT 100`);
  ensureColumn('sales_invoices', 'rate_basis', `TEXT NOT NULL DEFAULT 'Auto'`);
  ensureColumn('sales_invoices', 'rate_uom', `TEXT`);
  ensureColumn('sales_invoices', 'material_value', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'handling_charge_type', `TEXT`);
  ensureColumn('sales_invoices', 'handling_charge_val', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'other_charges_sign', `TEXT DEFAULT '+'`);
  ensureColumn('sales_invoices', 'other_charges_val', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'total_dollar', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'conversion_rate', `REAL NOT NULL DEFAULT 1`);
  ensureColumn('sales_invoices', 'branding_charge_ps', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'discount_amount', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'fob_value', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'cgst_pct', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'sgst_pct', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'igst_pct', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'tcs_amount', `REAL NOT NULL DEFAULT 0`);
  ensureColumn('proforma_invoices', 'rate_basis', `TEXT NOT NULL DEFAULT 'Auto'`);
  ensureColumn('proforma_invoices', 'details', `TEXT NOT NULL DEFAULT '{}'`);
  ensureColumn('credit_debit_notes', 'irn_no', `TEXT`);
  for (const field of invoiceDispatchFields) {
    ensureColumn('sales_invoices', field.key, 'TEXT');
  }
  ensureColumn('sales_invoices', 'remarks', 'TEXT');
  ensureColumn('sales_invoices', 'waybill_no', `TEXT`);
  ensureColumn('sales_invoices', 'irn_no', `TEXT`);
  ensureColumn('sales_invoices', 'irn_status', `TEXT DEFAULT 'Pending'`);
  ensureColumn('sales_invoices', 'delete_reason', `TEXT`);
  ensureColumn('sales_invoices', 'is_deleted', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('sales_invoices', 'last_mod_date', `TEXT`);
  ensureColumn('sales_invoices', 'is_misc', `INTEGER NOT NULL DEFAULT 0`);

  // Government Orders / PCSO Order Entry parity columns
  ensureColumn('government_orders', 'quality_type', `TEXT DEFAULT 'B'`);
  ensureColumn('government_orders', 'indentor', `TEXT`);
  ensureColumn('government_orders', 'jute_linkage', `TEXT`);
  ensureColumn('government_orders', 'delivery_mode', `TEXT DEFAULT 'Road'`);
  ensureColumn('government_orders', 'extension_date', `TEXT`);
  ensureColumn('government_orders', 'mill_name', `TEXT DEFAULT 'BALLY JUTE COMPANY LTD.'`);
  ensureColumn('government_orders', 'colour_code', `TEXT`);
  ensureColumn('government_orders', 'is_deleted', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn('government_orders', 'delete_reason', `TEXT`);

  // Transporters saved address column for Tax Invoice dispatch auto-populate
  ensureColumn('transporters', 'address', `TEXT`);

  // Standardize 'Metric Tonne' -> 'Metric Ton' on existing databases cleanly
  db.exec(`
    UPDATE unit_master
    SET name = 'Metric Ton'
    WHERE LOWER(TRIM(name)) = 'metric tonne'
      AND NOT EXISTS (SELECT 1 FROM unit_master u2 WHERE LOWER(TRIM(u2.name)) = 'metric ton');
    UPDATE units_of_measure
    SET name = 'Metric Ton'
    WHERE LOWER(TRIM(name)) = 'metric tonne'
      AND NOT EXISTS (SELECT 1 FROM units_of_measure u2 WHERE LOWER(TRIM(u2.name)) = 'metric ton');
    UPDATE sales_invoices SET packing_unit = 'Metric Ton' WHERE LOWER(TRIM(COALESCE(packing_unit, ''))) = 'metric tonne';
    UPDATE sales_invoices SET quantity_unit = 'Metric Ton' WHERE LOWER(TRIM(COALESCE(quantity_unit, ''))) = 'metric tonne';
  `);

  // Create Packing_Master table if not exists and populate standard UOM / PACKING / QTY rows
  db.exec(`
    CREATE TABLE IF NOT EXISTS Packing_Master (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      uom TEXT NOT NULL,
      packing TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    INSERT OR IGNORE INTO Packing_Master (id, code, uom, packing, qty, sort_order, status) VALUES
      ('pm-01', 'PM-01', 'Mtr', '500 Mtr', 500, 1, 'Active'),
      ('pm-02', 'PM-02', 'Pcs', '500Pcs', 500, 2, 'Active'),
      ('pm-03', 'PM-03', 'Pcs', '1500Mtr', 500, 3, 'Active'),
      ('pm-04', 'PM-04', 'Mtr', '500 Yds', 1500, 4, 'Active'),
      ('pm-05', 'PM-05', 'Yds', '2500Pcs', 500, 5, 'Active'),
      ('pm-06', 'PM-06', 'Pcs', '500Pcs', 2500, 6, 'Active'),
      ('pm-07', 'PM-07', 'Pcs', '500Pcs', 500, 7, 'Active'),
      ('pm-08', 'PM-08', 'Pcs', '1500 Yds', 500, 8, 'Active'),
      ('pm-09', 'PM-09', 'Yds', '500 Mtr', 1500, 9, 'Active'),
      ('pm-10', 'PM-10', 'Mtr', '500 Mtr', 500, 10, 'Active'),
      ('pm-11', 'PM-11', 'Mtr', '1500Mtr', 500, 11, 'Active'),
      ('pm-12', 'PM-12', 'Mtr', '1500 Pcs', 1500, 12, 'Active'),
      ('pm-13', 'PM-13', 'Pcs', '1500 Pcs', 1500, 13, 'Active'),
      ('pm-14', 'PM-14', 'Mtr', '2500 Mtr', 2500, 14, 'Active'),
      ('pm-15', 'PM-15', 'Mtr', '5000 Mtr', 5000, 15, 'Active');
  `);

  // Deduplicate any legacy case-insensitive duplicates before enforcing unique unit indexes
  db.exec(`
    DELETE FROM unit_master WHERE rowid NOT IN (SELECT MIN(rowid) FROM unit_master GROUP BY LOWER(code));
    DELETE FROM unit_master WHERE rowid NOT IN (SELECT MIN(rowid) FROM unit_master GROUP BY LOWER(name));
    DELETE FROM units_of_measure WHERE rowid NOT IN (SELECT MIN(rowid) FROM units_of_measure GROUP BY LOWER(code));
    DELETE FROM units_of_measure WHERE rowid NOT IN (SELECT MIN(rowid) FROM units_of_measure GROUP BY LOWER(name));
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unit_master_code_ci ON unit_master (LOWER(code));
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unit_master_name_ci ON unit_master (LOWER(name));
    CREATE UNIQUE INDEX IF NOT EXISTS idx_uom_code_ci ON units_of_measure (LOWER(code));
    CREATE UNIQUE INDEX IF NOT EXISTS idx_uom_name_ci ON units_of_measure (LOWER(name));
  `);

  // Backfill quantity_unit on existing sales_invoices so historical records preserve their packing unit
  db.exec(`
    UPDATE sales_invoices
    SET quantity_unit = COALESCE(NULLIF(quantity_unit, ''), NULLIF(packing_unit, ''), 'Meter')
    WHERE quantity_unit IS NULL OR quantity_unit = '';
  `);
}

