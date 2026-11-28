-- Checks for backend/migrations/2026-11-28_economic_calendar_macro.sql.
-- Run by run.sh with psql -v ON_ERROR_STOP=1; any failed check raises and stops the script.

-- One filler event (no previous, so it fills nothing) for "this week was synced" in the
-- fill checks below.
create function pg_temp.filler(d date) returns jsonb
language sql immutable
as $$
  select jsonb_build_array(jsonb_build_object(
    'id', 'ALL|Filler|' || to_char(d + 1, 'YYYY-MM-DD') || 'T15:00:00.000Z|0',
    'currency', 'ALL', 'title', 'Filler',
    'starts_at', to_char(d + 1, 'YYYY-MM-DD') || 'T15:00:00.000Z', 'impact', 'low'))
$$;
grant execute on function pg_temp.filler(date) to service_role;

-- Fixture: one event of an earlier week, written by the service role.
set role service_role;
select public.replace_economic_week('2026-11-15', '[
  {"id":"USD|Old Event|2026-11-16T15:00:00.000Z|0","currency":"USD","title":"Old Event",
   "starts_at":"2026-11-16T15:00:00.000Z","impact":"low"}
]'::jsonb);
reset role;

-- 1. anon and authenticated can read all four tables.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    perform count(*) from public.economic_events;
    perform count(*) from public.macro_indicators;
    perform count(*) from public.market_sync_status;
    if (select count(*) from public.economic_events) <> 1 then
      raise exception '% should see the one fixture event', r;
    end if;
    if (select array_agg(week_start) from public.economic_weeks) is distinct from array['2026-11-15'::date] then
      raise exception '% should see the one synced week', r;
    end if;
    reset role;
  end loop;
end $$;

-- 2. anon and authenticated cannot write any table or call replace_economic_week.
do $$
declare
  r text;
  stmt text;
  stmts text[] := array[
    $s$insert into public.economic_events (id, currency, title, starts_at, impact, week_start)
       values ('x', 'USD', 'X', now(), 'low', '2026-11-22')$s$,
    $s$update public.economic_events set title = 'hacked'$s$,
    $s$delete from public.economic_events$s$,
    $s$insert into public.macro_indicators (currency, indicator, period, value, source)
       values ('USD', 'cpi_yoy', '2026-10-01', 9, 'fred:X')$s$,
    $s$update public.economic_events set actual = 'x', actual_source = 'next_release'$s$,
    $s$update public.macro_indicators set value = 0$s$,
    $s$delete from public.macro_indicators$s$,
    $s$insert into public.market_sync_status (job, last_error) values ('macro', 'x')$s$,
    $s$update public.market_sync_status set last_error = 'x'$s$,
    $s$delete from public.market_sync_status$s$,
    $s$insert into public.economic_weeks (week_start) values ('2026-11-29')$s$,
    $s$update public.economic_weeks set synced_at = now()$s$,
    $s$delete from public.economic_weeks$s$,
    $s$select public.replace_economic_week('2026-11-22', '[{"id":"a"}]'::jsonb)$s$
  ];
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach stmt in array stmts loop
      begin
        execute format('set local role %I', r);
        execute stmt;
        raise exception 'should have been refused for %: %', r, stmt;
      exception when insufficient_privilege then
        null;
      end;
      reset role;
    end loop;
  end loop;
end $$;

-- 3. The service role replaces a week: three events, other weeks untouched.
set role service_role;
do $$
declare res jsonb;
begin
  res := public.replace_economic_week('2026-11-22', '[
    {"id":"USD|Prelim GDP q/q|2026-11-25T13:30:00.000Z|0","currency":"USD","title":"Prelim GDP q/q",
     "starts_at":"2026-11-25T13:30:00.000Z","impact":"high","forecast":"3.5%","previous":"3.4%"},
    {"id":"AUD|CPI y/y|2026-11-25T00:30:00.000Z|0","currency":"AUD","title":"CPI y/y",
     "starts_at":"2026-11-25T00:30:00.000Z","impact":"high","forecast":"4.7%","previous":"4.3%"},
    {"id":"JPY|Bank Holiday|2026-11-23T00:00:00.000Z|0","currency":"JPY","title":"Bank Holiday",
     "starts_at":"2026-11-23T00:00:00.000Z","impact":"holiday","all_day":true,"actual":"","forecast":""}
  ]'::jsonb);
  if res <> '{"upserted": 3, "deleted": 0, "filled": 0}'::jsonb then
    raise exception 'first replace returned %', res;
  end if;
  if (select count(*) from public.economic_events where week_start = '2026-11-22') <> 3 then
    raise exception 'expected 3 events in the week';
  end if;
  if (select forecast from public.economic_events where id like 'JPY|%') is not null then
    raise exception 'empty strings should become null';
  end if;
  if not (select all_day from public.economic_events where id like 'JPY|%') then
    raise exception 'all_day should be stored';
  end if;
