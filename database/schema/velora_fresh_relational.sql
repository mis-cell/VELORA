-- ============================================================================
-- VELORA — B2B Jute & Textile Sales ERP
-- Fresh Relational PostgreSQL Schema (90 Active Application Tables)
-- Target Database : "velora"
-- Schema          : "public"
-- Owner / Role    : "postgres"
-- Generated Clean : Zero dummy business records, zero Copilot/legacy tables
-- ============================================================================

DO $$
BEGIN
  IF current_database() <> 'velora' THEN
    RAISE EXCEPTION 'SAFETY ABORT: velora_fresh_relational.sql must run on database "velora", connected to "%"', current_database();
  END IF;
END $$;

SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path = public;

-- ============================================================================
-- 1. CORE TABLES (90 Active Tables)
-- ============================================================================

-- Table: public.application_settings (6 columns)
CREATE TABLE IF NOT EXISTS public."application_settings" (
  "key" TEXT PRIMARY KEY,
  "value" TEXT,
  "category" TEXT,
  "description" TEXT,
  "updated_by" TEXT,
  "updated_at" TEXT
);

-- Table: public.approval_requests (21 columns)
CREATE TABLE IF NOT EXISTS public."approval_requests" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "entity_type" TEXT,
  "entity_id" TEXT,
  "module_code" TEXT,
  "title" TEXT,
  "requested_by" TEXT,
  "requested_by_id" TEXT,
  "amount_inr" DOUBLE PRECISION,
  "quantity_mt" DOUBLE PRECISION,
  "current_level" BIGINT,
  "total_levels" BIGINT,
  "approver_role" TEXT,
  "escalation_due_at" TEXT,
  "status" TEXT,
  "decision_by" TEXT,
  "decision_at" TEXT,
  "decision_remarks" TEXT,
  "created_at" TEXT
);

-- Table: public.audit_logs (16 columns)
CREATE TABLE IF NOT EXISTS public."audit_logs" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT,
  "username" TEXT,
  "action" TEXT,
  "module_code" TEXT,
  "record_id" TEXT,
  "document_number" TEXT,
  "company_id" TEXT,
  "mill_id" TEXT,
  "previous_value" TEXT,
  "new_value" TEXT,
  "ip_address" TEXT,
  "request_id" TEXT,
  "result" TEXT,
  "reason" TEXT,
  "created_at" TEXT
);

-- Table: public.backup_history (9 columns)
CREATE TABLE IF NOT EXISTS public."backup_history" (
  "id" TEXT PRIMARY KEY,
  "file_name" TEXT,
  "target_database" TEXT,
  "size_bytes" BIGINT,
  "backup_type" TEXT,
  "integrity_status" TEXT,
  "triggered_by" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.bales (27 columns)
CREATE TABLE IF NOT EXISTS public."bales" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "barcode_qr" TEXT,
  "lot_number" TEXT,
  "batch_id" TEXT,
  "product_id" TEXT,
  "press_date" TEXT,
  "press_shift" TEXT,
  "press_machine" TEXT,
  "packing_spec" TEXT,
  "bags_per_bale" BIGINT,
  "gross_weight_kg" DOUBLE PRECISION,
  "tare_weight_kg" DOUBLE PRECISION,
  "net_weight_kg" DOUBLE PRECISION,
  "avg_bag_weight_g" DOUBLE PRECISION,
  "godown_id" TEXT,
  "bin_location" TEXT,
  "inspection_status" TEXT,
  "stock_status" TEXT,
  "government_order_id" TEXT,
  "delivery_order_id" TEXT,
  "dispatch_id" TEXT,
  "remarks" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.broker_commission_accruals (18 columns)
CREATE TABLE IF NOT EXISTS public."broker_commission_accruals" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "broker_id" TEXT,
  "contract_id" TEXT,
  "invoice_id" TEXT,
  "accrual_date" TEXT,
  "eligible_sales_inr" DOUBLE PRECISION,
  "eligible_qty_mt" DOUBLE PRECISION,
  "commission_basis" TEXT,
  "commission_rate" DOUBLE PRECISION,
  "commission_amount_inr" DOUBLE PRECISION,
  "tds_inr" DOUBLE PRECISION,
  "net_payable_inr" DOUBLE PRECISION,
  "paid_date" TEXT,
  "payment_ref" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.brokerage_rules (12 columns)
CREATE TABLE IF NOT EXISTS public."brokerage_rules" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "broker_id" TEXT,
  "product_category" TEXT,
  "basis" TEXT,
  "rate_value" DOUBLE PRECISION,
  "eligibility_stage" TEXT,
  "valid_from" TEXT,
  "valid_to" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.brokers (15 columns)
CREATE TABLE IF NOT EXISTS public."brokers" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "territory_id" TEXT,
  "gstin" TEXT,
  "pan" TEXT,
  "contact_person" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "commission_basis" TEXT,
  "commission_rate" DOUBLE PRECISION,
  "settlement_trigger" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.commercial_terms (8 columns)
CREATE TABLE IF NOT EXISTS public."commercial_terms" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "incoterm" TEXT,
  "freight_responsibility" TEXT,
  "insurance_responsibility" TEXT,
  "description" TEXT,
  "status" TEXT
);

-- Table: public.companies (16 columns)
CREATE TABLE IF NOT EXISTS public."companies" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "legal_name" TEXT,
  "gstin" TEXT,
  "pan" TEXT,
  "cin" TEXT,
  "state" TEXT,
  "city" TEXT,
  "address" TEXT,
  "base_currency" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "status" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.contract_amendments (17 columns)
CREATE TABLE IF NOT EXISTS public."contract_amendments" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "contract_id" TEXT,
  "amendment_no" BIGINT,
  "amendment_date" TEXT,
  "previous_qty_mt" DOUBLE PRECISION,
  "new_qty_mt" DOUBLE PRECISION,
  "previous_rate" DOUBLE PRECISION,
  "new_rate" DOUBLE PRECISION,
  "previous_valid_to" TEXT,
  "new_valid_to" TEXT,
  "reason" TEXT,
  "status" TEXT,
  "created_by" TEXT,
  "approved_by" TEXT,
  "created_at" TEXT
);

-- Table: public.contract_cost_sheets (18 columns)
CREATE TABLE IF NOT EXISTS public."contract_cost_sheets" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "contract_id" TEXT,
  "product_id" TEXT,
  "quantity_mt" DOUBLE PRECISION,
  "raw_jute_cost_inr" DOUBLE PRECISION,
  "batching_oil_stores_inr" DOUBLE PRECISION,
  "labour_conversion_inr" DOUBLE PRECISION,
  "power_overhead_inr" DOUBLE PRECISION,
  "packing_baling_inr" DOUBLE PRECISION,
  "freight_logistics_inr" DOUBLE PRECISION,
  "brokerage_expense_inr" DOUBLE PRECISION,
  "total_expenditure_inr" DOUBLE PRECISION,
  "cost_per_mt_inr" DOUBLE PRECISION,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.contract_rate_adjustments (12 columns)
CREATE TABLE IF NOT EXISTS public."contract_rate_adjustments" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "contract_id" TEXT,
  "adjustment_date" TEXT,
  "original_rate_inr" DOUBLE PRECISION,
  "revised_rate_inr" DOUBLE PRECISION,
  "applicable_qty_mt" DOUBLE PRECISION,
  "difference_value_inr" DOUBLE PRECISION,
  "reason" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.credit_debit_notes (15 columns)
CREATE TABLE IF NOT EXISTS public."credit_debit_notes" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "note_type" TEXT,
  "note_date" TEXT,
  "customer_id" TEXT,
  "invoice_id" TEXT,
  "reason" TEXT,
  "taxable_amount_inr" DOUBLE PRECISION,
  "gst_amount_inr" DOUBLE PRECISION,
  "total_amount_inr" DOUBLE PRECISION,
  "status" TEXT,
  "irn_no" TEXT,
  "created_by" TEXT,
  "created_at" TEXT
);

-- Table: public.currencies (6 columns)
CREATE TABLE IF NOT EXISTS public."currencies" (
  "code" TEXT PRIMARY KEY,
  "name" TEXT,
  "symbol" TEXT,
  "exchange_rate_to_inr" DOUBLE PRECISION,
  "effective_date" TEXT,
  "status" TEXT
);

-- Table: public.customer_communications (11 columns)
CREATE TABLE IF NOT EXISTS public."customer_communications" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "customer_id" TEXT,
  "comm_date" TEXT,
  "channel" TEXT,
  "subject" TEXT,
  "summary" TEXT,
  "owner_name" TEXT,
  "follow_up_date" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.customer_complaints (14 columns)
