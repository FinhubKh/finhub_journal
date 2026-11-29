-- Fixes for the economic calendar AI predictions (2026-11-28_economic_calendar_predictions.sql).
-- Applies on top of 2026-11-28_economic_calendar_macro.sql and
-- 2026-11-28_economic_calendar_predictions.sql, both already live.
--
--   * New column economic_events.prediction_forecast: the forecast a prediction was based on.
--     Existing predictions are backfilled with the event's current forecast.
--   * One-off cleanup: predictions made at or after the event's start (predicted_at >= starts_at)
--     are cleared, and so are predictions longer than the new length limits.
--   * Check constraints: length(prediction) <= 64, length(prediction_rationale) <= 500
--     (added not valid, then validated after the cleanup above).
--   * save_economic_predictions: saves prediction_forecast; refuses rows for events that have
--     started, have an actual, have no forecast or a forecast other than the one predicted from,
--     and rows with an invalid bias, confidence or length (no more neutral/medium defaults).
--   * replace_economic_week: unchanged except the upsert's SET list, which now clears the
--     prediction when the feed's forecast differs from prediction_forecast, so the next daily
--     run predicts the event again.
--
-- One transaction, re-runnable. Run in Supabase SQL Editor or:
--   supabase db query --linked -f backend/migrations/2026-11-29_economic_calendar_predictions_fixes.sql
-- Checked by backend/migrations/tests/economic_calendar_predictions/run.sh (throwaway Postgres 17).

begin;

alter table public.economic_events
  add column if not exists prediction_forecast text;

-- ── One-off cleanup ──
-- Predictions made once the event had already started are not forecasts.
update public.economic_events
set
  prediction = null,
  prediction_bias = null,
  prediction_confidence = null,
  prediction_rationale = null,
  prediction_model = null,
  prediction_forecast = null,
  predicted_at = null,
  updated_at = pg_catalog.now()
where predicted_at is not null
  and predicted_at >= starts_at;

-- Rows the new length constraints would reject (the predict job never wrote any this long).
update public.economic_events
set
  prediction = null,
  prediction_bias = null,
  prediction_confidence = null,
  prediction_rationale = null,
  prediction_model = null,
  prediction_forecast = null,
  predicted_at = null,
  updated_at = pg_catalog.now()
where pg_catalog.length(prediction) > 64
   or pg_catalog.length(prediction_rationale) > 500;

-- Existing predictions were made from the forecast stored at the time; the closest record of it
-- is the current forecast. Without this every existing prediction would be cleared (and
-- predicted again) on the next calendar sync.
update public.economic_events
set prediction_forecast = forecast
where predicted_at is not null
  and prediction_forecast is null
  and forecast is not null;

-- ── Length limits ──
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.economic_events'::regclass
      and conname = 'economic_events_prediction_length_check'
  ) then
    alter table public.economic_events
      add constraint economic_events_prediction_length_check
      check (length(prediction) <= 64) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.economic_events'::regclass
      and conname = 'economic_events_prediction_rationale_length_check'
  ) then
    alter table public.economic_events
      add constraint economic_events_prediction_rationale_length_check
      check (length(prediction_rationale) <= 500) not valid;
  end if;
end $$;

-- No-ops once validated.
alter table public.economic_events validate constraint economic_events_prediction_length_check;
alter table public.economic_events validate constraint economic_events_prediction_rationale_length_check;

