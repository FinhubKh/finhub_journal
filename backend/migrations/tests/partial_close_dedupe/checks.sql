-- partial_close_dedupe checks

-- 1. One-time cleanup: the two live partial closes are counted once, the R is kept.
do $$
declare
  acc1 uuid := '80f3984c-0b02-4799-8ce2-d7496a991cd5';
  acc2 uuid := 'd4d8cbf6-994a-483b-b9ea-ae2c0488edea';
begin
  assert not exists (select 1 from public.trades where account_id = acc1 and ticket = 4629366194), 'stale 4629366194 left';
  assert exists (select 1 from public.trades where account_id = acc1 and ticket = 4632934836), 'exit 4632934836 lost';
  assert (select trade_count from public.account_trade_stats where account_id = acc1) = 2, 'acc1 trade_count';
  assert (select total_pnl from public.account_trade_stats where account_id = acc1) = 1070.70, 'acc1 total_pnl';
  assert (select trades from public.account_daily_stats where account_id = acc1 and date = '2026-12-09') = 2, 'acc1 daily';

  assert not exists (select 1 from public.trades where account_id = acc2 and ticket = 209225205), 'stale 209225205 left';
  assert (select r_value from public.trades where account_id = acc2 and ticket = 209225734) = 1.93, 'R not merged';
  assert (select trade_count from public.account_trade_stats where account_id = acc2) = 2, 'acc2 trade_count';
  raise notice 'ok 1: live duplicates cleaned up, R kept';
end $$;

create table public.test_refreshes (account_id uuid);
create function public.test_count_refresh() returns trigger language plpgsql as $$
begin
  insert into public.test_refreshes (account_id) values (new.account_id);
  return new;
end $$;
create trigger test_count_refresh after insert or update on public.account_trade_stats
  for each row execute function public.test_count_refresh();

create function public.test_row(p_ticket bigint, p_close text, p_lot numeric, p_pnl numeric,
                                p_replaces bigint default null)
returns jsonb language sql as $$
  select jsonb_build_object('ticket', p_ticket, 'source', 'investor_bridge', 'symbol', 'XAUUSD',
    'direction', 'buy', 'entry_price', 2000, 'exit_price', 2010, 'lot_size', p_lot,
    'pnl_usd', p_pnl, 'result', case when p_pnl > 0 then 'win' when p_pnl < 0 then 'loss' else 'be' end,
    'open_time', '2026-12-01T09:00:00Z', 'close_time', p_close, 'date', left(p_close, 10))
    || case when p_replaces is null then '{}'::jsonb else jsonb_build_object('replaces_ticket', p_replaces) end;
$$;

-- A row from a sync whose window started after the position opened: no entry deal, so
-- entry price 0 and open time = close time.
create function public.test_exit_only_row(p_ticket bigint, p_close text, p_lot numeric, p_pnl numeric,
                                          p_replaces bigint default null)
returns jsonb language sql as $$
  select public.test_row(p_ticket, p_close, p_lot, p_pnl, p_replaces)
    || jsonb_build_object('entry_price', 0, 'open_time', p_close);
$$;

-- 2. A position synced after its first partial close, then again after its second.
do $$
declare
  acc uuid := 'a0000000-0000-0000-0000-0000000000d1';
  first_id uuid;
  res jsonb;
  payload jsonb;
begin
  -- Sync 1: one exit so far, saved under the entry order 100.
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(100, '2026-12-01T10:00:00Z', 0.3, 30)));
  assert (res->>'written')::int = 1, 'sync 1: ' || res::text;
  select id into first_id from public.trades where account_id = acc and ticket = 100;
  -- The trader journals it.
  update public.trades set notes = 'my note', model = 'breakout', r_value = 2.5 where id = first_id;

  -- Sync 2: two exits, each under its exit order, pointing back at the entry order.
  payload := jsonb_build_array(
    public.test_row(101, '2026-12-01T10:00:00Z', 0.3, 30, 100),
    public.test_row(102, '2026-12-01T11:00:00Z', 0.2, 20, 100));
  truncate public.test_refreshes;
  res := public.ingest_synced_trades(acc, payload);
  assert (res->>'merged')::int = 1, 'sync 2 merged: ' || res::text;

  assert not exists (select 1 from public.trades where account_id = acc and ticket = 100), 'stale row 100 left';
  assert (select id from public.trades where account_id = acc and ticket = 101) = first_id,
    'exit 1 should keep the journaled row';
  assert (select notes from public.trades where account_id = acc and ticket = 101) = 'my note', 'notes lost';
  assert (select model from public.trades where account_id = acc and ticket = 101) = 'breakout', 'model lost';
  assert (select r_value from public.trades where account_id = acc and ticket = 101) = 2.5, 'R lost';
  assert (select count(*) from public.trades where account_id = acc) = 2, 'expected 2 rows';
  assert (select trade_count from public.account_trade_stats where account_id = acc) = 2, 'stats count';
  assert (select total_pnl from public.account_trade_stats where account_id = acc) = 50, 'stats pnl';
  assert (select count(*) from public.test_refreshes where account_id = acc) = 1, 'expected one refresh';

  -- Same sync again: nothing to do.
  truncate public.test_refreshes;
  res := public.ingest_synced_trades(acc, payload);
  assert (res->>'written')::int = 0 and (res->>'merged')::int = 0, 'repeat sync changed rows: ' || res::text;
  assert not exists (select 1 from public.test_refreshes), 'repeat sync refreshed stats';
  raise notice 'ok 2: first exit moves onto its exit ticket with notes, model and R';