CREATE TABLE IF NOT EXISTS public."customer_complaints" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "complaint_date" TEXT,
  "customer_id" TEXT,
  "sales_order_id" TEXT,
  "category" TEXT,
  "severity" TEXT,
  "description" TEXT,
  "resolution_notes" TEXT,
  "owner_name" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.customer_receipts (19 columns)
CREATE TABLE IF NOT EXISTS public."customer_receipts" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "financial_year_id" TEXT,
  "document_number" TEXT,
  "receipt_date" TEXT,
  "receipt_type" TEXT,
  "customer_id" TEXT,
  "invoice_id" TEXT,
  "contract_id" TEXT,
  "payment_mode" TEXT,
  "bank_reference" TEXT,
  "amount_inr" DOUBLE PRECISION,
  "allocated_amount_inr" DOUBLE PRECISION,
  "unallocated_amount_inr" DOUBLE PRECISION,
  "status" TEXT,
  "remarks" TEXT,
  "created_by" TEXT,
  "created_at" TEXT
);

-- Table: public.customers (24 columns)
CREATE TABLE IF NOT EXISTS public."customers" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "segment" TEXT,
  "gstin" TEXT,
  "gst_state_code" TEXT,
  "pan" TEXT,
  "kyc_status" TEXT,
  "territory_id" TEXT,
  "address1" TEXT,
  "address2" TEXT,
  "city" TEXT,
  "state" TEXT,
  "country" TEXT,
  "contact_person" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "payment_term_id" TEXT,
  "credit_limit_inr" DOUBLE PRECISION,
  "credit_exposure_inr" DOUBLE PRECISION,
  "is_credit_blocked" BIGINT,
  "tds_tcs_flag" TEXT DEFAULT 'None',
  "is_above_50l" BIGINT DEFAULT 0,
  "cumulative_sale_inr" DOUBLE PRECISION DEFAULT 0,
  "sales_executive" TEXT,
  "retained_from_prior_fy" BIGINT,
  "rate_basis" TEXT DEFAULT 'Auto',
  "status" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.delivery_orders (22 columns)
CREATE TABLE IF NOT EXISTS public."delivery_orders" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "do_date" TEXT,
  "valid_until" TEXT,
  "sales_order_id" TEXT,
  "contract_id" TEXT,
  "government_order_id" TEXT,
  "customer_id" TEXT,
  "product_id" TEXT,
  "godown_id" TEXT,
  "ordered_bales" BIGINT,
  "allocated_bales" BIGINT,
  "dispatched_bales" BIGINT,
  "quantity_mt" DOUBLE PRECISION,
  "transporter_id" TEXT,
  "vehicle_number" TEXT,
  "status" TEXT,
  "remarks" TEXT,
  "created_by" TEXT,
  "created_at" TEXT
);

-- Table: public.delivery_schedules (15 columns)
CREATE TABLE IF NOT EXISTS public."delivery_schedules" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "contract_id" TEXT,
  "sales_order_id" TEXT,
  "customer_id" TEXT,
  "product_id" TEXT,
  "scheduled_date" TEXT,
  "planned_qty_mt" DOUBLE PRECISION,
  "dispatched_qty_mt" DOUBLE PRECISION,
  "destination" TEXT,
  "priority" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.departments (7 columns)
CREATE TABLE IF NOT EXISTS public."departments" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "head_name" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.discount_rules (11 columns)
CREATE TABLE IF NOT EXISTS public."discount_rules" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "rule_type" TEXT,
  "min_qty_mt" DOUBLE PRECISION,
  "discount_pct" DOUBLE PRECISION,
  "valid_from" TEXT,
  "valid_to" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.dispatches (34 columns)
CREATE TABLE IF NOT EXISTS public."dispatches" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "financial_year_id" TEXT,
  "document_number" TEXT,
  "dispatch_date" TEXT,
  "contract_id" TEXT,
  "sales_order_id" TEXT,
  "customer_id" TEXT,
  "product_id" TEXT,
  "batch_id" TEXT,
  "transporter_id" TEXT,
  "vehicle_number" TEXT,
  "lr_number" TEXT,
  "gate_entry_time" TEXT,
  "gate_exit_time" TEXT,
  "bales_loaded" BIGINT,
  "planned_qty_mt" DOUBLE PRECISION,
  "dispatched_qty_mt" DOUBLE PRECISION,
  "received_qty_mt" DOUBLE PRECISION,
  "shortage_qty_mt" DOUBLE PRECISION,
  "excess_qty_mt" DOUBLE PRECISION,
  "agreed_freight_inr" DOUBLE PRECISION,
  "actual_freight_inr" DOUBLE PRECISION,
  "expected_delivery_date" TEXT,
  "actual_delivery_date" TEXT,
  "delivered_on_time" BIGINT,
  "pod_status" TEXT,
  "government_order_id" TEXT,
  "delivery_order_id" TEXT,
  "invoiced" BIGINT,
  "status" TEXT,
  "created_by" TEXT,
  "created_at" TEXT
);

-- Table: public.documents (14 columns)
CREATE TABLE IF NOT EXISTS public."documents" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "title" TEXT,
  "doc_category" TEXT,
  "linked_entity_type" TEXT,
  "linked_entity_ref" TEXT,
  "file_name" TEXT,
  "mime_type" TEXT,
  "file_size_kb" BIGINT,
  "version_no" BIGINT,
  "uploaded_by" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.enquiries (15 columns)
CREATE TABLE IF NOT EXISTS public."enquiries" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "enquiry_date" TEXT,
  "customer_id" TEXT,
  "broker_id" TEXT,
  "product_id" TEXT,
  "quantity_mt" DOUBLE PRECISION,
  "target_rate_inr" DOUBLE PRECISION,
  "delivery_timeline" TEXT,
  "converted_to_quote" BIGINT,
  "status" TEXT,
  "remarks" TEXT,
  "created_at" TEXT
);

-- Table: public.export_orders (27 columns)
CREATE TABLE IF NOT EXISTS public."export_orders" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "contract_id" TEXT,
  "customer_id" TEXT,
  "product_id" TEXT,
  "order_date" TEXT,
  "destination_country" TEXT,
  "loading_port" TEXT,
  "discharge_port" TEXT,
  "incoterm" TEXT,
  "container_type" TEXT,
  "container_number" TEXT,
  "shipping_line" TEXT,
  "vessel_etd" TEXT,
  "lc_number" TEXT,
  "lc_bank" TEXT,
  "lc_expiry_date" TEXT,
  "currency" TEXT,
  "exchange_rate" DOUBLE PRECISION,
  "foreign_value" DOUBLE PRECISION,
  "inr_value" DOUBLE PRECISION,
  "quantity_mt" DOUBLE PRECISION,
  "shipping_bill_no" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.financial_years (9 columns)
CREATE TABLE IF NOT EXISTS public."financial_years" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "label" TEXT,
  "start_date" TEXT,
  "end_date" TEXT,
  "is_active" BIGINT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.gate_passes (25 columns)
CREATE TABLE IF NOT EXISTS public."gate_passes" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "pass_type" TEXT,
  "pass_date" TEXT,
  "dispatch_id" TEXT,
  "delivery_order_id" TEXT,
  "vehicle_number" TEXT,
  "driver_name" TEXT,
  "driver_license" TEXT,
  "driver_phone" TEXT,
  "transporter_id" TEXT,
  "bales_count" BIGINT,
  "net_weight_kg" DOUBLE PRECISION,
  "invoice_verified" BIGINT,
  "eway_verified" BIGINT,
  "pdlsc_verified" BIGINT,
  "seal_number" TEXT,
  "security_officer" TEXT,
  "entry_time" TEXT,
  "exit_time" TEXT,
  "status" TEXT,
  "remarks" TEXT,
  "created_at" TEXT
);

-- Table: public.godowns (12 columns)
CREATE TABLE IF NOT EXISTS public."godowns" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "godown_type" TEXT,
  "bin_zones" TEXT,
  "capacity_bales" BIGINT,
  "capacity_mt" DOUBLE PRECISION,
  "supervisor_name" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.government_orders (32 columns)
