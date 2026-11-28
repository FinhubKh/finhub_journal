# economic_calendar_macro migration checks

Checks `backend/migrations/2026-11-28_economic_calendar_macro.sql` on a throwaway local
Postgres 17 with Supabase-like roles (`anon`, `authenticated`, `service_role`):

- `stubs.sql`: the roles, `auth.uid()` and Supabase's default grants.
- `checks.sql`: public read, refused writes, `replace_economic_week` (upsert, delete, rejects,
  the actual fill and its gap guard over `economic_weeks`), function security.
- `run.sh`: starts the server, runs the stubs, the migration twice (it must be re-runnable)
  and the checks, then stops the server.

## Run

```sh
sh backend/migrations/tests/economic_calendar_macro/run.sh
```

Needs Homebrew's `postgresql@17` (`/opt/homebrew/opt/postgresql@17/bin`; set `PG_BIN` to use
another Postgres 17). Nothing else on the machine is touched: the server listens on
127.0.0.1 only, on the first free port in 54330–54399 (never 5432), with no Unix socket, and
its data directory is in a temporary directory that the script creates and removes on exit.

Success ends with `all migration checks passed`. Any failed check raises, stops the run with
a non-zero exit, and prints the end of the server log.
