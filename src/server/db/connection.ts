/**
 * Velora Native PostgreSQL Connection Manager (Bally Jute Company Limited)
 *
 * STRICT DATABASE ISOLATION:
 * - Connects EXCLUSIVELY to database "velora" (schema "public") on PostgreSQL server (127.0.0.1:5432).
 * - Validates connection parameters before connecting and rejects conflicting DATABASE_URL configs.
 * - Validates SELECT current_database(), current_user, current_schema() after connecting.
 * - Never falls back to SQLite or simulates fake database success.
 * - In NODE_ENV=test, requires an explicit isolated test database (never "velora").
 */

import pg from 'pg';

const { Pool } = pg;

export type SqlParam = string | number | boolean | Date | string[] | null;

export const PRODUCTION_DATABASE = 'velora';
export const PRODUCTION_SCHEMA = 'public';
export const PRODUCTION_USER = 'postgres';

export class DatabaseUnavailableError extends Error {
  readonly statusCode = 503;
  readonly code = 'DB_UNAVAILABLE';

  constructor(message = 'PostgreSQL database is unavailable.') {
    super(message);
    this.name = 'DatabaseUnavailableError';
  }
}

export interface PgColumnInfo {
  name: string;
  type: string;
  notnull: boolean;
  dflt_value: string | null;
  pk: number;
}

interface ValidatedPoolConfig {
  poolConfig: pg.PoolConfig;
  expectedDatabase: string;
  expectedSchema: string;
  expectedUser: string | null;
  hostDisplay: string;
  portDisplay: number;
}

let pool: pg.Pool | null = null;
let dbConnected = false;
let lastDbError: string | null = null;
let activeTargetDatabase = PRODUCTION_DATABASE;
let activeTargetSchema = PRODUCTION_SCHEMA;
let activeHost = '127.0.0.1';
let activePort = 5432;
let cachedSchemaTables: string[] = [];
let cachedTableMap = new Map<string, string>();
let cachedColumnMap = new Map<string, PgColumnInfo[]>();

export function getTargetSchema(): string {
  const raw = (process.env.DATABASE_SCHEMA || PRODUCTION_SCHEMA).trim();
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(raw)) {
    throw new Error(`SAFETY ABORT: Invalid DATABASE_SCHEMA "${raw}".`);
  }
  return raw;
}