CREATE TABLE IF NOT EXISTS public."government_orders" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "jco_indent_number" TEXT,
  "allocation_month" TEXT,
  "agency_name" TEXT,
  "consignee_name" TEXT,
  "contract_id" TEXT,
  "product_id" TEXT,
  "order_date" TEXT,
  "delivery_deadline" TEXT,
  "allocated_bales" BIGINT,
  "bags_per_bale" BIGINT,
  "allocated_bags" BIGINT,
  "ordered_qty_mt" DOUBLE PRECISION,
  "delivered_qty_mt" DOUBLE PRECISION,
  "pending_qty_mt" DOUBLE PRECISION,
  "rate_per_mt_inr" DOUBLE PRECISION,
  "total_value_inr" DOUBLE PRECISION,
  "inspection_agency" TEXT,
  "icall_number" TEXT,
  "icall_date" TEXT,
  "inote_number" TEXT,
  "inote_date" TEXT,
  "inote_status" TEXT,
  "loading_supervision_required" BIGINT,
  "pdlsc_status" TEXT,
  "printing_instructions" TEXT,
  "packing_instructions" TEXT,
  "quality_type" TEXT,
  "indentor" TEXT,
  "jute_linkage" TEXT,
  "delivery_mode" TEXT,
  "extension_date" TEXT,
  "mill_name" TEXT,
  "colour_code" TEXT,
  "is_deleted" BIGINT DEFAULT 0,
  "delete_reason" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.inventory_batches (19 columns)
CREATE TABLE IF NOT EXISTS public."inventory_batches" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "warehouse_id" TEXT,
  "batch_number" TEXT,
  "lot_number" TEXT,
  "product_id" TEXT,
  "grade_id" TEXT,
  "manufactured_date" TEXT,
  "total_qty_mt" DOUBLE PRECISION,
  "reserved_qty_mt" DOUBLE PRECISION,
  "available_qty_mt" DOUBLE PRECISION,
  "blocked_qty_mt" DOUBLE PRECISION,
  "bales_count" BIGINT,
  "standard_weight_kg" DOUBLE PRECISION,
  "actual_weight_kg" DOUBLE PRECISION,
  "quality_status" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.laboratory_tests (18 columns)
CREATE TABLE IF NOT EXISTS public."laboratory_tests" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "certificate_number" TEXT,
  "inspection_id" TEXT,
  "batch_id" TEXT,
  "product_id" TEXT,
  "test_date" TEXT,
  "moisture_pct" DOUBLE PRECISION,
  "max_moisture_allowed_pct" DOUBLE PRECISION,
  "measured_gsm" DOUBLE PRECISION,
  "tensile_strength_kgf" DOUBLE PRECISION,
  "oil_content_pct" DOUBLE PRECISION,
  "compliance_status" TEXT,
  "lab_chemist" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.leads (15 columns)
CREATE TABLE IF NOT EXISTS public."leads" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "company_name" TEXT,
  "contact_name" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "segment" TEXT,
  "source" TEXT,
  "product_interest" TEXT,
  "estimated_qty_mt" DOUBLE PRECISION,
  "estimated_value_inr" DOUBLE PRECISION,
  "assigned_to" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.login_attempts (7 columns)
CREATE TABLE IF NOT EXISTS public."login_attempts" (
  "id" TEXT PRIMARY KEY,
  "username_or_email" TEXT,
  "user_id" TEXT,
  "ip_address" TEXT,
  "success" BIGINT,
  "failure_reason" TEXT,
  "created_at" TEXT
);

-- Table: public.market_intelligence (12 columns)
CREATE TABLE IF NOT EXISTS public."market_intelligence" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "record_date" TEXT,
  "product_category" TEXT,
  "grade_name" TEXT,
  "competitor_name" TEXT,
  "market_hub" TEXT,
  "competitor_rate_inr" DOUBLE PRECISION,
  "velora_rate_inr" DOUBLE PRECISION,
  "trend" TEXT,
  "notes" TEXT,
  "created_at" TEXT
);

-- Table: public.market_rates (11 columns)
CREATE TABLE IF NOT EXISTS public."market_rates" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "rate_date" TEXT,
  "product_id" TEXT,
  "grade_id" TEXT,
  "market_name" TEXT,
  "rate_per_mt_inr" DOUBLE PRECISION,
  "previous_rate_inr" DOUBLE PRECISION,
  "change_pct" DOUBLE PRECISION,
  "source" TEXT,
  "created_at" TEXT
);

-- Table: public.material_requirements (15 columns)
CREATE TABLE IF NOT EXISTS public."material_requirements" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "production_plan_id" TEXT,
  "material_name" TEXT,
  "material_grade" TEXT,
  "required_qty_mt" DOUBLE PRECISION,
  "available_stock_mt" DOUBLE PRECISION,
  "procurement_qty_mt" DOUBLE PRECISION,
  "estimated_cost_inr" DOUBLE PRECISION,
  "procurement_ref" TEXT,
  "required_by_date" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.mills (13 columns)
CREATE TABLE IF NOT EXISTS public."mills" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "location" TEXT,
  "state" TEXT,
  "installed_spindles" BIGINT,
  "installed_looms" BIGINT,
  "daily_capacity_mt" DOUBLE PRECISION,
  "mill_head" TEXT,
  "status" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.modules (7 columns)
CREATE TABLE IF NOT EXISTS public."modules" (
  "code" TEXT PRIMARY KEY,
  "parent_code" TEXT,
  "name" TEXT,
  "route" TEXT,
  "section_label" TEXT,
  "is_admin_only" BIGINT,
  "sort_order" BIGINT
);

-- Table: public.notifications (10 columns)
CREATE TABLE IF NOT EXISTS public."notifications" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "user_id" TEXT,
  "alert_type" TEXT,
  "severity" TEXT,
  "title" TEXT,
  "message" TEXT,
  "route" TEXT,
  "is_read" BIGINT,
  "created_at" TEXT
);

-- Table: public.opportunities (15 columns)
CREATE TABLE IF NOT EXISTS public."opportunities" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "lead_id" TEXT,
  "customer_id" TEXT,
  "title" TEXT,
  "product_id" TEXT,
  "stage" TEXT,
  "probability_pct" DOUBLE PRECISION,
  "expected_qty_mt" DOUBLE PRECISION,
  "expected_value_inr" DOUBLE PRECISION,
  "expected_close_date" TEXT,
  "owner_name" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.packaging_types (8 columns)
CREATE TABLE IF NOT EXISTS public."packaging_types" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "standard_bale_weight_kg" DOUBLE PRECISION,
  "pieces_per_bale" BIGINT,
  "strapping_spec" TEXT,
  "moisture_allowance_pct" DOUBLE PRECISION,
  "status" TEXT
);

-- Table: public.password_reset_tokens (6 columns)
CREATE TABLE IF NOT EXISTS public."password_reset_tokens" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT,
  "reset_token_hash" TEXT,
  "expires_at" TEXT,
  "used_at" TEXT,
  "created_at" TEXT
);

-- Table: public.payment_terms (8 columns)
CREATE TABLE IF NOT EXISTS public."payment_terms" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "credit_days" BIGINT,
  "advance_pct" DOUBLE PRECISION,
  "lc_required" BIGINT,
  "description" TEXT,
  "status" TEXT
);

-- Table: public.pdlsc_certificates (21 columns)
CREATE TABLE IF NOT EXISTS public."pdlsc_certificates" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "government_order_id" TEXT,
  "dispatch_id" TEXT,
  "inspection_agency" TEXT,
  "supervisor_name" TEXT,
  "icall_number" TEXT,
  "inote_number" TEXT,
  "accepted_lot_ref" TEXT,
  "supervised_bales" BIGINT,
  "bags_per_bale" BIGINT,
  "vehicle_number" TEXT,
  "vehicle_condition" TEXT,
  "seal_numbers" TEXT,
  "loading_date" TEXT,
  "status" TEXT,
  "remarks" TEXT,
  "created_by" TEXT,
  "created_at" TEXT
);

-- Table: public.permission_change_logs (7 columns)
CREATE TABLE IF NOT EXISTS public."permission_change_logs" (
  "id" TEXT PRIMARY KEY,
  "target_type" TEXT,
  "target_id" TEXT,
  "target_name" TEXT,
  "changed_by" TEXT,
  "summary" TEXT,
  "created_at" TEXT
);

-- Table: public.price_conditions (7 columns)
CREATE TABLE IF NOT EXISTS public."price_conditions" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "condition_type" TEXT,
  "calculation_method" TEXT,
  "default_value" DOUBLE PRECISION,
  "status" TEXT
);

-- Table: public.price_negotiations (13 columns)
CREATE TABLE IF NOT EXISTS public."price_negotiations" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "quotation_id" TEXT,
  "customer_id" TEXT,
  "round_no" BIGINT,
  "negotiation_date" TEXT,
  "offered_rate_inr" DOUBLE PRECISION,
  "customer_counter_rate_inr" DOUBLE PRECISION,
  "agreed_rate_inr" DOUBLE PRECISION,
  "negotiated_by" TEXT,
  "status" TEXT,
  "remarks" TEXT,
  "created_at" TEXT
);

-- Table: public.product_grades (8 columns)
CREATE TABLE IF NOT EXISTS public."product_grades" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "category" TEXT,
  "bis_standard" TEXT,
  "moisture_max_pct" DOUBLE PRECISION,
  "description" TEXT,
  "status" TEXT
);

