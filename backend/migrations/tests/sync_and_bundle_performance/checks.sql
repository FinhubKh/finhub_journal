-- sync_and_bundle_performance checks
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);

-- 1. The new bundle returns exactly what the old one did.
do $$
declare
  r record;
  fresh jsonb;
begin
  for r in select * from public.test_old_bundles loop
    fresh := public.get_my_journal_bundle(r.account_id);
    assert fresh = r.bundle,
      format('bundle %s changed:%s old=%s%s new=%s', r.label, chr(10), r.bundle->'breakdown', chr(10), fresh->'breakdown');
    assert jsonb_array_length(fresh->'breakdown'->'symbol') > 2, 'symbol breakdown is empty';
    assert jsonb_array_length(fresh->'breakdown'->'outcome') >= 2, 'outcome breakdown is empty';
  end loop;
  raise notice 'ok 1: bundle output unchanged (portfolio, usd, cent)';
end $$;

-- Count stats refreshes per account.
create table public.test_refreshes (account_id uuid, at timestamptz default clock_timestamp());
create function public.test_count_refresh() returns trigger language plpgsql as $$
begin
  insert into public.test_refreshes (account_id) values (new.account_id);
  return new;
end $$;
create trigger test_count_refresh after insert or update on public.account_trade_stats
  for each row execute function public.test_count_refresh();

-- 2. Ingest: one refresh, the right rows written, R / session / ownership rules kept.
do $$
declare
  acc uuid := 'a0000000-0000-0000-0000-000000000001';
  t1 public.trades;
  payload jsonb;
  res jsonb;
  n_refresh int;
  v_before text;
  v_after text;
begin
  v_before := public.get_my_journal_version(null);

  -- ticket 1 exists: send it back unchanged (minus notes, which sync never sends).
  select * into t1 from public.trades where account_id = acc and ticket = 3;
  update public.trades set r_value = 1.50, session = 'london' where account_id = acc and ticket = 6;
  truncate public.test_refreshes;

  payload := jsonb_build_array(
    -- unchanged row, no r_value key, session absent
    jsonb_build_object('ticket', t1.ticket, 'source', t1.source, 'symbol', t1.symbol,
      'direction', t1.direction, 'entry_price', t1.entry_price, 'exit_price', t1.exit_price,
      'lot_size', t1.lot_size, 'pnl_usd', t1.pnl_usd, 'result', t1.result,
      'open_time', t1.open_time, 'close_time', t1.close_time, 'date', t1.date)
      || case when abs(coalesce(t1.r_value, 0)) > 0.01 then jsonb_build_object('r_value', t1.r_value) else '{}' end,
    -- ticket 6 has a stored R 1.5 and a manual session: sync without R / with another session
    jsonb_build_object('ticket', 6, 'source', 'api', 'symbol', 'EURUSD', 'direction', 'buy',
      'pnl_usd', 99, 'result', 'win', 'session', 'asian', 'open_time', '2026-05-01T03:00:00Z',
      'close_time', '2026-05-01T04:00:00Z', 'date', '2026-05-01'),
    -- new trade, with R, and a wrong user_id that must be ignored
    jsonb_build_object('ticket', 90001, 'source', 'investor_bridge', 'symbol', 'XAUUSD',
      'direction', 'sell', 'pnl_usd', -40, 'result', 'loss', 'r_value', -1,
      'user_id', '00000000-0000-0000-0000-0000000000b2',
      'open_time', '2026-06-01T13:00:00Z', 'close_time', '2026-06-01T14:00:00Z', 'date', '2026-06-01'),
    -- the same new ticket twice: the last copy wins
    jsonb_build_object('ticket', 90002, 'source', 'investor_bridge', 'symbol', 'XAUUSD',
      'direction', 'buy', 'pnl_usd', 10, 'result', 'win',
      'open_time', '2026-06-02T08:00:00Z', 'close_time', '2026-06-02T09:00:00Z', 'date', '2026-06-02'),
    jsonb_build_object('ticket', 90002, 'source', 'investor_bridge', 'symbol', 'XAUUSD',
      'direction', 'buy', 'pnl_usd', 25, 'result', 'win',
      'open_time', '2026-06-02T08:00:00Z', 'close_time', '2026-06-02T09:00:00Z', 'date', '2026-06-02')
  );

  res := public.ingest_synced_trades(acc, payload);
  assert (res->>'received')::int = 5, 'received: ' || res;
  assert (res->>'written')::int = 3, 'written (ticket 6 + two new): ' || res;

  select count(*) into n_refresh from public.test_refreshes where account_id = acc;
  assert n_refresh = 1, 'expected exactly 1 stats refresh, got ' || n_refresh;
  assert not exists (select 1 from public.test_refreshes where account_id <> acc), 'other accounts refreshed';

  assert (select r_value from public.trades where account_id = acc and ticket = 6) = 1.50, 'stored R wiped';
  assert (select session from public.trades where account_id = acc and ticket = 6) = 'london', 'stored session overwritten';
  assert (select pnl_usd from public.trades where account_id = acc and ticket = 6) = 99, 'ticket 6 not updated';
  assert (select r_value from public.trades where account_id = acc and ticket = 90001) = -1, 'new R not saved';
  assert (select user_id from public.trades where account_id = acc and ticket = 90001)
         = '00000000-0000-0000-0000-0000000000a1', 'payload user_id was trusted';
  assert (select account from public.trades where account_id = acc and ticket = 90001) = 'Main USD', 'account label';
  assert (select session from public.trades where account_id = acc and ticket = 90001) = 'ny', 'session not derived';
  assert (select r_value from public.trades where account_id = acc and ticket = 90002) = 0, 'missing R should insert 0';
  assert (select pnl_usd from public.trades where account_id = acc and ticket = 90002) = 25, 'duplicate ticket: last copy should win';
  assert (select notes from public.trades where account_id = acc and ticket = t1.ticket) is not distinct from t1.notes, 'notes touched';

  -- stats match a full recompute
  assert (select trade_count from public.account_trade_stats where account_id = acc)
         = (select count(*) from public.trades where account_id = acc), 'trade_count stale';
  assert (select total_pnl from public.account_trade_stats where account_id = acc)
         = (select sum(pnl_usd)::float8 from public.trades where account_id = acc), 'total_pnl stale';
  assert (select pnl from public.account_daily_stats where account_id = acc and date = '2026-06-02') = 25, 'daily stats stale';

  -- the same payload again changes nothing and does not refresh
  truncate public.test_refreshes;
  res := public.ingest_synced_trades(acc, payload);
  assert (res->>'written')::int = 0, 'second identical ingest wrote rows: ' || res;
  assert not exists (select 1 from public.test_refreshes), 'second identical ingest refreshed stats';

  -- the defer flag does not leak: a normal insert still refreshes through the trigger
  insert into public.trades (user_id, account_id, ticket, date, result, pnl_usd)
  values ('00000000-0000-0000-0000-0000000000a1', acc, 90003, '2026-06-03', 'win', 5);
  assert exists (select 1 from public.test_refreshes where account_id = acc), 'trigger refresh no longer runs';
  assert current_setting('finhubkh.defer_trade_stats', true) is distinct from 'on', 'defer flag left on';

  v_after := public.get_my_journal_version(null);
  assert v_after is distinct from v_before, 'version did not change after a sync';
  assert public.get_my_journal_version(null) = v_after, 'version is not stable';
  raise notice 'ok 2: ingest writes 3 of 5, one refresh, R / session / owner rules, idempotent';
