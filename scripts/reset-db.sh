#!/usr/bin/env bash
# DESTRUCTIVE RESET: deletes the Postgres volume (all data), rebuilds, re-migrates and re-seeds.
# Use this when you want the exact seeded starting state (for the automated tests or a clean demo).
# Normal restarts do NOT need this: `docker compose restart` keeps all data.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Removing containers and the database volume..."
docker compose down -v --remove-orphans

echo "==> Starting fresh..."
exec ./scripts/start.sh
