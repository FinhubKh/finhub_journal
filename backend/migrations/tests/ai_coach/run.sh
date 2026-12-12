#!/bin/sh
# Checks backend/migrations/2026-12-11_ai_coach.sql and 2026-12-12_coach_credits.sql on a throwaway
# Postgres 17: stubs, seed, each migration twice (they must be re-runnable), then checks.sql and
# checks_timing.sql, a two-session SKIP LOCKED test, checks_credits.sql, and two-session tests of the
# credit limit and of the stale sweep against a fresh Analyze claim.
# Usage (from anywhere): sh backend/migrations/tests/ai_coach/run.sh
#
# The server listens on 127.0.0.1 only, on a free port (never 5432), with no Unix socket. Its
# data directory lives in a temporary directory this script creates and removes again.
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
MIGRATION="$REPO/backend/migrations/2026-12-11_ai_coach.sql"
CREDITS_MIGRATION="$REPO/backend/migrations/2026-12-12_coach_credits.sql"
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
echo "credits migration, first run"
$PSQL -f "$CREDITS_MIGRATION"
echo "credits migration, second run"
$PSQL -c "set client_min_messages = warning" -f "$CREDITS_MIGRATION"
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
$PSQL -f "$HERE/checks_credits.sql"

# Credits: two sessions spend the last credit at the same time; exactly one may win.
# A holds the per-user lock (and its spend) for 2s; B must wait, then see the limit.
# The spends use the real clock (default p_now), so the local day is read once here and used in every
# statement. If the local midnight (17:00 UTC) passes while the test runs, the day it set up is no
# longer today and the result means nothing: it is repeated once on the new day.
attempt=0
while :; do
  attempt=$((attempt + 1))
  DAY="$($PSQL -At -c "select (now() at time zone 'Asia/Phnom_Penh')::date")"
  PREV="$($PSQL -At -c "select '$DAY'::date - 1")"
  $PSQL -c "delete from public.coach_credit_uses" -c "delete from public.coach_debriefs"
  $PSQL -c "insert into public.coach_credit_uses (user_id, local_day) select '00000000-0000-0000-0000-0000000000a1', '$DAY'::date from generate_series(1, 2)"
  $PSQL -c "insert into public.trades (user_id, account_id, date, result) values ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', '$DAY', 'win'), ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', '$PREV', 'win')"
  $PSQL -At -c "begin" \
    -c "select public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', '$DAY')->>'outcome'" \
    -c "select pg_sleep(2)" -c "commit" >"$WORK/ca.txt" &
  CA_PID=$!
  tries=0
  until $PSQL -At -c "select 1 from pg_stat_activity where query like '%pg_sleep(2)%' and state = 'active' and pid <> pg_backend_pid()" | grep -q 1; do
    tries=$((tries + 1))
    if [ "$tries" -gt 50 ]; then
      echo "credits session A never started sleeping" >&2
      kill "$CA_PID" 2>/dev/null || true
      exit 1
    fi
    sleep 0.1
  done
  CB="$($PSQL -At -c "set statement_timeout = '10s'" -c "select public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', '$PREV')->>'outcome'")"
  wait "$CA_PID"
  CA="$(grep -E '^[a-z_]+$' "$WORK/ca.txt" || true)"
  SPENT="$($PSQL -At -c "select count(*) from public.coach_credit_uses where refunded_at is null and local_day = '$DAY'")"
  DAY_NOW="$($PSQL -At -c "select (now() at time zone 'Asia/Phnom_Penh')::date")"
  if [ "$DAY_NOW" = "$DAY" ]; then break; fi
  if [ "$attempt" -ge 2 ]; then
    echo "credits race: the local day changed during both attempts ($DAY -> $DAY_NOW)" >&2
    exit 1
  fi
  echo "credits race: local midnight passed during the test ($DAY -> $DAY_NOW), repeating it once"
done
if [ "$CA" != "ok" ] || [ "$CB" != "no_credits" ] || [ "$SPENT" != "3" ]; then
  echo "concurrent spends: A=$CA B=$CB spent=$SPENT (expected ok, no_credits, 3)" >&2
  exit 1
fi
echo "ok: concurrent spends stopped at the limit"

# Stale sweep vs. Analyze: the sweep's update waits for a row that a press has just claimed. When it
# gets the lock it must re-check the row (status must still be ready) and leave the claim alone.
# A claims the row (running) and holds it for 2s; B runs the sweep meanwhile. The row is on 12-04, older
# than the 3 days enqueue inserts for at 12-10, so B's insert step does not wait for A and only the
# stale update (its own snapshot, taken before A commits) meets the locked row.
$PSQL -c "delete from public.coach_credit_uses" -c "delete from public.coach_debriefs"
$PSQL -c "insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end, status, content, trade_count, regenerations) values ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'daily', '2026-12-04', '2026-12-04', 'ready', '{\"headline\":\"x\"}', 5, 0)"
$PSQL -At -c "begin" \
  -c "update public.coach_debriefs set status = 'running', attempts = 1, claimed_at = now() where period_start = '2026-12-04'" \
  -c "select pg_sleep(2)" -c "commit" >"$WORK/sa.txt" &
SA_PID=$!
tries=0
until $PSQL -At -c "select 1 from pg_stat_activity where query like '%pg_sleep(2)%' and state = 'active' and pid <> pg_backend_pid()" | grep -q 1; do
  tries=$((tries + 1))
  if [ "$tries" -gt 50 ]; then
    echo "sweep session A never started sleeping" >&2
    kill "$SA_PID" 2>/dev/null || true
    exit 1
  fi
  sleep 0.1
done
# 12-04 is long due, and its stored count (5) differs from the real one (1 trade), so the sweep wants it.
$PSQL -c "set statement_timeout = '10s'" -c "select public.enqueue_coach_debriefs('2026-12-10 12:00+00')" >/dev/null
wait "$SA_PID"
SWEPT="$($PSQL -At -c "select status from public.coach_debriefs where period_start = '2026-12-04' and kind = 'daily' and account_id = 'a1000000-0000-0000-0000-000000000001'")"
if [ "$SWEPT" != "running" ]; then
  echo "stale sweep overwrote a fresh claim: status=$SWEPT (expected running)" >&2
  exit 1
fi
echo "ok: the stale sweep left a fresh claim alone"
echo "all checks passed"
