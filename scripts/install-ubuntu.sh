#!/usr/bin/env bash
# =============================================================================
# Velora Ubuntu 24.04 Isolated Server Installer (Bally Jute Company Limited)
# Runs standalone on Port 3011 without disturbing any existing apps/databases
# (SQC, bjcl_db, production, existing Nginx sites remain 100% untouched).
# =============================================================================
set -euo pipefail

APP_DIR="/home/ubuntu/VELORA"
SERVICE_NAME="velora"
BACKUP_DIR="/var/backups/velora"

echo "[Velora] Installing Bally Jute Company Limited ERP into ${APP_DIR} (Port 3011)..."

# 1. Ensure ubuntu service user exists (never alters PostgreSQL roles or other services)
if ! id -u ubuntu >/dev/null 2>&1; then
  echo "ERROR: Expected system user 'ubuntu' does not exist." >&2
  exit 1
fi

# 2. Ensure directories exist
sudo mkdir -p "$APP_DIR" "$APP_DIR/data" "$BACKUP_DIR"

# 3. Copy source files into /home/ubuntu/VELORA if running from another clone folder
CURRENT_DIR="$(pwd)"
if [[ "$CURRENT_DIR" != "$APP_DIR" ]]; then
  sudo cp -a . "$APP_DIR/"
fi

cd "$APP_DIR"

# 4. Install dependencies & build production frontend bundle
echo "[Velora] Installing Node.js dependencies..."
sudo -u ubuntu npm install --no-audit --no-fund
echo "[Velora] Building production frontend bundle..."
sudo -u ubuntu npm run build

# 5. Set safe ownership exclusively for Velora directories
sudo chown -R ubuntu:ubuntu "$APP_DIR" "$BACKUP_DIR"
if [[ -f "$APP_DIR/.env" ]]; then
  sudo chmod 600 "$APP_DIR/.env"
fi

# 6. Install & start isolated systemd service on Port 3011 (does NOT touch Nginx or other ports)
NODE_BIN="$(command -v node)"
echo "[Velora] Detected Node.js binary: ${NODE_BIN}"
sudo sed "s|__NODE_BIN__|${NODE_BIN}|g" "$APP_DIR/deployment/systemd/velora.service" | sudo tee "/etc/systemd/system/${SERVICE_NAME}.service" >/dev/null

sudo systemctl daemon-reload
sudo systemctl enable "${SERVICE_NAME}"
sudo systemctl restart "${SERVICE_NAME}"

# 7. If UFW firewall is active, allow ONLY Port 3011 without altering any existing rules
if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 3011/tcp comment "Velora ERP (Bally Jute)"
fi

echo ""
echo "[Velora] Installed & running independently on Port 3011:"
echo "  Local LAN URL : http://192.168.1.6:3011"
echo "  Static IP URL : http://115.187.60.183:3011"
echo "  Health Check  : http://127.0.0.1:3011/api/v1/health"
