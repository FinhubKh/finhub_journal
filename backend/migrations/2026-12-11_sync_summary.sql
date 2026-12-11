-- 2026-12-11: say what a sync changed, for the "Sync now" result message.
--
-- 1. investor_credentials.last_sync_summary (jsonb): the bridge writes
--    {"new": <trades added>, "updated": <trades changed>} together with last_synced_at,
--    so the app can say "3 new trades" or "Already up to date". Clients may read it.
-- 2. ingest_synced_trades also returns "inserted": how many of the written rows were new.
--    "written" still counts inserts plus updates. Nothing else in the function changes.
--
-- Re-runnable.

alter table public.investor_credentials add column if not exists last_sync_summary jsonb;
grant select (last_sync_summary) on public.investor_credentials to authenticated;

create or replace function public.ingest_synced_trades(p_account_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acc record;
  al record;
  stale_id uuid;
  cur_id uuid;
  cur_same boolean;
  redirect_from bigint[] := '{}';
  redirect_to bigint[] := '{}';
  n_received int;
  n_written int := 0;
  n_merged int := 0;
  n_inserted int := 0;
begin
  if p_account_id is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_account_id and a p_rows array are required' using errcode = '22023';
  end if;

  select a.id, a.user_id, a.name into acc
  from public.trading_accounts a
  where a.id = p_account_id;
  if not found then
    raise exception 'Trading account not found' using errcode = 'P0002';
  end if;

  n_received := jsonb_array_length(p_rows);
  if n_received = 0 then
    return jsonb_build_object('received', 0, 'written', 0, 'merged', 0, 'inserted', 0);
  end if;

  perform set_config('finhubkh.defer_trade_stats', 'on', true);

  -- The same exit may already be stored under replaces_ticket (see the header).
  for al in
    select distinct r.ticket, r.replaces_ticket, r.symbol, r.close_time, r.lot_size,
      coalesce(r.entry_price, 0) <> 0 as has_entry
    from jsonb_array_elements(p_rows) as e(doc)
    cross join lateral jsonb_to_record(e.doc) as r(
      ticket bigint, replaces_ticket bigint, symbol text, close_time timestamptz,
      lot_size numeric, entry_price numeric)
    where r.ticket is not null
      and r.replaces_ticket is not null
      and r.replaces_ticket <> r.ticket
    order by r.ticket
  loop
    select t.id into stale_id
    from public.trades t
    where t.account_id = acc.id
      and t.ticket = al.replaces_ticket
      and t.source = 'investor_bridge'
      and t.close_time = al.close_time
      and t.lot_size = al.lot_size
      and t.symbol is not distinct from al.symbol;
    continue when stale_id is null;

    select t.id,
           t.source = 'investor_bridge' and t.close_time = al.close_time
             and t.lot_size = al.lot_size and t.symbol is not distinct from al.symbol
      into cur_id, cur_same
    from public.trades t
    where t.account_id = acc.id and t.ticket = al.ticket;

    if al.has_entry then
      -- The incoming ticket is the one to keep.
      if cur_id is null then
        update public.trades set ticket = al.ticket where id = stale_id;
        n_merged := n_merged + 1;
      elsif cur_same and public.merge_duplicate_trade(cur_id, stale_id) then
        n_merged := n_merged + 1;
      end if;
    else
      -- No entry: keep the stored row and save the incoming one onto it.
      if cur_id is not null and cur_same and public.merge_duplicate_trade(stale_id, cur_id) then
        n_merged := n_merged + 1;
      end if;
      redirect_from := redirect_from || al.ticket;
      redirect_to := redirect_to || al.replaces_ticket;
    end if;
  end loop;

  with ins as (
    insert into public.trades as t (
      user_id, account_id, account, source, ticket, symbol, direction,
      entry_price, exit_price, lot_size, pnl_usd, result, session,
      open_time, close_time, date, r_value
    )
    select distinct on (coalesce(rd.to_t, r.ticket))
      acc.user_id, acc.id, acc.name, r.source, coalesce(rd.to_t, r.ticket), r.symbol, r.direction,
      r.entry_price, r.exit_price, r.lot_size, coalesce(r.pnl_usd, 0), r.result, r.session,
      r.open_time, r.close_time, r.date, coalesce(r.r_value, 0)
    from jsonb_array_elements(p_rows) with ordinality as e(doc, ord)
    cross join lateral jsonb_populate_record(null::public.trades, e.doc) as r
    left join unnest(redirect_from, redirect_to) as rd(from_t, to_t) on rd.from_t = r.ticket
    where r.ticket is not null
    -- A ticket sent twice in one payload keeps its last copy (ON CONFLICT cannot touch a row twice).
    order by coalesce(rd.to_t, r.ticket), e.ord desc
    on conflict (account_id, ticket) do update set
      user_id = excluded.user_id,
      account = excluded.account,
      source = excluded.source,
      symbol = excluded.symbol,
      direction = excluded.direction,
      -- A row without an entry (entry price 0) keeps the stored entry price and open time.
      entry_price = case
        when coalesce(excluded.entry_price, 0) = 0 and coalesce(t.entry_price, 0) <> 0 then t.entry_price
        else excluded.entry_price
      end,
      exit_price = excluded.exit_price,
      lot_size = excluded.lot_size,
      pnl_usd = excluded.pnl_usd,
      result = excluded.result,
      session = coalesce(t.session, excluded.session),
      open_time = case
        when coalesce(excluded.entry_price, 0) = 0 and coalesce(t.entry_price, 0) <> 0 then t.open_time
        else excluded.open_time
      end,
      close_time = excluded.close_time,
      date = excluded.date,
      r_value = case
        when abs(coalesce(excluded.r_value, 0)) > 0.01 then excluded.r_value
        else t.r_value
      end
    where (
      t.user_id, t.account, t.source, t.symbol, t.direction, t.entry_price, t.exit_price,
      t.lot_size, t.pnl_usd, t.result, t.open_time, t.close_time, t.date, t.session, t.r_value
    ) is distinct from (
      excluded.user_id, excluded.account, excluded.source, excluded.symbol, excluded.direction,
      case
        when coalesce(excluded.entry_price, 0) = 0 and coalesce(t.entry_price, 0) <> 0 then t.entry_price
        else excluded.entry_price
      end,
      excluded.exit_price, excluded.lot_size, excluded.pnl_usd, excluded.result,
      case
        when coalesce(excluded.entry_price, 0) = 0 and coalesce(t.entry_price, 0) <> 0 then t.open_time
        else excluded.open_time
      end,
      excluded.close_time, excluded.date,
      coalesce(t.session, excluded.session),
      case when abs(coalesce(excluded.r_value, 0)) > 0.01 then excluded.r_value else t.r_value end
    )
    -- xmax = 0 only on a row this statement inserted (an updated row has the old xmax).
    returning (t.xmax = 0) as is_new
  )
  select count(*), count(*) filter (where is_new) into n_written, n_inserted from ins;


  perform set_config('finhubkh.defer_trade_stats', 'off', true);

  if n_written > 0 or n_merged > 0 then
    perform public.refresh_account_trade_stats(array[acc.id]);
  end if;

  return jsonb_build_object(
    'received', n_received, 'written', n_written, 'merged', n_merged, 'inserted', n_inserted
  );
end;
$$;

revoke all on function public.ingest_synced_trades(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_synced_trades(uuid, jsonb) to service_role;