end $$;

-- 3. Both rows already stored (the old bug): the stale one is merged into the exit row.
do $$
declare
  acc uuid := 'a0000000-0000-0000-0000-0000000000d1';
  res jsonb;
begin
  perform public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(200, '2026-12-02T10:00:00Z', 0.1, 5),
    public.test_row(201, '2026-12-02T10:00:00Z', 0.1, 5)));
  update public.trades set notes = 'stale note', r_value = 1.2 where account_id = acc and ticket = 200;
  update public.trades set notes = 'exit note' where account_id = acc and ticket = 201;

  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(201, '2026-12-02T10:00:00Z', 0.1, 5, 200),
    public.test_row(202, '2026-12-02T12:00:00Z', 0.1, 7, 200)));
  assert (res->>'merged')::int = 1, 'merged: ' || res::text;
  assert not exists (select 1 from public.trades where account_id = acc and ticket = 200), 'stale row 200 left';
  assert (select notes from public.trades where account_id = acc and ticket = 201) = 'exit note' || chr(10) || chr(10) || 'stale note',
    'notes not merged: ' || (select notes from public.trades where account_id = acc and ticket = 201);
  assert (select r_value from public.trades where account_id = acc and ticket = 201) = 1.2, 'R not merged';
  assert (select trade_count from public.account_trade_stats where account_id = acc)
         = (select count(*) from public.trades where account_id = acc), 'stats stale';
  raise notice 'ok 3: stored duplicate merged and removed';
end $$;

-- 4. Guards: only a bridge row of the same exit (close time, lot, symbol) is touched.
do $$
declare
  acc uuid := 'a0000000-0000-0000-0000-0000000000d1';
  res jsonb;
  n_before int;
begin
  perform public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(300, '2026-12-03T10:00:00Z', 0.1, 5)));
  insert into public.trades (user_id, account_id, source, ticket, symbol, lot_size, pnl_usd, result,
                             close_time, date)
  values ('00000000-0000-0000-0000-0000000000c1', acc, 'manual', 400, 'XAUUSD', 0.1, 5, 'win',
          '2026-12-03T12:00:00Z', '2026-12-03');
  select count(*) into n_before from public.trades where account_id = acc;

  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(301, '2026-12-03T10:30:00Z', 0.1, 5, 300),   -- other close time
    public.test_row(302, '2026-12-03T10:00:00Z', 0.2, 5, 300),   -- other lot
    public.test_row(401, '2026-12-03T12:00:00Z', 0.1, 5, 400),   -- manual row
    public.test_row(303, '2026-12-03T13:00:00Z', 0.1, 5, 303),   -- points at itself
    public.test_row(304, '2026-12-03T14:00:00Z', 0.1, 5, 999)));  -- nothing stored
  assert (res->>'merged')::int = 0, 'guard merged: ' || res::text;
  assert exists (select 1 from public.trades where account_id = acc and ticket = 300), 'row 300 touched';
  assert exists (select 1 from public.trades where account_id = acc and ticket = 400), 'manual row touched';
  assert (select count(*) from public.trades where account_id = acc) = n_before + 5, 'expected 5 new rows';

  -- Another account's row with the same ticket is never touched.
  perform public.ingest_synced_trades('80f3984c-0b02-4799-8ce2-d7496a991cd5', jsonb_build_array(
    public.test_row(500, '2026-12-04T10:00:00Z', 0.1, 5)));
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(501, '2026-12-04T10:00:00Z', 0.1, 5, 500)));
  assert (res->>'merged')::int = 0, 'merged across accounts';
  assert exists (select 1 from public.trades where account_id = '80f3984c-0b02-4799-8ce2-d7496a991cd5' and ticket = 500),
    'other account row touched';
  raise notice 'ok 4: guards hold';
end $$;

-- 6. Exit-only rows: the stored full row stays, keeps its entry, and absorbs an old copy.
do $$
declare
  acc uuid := 'a0000000-0000-0000-0000-0000000000d1';
  res jsonb;
  full_id uuid;