export function validateConnectionConfig(): ValidatedPoolConfig {
  const isProd = process.env.NODE_ENV === 'production';
  const isTest = process.env.NODE_ENV === 'test';
  const schema = getTargetSchema();
  const maxPool = Math.max(1, Number(process.env.DATABASE_POOL_MAX || 10));

  if (!isTest && schema !== PRODUCTION_SCHEMA) {
    throw new Error(`SAFETY ABORT: Velora requires DATABASE_SCHEMA="${PRODUCTION_SCHEMA}" (got "${schema}").`);
  }

  if (isTest) {
    const testUrl = (process.env.VELORA_TEST_DATABASE_URL || '').trim();
    const testDbName = (process.env.VELORA_TEST_DATABASE || '').trim();
    if (!testUrl && !testDbName) {
      throw new DatabaseUnavailableError(
        'Isolated PostgreSQL test environment not configured (set VELORA_TEST_DATABASE_URL or VELORA_TEST_DATABASE). Production database "velora" is never used for tests.'
      );
    }
    if (testUrl) {
      const parsed = new URL(testUrl);
      const urlDb = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
      if (!urlDb || urlDb === PRODUCTION_DATABASE) {
        throw new Error(`SAFETY ABORT: Automated tests must NEVER connect to production database "${PRODUCTION_DATABASE}".`);
      }
      return {
        poolConfig: {
          connectionString: testUrl,
          max: maxPool,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000,
        },
        expectedDatabase: urlDb,
        expectedSchema: schema,
        expectedUser: parsed.username ? decodeURIComponent(parsed.username) : null,
        hostDisplay: parsed.hostname || '127.0.0.1',
        portDisplay: parsed.port ? Number(parsed.port) : 5432,
      };
    }
    if (testDbName === PRODUCTION_DATABASE) {
      throw new Error(`SAFETY ABORT: Automated tests must NEVER connect to production database "${PRODUCTION_DATABASE}".`);
    }
    const host = (process.env.DATABASE_HOST || '127.0.0.1').trim();
    const port = Number(process.env.DATABASE_PORT || 5432);
    const user = (process.env.VELORA_TEST_USER || process.env.DATABASE_USER || 'postgres').trim();
    const password = process.env.VELORA_TEST_PASSWORD ?? process.env.DATABASE_PASSWORD ?? '';
    return {
      poolConfig: {
        host,
        port,
        database: testDbName,
        user,
        password,
        max: maxPool,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      },
      expectedDatabase: testDbName,
      expectedSchema: schema,
      expectedUser: user,
      hostDisplay: host,
      portDisplay: port,
    };
  }

  const envHost = process.env.DATABASE_HOST?.trim();
  const envPort = process.env.DATABASE_PORT?.trim();
  const envDb = process.env.DATABASE_NAME?.trim();
  const envUser = process.env.DATABASE_USER?.trim();
  const envPassword = process.env.DATABASE_PASSWORD;
  const rawUrl = process.env.DATABASE_URL?.trim();

  if (envDb && envDb !== PRODUCTION_DATABASE) {
    throw new Error(`SAFETY ABORT: Velora is strictly restricted to database "${PRODUCTION_DATABASE}" (got DATABASE_NAME="${envDb}").`);
  }

  if (rawUrl) {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('SAFETY ABORT: Invalid DATABASE_URL format.');
    }
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
      throw new Error(`SAFETY ABORT: Unsupported DATABASE_URL protocol "${parsed.protocol}".`);
    }
    const urlDb = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (urlDb !== PRODUCTION_DATABASE) {
      throw new Error(`SAFETY ABORT: DATABASE_URL must target database "${PRODUCTION_DATABASE}" (got "${urlDb || '<empty>'}").`);
    }
    const urlHost = parsed.hostname;
    const urlPort = parsed.port ? Number(parsed.port) : 5432;
    const urlUser = parsed.username ? decodeURIComponent(parsed.username) : '';

    if (envHost && urlHost && urlHost !== envHost) {
      throw new Error(`SAFETY ABORT: Conflicting DATABASE_URL host ("${urlHost}") and DATABASE_HOST ("${envHost}").`);
    }
    if (envPort && Number(envPort) !== urlPort) {
      throw new Error(`SAFETY ABORT: Conflicting DATABASE_URL port (${urlPort}) and DATABASE_PORT (${envPort}).`);
    }
    if (envUser && urlUser && urlUser !== envUser) {
      throw new Error(`SAFETY ABORT: Conflicting DATABASE_URL user ("${urlUser}") and DATABASE_USER ("${envUser}").`);
    }
    const urlSchema = parsed.searchParams.get('schema');
    if (urlSchema && urlSchema !== schema) {
      throw new Error(`SAFETY ABORT: Conflicting DATABASE_URL schema ("${urlSchema}") and DATABASE_SCHEMA ("${schema}").`);
    }
    if (isProd) {
      if (!['127.0.0.1', 'localhost'].includes(urlHost)) {
        throw new Error(`SAFETY ABORT: Production PostgreSQL host must be 127.0.0.1 (got "${urlHost}").`);
      }
      if (urlPort !== 5432) {
        throw new Error(`SAFETY ABORT: Production PostgreSQL port must be 5432 (got ${urlPort}).`);
      }
      if (urlUser && urlUser !== PRODUCTION_USER) {
        throw new Error(`SAFETY ABORT: Production PostgreSQL user must be "${PRODUCTION_USER}" (got "${urlUser}").`);
      }
      if (!parsed.password && !envPassword) {
        throw new Error('SAFETY ABORT: Production DATABASE_PASSWORD is required.');
      }
    }

    return {
      poolConfig: {
        connectionString: rawUrl,
        max: maxPool,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      },
      expectedDatabase: PRODUCTION_DATABASE,
      expectedSchema: schema,
      expectedUser: urlUser || envUser || (isProd ? PRODUCTION_USER : null),
      hostDisplay: urlHost || '127.0.0.1',
      portDisplay: urlPort,
    };
  }

  const host = envHost || '127.0.0.1';
  const port = envPort ? Number(envPort) : 5432;
  const user = envUser || PRODUCTION_USER;
  const password = envPassword ?? '';

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`SAFETY ABORT: Invalid DATABASE_PORT "${envPort}".`);
  }

  if (isProd) {
    if (!['127.0.0.1', 'localhost'].includes(host)) {
      throw new Error(`SAFETY ABORT: Production PostgreSQL host must be 127.0.0.1 (got "${host}").`);
    }
    if (port !== 5432) {
      throw new Error(`SAFETY ABORT: Production PostgreSQL port must be 5432 (got ${port}).`);
    }
    if (user !== PRODUCTION_USER) {
      throw new Error(`SAFETY ABORT: Production PostgreSQL user must be "${PRODUCTION_USER}" (got "${user}").`);
    }
    if (!password) {
      throw new Error('SAFETY ABORT: DATABASE_PASSWORD environment variable is required in production.');
    }
  }

  return {
    poolConfig: {
      host,
      port,
      database: PRODUCTION_DATABASE,
      user,
      password,
      max: maxPool,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    },
    expectedDatabase: PRODUCTION_DATABASE,
    expectedSchema: schema,
    expectedUser: user,
    hostDisplay: host,
    portDisplay: port,
  };
}

