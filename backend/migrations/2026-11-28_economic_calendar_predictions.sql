-- AI predictions for economic_events (populated daily by economic-calendar-predict using Gemini).
--
-- Re-runnable and idempotent:
--   * Adds nullable prediction columns to public.economic_events (existing rows stay intact,
--     and replace_economic_week preserves them on 15-minute calendar refreshes).
--   * Expands public.market_sync_status.job check constraint to include 'economic-calendar-predict'.
--   * Adds public.save_economic_predictions(jsonb) granted only to service_role; it writes only
--     where predicted_at is still null so already-predicted events are never re-run.
--
-- Run in Supabase SQL Editor or:
--   supabase db query --linked -f backend/migrations/2026-11-28_economic_calendar_predictions.sql
-- Checked by backend/migrations/tests/economic_calendar_predictions/run.sh (throwaway Postgres 17).

begin;

alter table public.economic_events
  add column if not exists prediction text,
  add column if not exists prediction_bias text,
  add column if not exists prediction_confidence text,
  add column if not exists prediction_rationale text,
  add column if not exists prediction_model text,
  add column if not exists predicted_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.economic_events'::regclass
      and conname = 'economic_events_prediction_bias_check'
  ) then
    alter table public.economic_events
      add constraint economic_events_prediction_bias_check
      check (prediction_bias is null or prediction_bias in ('bullish', 'bearish', 'neutral'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.economic_events'::regclass
      and conname = 'economic_events_prediction_confidence_check'
  ) then
    alter table public.economic_events
      add constraint economic_events_prediction_confidence_check
      check (prediction_confidence is null or prediction_confidence in ('low', 'medium', 'high'));
  end if;
end $$;

create index if not exists economic_events_unpredicted_idx
  on public.economic_events (starts_at)
  where predicted_at is null and impact <> 'holiday';

do $$
declare c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.market_sync_status'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%job%';
  if c_name is not null then
    execute format('alter table public.market_sync_status drop constraint %I', c_name);
  end if;
end $$;

alter table public.market_sync_status
  add constraint market_sync_status_job_check
  check (job in ('economic-calendar', 'macro', 'economic-calendar-predict'));

-- Persist Gemini predictions in one atomic call. Only rows whose predicted_at is still null are
-- updated so repeated or overlapping runs never overwrite an existing prediction.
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
      case when p.bias in ('bullish', 'bearish', 'neutral') then p.bias else 'neutral' end as bias,
      case when p.confidence in ('low', 'medium', 'high') then p.confidence else 'medium' end as confidence,
      nullif(pg_catalog.btrim(p.rationale), '') as rationale,
      nullif(pg_catalog.btrim(p.model), '') as model,
      coalesce(p.predicted_at, pg_catalog.now()) as predicted_at
    from pg_catalog.jsonb_to_recordset(p_predictions) as p(
      id text,
      prediction text,
      bias text,
      confidence text,
      rationale text,
      model text,
      predicted_at timestamptz
    )
    where p.id is not null and nullif(pg_catalog.btrim(p.prediction), '') is not null
  )
  update public.economic_events as t
  set
    prediction = i.prediction,
    prediction_bias = i.bias,
    prediction_confidence = i.confidence,
    prediction_rationale = i.rationale,
    prediction_model = i.model,
    predicted_at = i.predicted_at,
    updated_at = pg_catalog.now()
  from incoming i
  where t.id = i.id
    and t.predicted_at is null;
  get diagnostics n_saved = row_count;

  return pg_catalog.jsonb_build_object('saved', n_saved);
end;
$$;

revoke all on function public.save_economic_predictions(jsonb) from public, anon, authenticated;
grant execute on function public.save_economic_predictions(jsonb) to service_role;

commit;
