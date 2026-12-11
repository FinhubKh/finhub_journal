-- Runs after partial_close_dedupe/checks.sql (reuses its test_row helper and seed accounts).
\set ON_ERROR_STOP on

-- 1. "inserted" counts only rows the sync added; "written" still counts inserts plus updates.
do $$
declare
  acc uuid := 'a0000000-0000-0000-0000-0000000000d1';
  res jsonb;
begin
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(9000, '2026-12-09T10:00:00Z', 0.1, 10),
    public.test_row(9001, '2026-12-09T11:00:00Z', 0.1, -5)));
  assert (res->>'inserted')::int = 2 and (res->>'written')::int = 2, 'two new: ' || res::text;

  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(9000, '2026-12-09T10:00:00Z', 0.1, 10),
    public.test_row(9001, '2026-12-09T11:00:00Z', 0.1, -5)));
  assert (res->>'inserted')::int = 0 and (res->>'written')::int = 0, 'same rows again: ' || res::text;

  -- One changed (swap booked later), one new.
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(9000, '2026-12-09T10:00:00Z', 0.1, 9.5),
    public.test_row(9002, '2026-12-09T12:00:00Z', 0.2, 20)));
  assert (res->>'inserted')::int = 1 and (res->>'written')::int = 2, 'one changed, one new: ' || res::text;

  assert (public.ingest_synced_trades(acc, '[]')->>'inserted')::int = 0, 'empty payload';
  raise notice 'ok s1: inserted counts new rows only';
end $$;

-- 2. A partial close that moves the journaled row onto its exit ticket is not "new".
do $$
declare
  acc uuid := 'a0000000-0000-0000-0000-0000000000d1';
  res jsonb;
begin
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(9010, '2026-12-09T13:00:00Z', 0.3, 30)));
  assert (res->>'inserted')::int = 1, 'first exit: ' || res::text;
  res := public.ingest_synced_trades(acc, jsonb_build_array(
    public.test_row(9011, '2026-12-09T13:00:00Z', 0.3, 30, 9010),
    public.test_row(9012, '2026-12-09T14:00:00Z', 0.2, 20, 9010)));
  assert (res->>'inserted')::int = 1, 'only the second exit is new: ' || res::text;
  raise notice 'ok s2: a moved row is not counted as new';
end $$;

-- 3. The summary column exists and signed-in users may read it.
do $$
begin
  assert exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'investor_credentials'
      and column_name = 'last_sync_summary' and data_type = 'jsonb'
  ), 'last_sync_summary missing';
  assert has_column_privilege('authenticated', 'public.investor_credentials', 'last_sync_summary', 'select'),
    'authenticated cannot read last_sync_summary';
  raise notice 'ok s3: last_sync_summary column and grant';
end $$;
