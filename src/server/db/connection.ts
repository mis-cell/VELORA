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
  return process.env.VELORA_SQLITE_PATH
    ? path.resolve(process.cwd(), process.env.VELORA_SQLITE_PATH)
    : path.resolve(process.cwd(), 'data', 'velora.db');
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

  dbInstance = new DatabaseSync(targetPath);
  activeDbPath = targetPath;
  dbInstance.exec('PRAGMA journal_mode = WAL;');
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  dbInstance.exec('PRAGMA busy_timeout = 5000;');
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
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
