-- ============================================================
-- Opt-in AES-256-GCM encrypted Master credentials for 1-click
-- reconnect on standalone MT5 Trade Accounts.
--
-- SECURITY:
-- - `public.terminal_account_credentials` has ZERO grants for
--   anon or authenticated roles — ONLY `service_role` on the
--   MT5 bridge server can read/write encrypted ciphertexts.
-- - `public.terminal_accounts.has_saved_credentials` exposes
--   only a non-secret boolean so the UI knows 1-click reconnect
--   is available.
-- ============================================================

begin;

alter table public.terminal_accounts
  add column if not exists has_saved_credentials boolean not null default false;

create table if not exists public.terminal_account_credentials (
  terminal_account_id uuid primary key references public.terminal_accounts (id) on delete cascade,
  user_id             uuid not null references auth.users (id) on delete cascade,
  password_enc        text not null,
  updated_at          timestamptz not null default now()
);

create index if not exists terminal_account_credentials_user_idx
  on public.terminal_account_credentials (user_id);

alter table public.terminal_account_credentials enable row level security;

revoke all on public.terminal_account_credentials from public, anon, authenticated;
grant all on public.terminal_account_credentials to service_role;

commit;
