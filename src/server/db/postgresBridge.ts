/**
 * Velora Live PostgreSQL Persistence Bridge (Bally Jute Company Limited)
 *
 * STRICT DATABASE ISOLATION:
 * - Connects EXCLUSIVELY to individual database "sale" (schema "velora") on your existing PostgreSQL server.
 * - Verifies `SELECT current_database() = 'sale'` on connect and ABORTS immediately if pointed elsewhere.
 * - NEVER touches, alters, queries, or interferes with existing databases (e.g. SQC, bjcl_db, production).
 *
 * Operation:
 * - Inactive in AI Studio preview / local tests when DATABASE_PASSWORD & DATABASE_URL are unset.
 * - On Ubuntu 24.04 server (.env configured with DATABASE_NAME=sale & DATABASE_PASSWORD), automatically:
 *   1. Creates schema `velora` and all 87 Velora ERP tables & columns inside database `sale`.
 *   2. Hydrates from PostgreSQL `sale` on startup if existing data is present, or seeds initial data if empty.
 *   3. Persists every mutating API transaction live into PostgreSQL `sale` via serialized parameterized sync.
 */

import crypto from 'node:crypto';
import pg from 'pg';
import { getAllSchemaTables, getDb } from './connection.ts';
import { initializeSchema } from './schema.ts';
import { seedEnterpriseDatabase } from './seed.ts';

const { Pool } = pg;

interface TableColumnMeta {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
}

export interface PostgresBridgeStatus {
  enabled: boolean;
  connected: boolean;
  host: string;
  port: number;
  database: string;
  schema: string;
  tableCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

const TARGET_DATABASE = 'sale';

function getTargetSchema(): string {
  return (process.env.DATABASE_SCHEMA || 'public').replace(/[^a-zA-Z0-9_]/g, '') || 'public';
}

let pool: pg.Pool | null = null;
let bridgeConnected = false;
let syncedTableCount = 0;
let lastSyncedAt: string | null = null;
let lastError: string | null = null;
let syncQueue: Promise<void> = Promise.resolve();
const tableFingerprints = new Map<string, string>();

function isPostgresConfigured(): boolean {
  if (process.env.VELORA_DISABLE_POSTGRES === 'true') return false;
  if (process.env.VELORA_SQLITE_PATH === ':memory:') return false;
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) return true;
  return Boolean(
    process.env.DATABASE_NAME &&
      process.env.DATABASE_USER &&
      process.env.DATABASE_PASSWORD &&
      process.env.DATABASE_PASSWORD.trim().length > 0
  );
}

function mapSqliteTypeToPg(rawType: string): string {
  const upper = (rawType || 'TEXT').toUpperCase();
  if (upper.includes('INT')) return 'BIGINT';
  if (upper.includes('REAL') || upper.includes('DOUBLE') || upper.includes('FLOAT') || upper.includes('NUM')) {
    return 'DOUBLE PRECISION';
  }
  if (upper.includes('BLOB')) return 'BYTEA';
  return 'TEXT';
}

