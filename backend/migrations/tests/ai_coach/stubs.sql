-- Supabase-like roles, auth.uid() and the tables the AI Coach migration reads, with the live
-- columns it uses (checked 2026-12-11). For a throwaway Postgres only.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema public to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Supabase grants new functions and tables to these roles by default; the migration must revoke.
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

create table public.trading_accounts (
  id uuid primary key,
  user_id uuid not null,
  name text not null
);

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  account_id uuid,
  date date not null,
  result text not null default 'be',
  r_value numeric,
  pnl_usd numeric,
  symbol text
);

create table public.ai_chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  account_id uuid not null,
  role text not null,
  content text not null,
  created_at timestamptz not null default now()
);

-- Live (2026-08-21_ai_chat_messages.sql): RLS on, one policy for everything. Supabase also
-- grants the table to the API roles, so RLS is the only thing that limits what users can write.
alter table public.ai_chat_messages enable row level security;
create policy "Users manage own ai chat messages"
  on public.ai_chat_messages for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
grant select, insert, update, delete on public.ai_chat_messages to anon, authenticated, service_role;
