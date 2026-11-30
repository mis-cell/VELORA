#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-3011}"
URL="http://127.0.0.1:${PORT}/api/v1/health"

echo "[Velora] Checking $URL ..."
RESP="$(curl -fsS "$URL")"
echo "$RESP"
echo "[Velora] Health check PASSED."
