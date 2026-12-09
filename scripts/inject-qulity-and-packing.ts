/**
 * One-time CLI injector for PostgreSQL database `velora`:
 *   1. Creates (if needed), clears, and seeds `qulity_master` with the exact 22 Jute Qualities.
 *   2. Clears existing rows in `Packing_Master` (and `packaging_types`) and injects the exact 15 Packing rows,
 *      automatically adapting to existing column names/casing (e.g. UOM/PACKING/QTY or id/code/uom/packing/qty).
 *
 * Usage (on the Ubuntu server containing `.env`):
 *   npm run db:inject-masters
 */
import 'dotenv/config';
import {
  closeDb,
  getTableColumns,
  initializeDatabaseConnection,
  query,
  quoteIdentifier,
  refreshSchemaMetadata,
  resolveActualTableName,
  runInTransaction,
} from '../src/server/db/connection.ts';

const QUALITY_ROWS: Array<[number, string]> = [
  [123, "TYPE 'A' B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG"],
  [124, "TYPE 'B'- B-TWILL JUTE BAGS 94 CMS X 57CMS - 580GMS/BAG"],
  [152, '8 lbs.  X  1 Ply'],
  [178, '94 cms X 57.15 cms - 580gms/bag'],
  [223, '36 lbs.  X  1 Ply'],
  [248, 'Dwo-96.52 CMS - 94  X  51 - 427.487gms/mtr - 442.9GSM'],
  [322, 'Damage Hessian Cloth'],
  [385, 'Non Woven Felt (Dark Grey) 6 ft width and 45 mt length'],
  [455, 'Jute Cutting'],
  [493, 'Dwo 76.2 CMS - 85  X  47 - 337.49gms/mtr - 442.9GSM'],
  [495, 'Dwo 86.36 CMS - 94 X 51 - 382.488 gms/mtr - 442.9GSM'],
  [505, '111.76 cms X 67.31cms - 1134gms/bag'],
  [580, 'HESSIAN FABRIC 150"-8 OZS/36"-14X12 (381 CMS-55X47-1032.51gms/mtr-271GSM)'],
  [1259, '129.54 CMS - 51  X  51 - 336.8gms/mtr - 260GSM'],
  [1274, '127 CMS - 48  X  36 - 301gms/mtr - 237GSM'],
  [1561, '129.54 CMS - 59  X  55 - 375.67gms/mtr - 290GSM'],
  [1619, '129.54 cms X 114.3cms - 900gms/bag'],
  [1646, '248.92 CMS - 8  X  8 - 112.014gms/mtr - 45GSM'],
  [1714, '216 CMS - 59  X  55 - 732.23gms/mtr - 339GSM'],
  [2658, '94 cms X 57cms - 530gms/bag'],
  [2946, 'JUTE YARN'],
  [2983, '101.6 CMS - 47  X  43 - 263.53gms/mtr - 259GSM'],
];

const PACKING_ROWS: Array<{ id: string; code: string; uom: string; packing: string; qty: number; sort: number }> = [
  { id: 'pm-01', code: 'PM-01', uom: 'Mtr', packing: '500 Mtr', qty: 500, sort: 1 },
  { id: 'pm-02', code: 'PM-02', uom: 'Pcs', packing: '500Pcs', qty: 500, sort: 2 },
  { id: 'pm-03', code: 'PM-03', uom: 'Pcs', packing: '1500Mtr', qty: 500, sort: 3 },
  { id: 'pm-04', code: 'PM-04', uom: 'Mtr', packing: '500 Yds', qty: 1500, sort: 4 },
  { id: 'pm-05', code: 'PM-05', uom: 'Yds', packing: '2500Pcs', qty: 500, sort: 5 },
  { id: 'pm-06', code: 'PM-06', uom: 'Pcs', packing: '500Pcs', qty: 2500, sort: 6 },
  { id: 'pm-07', code: 'PM-07', uom: 'Pcs', packing: '500Pcs', qty: 500, sort: 7 },
  { id: 'pm-08', code: 'PM-08', uom: 'Pcs', packing: '1500 Yds', qty: 500, sort: 8 },
  { id: 'pm-09', code: 'PM-09', uom: 'Yds', packing: '500 Mtr', qty: 1500, sort: 9 },
  { id: 'pm-10', code: 'PM-10', uom: 'Mtr', packing: '500 Mtr', qty: 500, sort: 10 },
  { id: 'pm-11', code: 'PM-11', uom: 'Mtr', packing: '1500Mtr', qty: 500, sort: 11 },
  { id: 'pm-12', code: 'PM-12', uom: 'Mtr', packing: '1500 Pcs', qty: 1500, sort: 12 },
  { id: 'pm-13', code: 'PM-13', uom: 'Pcs', packing: '1500 Pcs', qty: 1500, sort: 13 },
  { id: 'pm-14', code: 'PM-14', uom: 'Mtr', packing: '2500 Mtr', qty: 2500, sort: 14 },
  { id: 'pm-15', code: 'PM-15', uom: 'Mtr', packing: '5000 Mtr', qty: 5000, sort: 15 },
];

