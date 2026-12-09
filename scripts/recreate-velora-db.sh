#!/usr/bin/env bash
# ============================================================================
# Velora ERP — Clean PostgreSQL "velora" Database Recreation & Cutover Script
#
# What this script does (and ONLY what it does):
#   1. Stops conflicting Velora services / orphan port 3011 listeners.
#   2. Ensures PostgreSQL role "postgres" has password "postgres".
#   3. Terminates connections ONLY to legacy database "sale" and drops ONLY "sale".
#      (All other PostgreSQL databases and schemas remain completely untouched.)
#   4. Creates database "velora" (owner: postgres, encoding: UTF8) if missing.
#   5. Loads the clean 90-table relational schema + baseline seed:
#        database/schema/velora_fresh_relational.sql
#   6. Updates .env for DATABASE_NAME=velora, DATABASE_USER=postgres, DATABASE_PASSWORD=postgres.
#   7. Runs `npm run db:provision` (syncs modules, role permissions, Super Admin `admin`).
#   8. Rebuilds frontend bundle (`npm run build`) and starts Velora cleanly via PM2.
#
# Usage on Ubuntu server:
#   cd ~/VELORA
#   git pull origin main
#   sed -i 's/\r$//' scripts/recreate-velora-db.sh
#   bash scripts/recreate-velora-db.sh
# ============================================================================
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

echo "============================================================"
echo "  Velora ERP — Fresh PostgreSQL 'velora' Cutover"
echo "  Workspace: $APP_DIR"
echo "============================================================"

# 1. Stop any conflicting service or orphan process holding port 3011
echo "[1/7] Stopping existing Velora services & clearing port 3011..."
if command -v systemctl >/dev/null 2>&1; then
  if systemctl is-active --quiet velora 2>/dev/null || systemctl is-enabled --quiet velora 2>/dev/null; then
    echo "  -> Disabling conflicting systemd velora.service (PM2 will manage port 3011)"
    sudo systemctl stop velora || true
    sudo systemctl disable velora || true
  fi
fi
if command -v pm2 >/dev/null 2>&1; then
  pm2 stop velora 2>/dev/null || true
fi
if command -v fuser >/dev/null 2>&1; then
  sudo fuser -k 3011/tcp 2>/dev/null || true
fi

# 2. Configure PostgreSQL role "postgres", drop ONLY "sale", create "velora"
echo "[2/7] Configuring PostgreSQL: setting 'postgres' password, dropping ONLY 'sale', creating 'velora'..."
sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
ALTER USER postgres WITH SUPERUSER PASSWORD 'postgres';

SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = 'sale'
  AND pid <> pg_backend_pid();

DROP DATABASE IF EXISTS "sale";
SQL

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'velora'" | grep -q 1; then
  sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"velora\" WITH OWNER = postgres ENCODING = 'UTF8';"
  echo "  -> Created fresh PostgreSQL database 'velora' owned by 'postgres'."
else
  echo "  -> PostgreSQL database 'velora' already exists; applying schema & seed idempotently."
fi

# 3. Apply clean relational schema + baseline masters (90 active tables)
echo "[3/7] Applying relational schema & seeds to database 'velora'..."
PGPASSWORD=postgres psql -h 127.0.0.1 -p 5432 -U postgres -d velora -v ON_ERROR_STOP=1 -f "$APP_DIR/database/schema/velora_fresh_relational.sql"

# 4. Update .env cleanly for database 'velora'
echo "[4/7] Updating .env for PostgreSQL 'velora' (user: postgres)..."
if [[ -f "$APP_DIR/.env" ]]; then
  cp "$APP_DIR/.env" "$APP_DIR/.env.bak.$(date +%Y%m%d%H%M%S)"
fi

EXISTING_SECRET=""
if [[ -f "$APP_DIR/.env" ]]; then
  EXISTING_SECRET="$(grep -E '^VELORA_TOKEN_SECRET=' "$APP_DIR/.env" | head -n1 | cut -d'=' -f2- || true)"
fi
if [[ -z "$EXISTING_SECRET" ]]; then
  EXISTING_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
fi

cat > "$APP_DIR/.env" <<EOF
NODE_ENV=production
PORT=3011
HOST=0.0.0.0

DATABASE_HOST=127.0.0.1
DATABASE_PORT=5432
DATABASE_NAME=velora
DATABASE_USER=postgres
DATABASE_PASSWORD=postgres
DATABASE_SCHEMA=public
DATABASE_SSL=false

DATABASE_MIGRATION_USER=postgres
DATABASE_MIGRATION_PASSWORD=postgres

VELORA_TOKEN_SECRET=$EXISTING_SECRET
EOF

# 5. Provision RBAC modules, role permissions & initial Super Admin account
echo "[5/7] Provisioning modules, permissions, and Super Admin user..."
if [[ ! -d "$APP_DIR/node_modules" ]]; then
  npm install
fi
npm run db:provision

# 6. Build frontend production bundle
echo "[6/7] Building frontend bundle (npm run build)..."
npm run build

# 7. Start cleanly via PM2 (single process on port 3011)
echo "[7/7] Starting Velora cleanly via PM2..."
if command -v pm2 >/dev/null 2>&1; then
  pm2 delete velora 2>/dev/null || true
  PORT=3011 NODE_ENV=production pm2 start npm --name velora --cwd "$APP_DIR" -- run start
  pm2 save || true
else
  echo "  -> PM2 not installed; start manually with: PORT=3011 NODE_ENV=production npm run start"
fi

sleep 2
echo "Checking local health endpoint..."
curl -sS http://127.0.0.1:3011/api/v1/ready || true
echo ""
echo "============================================================"
echo "  Velora PostgreSQL 'velora' Cutover Complete!"
echo "  Database : velora (postgres / postgres)"
echo "  Login ID : admin"
echo "  Password : \${VELORA_ADMIN_PASSWORD:-Admin@1234}"
echo "============================================================"
