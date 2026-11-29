-- Rows as the live database may hold them before 2026-11-29_economic_calendar_predictions_fixes.sql:
-- written with the old save_economic_predictions (or directly), so the fixes migration's one-off
-- cleanup and backfill have something to act on. Checked by checks_fixes.sql.

set role service_role;
select public.replace_economic_week('2020-01-05', '[
  {"id":"USD|Seed Late|2020-01-07T13:30:00.000Z|0","currency":"USD","title":"Seed Late",
   "starts_at":"2020-01-07T13:30:00.000Z","impact":"high","forecast":"0.5%","previous":"0.4%"},
  {"id":"USD|Seed Early|2020-01-07T15:00:00.000Z|0","currency":"USD","title":"Seed Early",
   "starts_at":"2020-01-07T15:00:00.000Z","impact":"high","forecast":"1.0%","previous":"0.9%"}
]'::jsonb);
select public.replace_economic_week('2099-01-04', '[
  {"id":"EUR|Seed Long|2099-01-06T10:00:00.000Z|0","currency":"EUR","title":"Seed Long",
   "starts_at":"2099-01-06T10:00:00.000Z","impact":"medium","forecast":"1.1%","previous":"1.0%"},
  {"id":"EUR|Seed Long Rationale|2099-01-06T11:00:00.000Z|0","currency":"EUR","title":"Seed Long Rationale",
   "starts_at":"2099-01-06T11:00:00.000Z","impact":"medium","forecast":"1.2%","previous":"1.0%"},
  {"id":"GBP|Seed Keep|2099-01-07T09:00:00.000Z|0","currency":"GBP","title":"Seed Keep",
   "starts_at":"2099-01-07T09:00:00.000Z","impact":"high","forecast":"2.0%","previous":"1.9%"}
]'::jsonb);
reset role;

-- Predicted after the event started: must be cleared.
update public.economic_events
set prediction = '0.6%', prediction_bias = 'bullish', prediction_confidence = 'high',
    prediction_rationale = 'Late.', prediction_model = 'm', predicted_at = '2020-01-08T00:00:00Z'
where id = 'USD|Seed Late|2020-01-07T13:30:00.000Z|0';

-- Predicted before the event started: kept, prediction_forecast backfilled.
update public.economic_events
set prediction = '1.1%', prediction_bias = 'bearish', prediction_confidence = 'low',
    prediction_rationale = 'Early.', prediction_model = 'm', predicted_at = '2020-01-06T00:00:00Z'
where id = 'USD|Seed Early|2020-01-07T15:00:00.000Z|0';

-- Too long for the new constraints: must be cleared.
update public.economic_events
set prediction = repeat('x', 80), prediction_bias = 'neutral', prediction_confidence = 'medium',
    prediction_model = 'm', predicted_at = '2026-11-01T00:00:00Z'
where id = 'EUR|Seed Long|2099-01-06T10:00:00.000Z|0';
update public.economic_events
set prediction = '1.3%', prediction_bias = 'neutral', prediction_confidence = 'medium',
    prediction_rationale = repeat('y', 600), prediction_model = 'm', predicted_at = '2026-11-01T00:00:00Z'
where id = 'EUR|Seed Long Rationale|2099-01-06T11:00:00.000Z|0';

-- Upcoming and valid: kept, prediction_forecast backfilled.
update public.economic_events
set prediction = '2.1%', prediction_bias = 'bullish', prediction_confidence = 'medium',
    prediction_rationale = 'Keep.', prediction_model = 'm', predicted_at = '2026-11-01T00:00:00Z'
where id = 'GBP|Seed Keep|2099-01-07T09:00:00.000Z|0';
