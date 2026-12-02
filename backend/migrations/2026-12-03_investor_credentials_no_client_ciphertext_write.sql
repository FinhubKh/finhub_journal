-- Clients may SELECT metadata and DELETE their own rows, but must not
-- INSERT/UPDATE ciphertext. Writes go through service_role (/v1/investor-connect).

drop policy if exists "Users insert own investor credentials" on public.investor_credentials;
drop policy if exists "Users update own investor credentials" on public.investor_credentials;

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

grant delete on public.investor_credentials to authenticated;
