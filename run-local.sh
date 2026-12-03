#!/usr/bin/env bash
set -euo pipefail

# RASTREA Local & Offline Launcher (Python 3.11+ backend + built static PWA)
PORT="${PORT:-3000}"

if [ ! -d "dist" ]; then
  echo "Building static PWA bundle..."
  if command -v pnpm >/dev/null 2>&1; then
    pnpm run build
  else
    npm run build
  fi
fi

echo "Starting RASTREA standalone Python backend + offline PWA on http://localhost:${PORT}"
exec python3 -m python_backend.server --port "${PORT}"
