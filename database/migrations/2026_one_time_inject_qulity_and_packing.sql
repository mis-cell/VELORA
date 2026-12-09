-- ============================================================================
-- VELORA ERP — ONE-TIME INJECTION: "qulity_master" (22) & "Packing_Master" (15)
-- Target Database: sale (schema: public)
--
-- Behavior:
--   1. Aborts immediately if current_database() <> 'sale'.
--   2. Creates "qulity_master" if missing, clears existing rows, and injects
--      the exact 22 Jute Quality records (BUYERQUALITYID, BUYERQUALITYNAME).
--   3. Clears existing rows in existing "Packing_Master" / "packing_master"
--      (and dummy rows in "packaging_types" if present) and injects the exact
--      15 Packing Master records (UOM, PACKING, QTY).
--   4. Designed for ONE-TIME execution only (does NOT run on app startup).
-- ============================================================================

\set ON_ERROR_STOP on

DO $$
BEGIN
  IF current_database() <> 'sale' THEN
    RAISE EXCEPTION 'SAFETY ABORT: Connected to "%" (expected "sale").', current_database();
  END IF;
END $$;

BEGIN;

-- ============================================================================
-- 1. qulity_master — Create if absent, clear old rows, inject 22 records
-- ============================================================================
CREATE TABLE IF NOT EXISTS public."qulity_master" (
  "BUYERQUALITYID" BIGINT PRIMARY KEY,
  "BUYERQUALITYNAME" TEXT NOT NULL
);

DO $$
DECLARE
  v_table TEXT;
  v_id_col TEXT;
  v_name_col TEXT;
  v_cnt BIGINT;
BEGIN
  SELECT table_name INTO v_table
  FROM information_schema.tables
  WHERE table_schema = 'public' AND LOWER(table_name) = 'qulity_master'
  LIMIT 1;

  IF v_table IS NULL THEN
    RAISE EXCEPTION 'qulity_master table missing after CREATE TABLE.';
  END IF;

  SELECT column_name INTO v_id_col
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('buyerqualityid', 'quality_id', 'code', 'id')
  ORDER BY CASE LOWER(column_name) WHEN 'buyerqualityid' THEN 1 WHEN 'quality_id' THEN 2 WHEN 'code' THEN 3 ELSE 4 END
  LIMIT 1;

  SELECT column_name INTO v_name_col
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('buyerqualityname', 'quality_name', 'name')
  ORDER BY CASE LOWER(column_name) WHEN 'buyerqualityname' THEN 1 WHEN 'quality_name' THEN 2 ELSE 3 END
  LIMIT 1;

  IF v_id_col IS NULL OR v_name_col IS NULL THEN
    RAISE EXCEPTION 'qulity_master must have BUYERQUALITYID and BUYERQUALITYNAME columns (found id=%, name=%).', v_id_col, v_name_col;
  END IF;

  EXECUTE format('DELETE FROM public.%I', v_table);

  EXECUTE format(
    'INSERT INTO public.%I (%I, %I) VALUES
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
      (2983, $22)',
    v_table, v_id_col, v_name_col
  )
  USING
    'TYPE ''A'' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG',
    'TYPE ''B''- B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG',
    '8 lbs.  X  1 Ply',
    '94 cms X 57.15 cms - 580gms/bag',
    '36 lbs.  X  1 Ply',
    'Dwo-96.52 CMS - 94  X  51 - 427.487gms/mtr - 442.9GSM',
    'Damage Hessian Cloth',
    'Non Woven Felt (Dark Grey) 6 ft width and 45 mt length',
    'Jute Cutting',
    'Dwo 76.2 CMS - 85  X  47 - 337.49gms/mtr - 442.9GSM',
    'Dwo 86.36 CMS - 94 X 51 - 382.488 gms/mtr - 442.9GSM',
    '111.76 cms X 67.31cms - 1134gms/bag',
    'HESSIAN FABRIC 150"-8 OZS/36"-14X12 (381 CMS-55X47-1032.51gms/mtr-271GSM)',
    '129.54 CMS - 51  X  51 - 336.8gms/mtr - 260GSM',
    '127 CMS - 48  X  36 - 301gms/mtr - 237GSM',
    '129.54 CMS - 59  X  55 - 375.67gms/mtr - 290GSM',
    '129.54 cms X 114.3cms - 900gms/bag',
    '248.92 CMS - 8  X  8 - 112.014gms/mtr - 45GSM',
    '216 CMS - 59  X  55 - 732.23gms/mtr - 339GSM',
    '94 cms X 57cms - 530gms/bag',
    'JUTE YARN',
    '101.6 CMS - 47  X  43 - 263.53gms/mtr - 259GSM';

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velora_app') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO velora_app', v_table);
  END IF;

  EXECUTE format('SELECT COUNT(*) FROM public.%I', v_table) INTO v_cnt;
  RAISE NOTICE 'qulity_master: % rows active.', v_cnt;
END $$;

-- ============================================================================
-- 2. Packing_Master — Delete existing data & inject 15 records once
-- ============================================================================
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

DO $$
DECLARE
  v_table TEXT;
  v_id_col TEXT;
  v_code_col TEXT;
  v_uom_col TEXT;
  v_packing_col TEXT;
  v_qty_col TEXT;
  v_sort_col TEXT;
  v_status_col TEXT;
  v_created_col TEXT;
  v_cols_sql TEXT := '';
  v_vals_sql TEXT := '';
  v_cnt BIGINT;
  rec RECORD;
