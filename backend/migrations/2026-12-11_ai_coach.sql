-- AI Coach (spec: docs/superpowers/specs/2026-12-11-ai-coach-design.md).
-- coach_settings, coach_debriefs (queue + results), the coach chat channel on ai_chat_messages,
-- and the queue functions pg_cron and the coach Edge Function call.
-- Re-runnable. Tested on Postgres 17: sh backend/migrations/tests/ai_coach/run.sh

begin;

-- ── Settings ────────────────────────────────────────────────────────────────
create table if not exists public.coach_settings (
  user_id    uuid primary key references auth.users on delete cascade,
  enabled    boolean not null default false,
  language   text not null default 'en' check (language in ('en', 'km')),
  timezone   text not null default 'Asia/Phnom_Penh',
  updated_at timestamptz not null default now()
);

-- An unknown timezone would make enqueue_coach_debriefs() fail for every user: refuse it here.
-- pg_timezone_names lists the real zones only (it has no POSIX forms like 'UTC+7', which Postgres
-- would accept in AT TIME ZONE but with the sign flipped). The lookup is slow, so it runs only on
-- insert and when the timezone changes.
create or replace function public.coach_settings_before_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.timezone is distinct from old.timezone then
    if not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = new.timezone) then
      raise exception 'Unknown timezone: %', new.timezone using errcode = '22023';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists coach_settings_before_write on public.coach_settings;
create trigger coach_settings_before_write
  before insert or update on public.coach_settings
  for each row execute function public.coach_settings_before_write();

alter table public.coach_settings enable row level security;
drop policy if exists "Users read own coach settings" on public.coach_settings;
create policy "Users read own coach settings" on public.coach_settings
  for select using (auth.uid() = user_id);
drop policy if exists "Users insert own coach settings" on public.coach_settings;
create policy "Users insert own coach settings" on public.coach_settings
  for insert with check (auth.uid() = user_id);
drop policy if exists "Users update own coach settings" on public.coach_settings;
create policy "Users update own coach settings" on public.coach_settings
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.coach_settings from anon, authenticated;
grant select, insert, update on public.coach_settings to authenticated;
grant all on public.coach_settings to service_role;

-- ── Debriefs (queue + results) ─────────────────────────────────────────────
create table if not exists public.coach_debriefs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users on delete cascade,
  account_id        uuid not null references public.trading_accounts on delete cascade,
  kind              text not null check (kind in ('daily', 'weekly')),
  period_start      date not null,
  period_end        date not null,
  status            text not null default 'pending'
                    check (status in ('pending', 'running', 'ready', 'failed', 'stale')),
  attempts          integer not null default 0,
  next_attempt_at   timestamptz not null default now(),
  claimed_at        timestamptz,
  regenerations     integer not null default 0,
  trade_count       integer,
  content           jsonb,
  stats_snapshot    jsonb,
  grade             text check (grade in ('A', 'B', 'C', 'D')),
  model             text,
  prompt_tokens     integer,
  completion_tokens integer,
  error             text,
  seen_at           timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (account_id, kind, period_start)
);

create index if not exists coach_debriefs_queue_idx on public.coach_debriefs (status, next_attempt_at);
-- Stale sweep: ready rows still open to a rewrite, found by period.
create index if not exists coach_debriefs_restale_idx on public.coach_debriefs (period_end)
  where status = 'ready' and regenerations < 2;

-- updated_at comes from the database clock, not the worker's: the one-minute Retry gate compares it
-- with now(), and the web app uses it to tell which answer for a card is the newest. An update that
-- sets it explicitly (the queue functions below, the test harness) keeps that value.
create or replace function public.coach_debriefs_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.updated_at is not distinct from old.updated_at then
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists coach_debriefs_before_update on public.coach_debriefs;
create trigger coach_debriefs_before_update
  before update on public.coach_debriefs
  for each row execute function public.coach_debriefs_before_update();

alter table public.coach_debriefs enable row level security;
drop policy if exists "Users read own coach debriefs" on public.coach_debriefs;
create policy "Users read own coach debriefs" on public.coach_debriefs
  for select using (auth.uid() = user_id);

revoke all on public.coach_debriefs from anon, authenticated;
grant select on public.coach_debriefs to authenticated;
grant all on public.coach_debriefs to service_role;

