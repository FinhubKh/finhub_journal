#!/bin/sh
# Checks backend/migrations/2026-12-11_sync_summary.sql on a throwaway Postgres 17: the same
# baseline as partial_close_dedupe, then 2026-12-10 and the new migration (twice: it must be
# re-runnable), then every partial_close_dedupe check against the new function, then
# checks.sql here (the "inserted" count and the new column's grant).
# Usage (from anywhere): sh backend/migrations/tests/sync_summary/run.sh
#
# The server listens on 127.0.0.1 only, on a free port (never 5432), with no Unix socket. Its
# data directory lives in a temporary directory this script creates and removes again.
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
MIG="$REPO/backend/migrations"
PCD="$MIG/tests/partial_close_dedupe"
MIGRATION="$MIG/2026-12-11_sync_summary.sql"
PG="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"

"$PG/postgres" --version | grep -q ' 17\.' || { echo "Postgres 17 not found in $PG" >&2; exit 1; }

PORT=""
for p in $(seq 54330 54399); do
  if ! lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then PORT="$p"; break; fi
done
[ -n "$PORT" ] || { echo "No free port in 54330-54399" >&2; exit 1; }

WORK="$(mktemp -d "${TMPDIR:-/tmp}/sum-pgtest.XXXXXX")"
STARTED=0
cleanup() {
  status=$?
  if [ "$STARTED" = 1 ]; then "$PG/pg_ctl" -D "$WORK/data" -m fast -w stop >/dev/null 2>&1 || true; fi
  if [ "$status" != 0 ] && [ -f "$WORK/server.log" ]; then
    echo "--- server.log (tail) ---" >&2
    tail -n 20 "$WORK/server.log" >&2
  fi
  case "$WORK" in
    */sum-pgtest.*) rm -rf "$WORK" ;;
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
$PSQL -f "$MIG/tests/sync_and_bundle_performance/stubs.sql"
$PSQL -f "$PCD/stubs.sql"
echo "baseline"
$PSQL -f "$MIG/2026-09-15_account_risk_eligibility.sql"
sed -n '/^create or replace function public.trg_refresh_account_trade_stats/,/^-- Backfill every existing account once./p' \
  "$MIG/2026-08-17_account_trade_stats.sql" >"$WORK/stats_triggers.sql"
$PSQL -f "$WORK/stats_triggers.sql"
$PSQL -f "$MIG/2026-08-17_trade_session_from_open_time.sql"
$PSQL -f "$MIG/2026-09-18_journal_breakdown_direction_outcome.sql"
$PSQL -c "set client_min_messages = warning" -f "$MIG/2026-12-07_sync_and_bundle_performance.sql"
$PSQL -f "$PCD/seed.sql"
$PSQL -f "$MIG/2026-12-10_partial_close_dedupe.sql"
echo "migration, first run"
$PSQL -f "$MIGRATION"
echo "migration, second run"
$PSQL -c "set client_min_messages = warning" -f "$MIGRATION"
echo "partial_close_dedupe checks"
$PSQL -f "$PCD/checks.sql"
echo "sync_summary checks"
$PSQL -f "$HERE/checks.sql"
echo "all checks passed"