BEGIN
  SELECT table_name INTO v_table
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND LOWER(table_name) IN ('packing_master', 'packing_masters', 'packingmaster', 'pack_master')
  ORDER BY CASE LOWER(table_name) WHEN 'packing_master' THEN 1 ELSE 2 END
  LIMIT 1;

  IF v_table IS NULL THEN
    RAISE EXCEPTION 'Packing_Master table missing after CREATE TABLE.';
  END IF;

  SELECT column_name INTO v_id_col FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('id', 'packing_id', 'packingid')
  ORDER BY CASE LOWER(column_name) WHEN 'id' THEN 1 ELSE 2 END LIMIT 1;

  SELECT column_name INTO v_code_col FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('code', 'packing_code', 'packingcode')
  ORDER BY CASE LOWER(column_name) WHEN 'code' THEN 1 ELSE 2 END LIMIT 1;

  SELECT column_name INTO v_uom_col FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('uom', 'unit', 'unit_name', 'packing_unit', 'packing_uom')
  ORDER BY CASE LOWER(column_name) WHEN 'uom' THEN 1 ELSE 2 END LIMIT 1;

  SELECT column_name INTO v_packing_col FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('packing', 'packing_name', 'packing_desc', 'name', 'description', 'standard')
  ORDER BY CASE LOWER(column_name) WHEN 'packing' THEN 1 WHEN 'packing_name' THEN 2 ELSE 3 END LIMIT 1;

  SELECT column_name INTO v_qty_col FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('qty', 'quantity', 'packing_qty', 'pieces_per_bale', 'qty_per_bale')
  ORDER BY CASE LOWER(column_name) WHEN 'qty' THEN 1 ELSE 2 END LIMIT 1;

  SELECT column_name INTO v_sort_col FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('sort_order', 'display_order', 'seq_no')
  LIMIT 1;

  SELECT column_name INTO v_status_col FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) IN ('status', 'record_status')
  LIMIT 1;

  SELECT column_name INTO v_created_col FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = v_table AND LOWER(column_name) = 'created_at'
  LIMIT 1;

  IF v_uom_col IS NULL OR v_packing_col IS NULL OR v_qty_col IS NULL THEN
    RAISE EXCEPTION 'Packing_Master missing required columns (uom=%, packing=%, qty=%).', v_uom_col, v_packing_col, v_qty_col;
  END IF;

  -- Clear any existing data from Packing_Master (and clear dummy packaging_types if present)
  EXECUTE format('DELETE FROM public.%I', v_table);
  IF to_regclass('public."packaging_types"') IS NOT NULL THEN
    DELETE FROM public."packaging_types";
  END IF;

  FOR rec IN
    SELECT * FROM (VALUES
      ('pm-01', 'PM-01', 'Mtr', '500 Mtr',   500::double precision,  1),
      ('pm-02', 'PM-02', 'Pcs', '500Pcs',    500::double precision,  2),
      ('pm-03', 'PM-03', 'Pcs', '1500Mtr',   500::double precision,  3),
      ('pm-04', 'PM-04', 'Mtr', '500 Yds',   1500::double precision, 4),
      ('pm-05', 'PM-05', 'Yds', '2500Pcs',   500::double precision,  5),
      ('pm-06', 'PM-06', 'Pcs', '500Pcs',    2500::double precision, 6),
      ('pm-07', 'PM-07', 'Pcs', '500Pcs',    500::double precision,  7),
      ('pm-08', 'PM-08', 'Pcs', '1500 Yds',  500::double precision,  8),
      ('pm-09', 'PM-09', 'Yds', '500 Mtr',   1500::double precision, 9),
      ('pm-10', 'PM-10', 'Mtr', '500 Mtr',   500::double precision,  10),
      ('pm-11', 'PM-11', 'Mtr', '1500Mtr',   500::double precision,  11),
      ('pm-12', 'PM-12', 'Mtr', '1500 Pcs',  1500::double precision, 12),
      ('pm-13', 'PM-13', 'Pcs', '1500 Pcs',  1500::double precision, 13),
      ('pm-14', 'PM-14', 'Mtr', '2500 Mtr',  2500::double precision, 14),
      ('pm-15', 'PM-15', 'Mtr', '5000 Mtr',  5000::double precision, 15)
    ) AS v(id, code, uom, packing, qty, sort_order)
  LOOP
    v_cols_sql := format('%I, %I, %I', v_uom_col, v_packing_col, v_qty_col);
    v_vals_sql := '$1, $2, $3';

    IF v_id_col IS NOT NULL THEN
      v_cols_sql := v_cols_sql || format(', %I', v_id_col);
      v_vals_sql := v_vals_sql || format(', %L', rec.id);
    END IF;
    IF v_code_col IS NOT NULL THEN
      v_cols_sql := v_cols_sql || format(', %I', v_code_col);
      v_vals_sql := v_vals_sql || format(', %L', rec.code);
    END IF;
    IF v_sort_col IS NOT NULL THEN
      v_cols_sql := v_cols_sql || format(', %I', v_sort_col);
      v_vals_sql := v_vals_sql || format(', %s', rec.sort_order);
    END IF;
    IF v_status_col IS NOT NULL THEN
      v_cols_sql := v_cols_sql || format(', %I', v_status_col);
      v_vals_sql := v_vals_sql || ', ''Active''';
    END IF;
    IF v_created_col IS NOT NULL THEN
      v_cols_sql := v_cols_sql || format(', %I', v_created_col);
      v_vals_sql := v_vals_sql || ', CURRENT_TIMESTAMP::text';
    END IF;

    EXECUTE format('INSERT INTO public.%I (%s) VALUES (%s)', v_table, v_cols_sql, v_vals_sql)
    USING rec.uom, rec.packing, rec.qty;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'velora_app') THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO velora_app', v_table);
  END IF;

  EXECUTE format('SELECT COUNT(*) FROM public.%I', v_table) INTO v_cnt;
  RAISE NOTICE 'Packing_Master (%): % rows active.', v_table, v_cnt;
END $$;

COMMIT;
