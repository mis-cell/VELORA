#!/usr/bin/env bash
# =============================================================================
# Velora Ubuntu 22.04/24.04 Local Server Installer (Bally Jute Company Limited)
# Connects cleanly to existing PostgreSQL server using isolated database 'sale'
# =============================================================================
set -euo pipefail

APP_DIR="/opt/velora"
SERVICE_NAME="velora"

echo "[Velora] Installing Bally Jute Company Limited ERP on Ubuntu (Port 3011)..."
mkdir -p "$APP_DIR"
cp -r . "$APP_DIR/"
cd "$APP_DIR"

npm ci
npm run build

if [[ -f deployment/systemd/velora.service ]]; then
  sudo cp deployment/systemd/velora.service /etc/systemd/system/${SERVICE_NAME}.service
  sudo systemctl daemon-reload
  sudo systemctl enable ${SERVICE_NAME}
  sudo systemctl restart ${SERVICE_NAME}
fi

if [[ -f deployment/nginx/velora.conf ]]; then
  sudo cp deployment/nginx/velora.conf /etc/nginx/sites-available/velora.conf
  sudo ln -sf /etc/nginx/sites-available/velora.conf /etc/nginx/sites-enabled/velora.conf
  sudo nginx -t && sudo systemctl reload nginx
fi

echo "[Velora] Installed and active on http://127.0.0.1:3011"