-- Table: public.product_samples (13 columns)
CREATE TABLE IF NOT EXISTS public."product_samples" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "customer_id" TEXT,
  "product_id" TEXT,
  "dispatch_date" TEXT,
  "sample_qty_kg" DOUBLE PRECISION,
  "courier_ref" TEXT,
  "lab_report_ref" TEXT,
  "customer_feedback" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.product_specifications (13 columns)
CREATE TABLE IF NOT EXISTS public."product_specifications" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "category" TEXT,
  "gsm" DOUBLE PRECISION,
  "yarn_count" TEXT,
  "ply" BIGINT,
  "width_inch" DOUBLE PRECISION,
  "length_inch" DOUBLE PRECISION,
  "standard_weight_g" DOUBLE PRECISION,
  "weight_tolerance_pct" DOUBLE PRECISION,
  "porter_shot" TEXT,
  "status" TEXT
);

-- Table: public.production_capacity (11 columns)
CREATE TABLE IF NOT EXISTS public."production_capacity" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "period_label" TEXT,
  "machine_group" TEXT,
  "machine_count" BIGINT,
  "available_capacity_mt" DOUBLE PRECISION,
  "used_capacity_mt" DOUBLE PRECISION,
  "efficiency_pct" DOUBLE PRECISION,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.production_plans (16 columns)
CREATE TABLE IF NOT EXISTS public."production_plans" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "plan_type" TEXT,
  "contract_id" TEXT,
  "sales_order_id" TEXT,
  "product_id" TEXT,
  "plan_period" TEXT,
  "target_qty_mt" DOUBLE PRECISION,
  "actual_qty_mt" DOUBLE PRECISION,
  "atp_qty_mt" DOUBLE PRECISION,
  "start_date" TEXT,
  "end_date" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.products (15 columns)
CREATE TABLE IF NOT EXISTS public."products" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "category" TEXT,
  "grade_id" TEXT,
  "spec_id" TEXT,
  "primary_uom" TEXT,
  "secondary_uom" TEXT,
  "kg_per_secondary_unit" DOUBLE PRECISION,
  "hsn_code" TEXT,
  "gst_rate_pct" DOUBLE PRECISION,
  "standard_rate_inr" DOUBLE PRECISION,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.quality_claims (16 columns)
CREATE TABLE IF NOT EXISTS public."quality_claims" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "claim_type" TEXT,
  "claim_date" TEXT,
  "customer_id" TEXT,
  "contract_id" TEXT,
  "dispatch_id" TEXT,
  "affected_qty_mt" DOUBLE PRECISION,
  "moisture_deduction_pct" DOUBLE PRECISION,
  "claim_amount_inr" DOUBLE PRECISION,
  "root_cause" TEXT,
  "corrective_action" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.qulity_master (7 columns)
CREATE TABLE IF NOT EXISTS public."qulity_master" (
  "BUYERQUALITYID" BIGINT PRIMARY KEY,
  "BUYERQUALITYNAME" TEXT NOT NULL,
  "unit_per_bale" DOUBLE PRECISION DEFAULT 0,
  "unit" TEXT DEFAULT 'Actual',
  "gsm" DOUBLE PRECISION DEFAULT 0,
  "width" DOUBLE PRECISION DEFAULT 0,
  "weight_ton_per_bale" DOUBLE PRECISION DEFAULT 0
);

-- Table: public.quality_inspections (19 columns)
CREATE TABLE IF NOT EXISTS public."quality_inspections" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "inspection_date" TEXT,
  "contract_id" TEXT,
  "sales_order_id" TEXT,
  "batch_id" TEXT,
  "customer_id" TEXT,
  "product_id" TEXT,
  "inspected_qty_mt" DOUBLE PRECISION,
  "accepted_qty_mt" DOUBLE PRECISION,
  "rejected_qty_mt" DOUBLE PRECISION,
  "bis_standard" TEXT,
  "inspector_name" TEXT,
  "result" TEXT,
  "remarks" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.quotations (21 columns)
CREATE TABLE IF NOT EXISTS public."quotations" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "revision_no" BIGINT,
  "enquiry_id" TEXT,
  "rfq_id" TEXT,
  "customer_id" TEXT,
  "broker_id" TEXT,
  "product_id" TEXT,
  "quote_date" TEXT,
  "valid_until" TEXT,
  "quantity_mt" DOUBLE PRECISION,
  "rate_per_mt" DOUBLE PRECISION,
  "currency" TEXT,
  "exchange_rate" DOUBLE PRECISION,
  "discount_pct" DOUBLE PRECISION,
  "freight_per_mt" DOUBLE PRECISION,
  "net_value_inr" DOUBLE PRECISION,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.rfqs (12 columns)
CREATE TABLE IF NOT EXISTS public."rfqs" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "enquiry_id" TEXT,
  "customer_id" TEXT,
  "product_id" TEXT,
  "rfq_date" TEXT,
  "due_date" TEXT,
  "requested_qty_mt" DOUBLE PRECISION,
  "specification_notes" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.role_permissions (6 columns)
CREATE TABLE IF NOT EXISTS public."role_permissions" (
  "id" TEXT PRIMARY KEY,
  "role_id" TEXT,
  "module_code" TEXT,
  "action" TEXT,
  "granted" BIGINT,
  "updated_at" TEXT
);

-- Table: public.roles (9 columns)
CREATE TABLE IF NOT EXISTS public."roles" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "description" TEXT,
  "is_system" BIGINT,
  "is_admin" BIGINT,
  "status" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.sales_budgets (13 columns)
CREATE TABLE IF NOT EXISTS public."sales_budgets" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "financial_year_id" TEXT,
  "document_number" TEXT,
  "period_type" TEXT,
  "period_label" TEXT,
  "product_category" TEXT,
  "budget_qty_mt" DOUBLE PRECISION,
  "budget_value_inr" DOUBLE PRECISION,
  "status" TEXT,
  "created_by" TEXT,
  "created_at" TEXT
);

-- Table: public.sales_contracts (45 columns)
CREATE TABLE IF NOT EXISTS public."sales_contracts" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "financial_year_id" TEXT,
  "document_number" TEXT,
  "external_ref" TEXT,
  "quotation_id" TEXT,
  "contract_date" TEXT,
  "valid_from" TEXT,
  "valid_to" TEXT,
  "customer_id" TEXT,
  "broker_id" TEXT,
  "sales_executive" TEXT,
  "contract_type" TEXT,
  "product_id" TEXT,
  "grade_id" TEXT,
  "original_qty_mt" DOUBLE PRECISION,
  "amended_qty_mt" DOUBLE PRECISION,
  "cancelled_qty_mt" DOUBLE PRECISION,
  "net_contract_qty_mt" DOUBLE PRECISION,
  "delivered_qty_mt" DOUBLE PRECISION,
  "pending_qty_mt" DOUBLE PRECISION,
  "uom" TEXT,
  "rate_per_mt" DOUBLE PRECISION,
  "benchmark_rate_inr" DOUBLE PRECISION,
  "currency" TEXT,
  "exchange_rate" DOUBLE PRECISION,
  "discount_pct" DOUBLE PRECISION,
  "freight_per_mt" DOUBLE PRECISION,
  "tax_pct" DOUBLE PRECISION,
  "total_value_inr" DOUBLE PRECISION,
  "payment_term_id" TEXT,
  "commercial_term_id" TEXT,
  "delivery_location" TEXT,
  "qty_tolerance_pct" DOUBLE PRECISION,
  "quality_tolerance_notes" TEXT,
  "brokerage_rate" DOUBLE PRECISION,
  "brokerage_basis" TEXT,
  "status" TEXT,
  "version" BIGINT,
  "remarks" TEXT,
  "party_contract_no" TEXT,
  "party_contract_date" TEXT,
  "allocation_no" TEXT,
  "allocation_date" TEXT,
  "buyer_quality" TEXT,
  "allocation_qty" DOUBLE PRECISION DEFAULT 0,
  "allocation_uom" TEXT,
  "meters" DOUBLE PRECISION DEFAULT 0,
  "basic_price" DOUBLE PRECISION DEFAULT 0,
  "basic_uom" TEXT,
  "actual_rate" DOUBLE PRECISION DEFAULT 0,
  "actual_uom" TEXT,
  "packing_code" TEXT,
  "packing_name" TEXT,
  "cont_weight_mt" DOUBLE PRECISION DEFAULT 0,
  "cont_rate" DOUBLE PRECISION DEFAULT 0,
  "rate_per_mt_actual" DOUBLE PRECISION DEFAULT 0,
  "is_deleted" BIGINT DEFAULT 0,
  "delete_reason" TEXT,
  "authorised_by_ho" BIGINT DEFAULT 0,
  "created_by" TEXT,
  "approved_by" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.sales_invoices (57 columns)