end $$;

-- 4. Replacing again updates kept rows and deletes the missing one, in this week only.
do $$
declare res jsonb;
begin
  res := public.replace_economic_week('2026-11-22', '[
    {"id":"USD|Prelim GDP q/q|2026-11-25T13:30:00.000Z|0","currency":"USD","title":"Prelim GDP q/q",
     "starts_at":"2026-11-25T13:30:00.000Z","impact":"high","forecast":"3.6%","previous":"3.4%"},
    {"id":"JPY|Bank Holiday|2026-11-23T00:00:00.000Z|0","currency":"JPY","title":"Bank Holiday",
     "starts_at":"2026-11-23T00:00:00.000Z","impact":"holiday","all_day":true}
  ]'::jsonb);
  if res <> '{"upserted": 2, "deleted": 1, "filled": 0}'::jsonb then
    raise exception 'second replace returned %', res;
  end if;
  if exists (select 1 from public.economic_events where id like 'AUD|%') then
    raise exception 'the dropped event should be deleted';
  end if;
  if (select forecast from public.economic_events where id like 'USD|Prelim%') <> '3.6%' then
    raise exception 'the kept event should be updated';
  end if;
  if (select count(*) from public.economic_events where week_start = '2026-11-15') <> 1 then
    raise exception 'other weeks must not be touched';
  end if;
end $$;

-- 5. Bad calls are rejected and change nothing.
do $$
declare
  bad text;
  bads text[] := array[
    $b$select public.replace_economic_week('2026-11-22', '[]'::jsonb)$b$,
    $b$select public.replace_economic_week('2026-11-22', null)$b$,
    $b$select public.replace_economic_week('2026-11-22', '{"id":"x"}'::jsonb)$b$,
    $b$select public.replace_economic_week('2026-11-23', '[{"id":"a","currency":"USD","title":"A",
        "starts_at":"2026-11-25T13:30:00Z","impact":"low"}]'::jsonb)$b$,
    $b$select public.replace_economic_week('2026-11-22', '[{"id":"a","currency":"USD","title":"A",
        "starts_at":"2026-11-29T13:30:00Z","impact":"low"}]'::jsonb)$b$
  ];
begin
  foreach bad in array bads loop
    begin
      execute bad;
      raise exception 'should have been rejected: %', bad;
    exception when invalid_parameter_value then
      null;
    end;
  end loop;

  -- A bad row (unknown impact) aborts the whole call, including the delete.
  begin
    perform public.replace_economic_week('2026-11-22', '[
      {"id":"b","currency":"USD","title":"B","starts_at":"2026-11-24T13:30:00Z","impact":"extreme"}
    ]'::jsonb);
    raise exception 'unknown impact should be rejected';
  exception when check_violation then
    null;
  end;

  if (select count(*) from public.economic_events where week_start = '2026-11-22') <> 2 then
    raise exception 'rejected calls must not change the week';
  end if;

  -- A rejected call does not record its week as synced.
  begin
    perform public.replace_economic_week('2026-12-06', '[
      {"id":"c","currency":"USD","title":"C","starts_at":"2026-12-06T04:00:00Z","impact":"low"}
    ]'::jsonb);
    raise exception 'an event before Sunday 00:00 Eastern should be rejected';
  exception when invalid_parameter_value then
    null;
  end;
  if exists (select 1 from public.economic_weeks where week_start = '2026-12-06') then
    raise exception 'a rejected call must not record its week';
  end if;
  if (select array_agg(week_start order by week_start) from public.economic_weeks)
     is distinct from array['2026-11-15', '2026-11-22']::date[] then
    raise exception 'synced weeks should be 2026-11-15 and 2026-11-22';
  end if;
end $$;

-- 6. The service role writes macro rows and sync status.
insert into public.macro_indicators (currency, indicator, period, value, source)
values ('USD', 'cpi_yoy', '2026-10-01', 3.1, 'fred:CPIAUCSL')
on conflict (currency, indicator, period) do update set value = excluded.value;
insert into public.market_sync_status (job, last_success_at) values ('economic-calendar', now())
on conflict (job) do update set last_success_at = excluded.last_success_at;
reset role;

