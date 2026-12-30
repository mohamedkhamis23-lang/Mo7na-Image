#!/usr/bin/env bash
# Zero-downtime server-side deployment script executed by GitHub Actions (or manually via SSH).
# Mirrors mo7na-story and mo7na-video deployment flow. Preserves data/marid.db, data/uploads/, and .env outside git.
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/mo7na-image}"
SERVICE_NAME="${SERVICE_NAME:-mo7na-image}"
NODE24_BIN="${NODE24_BIN:-/usr/local/node24/bin}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:4002/image/api/health}"

export PATH="${NODE24_BIN}:${PATH}"

echo "=== [1/5] Pulling latest code from GitHub (main) ==="
cd "${APP_DIR}"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1 && git remote get-url origin >/dev/null 2>&1; then
  git fetch origin main
  git reset --hard origin/main
else
  echo "Skipping git pull (no origin remote configured)."
fi

echo "=== [2/5] Installing dependencies (Node $(node -v)) ==="
npm ci

echo "=== [3/5] Building frontend & checking types (BASE_PATH=/image) ==="
BASE_PATH=/image npm run build

echo "=== [4/5] Restarting systemd service (${SERVICE_NAME}) ==="
systemctl restart "${SERVICE_NAME}"

echo "=== [5/5] Verifying live health endpoint (${HEALTH_URL}) ==="
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS "${HEALTH_URL}" | grep -q '"ok":true'; then
    echo ""
    echo "Health check PASSED!"
    curl -fsS "${HEALTH_URL}"
    echo ""
    exit 0
  fi
  sleep 1
done

echo "ERROR: Health check failed after 10s!"
journalctl -u "${SERVICE_NAME}" -n 40 --no-pager || true
exit 1
