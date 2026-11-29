-- The trades → account stats trigger, copied from 2026-08-17_account_trade_stats.sql (that file
-- also defines leaderboard functions this harness has no tables for).
create or replace function public.trg_refresh_account_trade_stats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ids uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct account_id) into ids from new_rows where account_id is not null;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct account_id) into ids from old_rows where account_id is not null;
  else
    select array_agg(distinct account_id) into ids from (
      select account_id from new_rows where account_id is not null
      union
      select account_id from old_rows where account_id is not null
    ) u;
  end if;

  perform public.refresh_account_trade_stats(ids);
  return null;
end;
$$;

create trigger trades_refresh_stats_ins
  after insert on public.trades
  referencing new table as new_rows
  for each statement
  execute function public.trg_refresh_account_trade_stats();

create trigger trades_refresh_stats_upd
  after update on public.trades
  referencing old table as old_rows new table as new_rows
  for each statement
  execute function public.trg_refresh_account_trade_stats();

create trigger trades_refresh_stats_del
  after delete on public.trades
  referencing old table as old_rows
  for each statement
  execute function public.trg_refresh_account_trade_stats();

-- As in 2026-10-23_security_hardening.sql.
revoke all on function public.refresh_account_trade_stats(uuid[]) from public, anon, authenticated;
grant execute on function public.refresh_account_trade_stats(uuid[]) to service_role;
revoke all on function public.trg_refresh_account_trade_stats() from public, anon, authenticated;
