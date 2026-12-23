-- Supabase-like roles, auth.uid() and the tables get_my_share_card reads, with the live columns
-- it uses (checked 2026-12-08). For a throwaway Postgres only.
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
-- Supabase grants new functions to anon by default; the migration must revoke that.
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table public.profiles (
  id uuid primary key,
  email text not null default '',
  display_name text
);

create table public.trading_accounts (
  id uuid primary key,
  user_id uuid not null,
  name text not null,
  broker text,
  starting_balance numeric,
  is_default boolean not null default false,
  pnl_denomination text not null default 'usd'
);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  date date not null,
  result text not null default 'be',
  r_value numeric,
  pnl_usd numeric,
  symbol text,
  direction text,
  entry_price numeric,
  exit_price numeric,
  open_time timestamptz,
  close_time timestamptz,
  account text,
  account_id uuid references public.trading_accounts (id) on delete cascade
);

create table public.account_cashflows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  account_id uuid not null references public.trading_accounts (id) on delete cascade,
  amount numeric not null,
  occurred_at timestamptz not null,
  date date not null
);