export async function initializeDatabaseConnection(): Promise<void> {
  const validated = validateConnectionConfig();
  activeTargetDatabase = validated.expectedDatabase;
  activeTargetSchema = validated.expectedSchema;
  activeHost = validated.hostDisplay;
  activePort = validated.portDisplay;

  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
  }

  dbConnected = false;
  cachedSchemaTables = [];
  cachedTableMap = new Map();
  cachedColumnMap = new Map();

  pool = new Pool(validated.poolConfig);

  pool.on('error', (err) => {
    dbConnected = false;
    lastDbError = err.message;
    console.error('[Velora PostgreSQL] Unexpected error on idle client:', err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  let client: pg.PoolClient | null = null;
  try {
    client = await pool.connect();
  } catch (connErr) {
    dbConnected = false;
    lastDbError = connErr instanceof Error ? connErr.message : String(connErr);
    if (isProd) {
      throw new Error(`Failed to connect to PostgreSQL database "${validated.expectedDatabase}": ${lastDbError}`);
    }
    console.warn(
      `[Velora Preview Warning] PostgreSQL not reachable at ${validated.hostDisplay}:${validated.portDisplay} (${lastDbError}). Running in disconnected preview mode (HTTP 503 for DB operations).`
    );
    return;
  }

  try {
    const res = await client.query<{
      current_database: string;
      current_user: string;
      current_schema: string;
    }>('SELECT current_database() AS current_database, current_user AS current_user, current_schema() AS current_schema');

    const row = res.rows[0];
    if (!row || row.current_database !== validated.expectedDatabase) {
      throw new Error(
        `SAFETY ABORT: Connected to PostgreSQL database "${row?.current_database}", expected "${validated.expectedDatabase}".`
      );
    }
    if (validated.expectedUser && row.current_user !== validated.expectedUser) {
      throw new Error(
        `SAFETY ABORT: Connected as PostgreSQL user "${row.current_user}", expected "${validated.expectedUser}".`
      );
    }
    if (row.current_schema !== validated.expectedSchema) {
      throw new Error(
        `SAFETY ABORT: Active PostgreSQL schema is "${row.current_schema}", expected "${validated.expectedSchema}".`
      );
    }

    dbConnected = true;
    lastDbError = null;
    await refreshSchemaMetadata(client);
    console.log(
      `[Velora PostgreSQL] Connected to "${row.current_database}" as "${row.current_user}" (schema "${row.current_schema}", ${cachedSchemaTables.length} tables).`
    );
  } catch (err) {
    dbConnected = false;
    lastDbError = err instanceof Error ? err.message : String(err);
    await pool.end().catch(() => {});
    pool = null;
    if (isProd) {
      throw err;
    }
    console.warn(`[Velora Preview Warning] ${lastDbError}`);
  } finally {
    if (client) client.release();
  }
}

export function isDatabaseConnected(): boolean {
  return Boolean(pool && dbConnected);
}

export function getPool(): pg.Pool {
  if (!pool || !dbConnected) {
    throw new DatabaseUnavailableError(lastDbError || `PostgreSQL database "${activeTargetDatabase}" is not connected.`);
  }
  return pool;
}

export async function query<R extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: SqlParam[]
): Promise<pg.QueryResult<R>> {
  const p = getPool();
  return p.query<R>(text, params);
}

export async function runInTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const p = getPool();
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function closeDb(): Promise<void> {
  dbConnected = false;
  if (pool) {
    const closing = pool;
    pool = null;
    await closing.end().catch(() => {});
  }
}

const SENSITIVE_COLUMNS = new Set([
  'password_hash',
  'password_salt',
  'token_hash',
  'session_token_hash',
  'mfa_secret',
  'api_key',
  'secret_value',
  'reset_token_hash',
]);

export function redactRow<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (SENSITIVE_COLUMNS.has(k.toLowerCase())) {
      clean[k] = v ? '[REDACTED]' : null;
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export function isSensitiveColumn(colName: string): boolean {
  return SENSITIVE_COLUMNS.has(colName.toLowerCase());
}

export async function refreshSchemaMetadata(client?: pg.PoolClient): Promise<void> {
  const schema = activeTargetSchema;
  const exec = client ? client : getPool();
  const res = await exec.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = $1 AND table_type = 'BASE TABLE'
     ORDER BY table_name ASC`,
    [schema]
  );
  const tables = res.rows.map((r) => r.table_name);
  cachedSchemaTables = tables;
  const map = new Map<string, string>();
  for (const t of tables) {
    map.set(t.toLowerCase(), t);
  }
  cachedTableMap = map;
  cachedColumnMap = new Map();
}

export function getAllSchemaTables(): string[] {
  return [...cachedSchemaTables];
}

/**
 * Resolves the exact PostgreSQL table identifier (preserving quoted mixed-case names like "Packing_Master" if present).
 */
export function resolveActualTableName(requestedName: string): string | null {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(requestedName)) return null;
  if (cachedSchemaTables.includes(requestedName)) return requestedName;
  const caseMatch = cachedTableMap.get(requestedName.toLowerCase());
  return caseMatch || null;
}

export function quoteIdentifier(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Invalid SQL identifier: "${ident}"`);
  }
  return `"${ident}"`;
}

