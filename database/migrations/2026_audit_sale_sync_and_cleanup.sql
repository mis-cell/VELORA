-- =============================================================================
-- VELORA ERP — PostgreSQL "sale" Database Sync & Unused Table Cleanup Migration
-- Target Database: "sale" (STRICTLY GUARDED — NEVER touches other databases)
-- Purpose:
--   1. Permanently drop unused legacy/orphan tables (copilot*, document_number_sequences, user_data_scopes)
--   2. Ensure all active Velora tables and columns exist cleanly for zero SQL drift
--   3. Grant DML privileges on all public tables to application role velora_app
-- =============================================================================

DO $$
BEGIN
  IF current_database() <> 'sale' THEN
    RAISE EXCEPTION 'SAFETY ABORT: Migration is restricted strictly to database "sale". Connected to "%". No tables were modified.', current_database();
  END IF;
END $$;

BEGIN;

SET search_path TO public;

-- 1. Permanently remove unused / decommissioned tables in "sale"
DO $$
DECLARE
  tbl_name TEXT;
BEGIN
  FOR tbl_name IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename ILIKE '%copilot%'
        OR tablename IN ('document_number_sequences', 'user_data_scopes')
      )
  LOOP
    EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', tbl_name);
  END LOOP;
END $$;

-- 2. Ensure active operational tables exist
CREATE TABLE IF NOT EXISTS public."Packing_Master" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "uom" TEXT,
  "packing" TEXT NOT NULL,
  "qty" DOUBLE PRECISION DEFAULT 0,
  "sort_order" BIGINT DEFAULT 100,
  "status" TEXT DEFAULT 'Active',
  "created_at" TEXT
);

