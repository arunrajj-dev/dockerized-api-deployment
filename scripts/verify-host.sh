#!/usr/bin/env bash
set -euo pipefail
export PORT="${PORT:-33173}"
node dist/server.js &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
for attempt in {1..30}; do
  if curl -fsS "http://127.0.0.1:$PORT/health/ready"; then break; fi
  kill -0 "$pid"
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/health/live"
curl -fsS "http://127.0.0.1:$PORT/health/ready"
curl -fsS "http://127.0.0.1:$PORT/api/info"
kill -TERM "$pid"
wait "$pid"
trap - EXIT