export function resolveQuotedTable(requestedName: string): string {
  const actual = resolveActualTableName(requestedName);
  if (actual) return quoteIdentifier(actual);
  return quoteIdentifier(requestedName);
}

export async function getTableColumns(tableName: string, client?: pg.PoolClient): Promise<PgColumnInfo[]> {
  const actualName = resolveActualTableName(tableName) || tableName;
  const cached = cachedColumnMap.get(actualName);
  if (cached) return cached;

  const exec = client ? client : getPool();
  const res = await exec.query<{
    name: string;
    type: string;
    notnull: boolean;
    dflt_value: string | null;
    pk: number;
  }>(
    `SELECT
       c.column_name AS name,
       c.data_type AS type,
       (c.is_nullable = 'NO') AS notnull,
       c.column_default AS dflt_value,
       COALESCE(kcu.ordinal_position, 0)::int AS pk
     FROM information_schema.columns c
     LEFT JOIN information_schema.table_constraints tc
       ON tc.table_schema = c.table_schema
       AND tc.table_name = c.table_name
       AND tc.constraint_type = 'PRIMARY KEY'
     LEFT JOIN information_schema.key_column_usage kcu
       ON kcu.constraint_schema = tc.constraint_schema
       AND kcu.constraint_name = tc.constraint_name
       AND kcu.table_name = tc.table_name
       AND kcu.column_name = c.column_name
     WHERE c.table_schema = $1 AND c.table_name = $2
     ORDER BY c.ordinal_position ASC`,
    [activeTargetSchema, actualName]
  );

  cachedColumnMap.set(actualName, res.rows);
  return res.rows;
}

export async function getTableColumnNames(tableName: string, client?: pg.PoolClient): Promise<string[]> {
  const cols = await getTableColumns(tableName, client);
  return cols.map((c) => c.name);
}

export function getDatabaseStatus() {
  return {
    enabled: true,
    connected: dbConnected,
    host: activeHost,
    port: activePort,
    database: activeTargetDatabase,
    schema: activeTargetSchema,
    tableCount: cachedSchemaTables.length,
    lastError: lastDbError,
  };
}
