-- ============================================================================
-- VELORA ERP (Bally Jute Company Limited) — Production Database Cleanup &
-- Quality Master Injection Script for PostgreSQL Database: "sale"
--
-- SAFETY:
--   1. Verifies current_database() = 'sale' before executing anything.
--   2. NEVER touches any other database (bjcl-sqc, production-erp, rj-bjcl, etc.).
--   3. Preserves login/RBAC/company/mill/FY/unit/settings/Packing_Master tables.
--   4. Drops Copilot tables permanently.
--   5. Clears dummy transactional & test master data from operational tables.
--   6. Creates/populates "qulity_master" with the exact 22 Jute Quality records.
-- ============================================================================

DO $$
BEGIN
  IF current_database() <> 'sale' THEN
    RAISE EXCEPTION 'SAFETY ABORT: This script may ONLY execute against database "sale", not "%".', current_database();
  END IF;
END $$;

BEGIN;

-- 1. Drop all Copilot tables if present
DROP TABLE IF EXISTS public."copilot_generated_files" CASCADE;
DROP TABLE IF EXISTS public."copilot_action_proposals" CASCADE;
DROP TABLE IF EXISTS public."copilot_messages" CASCADE;
DROP TABLE IF EXISTS public."copilot_conversations" CASCADE;

DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name ILIKE 'copilot%'
  LOOP
    EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', rec.table_name);
  END LOOP;
END $$;

-- 2. Delete all dummy business/transactional/test data safely (preserving users, roles, RBAC, companies, mills, FY, UOMs, settings, Packing_Master)
DO $$
DECLARE
  tbl TEXT;
  dummy_tables TEXT[] := ARRAY[
    'approval_requests',
    'audit_logs',
    'bales',
    'broker_commission_accruals',
    'brokerage_rules',
    'brokers',
    'commercial_terms',
    'contract_amendments',
    'contract_cost_sheets',
    'contract_mill_allocations',
    'contract_rate_adjustments',
    'credit_debit_notes',
    'customer_communications',
    'customer_complaints',
    'customer_receipts',
    'customers',
    'delivery_orders',
    'delivery_schedules',
    'discount_rules',
    'dispatches',
    'documents',
    'enquiries',
    'export_arn_entries',
    'export_orders',
    'freight_entries',
    'gate_passes',
    'godowns',
    'government_orders',
    'intercompany_transactions',
    'inventory_batches',
    'iw_entries',
    'jc_tds_entries',
    'laboratory_tests',
    'leads',
    'login_attempts',
    'market_intelligence',
    'market_rates',
    'material_requirements',
    'notifications',
    'opportunities',
    'pack_stock_entries',
    'pdlsc_certificates',
    'permission_change_logs',
    'price_conditions',
    'price_negotiations',
    'product_grades',
    'product_samples',
    'product_specifications',
    'production_capacity',
    'production_plans',
    'products',
    'proforma_invoices',
    'quality_claims',
    'quality_inspections',
    'quotations',
    'rfqs',
    'sales_allocations',
    'sales_budgets',
    'sales_contracts',
    'sales_invoices',
    'sales_orders',
    'sales_returns',
    'sales_targets',
    'saved_reports',
    'stock_reservations',
    'stock_transfers',
    'tenders',
    'territories',
    'transporters',
    'vehicles',
    'warehouses',
    'weighbridge_records'
  ];
BEGIN
  FOREACH tbl IN ARRAY dummy_tables LOOP
    IF to_regclass('public.' || quote_ident(tbl)) IS NOT NULL THEN
      EXECUTE format('DELETE FROM public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- 3. Create qulity_master if not already present in public schema
CREATE TABLE IF NOT EXISTS public."qulity_master" (
  "BUYERQUALITYID" BIGINT PRIMARY KEY,
  "BUYERQUALITYNAME" TEXT NOT NULL
);

-- 4. Inject the exact 22 Quality records into qulity_master (resilient to uppercase/lowercase column names)
DO $$
DECLARE
  v_table TEXT;
  v_id_col TEXT;
  v_name_col TEXT;
BEGIN
  SELECT table_name INTO v_table
  FROM information_schema.tables
  WHERE table_schema = 'public' AND LOWER(table_name) = 'qulity_master'
  LIMIT 1;

  IF v_table IS NULL THEN
    RAISE EXCEPTION 'Table qulity_master could not be found after CREATE TABLE.';
  END IF;

  SELECT column_name INTO v_id_col
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) = 'buyerqualityid'
  LIMIT 1;

  SELECT column_name INTO v_name_col
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) = 'buyerqualityname'
  LIMIT 1;

  IF v_id_col IS NULL OR v_name_col IS NULL THEN
    RAISE EXCEPTION 'qulity_master must contain BUYERQUALITYID and BUYERQUALITYNAME columns (found id=%, name=%).', v_id_col, v_name_col;
  END IF;

  EXECUTE format('DELETE FROM public.%I', v_table);

  EXECUTE format(
    'INSERT INTO public.%I (%I, %I)
     VALUES
       (123,  $1),
       (124,  $2),
       (152,  $3),
       (178,  $4),
       (223,  $5),
       (248,  $6),
       (322,  $7),
       (385,  $8),
       (455,  $9),
       (493,  $10),
       (495,  $11),
       (505,  $12),
       (580,  $13),
       (1259, $14),
       (1274, $15),
       (1561, $16),
       (1619, $17),
       (1646, $18),
       (1714, $19),
       (2658, $20),
       (2946, $21),
       (2983, $22)
     ON CONFLICT (%I) DO UPDATE SET %I = EXCLUDED.%I',
    v_table, v_id_col, v_name_col, v_id_col, v_name_col, v_name_col
  )
  USING
    'TYPE ''A'' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG',
    'TYPE ''B''- B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG',
    '8 lbs. X 1 Ply',
    '94 cms X 57.15 cms - 580gms/bag',
    '36 lbs. X 1 Ply',
    'Dwo-96.52 CMS - 94 X 51 - 427.487gms/mtr - 442.9GSM',
    'Damage Hessian Cloth',
    'Non Woven Felt (Dark Grey) 6 ft width and 45 mt length',
    'Jute Cutting',
    'Dwo 76.2 CMS - 85 X 47 - 337.49gms/mtr - 442.9GSM',
    'Dwo 86.36 CMS - 94 X 51 - 382.488 gms/mtr - 442.9GSM',
    '111.76 cms X 67.31cms - 1134gms/bag',
    'HESSIAN FABRIC 150"-8 OZS/36"-14X12 (381 CMS-55X47-1032.51gms/mtr-271GSM)',
    '129.54 CMS - 51 X 51 - 336.8gms/mtr - 260GSM',
    '127 CMS - 48 X 36 - 301gms/mtr - 237GSM',
    '129.54 CMS - 59 X 55 - 375.67gms/mtr - 290GSM',
    '129.54 cms X 114.3cms - 900gms/bag',
    '248.92 CMS - 8 X 8 - 112.014gms/mtr - 45GSM',
    '216 CMS - 59 X 55 - 732.23gms/mtr - 339GSM',
    '94 cms X 57cms - 530gms/bag',
    'JUTE YARN',
    '101.6 CMS - 47 X 43 - 263.53gms/mtr - 259GSM';

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velora_app') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO velora_app', v_table);
  END IF;
END $$;

-- Verification count notice
DO $$
DECLARE
  v_cnt BIGINT;
BEGIN
  SELECT COUNT(*) INTO v_cnt FROM public."qulity_master";
  RAISE NOTICE 'qulity_master populated cleanly with % active records.', v_cnt;
END $$;

COMMIT;
