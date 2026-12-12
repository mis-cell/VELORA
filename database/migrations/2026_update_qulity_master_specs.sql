-- VELORA ERP — Update "qulity_master" with Unit/Bale, Unit, GSM, Width & Weight(Ton)/Bales
-- Target Database: velora | Schema: public
-- Formula: ROUNDUP(IF(unit="Piece", unit_per_bale*gsm/1000000, IF(unit="Meter", unit_per_bale*gsm*width/100000000, 0)), 3)

BEGIN;

CREATE TABLE IF NOT EXISTS public."qulity_master" (
  "BUYERQUALITYID" BIGINT PRIMARY KEY,
  "BUYERQUALITYNAME" TEXT NOT NULL
);

ALTER TABLE public."qulity_master"
  ADD COLUMN IF NOT EXISTS "unit_per_bale" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "unit" TEXT DEFAULT 'Actual',
  ADD COLUMN IF NOT EXISTS "gsm" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "width" DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "weight_ton_per_bale" DOUBLE PRECISION DEFAULT 0;

DELETE FROM public."qulity_master";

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
  (2983, '101.6 CMS - 47 X 43 - 263.53gms/mtr - 259GSM', 1000, 'Meter', 259, 101.6, 0.264);

COMMIT;
