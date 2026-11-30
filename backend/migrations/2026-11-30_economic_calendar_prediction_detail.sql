-- Rich Finhub Intelligent analysis fields for economic_events detail page.
-- Applies on top of 2026-11-29_economic_calendar_predictions_fixes.sql.
-- Re-runnable. Extends save_economic_predictions so:
--   * first-time predict (predicted_at is null): all 11-29 guards, writes core + rich fields
--   * enrichment (predicted_at set, prediction_about null): rich fields only (+ coalesce rationale/model)
-- Also updates replace_economic_week so stale forecasts clear rich analysis fields too.
--
-- Run:
--   supabase db query --linked -f backend/migrations/2026-11-30_economic_calendar_prediction_detail.sql

begin;

alter table public.economic_events
  add column if not exists prediction_about text,
  add column if not exists prediction_impact text,
  add column if not exists prediction_why text,
  add column if not exists prediction_sources jsonb;

create index if not exists economic_events_prediction_enrich_idx
  on public.economic_events (starts_at)
  where predicted_at is not null
    and prediction_about is null
    and impact <> 'holiday';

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
      nullif(pg_catalog.btrim(p.about), '') as about,
      nullif(pg_catalog.btrim(p.impact), '') as impact,
      nullif(pg_catalog.btrim(p.why), '') as why,
      case
        when p.sources is null then null
        when pg_catalog.jsonb_typeof(p.sources) = 'array' then p.sources
        else null
      end as sources,
      nullif(pg_catalog.btrim(p.model), '') as model,
      nullif(p.forecast, '') as forecast,
      coalesce(p.predicted_at, pg_catalog.now()) as predicted_at
    from pg_catalog.jsonb_to_recordset(p_predictions) as p(
      id text,
      prediction text,
      bias text,
      confidence text,
      rationale text,
      about text,
      impact text,
      why text,
      sources jsonb,
      model text,
      forecast text,
      predicted_at timestamptz
    )
    where p.id is not null
  )
  update public.economic_events as t
  set
    prediction = case when t.predicted_at is null then i.prediction else t.prediction end,
    prediction_bias = case when t.predicted_at is null then i.bias else t.prediction_bias end,
    prediction_confidence = case when t.predicted_at is null then i.confidence else t.prediction_confidence end,
    prediction_rationale = coalesce(i.rationale, t.prediction_rationale),
    prediction_about = coalesce(i.about, t.prediction_about),
    prediction_impact = coalesce(i.impact, t.prediction_impact),
    prediction_why = coalesce(i.why, t.prediction_why),
    prediction_sources = coalesce(i.sources, t.prediction_sources),
    prediction_model = coalesce(i.model, t.prediction_model),
    prediction_forecast = case when t.predicted_at is null then i.forecast else t.prediction_forecast end,
    predicted_at = case when t.predicted_at is null then i.predicted_at else t.predicted_at end,
    updated_at = pg_catalog.now()
  from incoming i
  where t.id = i.id
    and (
      (
        t.predicted_at is null
        and i.prediction is not null
        and pg_catalog.length(i.prediction) <= 64
        and (i.rationale is null or pg_catalog.length(i.rationale) <= 500)
        and i.bias in ('bullish', 'bearish', 'neutral')
        and i.confidence in ('low', 'medium', 'high')
        and i.forecast is not null
        and t.forecast = i.forecast
        and t.actual is null
        and t.starts_at > pg_catalog.now()
        and i.predicted_at < t.starts_at
      )
      or (
        t.predicted_at is not null
        and t.prediction_about is null
        and i.prediction is not null
        and (i.rationale is null or pg_catalog.length(i.rationale) <= 500)
      )
    );
  get diagnostics n_saved = row_count;

  return pg_catalog.jsonb_build_object('saved', n_saved);
end;
$$;

revoke all on function public.save_economic_predictions(jsonb) from public, anon, authenticated;
grant execute on function public.save_economic_predictions(jsonb) to service_role;

-- ── Replace one Forex Factory week ──
-- Body from 2026-11-29_economic_calendar_predictions_fixes.sql; stale-forecast clearing also
-- nulls prediction_about, prediction_impact, prediction_why, and prediction_sources.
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
    prediction = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction end,
    prediction_bias = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_bias end,
    prediction_confidence = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_confidence end,
    prediction_rationale = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_rationale end,
    prediction_about = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_about end,
    prediction_impact = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_impact end,
    prediction_why = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_why end,
    prediction_sources = case when t.predicted_at is not null and excluded.forecast is distinct from t.prediction_forecast
      then null else t.prediction_sources end,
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