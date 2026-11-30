#!/usr/bin/env bash
# =============================================================================
# Velora Safe PostgreSQL Setup Script (Bally Jute Company Limited)
# Ubuntu 24.04 — Existing PostgreSQL Server "BJCL" (192.168.1.6)
# STRICT ISOLATION: Targets ONLY individual database "sale" (schema "velora").
# NEVER modifies, drops, restarts, or touches SQC, bjcl_db, production, or any other DB.
# =============================================================================
set -euo pipefail

DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-sale}"
DB_SCHEMA="${DB_SCHEMA:-velora}"
DB_USER="${DB_USER:-velora_app}"
CREATE_DB="${CREATE_DB:-1}"

if [[ "$DB_NAME" != "sale" ]]; then
  echo "ABORTED: Velora is strictly restricted to individual database DB_NAME=sale (got: $DB_NAME)." >&2
  exit 1
fi

if [[ -z "${DB_PASSWORD:-}" ]]; then
  echo "ERROR: Please pass DB_PASSWORD='<strong-password>' when running this script." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DDL_FILE="${SCRIPT_DIR}/../database/schema/velora_postgres.sql"

if [[ "$CREATE_DB" == "1" ]]; then
  echo "[Velora] Ensuring dedicated role '${DB_USER}' and isolated database '${DB_NAME}' exist on PostgreSQL..."
  ROLE_EXISTS="$(sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = '${DB_USER}'")"
  if [[ "$ROLE_EXISTS" != "1" ]]; then
    printf "CREATE ROLE %s WITH LOGIN PASSWORD :'velora_pw';\n" "${DB_USER}" | sudo -u postgres psql -v ON_ERROR_STOP=1 -v velora_pw="${DB_PASSWORD}"
    echo "[Velora] Created dedicated role '${DB_USER}'."
  else
    printf "ALTER ROLE %s WITH LOGIN PASSWORD :'velora_pw';\n" "${DB_USER}" | sudo -u postgres psql -v ON_ERROR_STOP=1 -v velora_pw="${DB_PASSWORD}"
    echo "[Velora] Updated password for existing role '${DB_USER}'."
  fi

  DB_EXISTS="$(sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = '${DB_NAME}'")"
  if [[ "$DB_EXISTS" != "1" ]]; then
    sudo -u postgres createdb -O "${DB_USER}" "${DB_NAME}"
    echo "[Velora] Created isolated database '${DB_NAME}' owned by '${DB_USER}' (SQC, bjcl_db, production untouched)."
  else
    echo "[Velora] Database '${DB_NAME}' already exists — leaving all other databases untouched."
  fi

  sudo -u postgres psql -d "${DB_NAME}" -v ON_ERROR_STOP=1 <<SQL
GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};
CREATE SCHEMA IF NOT EXISTS ${DB_SCHEMA} AUTHORIZATION ${DB_USER};
GRANT ALL PRIVILEGES ON SCHEMA ${DB_SCHEMA} TO ${DB_USER};
ALTER DATABASE ${DB_NAME} SET search_path TO ${DB_SCHEMA}, public;
SQL
fi

echo "[Velora] Applying all 87 Velora ERP tables into schema '${DB_SCHEMA}' of database '${DB_NAME}' on ${DB_HOST}:${DB_PORT}..."
PGPASSWORD="${DB_PASSWORD}" psql "host=${DB_HOST} port=${DB_PORT} dbname=${DB_NAME} user=${DB_USER}" -v ON_ERROR_STOP=1 -f "${DDL_FILE}"

TABLE_COUNT="$(PGPASSWORD="${DB_PASSWORD}" psql "host=${DB_HOST} port=${DB_PORT} dbname=${DB_NAME} user=${DB_USER}" -tAc "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '${DB_SCHEMA}'")"
echo "[Velora] SUCCESS: ${TABLE_COUNT} tables ready in database '${DB_NAME}' (schema '${DB_SCHEMA}') for Bally Jute Company Limited."
