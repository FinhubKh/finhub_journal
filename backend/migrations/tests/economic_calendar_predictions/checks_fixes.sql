-- Checks for backend/migrations/2026-11-29_economic_calendar_predictions_fixes.sql.
-- Runs after checks.sql and seed_before_fixes.sql, then the fixes migration (twice).
-- Upcoming events use 2099 weeks and past ones 2020 weeks, so the checks do not depend on today.

-- 1. One-off cleanup and backfill.
do $$
declare r record;
begin
  -- checks.sql predicted Core CPI (25 Nov 2026) on the run date, after it had started.
  select * into r from public.economic_events where id = 'USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0';
  if r.predicted_at is not null or r.prediction is not null or r.prediction_bias is not null
     or r.prediction_confidence is not null or r.prediction_rationale is not null or r.prediction_model is not null then
    raise exception 'prediction made after the event started was not cleared (Core CPI)';
  end if;

  select * into r from public.economic_events where id = 'USD|Seed Late|2020-01-07T13:30:00.000Z|0';
  if r.predicted_at is not null or r.prediction is not null or r.prediction_bias is not null then
    raise exception 'prediction made after the event started was not cleared (Seed Late)';
  end if;

  select * into r from public.economic_events where id = 'USD|Seed Early|2020-01-07T15:00:00.000Z|0';
  if r.prediction is distinct from '1.1%' or r.prediction_forecast is distinct from '1.0%' then
    raise exception 'prediction made before the event started must stay, with prediction_forecast backfilled: %, %',
      r.prediction, r.prediction_forecast;
  end if;

  if exists (
    select 1 from public.economic_events
    where id in ('EUR|Seed Long|2099-01-06T10:00:00.000Z|0', 'EUR|Seed Long Rationale|2099-01-06T11:00:00.000Z|0')
      and (prediction is not null or prediction_rationale is not null or predicted_at is not null)
  ) then
    raise exception 'too-long predictions were not cleared';
  end if;

  select * into r from public.economic_events where id = 'GBP|Seed Keep|2099-01-07T09:00:00.000Z|0';
  if r.prediction is distinct from '2.1%' or r.prediction_forecast is distinct from '2.0%' then
    raise exception 'upcoming prediction must stay, with prediction_forecast backfilled';
  end if;
end $$;

-- 2. Schema, constraints, function settings and grants.
do $$
declare
  fn text;
  r text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'economic_events' and column_name = 'prediction_forecast'
  ) then
    raise exception 'prediction_forecast column missing';
  end if;

  if (select pg_catalog.count(*) from pg_constraint
      where conrelid = 'public.economic_events'::regclass
        and conname in ('economic_events_prediction_length_check', 'economic_events_prediction_rationale_length_check')
        and convalidated) <> 2 then
    raise exception 'length constraints missing or not validated';
  end if;

  begin
    update public.economic_events set prediction = repeat('z', 65) where id = 'GBP|Seed Keep|2099-01-07T09:00:00.000Z|0';
    raise exception 'a 65-character prediction was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.economic_events set prediction_rationale = repeat('z', 501) where id = 'GBP|Seed Keep|2099-01-07T09:00:00.000Z|0';
    raise exception 'a 501-character rationale was accepted';
  exception when check_violation then null;
  end;

  foreach fn in array array['public.save_economic_predictions(jsonb)', 'public.replace_economic_week(date,jsonb)'] loop
    if (select prosecdef from pg_proc where oid = fn::regprocedure) then
      raise exception '% must be security invoker', fn;
    end if;
    if not coalesce((select proconfig from pg_proc where oid = fn::regprocedure) @> array['search_path=""'], false) then
      raise exception '% must set search_path to empty', fn;
    end if;
    foreach r in array array['anon', 'authenticated'] loop
      if has_function_privilege(r, fn, 'execute') then
        raise exception '% must not be executable by %', fn, r;
      end if;
    end loop;
    if not has_function_privilege('service_role', fn, 'execute') then
      raise exception '% must be executable by service_role', fn;
    end if;
  end loop;
end $$;

