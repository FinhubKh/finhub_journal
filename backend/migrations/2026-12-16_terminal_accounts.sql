-- ============================================================
-- Finhub Desk — Standalone Live Trading Terminal Accounts
-- Completely separate from Journal accounts (public.trading_accounts).
-- Stores non-sensitive MT5 connection metadata ONLY (never passwords).
-- ============================================================

create table if not exists public.terminal_accounts (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  label             text not null,
  broker            text not null default '',
  server            text not null,
  login             text not null,
  account_type      text not null default 'live' check (account_type in ('live', 'demo', 'prop')),
  is_default        boolean not null default false,
  last_connected_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint terminal_accounts_user_login_server_uidx unique (user_id, login, server)
);

create index if not exists terminal_accounts_user_created_idx
  on public.terminal_accounts (user_id, is_default desc, created_at asc);

alter table public.terminal_accounts enable row level security;

drop policy if exists "Users manage own terminal accounts" on public.terminal_accounts;
create policy "Users manage own terminal accounts"
  on public.terminal_accounts
  for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.terminal_accounts from anon, authenticated;
grant select, insert, update, delete on public.terminal_accounts to authenticated;
grant all on public.terminal_accounts to service_role;

-- Decouple trade_executions from Journal trading_accounts so terminal accounts
-- log executions independently under terminal_account_id.
alter table public.trade_executions
  add column if not exists terminal_account_id uuid references public.terminal_accounts (id) on delete set null;

alter table public.trade_executions
  alter column account_id drop not null;

create index if not exists trade_executions_terminal_account_created_idx
  on public.trade_executions (user_id, terminal_account_id, created_at desc);
