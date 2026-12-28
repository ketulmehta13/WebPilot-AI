#!/bin/sh
# Without REDIS_URL, the container brings its own Redis. It listens on a socket only, which websites in the browser cannot reach.
# Its data lives as long as the container: after a new deployment, the web app sends waiting tasks again.
# When it is full, the oldest finished tasks go first. The queue has no expiry date, so it always stays.
set -e
if [ -z "$REDIS_URL" ]; then
  redis-server --port 0 --unixsocket /data/redis.sock --dir /data --appendonly yes --maxmemory 64mb --maxmemory-policy volatile-lru --daemonize yes >/dev/null
  until redis-cli -s /data/redis.sock ping 2>/dev/null | grep -q PONG; do sleep 0.2; done
  export REDIS_URL="unix:///data/redis.sock?db=0"
fi
# exec: uvicorn receives SIGTERM directly, so interrupted tasks are left for the next worker.
exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port "${PORT:-8000}" --timeout-graceful-shutdown 10
