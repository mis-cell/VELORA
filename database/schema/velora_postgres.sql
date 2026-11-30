-- =============================================================================
-- Velora — Enterprise Sales & Distribution ERP (Single-Mill Architecture)
-- Exclusive Installation: Bally Jute Company Limited
-- Target Database: sale (STRICTLY ENFORCED — NEVER alters any other database)
-- Target Schema:   velora
-- =============================================================================

DO $$
BEGIN
  IF current_database() <> 'sale' THEN
    RAISE EXCEPTION 'SAFETY ABORT: Velora schema installation is strictly restricted to individual database "sale". Connected to "%". No existing databases were modified.', current_database();
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS velora;
SET search_path TO velora;

-- 1. Protected Singleton Application Configuration (Replaces Company & Mill Masters)
CREATE TABLE IF NOT EXISTS velora.app_configuration (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  software_name VARCHAR(64) NOT NULL DEFAULT 'Velora',
  company_name VARCHAR(200) NOT NULL DEFAULT 'Bally Jute Company Limited',
  mill_name VARCHAR(200) NOT NULL DEFAULT 'Bally Jute Company Limited',
  gstin VARCHAR(20) NOT NULL DEFAULT '19AABCB1234F1Z5',
  pan VARCHAR(16) NOT NULL DEFAULT 'AABCB1234F',
  cin VARCHAR(32) NOT NULL DEFAULT 'L17232WB1919PLC003456',
  registered_address TEXT NOT NULL DEFAULT '5, Bally Jute Mill Road, Bally, Howrah, West Bengal - 711201, India',
  state VARCHAR(80) NOT NULL DEFAULT 'West Bengal',
  state_code VARCHAR(8) NOT NULL DEFAULT '19',
  phone VARCHAR(40) NOT NULL DEFAULT '+91-33-2654-1200',
  email VARCHAR(160) NOT NULL DEFAULT 'sales@ballyjute.co.in',
  website VARCHAR(160) NOT NULL DEFAULT 'https://ballyjute.co.in',
  base_currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  invoice_prefix VARCHAR(16) NOT NULL DEFAULT 'INV',
  contract_prefix VARCHAR(16) NOT NULL DEFAULT 'SD',
  bale_prefix VARCHAR(16) NOT NULL DEFAULT 'BL',
  updated_by VARCHAR(80),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO velora.app_configuration (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. Reference Masters (Departments, Financial Years, Multiple Godowns)
CREATE TABLE IF NOT EXISTS velora.departments (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS velora.financial_years (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  label VARCHAR(64) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS velora.godowns (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  godown_type VARCHAR(48) NOT NULL DEFAULT 'Finished Goods',
  capacity_mt NUMERIC(14,3) NOT NULL DEFAULT 0,
  capacity_bales INTEGER NOT NULL DEFAULT 0,
  incharge_name VARCHAR(120),
  bin_zones VARCHAR(160),
  status VARCHAR(24) NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Security, Users, Roles & 22-Action Deny-by-Default RBAC
CREATE TABLE IF NOT EXISTS velora.roles (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.users (
  id VARCHAR(64) PRIMARY KEY,
  employee_code VARCHAR(40) NOT NULL UNIQUE,
  full_name VARCHAR(140) NOT NULL,
  username VARCHAR(64) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  mobile VARCHAR(32),
  designation VARCHAR(100),
  department_id VARCHAR(64) REFERENCES velora.departments(id),
  role_id VARCHAR(64) NOT NULL REFERENCES velora.roles(id),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(24) NOT NULL DEFAULT 'Active',
  failed_login_count INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  account_expires_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.role_permissions (
  id VARCHAR(64) PRIMARY KEY,
  role_id VARCHAR(64) NOT NULL REFERENCES velora.roles(id) ON DELETE CASCADE,
  module_code VARCHAR(64) NOT NULL,
  action VARCHAR(32) NOT NULL,
  granted BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (role_id, module_code, action)
);

CREATE TABLE IF NOT EXISTS velora.user_permissions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES velora.users(id) ON DELETE CASCADE,
  module_code VARCHAR(64) NOT NULL,
  action VARCHAR(32) NOT NULL,
  effect VARCHAR(16) NOT NULL CHECK (effect IN ('allow', 'deny')),
  updated_by VARCHAR(64),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, module_code, action)
);

CREATE TABLE IF NOT EXISTS velora.user_sessions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES velora.users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  ip_address VARCHAR(64),
  user_agent VARCHAR(255),
  remember_me BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64),
  username VARCHAR(80),
  action VARCHAR(80) NOT NULL,
  module_code VARCHAR(64),
  record_id VARCHAR(64),
  document_number VARCHAR(64),
  previous_value JSONB,
  new_value JSONB,
  ip_address VARCHAR(64),
  request_id VARCHAR(64),
  result VARCHAR(24) NOT NULL DEFAULT 'SUCCESS',
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Commercial Masters (Single-Mill: NO company_id or mill_id)
CREATE TABLE IF NOT EXISTS velora.customers (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  segment VARCHAR(32) NOT NULL,
  gstin VARCHAR(20),
  pan VARCHAR(16),
  kyc_status VARCHAR(32) NOT NULL DEFAULT 'Verified',
  city VARCHAR(80),
  state VARCHAR(80) NOT NULL DEFAULT 'West Bengal',
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  contact_person VARCHAR(120),
  email VARCHAR(160),
  phone VARCHAR(40),
  credit_limit_inr NUMERIC(18,2) NOT NULL DEFAULT 0,
  credit_exposure_inr NUMERIC(18,2) NOT NULL DEFAULT 0,
  sales_executive VARCHAR(120),
  status VARCHAR(24) NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.brokers (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  gstin VARCHAR(20),
  contact_person VARCHAR(120),
  phone VARCHAR(40),
  commission_basis VARCHAR(32) NOT NULL DEFAULT 'Percentage',
  commission_rate NUMERIC(12,4) NOT NULL DEFAULT 0.75,
  settlement_trigger VARCHAR(40) NOT NULL DEFAULT 'Invoice Posting',
  status VARCHAR(24) NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS velora.products (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(64) NOT NULL,
  primary_uom VARCHAR(16) NOT NULL DEFAULT 'MT',
  secondary_uom VARCHAR(16) NOT NULL DEFAULT 'BALE',
  kg_per_secondary_unit NUMERIC(12,3) NOT NULL DEFAULT 500,
  hsn_code VARCHAR(16) NOT NULL,
  gst_rate_pct NUMERIC(6,2) NOT NULL DEFAULT 5.00,
  standard_rate_inr NUMERIC(16,2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'Active'
);

-- 5. Jute Bale Lifecycle & Barcode/QR Register
CREATE TABLE IF NOT EXISTS velora.bales (
  id VARCHAR(64) PRIMARY KEY,
  bale_number VARCHAR(64) NOT NULL UNIQUE,
  barcode VARCHAR(80) NOT NULL UNIQUE,
  qr_payload TEXT,
  product_id VARCHAR(64) NOT NULL REFERENCES velora.products(id),
  godown_id VARCHAR(64) NOT NULL REFERENCES velora.godowns(id),
  bin_location VARCHAR(48),
  lot_number VARCHAR(64),
  production_date DATE NOT NULL,
  pieces_per_bale INTEGER NOT NULL DEFAULT 500,
  gross_weight_kg NUMERIC(12,2) NOT NULL,
  tare_weight_kg NUMERIC(12,2) NOT NULL DEFAULT 4.00,
  net_weight_kg NUMERIC(12,2) NOT NULL CHECK (net_weight_kg > 0),
  avg_bag_weight_g NUMERIC(10,2) NOT NULL,
  moisture_pct NUMERIC(6,2) NOT NULL DEFAULT 14.0,
  quality_grade VARCHAR(32) NOT NULL DEFAULT 'Grade A',
  inspection_status VARCHAR(32) NOT NULL DEFAULT 'Passed',
  lifecycle_status VARCHAR(32) NOT NULL DEFAULT 'In Stock',
  allocated_order_id VARCHAR(64),
  dispatch_id VARCHAR(64),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Sales Contracts (Sauda), Sales Orders, Delivery Orders & Government JUTE-SMART / 2026 PDLSC
CREATE TABLE IF NOT EXISTS velora.sales_contracts (
  id VARCHAR(64) PRIMARY KEY,
  financial_year_id VARCHAR(64) REFERENCES velora.financial_years(id),
  document_number VARCHAR(64) NOT NULL UNIQUE,
  external_ref VARCHAR(120),
  contract_date DATE NOT NULL,
  valid_from DATE NOT NULL,
  valid_to DATE NOT NULL,
  customer_id VARCHAR(64) NOT NULL REFERENCES velora.customers(id),
  broker_id VARCHAR(64) REFERENCES velora.brokers(id),
  sales_executive VARCHAR(120),
  contract_type VARCHAR(32) NOT NULL,
  product_id VARCHAR(64) NOT NULL REFERENCES velora.products(id),
  original_qty_mt NUMERIC(14,3) NOT NULL,
  net_contract_qty_mt NUMERIC(14,3) NOT NULL,
  delivered_qty_mt NUMERIC(14,3) NOT NULL DEFAULT 0,
  pending_qty_mt NUMERIC(14,3) NOT NULL,
  rate_per_mt NUMERIC(16,2) NOT NULL,
  benchmark_rate_inr NUMERIC(16,2),
  currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  exchange_rate NUMERIC(12,4) NOT NULL DEFAULT 1.0,
  discount_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  freight_per_mt NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0,
  total_value_inr NUMERIC(18,2) NOT NULL,
  qty_tolerance_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0,
  brokerage_rate NUMERIC(10,4) NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(32) NOT NULL DEFAULT 'Draft',
  approved_by VARCHAR(120),
  created_by VARCHAR(80),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.sales_orders (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  order_type VARCHAR(32) NOT NULL,
  contract_id VARCHAR(64) REFERENCES velora.sales_contracts(id),
  order_date DATE NOT NULL,
  requested_delivery_date DATE NOT NULL,
  customer_id VARCHAR(64) NOT NULL REFERENCES velora.customers(id),
  product_id VARCHAR(64) NOT NULL REFERENCES velora.products(id),
  ordered_qty_mt NUMERIC(14,3) NOT NULL,
  delivered_qty_mt NUMERIC(14,3) NOT NULL DEFAULT 0,
  open_qty_mt NUMERIC(14,3) NOT NULL,
  rate_per_mt NUMERIC(16,2) NOT NULL,
  order_value_inr NUMERIC(18,2) NOT NULL,
  credit_check_status VARCHAR(32) NOT NULL DEFAULT 'Passed',
  stock_status VARCHAR(32) NOT NULL DEFAULT 'Available',
  status VARCHAR(32) NOT NULL DEFAULT 'Confirmed',
  created_by VARCHAR(80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.delivery_orders (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  do_date DATE NOT NULL,
  valid_until DATE NOT NULL,
  sales_order_id VARCHAR(64) REFERENCES velora.sales_orders(id),
  contract_id VARCHAR(64) REFERENCES velora.sales_contracts(id),
  customer_id VARCHAR(64) NOT NULL REFERENCES velora.customers(id),
  product_id VARCHAR(64) NOT NULL REFERENCES velora.products(id),
  godown_id VARCHAR(64) REFERENCES velora.godowns(id),
  ordered_bales INTEGER NOT NULL DEFAULT 0,
  authorized_qty_mt NUMERIC(14,3) NOT NULL,
  issued_qty_mt NUMERIC(14,3) NOT NULL DEFAULT 0,
  balance_qty_mt NUMERIC(14,3) NOT NULL,
  consignee_name VARCHAR(180),
  destination VARCHAR(140),
  status VARCHAR(32) NOT NULL DEFAULT 'Issued',
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.government_orders (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  pcso_number VARCHAR(64) NOT NULL UNIQUE,
  pcso_date DATE NOT NULL,
  agency_name VARCHAR(160) NOT NULL,
  customer_id VARCHAR(64) NOT NULL REFERENCES velora.customers(id),
  product_id VARCHAR(64) NOT NULL REFERENCES velora.products(id),
  allocated_bales INTEGER NOT NULL DEFAULT 0,
  allocated_qty_mt NUMERIC(14,3) NOT NULL,
  dispatched_bales INTEGER NOT NULL DEFAULT 0,
  dispatched_qty_mt NUMERIC(14,3) NOT NULL DEFAULT 0,
  icall_number VARCHAR(64),
  inote_number VARCHAR(64),
  inspection_agency VARCHAR(80) NOT NULL DEFAULT 'QCI / IJIRA',
  inspection_status VARCHAR(32) NOT NULL DEFAULT 'Scheduled',
  loading_supervision_required BOOLEAN NOT NULL DEFAULT FALSE,
  pdlsc_number VARCHAR(64),
  pdlsc_status VARCHAR(32) NOT NULL DEFAULT 'Not Required',
  consignee_state VARCHAR(80),
  jute_smart_sync_status VARCHAR(64) NOT NULL DEFAULT 'Configuration Required (JUTE-SMART API)',
  status VARCHAR(32) NOT NULL DEFAULT 'Open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.pdlsc_certificates (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  government_order_id VARCHAR(64) NOT NULL REFERENCES velora.government_orders(id) ON DELETE CASCADE,
  pcso_number VARCHAR(64) NOT NULL,
  inspection_agency VARCHAR(80) NOT NULL DEFAULT 'QCI / SGS',
  supervisor_name VARCHAR(120) NOT NULL,
  supervision_date DATE NOT NULL,
  bales_supervised INTEGER NOT NULL,
  sample_avg_bag_weight_g NUMERIC(10,2) NOT NULL DEFAULT 580.0,
  moisture_checked_pct NUMERIC(6,2) NOT NULL DEFAULT 13.8,
  wagon_or_truck_no VARCHAR(48),
  seal_number VARCHAR(64),
  certificate_status VARCHAR(32) NOT NULL DEFAULT 'Pending',
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Dispatches, Gate Passes, Weighbridge, GST Invoices & Receipts
CREATE TABLE IF NOT EXISTS velora.dispatches (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  dispatch_date DATE NOT NULL,
  contract_id VARCHAR(64) REFERENCES velora.sales_contracts(id),
  sales_order_id VARCHAR(64) REFERENCES velora.sales_orders(id),
  delivery_order_id VARCHAR(64) REFERENCES velora.delivery_orders(id),
  government_order_id VARCHAR(64) REFERENCES velora.government_orders(id),
  customer_id VARCHAR(64) NOT NULL REFERENCES velora.customers(id),
  product_id VARCHAR(64) NOT NULL REFERENCES velora.products(id),
  godown_id VARCHAR(64) REFERENCES velora.godowns(id),
  vehicle_number VARCHAR(32) NOT NULL,
  lr_number VARCHAR(64),
  bales_loaded INTEGER NOT NULL DEFAULT 0,
  dispatched_qty_mt NUMERIC(14,3) NOT NULL,
  agreed_freight_inr NUMERIC(14,2) NOT NULL DEFAULT 0,
  actual_freight_inr NUMERIC(14,2) NOT NULL DEFAULT 0,
  pod_status VARCHAR(32) NOT NULL DEFAULT 'In Transit',
  invoiced BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.gate_passes (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  pass_type VARCHAR(24) NOT NULL DEFAULT 'Gate Out',
  pass_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dispatch_id VARCHAR(64) REFERENCES velora.dispatches(id),
  delivery_order_id VARCHAR(64) REFERENCES velora.delivery_orders(id),
  vehicle_number VARCHAR(32) NOT NULL,
  driver_name VARCHAR(120),
  driver_mobile VARCHAR(32),
  bales_count INTEGER NOT NULL DEFAULT 0,
  net_weight_kg NUMERIC(14,2) NOT NULL DEFAULT 0,
  security_officer VARCHAR(120),
  gate_status VARCHAR(32) NOT NULL DEFAULT 'Cleared Out',
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS velora.weighbridge_records (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  dispatch_id VARCHAR(64) REFERENCES velora.dispatches(id),
  vehicle_number VARCHAR(32) NOT NULL,
  weighbridge_ref VARCHAR(64),
  capture_mode VARCHAR(120) NOT NULL,
  gross_weight_kg NUMERIC(14,2) NOT NULL,
  tare_weight_kg NUMERIC(14,2) NOT NULL,
  net_weight_kg NUMERIC(14,2) NOT NULL CHECK (net_weight_kg > 0),
  standard_weight_kg NUMERIC(14,2) NOT NULL,
  variance_kg NUMERIC(14,2) NOT NULL,
  variance_pct NUMERIC(8,3) NOT NULL,
  tolerance_pct NUMERIC(6,2) NOT NULL DEFAULT 1.50,
  within_tolerance BOOLEAN NOT NULL DEFAULT TRUE,
  operator_name VARCHAR(120),
  weighment_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status VARCHAR(32) NOT NULL
);

CREATE TABLE IF NOT EXISTS velora.sales_invoices (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  invoice_date DATE NOT NULL,
  due_date DATE NOT NULL,
  contract_id VARCHAR(64) REFERENCES velora.sales_contracts(id),
  sales_order_id VARCHAR(64) REFERENCES velora.sales_orders(id),
  dispatch_id VARCHAR(64) UNIQUE REFERENCES velora.dispatches(id),
  customer_id VARCHAR(64) NOT NULL REFERENCES velora.customers(id),
  product_id VARCHAR(64) NOT NULL REFERENCES velora.products(id),
  sale_channel VARCHAR(32) NOT NULL DEFAULT 'Domestic',
  hsn_code VARCHAR(16) NOT NULL,
  billed_qty_mt NUMERIC(14,3) NOT NULL,
  rate_per_mt NUMERIC(16,2) NOT NULL,
  taxable_value_inr NUMERIC(18,2) NOT NULL,
  gst_type VARCHAR(16) NOT NULL,
  cgst_inr NUMERIC(16,2) NOT NULL DEFAULT 0,
  sgst_inr NUMERIC(16,2) NOT NULL DEFAULT 0,
  igst_inr NUMERIC(16,2) NOT NULL DEFAULT 0,
  total_invoice_inr NUMERIC(18,2) NOT NULL,
  paid_amount_inr NUMERIC(18,2) NOT NULL DEFAULT 0,
  outstanding_inr NUMERIC(18,2) NOT NULL,
  einvoice_status VARCHAR(64) NOT NULL DEFAULT 'Configuration Required (GSP API)',
  eway_bill_status VARCHAR(64) NOT NULL DEFAULT 'Configuration Required (NIC API)',
  status VARCHAR(32) NOT NULL DEFAULT 'Posted',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS velora.customer_receipts (
  id VARCHAR(64) PRIMARY KEY,
  document_number VARCHAR(64) NOT NULL UNIQUE,
  receipt_date DATE NOT NULL,
  customer_id VARCHAR(64) NOT NULL REFERENCES velora.customers(id),
  contract_id VARCHAR(64) REFERENCES velora.sales_contracts(id),
  invoice_id VARCHAR(64) REFERENCES velora.sales_invoices(id),
  receipt_type VARCHAR(32) NOT NULL DEFAULT 'Invoice Payment',
  payment_mode VARCHAR(32) NOT NULL,
  utr_reference VARCHAR(120),
  amount_inr NUMERIC(18,2) NOT NULL CHECK (amount_inr > 0),
  status VARCHAR(32) NOT NULL DEFAULT 'Cleared',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast commercial & audit queries
CREATE INDEX IF NOT EXISTS idx_velora_bales_godown_status ON velora.bales(godown_id, lifecycle_status);
CREATE INDEX IF NOT EXISTS idx_velora_contracts_status ON velora.sales_contracts(status, contract_date DESC);
CREATE INDEX IF NOT EXISTS idx_velora_govt_pcso ON velora.government_orders(pcso_number, pdlsc_status);
CREATE INDEX IF NOT EXISTS idx_velora_invoices_date ON velora.sales_invoices(invoice_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_velora_audit_created ON velora.audit_logs(created_at DESC);