begin
  -- 6a. Full row stored; a later sync sees only the exit (ticket = exit order 701).
  perform public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(700, '2026-12-06T10:00:00Z', 0.1, 4, 701)));
  select id into full_id from public.trades where account_id = acc and ticket = 700;
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_exit_only_row(701, '2026-12-06T10:00:00Z', 0.1, 4, 700)));
  assert not exists (select 1 from public.trades where account_id = acc and ticket = 701), 'exit-only copy saved: ' || res::text;
  assert (select entry_price from public.trades where id = full_id) = 2000, 'entry price overwritten';
  assert (select open_time from public.trades where id = full_id) = '2026-12-01T09:00:00Z', 'open time overwritten';
  assert (res->>'written')::int = 0, 'exit-only resync rewrote the full row: ' || res::text;

  -- 6b. Both already stored (the old bug): the copy merges into the full row.
  perform public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(800, '2026-12-06T11:00:00Z', 0.1, 6),
    public.test_exit_only_row(801, '2026-12-06T11:00:00Z', 0.1, 6)));
  update public.trades set notes = 'copy note' where account_id = acc and ticket = 801;
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_exit_only_row(801, '2026-12-06T11:00:00Z', 0.1, 6, 800)));
  assert (res->>'merged')::int = 1, 'copy not merged: ' || res::text;
  assert not exists (select 1 from public.trades where account_id = acc and ticket = 801), 'copy 801 left';
  assert (select notes from public.trades where account_id = acc and ticket = 800) = 'copy note', 'copy notes lost';
  assert (select entry_price from public.trades where account_id = acc and ticket = 800) = 2000, 'entry lost in merge';

  -- 6c. Exit-only row stored first, then a sync sees the whole position: the row moves to
  -- the entry order and gains its entry price.
  perform public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_exit_only_row(901, '2026-12-06T12:00:00Z', 0.1, 8)));
  update public.trades set notes = 'early note' where account_id = acc and ticket = 901;
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(900, '2026-12-06T12:00:00Z', 0.1, 8, 901)));
  assert (res->>'merged')::int = 1, 'exit-only row not moved: ' || res::text;
  assert not exists (select 1 from public.trades where account_id = acc and ticket = 901), 'row 901 left';
  assert (select entry_price from public.trades where account_id = acc and ticket = 900) = 2000, 'entry not filled';
  assert (select notes from public.trades where account_id = acc and ticket = 900) = 'early note', 'notes lost on move';

  -- 6d. Both stored, then a whole-position sync: the copy merges into the full row.
  perform public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(1000, '2026-12-06T13:00:00Z', 0.1, 9),
    public.test_exit_only_row(1001, '2026-12-06T13:00:00Z', 0.1, 9)));
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(1000, '2026-12-06T13:00:00Z', 0.1, 9, 1001)));
  assert (res->>'merged')::int = 1, 'copy 1001 not merged: ' || res::text;
  assert not exists (select 1 from public.trades where account_id = acc and ticket = 1001), 'copy 1001 left';

  -- 6e. A brand-new exit-only row (nothing stored) is saved under its own ticket as before.
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_exit_only_row(1101, '2026-12-06T14:00:00Z', 0.1, 2, 1100)));
  assert exists (select 1 from public.trades where account_id = acc and ticket = 1101), 'new exit-only row not saved';

  -- 6f. Stats match a recount.
  assert (select trade_count from public.account_trade_stats where account_id = acc)
         = (select count(*) from public.trades where account_id = acc), 'stats count stale';
  assert (select total_pnl from public.account_trade_stats where account_id = acc)
         = (select sum(pnl_usd)::float8 from public.trades where account_id = acc), 'stats pnl stale';
  raise notice 'ok 6: exit-only rows never duplicate or degrade a full row';
end $$;

-- 5. Old payloads (no replaces_ticket) behave as before; grants.
do $$
declare
  res jsonb;
begin
  res := public.ingest_synced_trades('a0000000-0000-0000-0000-0000000000d1', jsonb_build_array(
    public.test_row(600, '2026-12-05T10:00:00Z', 0.1, -3)));
  assert (res->>'written')::int = 1 and (res->>'received')::int = 1, 'plain row: ' || res::text;
  assert (public.ingest_synced_trades('a0000000-0000-0000-0000-0000000000d1', '[]')->>'written')::int = 0;
  assert current_setting('finhubkh.defer_trade_stats', true) is distinct from 'on', 'defer flag left on';

  assert not has_function_privilege('authenticated', 'public.ingest_synced_trades(uuid, jsonb)', 'execute');
  assert not has_function_privilege('anon', 'public.ingest_synced_trades(uuid, jsonb)', 'execute');
  assert has_function_privilege('service_role', 'public.ingest_synced_trades(uuid, jsonb)', 'execute');
  assert not has_function_privilege('authenticated', 'public.merge_duplicate_trade(uuid, uuid)', 'execute'),
    'authenticated can merge';
  assert not has_function_privilege('anon', 'public.merge_duplicate_trade(uuid, uuid)', 'execute'), 'anon can merge';
  raise notice 'ok 5: plain payloads and grants';
end $$;