CREATE TABLE IF NOT EXISTS public."sales_invoices" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "financial_year_id" TEXT,
  "document_number" TEXT,
  "invoice_date" TEXT,
  "due_date" TEXT,
  "sale_channel" TEXT,
  "contract_id" TEXT,
  "sales_order_id" TEXT,
  "dispatch_id" TEXT,
  "customer_id" TEXT,
  "broker_id" TEXT,
  "product_id" TEXT,
  "hsn_code" TEXT,
  "billed_qty_mt" DOUBLE PRECISION,
  "rate_per_mt" DOUBLE PRECISION,
  "currency" TEXT,
  "exchange_rate" DOUBLE PRECISION,
  "gross_value_inr" DOUBLE PRECISION,
  "discount_value_inr" DOUBLE PRECISION,
  "taxable_value_inr" DOUBLE PRECISION,
  "cgst_inr" DOUBLE PRECISION,
  "sgst_inr" DOUBLE PRECISION,
  "igst_inr" DOUBLE PRECISION,
  "freight_charged_inr" DOUBLE PRECISION,
  "total_invoice_inr" DOUBLE PRECISION,
  "paid_amount_inr" DOUBLE PRECISION,
  "outstanding_inr" DOUBLE PRECISION,
  "cogs_inr" DOUBLE PRECISION,
  "einvoice_status" TEXT,
  "eway_bill_status" TEXT,
  "is_posted" BIGINT,
  "status" TEXT,
  "created_by" TEXT,
  "created_at" TEXT,
  "vehicle_no" TEXT,
  "destination" TEXT,
  "transport_mode" TEXT,
  "consignment_no" TEXT,
  "consignment_date" TEXT,
  "ar_no" TEXT,
  "ar_date" TEXT,
  "pla_debit_no" TEXT,
  "pla_date" TEXT,
  "transporter_name" TEXT,
  "transporter_address" TEXT,
  "transporter_gstin" TEXT,
  "shipping_bill_no" TEXT,
  "shipping_bill_date" TEXT,
  "seal_no" TEXT,
  "shipping_pin" TEXT,
  "distance_km" TEXT,
  "shipping_state_code" TEXT,
  "colour_code" TEXT,
  "removal_at" TEXT,
  "remarks" TEXT,
  "is_nafed" BIGINT DEFAULT 0,
  "lorry_pass_no" TEXT,
  "lorry_pass_date" TEXT,
  "proforma_inv_no" TEXT,
  "proforma_inv_date" TEXT,
  "our_bill" TEXT,
  "party_contract_no" TEXT,
  "party_contract_date" TEXT,
  "our_contract_no" TEXT,
  "our_contract_date" TEXT,
  "pcso_no" TEXT,
  "order_qlty" TEXT,
  "pcso_date" TEXT,
  "party_name" TEXT,
  "party_gstin" TEXT,
  "party_state_code" TEXT,
  "party_address" TEXT,
  "party_city" TEXT,
  "party_state" TEXT,
  "shipping_party_name" TEXT,
  "shipping_address" TEXT,
  "broker_name" TEXT,
  "broker_gstin" TEXT,
  "broker_state_code" TEXT,
  "quality_name" TEXT,
  "quality_type" TEXT DEFAULT 'Actual',
  "packing_code" TEXT,
  "packing_name" TEXT,
  "packing_qty" DOUBLE PRECISION DEFAULT 0,
  "packing_unit" TEXT DEFAULT 'Meter',
  "allocation_no" TEXT,
  "no_of_unit" DOUBLE PRECISION DEFAULT 0,
  "unit_name" TEXT DEFAULT 'Bales',
  "quantity_myp" DOUBLE PRECISION DEFAULT 0,
  "quantity_unit" TEXT DEFAULT 'Meter',
  "net_weight_mt" DOUBLE PRECISION DEFAULT 0,
  "p_sht_mt" DOUBLE PRECISION DEFAULT 0,
  "gross_weight_mt" DOUBLE PRECISION DEFAULT 0,
  "p_sht_value" DOUBLE PRECISION DEFAULT 0,
  "rate_value" DOUBLE PRECISION DEFAULT 0,
  "rate_type_pct" DOUBLE PRECISION DEFAULT 100,
  "rate_basis" TEXT DEFAULT 'Auto',
  "rate_uom" TEXT,
  "material_value" DOUBLE PRECISION DEFAULT 0,
  "handling_charge_type" TEXT,
  "handling_charge_val" DOUBLE PRECISION DEFAULT 0,
  "other_charges_sign" TEXT DEFAULT '+',
  "other_charges_val" DOUBLE PRECISION DEFAULT 0,
  "total_dollar" DOUBLE PRECISION DEFAULT 0,
  "conversion_rate" DOUBLE PRECISION DEFAULT 1,
  "branding_charge_ps" DOUBLE PRECISION DEFAULT 0,
  "discount_amount" DOUBLE PRECISION DEFAULT 0,
  "fob_value" DOUBLE PRECISION DEFAULT 0,
  "cgst_pct" DOUBLE PRECISION DEFAULT 0,
  "sgst_pct" DOUBLE PRECISION DEFAULT 0,
  "igst_pct" DOUBLE PRECISION DEFAULT 0,
  "tcs_amount" DOUBLE PRECISION DEFAULT 0,
  "waybill_no" TEXT,
  "irn_no" TEXT,
  "irn_status" TEXT DEFAULT 'Pending',
  "delete_reason" TEXT,
  "is_deleted" BIGINT DEFAULT 0,
  "last_mod_date" TEXT,
  "is_misc" BIGINT DEFAULT 0
);

-- Table: public.sales_orders (29 columns)
CREATE TABLE IF NOT EXISTS public."sales_orders" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "financial_year_id" TEXT,
  "document_number" TEXT,
  "order_type" TEXT,
  "contract_id" TEXT,
  "order_date" TEXT,
  "requested_delivery_date" TEXT,
  "customer_id" TEXT,
  "broker_id" TEXT,
  "product_id" TEXT,
  "ordered_qty_mt" DOUBLE PRECISION,
  "delivered_qty_mt" DOUBLE PRECISION,
  "open_qty_mt" DOUBLE PRECISION,
  "secondary_qty" DOUBLE PRECISION,
  "secondary_uom" TEXT,
  "rate_per_mt" DOUBLE PRECISION,
  "currency" TEXT,
  "exchange_rate" DOUBLE PRECISION,
  "order_value_inr" DOUBLE PRECISION,
  "credit_check_status" TEXT,
  "stock_status" TEXT,
  "delivered_on_time" BIGINT,
  "delivered_in_full" BIGINT,
  "status" TEXT,
  "created_by" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.sales_returns (17 columns)
CREATE TABLE IF NOT EXISTS public."sales_returns" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "return_date" TEXT,
  "customer_id" TEXT,
  "invoice_id" TEXT,
  "contract_id" TEXT,
  "product_id" TEXT,
  "returned_qty_mt" DOUBLE PRECISION,
  "approved_replacement_qty_mt" DOUBLE PRECISION,
  "replaced_qty_mt" DOUBLE PRECISION,
  "return_value_inr" DOUBLE PRECISION,
  "reason" TEXT,
  "inspection_result" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.sales_targets (14 columns)
CREATE TABLE IF NOT EXISTS public."sales_targets" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "financial_year_id" TEXT,
  "document_number" TEXT,
  "target_dimension" TEXT,
  "dimension_name" TEXT,
  "period_label" TEXT,
  "target_qty_mt" DOUBLE PRECISION,
  "target_value_inr" DOUBLE PRECISION,
  "achieved_qty_mt" DOUBLE PRECISION,
  "achieved_value_inr" DOUBLE PRECISION,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.saved_reports (9 columns)
CREATE TABLE IF NOT EXISTS public."saved_reports" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT,
  "report_code" TEXT,
  "name" TEXT,
  "filters_json" TEXT,
  "columns_json" TEXT,
  "schedule_cron" TEXT,
  "recipients" TEXT,
  "created_at" TEXT
);

-- Table: public.stock_reservations (14 columns)
CREATE TABLE IF NOT EXISTS public."stock_reservations" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "batch_id" TEXT,
  "contract_id" TEXT,
  "sales_order_id" TEXT,
  "customer_id" TEXT,
  "reserved_qty_mt" DOUBLE PRECISION,
  "reserved_bales" BIGINT,
  "reserved_date" TEXT,
  "expires_on" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.tenders (14 columns)