-- ── Coach chat channel ─────────────────────────────────────────────────────
alter table public.ai_chat_messages
  add column if not exists channel text not null default 'advisor' check (channel in ('advisor', 'coach')),
  add column if not exists debrief_id uuid references public.coach_debriefs on delete set null;

create index if not exists ai_chat_messages_channel_idx
  on public.ai_chat_messages (user_id, account_id, channel, created_at);
create index if not exists ai_chat_messages_debrief_idx
  on public.ai_chat_messages (debrief_id) where debrief_id is not null;

-- Users may read their own chat rows but add or delete only advisor rows, so coach messages
-- (written by the coach function with the service role) can't be forged or erased from the API.
-- This replaces the single "for all" policy from 2026-08-21_ai_chat_messages.sql.
drop policy if exists "Users manage own ai chat messages" on public.ai_chat_messages;
drop policy if exists "Users read own ai chat messages" on public.ai_chat_messages;
create policy "Users read own ai chat messages" on public.ai_chat_messages
  for select using (auth.uid() = user_id);
drop policy if exists "Users insert own advisor messages" on public.ai_chat_messages;
create policy "Users insert own advisor messages" on public.ai_chat_messages
  for insert with check (auth.uid() = user_id and channel = 'advisor' and debrief_id is null);
drop policy if exists "Users delete own advisor messages" on public.ai_chat_messages;
create policy "Users delete own advisor messages" on public.ai_chat_messages
  for delete using (auth.uid() = user_id and channel = 'advisor');

-- ── Unread marker (the only write users make to debriefs) ──────────────────
create or replace function public.mark_coach_debrief_seen(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.coach_debriefs
     set seen_at = now()
   where id = p_id and user_id = auth.uid() and seen_at is null;
$$;

revoke all on function public.mark_coach_debrief_seen(uuid) from public, anon;
grant execute on function public.mark_coach_debrief_seen(uuid) to authenticated;

-- ── Queue: which periods are due (pg_cron, every 15 min) ───────────────────
-- Daily D: due from 06:00 local on D+1 (after the NY close) once the UTC day D has ended too, 3 days back.
--   trades.date is the UTC (broker) date of the close, so for zones east of UTC+6 the 06:00 cut-off falls
--   before the day's last trades have their date; D waits for 00:00 UTC on D+1 (Tokyo: 09:00, Phnom Penh: 07:00).
-- Weekly Mon–Fri: due from Saturday 08:00 local, the most recent week only.
-- Stale: a ready debrief whose period's trade count changed (late sync) is rewritten, at most twice.
create or replace function public.enqueue_coach_debriefs(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  queued integer := 0;
  n integer;
begin
  -- A worker killed on its last attempt leaves the row running; claims no longer take it, so
  -- finish it here: old text kept (rewrite) or failed. Not counted in the return value.
  update public.coach_debriefs
     set status = case when content is not null then 'ready' else 'failed' end,
         regenerations = case when content is not null then regenerations + 1 else regenerations end,
         error = 'timed_out', claimed_at = null, updated_at = now()
   where status = 'running' and attempts >= 3 and claimed_at < now() - interval '5 minutes';

  with users as (
    select s.user_id, (p_now at time zone s.timezone) as lt
    from public.coach_settings s
    where s.enabled
  ), days as (
    select u.user_id, (u.lt::date - g)::date as day
    from users u,
         generate_series(
           case when extract(hour from u.lt) >= 6 then 1 else 2 end,
           case when extract(hour from u.lt) >= 6 then 3 else 4 end
         ) as g
  )
  insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end)
  select distinct d.user_id, t.account_id, 'daily', d.day, d.day
  from days d
  join public.trades t on t.user_id = d.user_id and t.date = d.day
  join public.trading_accounts a on a.id = t.account_id and a.user_id = d.user_id
  -- The days CTE applies the local 06:00 cut-off; this adds "the UTC day D is over".
  where p_now >= ((d.day + 1)::timestamp at time zone 'UTC')
  on conflict (account_id, kind, period_start) do nothing;
  get diagnostics n = row_count;
  queued := queued + n;

  with users as (
    select s.user_id, (p_now at time zone s.timezone) as lt
    from public.coach_settings s
    where s.enabled
  ), weeks as (
    -- sat = the most recent Saturday whose 08:00 has passed (dow: Sun 0 … Sat 6).
    select u.user_id,
           (u.lt::date - (((extract(dow from u.lt)::int + 1) % 7)
             + case when extract(dow from u.lt)::int = 6 and extract(hour from u.lt) < 8 then 7 else 0 end))::date as sat
    from users u
  )
  insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end)
  select distinct w.user_id, t.account_id, 'weekly', w.sat - 5, w.sat - 1
  from weeks w
  join public.trades t on t.user_id = w.user_id and t.date between w.sat - 5 and w.sat - 1
  join public.trading_accounts a on a.id = t.account_id and a.user_id = w.user_id
  on conflict (account_id, kind, period_start) do nothing;
  get diagnostics n = row_count;
  queued := queued + n;

  update public.coach_debriefs d
     set status = 'stale', attempts = 0, next_attempt_at = p_now, updated_at = p_now
    from (
      select d2.id, count(t.id)::integer as n
      from public.coach_debriefs d2
      join public.coach_settings s on s.user_id = d2.user_id and s.enabled
      left join public.trades t
        on t.account_id = d2.account_id and t.date between d2.period_start and d2.period_end
      where d2.status = 'ready'
        and d2.regenerations < 2
        and d2.period_end >= (p_now::date - 14)
      group by d2.id
    ) c
   -- The worker loads at most 1000 trades per period, so that is the most trade_count can hold.
   where d.id = c.id and least(c.n, 1000) is distinct from d.trade_count;
  get diagnostics n = row_count;
  queued := queued + n;

  return queued;
