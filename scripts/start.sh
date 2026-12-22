#!/usr/bin/env bash
# Start LeaveFlow from a clean checkout: build images, start db + api + web, wait until healthy.
# Data in the Postgres volume is preserved across normal restarts (docker compose restart / down).
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Starting LeaveFlow (build + start + wait for healthchecks)..."
docker compose up -d --build --wait

echo
echo "Ready:"
echo "  Web app : http://localhost:${FRONTEND_PORT:-3000}"
echo "  API     : http://localhost:${BACKEND_PORT:-4000}/api/health"
echo
echo "Demo accounts (synthetic, password: ${SEED_PASSWORD:-DemoPass123!}):"
echo "  Agylen (employee) : agylen@grubbs.test"
echo "  Nizam  (employee) : nizam@grubbs.test"
echo "  Maeva  (manager)  : maeva@grubbs.test"
echo
echo "Run the automated API tests against this fresh database:"
echo "  docker compose exec backend npm test"
