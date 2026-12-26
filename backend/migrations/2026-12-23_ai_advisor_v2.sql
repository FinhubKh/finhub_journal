-- AI Advisor v2: multi-thread Copilot conversations, persisted Playbook executive audits,
-- and fix for enqueue_coach_debriefs trade_count cap (1000 -> 10000 to match Edge Function pagination).
-- Needs 2026-12-11_ai_coach.sql and 2026-12-12_coach_credits.sql. Re-runnable.

begin;

set local lock_timeout = '5s';

-- ── Conversation threads ────────────────────────────────────────────────────
create table if not exists public.coach_threads (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users on delete cascade,
  account_id uuid not null references public.trading_accounts on delete cascade,
  debrief_id uuid references public.coach_debriefs on delete set null,
  title      text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coach_threads_user_acct_idx
  on public.coach_threads (user_id, account_id, updated_at desc);

alter table public.coach_threads enable row level security;
drop policy if exists "Users read own coach threads" on public.coach_threads;
create policy "Users read own coach threads" on public.coach_threads
  for select using (auth.uid() = user_id);
drop policy if exists "Users update own coach threads" on public.coach_threads;
create policy "Users update own coach threads" on public.coach_threads
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users delete own coach threads" on public.coach_threads;
create policy "Users delete own coach threads" on public.coach_threads
  for delete using (auth.uid() = user_id);

revoke all on public.coach_threads from anon, authenticated;
grant select, update, delete on public.coach_threads to authenticated;
grant all on public.coach_threads to service_role;

-- Link coach chat messages to an optional thread (null remains legacy single-thread history).
alter table public.ai_chat_messages
  add column if not exists thread_id uuid references public.coach_threads on delete cascade;

create index if not exists ai_chat_messages_thread_idx
  on public.ai_chat_messages (user_id, account_id, thread_id, created_at)
  where thread_id is not null;

-- ── Persisted Playbook Executive Audits ────────────────────────────────────
create table if not exists public.coach_playbook_audits (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users on delete cascade,
  account_id     uuid not null references public.trading_accounts on delete cascade,
  range_key      text not null check (range_key in ('month', '30d', '90d', 'all')),
  language       text not null default 'en' check (language in ('en', 'km')),
  memo           jsonb not null,
  audit_snapshot jsonb,
  model          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (account_id, range_key, language)
);

create index if not exists coach_playbook_audits_user_acct_idx
  on public.coach_playbook_audits (user_id, account_id, updated_at desc);

alter table public.coach_playbook_audits enable row level security;
drop policy if exists "Users read own coach playbook audits" on public.coach_playbook_audits;
create policy "Users read own coach playbook audits" on public.coach_playbook_audits
  for select using (auth.uid() = user_id);

revoke all on public.coach_playbook_audits from anon, authenticated;
grant select on public.coach_playbook_audits to authenticated;
grant all on public.coach_playbook_audits to service_role;

-- ── Fix enqueue_coach_debriefs stale-loop bug for >1,000 trade periods ─────
-- The coach Edge Function loads up to 10,000 trades per period (TRADE_MAX_ROWS), so the stale
-- check must compare against least(c.n, 10000), not 1000.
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
  where p_now >= ((d.day + 1)::timestamp at time zone 'UTC')
  on conflict (account_id, kind, period_start) do nothing;
  get diagnostics n = row_count;
  queued := queued + n;

  with users as (
    select s.user_id, (p_now at time zone s.timezone) as lt
    from public.coach_settings s
    where s.enabled
  ), weeks as (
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
     set status = 'stale', attempts = 0, next_attempt_at = p_now, updated_at = p_now, error = null
    from (
      select d2.id, count(t.id)::integer as n
      from public.coach_debriefs d2
      join public.coach_settings s on s.user_id = d2.user_id and s.enabled
      left join public.trades t
        on t.account_id = d2.account_id and t.date between d2.period_start and d2.period_end
      where d2.status = 'ready'
        and d2.regenerations < 2
        and d2.period_end >= (p_now::date - 14)
        and (d2.kind <> 'daily'
             or ((p_now at time zone s.timezone) >= ((d2.period_end + 1)::timestamp + interval '6 hours')
                 and p_now >= ((d2.period_end + 1)::timestamp at time zone 'UTC')))
      group by d2.id
    ) c
   where d.id = c.id and d.status = 'ready' and d.regenerations < 2
     and least(c.n, 10000) is distinct from d.trade_count;
  get diagnostics n = row_count;
  queued := queued + n;

  return queued;
end $$;

revoke all on function public.enqueue_coach_debriefs(timestamptz) from public, anon, authenticated;
grant execute on function public.enqueue_coach_debriefs(timestamptz) to service_role;

commit;

notify pgrst, 'reload schema';