end $$;

-- ── Queue: claim work (coach Edge Function, service role) ──────────────────
-- attempts counts at claim time, so a worker that dies mid-job still uses an attempt.
create or replace function public.claim_coach_debriefs(p_limit integer default 1)
returns setof public.coach_debriefs
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.coach_debriefs d
     set status = 'running', attempts = d.attempts + 1, claimed_at = now(), updated_at = now()
   where d.id in (
     select q.id
       from public.coach_debriefs q
      where ((q.status in ('pending', 'stale') and q.next_attempt_at <= now())
          or (q.status = 'running' and q.claimed_at < now() - interval '5 minutes' and q.attempts < 3))
        -- Only users whose coach is on: rows queued before a user turned it off wait until it is on again.
        and exists (select 1 from public.coach_settings s where s.user_id = q.user_id and s.enabled)
      order by q.next_attempt_at
      limit greatest(p_limit, 1)
      for update of q skip locked
   )
  returning d.*;
end $$;

-- One debrief for its owner (Coach page open, or Retry on a failed one a minute after it failed).
-- Retry stops after 6 attempts in all (3 from the worker, 3 from the user) and never applies to
-- no_trades, which a retry can't fix.
create or replace function public.claim_coach_debrief(p_id uuid, p_user_id uuid)
returns setof public.coach_debriefs
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.coach_debriefs d
     set status = 'running', attempts = d.attempts + 1, claimed_at = now(), updated_at = now()
   where d.id = (
     select q.id
       from public.coach_debriefs q
      where q.id = p_id
        and q.user_id = p_user_id
        and (
          (q.status in ('pending', 'stale') and q.next_attempt_at <= now())
          or (q.status = 'failed' and q.updated_at < now() - interval '1 minute'
              and q.attempts < 6 and q.error is distinct from 'no_trades')
          or (q.status = 'running' and q.claimed_at < now() - interval '5 minutes' and q.attempts < 3)
        )
      for update skip locked
   )
  returning d.*;
end $$;

revoke all on function public.enqueue_coach_debriefs(timestamptz) from public, anon, authenticated;
revoke all on function public.claim_coach_debriefs(integer) from public, anon, authenticated;
revoke all on function public.claim_coach_debrief(uuid, uuid) from public, anon, authenticated;
grant execute on function public.enqueue_coach_debriefs(timestamptz) to service_role;
grant execute on function public.claim_coach_debriefs(integer) to service_role;
grant execute on function public.claim_coach_debrief(uuid, uuid) to service_role;

commit;

notify pgrst, 'reload schema';