CREATE TABLE IF NOT EXISTS public."tenders" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "tender_ref" TEXT,
  "issuing_authority" TEXT,
  "tender_type" TEXT,
  "product_id" TEXT,
  "submission_date" TEXT,
  "tender_qty_mt" DOUBLE PRECISION,
  "bid_rate_inr" DOUBLE PRECISION,
  "emd_amount_inr" DOUBLE PRECISION,
  "status" TEXT,
  "remarks" TEXT,
  "created_at" TEXT
);

-- Table: public.territories (10 columns)
CREATE TABLE IF NOT EXISTS public."territories" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "region" TEXT,
  "state" TEXT,
  "country" TEXT,
  "manager_name" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.transporters (12 columns)
CREATE TABLE IF NOT EXISTS public."transporters" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "gstin" TEXT,
  "address" TEXT,
  "contact_person" TEXT,
  "phone" TEXT,
  "rate_per_mt_km" DOUBLE PRECISION,
  "vehicle_fleet_size" BIGINT,
  "on_time_rating" DOUBLE PRECISION,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.unit_master (10 columns)
CREATE TABLE IF NOT EXISTS public."unit_master" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "unit_type" TEXT DEFAULT 'Measurement',
  "category" TEXT DEFAULT 'Count',
  "base_factor_kg" DOUBLE PRECISION,
  "sort_order" BIGINT DEFAULT 100,
  "status" TEXT DEFAULT 'Active',
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.units_of_measure (11 columns)
CREATE TABLE IF NOT EXISTS public."units_of_measure" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT,
  "name" TEXT,
  "unit_type" TEXT DEFAULT 'Measurement',
  "category" TEXT,
  "base_factor_kg" DOUBLE PRECISION,
  "is_product_specific" BIGINT,
  "sort_order" BIGINT DEFAULT 100,
  "status" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.user_company_access (2 columns)
CREATE TABLE IF NOT EXISTS public."user_company_access" (
  "user_id" TEXT,
  "company_id" TEXT,
  PRIMARY KEY ("user_id", "company_id")
);

-- Table: public.user_mill_access (2 columns)
CREATE TABLE IF NOT EXISTS public."user_mill_access" (
  "user_id" TEXT,
  "mill_id" TEXT,
  PRIMARY KEY ("user_id", "mill_id")
);

-- Table: public.user_permissions (7 columns)
CREATE TABLE IF NOT EXISTS public."user_permissions" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT,
  "module_code" TEXT,
  "action" TEXT,
  "effect" TEXT,
  "updated_by" TEXT,
  "updated_at" TEXT
);

-- Table: public.user_preferences (6 columns)
CREATE TABLE IF NOT EXISTS public."user_preferences" (
  "user_id" TEXT PRIMARY KEY,
  "theme" TEXT,
  "number_format" TEXT,
  "dashboard_widgets" TEXT,
  "table_configs" TEXT,
  "updated_at" TEXT
);

-- Table: public.user_sessions (10 columns)
CREATE TABLE IF NOT EXISTS public."user_sessions" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT,
  "token_hash" TEXT,
  "ip_address" TEXT,
  "user_agent" TEXT,
  "remember_me" BIGINT,
  "expires_at" TEXT,
  "revoked_at" TEXT,
  "created_at" TEXT,
  "last_seen_at" TEXT
);

-- Table: public.users (23 columns)
CREATE TABLE IF NOT EXISTS public."users" (
  "id" TEXT PRIMARY KEY,
  "employee_code" TEXT,
  "full_name" TEXT,
  "username" TEXT,
  "email" TEXT,
  "mobile" TEXT,
  "designation" TEXT,
  "department_id" TEXT,
  "default_company_id" TEXT,
  "default_mill_id" TEXT,
  "role_id" TEXT,
  "password_hash" TEXT,
  "password_salt" TEXT,
  "must_change_password" BIGINT,
  "mfa_enabled" BIGINT,
  "mfa_secret" TEXT,
  "failed_login_count" BIGINT,
  "locked_until" TEXT,
  "account_expires_at" TEXT,
  "status" TEXT,
  "last_login_at" TEXT,
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.weighbridge_records (20 columns)
CREATE TABLE IF NOT EXISTS public."weighbridge_records" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "document_number" TEXT,
  "dispatch_id" TEXT,
  "vehicle_number" TEXT,
  "weighbridge_ref" TEXT,
  "capture_mode" TEXT,
  "gross_weight_kg" DOUBLE PRECISION,
  "tare_weight_kg" DOUBLE PRECISION,
  "net_weight_kg" DOUBLE PRECISION,
  "standard_weight_kg" DOUBLE PRECISION,
  "variance_kg" DOUBLE PRECISION,
  "variance_pct" DOUBLE PRECISION,
  "tolerance_pct" DOUBLE PRECISION,
  "within_tolerance" BIGINT,
  "operator_name" TEXT,
  "weighment_time" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.Packing_Master (8 columns)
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

-- Table: public.sales_allocations (39 columns)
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

-- Table: public.proforma_invoices (64 columns)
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

-- Table: public.iw_entries (18 columns)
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

-- Table: public.freight_entries (13 columns)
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

-- Table: public.jc_tds_entries (15 columns)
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

-- Table: public.export_arn_entries (7 columns)
CREATE TABLE IF NOT EXISTS public."export_arn_entries" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "arn_no" TEXT,
  "effective_date" TEXT,
  "status" TEXT DEFAULT 'Active',
  "created_at" TEXT,
  "updated_at" TEXT
);

-- Table: public.pack_stock_entries (16 columns)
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

-- ============================================================================
-- 2. RELATIONAL FOREIGN KEY CONSTRAINTS (Idempotent ALTER TABLE Guards)
-- ============================================================================
DO $$
DECLARE
  fk RECORD;
