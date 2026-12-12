-- AI Coach: "Analyze a day" and 3 credits a day
-- (spec: docs/superpowers/specs/2026-12-12-coach-analyze-credits-design.md).
-- Needs 2026-12-11_ai_coach.sql. Re-runnable. Tested on Postgres 17: sh backend/migrations/tests/ai_coach/run.sh
--
-- Every p_now parameter below is for the test harness only, so it can pin the clock. The coach Edge
-- Function and the web app never pass it (they always use now()).
--
-- This file also replaces enqueue_coach_debriefs() from 2026-12-11_ai_coach.sql (stale sweep only, see
-- the end of the file). Apply this file after the older one; re-running the older file alone would
-- bring the old body back.

begin;

-- Creating the foreign keys below briefly locks coach_debriefs and auth.users. If a long statement holds
-- them, fail after 5s (and run this again) rather than queue behind it: a waiting lock request would
-- block every later query on those tables, logins included.
set local lock_timeout = '5s';

-- ── Credit log: one row per Analyze press ──────────────────────────────────
-- Credits left today = limit − this day's rows that were not refunded. A new local day has no rows,
-- so nothing needs resetting. Rows outlive their debrief (set null) and their account, so deleting an
-- account does not refill credits.
create table if not exists public.coach_credit_uses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users on delete cascade,
  debrief_id  uuid references public.coach_debriefs on delete set null,
  local_day   date not null,
  refunded_at timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists coach_credit_uses_user_day_idx on public.coach_credit_uses (user_id, local_day);
-- For the on delete set null foreign key: deleting a debrief finds its credit rows without scanning the table.
create index if not exists coach_credit_uses_debrief_idx on public.coach_credit_uses (debrief_id) where debrief_id is not null;

alter table public.coach_credit_uses enable row level security;
drop policy if exists "Users read own coach credit uses" on public.coach_credit_uses;
create policy "Users read own coach credit uses" on public.coach_credit_uses
  for select using (auth.uid() = user_id);

revoke all on public.coach_credit_uses from anon, authenticated;
grant select on public.coach_credit_uses to authenticated;
grant all on public.coach_credit_uses to service_role;

