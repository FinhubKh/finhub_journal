-- Supabase-like roles, auth.uid() and the tables the stats refresh, the journal bundle and the
-- sync ingest touch, with the columns they use. For a throwaway Postgres.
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
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table public.profiles (
  id uuid primary key,
  display_name text,
  email text
);

create table public.trading_accounts (
  id uuid primary key,
  user_id uuid not null,
  name text not null,
  slug text,
  account_type text default 'live',
  broker text,
  color text,
  starting_balance numeric(12,2),
  share_token text,
  is_public boolean not null default false,
  published_at timestamptz,
  created_at timestamptz default now(),
  pnl_denomination text not null default 'usd'
);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  created_at timestamptz default now(),
  date date not null,
  result text not null check (result in ('win', 'loss', 'be')),
  r_value numeric(6,2) default 0,
  pnl_usd numeric(12,2) default 0,
  notes text,
  model text,
  session text,
  source text,
  ticket bigint,
  symbol text,
  direction text,
  entry_price numeric,
  exit_price numeric,
  lot_size numeric,
  open_time timestamptz,
  close_time timestamptz,
  account text,
  account_id uuid references public.trading_accounts (id) on delete cascade,
  unique (account_id, ticket)
);

create table public.account_trade_stats (
  account_id uuid primary key references public.trading_accounts (id) on delete cascade,
  user_id uuid not null,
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
  updated_at timestamptz not null default now()
);

create table public.account_daily_stats (
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  date date not null,
  pnl double precision not null default 0,
  r_value double precision not null default 0,
  trades int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  primary key (account_id, date)
);

create table public.account_cashflows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  ticket bigint not null,
  amount numeric(14,2) not null,
  date date not null,
  created_at timestamptz not null default now(),
  unique (account_id, ticket)
);

create table public.investor_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  trading_account_id uuid not null,
  last_synced_at timestamptz,
  last_sync_error text,
  sync_stage text,
  updated_at timestamptz default now()
);

create table public.sync_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  trading_account_id uuid not null,
  last_synced_at timestamptz
);

-- journal_stats_json, as in 2026-08-17_cached_journal_stats.sql.
create or replace function public.journal_stats_json(
  p_total int, p_wins int, p_losses int, p_total_pnl float8, p_gross_win float8,
  p_gross_loss float8, p_total_r float8, p_best_streak int, p_worst_streak int, p_max_dd float8
)
returns jsonb
language sql
immutable
as $$
  select case when coalesce(p_total, 0) = 0 then null else jsonb_build_object(
    'total', p_total, 'wins', p_wins, 'losses', p_losses, 'totalPnl', p_total_pnl,
    'wr', case when p_total > 0 then round((p_wins::numeric / p_total) * 100) else 0 end,
    'pf', case
      when p_gross_loss > 0 then to_char(round((p_gross_win / p_gross_loss)::numeric, 2), 'FM999999990.00')
      when p_gross_win > 0 then '∞' else '—' end,
    'avgWin', case when p_wins > 0 then p_gross_win / p_wins else 0 end,
    'avgLoss', case when p_losses > 0 then p_gross_loss / p_losses else 0 end,
    'avgR', case when p_total > 0 then p_total_r / p_total else 0 end,
    'bestStreak', coalesce(p_best_streak, 0),
    'worstStreak', coalesce(p_worst_streak, 0),
    'maxDD', coalesce(p_max_dd, 0)
  ) end;
$$;
