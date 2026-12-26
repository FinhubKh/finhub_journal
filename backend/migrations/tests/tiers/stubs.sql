-- Supabase-like roles, auth.uid(), and only the tables/columns the migration touches. Throwaway Postgres.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table auth.users (id uuid primary key);
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create table public.profiles (id uuid primary key references auth.users, email text, role text not null default 'user');
create function public.is_admin() returns boolean language sql stable security definer as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
create table public.trading_accounts (id uuid primary key default gen_random_uuid(), user_id uuid not null, name text not null);
create table public.strategy_backtests (id uuid primary key default gen_random_uuid(), user_id uuid not null);
create table public.sync_keys (id uuid primary key default gen_random_uuid(), user_id uuid not null);

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002'), ('00000000-0000-0000-0000-0000000000ad');
insert into public.profiles (id, email, role) values
  ('00000000-0000-0000-0000-000000000001', 'a@x', 'user'),
  ('00000000-0000-0000-0000-000000000002', 'b@x', 'user'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@x', 'admin');
-- User 2 already has 3 accounts from before the limit existed.
insert into public.trading_accounts (user_id, name) values
  ('00000000-0000-0000-0000-000000000002', 'old1'),
  ('00000000-0000-0000-0000-000000000002', 'old2'),
  ('00000000-0000-0000-0000-000000000002', 'old3');