async function main() {
  await initializeDatabaseConnection();

  const dbCheck = await query<{ current_database: string }>('SELECT current_database()');
  if (dbCheck.rows[0]?.current_database !== 'velora') {
    throw new Error(`SAFETY ABORT: Connected to "${dbCheck.rows[0]?.current_database}", expected "velora".`);
  }

  await runInTransaction(async (tx) => {
    await tx.query(`
      CREATE TABLE IF NOT EXISTS public."qulity_master" (
        "BUYERQUALITYID" BIGINT PRIMARY KEY,
        "BUYERQUALITYNAME" TEXT NOT NULL
      )
    `);
    await tx.query(`
      CREATE TABLE IF NOT EXISTS public."Packing_Master" (
        "id" TEXT PRIMARY KEY,
        "code" TEXT,
        "uom" TEXT,
        "packing" TEXT NOT NULL,
        "qty" DOUBLE PRECISION DEFAULT 0,
        "sort_order" BIGINT DEFAULT 100,
        "status" TEXT DEFAULT 'Active',
        "created_at" TEXT
      )
    `);
    await refreshSchemaMetadata(tx);

    const qTable = resolveActualTableName('qulity_master') || 'qulity_master';
    const qCols = await getTableColumns(qTable, tx);
    const qLower = new Map(qCols.map((c) => [c.name.toLowerCase(), c.name]));
    const qIdCol = qLower.get('buyerqualityid') || qLower.get('quality_id') || qLower.get('code') || qLower.get('id') || 'BUYERQUALITYID';
    const qNameCol = qLower.get('buyerqualityname') || qLower.get('quality_name') || qLower.get('name') || 'BUYERQUALITYNAME';

    const quotedQ = quoteIdentifier(qTable);
    await tx.query(`DELETE FROM ${quotedQ}`);
    for (const [id, name] of QUALITY_ROWS) {
      await tx.query(
        `INSERT INTO ${quotedQ} (${quoteIdentifier(qIdCol)}, ${quoteIdentifier(qNameCol)}) VALUES ($1, $2)`,
        [id, name]
      );
    }

    const pTable =
      resolveActualTableName('Packing_Master') ||
      resolveActualTableName('packing_master') ||
      resolveActualTableName('packing_masters') ||
      'Packing_Master';
    const pCols = await getTableColumns(pTable, tx);
    const pLower = new Map(pCols.map((c) => [c.name.toLowerCase(), c.name]));

    const pIdCol = pLower.get('id') || pLower.get('packing_id') || pLower.get('packingid') || null;
    const pCodeCol = pLower.get('code') || pLower.get('packing_code') || pLower.get('packingcode') || null;
    const pUomCol = pLower.get('uom') || pLower.get('unit') || pLower.get('unit_name') || pLower.get('packing_unit') || pLower.get('packing_uom') || null;
    const pPackingCol = pLower.get('packing') || pLower.get('packing_name') || pLower.get('name') || pLower.get('description') || 'packing';
    const pQtyCol = pLower.get('qty') || pLower.get('quantity') || pLower.get('pieces_per_bale') || pLower.get('packing_qty') || null;
    const pSortCol = pLower.get('sort_order') || pLower.get('display_order') || null;
    const pStatusCol = pLower.get('status') || pLower.get('record_status') || null;
    const pCreatedCol = pLower.get('created_at') || null;

    const quotedP = quoteIdentifier(pTable);
    await tx.query(`DELETE FROM ${quotedP}`);
    if (resolveActualTableName('packaging_types')) {
      await tx.query(`DELETE FROM ${quoteIdentifier(resolveActualTableName('packaging_types')!)}`);
    }

    const nowIso = new Date().toISOString();
    for (const p of PACKING_ROWS) {
      const cols: string[] = [];
      const vals: unknown[] = [];
      if (pIdCol) {
        cols.push(quoteIdentifier(pIdCol));
        vals.push(p.id);
      }
      if (pCodeCol) {
        cols.push(quoteIdentifier(pCodeCol));
        vals.push(p.code);
      }
      if (pUomCol) {
        cols.push(quoteIdentifier(pUomCol));
        vals.push(p.uom);
      }
      cols.push(quoteIdentifier(pPackingCol));
      vals.push(p.packing);
      if (pQtyCol) {
        cols.push(quoteIdentifier(pQtyCol));
        vals.push(p.qty);
      }
      if (pSortCol) {
        cols.push(quoteIdentifier(pSortCol));
        vals.push(p.sort);
      }
      if (pStatusCol) {
        cols.push(quoteIdentifier(pStatusCol));
        vals.push('Active');
      }
      if (pCreatedCol) {
        cols.push(quoteIdentifier(pCreatedCol));
        vals.push(nowIso);
      }
      const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
      await tx.query(`INSERT INTO ${quotedP} (${cols.join(', ')}) VALUES (${placeholders})`, vals as never);
    }
  });

  console.log(`Injected ${QUALITY_ROWS.length} records into public."qulity_master" in database "velora".`);
  console.log(`Cleared existing rows and injected ${PACKING_ROWS.length} records into public."Packing_Master" in database "velora".`);
  await closeDb();
}

main().catch(async (err) => {
  console.error('[db:inject-masters] Failed:', err instanceof Error ? err.message : err);
  await closeDb().catch(() => {});
  process.exit(1);
});
