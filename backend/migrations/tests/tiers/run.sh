#!/bin/sh
# Checks backend/migrations/2026-12-17_tiers.sql on a throwaway local Postgres (14+): stubs, the migration
# twice (must be re-runnable), then checks.sql. Listens on 127.0.0.1 only, free port, temp data dir removed on exit.
# Usage: sh backend/migrations/tests/tiers/run.sh   (PG_BIN overrides the bin dir)
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
MIGRATION="$HERE/../../2026-12-17_tiers.sql"
PG="${PG_BIN:-$(dirname "$(command -v postgres)")}"
PORT=""
for p in $(seq 54400 54449); do
  if ! lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then PORT="$p"; break; fi
done
[ -n "$PORT" ] || { echo "No free port" >&2; exit 1; }
WORK="$(mktemp -d "${TMPDIR:-/tmp}/tiers-pgtest.XXXXXX")"
STARTED=0
cleanup() {
  status=$?
  if [ "$STARTED" = 1 ]; then "$PG/pg_ctl" -D "$WORK/data" -m fast -w stop >/dev/null 2>&1 || true; fi
  if [ "$status" != 0 ] && [ -f "$WORK/server.log" ]; then tail -n 20 "$WORK/server.log" >&2; fi
  case "$WORK" in */tiers-pgtest.*) rm -rf "$WORK" ;; esac
  exit "$status"
}
trap cleanup EXIT INT TERM
"$PG/initdb" -D "$WORK/data" -U postgres --auth=trust --no-locale -E UTF8 >"$WORK/initdb.log"
"$PG/pg_ctl" -D "$WORK/data" -l "$WORK/server.log" -w -o "-c listen_addresses=127.0.0.1 -c port=$PORT -c unix_socket_directories=''" start >/dev/null
STARTED=1
PSQL="$PG/psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PORT -U postgres -d postgres"
$PSQL -f "$HERE/stubs.sql"
echo "baseline: 2026-10-23_admin_user_limits.sql"; $PSQL -f "$HERE/../../2026-10-23_admin_user_limits.sql"
echo "migration, first run";  $PSQL -f "$MIGRATION"
echo "migration, second run"; $PSQL -c "set client_min_messages = warning" -f "$MIGRATION"
$PSQL -f "$HERE/checks.sql"
