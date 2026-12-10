-- Synced exits counted twice.
--
-- The MT5 bridge saves a position with one exit under its entry order (= its position id), and a
-- position with several exits under each exit's own order. A sync that cannot see the entry
-- deal (its window starts after the position opened) saves the exit under the exit order, with
-- entry price 0. So one exit could be stored under two tickets (found 2026-12-10):
--   - partial closes synced in parts: exit 1 under the entry order, then again under its own;
--   - exit-only syncs (about 210 rows): the full row under the entry order, then a copy under
--     the exit order, written by a later sync whose 24 h overlap window cut off the entry.
--
-- The bridge now sends replaces_ticket on such rows: the other ticket the same exit may be
-- stored under. ingest_synced_trades looks for a bridge row there with the same symbol, close
-- time and lot, and keeps one row:
--   - the incoming row has its entry: the stored row moves onto the incoming ticket (same row id,
--     so notes, model and R stay), or merges into the row already stored there;
--   - the incoming row has no entry (entry price 0): the stored row stays; a copy stored under
--     the incoming ticket merges into it, and the incoming row is saved onto it.
-- And a row without an entry never overwrites a stored entry price or open time.
-- Payloads without replaces_ticket (the EA, older bridges) behave as before.
--
-- 1. merge_duplicate_trade(keep, drop): copies drop's notes / model / R into keep where keep has
--    none, then deletes drop. Never deletes a row with screenshots. Internal: no client grants.
-- 2. ingest_synced_trades: the 2026-12-07 version plus the replaces_ticket step and the
--    keep-the-entry rule; also returns "merged".
-- 3. One-time cleanup of the two rows already counted twice.
--
-- Re-runnable. Test: sh backend/migrations/tests/partial_close_dedupe/run.sh

-- ── 1. Merge one trade row into another ──
create or replace function public.merge_duplicate_trade(p_keep uuid, p_drop uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  k public.trades;
  d public.trades;
  new_notes text;
  new_model text;
  new_r numeric;
begin
  select * into k from public.trades where id = p_keep for update;
  select * into d from public.trades where id = p_drop for update;
  if k.id is null or d.id is null or k.id = d.id or k.account_id is distinct from d.account_id then
    return false;
  end if;
  if exists (select 1 from public.trade_images i where i.trade_id = d.id) then
    return false;
  end if;

  new_notes := case
    when coalesce(btrim(d.notes), '') = '' then k.notes
    when coalesce(btrim(k.notes), '') = '' then d.notes
    when btrim(k.notes) = btrim(d.notes) then k.notes
    else k.notes || E'\n\n' || d.notes
  end;
  new_model := case
    when coalesce(btrim(k.model), '') = '' and coalesce(btrim(d.model), '') <> '' then d.model
    else k.model
  end;
  new_r := case
    when abs(coalesce(k.r_value, 0)) <= 0.01 and abs(coalesce(d.r_value, 0)) > 0.01 then d.r_value
    else k.r_value
  end;

  if (new_notes, new_model, new_r) is distinct from (k.notes, k.model, k.r_value) then
    update public.trades set notes = new_notes, model = new_model, r_value = new_r where id = k.id;
  end if;
  delete from public.trades where id = d.id;
  return true;
end;
$$;

revoke all on function public.merge_duplicate_trade(uuid, uuid) from public, anon, authenticated;

-- ── 2. Sync ingest, one row per exit ──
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
    return jsonb_build_object('received', 0, 'written', 0, 'merged', 0);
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
  );

  get diagnostics n_written = row_count;

  perform set_config('finhubkh.defer_trade_stats', 'off', true);

  if n_written > 0 or n_merged > 0 then
    perform public.refresh_account_trade_stats(array[acc.id]);
  end if;

  return jsonb_build_object('received', n_received, 'written', n_written, 'merged', n_merged);
end;
$$;

revoke all on function public.ingest_synced_trades(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_synced_trades(uuid, jsonb) to service_role;

-- ── 3. One-time cleanup: partial closes already counted twice (found 2026-12-10) ──
-- Each pair: the stale row under the entry order, and the same exit under its own order.
-- Merged only while both rows still describe the same exit; a no-op once done.
do $$
declare
  p record;
  drop_id uuid;
  keep_id uuid;
begin
  for p in
    select * from (values
      ('80f3984c-0b02-4799-8ce2-d7496a991cd5'::uuid, 4629366194::bigint, 4632934836::bigint),
      ('d4d8cbf6-994a-483b-b9ea-ae2c0488edea'::uuid, 209225205::bigint, 209225734::bigint)
    ) v(account_id, stale_ticket, exit_ticket)
  loop
    select d.id, k.id into drop_id, keep_id
    from public.trades d
    join public.trades k on k.account_id = d.account_id and k.ticket = p.exit_ticket
    where d.account_id = p.account_id
      and d.ticket = p.stale_ticket
      and d.source = 'investor_bridge'
      and k.source = 'investor_bridge'
      and d.symbol is not distinct from k.symbol
      and d.open_time is not distinct from k.open_time
      and d.close_time = k.close_time
      and d.lot_size = k.lot_size
      and d.pnl_usd = k.pnl_usd;
    if drop_id is not null then
      perform public.merge_duplicate_trade(keep_id, drop_id);
    end if;
  end loop;
end $$;
