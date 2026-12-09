#!/usr/bin/env bash
# =============================================================================
# Velora Safe Database Restore Script — Targets ONLY database "velora"
# =============================================================================
set -euo pipefail

BACKUP_FILE="${1:-}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-velora}"
DB_USER="${DB_USER:-postgres}"

if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Usage: $0 /path/to/velora_db_YYYYMMDD_HHMMSS.dump" >&2
  exit 1
fi

if [[ "$DB_NAME" != "velora" ]]; then
  echo "ABORTED: Restore strictly limited to DB_NAME=velora." >&2
  exit 1
fi

if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

echo "[Velora] Restoring schema public into isolated database velora..."
pg_restore -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -n public --clean --if-exists "$BACKUP_FILE"
echo "[Velora] Restore complete."