CREATE TABLE IF NOT EXISTS public."qulity_master" (
  "BUYERQUALITYID" BIGINT PRIMARY KEY,
  "BUYERQUALITYNAME" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public."sales_allocations" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "allocation_no" TEXT,
  "allocation_date" TEXT,
  "sale_type" TEXT,
  "broker_id" TEXT,
  "broker_name" TEXT,
  "customer_id" TEXT,
  "buyer_name" TEXT,
  "product_id" TEXT,
  "buyer_quality" TEXT,
  "packing_not_decided" BIGINT DEFAULT 0,
  "packing_id" TEXT,
  "packing_code" TEXT,
  "packing_name" TEXT,
  "buyer_description" TEXT,
  "mill_advice" TEXT,
  "mill_packing" TEXT,
  "quantity" DOUBLE PRECISION DEFAULT 0,
  "quantity_uom" TEXT,
  "manual_entry" BIGINT DEFAULT 0,
  "converted_qty" DOUBLE PRECISION DEFAULT 0,
  "converted_uom" TEXT,
  "weight_mt" DOUBLE PRECISION DEFAULT 0,
  "basic_price" DOUBLE PRECISION DEFAULT 0,
  "basic_price_uom" TEXT,
  "actual_price" DOUBLE PRECISION DEFAULT 0,
  "per_100_uom" TEXT,
  "rate_per_mt" DOUBLE PRECISION DEFAULT 0,
  "remarks" TEXT,
  "due_date" TEXT,
  "is_deleted" BIGINT DEFAULT 0,
  "delete_reason" TEXT,
  "authorised_by_ho" BIGINT DEFAULT 0,
  "status" TEXT DEFAULT 'Open',
  "created_by" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

CREATE TABLE IF NOT EXISTS public."proforma_invoices" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "prof_inv_no" TEXT,
  "prof_inv_date" TEXT,
  "sale_type" TEXT,
  "sdo_no" TEXT,
  "pdo_no" TEXT,
  "pdo_date" TEXT,
  "contract_id" TEXT,
  "our_contract_no" TEXT,
  "contract_date" TEXT,
  "allocation_id" TEXT,
  "allocation_no" TEXT,
  "allocation_date" TEXT,
  "customer_id" TEXT,
  "party_name" TEXT,
  "is_nafed" BIGINT DEFAULT 0,
  "party_address" TEXT,
  "city" TEXT,
  "state" TEXT,
  "shipping_address" TEXT,
  "broker_id" TEXT,
  "broker_name" TEXT,
  "product_id" TEXT,
  "quality_name" TEXT,
  "party_quality_name" TEXT,
  "net_weight_mt" DOUBLE PRECISION DEFAULT 0,
  "gross_weight_mt" DOUBLE PRECISION DEFAULT 0,
  "packing_code" TEXT,
  "packing_name" TEXT,
  "quantity" DOUBLE PRECISION DEFAULT 0,
  "qty_uom" TEXT,
  "total_material_value" DOUBLE PRECISION DEFAULT 0,
  "rate" DOUBLE PRECISION DEFAULT 0,
  "rate_per_uom" TEXT,
  "meters" DOUBLE PRECISION DEFAULT 0,
  "basic_amount" DOUBLE PRECISION DEFAULT 0,
  "cess_amount" DOUBLE PRECISION DEFAULT 0,
  "special_amount" DOUBLE PRECISION DEFAULT 0,
  "gst_percent" DOUBLE PRECISION DEFAULT 0,
  "cgst_rate" DOUBLE PRECISION DEFAULT 0,
  "cgst_amount" DOUBLE PRECISION DEFAULT 0,
  "sgst_rate" DOUBLE PRECISION DEFAULT 0,
  "sgst_amount" DOUBLE PRECISION DEFAULT 0,
  "igst_rate" DOUBLE PRECISION DEFAULT 0,
  "igst_amount" DOUBLE PRECISION DEFAULT 0,
  "additional_tax" DOUBLE PRECISION DEFAULT 0,
  "lorry_hire" DOUBLE PRECISION DEFAULT 0,
  "fob_value" DOUBLE PRECISION DEFAULT 0,
  "bank_charges" DOUBLE PRECISION DEFAULT 0,
  "discount" DOUBLE PRECISION DEFAULT 0,
  "net_amount" DOUBLE PRECISION DEFAULT 0,
  "manual_do" TEXT DEFAULT 'No',
  "remarks" TEXT,
  "is_deleted" BIGINT DEFAULT 0,
  "delete_reason" TEXT,
  "authorised_by_ho" BIGINT DEFAULT 0,
  "details" TEXT,
  "status" TEXT DEFAULT 'Active',
  "created_by" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

CREATE TABLE IF NOT EXISTS public."iw_entries" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "invoice_id" TEXT,
  "inv_no" TEXT,
  "inv_date" TEXT,
  "no_of_bales" DOUBLE PRECISION DEFAULT 0,
  "debit_note_no" TEXT,
  "iw_no" TEXT,
  "container_no" TEXT,
  "iw_tax_inv1" TEXT,
  "iw_tax_date" TEXT,
  "iw_value" DOUBLE PRECISION DEFAULT 0,
  "container_inv_no" TEXT,
  "container_inv_date" TEXT,
  "container_value" DOUBLE PRECISION DEFAULT 0,
  "cont_reverse" DOUBLE PRECISION DEFAULT 0,
  "created_at" TEXT,
  "updated_at" TEXT
);

CREATE TABLE IF NOT EXISTS public."freight_entries" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "iw_no" TEXT,
  "iw_tax_invoice_no" TEXT,
  "iw_tax_invoice_date" TEXT,
  "no_of_cont" BIGINT DEFAULT 0,
  "total_value" DOUBLE PRECISION DEFAULT 0,
  "total_cgst" DOUBLE PRECISION DEFAULT 0,
  "total_sgst" DOUBLE PRECISION DEFAULT 0,
  "total_reverse_value" DOUBLE PRECISION DEFAULT 0,
  "lines_json" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

