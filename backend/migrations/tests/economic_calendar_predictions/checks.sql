-- Checks for backend/migrations/2026-11-28_economic_calendar_predictions.sql.

set role service_role;
select public.replace_economic_week('2026-11-22', '[
  {"id":"USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0","currency":"USD","title":"Core CPI m/m",
   "starts_at":"2026-11-25T13:30:00.000Z","impact":"high","forecast":"0.3%","previous":"0.2%"},
  {"id":"EUR|German Ifo Business Climate|2026-11-24T09:00:00.000Z|0","currency":"EUR","title":"German Ifo Business Climate",
   "starts_at":"2026-11-24T09:00:00.000Z","impact":"medium","forecast":"86.0","previous":"85.8"}
]'::jsonb);
reset role;

-- 1. anon and authenticated cannot call save_economic_predictions or write prediction columns.
do $$
declare
  r text;
  stmt text;
  stmts text[] := array[
    $s$update public.economic_events set prediction = '0.4%'$s$,
    $s$select public.save_economic_predictions('[{"id":"a","prediction":"1%"}]'::jsonb)$s$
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

-- 2. service_role saves predictions once, never overwrites predicted rows, and replace_economic_week preserves them.
set role service_role;
do $$
declare res jsonb;
begin
  res := public.save_economic_predictions('[
    {"id":"USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0","prediction":"0.3%","bias":"bullish","confidence":"high","rationale":"Services remain firm.","model":"gemini-3-flash-preview"}
  ]'::jsonb);
  if res <> '{"saved": 1}'::jsonb then
    raise exception 'expected saved=1, got %', res;
  end if;

  -- Second call for the same row must NOT overwrite existing prediction.
  res := public.save_economic_predictions('[
    {"id":"USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0","prediction":"9.9%","bias":"bearish","confidence":"low","rationale":"Should not overwrite.","model":"other"}
  ]'::jsonb);
  if res <> '{"saved": 0}'::jsonb then
    raise exception 'expected saved=0 on already predicted row, got %', res;
  end if;

  -- 15-minute feed sync via replace_economic_week must preserve existing prediction.
  perform public.replace_economic_week('2026-11-22', '[
    {"id":"USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0","currency":"USD","title":"Core CPI m/m",
     "starts_at":"2026-11-25T13:30:00.000Z","impact":"high","forecast":"0.3%","previous":"0.2%"}
  ]'::jsonb);

  if (select prediction || '|' || prediction_bias || '|' || prediction_confidence
      from public.economic_events where id = 'USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0')
     is distinct from '0.3%|bullish|high' then
    raise exception 'prediction was overwritten or lost across replace_economic_week';
  end if;

  -- market_sync_status accepts the new job name.
  insert into public.market_sync_status (job, last_success_at)
  values ('economic-calendar-predict', now())
  on conflict (job) do update set last_success_at = excluded.last_success_at;
end $$;
reset role;

-- 3. anon and authenticated can read the stored prediction columns.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    if (select prediction from public.economic_events where id = 'USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0')
       is distinct from '0.3%' then
      raise exception '% cannot read stored prediction', r;
    end if;
    reset role;
  end loop;
end $$;

select 'all prediction migration checks passed' as result;
