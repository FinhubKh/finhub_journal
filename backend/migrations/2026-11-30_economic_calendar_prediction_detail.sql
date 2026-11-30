-- Rich Finhub Intelligent analysis fields for economic_events detail page.
-- Applies on top of 2026-11-29_economic_calendar_predictions_fixes.sql.
-- Re-runnable. Extends save_economic_predictions so:
--   * first-time predict (predicted_at is null): all 11-29 guards, writes core + rich fields
--   * enrichment (predicted_at set, prediction_about null): rich fields only (+ coalesce rationale/model)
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

commit;