end $$;

-- 3. Errors and privileges.
do $$
begin
  begin
    perform public.ingest_synced_trades('a0000000-0000-0000-0000-0000000000ff', '[]');
    assert false, 'unknown account accepted';
  exception when sqlstate 'P0002' then null;
  end;
  assert (public.ingest_synced_trades('a0000000-0000-0000-0000-000000000001', '[]')->>'written')::int = 0;
  assert not has_function_privilege('authenticated', 'public.ingest_synced_trades(uuid, jsonb)', 'execute'),
    'authenticated can ingest';
  assert not has_function_privilege('anon', 'public.ingest_synced_trades(uuid, jsonb)', 'execute'), 'anon can ingest';
  assert has_function_privilege('service_role', 'public.ingest_synced_trades(uuid, jsonb)', 'execute'), 'service_role cannot ingest';
  assert has_function_privilege('authenticated', 'public.get_my_journal_version(uuid)', 'execute');
  assert not has_function_privilege('anon', 'public.get_my_journal_version(uuid)', 'execute'), 'anon can read version';
  assert not has_function_privilege('anon', 'public.get_my_journal_bundle(uuid)', 'execute'), 'anon can read bundle';
  raise notice 'ok 3: errors and grants';
end $$;

-- 4. Version: other users' writes do not change mine; account scope works.
do $$
declare
  v text := public.get_my_journal_version(null);
begin
  perform public.ingest_synced_trades('a0000000-0000-0000-0000-000000000003', jsonb_build_array(
    jsonb_build_object('ticket', 99999, 'source', 'api', 'pnl_usd', 1, 'result', 'win', 'date', '2026-07-01')));
  assert public.get_my_journal_version(null) = v, 'another user''s sync changed my version';
  raise notice 'ok 4: version scoped to the user';
end $$;

-- 5. Indexes exist and the planner can use them.
do $$
begin
  assert to_regclass('public.trades_unannotated_api_idx') is not null;
  assert to_regclass('public.trades_user_pnl_idx') is not null;
  assert to_regclass('public.trades_account_pnl_idx') is not null;
  raise notice 'ok 5: indexes';
end $$;
set enable_seqscan = off;
set enable_bitmapscan = off;
explain (costs off) select count(*) from public.trades
  where user_id = '00000000-0000-0000-0000-0000000000a1' and source = 'api' and (notes is null or notes = '');
explain (costs off) select pnl_usd, account_id from public.trades
  where user_id = '00000000-0000-0000-0000-0000000000a1' and pnl_usd is not null
  order by pnl_usd desc nulls first limit 50;
