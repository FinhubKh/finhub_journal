-- Checks for backend/migrations/2026-11-30_economic_calendar_prediction_detail.sql.

set role service_role;
select public.replace_economic_week('2026-11-22', '[
  {"id":"USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0","currency":"USD","title":"Core CPI m/m",
   "starts_at":"2026-11-25T13:30:00.000Z","impact":"high","forecast":"0.3%","previous":"0.2%"},
  {"id":"EUR|German Ifo Business Climate|2026-11-24T09:00:00.000Z|0","currency":"EUR","title":"German Ifo Business Climate",
   "starts_at":"2026-11-24T09:00:00.000Z","impact":"medium","forecast":"86.0","previous":"85.8"}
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

-- 2. service_role: first-time predict writes core + rich fields.
set role service_role;
do $$
declare res jsonb;
begin
  res := public.save_economic_predictions('[
    {"id":"USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0","prediction":"0.3%","bias":"bullish","confidence":"high",
     "rationale":"Services remain firm.","model":"gemini-3-flash-preview",
     "about":"Core CPI tracks services and goods ex food and energy.",
     "impact":"Higher-than-forecast CPI can weigh on risk appetite.",
     "why":"Sticky services keep inflation elevated.",
     "sources":[{"title":"BLS","url":"https://www.bls.gov"}]}
  ]'::jsonb);
  if res <> '{"saved": 1}'::jsonb then
    raise exception 'expected saved=1 on first predict, got %', res;
  end if;

  if (select prediction_about from public.economic_events where id = 'USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0')
     is distinct from 'Core CPI tracks services and goods ex food and energy.' then
    raise exception 'prediction_about not saved on first predict';
  end if;
  if (select prediction_sources from public.economic_events where id = 'USD|Core CPI m/m|2026-11-25T13:30:00.000Z|0')
     is distinct from '[{"title": "BLS", "url": "https://www.bls.gov"}]'::jsonb then
    raise exception 'prediction_sources not saved on first predict';
  end if;
end $$;

-- 3. Core-only first predict on a fresh row, then enrichment without overwriting core.
select public.replace_economic_week('2026-11-22', '[
  {"id":"EUR|German Ifo Business Climate|2026-11-24T09:00:00.000Z|0","currency":"EUR","title":"German Ifo Business Climate",
   "starts_at":"2026-11-24T09:00:00.000Z","impact":"medium","forecast":"86.0","previous":"85.8"}
]'::jsonb);

do $$
declare res jsonb;
begin
  res := public.save_economic_predictions('[
    {"id":"EUR|German Ifo Business Climate|2026-11-24T09:00:00.000Z|0","prediction":"86.2","bias":"neutral","confidence":"medium",
     "rationale":"Stable survey trend.","model":"gemini-3-flash-preview"}
  ]'::jsonb);
  if res <> '{"saved": 1}'::jsonb then
    raise exception 'expected saved=1 on core-only first predict, got %', res;
  end if;

  res := public.save_economic_predictions('[
    {"id":"EUR|German Ifo Business Climate|2026-11-24T09:00:00.000Z|0","prediction":"99.9","bias":"bearish","confidence":"low",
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
      from public.economic_events where id = 'EUR|German Ifo Business Climate|2026-11-24T09:00:00.000Z|0')
     is distinct from '86.2|neutral|medium' then
    raise exception 'enrichment overwrote core prediction fields';
  end if;

  if (select prediction_about from public.economic_events where id = 'EUR|German Ifo Business Climate|2026-11-24T09:00:00.000Z|0')
     is distinct from 'Ifo surveys German business sentiment.' then
    raise exception 'enrichment did not write prediction_about';
  end if;

  -- Fully enriched row must not accept another save.
  res := public.save_economic_predictions('[
    {"id":"EUR|German Ifo Business Climate|2026-11-24T09:00:00.000Z|0","prediction":"1.0","bias":"bearish","confidence":"low",
     "about":"Different about."}
  ]'::jsonb);
  if res <> '{"saved": 0}'::jsonb then
    raise exception 'expected saved=0 on fully enriched row, got %', res;
  end if;
end $$;
reset role;

select 'all prediction detail migration checks passed' as result;