-- ── Save predictions ──
-- Persists AI predictions in one call. A row is saved only when the event still has no
-- prediction, has not started, has no actual, and its stored forecast is the (non-null)
-- forecast the prediction was made from; prediction_forecast records it. Rows with an invalid
-- bias or confidence, or too long, are dropped rather than coerced.
create or replace function public.save_economic_predictions(p_predictions jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n_saved int;
begin
  if p_predictions is null or pg_catalog.jsonb_typeof(p_predictions) <> 'array' then
    raise exception 'p_predictions must be a jsonb array' using errcode = '22023';
  end if;

  if pg_catalog.jsonb_array_length(p_predictions) = 0 then
    return pg_catalog.jsonb_build_object('saved', 0);
  end if;

  with incoming as (
    select
      p.id,
      nullif(pg_catalog.btrim(p.prediction), '') as prediction,
      p.bias,
      p.confidence,
      nullif(pg_catalog.btrim(p.rationale), '') as rationale,
      nullif(pg_catalog.btrim(p.model), '') as model,
      nullif(p.forecast, '') as forecast,
      coalesce(p.predicted_at, pg_catalog.now()) as predicted_at
    from pg_catalog.jsonb_to_recordset(p_predictions) as p(
      id text,
      prediction text,
      bias text,
      confidence text,
      rationale text,
      model text,
      forecast text,
      predicted_at timestamptz
    )
    where p.id is not null
  )
  update public.economic_events as t
  set
    prediction = i.prediction,
    prediction_bias = i.bias,
    prediction_confidence = i.confidence,
    prediction_rationale = i.rationale,
    prediction_model = i.model,
    prediction_forecast = i.forecast,
    predicted_at = i.predicted_at,
    updated_at = pg_catalog.now()
  from incoming i
  where t.id = i.id
    and i.prediction is not null
    and pg_catalog.length(i.prediction) <= 64
    and (i.rationale is null or pg_catalog.length(i.rationale) <= 500)
    and i.bias in ('bullish', 'bearish', 'neutral')
    and i.confidence in ('low', 'medium', 'high')
    and i.forecast is not null
    and t.forecast = i.forecast
    and t.predicted_at is null
    and t.actual is null
    and t.starts_at > pg_catalog.now()
    and i.predicted_at < t.starts_at;
  get diagnostics n_saved = row_count;

  return pg_catalog.jsonb_build_object('saved', n_saved);
end;
$$;

revoke all on function public.save_economic_predictions(jsonb) from public, anon, authenticated;
grant execute on function public.save_economic_predictions(jsonb) to service_role;

-- ── Replace one Forex Factory week ──
-- Body copied from 2026-11-28_economic_calendar_macro.sql; only the upsert's SET list changed:
-- when a predicted event's forecast changes, its prediction (made from the old forecast) is
-- cleared so the next daily predict run predicts it again from the new one.
create or replace function public.replace_economic_week(p_week_start date, p_events jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n_upserted int;
  n_deleted int;
  n_filled int;
begin
  if p_week_start is null or extract(isodow from p_week_start) <> 7 then
    raise exception 'p_week_start must be a Sunday' using errcode = '22023';
  end if;
  if p_events is null or pg_catalog.jsonb_typeof(p_events) <> 'array'
     or pg_catalog.jsonb_array_length(p_events) = 0 then
    raise exception 'p_events must be a non-empty array' using errcode = '22023';
  end if;
  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_events) as e(starts_at timestamptz)
    where e.starts_at is null
       or (e.starts_at at time zone 'America/New_York')::date
          not between p_week_start and p_week_start + 6
  ) then
    raise exception 'every event must start in the week of %', p_week_start using errcode = '22023';
  end if;

  insert into public.economic_events as t (
    id, currency, title, starts_at, all_day, tentative, impact,
    actual, forecast, previous, week_start, updated_at
  )
  select
    e.id, e.currency, e.title, e.starts_at,
    coalesce(e.all_day, false), coalesce(e.tentative, false), e.impact,
    nullif(e.actual, ''), nullif(e.forecast, ''), nullif(e.previous, ''),
    p_week_start, pg_catalog.now()
  from pg_catalog.jsonb_to_recordset(p_events) as e(
    id text, currency text, title text, starts_at timestamptz, all_day boolean,
    tentative boolean, impact text, actual text, forecast text, previous text
  )
  on conflict (id) do update set
    currency = excluded.currency,
    title = excluded.title,
    starts_at = excluded.starts_at,
    all_day = excluded.all_day,
    tentative = excluded.tentative,
    impact = excluded.impact,
    actual = coalesce(excluded.actual, t.actual),
    actual_source = case when excluded.actual is null then t.actual_source end,
    forecast = excluded.forecast,
    previous = excluded.previous,
    week_start = excluded.week_start,
    -- Stale prediction: made from a forecast the feed no longer shows. (SET expressions see the
    -- row as it was before this update, so every line tests the stored values.)
    prediction = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction end,
    prediction_bias = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_bias end,
    prediction_confidence = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_confidence end,
    prediction_rationale = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_rationale end,
    prediction_model = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_model end,
    prediction_forecast = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_forecast end,
    predicted_at = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.predicted_at end,
    updated_at = pg_catalog.now();
  get diagnostics n_upserted = row_count;

  delete from public.economic_events t
  where t.week_start = p_week_start
    and not exists (
      select 1 from pg_catalog.jsonb_array_elements(p_events) as e(item)
      where e.item ->> 'id' = t.id
    );
  get diagnostics n_deleted = row_count;

  insert into public.economic_weeks as w (week_start, synced_at)
  values (p_week_start, pg_catalog.now())
  on conflict (week_start) do update set synced_at = excluded.synced_at;

  -- Fill. Gap guard: the earlier event is only "the release before" when every week from its
  -- week through this one has been synced. Otherwise a release may sit in a week that was
  -- never seen (e.g. October missed: November's `previous` is October's figure, not
  -- September's), so nothing is filled; syncing the missing week later lets the next sync of
  -- the later week fill it.
  --
  -- Revisions (accepted, not handled): `previous` is often the revised figure of the earlier
  -- release, so a filled actual can differ from the first print. Once filled it is kept, so a
  -- later revision (a re-sync whose `previous` changed) does not update it, and a revision is
  -- never carried further back along the chain of releases.
  with releases as (
    select e.currency, e.title, e.starts_at, e.previous
    from public.economic_events e
    where e.week_start = p_week_start and e.previous is not null
  ),
  targets as (
    select distinct on (earlier.id) earlier.id, r.previous
    from releases r
    cross join lateral (
      select p.id, p.actual, p.week_start
      from public.economic_events p
      where p.currency = r.currency and p.title = r.title and p.starts_at < r.starts_at
      order by p.starts_at desc, p.id desc
      limit 1
    ) earlier
    where earlier.actual is null
      and (
        select pg_catalog.count(*)
        from public.economic_weeks w
        where w.week_start between earlier.week_start and p_week_start
      ) = (p_week_start - earlier.week_start) / 7 + 1
    order by earlier.id, r.starts_at
  )
  update public.economic_events t
  set actual = targets.previous, actual_source = 'next_release', updated_at = pg_catalog.now()
  from targets
  where t.id = targets.id;
  get diagnostics n_filled = row_count;

  return pg_catalog.jsonb_build_object('upserted', n_upserted, 'deleted', n_deleted, 'filled', n_filled);
end;
$$;

revoke all on function public.replace_economic_week(date, jsonb) from public, anon, authenticated;
grant execute on function public.replace_economic_week(date, jsonb) to service_role;

commit;