BEGIN
  FOR fk IN SELECT * FROM (VALUES
    -- Organization & RBAC Hierarchy
    ('mills', 'fk_mills_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('financial_years', 'fk_fy_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('departments', 'fk_departments_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('users', 'fk_users_department', 'FOREIGN KEY ("department_id") REFERENCES public."departments"("id") ON DELETE SET NULL'),
    ('users', 'fk_users_company', 'FOREIGN KEY ("default_company_id") REFERENCES public."companies"("id") ON DELETE SET NULL'),
    ('users', 'fk_users_mill', 'FOREIGN KEY ("default_mill_id") REFERENCES public."mills"("id") ON DELETE SET NULL'),
    ('users', 'fk_users_role', 'FOREIGN KEY ("role_id") REFERENCES public."roles"("id") ON DELETE RESTRICT'),
    ('role_permissions', 'fk_role_perms_role', 'FOREIGN KEY ("role_id") REFERENCES public."roles"("id") ON DELETE CASCADE'),
    ('user_permissions', 'fk_user_perms_user', 'FOREIGN KEY ("user_id") REFERENCES public."users"("id") ON DELETE CASCADE'),
    ('user_company_access', 'fk_uca_user', 'FOREIGN KEY ("user_id") REFERENCES public."users"("id") ON DELETE CASCADE'),
    ('user_company_access', 'fk_uca_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('user_mill_access', 'fk_uma_user', 'FOREIGN KEY ("user_id") REFERENCES public."users"("id") ON DELETE CASCADE'),
    ('user_mill_access', 'fk_uma_mill', 'FOREIGN KEY ("mill_id") REFERENCES public."mills"("id") ON DELETE CASCADE'),
    ('user_sessions', 'fk_user_sessions_user', 'FOREIGN KEY ("user_id") REFERENCES public."users"("id") ON DELETE CASCADE'),
    ('user_preferences', 'fk_user_prefs_user', 'FOREIGN KEY ("user_id") REFERENCES public."users"("id") ON DELETE CASCADE'),
    ('password_reset_tokens', 'fk_pwd_reset_user', 'FOREIGN KEY ("user_id") REFERENCES public."users"("id") ON DELETE CASCADE'),
    ('saved_reports', 'fk_saved_reports_user', 'FOREIGN KEY ("user_id") REFERENCES public."users"("id") ON DELETE CASCADE'),

    -- Commercial Masters Scoped to Company
    ('territories', 'fk_territories_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('customers', 'fk_customers_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('brokers', 'fk_brokers_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('godowns', 'fk_godowns_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('transporters', 'fk_transporters_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('products', 'fk_products_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),

    -- Contracts & Child Document Relations
    ('sales_contracts', 'fk_sales_contracts_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('contract_amendments', 'fk_contract_amendments_contract', 'FOREIGN KEY ("contract_id") REFERENCES public."sales_contracts"("id") ON DELETE CASCADE'),
    ('contract_rate_adjustments', 'fk_contract_rate_adj_contract', 'FOREIGN KEY ("contract_id") REFERENCES public."sales_contracts"("id") ON DELETE CASCADE'),
    ('contract_cost_sheets', 'fk_contract_cost_sheets_contract', 'FOREIGN KEY ("contract_id") REFERENCES public."sales_contracts"("id") ON DELETE CASCADE'),

    -- Orders, Allocations, Billing, Inventory & Dispatch Scoped to Company
    ('sales_orders', 'fk_sales_orders_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('sales_allocations', 'fk_sales_allocations_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('proforma_invoices', 'fk_proforma_invoices_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('sales_invoices', 'fk_sales_invoices_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('customer_receipts', 'fk_customer_receipts_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('credit_debit_notes', 'fk_credit_debit_notes_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('government_orders', 'fk_government_orders_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('pdlsc_certificates', 'fk_pdlsc_gov_order', 'FOREIGN KEY ("government_order_id") REFERENCES public."government_orders"("id") ON DELETE SET NULL'),
    ('delivery_orders', 'fk_delivery_orders_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('bales', 'fk_bales_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('inventory_batches', 'fk_inventory_batches_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('dispatches', 'fk_dispatches_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('weighbridge_records', 'fk_weighbridge_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('gate_passes', 'fk_gate_passes_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('iw_entries', 'fk_iw_entries_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('freight_entries', 'fk_freight_entries_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('jc_tds_entries', 'fk_jc_tds_entries_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('export_arn_entries', 'fk_export_arn_entries_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE'),
    ('pack_stock_entries', 'fk_pack_stock_entries_company', 'FOREIGN KEY ("company_id") REFERENCES public."companies"("id") ON DELETE CASCADE')
  ) AS t(tbl, con, def) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = fk.con
        AND conrelid = format('public.%I', fk.tbl)::regclass
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I %s', fk.tbl, fk.con, fk.def);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 3. PERFORMANCE & LOOKUP INDEXES
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON public."users" (LOWER("username"));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON public."users" (LOWER("email"));
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON public."user_sessions" ("token_hash");
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON public."user_sessions" ("user_id");
CREATE INDEX IF NOT EXISTS idx_role_permissions_role_mod ON public."role_permissions" ("role_id", "module_code");
CREATE INDEX IF NOT EXISTS idx_user_permissions_user_mod ON public."user_permissions" ("user_id", "module_code");
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public."audit_logs" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public."notifications" ("user_id", "is_read");
CREATE INDEX IF NOT EXISTS idx_customers_company_name ON public."customers" ("company_id", "name");
CREATE INDEX IF NOT EXISTS idx_brokers_company_name ON public."brokers" ("company_id", "name");
CREATE INDEX IF NOT EXISTS idx_products_company_name ON public."products" ("company_id", "name");
CREATE INDEX IF NOT EXISTS idx_packing_master_sort ON public."Packing_Master" ("sort_order", "packing");
CREATE INDEX IF NOT EXISTS idx_qulity_master_name ON public."qulity_master" ("BUYERQUALITYNAME");
CREATE INDEX IF NOT EXISTS idx_sales_contracts_co_date ON public."sales_contracts" ("company_id", "contract_date" DESC);
CREATE INDEX IF NOT EXISTS idx_sales_allocations_co_date ON public."sales_allocations" ("company_id", "allocation_date" DESC);
CREATE INDEX IF NOT EXISTS idx_proforma_invoices_co_date ON public."proforma_invoices" ("company_id", "prof_inv_date" DESC);
CREATE INDEX IF NOT EXISTS idx_sales_invoices_co_date ON public."sales_invoices" ("company_id", "invoice_date" DESC);
CREATE INDEX IF NOT EXISTS idx_sales_invoices_docno ON public."sales_invoices" ("document_number");
CREATE INDEX IF NOT EXISTS idx_sales_orders_co_date ON public."sales_orders" ("company_id", "order_date" DESC);
CREATE INDEX IF NOT EXISTS idx_dispatches_co_date ON public."dispatches" ("company_id", "dispatch_date" DESC);
CREATE INDEX IF NOT EXISTS idx_government_orders_co_date ON public."government_orders" ("company_id", "order_date" DESC);
CREATE INDEX IF NOT EXISTS idx_pdlsc_gov_order ON public."pdlsc_certificates" ("government_order_id");
CREATE INDEX IF NOT EXISTS idx_bales_co_lot ON public."bales" ("company_id", "lot_number", "stock_status");

-- ============================================================================
-- 4. CLEAN OPERATIONAL BASELINE SEED (Zero Dummy Business Data)
-- ============================================================================

INSERT INTO public."companies" ("id", "code", "name", "legal_name", "gstin", "pan", "cin", "state", "city", "address", "base_currency", "email", "phone", "status", "created_at", "updated_at")
VALUES
  ('comp-bjcl', 'BJCL', 'Bally Jute Company Limited', 'The Bally Jute Company Limited', '19AABCB1234F1Z5', 'AABCB1234F', 'L17232WB1918PLC003001', 'West Bengal', 'Kolkata', 'Bally Jute Mill, 102 N.S. Road, Howrah 711201, West Bengal', 'INR', 'sales@ballyjute.com', '+91-33-2654-1000', 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."mills" ("id", "company_id", "code", "name", "location", "state", "installed_spindles", "installed_looms", "daily_capacity_mt", "mill_head", "status", "created_at", "updated_at")
VALUES
  ('mill-bally', 'comp-bjcl', 'BJM-01', 'Bally Jute Mill (Unit-1)', 'Bally, Howrah', 'West Bengal', 18400, 720, 145.0, 'Mill Operations Head', 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."financial_years" ("id", "company_id", "code", "label", "start_date", "end_date", "is_active", "status", "created_at")
VALUES
  ('fy-2526', 'comp-bjcl', 'FY25-26', 'FY 2025-26 (Apr 2025 - Mar 2026)', '2025-04-01', '2026-03-31', 0, 'Closed', CURRENT_TIMESTAMP::text),
  ('fy-2627', 'comp-bjcl', 'FY26-27', 'FY 2026-27 (Apr 2026 - Mar 2027)', '2026-04-01', '2027-03-31', 1, 'Open', CURRENT_TIMESTAMP::text)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."departments" ("id", "company_id", "code", "name", "head_name", "status", "created_at")
VALUES
  ('dept-sales', 'comp-bjcl', 'SALES', 'Commercial & Jute Sales', 'VP Sales', 'Active', CURRENT_TIMESTAMP::text),
  ('dept-dispatch', 'comp-bjcl', 'DISP', 'Mill Dispatch & Weighbridge', 'Dispatch Manager', 'Active', CURRENT_TIMESTAMP::text),
  ('dept-accounts', 'comp-bjcl', 'ACCTS', 'Finance & Billing Accounts', 'Chief Accountant', 'Active', CURRENT_TIMESTAMP::text),
  ('dept-quality', 'comp-bjcl', 'QA', 'Quality Control & Lab', 'QA Head', 'Active', CURRENT_TIMESTAMP::text),
  ('dept-export', 'comp-bjcl', 'EXP', 'Export Documentation & Shipping', 'Export Head', 'Active', CURRENT_TIMESTAMP::text),
  ('dept-admin', 'comp-bjcl', 'IT', 'System Administration', 'IT Administrator', 'Active', CURRENT_TIMESTAMP::text)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."currencies" ("code", "name", "symbol", "exchange_rate_to_inr", "effective_date", "status")
VALUES
  ('INR', 'Indian Rupee', 'Rs.', 1.0, '2026-04-01', 'Active'),
  ('USD', 'US Dollar', '$', 85.5, '2026-04-01', 'Active'),
  ('EUR', 'Euro', 'EUR', 92.25, '2026-04-01', 'Active'),
  ('GBP', 'British Pound', 'GBP', 108.4, '2026-04-01', 'Active')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO public."roles" ("id", "code", "name", "description", "is_system", "is_admin", "status", "created_at", "updated_at")
VALUES
  ('role-super-admin', 'SUPER_ADMIN', 'Super Administrator', 'Full unrestricted system & database access across all modules and companies', 1, 1, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('role-sales-mgr', 'SALES_MANAGER', 'Sales Manager', 'Manage buyers, contracts, allocations, proforma invoices, and commercial approvals', 1, 0, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('role-accounts', 'ACCOUNTS_OFFICER', 'Accounts & Billing Officer', 'Manage tax invoices, receipts, credit/debit notes, TDS, and ledgers', 1, 0, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('role-dispatch', 'DISPATCH_SUPERVISOR', 'Dispatch & Mill Supervisor', 'Manage bales, delivery orders, dispatches, weighbridge, gate passes, and PDLSC', 1, 0, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('role-viewer', 'EXECUTIVE_VIEWER', 'Executive Read-Only', 'View dashboards, analytics, and export reports without modifying records', 1, 0, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."unit_master" ("id", "code", "name", "unit_type", "category", "base_factor_kg", "sort_order", "status", "created_at", "updated_at")
VALUES
  ('uom-mt', 'MT', 'Metric Ton', 'Weight', 'Weight', 1000, 1, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-kgs', 'KGS', 'Kilograms', 'Weight', 'Weight', 1, 2, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-bales', 'BALES', 'Bales', 'Measurement', 'Count', 1, 3, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-pcs', 'PCS', 'Pcs', 'Measurement', 'Count', 1, 4, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-mtr', 'MTR', 'Mtr', 'Measurement', 'Length', 1, 5, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-yds', 'YDS', 'Yds', 'Measurement', 'Length', 1, 6, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-bags', 'BAGS', 'Bags', 'Measurement', 'Count', 1, 7, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-rolls', 'ROLLS', 'Rolls', 'Measurement', 'Count', 1, 8, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-bundles', 'BUNDLES', 'Bundles', 'Measurement', 'Count', 1, 9, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-lot', 'LOT', 'Lot', 'Measurement', 'Count', 1, 10, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."units_of_measure" ("id", "code", "name", "unit_type", "category", "base_factor_kg", "is_product_specific", "sort_order", "status", "created_at", "updated_at")
VALUES
  ('uom-mt', 'MT', 'Metric Ton', 'Weight', 'Weight', 1000, 0, 1, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-kgs', 'KGS', 'Kilograms', 'Weight', 'Weight', 1, 0, 2, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-bales', 'BALES', 'Bales', 'Measurement', 'Count', 1, 0, 3, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-pcs', 'PCS', 'Pcs', 'Measurement', 'Count', 1, 0, 4, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-mtr', 'MTR', 'Mtr', 'Measurement', 'Length', 1, 0, 5, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-yds', 'YDS', 'Yds', 'Measurement', 'Length', 1, 0, 6, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-bags', 'BAGS', 'Bags', 'Measurement', 'Count', 1, 0, 7, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-rolls', 'ROLLS', 'Rolls', 'Measurement', 'Count', 1, 0, 8, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-bundles', 'BUNDLES', 'Bundles', 'Measurement', 'Count', 1, 0, 9, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text),
  ('uom-lot', 'LOT', 'Lot', 'Measurement', 'Count', 1, 0, 10, 'Active', CURRENT_TIMESTAMP::text, CURRENT_TIMESTAMP::text)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."application_settings" ("key", "value", "category", "description", "updated_by", "updated_at")
VALUES
  ('app.name', 'VELORA ERP', 'branding', 'Application Display Name', 'system', CURRENT_TIMESTAMP::text),
  ('app.tagline', 'Bally Jute Commercial & Sales Suite', 'branding', 'Login & Header Subtitle', 'system', CURRENT_TIMESTAMP::text),
  ('app.default_company_id', 'comp-bjcl', 'organization', 'Default Active Company ID', 'system', CURRENT_TIMESTAMP::text),
  ('app.default_mill_id', 'mill-bally', 'organization', 'Default Active Mill ID', 'system', CURRENT_TIMESTAMP::text),
  ('app.default_financial_year', 'fy-2627', 'organization', 'Default Financial Year ID', 'system', CURRENT_TIMESTAMP::text),
  ('security.session_ttl_hours', '12', 'security', 'Default Session Timeout (Hours)', 'system', CURRENT_TIMESTAMP::text)
ON CONFLICT ("key") DO NOTHING;

-- Authoritative Jute Quality Master (22 records)
INSERT INTO public."qulity_master" ("BUYERQUALITYID", "BUYERQUALITYNAME", "unit_per_bale", "unit", "gsm", "width", "weight_ton_per_bale")
VALUES
  (123, 'TYPE ''A'' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG', 500, 'Piece', 580, 0, 0.29),
  (124, 'TYPE ''B''- B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG', 500, 'Piece', 580, 0, 0.29),
  (152, '8 lbs. X 1 Ply', 0, 'Actual', 0, 0, 0),
  (178, '94 cms X 57.15 cms - 580gms/bag', 500, 'Piece', 580, 0, 0.29),
  (223, '36 lbs. X 1 Ply', 0, 'Actual', 0, 0, 0),
  (248, 'Dwo-96.52 CMS - 94 X 51 - 427.487gms/mtr - 442.9GSM', 1000, 'Meter', 442.9, 96.52, 0.428),
  (322, 'Damage Hessian Cloth', 0, 'Actual', 0, 0, 0),
  (385, 'Non Woven Felt (Dark Grey) 6 ft width and 45 mt length', 0, 'Actual', 0, 0, 0),
  (455, 'Jute Cutting', 0, 'Actual', 0, 0, 0),
  (493, 'Dwo 76.2 CMS - 85 X 47 - 337.49gms/mtr - 442.9GSM', 1000, 'Meter', 442.9, 76.2, 0.338),
  (495, 'Dwo 86.36 CMS - 94 X 51 - 382.488 gms/mtr - 442.9GSM', 1000, 'Meter', 442.9, 86.36, 0.383),
  (505, '111.76 cms X 67.31cms - 1134gms/bag', 400, 'Piece', 1134, 111.76, 0.454),
  (580, 'HESSIAN FABRIC 150"-8 OZS/36"-14X12 (381 CMS-55X47-1032.51gms/mtr-271GSM)', 0, 'Actual', 0, 0, 0),
  (1259, '129.54 CMS - 51 X 51 - 336.8gms/mtr - 260GSM', 0, 'Actual', 0, 0, 0),
  (1274, '127 CMS - 48 X 36 - 301gms/mtr - 237GSM', 0, 'Actual', 0, 0, 0),
  (1561, '129.54 CMS - 59 X 55 - 375.67gms/mtr - 290GSM', 0, 'Actual', 0, 0, 0),
  (1619, '129.54 cms X 114.3cms - 900gms/bag', 0, 'Actual', 0, 0, 0),
  (1646, '248.92 CMS - 8 X 8 - 112.014gms/mtr - 45GSM', 0, 'Actual', 0, 0, 0),
  (1714, '216 CMS - 59 X 55 - 732.23gms/mtr - 339GSM', 0, 'Actual', 0, 0, 0),
  (2658, '94 cms X 57cms - 530gms/bag', 500, 'Piece', 530, 0, 0.265),
  (2946, 'JUTE YARN', 0, 'Actual', 0, 0, 0),
  (2983, '101.6 CMS - 47 X 43 - 263.53gms/mtr - 259GSM', 1000, 'Meter', 259, 101.6, 0.264)
ON CONFLICT ("BUYERQUALITYID") DO UPDATE
SET "BUYERQUALITYNAME" = EXCLUDED."BUYERQUALITYNAME",
    "unit_per_bale" = EXCLUDED."unit_per_bale",
    "unit" = EXCLUDED."unit",
    "gsm" = EXCLUDED."gsm",
    "width" = EXCLUDED."width",
    "weight_ton_per_bale" = EXCLUDED."weight_ton_per_bale";

-- Authoritative Packing Master (15 records)
INSERT INTO public."Packing_Master" ("id", "code", "uom", "packing", "qty", "sort_order", "status", "created_at")
VALUES
  ('pm-01', 'PM-01', 'Mtr', '500 Mtr', 500, 1, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-02', 'PM-02', 'Pcs', '500Pcs', 500, 2, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-03', 'PM-03', 'Pcs', '1500Mtr', 500, 3, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-04', 'PM-04', 'Mtr', '500 Yds', 1500, 4, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-05', 'PM-05', 'Yds', '2500Pcs', 500, 5, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-06', 'PM-06', 'Pcs', '500Pcs', 2500, 6, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-07', 'PM-07', 'Pcs', '500Pcs', 500, 7, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-08', 'PM-08', 'Pcs', '1500 Yds', 500, 8, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-09', 'PM-09', 'Yds', '500 Mtr', 1500, 9, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-10', 'PM-10', 'Mtr', '500 Mtr', 500, 10, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-11', 'PM-11', 'Mtr', '1500Mtr', 500, 11, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-12', 'PM-12', 'Mtr', '1500 Pcs', 1500, 12, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-13', 'PM-13', 'Pcs', '1500 Pcs', 1500, 13, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-14', 'PM-14', 'Mtr', '2500 Mtr', 2500, 14, 'Active', CURRENT_TIMESTAMP::text),
  ('pm-15', 'PM-15', 'Mtr', '5000 Mtr', 5000, 15, 'Active', CURRENT_TIMESTAMP::text)
ON CONFLICT ("id") DO UPDATE
SET "code" = EXCLUDED."code",
    "uom" = EXCLUDED."uom",
    "packing" = EXCLUDED."packing",
    "qty" = EXCLUDED."qty",
    "sort_order" = EXCLUDED."sort_order",
    "status" = EXCLUDED."status";