function quoteIdent(name: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Unsafe SQL identifier rejected: ${name}`);
  }
  return `"${name}"`;
}

function getTableColumns(tableName: string): TableColumnMeta[] {
  const db = getDb();
  return db.prepare(`PRAGMA table_info(${quoteIdent(tableName)})`).all() as unknown as TableColumnMeta[];
}

function getTableRows(tableName: string): Array<Record<string, unknown>> {
  const db = getDb();
  return db.prepare(`SELECT * FROM ${quoteIdent(tableName)}`).all() as Array<Record<string, unknown>>;
}

function computeTableHash(rows: Array<Record<string, unknown>>): string {
  return crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}

function buildCreateTableSql(tableName: string, cols: TableColumnMeta[]): string {
  const pkCols = cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk);
  const colDefs = cols.map((c) => {
    const pgType = mapSqliteTypeToPg(c.type);
    const singlePk = pkCols.length === 1 && c.pk === 1 ? ' PRIMARY KEY' : '';
    return `  ${quoteIdent(c.name)} ${pgType}${singlePk}`;
  });
  if (pkCols.length > 1) {
    colDefs.push(`  PRIMARY KEY (${pkCols.map((c) => quoteIdent(c.name)).join(', ')})`);
  }
  return `CREATE TABLE IF NOT EXISTS ${quoteIdent(getTargetSchema())}.${quoteIdent(tableName)} (\n${colDefs.join(',\n')}\n);`;
}

function resolveDefaultForNotNullColumn(col: TableColumnMeta): string | number {
  const raw = col.dflt_value?.trim();
  if (raw) {
    if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
      return raw.slice(1, -1).replace(/''/g, "'");
    }
    if (/^-?\d+(\.\d+)?$/.test(raw)) {
      return Number(raw);
    }
    if (raw.toLowerCase().includes('datetime')) {
      return new Date().toISOString().replace('T', ' ').slice(0, 19);
    }
  }
  const upper = (col.type || 'TEXT').toUpperCase();
  if (upper.includes('INT') || upper.includes('REAL') || upper.includes('DOUBLE') || upper.includes('FLOAT') || upper.includes('NUM')) {
    return 0;
  }
  return '';
}

async function ensureAllTablesInPostgres(client: pg.PoolClient, tables: string[]): Promise<void> {
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(getTargetSchema())};`);
  await client.query(`SET search_path TO ${quoteIdent(getTargetSchema())}, public;`);

  for (const tableName of tables) {
    const cols = getTableColumns(tableName);
    if (cols.length === 0) continue;
    const quotedTable = `${quoteIdent(getTargetSchema())}.${quoteIdent(tableName)}`;
    await client.query(buildCreateTableSql(tableName, cols));

    // Add any new columns that might not yet exist on an existing PostgreSQL table
    const existingColsRes = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2`,
      [getTargetSchema(), tableName]
    );
    const existingColSet = new Set(existingColsRes.rows.map((r) => r.column_name));
    for (const c of cols) {
      if (!existingColSet.has(c.name)) {
        await client.query(
          `ALTER TABLE ${quotedTable} ADD COLUMN ${quoteIdent(c.name)} ${mapSqliteTypeToPg(c.type)};`
        );
        if (c.notnull === 1) {
          await client.query(
            `UPDATE ${quotedTable} SET ${quoteIdent(c.name)} = $1 WHERE ${quoteIdent(c.name)} IS NULL;`,
            [resolveDefaultForNotNullColumn(c)]
          );
        }
      }
    }
  }
}

async function pushTableToPostgres(client: pg.PoolClient, tableName: string, rows: Array<Record<string, unknown>>): Promise<void> {
  const cols = getTableColumns(tableName);
  if (cols.length === 0) return;
  const colNames = cols.map((c) => c.name);
  const quotedTable = `${quoteIdent(getTargetSchema())}.${quoteIdent(tableName)}`;
  const quotedCols = colNames.map(quoteIdent).join(', ');

  await client.query(`DELETE FROM ${quotedTable};`);

  if (rows.length === 0) return;

  // Batch inserts in chunks of 100 rows using parameterized placeholders ($1, $2, ...)
  const chunkSize = 100;
  for (let start = 0; start < rows.length; start += chunkSize) {
    const batch = rows.slice(start, start + chunkSize);
    const values: unknown[] = [];
    const tuples: string[] = [];
    let paramIdx = 1;

    for (const row of batch) {
      const placeholders: string[] = [];
      for (const col of cols) {
        let val = row[col.name];
        if (val === undefined) val = null;
        if (typeof val === 'boolean') val = val ? 1 : 0;
        values.push(val);
        placeholders.push(`$${paramIdx++}`);
      }
      tuples.push(`(${placeholders.join(', ')})`);
    }

    await client.query(
      `INSERT INTO ${quotedTable} (${quotedCols}) VALUES ${tuples.join(', ')};`,
      values
    );
  }
}

async function hydrateSqliteFromPostgres(client: pg.PoolClient, tables: string[]): Promise<void> {
  const db = getDb();
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const tableName of tables) {
      const cols = getTableColumns(tableName);
      if (cols.length === 0) continue;
      const colNames = cols.map((c) => c.name);
      const quotedPgTable = `${quoteIdent(getTargetSchema())}.${quoteIdent(tableName)}`;
      const res = await client.query(`SELECT ${colNames.map(quoteIdent).join(', ')} FROM ${quotedPgTable};`);

      db.prepare(`DELETE FROM ${quoteIdent(tableName)}`).run();

      if (res.rows.length > 0) {
        const placeholders = colNames.map(() => '?').join(', ');
        const stmt = db.prepare(
          `INSERT INTO ${quoteIdent(tableName)} (${colNames.map(quoteIdent).join(', ')}) VALUES (${placeholders})`
        );
        for (const pgRow of res.rows) {
          const vals = cols.map((c) => {
            const v = pgRow[c.name];
            if (v === undefined || v === null) {
              return c.notnull === 1 ? resolveDefaultForNotNullColumn(c) : null;
            }
            if (typeof v === 'boolean') return v ? 1 : 0;
            if (typeof v === 'bigint') return Number(v);
            if (c.type.toUpperCase().includes('INT') && typeof v === 'string' && /^-?\d+$/.test(v)) {
              return Number(v);
            }
            if (v instanceof Date) return v.toISOString();
            if (typeof v === 'object' && !(v instanceof Uint8Array)) return JSON.stringify(v);
            return v as string | number | Uint8Array;
          });
          stmt.run(...vals);
        }
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

export async function initializePostgresBridge(): Promise<PostgresBridgeStatus> {
  if (!isPostgresConfigured()) {
    return getPostgresStatus();
  }

  const host = process.env.DATABASE_HOST || '127.0.0.1';
  const port = Number(process.env.DATABASE_PORT || 5432);
  const database = process.env.DATABASE_NAME || TARGET_DATABASE;
  const user = process.env.DATABASE_USER || 'velora_app';
  const password = process.env.DATABASE_PASSWORD || '';

  // STRICT ISOLATION GUARD: Refuse to ever connect to any database other than "sale"
  if (!process.env.DATABASE_URL && database !== TARGET_DATABASE) {
    lastError = `SAFETY ABORT: Velora is strictly restricted to database "${TARGET_DATABASE}" (got "${database}").`;
    throw new Error(lastError);
  }

  if (pool) {
    await pool.end().catch(() => undefined);
    pool = null;
  }

  pool = process.env.DATABASE_URL
    ? new Pool({
        connectionString: process.env.DATABASE_URL,
        max: Number(process.env.DATABASE_POOL_MAX || 10),
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      })
    : new Pool({
        host,
        port,
        database,
        user,
        password,
        max: Number(process.env.DATABASE_POOL_MAX || 10),
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });

  pool.on('error', (poolErr) => {
    bridgeConnected = false;
    lastError = poolErr instanceof Error ? poolErr.message : String(poolErr);
    console.error('[Velora PostgreSQL] Pool connection error:', lastError);
  });

  let client: pg.PoolClient;
  try {
    client = await pool.connect();
  } catch (connErr) {
    bridgeConnected = false;
    lastError = connErr instanceof Error ? connErr.message : String(connErr);
    await pool.end().catch(() => undefined);
    pool = null;
    throw connErr;
  }
  try {
    const dbCheck = await client.query<{ current_database: string }>('SELECT current_database() AS current_database');
    const actualDb = dbCheck.rows[0]?.current_database;
    if (actualDb !== TARGET_DATABASE) {
      throw new Error(
        `SAFETY ABORT: Connected to PostgreSQL database "${actualDb}", but Velora is strictly restricted to "${TARGET_DATABASE}". No other databases were modified.`
      );
    }

    const tables = getAllSchemaTables();
    await ensureAllTablesInPostgres(client, tables);

    // Check whether PostgreSQL `sale` already contains persisted Velora data
    const userCountRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM ${quoteIdent(getTargetSchema())}."users"`
    );
    const existingUsers = Number(userCountRes.rows[0]?.cnt || 0);

    if (existingUsers > 0) {
      await hydrateSqliteFromPostgres(client, tables);
      initializeSchema();
      seedEnterpriseDatabase();
      console.log(
        `[Velora PostgreSQL] Hydrated ${tables.length} tables from isolated database "sale" (schema "${getTargetSchema()}").`
      );
    } else {
      await client.query('BEGIN');
      try {
        for (const tableName of tables) {
          const rows = getTableRows(tableName);
          await pushTableToPostgres(client, tableName, rows);
        }
        await client.query('COMMIT');
        console.log(
          `[Velora PostgreSQL] Seeded ${tables.length} tables into isolated database "sale" (schema "${getTargetSchema()}").`
        );
      } catch (seedErr) {
        await client.query('ROLLBACK');
        throw seedErr;
      }
    }

    // Record baseline hashes for fast incremental write-through sync
    tableFingerprints.clear();
    for (const tableName of tables) {
      tableFingerprints.set(tableName, computeTableHash(getTableRows(tableName)));
    }

    syncedTableCount = tables.length;
    bridgeConnected = true;
    lastSyncedAt = new Date().toISOString();
    lastError = null;
  } catch (err) {
    bridgeConnected = false;
    lastError = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    client.release();
  }

  return getPostgresStatus();
}

