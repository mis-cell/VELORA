-- =============================================================================
-- Velora — Enterprise Sales & Distribution ERP (Single-Mill Architecture)
-- Exclusive Installation: Bally Jute Company Limited
-- PostgreSQL Server: BJCL (Ubuntu 24.04 Local Server 192.168.1.6)
-- Target Database: sale (STRICTLY ENFORCED — NEVER touches SQC, bjcl_db, production)
-- Target Schema:   public
-- Total Tables:    93 complete Velora ERP tables & fields (synced with backend)
-- =============================================================================

DO $$
BEGIN
  IF current_database() <> 'sale' THEN
    RAISE EXCEPTION 'SAFETY ABORT: Velora schema installation is strictly restricted to individual database "sale". Connected to "%". Existing databases (SQC, bjcl_db, production) were NOT modified.', current_database();
  END IF;
END $$;

SET search_path TO public;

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

-- Table: public.contract_mill_allocations (10 columns)
CREATE TABLE IF NOT EXISTS public."contract_mill_allocations" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "contract_id" TEXT,
  "mill_id" TEXT,
  "allocated_qty_mt" DOUBLE PRECISION,
  "produced_qty_mt" DOUBLE PRECISION,
  "dispatched_qty_mt" DOUBLE PRECISION,
  "target_completion_date" TEXT,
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
  "address" TEXT,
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

-- Table: public.intercompany_transactions (12 columns)
CREATE TABLE IF NOT EXISTS public."intercompany_transactions" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "seller_company_id" TEXT,
  "buyer_company_id" TEXT,
  "product_id" TEXT,
  "transaction_date" TEXT,
  "quantity_mt" DOUBLE PRECISION,
  "transfer_rate_inr" DOUBLE PRECISION,
  "total_value_inr" DOUBLE PRECISION,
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

-- Table: public.qulity_master (2 columns)
CREATE TABLE IF NOT EXISTS public."qulity_master" (
  "BUYERQUALITYID" BIGINT PRIMARY KEY,
  "BUYERQUALITYNAME" TEXT NOT NULL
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

-- Table: public.stock_transfers (14 columns)
CREATE TABLE IF NOT EXISTS public."stock_transfers" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "document_number" TEXT,
  "from_mill_id" TEXT,
  "to_mill_id" TEXT,
  "product_id" TEXT,
  "batch_id" TEXT,
  "transfer_qty_mt" DOUBLE PRECISION,
  "transfer_date" TEXT,
  "received_date" TEXT,
  "vehicle_no" TEXT,
  "status" TEXT,
  "remarks" TEXT,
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

-- Table: public.vehicles (11 columns)
CREATE TABLE IF NOT EXISTS public."vehicles" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "transporter_id" TEXT,
  "vehicle_number" TEXT,
  "vehicle_type" TEXT,
  "capacity_mt" DOUBLE PRECISION,
  "driver_name" TEXT,
  "driver_phone" TEXT,
  "fitness_valid_until" TEXT,
  "status" TEXT,
  "created_at" TEXT
);

-- Table: public.warehouses (7 columns)
CREATE TABLE IF NOT EXISTS public."warehouses" (
  "id" TEXT PRIMARY KEY,
  "company_id" TEXT,
  "mill_id" TEXT,
  "code" TEXT,
  "name" TEXT,
  "capacity_mt" DOUBLE PRECISION,
  "status" TEXT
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