-- ── The limit, in one place (the web app's COACH_DAILY_CREDITS must match) ──
create or replace function public.coach_credit_limit()
returns integer
language sql
immutable
as $$ select 3 $$;

-- ── Counter for the signed-in trader ───────────────────────────────────────
-- (p_now: tests only, the web app calls it without.)
create or replace function public.coach_credits(p_now timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_zone text;
  v_day date;
  v_used integer;
  v_limit integer := public.coach_credit_limit();
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  v_zone := coalesce((select s.timezone from public.coach_settings s where s.user_id = v_user), 'Asia/Phnom_Penh');
  v_day := (p_now at time zone v_zone)::date;
  select count(*)::integer into v_used
    from public.coach_credit_uses u
   where u.user_id = v_user and u.local_day = v_day and u.refunded_at is null;
  return jsonb_build_object(
    'limit', v_limit,
    'used', v_used,
    'left', greatest(v_limit - v_used, 0),
    'resets_at', ((v_day + 1)::timestamp at time zone v_zone)
  );
end $$;

-- ── Days the trader can pick: the account's trade dates in the last 90 days ─
-- security invoker: RLS applies, and the explicit user filter keeps it to the caller's own trades.
-- (p_now: tests only, the web app calls it without.)
create or replace function public.coach_trade_days(p_account_id uuid, p_now timestamptz default now())
returns table (day date, trades integer, debrief_status text)
language sql
stable
security invoker
set search_path = public
as $$
  with z as (
    select (p_now at time zone coalesce(
              (select s.timezone from public.coach_settings s where s.user_id = auth.uid()),
              'Asia/Phnom_Penh'))::date as today,
           (p_now at time zone 'UTC')::date as utc_today
  )
  select t.date as day,
         count(*)::integer as trades,
         (select d.status from public.coach_debriefs d
           where d.account_id = p_account_id and d.kind = 'daily' and d.period_start = t.date) as debrief_status
    from public.trades t, z
   where t.account_id = p_account_id
     and t.user_id = auth.uid()
     and t.date between z.today - 89 and greatest(z.today, z.utc_today)
   group by t.date
   order by t.date desc;
$$;

-- ── Spend one credit and claim the day's daily debrief (coach Edge Function) ─
-- One call per Analyze press, serialized per user, so two taps or two tabs can't spend a 4th credit.
-- Outcomes: ok | not_found | coach_off | bad_day | no_credits | busy. Only ok spends a credit.
-- (p_now: tests only, the Edge Function never passes it.)
create or replace function public.coach_spend_analysis(
  p_user_id uuid, p_account_id uuid, p_day date, p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := public.coach_credit_limit();
  v_zone text;
  v_today date;
  v_used integer;
  v_pressed integer;
  v_row public.coach_debriefs;
  v_use_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('coach_credits:' || p_user_id::text));

  if not exists (select 1 from public.trading_accounts a where a.id = p_account_id and a.user_id = p_user_id) then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select s.timezone into v_zone from public.coach_settings s where s.user_id = p_user_id and s.enabled;
  if v_zone is null then
    return jsonb_build_object('outcome', 'coach_off');
  end if;

  v_today := (p_now at time zone v_zone)::date;
  -- v_used: credits spent today (refunded ones given back). v_pressed: every press today, refunds included.
  select (count(*) filter (where u.refunded_at is null))::integer, count(*)::integer into v_used, v_pressed
    from public.coach_credit_uses u
   where u.user_id = p_user_id and u.local_day = v_today;

  if p_day is null
     or p_day < v_today - 89
     or p_day > greatest(v_today, (p_now at time zone 'UTC')::date)
     or not exists (select 1 from public.trades t
                     where t.account_id = p_account_id and t.user_id = p_user_id and t.date = p_day) then
    return jsonb_build_object('outcome', 'bad_day', 'left', greatest(v_limit - v_used, 0));
  end if;

  if v_used >= v_limit then
    return jsonb_build_object('outcome', 'no_credits', 'left', 0);
  end if;

  -- Hard cap on presses, refunded ones included. A failed write refunds its credit, so without this a
  -- trader (or a script) could press again and again while the AI is down or the reply keeps failing,
  -- and every press is a paid AI call. Twice the limit leaves room for a few honest failures.
  if v_pressed >= 2 * v_limit then
    return jsonb_build_object('outcome', 'no_credits', 'left', greatest(v_limit - v_used, 0));
  end if;

  -- The row may not exist yet; the cron may insert it at the same moment, hence on conflict.
  insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end)
  values (p_user_id, p_account_id, 'daily', p_day, p_day)
  on conflict (account_id, kind, period_start) do nothing;

  select * into v_row
    from public.coach_debriefs d
   where d.account_id = p_account_id and d.kind = 'daily' and d.period_start = p_day
   for update;

  -- Someone (the cron worker, another tab) is writing it right now: spend nothing.
  if v_row.status = 'running' and v_row.claimed_at >= p_now - interval '5 minutes' then
    return jsonb_build_object('outcome', 'busy', 'left', v_limit - v_used);
  end if;

  -- A write that failed (its credit was refunded) leaves the row pending or stale with an error and a
  -- retry time. The worker retries it on its own, with back-off; a press must not re-claim it for free
  -- before then, or each press would be another AI call at no cost.
  if v_row.status in ('pending', 'stale') and v_row.error is not null and v_row.next_attempt_at > p_now then
    return jsonb_build_object('outcome', 'busy', 'left', greatest(v_limit - v_used, 0));
  end if;

  -- A fresh write: old text, grade and regenerations stay until the new text is saved.
  update public.coach_debriefs
     set status = 'running', attempts = 1, next_attempt_at = p_now, error = null,
         claimed_at = p_now, updated_at = p_now
   where id = v_row.id
  returning * into v_row;

  insert into public.coach_credit_uses (user_id, debrief_id, local_day)
  values (p_user_id, v_row.id, v_today)
  returning id into v_use_id;

  return jsonb_build_object(
    'outcome', 'ok',
    'debrief', to_jsonb(v_row),
    'credit_use_id', v_use_id,
    'left', v_limit - v_used - 1
  );
end $$;

-- ── Give a credit back (the write did not end in a ready debrief) ──────────
create or replace function public.coach_refund_credit(p_credit_use_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.coach_credit_uses
     set refunded_at = now()
   where id = p_credit_use_id and refunded_at is null;
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ── Stale sweep: leave a daily debrief alone until its day is over ─────────
-- Same function as in 2026-12-11_ai_coach.sql; only the last update (the stale sweep) differs, and it
-- is commented below. The first two statements and the grants are unchanged.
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
     -- error = null: a rewrite that failed and fell back to its old text keeps its error on the row; flagged
     -- again and due now, the page would show "Retrying soon" for a row that is waiting for the worker.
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
        -- Only periods that are over. A daily debrief made by Analyze on the current day is ready
        -- while trades still come in; flagging it would use up its two rewrites during the day and the
        -- end-of-day debrief would never come. A daily row is due on the same rule as the insert
        -- above: 06:00 local on D+1 and the UTC day D over. Weekly rows are unchanged.
        and (d2.kind <> 'daily'
             or ((p_now at time zone s.timezone) >= ((d2.period_end + 1)::timestamp + interval '6 hours')
                 and p_now >= ((d2.period_end + 1)::timestamp at time zone 'UTC')))
      group by d2.id
    ) c
   -- The worker loads at most 1000 trades per period, so that is the most trade_count can hold.
   -- status and regenerations are repeated here on purpose: if a press (coach_spend_analysis) claims
   -- the row while this update waits for its lock, Postgres re-checks these conditions on the new row
   -- version and skips it. The subquery above only sees the old version.
   where d.id = c.id and d.status = 'ready' and d.regenerations < 2
     and least(c.n, 1000) is distinct from d.trade_count;
  get diagnostics n = row_count;
  queued := queued + n;

  return queued;
end $$;

revoke all on function public.coach_credit_limit() from public, anon;
revoke all on function public.coach_credits(timestamptz) from public, anon;
revoke all on function public.coach_trade_days(uuid, timestamptz) from public, anon;
revoke all on function public.coach_spend_analysis(uuid, uuid, date, timestamptz) from public, anon, authenticated;
revoke all on function public.coach_refund_credit(uuid) from public, anon, authenticated;
grant execute on function public.coach_credit_limit() to authenticated, service_role;
grant execute on function public.coach_credits(timestamptz) to authenticated, service_role;
grant execute on function public.coach_trade_days(uuid, timestamptz) to authenticated, service_role;
grant execute on function public.coach_spend_analysis(uuid, uuid, date, timestamptz) to service_role;
grant execute on function public.coach_refund_credit(uuid) to service_role;
revoke all on function public.enqueue_coach_debriefs(timestamptz) from public, anon, authenticated;
grant execute on function public.enqueue_coach_debriefs(timestamptz) to service_role;

commit;

notify pgrst, 'reload schema';