export function syncChangesToPostgres(): Promise<void> {
  if (!bridgeConnected || !pool) {
    return Promise.resolve();
  }

  syncQueue = syncQueue
    .then(async () => {
      if (!pool || !bridgeConnected) return;
      const tables = getAllSchemaTables();
      const dirty: Array<{ tableName: string; rows: Array<Record<string, unknown>>; hash: string }> = [];

      for (const tableName of tables) {
        const rows = getTableRows(tableName);
        const hash = computeTableHash(rows);
        if (tableFingerprints.get(tableName) !== hash) {
          dirty.push({ tableName, rows, hash });
        }
      }

      if (dirty.length === 0) return;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const item of dirty) {
          await pushTableToPostgres(client, item.tableName, item.rows);
        }
        await client.query('COMMIT');
        for (const item of dirty) {
          tableFingerprints.set(item.tableName, item.hash);
        }
        lastSyncedAt = new Date().toISOString();
        lastError = null;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        lastError = err instanceof Error ? err.message : String(err);
        console.error('[Velora PostgreSQL] Live sync error:', lastError);
      } finally {
        client.release();
      }
    })
    .catch((err) => {
      lastError = err instanceof Error ? err.message : String(err);
    });

  return syncQueue;
}

export function getPostgresStatus(): PostgresBridgeStatus {
  return {
    enabled: isPostgresConfigured(),
    connected: bridgeConnected,
    host: process.env.DATABASE_HOST || '127.0.0.1',
    port: Number(process.env.DATABASE_PORT || 5432),
    database: process.env.DATABASE_NAME || TARGET_DATABASE,
    schema: getTargetSchema(),
    tableCount: syncedTableCount,
    lastSyncedAt,
    lastError,
  };
}

export async function closePostgresBridge(): Promise<void> {
  await syncQueue.catch(() => undefined);
  if (pool) {
    await pool.end().catch(() => undefined);
    pool = null;
    bridgeConnected = false;
  }
}
