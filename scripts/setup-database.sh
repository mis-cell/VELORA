#!/usr/bin/env bash
# =============================================================================
# Velora Read-Only PostgreSQL Verification Script (Bally Jute Company Limited)
# Ubuntu 24.04 — PostgreSQL 127.0.0.1:5432, database "sale", schema "public"
# STRICT SAFETY: Read-only inspection ONLY. Never creates/alters roles, tables,
# databases, schemas, or seeds data on the production "sale" database.
# =============================================================================
set -euo pipefail

DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-sale}"
DB_SCHEMA="${DB_SCHEMA:-public}"
DB_USER="${DB_USER:-velora_app}"

if [[ "$DB_NAME" != "sale" ]]; then
  echo "ABORTED: Velora is strictly restricted to DB_NAME=sale (got: $DB_NAME)." >&2
  exit 1
fi

if [[ "$DB_USER" != "velora_app" ]]; then
  echo "ABORTED: Velora is strictly restricted to DB_USER=velora_app (got: $DB_USER)." >&2
  exit 1
fi

if [[ "$DB_SCHEMA" != "public" ]]; then
  echo "ABORTED: Velora is strictly restricted to DB_SCHEMA=public (got: $DB_SCHEMA)." >&2
  exit 1
fi

if [[ -z "${DATABASE_PASSWORD:-${DB_PASSWORD:-}}" ]]; then
  echo "ERROR: Set DATABASE_PASSWORD in the environment before running verification." >&2
  exit 1
fi

PASS="${DATABASE_PASSWORD:-${DB_PASSWORD}}"
CONN="host=${DB_HOST} port=${DB_PORT} dbname=${DB_NAME} user=${DB_USER}"

echo "[Velora] Verifying read-only PostgreSQL identity on ${DB_HOST}:${DB_PORT}/${DB_NAME} (${DB_SCHEMA})..."
PGPASSWORD="${PASS}" psql "${CONN}" -v ON_ERROR_STOP=1 -Atc \
  "SELECT 'db=' || current_database() || ' user=' || current_user || ' schema=' || current_schema();"

TABLE_COUNT="$(PGPASSWORD="${PASS}" psql "${CONN}" -v ON_ERROR_STOP=1 -Atc \
  "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '${DB_SCHEMA}' AND table_type = 'BASE TABLE';")"
echo "[Velora] Found ${TABLE_COUNT} pre-created base tables in ${DB_NAME}.${DB_SCHEMA}."

echo "[Velora] Checking Packing_Master / packing_master identifier:"
PGPASSWORD="${PASS}" psql "${CONN}" -v ON_ERROR_STOP=1 -Atc \
  "SELECT table_name FROM information_schema.tables WHERE table_schema = '${DB_SCHEMA}' AND lower(table_name) = 'packing_master';"

echo "[Velora] Read-only verification complete (no schema DDL or roles modified)."
