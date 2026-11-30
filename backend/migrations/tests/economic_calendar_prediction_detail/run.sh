#!/bin/sh
# Checks the economic calendar prediction detail migration on a throwaway Postgres 17:
# stubs -> base economic_calendar_macro migration -> 2026-11-28 predictions migration twice ->
# 2026-11-29 predictions fixes migration twice -> 2026-11-30 prediction detail migration twice ->
# checks.sql.
# Usage (from anywhere): sh backend/migrations/tests/economic_calendar_prediction_detail/run.sh
#
# The server listens on 127.0.0.1 only, on a free port (never 5432), with no Unix socket. Its
# data directory lives in a temporary directory this script creates and removes again; the
# server is stopped on exit, whether the checks pass or fail.
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
BASE_MIGRATION="$REPO/backend/migrations/2026-11-28_economic_calendar_macro.sql"
PRED_MIGRATION="$REPO/backend/migrations/2026-11-28_economic_calendar_predictions.sql"
FIX_MIGRATION="$REPO/backend/migrations/2026-11-29_economic_calendar_predictions_fixes.sql"
DETAIL_MIGRATION="$REPO/backend/migrations/2026-11-30_economic_calendar_prediction_detail.sql"
STUBS="$REPO/backend/migrations/tests/economic_calendar_macro/stubs.sql"
PG="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"

"$PG/postgres" --version | grep -q ' 17\.' || { echo "Postgres 17 not found in $PG" >&2; exit 1; }

PORT=""
for p in $(seq 54330 54399); do
  if ! lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then PORT="$p"; break; fi
done
[ -n "$PORT" ] || { echo "No free port in 54330-54399" >&2; exit 1; }

WORK="$(mktemp -d "${TMPDIR:-/tmp}/ecpd-pgtest.XXXXXX")"
STARTED=0
cleanup() {
  status=$?
  if [ "$STARTED" = 1 ]; then "$PG/pg_ctl" -D "$WORK/data" -m fast -w stop >/dev/null 2>&1 || true; fi
  if [ "$status" != 0 ] && [ -f "$WORK/server.log" ]; then
    echo "--- server.log (tail) ---" >&2
    tail -n 20 "$WORK/server.log" >&2
  fi
  case "$WORK" in
    */ecpd-pgtest.*) rm -rf "$WORK" ;;
  esac
  exit "$status"
}
trap cleanup EXIT INT TERM

"$PG/initdb" -D "$WORK/data" -U postgres --auth=trust --no-locale -E UTF8 >"$WORK/initdb.log"
"$PG/pg_ctl" -D "$WORK/data" -l "$WORK/server.log" -w \
  -o "-c listen_addresses=127.0.0.1 -c port=$PORT -c unix_socket_directories=''" start >/dev/null
STARTED=1
echo "Postgres 17 on 127.0.0.1:$PORT (data in $WORK)"

PSQL="$PG/psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PORT -U postgres -d postgres"
$PSQL -f "$STUBS"
$PSQL -f "$BASE_MIGRATION"
echo "predictions migration, first run"
$PSQL -f "$PRED_MIGRATION"
echo "predictions migration, second run"
$PSQL -c "set client_min_messages = warning" -f "$PRED_MIGRATION"
echo "predictions fixes migration, first run"
$PSQL -f "$FIX_MIGRATION"
echo "predictions fixes migration, second run"
$PSQL -c "set client_min_messages = warning" -f "$FIX_MIGRATION"
echo "prediction detail migration, first run"
$PSQL -f "$DETAIL_MIGRATION"
echo "prediction detail migration, second run"
$PSQL -c "set client_min_messages = warning" -f "$DETAIL_MIGRATION"
$PSQL -f "$HERE/checks.sql"