-- anon and authenticated still cannot call either function.
do $$
declare
  r text;
  stmt text;
  stmts text[] := array[
    $s$select public.save_economic_predictions('[{"id":"a","prediction":"1%"}]'::jsonb)$s$,
    $s$select public.replace_economic_week('2099-01-11', '[]'::jsonb)$s$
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

-- 3. save_economic_predictions guards.
set role service_role;
select public.replace_economic_week('2020-01-12', '[
  {"id":"USD|Fix Past|2020-01-14T13:30:00.000Z|0","currency":"USD","title":"Fix Past",
   "starts_at":"2020-01-14T13:30:00.000Z","impact":"high","forecast":"1.0%","previous":"0.9%"}
]'::jsonb);
select public.replace_economic_week('2099-01-11', '[
  {"id":"USD|Fix CPI|2099-01-13T13:30:00.000Z|0","currency":"USD","title":"Fix CPI",
   "starts_at":"2099-01-13T13:30:00.000Z","impact":"high","forecast":"0.3%","previous":"0.2%"},
  {"id":"USD|Fix Speech|2099-01-13T15:00:00.000Z|0","currency":"USD","title":"Fix Speech",
   "starts_at":"2099-01-13T15:00:00.000Z","impact":"medium"},
  {"id":"USD|Fix Mismatch|2099-01-14T13:30:00.000Z|0","currency":"USD","title":"Fix Mismatch",
   "starts_at":"2099-01-14T13:30:00.000Z","impact":"high","forecast":"1.0%"},
  {"id":"USD|Fix Guards|2099-01-14T15:00:00.000Z|0","currency":"USD","title":"Fix Guards",
   "starts_at":"2099-01-14T15:00:00.000Z","impact":"high","forecast":"5%"},
  {"id":"USD|Fix Actual|2099-01-15T13:30:00.000Z|0","currency":"USD","title":"Fix Actual",
   "starts_at":"2099-01-15T13:30:00.000Z","impact":"high","forecast":"5%","actual":"4%"}
]'::jsonb);

do $$
declare
  res jsonb;
  refused text[] := array[
    -- started already
    $j$[{"id":"USD|Fix Past|2020-01-14T13:30:00.000Z|0","prediction":"1.1%","bias":"bullish","confidence":"high","forecast":"1.0%"}]$j$,
    -- started already, even with a predicted_at before the start
    $j$[{"id":"USD|Fix Past|2020-01-14T13:30:00.000Z|0","prediction":"1.1%","bias":"bullish","confidence":"high","forecast":"1.0%","predicted_at":"2020-01-13T00:00:00Z"}]$j$,
    -- no forecast
    $j$[{"id":"USD|Fix Speech|2099-01-13T15:00:00.000Z|0","prediction":"Hawkish","bias":"bullish","confidence":"high"}]$j$,
    -- forecast changed since the prediction was made
    $j$[{"id":"USD|Fix Mismatch|2099-01-14T13:30:00.000Z|0","prediction":"1.1%","bias":"bullish","confidence":"high","forecast":"0.9%"}]$j$,
    -- no forecast in the payload
    $j$[{"id":"USD|Fix Mismatch|2099-01-14T13:30:00.000Z|0","prediction":"1.1%","bias":"bullish","confidence":"high"}]$j$,
    -- invalid bias
    $j$[{"id":"USD|Fix Guards|2099-01-14T15:00:00.000Z|0","prediction":"5%","bias":"up","confidence":"high","forecast":"5%"}]$j$,
    -- missing bias
    $j$[{"id":"USD|Fix Guards|2099-01-14T15:00:00.000Z|0","prediction":"5%","confidence":"high","forecast":"5%"}]$j$,
    -- invalid confidence
    $j$[{"id":"USD|Fix Guards|2099-01-14T15:00:00.000Z|0","prediction":"5%","bias":"neutral","confidence":"sure","forecast":"5%"}]$j$,
    -- too long
    $j$[{"id":"USD|Fix Guards|2099-01-14T15:00:00.000Z|0","prediction":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx","bias":"neutral","confidence":"low","forecast":"5%"}]$j$,
    -- predicted_at not before the start
    $j$[{"id":"USD|Fix Guards|2099-01-14T15:00:00.000Z|0","prediction":"5%","bias":"neutral","confidence":"low","forecast":"5%","predicted_at":"2099-01-14T15:00:00Z"}]$j$,
    -- has an actual
    $j$[{"id":"USD|Fix Actual|2099-01-15T13:30:00.000Z|0","prediction":"5%","bias":"neutral","confidence":"low","forecast":"5%"}]$j$
  ];
  payload text;
  r record;
begin
  foreach payload in array refused loop
    res := public.save_economic_predictions(payload::jsonb);
    if res <> '{"saved": 0}'::jsonb then
      raise exception 'expected saved=0 for %, got %', payload, res;
    end if;
  end loop;
  if exists (select 1 from public.economic_events where week_start in ('2020-01-12', '2099-01-11') and predicted_at is not null) then
    raise exception 'a refused prediction was stored';
  end if;

  res := public.save_economic_predictions($j$[
    {"id":"USD|Fix CPI|2099-01-13T13:30:00.000Z|0","prediction":"0.3%","bias":"bearish","confidence":"medium",
     "rationale":"In line.","model":"test-model","forecast":"0.3%"}
  ]$j$::jsonb);
  if res <> '{"saved": 1}'::jsonb then
    raise exception 'expected saved=1, got %', res;
  end if;
  select * into r from public.economic_events where id = 'USD|Fix CPI|2099-01-13T13:30:00.000Z|0';
  if r.prediction is distinct from '0.3%' or r.prediction_bias is distinct from 'bearish'
     or r.prediction_forecast is distinct from '0.3%' or r.predicted_at is null then
    raise exception 'saved prediction is wrong: %', row_to_json(r);
  end if;

  res := public.save_economic_predictions($j$[
    {"id":"USD|Fix CPI|2099-01-13T13:30:00.000Z|0","prediction":"9%","bias":"bullish","confidence":"low","forecast":"0.3%"}
  ]$j$::jsonb);
  if res <> '{"saved": 0}'::jsonb then
    raise exception 'an existing prediction was overwritten: %', res;
  end if;
end $$;

-- 4. replace_economic_week: stale predictions are cleared, the rest is unchanged.
do $$
declare
  week jsonb;
  r record;
begin
  -- Same forecast: the prediction stays.
  perform public.replace_economic_week('2099-01-11', '[
    {"id":"USD|Fix CPI|2099-01-13T13:30:00.000Z|0","currency":"USD","title":"Fix CPI",
     "starts_at":"2099-01-13T13:30:00.000Z","impact":"high","forecast":"0.3%","previous":"0.2%"}
  ]'::jsonb);
  select * into r from public.economic_events where id = 'USD|Fix CPI|2099-01-13T13:30:00.000Z|0';
  if r.prediction is distinct from '0.3%' or r.prediction_forecast is distinct from '0.3%' or r.predicted_at is null then
    raise exception 'an unchanged forecast lost the prediction';
  end if;

  -- Forecast changed: every prediction column is cleared.
  perform public.replace_economic_week('2099-01-11', '[
    {"id":"USD|Fix CPI|2099-01-13T13:30:00.000Z|0","currency":"USD","title":"Fix CPI",
     "starts_at":"2099-01-13T13:30:00.000Z","impact":"high","forecast":"0.4%","previous":"0.2%"}
  ]'::jsonb);
  select * into r from public.economic_events where id = 'USD|Fix CPI|2099-01-13T13:30:00.000Z|0';
  if r.forecast is distinct from '0.4%' then
    raise exception 'the new forecast was not stored';
  end if;
  if r.prediction is not null or r.prediction_bias is not null or r.prediction_confidence is not null
     or r.prediction_rationale is not null or r.prediction_model is not null or r.prediction_forecast is not null
     or r.predicted_at is not null then
    raise exception 'a changed forecast did not clear the prediction: %', row_to_json(r);
  end if;

  -- It can be predicted again from the new forecast.
  if public.save_economic_predictions($j$[
    {"id":"USD|Fix CPI|2099-01-13T13:30:00.000Z|0","prediction":"0.4%","bias":"neutral","confidence":"low","forecast":"0.4%"}
  ]$j$::jsonb) <> '{"saved": 1}'::jsonb then
    raise exception 'could not predict again after a forecast change';
  end if;

  -- Forecast removed: cleared too.
  perform public.replace_economic_week('2099-01-11', '[
    {"id":"USD|Fix CPI|2099-01-13T13:30:00.000Z|0","currency":"USD","title":"Fix CPI",
     "starts_at":"2099-01-13T13:30:00.000Z","impact":"high","forecast":"","previous":"0.2%"}
  ]'::jsonb);
  if (select predicted_at from public.economic_events where id = 'USD|Fix CPI|2099-01-13T13:30:00.000Z|0') is not null then
    raise exception 'a removed forecast did not clear the prediction';
  end if;

  -- Other weeks' predictions are untouched.
  if (select prediction from public.economic_events where id = 'GBP|Seed Keep|2099-01-07T09:00:00.000Z|0') is distinct from '2.1%' then
    raise exception 'another week''s prediction changed';
  end if;

  -- Actual fill still works across adjacent synced weeks, and a filled event keeps its prediction.
  perform public.replace_economic_week('2099-01-18', '[
    {"id":"JPY|Fix Fill|2099-01-20T23:30:00.000Z|0","currency":"JPY","title":"Fix Fill",
     "starts_at":"2099-01-20T23:30:00.000Z","impact":"high","forecast":"1.4%","previous":"1.3%"}
  ]'::jsonb);
  perform public.save_economic_predictions($j$[
    {"id":"JPY|Fix Fill|2099-01-20T23:30:00.000Z|0","prediction":"1.5%","bias":"bullish","confidence":"high","forecast":"1.4%"}
  ]$j$::jsonb);
  week := public.replace_economic_week('2099-01-25', '[
    {"id":"JPY|Fix Fill|2099-01-27T23:30:00.000Z|0","currency":"JPY","title":"Fix Fill",
     "starts_at":"2099-01-27T23:30:00.000Z","impact":"high","forecast":"1.6%","previous":"1.5%"}
  ]'::jsonb);
  if week <> '{"upserted": 1, "deleted": 0, "filled": 1}'::jsonb then
    raise exception 'actual fill: expected filled=1, got %', week;
  end if;
  select * into r from public.economic_events where id = 'JPY|Fix Fill|2099-01-20T23:30:00.000Z|0';
  if r.actual is distinct from '1.5%' or r.actual_source is distinct from 'next_release' then
    raise exception 'actual was not filled from the next release: %, %', r.actual, r.actual_source;
  end if;
  if r.prediction is distinct from '1.5%' then
    raise exception 'the fill dropped the earlier event''s prediction';
  end if;

  -- Gap guard: a week in between was never synced, so nothing is filled.
  perform public.replace_economic_week('2099-02-01', '[
    {"id":"CHF|Fix Gap|2099-02-03T07:00:00.000Z|0","currency":"CHF","title":"Fix Gap",
     "starts_at":"2099-02-03T07:00:00.000Z","impact":"medium","forecast":"0.2%","previous":"0.1%"}
  ]'::jsonb);
  week := public.replace_economic_week('2099-02-15', '[
    {"id":"CHF|Fix Gap|2099-02-17T07:00:00.000Z|0","currency":"CHF","title":"Fix Gap",
     "starts_at":"2099-02-17T07:00:00.000Z","impact":"medium","forecast":"0.3%","previous":"0.2%"}
  ]'::jsonb);
  if week ->> 'filled' <> '0'
     or (select actual from public.economic_events where id = 'CHF|Fix Gap|2099-02-03T07:00:00.000Z|0') is not null then
    raise exception 'gap guard: an actual was filled across an unsynced week: %', week;
  end if;

  -- The week still rejects events outside it and empty payloads.
  begin
    perform public.replace_economic_week('2099-02-15', '[]'::jsonb);
    raise exception 'an empty week was accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;

-- 5. Prediction columns (prediction_model included: it holds only a model name) stay readable.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    if (select prediction || '|' || prediction_forecast || '|' || prediction_model
        from public.economic_events where id = 'GBP|Seed Keep|2099-01-07T09:00:00.000Z|0')
       is distinct from '2.1%|2.0%|m' then
      raise exception '% cannot read the prediction columns', r;
    end if;
    reset role;
  end loop;
end $$;

select 'all prediction fixes checks passed' as result;
