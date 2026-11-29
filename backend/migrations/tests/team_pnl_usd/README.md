# team_pnl_usd migration checks

Checks `backend/migrations/2026-11-29_team_pnl_usd.sql` on a throwaway local Postgres 17 with
Supabase-like roles (`anon`, `authenticated`, `service_role`):

- `stubs.sql`: the roles, `auth.uid()`, Supabase's default grants and the tables the two team
  RPCs read (only the columns they use).
- The current definitions from `2026-11-28_hide_team_invite_codes.sql`, then `snapshot.sql`
  (the functions' grants, security and signature, and `public.teams` privileges).
- `seed.sql`: a team mixing a USD and a cent account (plus an unpublished one), and a USD team.
- `checks.sql`: leaderboard and member P&L in USD and ranked by it, unchanged counts, invite
  codes still hidden from non-members and absent from the leaderboard, grants unchanged.
- `run.sh`: starts the server, runs all of the above with the migration twice (it must be
  re-runnable), then stops the server.

## Run

```sh
sh backend/migrations/tests/team_pnl_usd/run.sh
```

Needs Homebrew's `postgresql@17` (`/opt/homebrew/opt/postgresql@17/bin`; set `PG_BIN` to use
another Postgres 17). Nothing else on the machine is touched: the server listens on 127.0.0.1
only, on the first free port in 54330–54399 (never 5432), with no Unix socket, and its data
directory is in a temporary directory that the script creates and removes on exit.

Success ends with `all migration checks passed`. Any failed check raises, stops the run with a
non-zero exit, and prints the end of the server log.