do $$
begin
  set local role anon;
  if (select count(*) from public.macro_indicators) <> 1 then
    raise exception 'anon should read the macro row';
  end if;
  if (select count(*) from public.market_sync_status) <> 1 then
    raise exception 'anon should read the status row';
  end if;
  reset role;
end $$;

-- 7. Constraints on macro_indicators.
do $$
begin
  begin
    insert into public.macro_indicators (currency, indicator, period, value, source)
    values ('SEK', 'cpi_yoy', '2026-10-01', 1, 'fred:X');
    raise exception 'unknown currency should be rejected';
  exception when check_violation then null;
  end;
  begin
    insert into public.macro_indicators (currency, indicator, period, value, source)
    values ('USD', 'cpi_yoy', '2026-11-01', 1, 'manual');
    raise exception 'unknown source should be rejected';
  exception when check_violation then null;
  end;
end $$;


-- 8. Actuals are filled from the next release of the same currency + title, when every week
--    between the two releases was synced.
set role service_role;
do $$
declare
  res jsonb;
  week_sep text := '[
    {"id":"GBP|CPI y/y|2026-09-16T06:00:00.000Z|0","currency":"GBP","title":"CPI y/y",
     "starts_at":"2026-09-16T06:00:00.000Z","impact":"high","forecast":"3.7%","previous":"3.8%"},
    {"id":"GBP|Core CPI y/y|2026-09-16T06:00:00.000Z|0","currency":"GBP","title":"Core CPI y/y",
     "starts_at":"2026-09-16T06:00:00.000Z","impact":"low","previous":"3.5%"},
    {"id":"GBP|Retail Sales m/m|2026-09-18T06:00:00.000Z|0","currency":"GBP","title":"Retail Sales m/m",
     "starts_at":"2026-09-18T06:00:00.000Z","impact":"medium","previous":"0.5%"},
    {"id":"AUD|CPI y/y|2026-09-17T01:30:00.000Z|0","currency":"AUD","title":"CPI y/y",
     "starts_at":"2026-09-17T01:30:00.000Z","impact":"high","previous":"4.1%"},
    {"id":"EUR|German CPI m/m|2026-09-15T12:00:00.000Z|0","currency":"EUR","title":"German CPI m/m",
     "starts_at":"2026-09-15T12:00:00.000Z","impact":"low","actual":"0.2%","previous":"0.1%"}
  ]';
  week_oct11 text := '[
    {"id":"GBP|CPI y/y|2026-10-14T05:00:00.000Z|0","currency":"GBP","title":"CPI y/y",
     "starts_at":"2026-10-14T05:00:00.000Z","impact":"high","previous":"3.6%"},
    {"id":"GBP|Core CPI y/y|2026-10-14T05:00:00.000Z|0","currency":"GBP","title":"Core CPI y/y",
     "starts_at":"2026-10-14T05:00:00.000Z","impact":"low","previous":"3.4%"},
    {"id":"USD|Unemployment Claims|2026-10-15T12:30:00.000Z|0","currency":"USD","title":"Unemployment Claims",
     "starts_at":"2026-10-15T12:30:00.000Z","impact":"medium","previous":"225K"},
    {"id":"EUR|German CPI m/m|2026-10-14T12:00:00.000Z|0","currency":"EUR","title":"German CPI m/m",
     "starts_at":"2026-10-14T12:00:00.000Z","impact":"low","previous":"0.3%"}
  ]';
  actual_of text;
