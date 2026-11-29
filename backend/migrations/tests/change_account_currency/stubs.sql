-- Supabase-like roles, auth.uid(), and the tables change_account_currency touches (only the
-- columns it and the stats refresh use), for a throwaway Postgres. run.sh then loads the real
-- refresh_account_trade_stats (2026-08-17_daily_stats_upsert_and_rescale.sql) and the real
-- risk-column guard (2026-09-15_lock_risk_eligibility_columns.sql).
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema public to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Supabase grants everything on new public tables and functions to the API roles.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table public.trading_accounts (
  id uuid primary key,
  user_id uuid not null,
  name text not null,
  pnl_denomination text not null default 'usd',
  risk_eligible boolean,
  risk_failed_rules jsonb,
  risk_metrics jsonb,
  risk_checked_at timestamptz
);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  account_id uuid references public.trading_accounts (id),
  account text,
  date date not null default '2026-11-02',
  created_at timestamptz not null default now(),
  result text,
  r_value double precision,
  pnl_usd numeric
);

create table public.account_trade_stats (
  account_id uuid primary key,
  user_id uuid,
  trade_count int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  total_pnl double precision not null default 0,
  gross_win double precision not null default 0,
  gross_loss double precision not null default 0,
  total_r double precision not null default 0,
  best_streak int not null default 0,
  worst_streak int not null default 0,
  max_dd double precision not null default 0,
  updated_at timestamptz
);

create table public.account_daily_stats (
  account_id uuid not null,
  date date not null,
  pnl double precision,
  r_value double precision,
  trades int,
  wins int,
  losses int,
  primary key (account_id, date)
);

alter table public.trades enable row level security;
alter table public.trading_accounts enable row level security;
create policy "own trades" on public.trades for all using (auth.uid() = user_id);
create policy "own accounts" on public.trading_accounts for all using (auth.uid() = user_id);
