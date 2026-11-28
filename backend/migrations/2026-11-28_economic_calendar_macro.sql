-- Economic calendar (Forex Factory weekly feed) and macro indicators (FRED) for the v2 News and
-- Macro pages.
--
-- The Edge Functions economic-calendar-sync (every 15 minutes) and macro-sync (daily) write
-- these tables with the service role. Everyone else reads only:
--   * economic_events, macro_indicators and market_sync_status are readable by anon and
--     authenticated (RLS select policy + select grant), and nothing else is granted to them.
--   * economic_weeks lists the Forex Factory weeks that have been synced (the actual fill
--     below needs an unbroken run of them), with the same access.
--   * replace_economic_week replaces one Forex Factory week in a single transaction and fills
--     actuals from the next release (the feed has none); only service_role may execute it.
--
-- One transaction: re-runnable, and a failure leaves nothing half-applied.
-- Run in Supabase SQL Editor or:
--   supabase db query --linked -f backend/migrations/2026-11-28_economic_calendar_macro.sql
-- Checked by backend/migrations/tests/economic_calendar_macro/run.sh (throwaway Postgres 17).

begin;

-- ── Calendar events ──
create table if not exists public.economic_events (
  -- currency|title|starts_at ISO (UTC)|n, where n numbers duplicates of the same title,
  -- currency and minute in feed order (normally 0).
  id text primary key,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  title text not null check (length(title) between 1 and 200),
  starts_at timestamptz not null,
  all_day boolean not null default false,
  tentative boolean not null default false,
  impact text not null check (impact in ('high', 'medium', 'low', 'holiday')),
  -- Exactly as the feed shows them ("0.3%", "250M", "<0.1%"); empty becomes null.
  actual text,
  forecast text,
  previous text,
  -- 'next_release': actual is the `previous` of the next release of the same currency + title
  -- (the feed itself has no actuals). Null: from the feed, or no actual yet.
  actual_source text check (actual_source in ('next_release')),
  -- Sunday of the event's Forex Factory week (US Eastern time).
  week_start date not null check (extract(isodow from week_start) = 7),
  updated_at timestamptz not null default now()
);

create index if not exists economic_events_week_start_idx on public.economic_events (week_start);
create index if not exists economic_events_starts_at_idx on public.economic_events (starts_at);
-- The actual fill's "most recent earlier release of this currency + title" lookup.
create index if not exists economic_events_currency_title_starts_at_idx
  on public.economic_events (currency, title, starts_at desc);

-- ── Synced weeks ──
-- One row per Forex Factory week that replace_economic_week has stored (Sunday, US Eastern).
-- A week that is missing here was never seen, so its releases are unknown.
create table if not exists public.economic_weeks (
  week_start date primary key check (extract(isodow from week_start) = 7),
  synced_at timestamptz not null default now()
);

-- ── Macro indicators ──
create table if not exists public.macro_indicators (
  currency text not null check (currency in ('USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD')),
  indicator text not null check (indicator in ('policy_rate', 'cpi_yoy', 'gdp_qoq', 'unemployment')),
  -- Observation period as FRED reports it (month or quarter start), or the release date for
  -- values taken from the calendar.
  period date not null,
  -- Percent as a number: 3.75 = 3.75%.
  value numeric not null,
  -- 'fred:<series id>', 'bis:<WS_CBPOL key>' or 'calendar:<event title>'.
  source text not null check (source ~ '^(fred|bis|calendar):.+'),
  updated_at timestamptz not null default now(),
  primary key (currency, indicator, period)
);

-- ── Sync status (one row per job) ──
create table if not exists public.market_sync_status (
  job text primary key check (job in ('economic-calendar', 'macro')),
  last_success_at timestamptz,
  last_error text,
  last_error_at timestamptz
);

-- ── Access: public read, service-role write ──
alter table public.economic_events enable row level security;
alter table public.macro_indicators enable row level security;
alter table public.market_sync_status enable row level security;
alter table public.economic_weeks enable row level security;

-- Supabase grants everything on new public tables to anon and authenticated by default.
revoke all on table public.economic_events, public.macro_indicators, public.market_sync_status,
  public.economic_weeks
  from anon, authenticated;
grant select on table public.economic_events, public.macro_indicators, public.market_sync_status,
  public.economic_weeks
  to anon, authenticated;
grant all on table public.economic_events, public.macro_indicators, public.market_sync_status,
  public.economic_weeks
  to service_role;

drop policy if exists "Anyone can read economic_events" on public.economic_events;
create policy "Anyone can read economic_events"
  on public.economic_events for select
  to anon, authenticated
  using (true);

drop policy if exists "Anyone can read macro_indicators" on public.macro_indicators;
create policy "Anyone can read macro_indicators"
  on public.macro_indicators for select
  to anon, authenticated
  using (true);

drop policy if exists "Anyone can read market_sync_status" on public.market_sync_status;
create policy "Anyone can read market_sync_status"
  on public.market_sync_status for select
  to anon, authenticated
  using (true);

drop policy if exists "Anyone can read economic_weeks" on public.economic_weeks;
create policy "Anyone can read economic_weeks"
  on public.economic_weeks for select
  to anon, authenticated
  using (true);

-- ── Replace one Forex Factory week ──
-- Upserts every event of p_week_start and deletes that week's rows whose id is not in p_events
-- (rescheduled or cancelled events). Rows of other weeks are never touched, except to fill
-- actuals (below). An empty or malformed p_events is rejected, so a broken feed cannot wipe a
-- week. Each event must start inside the week (Sunday to Saturday, US Eastern time). All or
-- nothing: any bad event aborts the whole call. (The sync drops such events before calling;
-- the check here is the last safety net.) The week is recorded in economic_weeks.
--
-- Actuals: the feed has none, but each release's `previous` is the result of the release
-- before it. For every event of this week with a `previous`, the most recent strictly earlier
-- stored event with the same currency and title gets that value as its actual
-- (actual_source = 'next_release') when its actual is still null. A filled actual is never
-- overwritten: the upsert keeps it when the feed sends none, and the fill skips it.
--
-- Security invoker: only service_role may execute it, and it has every privilege it needs.
-- search_path is empty, so every name below is schema-qualified.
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