begin
  perform public.replace_economic_week('2026-09-13', week_sep::jsonb);
  perform public.replace_economic_week('2026-09-20', pg_temp.filler('2026-09-20'));
  perform public.replace_economic_week('2026-09-27', pg_temp.filler('2026-09-27'));
  perform public.replace_economic_week('2026-10-04', '[
    {"id":"USD|Unemployment Claims|2026-10-08T12:30:00.000Z|0","currency":"USD","title":"Unemployment Claims",
     "starts_at":"2026-10-08T12:30:00.000Z","impact":"medium","previous":"220K"}
  ]'::jsonb);
  res := public.replace_economic_week('2026-10-11', week_oct11::jsonb);
  if res <> '{"upserted": 4, "deleted": 0, "filled": 3}'::jsonb then
    raise exception 'fill replace returned %', res;
  end if;

  -- Monthly: September's CPI gets October's previous.
  if (select actual || '/' || actual_source from public.economic_events where id = 'GBP|CPI y/y|2026-09-16T06:00:00.000Z|0')
     is distinct from '3.6%/next_release' then
    raise exception 'monthly CPI was not filled';
  end if;
  -- Weekly: last week's claims get this week's previous.
  if (select actual from public.economic_events where id = 'USD|Unemployment Claims|2026-10-08T12:30:00.000Z|0')
     is distinct from '225K' then
    raise exception 'weekly claims were not filled';
  end if;
  -- Two titles released together do not cross-fill.
  if (select actual from public.economic_events where id = 'GBP|Core CPI y/y|2026-09-16T06:00:00.000Z|0')
     is distinct from '3.4%' then
    raise exception 'Core CPI should get its own previous';
  end if;
  -- Same currency, other title: untouched. Same title, other currency: untouched.
  if (select actual from public.economic_events where id = 'GBP|Retail Sales m/m|2026-09-18T06:00:00.000Z|0') is not null
     or (select actual from public.economic_events where id = 'AUD|CPI y/y|2026-09-17T01:30:00.000Z|0') is not null then
    raise exception 'other titles or currencies must not be filled';
  end if;
  -- An actual from the feed is never overwritten.
  if (select actual || '/' || coalesce(actual_source, 'feed') from public.economic_events
      where id = 'EUR|German CPI m/m|2026-09-15T12:00:00.000Z|0') is distinct from '0.2%/feed' then
    raise exception 'an existing actual was overwritten';
  end if;
  -- The newest release of each title has no actual yet.
  if (select actual from public.economic_events where id = 'GBP|CPI y/y|2026-10-14T05:00:00.000Z|0') is not null then
    raise exception 'the newest release should have no actual yet';
  end if;

  -- Re-syncing either week keeps the filled actuals and fills nothing twice.
  perform public.replace_economic_week('2026-09-13', week_sep::jsonb);
  res := public.replace_economic_week('2026-10-11', week_oct11::jsonb);
  if res ->> 'filled' <> '0' then
    raise exception 'refill should fill nothing, got %', res;
  end if;
  select actual || '/' || actual_source into actual_of
  from public.economic_events where id = 'GBP|CPI y/y|2026-09-16T06:00:00.000Z|0';
  if actual_of is distinct from '3.6%/next_release' then
    raise exception 'a filled actual was lost on re-sync: %', actual_of;
  end if;

  -- The next release fills only the most recent earlier one.
  perform public.replace_economic_week('2026-10-18', pg_temp.filler('2026-10-18'));
  perform public.replace_economic_week('2026-10-25', pg_temp.filler('2026-10-25'));
  perform public.replace_economic_week('2026-11-01', pg_temp.filler('2026-11-01'));
  perform public.replace_economic_week('2026-11-08', '[
    {"id":"GBP|CPI y/y|2026-11-11T07:00:00.000Z|0","currency":"GBP","title":"CPI y/y",
     "starts_at":"2026-11-11T07:00:00.000Z","impact":"high","previous":"3.65%"}
  ]'::jsonb);
  if (select actual from public.economic_events where id = 'GBP|CPI y/y|2026-10-14T05:00:00.000Z|0') is distinct from '3.65%'
     or (select actual from public.economic_events where id = 'GBP|CPI y/y|2026-09-16T06:00:00.000Z|0') is distinct from '3.6%' then
    raise exception 'only the most recent earlier release should be filled';
  end if;
end $$;
reset role;

-- 9. Gap guard: no fill across a week that was never synced; backfilling that week lets the
--    next sync fill. (2027, so the 2026 rows above are the "earlier" releases at first.)
set role service_role;
do $$
declare
  res jsonb;
  week_nov14 jsonb := '[
    {"id":"GBP|CPI y/y|2027-11-17T07:00:00.000Z|0","currency":"GBP","title":"CPI y/y",
     "starts_at":"2027-11-17T07:00:00.000Z","impact":"high","previous":"3.3%"}
  ]';
  d date;
