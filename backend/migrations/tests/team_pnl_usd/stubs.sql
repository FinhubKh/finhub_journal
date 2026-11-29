-- Supabase-like roles, auth.uid() and the tables get_teams_leaderboard / get_team_details read,
-- with only the columns they use. For a throwaway Postgres.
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

create table public.profiles (
  id uuid primary key,
  display_name text
);

create table public.teams (
  id uuid primary key,
  name text not null,
  tag text,
  description text,
  color text,
  invite_code text,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.trading_accounts (
  id uuid primary key,
  user_id uuid not null,
  name text not null,
  share_token text,
  account_type text,
  is_public boolean not null default false,
  pnl_denomination text not null default 'usd'
);

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  user_id uuid not null,
  role text not null default 'member',
  account_id uuid references public.trading_accounts (id),
  joined_at timestamptz not null default now()
);

create table public.account_trade_stats (
  account_id uuid primary key references public.trading_accounts (id),
  user_id uuid,
  trade_count int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  total_pnl double precision not null default 0,
  gross_win double precision not null default 0,
  gross_loss double precision not null default 0
);
