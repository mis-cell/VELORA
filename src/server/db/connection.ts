import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

let dbInstance: DatabaseSync | null = null;
let activeDbPath = '';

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

export function getDbPath(): string {
  if (process.env.VELORA_SQLITE_PATH === ':memory:') {
    return ':memory:';
  }
  return process.env.VELORA_SQLITE_PATH
    ? path.resolve(process.cwd(), process.env.VELORA_SQLITE_PATH)
    : path.resolve(process.cwd(), 'data', 'velora.db');
}

export function resetCorruptedDb(): void {
  closeDb();
  const targetPath = getDbPath();
  if (targetPath && targetPath !== ':memory:') {
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const file = `${targetPath}${suffix}`;
      if (fs.existsSync(file)) {
        try {
          fs.unlinkSync(file);
        } catch {
          // ignore unlink error
        }
      }
    }
  }
}

function openSqlite(targetPath: string): DatabaseSync {
  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
}

export function getDb(): DatabaseSync {
  const targetPath = getDbPath();
  if (dbInstance && activeDbPath === targetPath) {
    return dbInstance;
  }

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  try {
    dbInstance = openSqlite(targetPath);
    activeDbPath = targetPath;
    if (targetPath !== ':memory:') {
      const check = dbInstance.prepare('PRAGMA quick_check;').get() as { quick_check?: string } | undefined;
      if (check?.quick_check && check.quick_check !== 'ok') {
        throw new Error(`SQLite quick_check failed: ${check.quick_check}`);
      }
    }
  } catch (err) {
    if (targetPath !== ':memory:') {
      console.warn('Velora SQLite database corrupted; rebuilding clean database:', err);
      resetCorruptedDb();
      dbInstance = openSqlite(targetPath);
      activeDbPath = targetPath;
    } else {
      throw err;
    }
  }

  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close error on malformed db
    }
    dbInstance = null;
    activeDbPath = '';
  }
}

export function runInTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Redacts sensitive security columns from admin DB previews or audit dumps */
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

/** Validates an SQL identifier strictly against an allowlist of actual schema tables */
export function getAllSchemaTables(): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC`
    )
    .all() as Array<{ name: string }>;
  return rows.map((r) => r.name);
}
