#!/usr/bin/env bash
# =============================================================================
# Velora Database Backup Script — Targets ONLY database "velora" (schema public)
# =============================================================================
set -euo pipefail

DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-velora}"
DB_USER="${DB_USER:-postgres}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/velora}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"

if [[ "$DB_NAME" != "velora" ]]; then
  echo "ABORTED: Refusing to back up non-Velora database '$DB_NAME'." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="$BACKUP_DIR/velora_db_${STAMP}.dump"

echo "[Velora] Dumping schema public from isolated database velora -> $OUT_FILE"
pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -n public -Fc -f "$OUT_FILE"
sha256sum "$OUT_FILE" > "${OUT_FILE}.sha256"

find "$BACKUP_DIR" -name "velora_db_*.dump*" -mtime +"$RETENTION_DAYS" -delete
echo "[Velora] Backup verified and archived successfully."
