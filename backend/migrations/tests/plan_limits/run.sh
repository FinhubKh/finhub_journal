#!/bin/sh
# Checks backend/migrations/2026-12-20_plan_limits.sql on a throwaway local Postgres (14+): the tiers stubs, the
# limits, chart_layouts and tiers migrations, this migration twice (must be re-runnable), then checks.sql.
# 127.0.0.1 only, free port, temp data dir removed on exit.
# Usage: sh backend/migrations/tests/plan_limits/run.sh   (PG_BIN overrides the bin dir)
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
M="$HERE/../.."
PG="${PG_BIN:-$(dirname "$(command -v postgres)")}"
PORT=""
for p in $(seq 54500 54549); do
  if ! lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then PORT="$p"; break; fi
done
[ -n "$PORT" ] || { echo "No free port" >&2; exit 1; }
WORK="$(mktemp -d "${TMPDIR:-/tmp}/planlim-pgtest.XXXXXX")"
STARTED=0
cleanup() {
  status=$?
  if [ "$STARTED" = 1 ]; then "$PG/pg_ctl" -D "$WORK/data" -m fast -w stop >/dev/null 2>&1 || true; fi
  if [ "$status" != 0 ] && [ -f "$WORK/server.log" ]; then tail -n 20 "$WORK/server.log" >&2; fi
  case "$WORK" in */planlim-pgtest.*) rm -rf "$WORK" ;; esac
  exit "$status"
}
trap cleanup EXIT INT TERM
"$PG/initdb" -D "$WORK/data" -U postgres --auth=trust --no-locale -E UTF8 >"$WORK/initdb.log"
"$PG/pg_ctl" -D "$WORK/data" -l "$WORK/server.log" -w -o "-c listen_addresses=127.0.0.1 -c port=$PORT -c unix_socket_directories=''" start >/dev/null
STARTED=1
PSQL="$PG/psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PORT -U postgres -d postgres"
$PSQL -f "$HERE/../tiers/stubs.sql"
$PSQL -f "$HERE/extra_stubs.sql"
$PSQL -f "$M/2026-10-23_admin_user_limits.sql"
$PSQL -f "$M/2026-12-02_chart_layouts.sql"
$PSQL -f "$M/2026-12-17_tiers.sql"
echo "migration, first run";  $PSQL -f "$M/2026-12-20_plan_limits.sql"
echo "migration, second run"; $PSQL -c "set client_min_messages = warning" -f "$M/2026-12-20_plan_limits.sql"
$PSQL -f "$HERE/checks.sql"
