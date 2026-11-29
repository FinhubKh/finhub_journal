-- Change a trading account's currency (USD ↔ cent) in one transaction.
--
-- The app used to make three calls: save the details, rescale the trades
-- (rescale_account_pnl), then save pnl_denomination. A failure between the last two left the
-- trades rescaled under the old currency. change_account_currency does the rescale and the
-- currency save together, so either both happen or neither does.
--
-- The rescale is rescale_account_pnl's (2026-08-17_daily_stats_upsert_and_rescale.sql): every
-- trade of the account, plus the caller's older trades linked to it only by name, ×100 to cent
-- or ÷100 to USD, rounded to 2 places, with the result re-derived from the sign. The trades'
-- statement trigger refreshes account_trade_stats / account_daily_stats as before. Cashflows and
-- daily_pnl are not touched, as before.
--
-- The current currency is read from the row (locked, so two concurrent changes cannot rescale
-- twice). Asking for the currency the account already has changes nothing and returns 0.
-- Returns the number of trades adjusted.
--
-- SECURITY DEFINER like rescale_account_pnl, with the same explicit owner check
-- (user_id = auth.uid()), and an empty search_path (everything is schema-qualified).
-- rescale_account_pnl stays for app versions that still call it.
--
-- Run: supabase db query --linked -f backend/migrations/2026-11-29_change_account_currency.sql
-- Safe to re-run.

begin;

create or replace function public.change_account_currency(p_account_id uuid, p_to text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_from text;
  v_factor numeric;
  v_count int := 0;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  if p_to is null or p_to not in ('usd', 'cent') then
    raise exception 'invalid denomination';
  end if;

  select a.name, a.pnl_denomination into v_name, v_from
  from public.trading_accounts a
  where a.id = p_account_id
    and a.user_id = v_uid
  for update;

  if not found then
    raise exception 'account not found';
  end if;

  -- The app reads anything but 'cent' as USD.
  v_from := case when v_from = 'cent' then 'cent' else 'usd' end;
  if v_from = p_to then
    return 0;
  end if;

  v_factor := case when p_to = 'cent' then 100 else 0.01 end;

  update public.trades t
  set
    pnl_usd = round((coalesce(t.pnl_usd, 0) * v_factor)::numeric, 2),
    result = case
      when round((coalesce(t.pnl_usd, 0) * v_factor)::numeric, 2) > 0 then 'win'
      when round((coalesce(t.pnl_usd, 0) * v_factor)::numeric, 2) < 0 then 'loss'
      else 'be'
    end
  where t.user_id = v_uid
    and (
      t.account_id = p_account_id
      or (t.account_id is null and t.account = v_name)
    );

  get diagnostics v_count = row_count;

  update public.trading_accounts a
  set pnl_denomination = p_to
  where a.id = p_account_id;

  return v_count;
end;
$$;

revoke all on function public.change_account_currency(uuid, text) from public, anon, service_role;
grant execute on function public.change_account_currency(uuid, text) to authenticated;

commit;