CREATE TABLE IF NOT EXISTS public."jc_tds_entries" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "group_name" TEXT,
  "group_code" TEXT,
  "gstn_no" TEXT,
  "tds_year" BIGINT,
  "tds_month" BIGINT,
  "last_date_of_month" TEXT,
  "taxable_value" DOUBLE PRECISION DEFAULT 0,
  "tds_cgst" DOUBLE PRECISION DEFAULT 0,
  "tds_sgst" DOUBLE PRECISION DEFAULT 0,
  "tds_igst" DOUBLE PRECISION DEFAULT 0,
  "total_amount" DOUBLE PRECISION DEFAULT 0,
  "created_at" TEXT,
  "updated_at" TEXT
);

CREATE TABLE IF NOT EXISTS public."export_arn_entries" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "arn_no" TEXT,
  "effective_date" TEXT,
  "status" TEXT DEFAULT 'Active',
  "created_at" TEXT,
  "updated_at" TEXT
);

CREATE TABLE IF NOT EXISTS public."pack_stock_entries" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "stock_date" TEXT,
  "quality_group" TEXT,
  "product_id" TEXT,
  "quality_name" TEXT,
  "packing_code" TEXT,
  "packing_name" TEXT,
  "unit_qty" DOUBLE PRECISION DEFAULT 0,
  "unit_uom" TEXT,
  "gross_weight_mt" DOUBLE PRECISION DEFAULT 0,
  "pack_sheet_weight_mt" DOUBLE PRECISION DEFAULT 0,
  "quantity_myp" DOUBLE PRECISION DEFAULT 0,
  "qty_myp_uom" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- 3. Add missing operational columns to existing tables safely
ALTER TABLE public."customers"
  ADD COLUMN IF NOT EXISTS "gst_state_code" TEXT,
  ADD COLUMN IF NOT EXISTS "address" TEXT,
  ADD COLUMN IF NOT EXISTS "tds_tcs_flag" TEXT DEFAULT 'None',
  ADD COLUMN IF NOT EXISTS "is_above_50l" BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "cumulative_sale_inr" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "rate_basis" TEXT DEFAULT 'Auto';

ALTER TABLE public."transporters"
  ADD COLUMN IF NOT EXISTS "address" TEXT;

ALTER TABLE public."credit_debit_notes"
  ADD COLUMN IF NOT EXISTS "irn_no" TEXT;

ALTER TABLE public."government_orders"
  ADD COLUMN IF NOT EXISTS "quality_type" TEXT,
  ADD COLUMN IF NOT EXISTS "indentor" TEXT,
  ADD COLUMN IF NOT EXISTS "jute_linkage" TEXT,
  ADD COLUMN IF NOT EXISTS "delivery_mode" TEXT,
  ADD COLUMN IF NOT EXISTS "extension_date" TEXT,
  ADD COLUMN IF NOT EXISTS "mill_name" TEXT,
  ADD COLUMN IF NOT EXISTS "colour_code" TEXT,
  ADD COLUMN IF NOT EXISTS "is_deleted" BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "delete_reason" TEXT;

ALTER TABLE public."sales_contracts"
  ADD COLUMN IF NOT EXISTS "party_contract_no" TEXT,
  ADD COLUMN IF NOT EXISTS "party_contract_date" TEXT,
  ADD COLUMN IF NOT EXISTS "allocation_no" TEXT,
  ADD COLUMN IF NOT EXISTS "allocation_date" TEXT,
  ADD COLUMN IF NOT EXISTS "buyer_quality" TEXT,
  ADD COLUMN IF NOT EXISTS "allocation_qty" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "allocation_uom" TEXT,
  ADD COLUMN IF NOT EXISTS "meters" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "basic_price" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "basic_uom" TEXT,
  ADD COLUMN IF NOT EXISTS "actual_rate" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "actual_uom" TEXT,
  ADD COLUMN IF NOT EXISTS "packing_code" TEXT,
  ADD COLUMN IF NOT EXISTS "packing_name" TEXT,
  ADD COLUMN IF NOT EXISTS "cont_weight_mt" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "cont_rate" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "rate_per_mt_actual" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "is_deleted" BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "delete_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "authorised_by_ho" BIGINT DEFAULT 0;

-- 4. Grant application role privileges on all public base tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velora_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO velora_app;
  END IF;
END $$;

COMMIT;
