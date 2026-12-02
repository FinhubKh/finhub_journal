-- Lock down investor_credentials so clients cannot SELECT ciphertext.
-- Service role (bridge/API handlers) bypasses RLS and retains full access.

drop policy if exists "Users manage own investor credentials" on public.investor_credentials;

drop policy if exists "Users select own investor credentials" on public.investor_credentials;
create policy "Users select own investor credentials"
  on public.investor_credentials for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own investor credentials" on public.investor_credentials;
create policy "Users insert own investor credentials"
  on public.investor_credentials for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own investor credentials" on public.investor_credentials;
create policy "Users update own investor credentials"
  on public.investor_credentials for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own investor credentials" on public.investor_credentials;
create policy "Users delete own investor credentials"
  on public.investor_credentials for delete
  using (auth.uid() = user_id);

-- Column privilege: authenticated may not read encrypted_password.
revoke all on table public.investor_credentials from anon;
revoke all on table public.investor_credentials from authenticated;

grant select (
  id,
  user_id,
  trading_account_id,
  broker_server,
  login,
  last_synced_at,
  last_sync_error,
  sync_stage,
  cashflow_backfill_done_at,
  created_at,
  updated_at
) on public.investor_credentials to authenticated;

grant insert (
  id,
  user_id,
  trading_account_id,
  broker_server,
  login,
  encrypted_password,
  last_synced_at,
  last_sync_error,
  sync_stage,
  cashflow_backfill_done_at,
  created_at,
  updated_at
) on public.investor_credentials to authenticated;

grant update (
  broker_server,
  login,
  encrypted_password,
  last_synced_at,
  last_sync_error,
  sync_stage,
  cashflow_backfill_done_at,
  updated_at
) on public.investor_credentials to authenticated;

grant delete on public.investor_credentials to authenticated;
