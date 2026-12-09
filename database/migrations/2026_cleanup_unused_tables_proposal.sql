-- =============================================================================
-- VELORA CONTROLLED DATABASE CLEANUP MIGRATION (PROPOSAL — AWAITING APPROVAL)
-- =============================================================================
-- Target Database: sale (schema: public)
-- Purpose: Remove verified UNUSED / LEGACY tables after explicit user approval:
--   1. public.vehicles                    (UNUSED — transporters handles fleet)
--   2. public.warehouses                  (UNUSED — godowns handles storage)
--   3. public.stock_transfers             (LEGACY — removed multi-mill transfers)
--   4. public.intercompany_transactions   (LEGACY — removed multi-company sales)
--   5. public.contract_mill_allocations   (LEGACY — removed multi-mill distribution)
--
-- SAFETY RULES:
--   - DO NOT run automatically without explicit approval of the deletion list.
--   - Take a full pg_dump backup BEFORE applying:
--       pg_dump -U velora_app -d sale -F c -f /var/backups/velora/sale_pre_cleanup_$(date +%F_%H%M).dump
--   - Aborts immediately if current_database() != 'sale'.
--   - Uses RESTRICT (never uncontrolled DROP CASCADE) so any unexpected FK aborts safely.
-- =============================================================================

\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
  v_db text := current_database();
  v_cnt bigint;
  t text;
  v_targets text[] := ARRAY[
    'vehicles',
    'warehouses',
    'stock_transfers',
    'intercompany_transactions',
    'contract_mill_allocations'
  ];
BEGIN
  IF v_db <> 'sale' THEN
    RAISE EXCEPTION 'SAFETY ABORT: Connected database is "%" (expected "sale").', v_db;
  END IF;

  FOREACH t IN ARRAY v_targets LOOP
    IF to_regclass('public.' || quote_ident(t)) IS NOT NULL THEN
      EXECUTE format('SELECT COUNT(*) FROM public.%I', t) INTO v_cnt;
      RAISE NOTICE 'Pre-drop audit: public.% exists (% row(s))', t, v_cnt;
    ELSE
      RAISE NOTICE 'Pre-drop audit: public.% already absent', t;
    END IF;
  END LOOP;
END $$;

-- Controlled drops (RESTRICT — never CASCADE)
DROP TABLE IF EXISTS public."vehicles" RESTRICT;
DROP TABLE IF EXISTS public."warehouses" RESTRICT;
DROP TABLE IF EXISTS public."stock_transfers" RESTRICT;
DROP TABLE IF EXISTS public."intercompany_transactions" RESTRICT;
DROP TABLE IF EXISTS public."contract_mill_allocations" RESTRICT;

COMMIT;
