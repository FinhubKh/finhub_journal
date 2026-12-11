#!/bin/sh
# Checks backend/migrations/2026-12-11_ai_coach.sql on a throwaway Postgres 17: stubs, seed,
# the migration twice (it must be re-runnable), then checks.sql and checks_timing.sql, then a
# two-session SKIP LOCKED test.
# Usage (from anywhere): sh backend/migrations/tests/ai_coach/run.sh
#
# The server listens on 127.0.0.1 only, on a free port (never 5432), with no Unix socket. Its
# data directory lives in a temporary directory this script creates and removes again.
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
MIGRATION="$REPO/backend/migrations/2026-12-11_ai_coach.sql"
PG="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"

"$PG/postgres" --version | grep -q ' 17\.' || { echo "Postgres 17 not found in $PG" >&2; exit 1; }

PORT=""
for p in $(seq 54330 54399); do
  if ! lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then PORT="$p"; break; fi
done
[ -n "$PORT" ] || { echo "No free port in 54330-54399" >&2; exit 1; }

WORK="$(mktemp -d "${TMPDIR:-/tmp}/ai-coach-pgtest.XXXXXX")"
STARTED=0
cleanup() {
  status=$?
  if [ "$STARTED" = 1 ]; then "$PG/pg_ctl" -D "$WORK/data" -m fast -w stop >/dev/null 2>&1 || true; fi
  if [ "$status" != 0 ] && [ -f "$WORK/server.log" ]; then
    echo "--- server.log (tail) ---" >&2
    tail -n 20 "$WORK/server.log" >&2
  fi
  case "$WORK" in
    */ai-coach-pgtest.*) rm -rf "$WORK" ;;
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
$PSQL -f "$HERE/stubs.sql"
$PSQL -f "$HERE/seed.sql"
echo "migration, first run"
$PSQL -f "$MIGRATION"
echo "migration, second run"
$PSQL -c "set client_min_messages = warning" -f "$MIGRATION"
$PSQL -f "$HERE/checks.sql"
$PSQL -f "$HERE/checks_timing.sql"

# SKIP LOCKED: while session A holds a claimed row, session B must get another row at once.
# Without SKIP LOCKED, B would block on A's lock and hit the 1s statement_timeout.
$PSQL -c "update public.coach_debriefs set status = 'pending', attempts = 0, claimed_at = null, next_attempt_at = now() - interval '1 minute'"
$PSQL -At -c "begin" -c "select id from public.claim_coach_debriefs(1)" -c "select pg_sleep(2)" -c "commit" >"$WORK/a.txt" &
A_PID=$!
# Start B only once A is really sleeping with its row locked (up to ~5s), not after a fixed pause.
tries=0
until $PSQL -At -c "select 1 from pg_stat_activity where query like '%pg_sleep(2)%' and state = 'active' and pid <> pg_backend_pid()" | grep -q 1; do
  tries=$((tries + 1))
  if [ "$tries" -gt 50 ]; then
    echo "session A never started sleeping" >&2
    kill "$A_PID" 2>/dev/null || true
    exit 1
  fi
  sleep 0.1
done
B="$($PSQL -At -c "set statement_timeout = '1s'" -c "select id from public.claim_coach_debriefs(1)")"
wait "$A_PID"
A="$(grep -E '^[0-9a-f-]{36}$' "$WORK/a.txt" || true)"
if [ -z "$A" ] || [ -z "$B" ] || [ "$A" = "$B" ]; then
  echo "concurrent claims returned '$A' and '$B'" >&2
  exit 1
fi
echo "ok: concurrent claims got different rows without waiting"
echo "all checks passed"