begin
  -- September 2027. The earlier GBP CPI and claims are in 2026, across ten months of
  -- unsynced weeks: nothing is filled.
  res := public.replace_economic_week('2027-09-12', '[
    {"id":"GBP|CPI y/y|2027-09-15T06:00:00.000Z|0","currency":"GBP","title":"CPI y/y",
     "starts_at":"2027-09-15T06:00:00.000Z","impact":"high","previous":"3.0%"},
    {"id":"USD|Unemployment Claims|2027-09-16T12:30:00.000Z|0","currency":"USD","title":"Unemployment Claims",
     "starts_at":"2027-09-16T12:30:00.000Z","impact":"medium","previous":"240K"}
  ]'::jsonb);
  if res ->> 'filled' <> '0' then
    raise exception 'a fill across unsynced weeks happened: %', res;
  end if;
  if (select actual from public.economic_events where id = 'GBP|CPI y/y|2026-11-11T07:00:00.000Z|0') is not null
     or (select actual from public.economic_events where id = 'USD|Unemployment Claims|2026-10-15T12:30:00.000Z|0') is not null then
    raise exception '2026 releases must not get 2027 values';
  end if;

  -- Weekly claims: the next week (no gap) fills last week's.
  res := public.replace_economic_week('2027-09-19', pg_temp.filler('2027-09-19') || '[
    {"id":"USD|Unemployment Claims|2027-09-23T12:30:00.000Z|0","currency":"USD","title":"Unemployment Claims",
     "starts_at":"2027-09-23T12:30:00.000Z","impact":"medium","previous":"245K"}
  ]'::jsonb);
  if res ->> 'filled' <> '1'
     or (select actual from public.economic_events where id = 'USD|Unemployment Claims|2027-09-16T12:30:00.000Z|0')
        is distinct from '245K' then
    raise exception 'weekly claims in adjacent weeks were not filled: %', res;
  end if;

  -- Every week to November except 2027-10-10 (October's CPI week) is synced.
  foreach d in array array['2027-09-26', '2027-10-03', '2027-10-17', '2027-10-24', '2027-10-31', '2027-11-07']::date[] loop
    perform public.replace_economic_week(d, pg_temp.filler(d));
  end loop;

  -- November: its previous is October's figure, and October was never seen. No fill.
  res := public.replace_economic_week('2027-11-14', week_nov14);
  if res ->> 'filled' <> '0'
     or (select actual from public.economic_events where id = 'GBP|CPI y/y|2027-09-15T06:00:00.000Z|0') is not null then
    raise exception 'November''s previous was written as September''s actual: %', res;
  end if;

  -- Backfill October: it fills September (no gap from September to October).
  res := public.replace_economic_week('2027-10-10', pg_temp.filler('2027-10-10') || '[
    {"id":"GBP|CPI y/y|2027-10-13T06:00:00.000Z|0","currency":"GBP","title":"CPI y/y",
     "starts_at":"2027-10-13T06:00:00.000Z","impact":"high","previous":"3.1%"}
  ]'::jsonb);
  if res ->> 'filled' <> '1'
     or (select actual from public.economic_events where id = 'GBP|CPI y/y|2027-09-15T06:00:00.000Z|0') is distinct from '3.1%'
     or (select actual from public.economic_events where id = 'GBP|CPI y/y|2027-10-13T06:00:00.000Z|0') is not null then
    raise exception 'backfilled October should fill September only: %', res;
  end if;

  -- The next sync of November now fills October.
  res := public.replace_economic_week('2027-11-14', week_nov14);
  if res ->> 'filled' <> '1'
     or (select actual || '/' || actual_source from public.economic_events where id = 'GBP|CPI y/y|2027-10-13T06:00:00.000Z|0')
        is distinct from '3.3%/next_release'
     or (select actual from public.economic_events where id = 'GBP|CPI y/y|2027-09-15T06:00:00.000Z|0') is distinct from '3.1%' then
    raise exception 'November should fill October once October is synced: %', res;
  end if;

  if (select count(*) from public.economic_weeks where week_start between '2027-09-12' and '2027-11-14') <> 10 then
    raise exception 'every synced 2027 week should be recorded';
  end if;
end $$;
reset role;

-- 10. Function security, the lookup index and the synced-weeks table's access.
do $$
declare fn regprocedure := 'public.replace_economic_week(date, jsonb)'::regprocedure;
begin
  if (select prosecdef from pg_proc where oid = fn) then
    raise exception 'replace_economic_week should be security invoker';
  end if;
  if (select proconfig from pg_proc where oid = fn) is distinct from array['search_path=""'] then
    raise exception 'replace_economic_week should set search_path to empty, got %',
      (select proconfig from pg_proc where oid = fn);
  end if;
  if has_function_privilege('anon', fn, 'execute') or has_function_privilege('authenticated', fn, 'execute')
     or not has_function_privilege('service_role', fn, 'execute') then
    raise exception 'only service_role may execute replace_economic_week';
  end if;
  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and indexname = 'economic_events_currency_title_starts_at_idx'
      and indexdef like '%(currency, title, starts_at DESC)%'
  ) then
    raise exception 'missing index on economic_events (currency, title, starts_at desc)';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.economic_weeks'::regclass)
     or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'economic_weeks') <> 1 then
    raise exception 'economic_weeks should have RLS and one read policy';
  end if;
end $$;

select 'all migration checks passed' as result;
