-- Checks for backend/migrations/2026-11-30_economic_calendar_prediction_detail.sql.
-- Upcoming events use 2099 weeks so 11-29 started/forecast guards stay stable across run dates.

set role service_role;
select public.replace_economic_week('2099-01-04', '[
  {"id":"USD|Detail CPI|2099-01-06T13:30:00.000Z|0","currency":"USD","title":"Detail CPI",
   "starts_at":"2099-01-06T13:30:00.000Z","impact":"high","forecast":"0.3%","previous":"0.2%"},
  {"id":"EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0","currency":"EUR","title":"Detail Ifo",
   "starts_at":"2099-01-07T09:00:00.000Z","impact":"medium","forecast":"86.0","previous":"85.8"}
]'::jsonb);
reset role;

-- 1. anon and authenticated cannot call save_economic_predictions.
do $$
declare
  r text;
  stmt text;
  stmts text[] := array[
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

-- 2. service_role: first-time predict (11-29 guards) writes core + rich fields.
set role service_role;
do $$
declare res jsonb;
begin
  res := public.save_economic_predictions('[
    {"id":"USD|Detail CPI|2099-01-06T13:30:00.000Z|0","prediction":"0.3%","bias":"bullish","confidence":"high",
     "rationale":"Services remain firm.","model":"gemini-3-flash-preview","forecast":"0.3%",
     "about":"Core CPI tracks services and goods ex food and energy.",
     "impact":"Higher-than-forecast CPI can weigh on risk appetite.",
     "why":"Sticky services keep inflation elevated.",
     "sources":[{"title":"BLS","url":"https://www.bls.gov"}]}
  ]'::jsonb);
  if res <> '{"saved": 1}'::jsonb then
    raise exception 'expected saved=1 on first predict, got %', res;
  end if;

  if (select prediction_forecast from public.economic_events where id = 'USD|Detail CPI|2099-01-06T13:30:00.000Z|0')
     is distinct from '0.3%' then
    raise exception 'prediction_forecast not saved on first predict';
  end if;
  if (select prediction_about from public.economic_events where id = 'USD|Detail CPI|2099-01-06T13:30:00.000Z|0')
     is distinct from 'Core CPI tracks services and goods ex food and energy.' then
    raise exception 'prediction_about not saved on first predict';
  end if;
  if (select prediction_sources from public.economic_events where id = 'USD|Detail CPI|2099-01-06T13:30:00.000Z|0')
     is distinct from '[{"title": "BLS", "url": "https://www.bls.gov"}]'::jsonb then
    raise exception 'prediction_sources not saved on first predict';
  end if;

  -- Already predicted: no second first-time write even with matching forecast.
  res := public.save_economic_predictions('[
    {"id":"USD|Detail CPI|2099-01-06T13:30:00.000Z|0","prediction":"9.9%","bias":"bearish","confidence":"low","forecast":"0.3%"}
  ]'::jsonb);
  if res <> '{"saved": 0}'::jsonb then
    raise exception 'expected saved=0 when core exists and about is set, got %', res;
  end if;
end $$;

-- 3. Core-only first predict, then enrichment without overwriting core or prediction_forecast.
do $$
declare res jsonb;
begin
  res := public.save_economic_predictions('[
    {"id":"EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0","prediction":"86.2","bias":"neutral","confidence":"medium",
     "rationale":"Stable survey trend.","model":"gemini-3-flash-preview","forecast":"86.0"}
  ]'::jsonb);
  if res <> '{"saved": 1}'::jsonb then
    raise exception 'expected saved=1 on core-only first predict, got %', res;
  end if;

  res := public.save_economic_predictions('[
    {"id":"EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0","prediction":"99.9","bias":"bearish","confidence":"low",
     "rationale":"Should not replace core.","model":"other-model",
     "about":"Ifo surveys German business sentiment.",
     "impact":"Weaker Ifo can pressure EUR crosses.",
     "why":"Manufacturing orders softened.",
     "sources":[{"title":"Ifo","url":"https://www.ifo.de"}]}
  ]'::jsonb);
  if res <> '{"saved": 1}'::jsonb then
    raise exception 'expected saved=1 on enrichment, got %', res;
  end if;

  if (select prediction || '|' || prediction_bias || '|' || prediction_confidence
      from public.economic_events where id = 'EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0')
     is distinct from '86.2|neutral|medium' then
    raise exception 'enrichment overwrote core prediction fields';
  end if;

  if (select prediction_forecast from public.economic_events where id = 'EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0')
     is distinct from '86.0' then
    raise exception 'enrichment overwrote prediction_forecast';
  end if;

  if (select prediction_about from public.economic_events where id = 'EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0')
     is distinct from 'Ifo surveys German business sentiment.' then
    raise exception 'enrichment did not write prediction_about';
  end if;

  res := public.save_economic_predictions('[
    {"id":"EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0","prediction":"1.0","bias":"bearish","confidence":"low",
     "about":"Different about."}
  ]'::jsonb);
  if res <> '{"saved": 0}'::jsonb then
    raise exception 'expected saved=0 on fully enriched row, got %', res;
  end if;
end $$;

-- 4. replace_economic_week clears rich fields when the forecast goes stale.
do $$
declare r record;
begin
  perform public.replace_economic_week('2099-01-04', '[
    {"id":"USD|Detail CPI|2099-01-06T13:30:00.000Z|0","currency":"USD","title":"Detail CPI",
     "starts_at":"2099-01-06T13:30:00.000Z","impact":"high","forecast":"0.4%","previous":"0.2%"},
    {"id":"EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0","currency":"EUR","title":"Detail Ifo",
     "starts_at":"2099-01-07T09:00:00.000Z","impact":"medium","forecast":"86.0","previous":"85.8"}
  ]'::jsonb);

  select * into r from public.economic_events where id = 'USD|Detail CPI|2099-01-06T13:30:00.000Z|0';
  if r.forecast is distinct from '0.4%' then
    raise exception 'the new forecast was not stored';
  end if;
  if r.prediction is not null or r.prediction_bias is not null or r.prediction_confidence is not null
     or r.prediction_rationale is not null or r.prediction_model is not null or r.prediction_forecast is not null
     or r.predicted_at is not null
     or r.prediction_about is not null or r.prediction_impact is not null
     or r.prediction_why is not null or r.prediction_sources is not null then
    raise exception 'a changed forecast did not clear prediction columns: %', row_to_json(r);
  end if;

  -- EUR row in the same week (unchanged forecast) keeps its enriched prediction.
  if (select prediction_about from public.economic_events where id = 'EUR|Detail Ifo|2099-01-07T09:00:00.000Z|0')
     is distinct from 'Ifo surveys German business sentiment.' then
    raise exception 'unchanged forecast cleared another event''s rich fields';
  end if;
end $$;
reset role;

select 'all prediction detail migration checks passed' as result;