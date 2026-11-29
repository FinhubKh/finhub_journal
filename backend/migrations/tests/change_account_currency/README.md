# change_account_currency migration checks

Checks `backend/migrations/2026-11-29_change_account_currency.sql` on a throwaway local
Postgres 17 with Supabase-like roles (`anon`, `authenticated`, `service_role`):

- `stubs.sql`: the roles, `auth.uid()`, Supabase's default grants and the tables the RPC and
  the stats refresh touch (only the columns they use), with RLS on.
- The real `refresh_account_trade_stats` (`2026-08-17_daily_stats_upsert_and_rescale.sql`) and
  risk-column guard (`2026-09-15_lock_risk_eligibility_columns.sql`); `triggers.sql` adds the
  trades → stats trigger from `2026-08-17_account_trade_stats.sql`.
- `seed.sql`: a USD account with linked and name-only trades, and another user's trades.
- `checks.sql`: USD → cent → USD (trades, currency, stats, count), the same currency again is a
  no-op, other users' / unknown accounts, signed-out callers and invalid values are rejected
  without changing anything, a failing currency save leaves the trades untouched (atomic),
  security definer with an empty search_path, execute for `authenticated` only.
- `run.sh`: starts the server, runs all of the above with the migration twice (it must be
  re-runnable), then stops the server.

## Run

```sh
sh backend/migrations/tests/change_account_currency/run.sh
```

Needs Homebrew's `postgresql@17` (`/opt/homebrew/opt/postgresql@17/bin`; set `PG_BIN` to use
another Postgres 17). Nothing else on the machine is touched: the server listens on 127.0.0.1
only, on the first free port in 54330–54399 (never 5432), with no Unix socket, and its data
directory is in a temporary directory that the script creates and removes on exit.

Success ends with `all migration checks passed`. Any failed check raises, stops the run with a
non-zero exit, and prints the end of the server log.
