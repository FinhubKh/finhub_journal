-- AI Coach: "Analyze a day" and 3 credits a day
-- (spec: docs/superpowers/specs/2026-12-12-coach-analyze-credits-design.md).
-- Needs 2026-12-11_ai_coach.sql. Re-runnable. Tested on Postgres 17: sh backend/migrations/tests/ai_coach/run.sh

begin;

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
  select count(*)::integer into v_used
    from public.coach_credit_uses u
   where u.user_id = p_user_id and u.local_day = v_today and u.refunded_at is null;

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

commit;

notify pgrst, 'reload schema';
